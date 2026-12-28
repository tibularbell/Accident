import { auth } from '../firebase';
import {
  type AlcoholStatus,
  type CollisionType,
  type CounterpartyVehicle,
  type HospitalOutcome,
  type LightingCondition,
  type RoadGeometry,
  type RoadType,
  type SafetyEquipUsage,
  type SeverityLevel,
  type SurfaceCondition,
  type VehicleType,
  type VictimGender,
  type VictimRole,
} from '../types/accident';

export interface ParsedFieldNote {
  conciseSummary: string;
  province?: string;
  district?: string;
  subdistrict?: string;
  locationDetail?: string;
  incidentDate?: string;
  incidentTime?: string;
  emsRefCode?: string;
  policeCaseNo?: string;
  hospitalHn?: string;
  roadType?: RoadType | '';
  roadGeometry?: RoadGeometry | '';
  surfaceCondition?: SurfaceCondition | '';
  lightingCondition?: LightingCondition | '';
  victimRole?: VictimRole | '';
  victimGender?: VictimGender | '';
  victimAge?: number;
  vehicleType?: VehicleType | '';
  counterpartyVehicle?: CounterpartyVehicle | '';
  collisionType?: CollisionType | '';
  helmetUsed?: SafetyEquipUsage | '';
  seatbeltUsed?: SafetyEquipUsage | '';
  alcoholSuspected?: AlcoholStatus | '';
  speedingSuspected?: boolean;
  ems1669Dispatched?: boolean;
  severity?: SeverityLevel | '';
  hospitalOutcome?: HospitalOutcome | '';
  detectedSignals: string[];
  redactedCount?: number;
}

/**
 * Redacts obvious Thai 13-digit national IDs and phone numbers on the client
 * before sending pasted chat text to the server-side AI extraction route.
 */
export function maskPotentialPii(rawText: string): { masked: string; count: number } {
  let count = 0;
  // Thai 13-digit ID (with or without dashes/spaces)
  let masked = rawText.replace(
    /\b\d[\s-]?\d{4}[\s-]?\d{5}[\s-]?\d{2}[\s-]?\d\b/g,
    () => {
      count += 1;
      return '[ปกปิดเลขบัตร]';
    }
  );
  // Thai mobile/landline phone numbers (06/08/09/02 etc.)
  masked = masked.replace(/\b0\d{1,2}[\s-]?\d{3}[\s-]?\d{3,4}\b/g, () => {
    count += 1;
    return '[ปกปิดเบอร์โทร]';
  });
  return { masked, count };
}

export async function parseFieldVoiceNote(rawNote: string): Promise<ParsedFieldNote> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งานการถอดข้อความด้วย AI');
  }

  const trimmed = rawNote.trim();
  if (trimmed.length < 6) {
    throw new Error('กรุณาพูดหรือพิมพ์ข้อความเหตุการณ์อย่างน้อย 6 ตัวอักษร');
  }

  const { masked, count: redactedCount } = maskPotentialPii(trimmed);
  const idToken = await user.getIdToken();
  const response = await fetch('/api/parse-field-note', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ rawNote: masked }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<ParsedFieldNote> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || `ไม่สามารถถอดข้อความด้วย AI ได้ (HTTP ${response.status})`);
  }

  return {
    conciseSummary: data.conciseSummary || '',
    province: data.province || '',
    district: data.district || '',
    subdistrict: data.subdistrict || '',
    locationDetail: data.locationDetail || '',
    incidentDate: data.incidentDate || '',
    incidentTime: data.incidentTime || '',
    emsRefCode: data.emsRefCode || '',
    policeCaseNo: data.policeCaseNo || '',
    hospitalHn: data.hospitalHn || '',
    roadType: data.roadType || '',
    roadGeometry: data.roadGeometry || '',
    surfaceCondition: data.surfaceCondition || '',
    lightingCondition: data.lightingCondition || '',
    victimRole: data.victimRole || '',
    victimGender: data.victimGender || '',
    victimAge: typeof data.victimAge === 'number' ? data.victimAge : undefined,
    vehicleType: data.vehicleType || '',
    counterpartyVehicle: data.counterpartyVehicle || '',
    collisionType: data.collisionType || '',
    helmetUsed: data.helmetUsed || '',
    seatbeltUsed: data.seatbeltUsed || '',
    alcoholSuspected: data.alcoholSuspected || '',
    speedingSuspected:
      typeof data.speedingSuspected === 'boolean' ? data.speedingSuspected : undefined,
    ems1669Dispatched:
      typeof data.ems1669Dispatched === 'boolean' ? data.ems1669Dispatched : undefined,
    severity: data.severity || '',
    hospitalOutcome: data.hospitalOutcome || '',
    detectedSignals: Array.isArray(data.detectedSignals) ? data.detectedSignals : [],
    redactedCount,
  };
}

