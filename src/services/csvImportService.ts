import {
  type AccidentIncident,
  type AlcoholStatus,
  ALCOHOL_LABELS,
  BLUEPRINT_LIMITS,
  BLUEPRINT_PATTERNS,
  COLLISION_LABELS,
  type CollisionType,
  COUNTERPARTY_LABELS,
  type CounterpartyVehicle,
  FOLLOW_UP_STAGE_LABELS,
  type FollowUpStage,
  GENDER_LABELS,
  type HospitalOutcome,
  LIGHTING_LABELS,
  type LightingCondition,
  OUTCOME_LABELS,
  ROAD_GEOMETRY_LABELS,
  type RoadGeometry,
  ROAD_TYPE_LABELS,
  type RoadType,
  SAFETY_EQUIP_LABELS,
  type SafetyEquipUsage,
  SEVERITY_LABELS,
  type SeverityLevel,
  SURFACE_LABELS,
  type SurfaceCondition,
  VEHICLE_LABELS,
  type VehicleType,
  VICTIM_ROLE_LABELS,
  type VictimGender,
  type VictimRole,
} from '../types/accident';
import { type DuplicateMatch, findPotentialDuplicates } from './duplicateDetection';
import type { IncidentDraftInput } from './accidentService';

export type ImportSourceAgency = 'police' | 'ems_1669' | 'hospital_is' | 'rsoc_standard';

export type ImportRowAction = 'import' | 'link_group' | 'skip';

export interface ParsedCsvRow {
  rowIndex: number;
  rawCaseCode: string;
  draft: IncidentDraftInput;
  validationErrors: string[];
  duplicates: DuplicateMatch[];
  batchDuplicateOfRow?: number;
  outOfProvinceScope: boolean;
  action: ImportRowAction;
  linkCrashGroupId?: string;
}

export interface CsvImportSummary {
  headers: string[];
  rows: ParsedCsvRow[];
  detectedSource: ImportSourceAgency;
  totalRows: number;
  readyCount: number;
  duplicateCount: number;
  errorCount: number;
  blockedScopeCount: number;
}

const MAX_IMPORT_ROWS = 100;

/**
 * RFC-4180 CSV parser supporting quoted fields, escaped quotes, CRLF/LF, and UTF-8 BOM.
 */
export function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);

  return rows;
}

function normHeader(h: string): string {
  return h.toLowerCase().replace(/[\s_()[\]/.\-]+/g, '');
}

function findColumnIndex(headers: string[], aliases: string[]): number {
  const normalized = headers.map(normHeader);
  for (const alias of aliases) {
    const target = normHeader(alias);
    const exact = normalized.findIndex((h) => h === target);
    if (exact !== -1) return exact;
  }
  for (const alias of aliases) {
    const target = normHeader(alias);
    const partial = normalized.findIndex((h) => h.includes(target) || target.includes(h));
    if (partial !== -1 && target.length >= 3) return partial;
  }
  return -1;
}

function mapEnumByLabels<T extends string>(
  raw: string,
  labels: Record<T, string>,
  fallback: T,
  extraKeywords?: Array<{ keywords: string[]; value: T }>
): T {
  const clean = raw.trim().toLowerCase();
  if (!clean || clean === '-') return fallback;

  const keys = Object.keys(labels) as T[];
  for (const k of keys) {
    if (k.toLowerCase() === clean) return k;
    if (labels[k].toLowerCase() === clean) return k;
  }
  for (const k of keys) {
    if (labels[k].toLowerCase().includes(clean) || clean.includes(labels[k].toLowerCase())) {
      return k;
    }
  }
  if (extraKeywords) {
    for (const rule of extraKeywords) {
      if (rule.keywords.some((kw) => clean.includes(kw.toLowerCase()))) {
        return rule.value;
      }
    }
  }
  return fallback;
}

function normalizeDate(raw: string): string {
  const clean = raw.trim();
  if (BLUEPRINT_PATTERNS.date.test(clean)) {
    const year = Number(clean.slice(0, 4));
    if (year > 2400) return `${year - 543}${clean.slice(4)}`;
    return clean;
  }

  // DD/MM/YYYY or D/M/YYYY (supports Thai Buddhist year 2565..2600)
  const dmy = clean.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$/);
  if (dmy) {
    let year = Number(dmy[3]);
    if (year > 2400) year -= 543;
    const month = dmy[2].padStart(2, '0');
    const day = dmy[1].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return '';
}

function normalizeTime(raw: string): string {
  const clean = raw.trim().replace('น.', '').trim();
  if (BLUEPRINT_PATTERNS.time.test(clean)) return clean;
  const hm = clean.match(/^(\d{1,2}):(\d{2})/);
  if (hm) {
    const hh = hm[1].padStart(2, '0');
    const mm = hm[2];
    if (Number(hh) <= 23 && Number(mm) <= 59) return `${hh}:${mm}`;
  }
  return '12:00';
}

function parseBooleanThai(raw: string): boolean {
  const clean = raw.trim().toLowerCase();
  return ['ใช่', 'มี', 'true', '1', 'yes', 'y', 'นำส่ง 1669', 'ออกเหตุ'].some((k) =>
    clean.includes(k)
  );
}

function detectSourceAgency(headers: string[]): ImportSourceAgency {
  const joined = headers.join(' ').toLowerCase();
  if (joined.includes('ผลการรักษา') || joined.includes('hn') || joined.includes('trauma')) {
    return 'hospital_is';
  }
  if (joined.includes('1669') || joined.includes('กู้ชีพ') || joined.includes('ems')) {
    return 'ems_1669';
  }
  if (joined.includes('คดี') || joined.includes('สภ.') || joined.includes('police')) {
    return 'police';
  }
  return 'rsoc_standard';
}

export function buildCsvImportPreview(
  rawText: string,
  existingIncidents: AccidentIncident[],
  reporterAgency: string,
  scopedProvince?: string
): CsvImportSummary {
  const matrix = parseCsvText(rawText);
  if (matrix.length < 2) {
    return {
      headers: matrix[0] || [],
      rows: [],
      detectedSource: 'rsoc_standard',
      totalRows: 0,
      readyCount: 0,
      duplicateCount: 0,
      errorCount: 0,
      blockedScopeCount: 0,
    };
  }

  const headers = matrix[0];
  const dataRows = matrix.slice(1, MAX_IMPORT_ROWS + 1);
  const detectedSource = detectSourceAgency(headers);

  const idx = {
    caseCode: findColumnIndex(headers, ['รหัสเคส', 'casecode', 'เลขคดี', 'hn', 'เลขรับแจ้ง']),
    crashGroupId: findColumnIndex(headers, ['รหัสกลุ่มเหตุร่วมคัน', 'รหัสกลุ่มเหตุการณ์', 'crashgroupid']),
    emsRefCode: findColumnIndex(headers, ['เลขรับแจ้ง1669', 'เลขรับแจ้งems', 'emsrefcode', 'รหัส1669']),
    policeCaseNo: findColumnIndex(headers, ['เลขคดีตำรวจ', 'เลขคดีสภ', 'policecaseno', 'เลขคดี']),
    hospitalHn: findColumnIndex(headers, ['hnโรงพยาบาล', 'hospitalhn', 'hn']),
    date: findColumnIndex(headers, ['วันที่เกิดเหตุ', 'วันที่', 'incidentdate', 'date']),
    time: findColumnIndex(headers, ['เวลาเกิดเหตุ', 'เวลา', 'incidenttime', 'time']),
    province: findColumnIndex(headers, ['จังหวัด', 'province']),
    district: findColumnIndex(headers, ['อำเภอ', 'เขต', 'district']),
    subdistrict: findColumnIndex(headers, ['ตำบล', 'แขวง', 'subdistrict']),
    location: findColumnIndex(headers, ['รายละเอียดจุดเกิดเหตุ', 'สถานที่', 'จุดเกิดเหตุ', 'locationdetail', 'location']),
    lat: findColumnIndex(headers, ['ละติจูด', 'lat', 'latitude']),
    lng: findColumnIndex(headers, ['ลองจิจูด', 'lng', 'lon', 'longitude']),
    roadType: findColumnIndex(headers, ['ประเภทถนน', 'roadtype']),
    roadGeometry: findColumnIndex(headers, ['ลักษณะกายภาพถนน', 'ลักษณะถนน', 'roadgeometry']),
    surface: findColumnIndex(headers, ['สภาพผิวถนน', 'ผิวทาง', 'surfacecondition']),
    lighting: findColumnIndex(headers, ['สภาพแสงสว่าง', 'แสงสว่าง', 'lightingcondition']),
    vehicle: findColumnIndex(headers, ['ยานพาหนะผู้ประสบเหตุ', 'ยานพาหนะ', 'vehicletype', 'รถ']),
    counterparty: findColumnIndex(headers, ['คู่กรณี', 'counterpartyvehicle']),
    collision: findColumnIndex(headers, ['ลักษณะการชน', 'collisiontype']),
    role: findColumnIndex(headers, ['บทบาทผู้บาดเจ็บ', 'บทบาท', 'victimrole']),
    gender: findColumnIndex(headers, ['เพศ', 'victimgender', 'gender']),
    age: findColumnIndex(headers, ['อายุ', 'อายุ(ปี)', 'victimage', 'age']),
    nationality: findColumnIndex(headers, ['สัญชาติ', 'victimnationality', 'nationality']),
    helmet: findColumnIndex(headers, ['สวมหมวกนิรภัย', 'หมวกนิรภัย', 'helmetused', 'helmet']),
    seatbelt: findColumnIndex(headers, ['คาดเข็มขัดนิรภัย', 'เข็มขัดนิรภัย', 'seatbeltused', 'seatbelt']),
    alcohol: findColumnIndex(headers, ['ดื่มเครื่องดื่มแอลกอฮอล์', 'แอลกอฮอล์', 'สุรา', 'alcoholsuspected', 'alcohol']),
    speeding: findColumnIndex(headers, ['ขับเร็วเกินกำหนด', 'ความเร็ว', 'speedingsuspected']),
    ems: findColumnIndex(headers, ['ems_1669_ออกเหตุ', 'นำส่ง_ems_1669', '1669', 'ems1669dispatched']),
    severity: findColumnIndex(headers, ['ระดับความรุนแรง', 'ความรุนแรง', 'severity']),
    outcome: findColumnIndex(headers, ['ผลการรักษา', 'hospitaloutcome', 'outcome']),
    followUp: findColumnIndex(headers, ['สถานะติดตาม', 'followupstage']),
    agency: findColumnIndex(headers, ['หน่วยงานรายงาน', 'หน่วยงานบันทึก', 'หน่วยงาน', 'reporteragency']),
  };

  const getVal = (row: string[], colIdx: number) => (colIdx >= 0 ? (row[colIdx] ?? '').trim() : '');

  const parsedRows: ParsedCsvRow[] = [];
  const syntheticPrior: AccidentIncident[] = [...existingIncidents];

  dataRows.forEach((row, i) => {
    const validationErrors: string[] = [];
    const rawDate = getVal(row, idx.date);
    const incidentDate = normalizeDate(rawDate);
    if (!incidentDate) validationErrors.push('ไม่พบ/รูปแบบวันที่ไม่ถูกต้อง');

    const incidentTime = normalizeTime(getVal(row, idx.time));
    const province = (getVal(row, idx.province) || scopedProvince || '').replace(/^จ\./, '').trim();
    if (!province) validationErrors.push('ไม่ระบุจังหวัด');

    const district = (getVal(row, idx.district) || 'เมือง').replace(/^อ\./, '').trim();
    const subdistrict = getVal(row, idx.subdistrict).replace(/^ต\./, '').trim();
    const locationDetail = getVal(row, idx.location) || 'ไม่ระบุจุดเกิดเหตุ';

    const latNum = Number(getVal(row, idx.lat));
    const lngNum = Number(getVal(row, idx.lng));
    const hasCoords = Number.isFinite(latNum) && Number.isFinite(lngNum) && latNum !== 0 && lngNum !== 0;
    const lat = hasCoords ? Math.max(-90, Math.min(90, Number(latNum.toFixed(6)))) : 13.7563;
    const lng = hasCoords ? Math.max(-180, Math.min(180, Number(lngNum.toFixed(6)))) : 100.5018;

    const ageRaw = Number(getVal(row, idx.age).replace(/[^\d.]/g, ''));
    const victimAge = Number.isFinite(ageRaw) && ageRaw >= 0 && ageRaw <= 125 ? Math.round(ageRaw) : 0;

    const rawCode = getVal(row, idx.caseCode);
    const sanitizedCode = rawCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, BLUEPRINT_LIMITS.caseCodeMax);
    const caseCode =
      sanitizedCode.length >= 3
        ? sanitizedCode
        : `CSV-${Date.now().toString().slice(-5)}-${String(i + 1).padStart(2, '0')}`;

    const vehicleType = mapEnumByLabels<VehicleType>(getVal(row, idx.vehicle), VEHICLE_LABELS, 'other', [
      { keywords: ['จยย', 'มอเตอร์ไซค์', 'motorcycle', 'moto'], value: 'motorcycle' },
      { keywords: ['เก๋ง', 'sedan'], value: 'sedan' },
      { keywords: ['กระบะ', 'pickup'], value: 'pickup' },
      { keywords: ['ตู้', 'โดยสาร', 'bus', 'van'], value: 'van_bus' },
      { keywords: ['บรรทุก', 'สิบล้อ', 'truck'], value: 'truck' },
      { keywords: ['จักรยาน', 'bike'], value: 'bicycle' },
      { keywords: ['เดินเท้า', 'pedestrian'], value: 'pedestrian_none' },
    ]);

    const counterpartyVehicle = mapEnumByLabels<CounterpartyVehicle>(
      getVal(row, idx.counterparty),
      COUNTERPARTY_LABELS,
      'other',
      [
        { keywords: ['ไม่มี', 'ล้มเอง', 'self', 'none'], value: 'none_self' },
        { keywords: ['เสา', 'ต้นไม้', 'สิ่งกีดขวาง', 'fixed'], value: 'fixed_object' },
        { keywords: ['จยย', 'มอเตอร์ไซค์'], value: 'motorcycle' },
        { keywords: ['กระบะ'], value: 'pickup' },
        { keywords: ['เก๋ง'], value: 'sedan' },
        { keywords: ['บรรทุก'], value: 'truck' },
        { keywords: ['เดินเท้า'], value: 'pedestrian' },
      ]
    );

    const collisionType = mapEnumByLabels<CollisionType>(
      getVal(row, idx.collision),
      COLLISION_LABELS,
      'other',
      [
        { keywords: ['คว่ำ', 'เสียหลัก', 'overturn'], value: 'overturn' },
        { keywords: ['ท้าย', 'rear'], value: 'rear_end' },
        { keywords: ['ประสานงา', 'head'], value: 'head_on' },
        { keywords: ['ข้าง', 'ตัดหน้า', 'side'], value: 'side_impact' },
        { keywords: ['เสา', 'ตกข้างทาง', 'object'], value: 'hit_object' },
        { keywords: ['เดินเท้า', 'pedestrian'], value: 'hit_pedestrian' },
      ]
    );

    const roadType = mapEnumByLabels<RoadType>(getVal(row, idx.roadType), ROAD_TYPE_LABELS, 'other', [
      { keywords: ['ทล', 'แผ่นดิน', 'highway'], value: 'highway' },
      { keywords: ['ทช', 'ชนบท', 'rural'], value: 'rural_road' },
      { keywords: ['เมือง', 'เทศบาล', 'urban'], value: 'urban_road' },
      { keywords: ['อบต', 'หมู่บ้าน', 'ซอย', 'soi'], value: 'local_soi' },
    ]);

    const roadGeometry = mapEnumByLabels<RoadGeometry>(
      getVal(row, idx.roadGeometry),
      ROAD_GEOMETRY_LABELS,
      'other',
      [
        { keywords: ['ตรง', 'straight'], value: 'straight' },
        { keywords: ['โค้ง', 'curve'], value: 'curve' },
        { keywords: ['แยก', 'intersection'], value: 'intersection' },
        { keywords: ['กลับรถ', 'u-turn', 'uturn'], value: 'u_turn' },
        { keywords: ['สะพาน', 'bridge'], value: 'bridge' },
        { keywords: ['ลาด', 'ชัน', 'slope'], value: 'slope' },
      ]
    );

    const surfaceCondition = mapEnumByLabels<SurfaceCondition>(
      getVal(row, idx.surface),
      SURFACE_LABELS,
      'dry',
      [
        { keywords: ['เปียก', 'ลื่น', 'wet', 'น้ำ'], value: 'wet' },
        { keywords: ['ชำรุด', 'หลุม', 'ก่อสร้าง', 'damaged'], value: 'damaged' },
      ]
    );

    const lightingCondition = mapEnumByLabels<LightingCondition>(
      getVal(row, idx.lighting),
      LIGHTING_LABELS,
      'daylight',
      [
        { keywords: ['มืด', 'ไม่มีไฟ', 'dark'], value: 'dark_night' },
        { keywords: ['มีไฟ', 'lit'], value: 'lit_night' },
        { keywords: ['โพล้เพล้', 'เช้ามืด', 'dusk'], value: 'dusk_dawn' },
      ]
    );

    const victimRole = mapEnumByLabels<VictimRole>(getVal(row, idx.role), VICTIM_ROLE_LABELS, 'driver', [
      { keywords: ['ขับ', 'driver'], value: 'driver' },
      { keywords: ['โดยสาร', 'ซ้อน', 'passenger'], value: 'passenger' },
      { keywords: ['เดินเท้า', 'pedestrian'], value: 'pedestrian' },
    ]);

    const victimGender = mapEnumByLabels<VictimGender>(
      getVal(row, idx.gender),
      GENDER_LABELS,
      'unknown',
      [
        { keywords: ['ชาย', 'male', 'm'], value: 'male' },
        { keywords: ['หญิง', 'female', 'f'], value: 'female' },
      ]
    );

    const helmetUsed = mapEnumByLabels<SafetyEquipUsage>(
      getVal(row, idx.helmet),
      SAFETY_EQUIP_LABELS,
      vehicleType === 'motorcycle' ? 'unknown' : 'na',
      [
        { keywords: ['ไม่สวม', 'ไม่ใช้', 'no'], value: 'no' },
        { keywords: ['สวม', 'ใช้', 'yes'], value: 'yes' },
      ]
    );

    const seatbeltUsed = mapEnumByLabels<SafetyEquipUsage>(
      getVal(row, idx.seatbelt),
      SAFETY_EQUIP_LABELS,
      ['sedan', 'pickup', 'van_bus', 'truck'].includes(vehicleType) ? 'unknown' : 'na',
      [
        { keywords: ['ไม่คาด', 'ไม่ใช้', 'no'], value: 'no' },
        { keywords: ['คาด', 'ใช้', 'yes'], value: 'yes' },
      ]
    );

    const alcoholSuspected = mapEnumByLabels<AlcoholStatus>(
      getVal(row, idx.alcohol),
      ALCOHOL_LABELS,
      'unknown',
      [
        { keywords: ['ไม่ดื่ม', 'none', 'no'], value: 'none' },
        { keywords: ['เกิน', 'over'], value: 'tested_over_limit' },
        { keywords: ['ไม่เกิน', 'under'], value: 'tested_under_limit' },
        { keywords: ['ดื่ม', 'สงสัย', 'เมา', 'suspected'], value: 'suspected' },
      ]
    );

    const severity = mapEnumByLabels<SeverityLevel>(
      getVal(row, idx.severity),
      SEVERITY_LABELS,
      'moderate',
      [
        { keywords: ['30', 'ใน 30'], value: 'fatal_30d' },
        { keywords: ['จุดเกิดเหตุ', 'scene', 'คาที่'], value: 'fatal_scene' },
        { keywords: ['นำส่ง', 'transit'], value: 'fatal_transit' },
        { keywords: ['เสียชีวิต', 'ตาย', 'fatal', 'dead'], value: 'fatal_hospital' },
        { keywords: ['สาหัส', 'severe', 'admit'], value: 'severe' },
        { keywords: ['เล็กน้อย', 'minor', 'opd'], value: 'minor' },
      ]
    );

    const hospitalOutcome = mapEnumByLabels<HospitalOutcome>(
      getVal(row, idx.outcome),
      OUTCOME_LABELS,
      'unknown',
      [
        { keywords: ['opd', 'ผู้ป่วยนอก', 'กลับบ้าน'], value: 'outpatient' },
        { keywords: ['refer', 'ส่งต่อ'], value: 'refer' },
        { keywords: ['admit', 'รับไว้', 'นอน'], value: 'admit' },
        { keywords: ['เสียชีวิต', 'ตาย', 'deceased'], value: 'deceased' },
      ]
    );

    const followUpStage = mapEnumByLabels<FollowUpStage>(
      getVal(row, idx.followUp),
      FOLLOW_UP_STAGE_LABELS,
      'none'
    );

    const outOfProvinceScope = Boolean(
      scopedProvince && province && province !== scopedProvince
    );

    const draft: IncidentDraftInput = {
      caseCode,
      crashGroupId: getVal(row, idx.crashGroupId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
      emsRefCode: getVal(row, idx.emsRefCode).slice(0, BLUEPRINT_LIMITS.refCodeMax),
      policeCaseNo: getVal(row, idx.policeCaseNo).slice(0, BLUEPRINT_LIMITS.refCodeMax),
      hospitalHn: getVal(row, idx.hospitalHn).slice(0, BLUEPRINT_LIMITS.refCodeMax),
      incidentDate: incidentDate || new Date().toISOString().slice(0, 10),
      incidentTime,
      province: province || 'กรุงเทพมหานคร',
      district,
      subdistrict,
      locationDetail,
      lat,
      lng,
      roadType,
      roadGeometry,
      surfaceCondition,
      lightingCondition,
      victimRole,
      victimGender,
      victimAge,
      victimNationality: getVal(row, idx.nationality) || 'ไทย',
      vehicleType,
      counterpartyVehicle,
      collisionType,
      helmetUsed,
      seatbeltUsed,
      alcoholSuspected,
      speedingSuspected: parseBooleanThai(getVal(row, idx.speeding)),
      ems1669Dispatched: parseBooleanThai(getVal(row, idx.ems)),
      severity,
      hospitalOutcome,
      followUpStage,
      followUpNote: '',
      customValues: {},
      reporterAgency: getVal(row, idx.agency) || reporterAgency,
    };

    const duplicates = hasCoords && incidentDate
      ? findPotentialDuplicates(
          {
            incidentDate: draft.incidentDate,
            incidentTime: draft.incidentTime,
            lat: draft.lat,
            lng: draft.lng,
            victimAge: draft.victimAge,
            province: draft.province,
            district: draft.district,
            vehicleType: draft.vehicleType,
          },
          syntheticPrior
        )
      : [];

    // Exact caseCode check against existing records
    const existingSameCode = existingIncidents.find(
      (e) => e.caseCode.toLowerCase() === caseCode.toLowerCase()
    );
    if (existingSameCode && !duplicates.some((d) => d.incident.id === existingSameCode.id)) {
      duplicates.unshift({
        incident: existingSameCode,
        distanceMeters: 0,
        timeDiffMinutes: 0,
        ageDiff: Math.abs(existingSameCode.victimAge - draft.victimAge),
        reasons: [`รหัสเคสซ้ำกับ ${existingSameCode.caseCode}`],
        matchLevel: 'high',
      });
    }

    const batchDup = duplicates.find((d) => d.incident.id.startsWith('__batch_row_'));
    const batchDuplicateOfRow = batchDup
      ? Number(batchDup.incident.id.replace('__batch_row_', ''))
      : undefined;

    const realDuplicates = duplicates.filter((d) => !d.incident.id.startsWith('__batch_row_'));
    const highDup = realDuplicates.find((d) => d.matchLevel === 'high') || duplicates.find((d) => d.matchLevel === 'high');

    const defaultAction: ImportRowAction =
      validationErrors.length > 0 || outOfProvinceScope
        ? 'skip'
        : highDup
          ? 'skip'
          : 'import';

    const linkCrashGroupId =
      realDuplicates[0]?.incident.crashGroupId || realDuplicates[0]?.incident.caseCode;

    parsedRows.push({
      rowIndex: i + 1,
      rawCaseCode: rawCode || caseCode,
      draft,
      validationErrors,
      duplicates: realDuplicates,
      batchDuplicateOfRow,
      outOfProvinceScope,
      action: defaultAction,
      linkCrashGroupId,
    });

    // Add to synthetic pool to catch intra-CSV duplicates too
    syntheticPrior.push({
      ...draft,
      id: `__batch_row_${i + 1}`,
      reportedBy: 'batch_preview',
    });
  });

  return {
    headers,
    rows: parsedRows,
    detectedSource,
    totalRows: parsedRows.length,
    readyCount: parsedRows.filter((r) => r.validationErrors.length === 0 && !r.outOfProvinceScope).length,
    duplicateCount: parsedRows.filter((r) => r.duplicates.length > 0 || r.batchDuplicateOfRow).length,
    errorCount: parsedRows.filter((r) => r.validationErrors.length > 0).length,
    blockedScopeCount: parsedRows.filter((r) => r.outOfProvinceScope).length,
  };
}

export function downloadImportTemplateCsv(defaultProvince = 'เชียงใหม่'): void {
  const headers = [
    'รหัสเคส',
    'วันที่เกิดเหตุ',
    'เวลาเกิดเหตุ',
    'จังหวัด',
    'อำเภอ',
    'ตำบล',
    'รายละเอียดจุดเกิดเหตุ',
    'ละติจูด',
    'ลองจิจูด',
    'ประเภทถนน',
    'ลักษณะกายภาพถนน',
    'สภาพผิวถนน',
    'สภาพแสงสว่าง',
    'ยานพาหนะ',
    'คู่กรณี',
    'ลักษณะการชน',
    'บทบาท',
    'เพศ',
    'อายุ',
    'สัญชาติ',
    'หมวกนิรภัย',
    'เข็มขัดนิรภัย',
    'แอลกอฮอล์',
    'ขับเร็วเกินกำหนด',
    'EMS_1669_ออกเหตุ',
    'ระดับความรุนแรง',
    'ผลการรักษา',
  ];
  const sampleRows = [
    [
      'POL-2569-101',
      new Date().toISOString().slice(0, 10),
      '21:30',
      defaultProvince,
      'เมือง',
      'ช้างเผือก',
      'แยกข่วงสิงห์ ถ.โชตนา',
      '18.8142',
      '98.9721',
      'ทางหลวงแผ่นดิน (ทล.)',
      'ทางแยก',
      'ผิวทางแห้งปกติ',
      'กลางคืน (มีไฟส่องสว่าง)',
      'รถจักรยานยนต์',
      'รถกระบะ',
      'ชนด้านข้าง / ตัดหน้า',
      'ผู้ขับขี่',
      'ชาย',
      '24',
      'ไทย',
      'ไม่สวม',
      'ไม่เกี่ยวข้อง',
      'สงสัยว่าดื่มสุรา',
      'ใช่',
      'ใช่',
      'บาดเจ็บสาหัส',
      'Admit',
    ],
    [
      'EMS-2569-102',
      new Date().toISOString().slice(0, 10),
      '08:15',
      defaultProvince,
      'สันทราย',
      'สันทรายน้อย',
      'หน้าตลาดสามแยก',
      '18.8285',
      '99.0351',
      'ทางหลวงชนบท (ทช.)',
      'ทางตรง',
      'เปียก / ลื่น',
      'กลางวัน (สว่าง)',
      'รถจักรยานยนต์',
      'ไม่มีคู่กรณี',
      'พลิกคว่ำ / เสียหลัก',
      'ผู้ขับขี่',
      'หญิง',
      '31',
      'ไทย',
      'สวมใส่',
      'ไม่เกี่ยวข้อง',
      'ไม่ดื่ม',
      'ไม่ใช่',
      'ใช่',
      'บาดเจ็บปานกลาง',
      'OPD',
    ],
  ];

  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const csv =
    '\uFEFF' + [headers.map(escape).join(','), ...sampleRows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rti-2565-import-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
