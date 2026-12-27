import {
  type AccidentIncident,
  ALCOHOL_LABELS,
  COLLISION_LABELS,
  COUNTERPARTY_LABELS,
  type CustomFieldDefinition,
  FOLLOW_UP_STAGE_LABELS,
  GENDER_LABELS,
  LIGHTING_LABELS,
  OUTCOME_LABELS,
  ROAD_GEOMETRY_LABELS,
  ROAD_TYPE_LABELS,
  SAFETY_EQUIP_LABELS,
  SEVERITY_LABELS,
  SURFACE_LABELS,
  VEHICLE_LABELS,
  VICTIM_ROLE_LABELS,
} from '../types/accident';

export type AgencyReportFormat = 'rsoc_standard' | 'hospital_is';

function escapeCsvCell(v: unknown): string {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join(
      '\n'
    );
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Exports incidents in direct Thai Road Safety Center (ศปถ. - 27 มิ.ย. 2565) standard format
 * or Hospital Trauma Surveillance (รพ. / IS-R99) de-identified format.
 */
export function exportAgencyStandardCsv(
  format: AgencyReportFormat,
  incidents: AccidentIncident[],
  customFields: CustomFieldDefinition[]
): string {
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (format === 'hospital_is') {
    const headers = [
      'รหัสเคส',
      'รหัสกลุ่มเหตุการณ์',
      'เลขรับแจ้ง_1669',
      'เลขคดี_สภ',
      'HN_โรงพยาบาล',
      'วันที่เกิดเหตุ',
      'เวลาเกิดเหตุ',
      'จังหวัด',
      'อำเภอ',
      'นำส่ง_EMS_1669',
      'เพศ',
      'อายุ(ปี)',
      'สัญชาติ',
      'บทบาทผู้บาดเจ็บ',
      'ยานพาหนะ',
      'คู่กรณี',
      'ลักษณะการชน',
      'หมวกนิรภัย',
      'เข็มขัดนิรภัย',
      'แอลกอฮอล์',
      'ความรุนแรงแรกรับ',
      'ผลการรักษา(รพ.)',
      'สถานะติดตาม_7_30_วัน',
      'หมายเหตุติดตามอาการ',
      'หน่วยงานบันทึก',
    ];

    const rows = incidents.map((inc) => [
      inc.caseCode,
      inc.crashGroupId || '-',
      inc.emsRefCode || '-',
      inc.policeCaseNo || '-',
      inc.hospitalHn || '-',
      inc.incidentDate,
      inc.incidentTime,
      inc.province,
      inc.district,
      inc.ems1669Dispatched ? 'นำส่ง 1669' : 'ไม่ได้ออกเหตุ 1669',
      GENDER_LABELS[inc.victimGender],
      inc.victimAge,
      inc.victimNationality,
      VICTIM_ROLE_LABELS[inc.victimRole],
      VEHICLE_LABELS[inc.vehicleType],
      COUNTERPARTY_LABELS[inc.counterpartyVehicle],
      COLLISION_LABELS[inc.collisionType],
      SAFETY_EQUIP_LABELS[inc.helmetUsed],
      SAFETY_EQUIP_LABELS[inc.seatbeltUsed],
      ALCOHOL_LABELS[inc.alcoholSuspected],
      SEVERITY_LABELS[inc.severity],
      OUTCOME_LABELS[inc.hospitalOutcome],
      FOLLOW_UP_STAGE_LABELS[inc.followUpStage || 'none'],
      inc.followUpNote || '-',
      inc.reporterAgency,
    ]);

    const filename = `hospital-is-trauma-report-${dateStamp}.csv`;
    downloadCsvFile(filename, headers, rows);
    return filename;
  }

  // Standard ศปถ. (27 June 2565) format
  const baseHeaders = [
    'ลำดับ',
    'รหัสเคส',
    'รหัสกลุ่มเหตุร่วมคัน',
    'เลขรับแจ้ง_1669',
    'เลขคดีตำรวจ',
    'HN_โรงพยาบาล',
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
    'ยานพาหนะผู้ประสบเหตุ',
    'คู่กรณี',
    'ลักษณะการชน',
    'บทบาท',
    'เพศ',
    'อายุ(ปี)',
    'สัญชาติ',
    'สวมหมวกนิรภัย',
    'คาดเข็มขัดนิรภัย',
    'ดื่มเครื่องดื่มแอลกอฮอล์',
    'ขับเร็วเกินกำหนด',
    'EMS_1669_ออกเหตุ',
    'ระดับความรุนแรง(27มิย65)',
    'ผลการรักษา',
    'สถานะติดตาม_30_วัน',
    'หน่วยงานรายงาน',
  ];

  const customHeaders = customFields.map((f) => f.label);
  const rows = incidents.map((inc, idx) => {
    const base = [
      idx + 1,
      inc.caseCode,
      inc.crashGroupId || '-',
      inc.emsRefCode || '-',
      inc.policeCaseNo || '-',
      inc.hospitalHn || '-',
      inc.incidentDate,
      inc.incidentTime,
      inc.province,
      inc.district,
      inc.subdistrict || '-',
      inc.locationDetail,
      inc.lat,
      inc.lng,
      ROAD_TYPE_LABELS[inc.roadType],
      ROAD_GEOMETRY_LABELS[inc.roadGeometry],
      SURFACE_LABELS[inc.surfaceCondition],
      LIGHTING_LABELS[inc.lightingCondition],
      VEHICLE_LABELS[inc.vehicleType],
      COUNTERPARTY_LABELS[inc.counterpartyVehicle],
      COLLISION_LABELS[inc.collisionType],
      VICTIM_ROLE_LABELS[inc.victimRole],
      GENDER_LABELS[inc.victimGender],
      inc.victimAge,
      inc.victimNationality,
      SAFETY_EQUIP_LABELS[inc.helmetUsed],
      SAFETY_EQUIP_LABELS[inc.seatbeltUsed],
      ALCOHOL_LABELS[inc.alcoholSuspected],
      inc.speedingSuspected ? 'ใช่' : 'ไม่ใช่',
      inc.ems1669Dispatched ? 'ใช่' : 'ไม่ใช่',
      SEVERITY_LABELS[inc.severity],
      OUTCOME_LABELS[inc.hospitalOutcome],
      FOLLOW_UP_STAGE_LABELS[inc.followUpStage || 'none'],
      inc.reporterAgency,
    ];
    const extra = customFields.map((f) => inc.customValues?.[f.fieldKey] ?? '');
    return [...base, ...extra];
  });

  const filename = `rsoc-2565-standard-report-${dateStamp}.csv`;
  downloadCsvFile(filename, [...baseHeaders, ...customHeaders], rows);
  return filename;
}
