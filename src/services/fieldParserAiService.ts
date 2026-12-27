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
  incidentTime?: string;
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

  const idToken = await user.getIdToken();
  const response = await fetch('/api/parse-field-note', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ rawNote: trimmed }),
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
    incidentTime: data.incidentTime || '',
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
  };
}
