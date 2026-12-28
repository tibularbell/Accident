export type UserRole = 'admin' | 'officer' | 'pending';
export type UserStatus = 'active' | 'pending' | 'suspended';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  agency: string;
  assignedProvince?: string;
  role: UserRole;
  status: UserStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FormSection = 'incident' | 'victim' | 'vehicle' | 'risk_road' | 'injury';
export type CustomFieldType = 'text' | 'number' | 'select' | 'boolean' | 'date';

export interface CustomFieldDefinition {
  id: string;
  fieldKey: string;
  label: string;
  section: FormSection;
  fieldType: CustomFieldType;
  options: string[];
  required: boolean;
  enabled: boolean;
  order: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RoadType = 'highway' | 'rural_road' | 'urban_road' | 'local_soi' | 'other';
export type RoadGeometry = 'straight' | 'curve' | 'intersection' | 'u_turn' | 'bridge' | 'slope' | 'other';
export type SurfaceCondition = 'dry' | 'wet' | 'damaged' | 'other';
export type LightingCondition = 'daylight' | 'lit_night' | 'dark_night' | 'dusk_dawn';
export type VictimRole = 'driver' | 'passenger' | 'pedestrian' | 'other';
export type VictimGender = 'male' | 'female' | 'other' | 'unknown';
export type VehicleType =
  | 'motorcycle'
  | 'sedan'
  | 'pickup'
  | 'van_bus'
  | 'truck'
  | 'bicycle'
  | 'pedestrian_none'
  | 'other';
export type CounterpartyVehicle =
  | 'none_self'
  | 'motorcycle'
  | 'sedan'
  | 'pickup'
  | 'truck'
  | 'bus'
  | 'pedestrian'
  | 'fixed_object'
  | 'other';
export type CollisionType =
  | 'overturn'
  | 'rear_end'
  | 'head_on'
  | 'side_impact'
  | 'hit_object'
  | 'hit_pedestrian'
  | 'other';
export type SafetyEquipUsage = 'yes' | 'no' | 'na' | 'unknown';
export type AlcoholStatus =
  | 'none'
  | 'suspected'
  | 'tested_over_limit'
  | 'tested_under_limit'
  | 'unknown';
export type SeverityLevel =
  | 'minor'
  | 'moderate'
  | 'severe'
  | 'fatal_scene'
  | 'fatal_transit'
  | 'fatal_hospital'
  | 'fatal_30d';
export type HospitalOutcome = 'outpatient' | 'admit' | 'refer' | 'deceased' | 'unknown';
export type FollowUpStage = 'none' | 'day7_checked' | 'day30_completed';

export interface AccidentIncident {
  id: string;
  caseCode: string;
  crashGroupId?: string;
  emsRefCode?: string;
  policeCaseNo?: string;
  hospitalHn?: string;
  incidentDate: string;
  incidentTime: string;
  province: string;
  district: string;
  subdistrict: string;
  locationDetail: string;
  lat: number;
  lng: number;
  roadType: RoadType;
  roadGeometry: RoadGeometry;
  surfaceCondition: SurfaceCondition;
  lightingCondition: LightingCondition;
  victimRole: VictimRole;
  victimGender: VictimGender;
  victimAge: number;
  victimNationality: string;
  vehicleType: VehicleType;
  counterpartyVehicle: CounterpartyVehicle;
  collisionType: CollisionType;
  helmetUsed: SafetyEquipUsage;
  seatbeltUsed: SafetyEquipUsage;
  alcoholSuspected: AlcoholStatus;
  speedingSuspected: boolean;
  ems1669Dispatched: boolean;
  severity: SeverityLevel;
  hospitalOutcome: HospitalOutcome;
  followUpStage?: FollowUpStage;
  followUpNote?: string;
  customValues: Record<string, string | number | boolean>;
  reportedBy: string;
  reporterAgency: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VictimPII {
  fullName: string;
  nationalIdRef: string;
  phoneNumber: string;
  homeAddress: string;
  medicalNote: string;
  reportedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AuditAction =
  | 'create_incident'
  | 'update_incident'
  | 'delete_incident'
  | 'update_user_role'
  | 'manage_field'
  | 'export_csv'
  | 'manage_hotspot_action'
  | 'upload_scene_photo'
  | 'merge_incidents'
  | 'manage_meeting_minutes';

export interface AuditLog {
  id: string;
  action: AuditAction;
  targetId: string;
  summary: string;
  actorUid: string;
  actorName: string;
  createdAt?: unknown;
}

export interface ScenePhoto {
  id: string;
  caption: string;
  imageDataUrl: string;
  blurCount: number;
  reportedBy: string;
  createdAt?: unknown;
}

export type HotspotActionStatus = 'pending' | 'in_progress' | 'done';
export type HotspotActionPriority = 'critical' | 'high' | 'normal';

export interface HotspotAction {
  id: string;
  title: string;
  areaLabel: string;
  province: string;
  locationDetail: string;
  status: HotspotActionStatus;
  priority: HotspotActionPriority;
  responsibleUnit: string;
  behaviorDriver: string;
  targetDate: string;
  completedDate?: string;
  progressNote: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const HOTSPOT_STATUS_LABELS: Record<HotspotActionStatus, string> = {
  pending: 'รอดำเนินการ',
  in_progress: 'กำลังแก้ไข',
  done: 'เสร็จสิ้นแล้ว',
};

export const HOTSPOT_PRIORITY_LABELS: Record<HotspotActionPriority, string> = {
  critical: 'วิกฤต',
  high: 'สูง',
  normal: 'ปกติ',
};

export type MeetingMinutesStatus = 'draft' | 'approved';

export interface MeetingKpiSnapshot {
  total: number;
  fatal: number;
  severe: number;
  emsPct: number;
  helmetPct: number;
  alcoholPct: number;
  actionsDone: number;
  actionsTotal: number;
}

export interface MeetingMinutes {
  id: string;
  monthKey: string;
  title: string;
  meetingDate: string;
  province: string;
  chairperson: string;
  attendeesSummary: string;
  agendaSummary: string;
  resolutionsText: string;
  kpiSnapshot: MeetingKpiSnapshot;
  status: MeetingMinutesStatus;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const MEETING_STATUS_LABELS: Record<MeetingMinutesStatus, string> = {
  draft: 'ฉบับร่าง',
  approved: 'รับรองมติแล้ว',
};

export const BLUEPRINT_LIMITS = {
  uidMax: 128,
  displayNameMax: 120,
  emailMax: 180,
  agencyMax: 160,
  fieldKeyMax: 64,
  fieldLabelMax: 120,
  fieldOptionsMax: 20,
  caseCodeMax: 40,
  refCodeMax: 40,
  crashGroupIdMax: 64,
  followUpNoteMax: 300,
  provinceMax: 80,
  districtMax: 80,
  subdistrictMax: 80,
  locationDetailMax: 300,
  nationalityMax: 60,
  fullNameMax: 160,
  nationalIdRefMax: 40,
  phoneMax: 32,
  homeAddressMax: 300,
  medicalNoteMax: 600,
  summaryMax: 300,
  photoCaptionMax: 160,
  photoDataUrlMax: 260000,
  actionTitleMax: 160,
  actionLocationMax: 240,
  actionBehaviorMax: 200,
  actionNoteMax: 400,
  meetingTitleMax: 160,
  meetingChairMax: 120,
  meetingAttendeesMax: 400,
  meetingAgendaMax: 1200,
  meetingResolutionsMax: 2000,
} as const;

export const BLUEPRINT_PATTERNS = {
  id: /^[a-zA-Z0-9_-]+$/,
  caseCode: /^[a-zA-Z0-9_-]+$/,
  date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  monthKey: /^[0-9]{4}-[0-9]{2}$/,
  time: /^[0-9]{2}:[0-9]{2}$/,
  fieldKey: /^[a-zA-Z0-9_]+$/,
} as const;

export const SEVERITY_LABELS: Record<SeverityLevel, string> = {
  minor: 'บาดเจ็บเล็กน้อย (ไม่ Admit)',
  moderate: 'บาดเจ็บปานกลาง',
  severe: 'บาดเจ็บสาหัส (Admit/วิกฤต)',
  fatal_scene: 'เสียชีวิต ณ จุดเกิดเหตุ',
  fatal_transit: 'เสียชีวิตระหว่างนำส่ง',
  fatal_hospital: 'เสียชีวิตที่โรงพยาบาล',
  fatal_30d: 'เสียชีวิตภายใน 30 วัน',
};

export const SEVERITY_SHORT_LABELS: Record<SeverityLevel, string> = {
  minor: 'เล็กน้อย',
  moderate: 'ปานกลาง',
  severe: 'สาหัส',
  fatal_scene: 'เสียชีวิตจุดเกิดเหตุ',
  fatal_transit: 'เสียชีวิตระหว่างนำส่ง',
  fatal_hospital: 'เสียชีวิตที่ รพ.',
  fatal_30d: 'เสียชีวิตใน 30 วัน',
};

export const VEHICLE_LABELS: Record<VehicleType, string> = {
  motorcycle: 'รถจักรยานยนต์',
  sedan: 'รถยนต์นั่งส่วนบุคคล',
  pickup: 'รถกระบะ',
  van_bus: 'รถตู้ / รถโดยสาร',
  truck: 'รถบรรทุก',
  bicycle: 'รถจักรยาน',
  pedestrian_none: 'เดินเท้า (ไม่มียานพาหนะ)',
  other: 'ยานพาหนะอื่น ๆ',
};

export const COUNTERPARTY_LABELS: Record<CounterpartyVehicle, string> = {
  none_self: 'ไม่มีคู่กรณี (ล้มเอง/เสียหลัก)',
  motorcycle: 'รถจักรยานยนต์',
  sedan: 'รถยนต์นั่งส่วนบุคคล',
  pickup: 'รถกระบะ',
  truck: 'รถบรรทุก',
  bus: 'รถโดยสาร',
  pedestrian: 'คนเดินเท้า',
  fixed_object: 'เสาไฟฟ้า / ต้นไม้ / สิ่งกีดขวาง',
  other: 'อื่น ๆ',
};

export const COLLISION_LABELS: Record<CollisionType, string> = {
  overturn: 'พลิกคว่ำ / เสียหลัก',
  rear_end: 'ชนท้าย',
  head_on: 'ชนประสานงา',
  side_impact: 'ชนด้านข้าง / ตัดหน้า',
  hit_object: 'ชนสิ่งกีดขวาง / ตกข้างทาง',
  hit_pedestrian: 'ชนคนเดินเท้า',
  other: 'ลักษณะอื่น ๆ',
};

export const ROAD_TYPE_LABELS: Record<RoadType, string> = {
  highway: 'ทางหลวงแผ่นดิน (ทล.)',
  rural_road: 'ทางหลวงชนบท (ทช.)',
  urban_road: 'ถนนในเขตเมือง / เทศบาล',
  local_soi: 'ถนน อบต. / หมู่บ้าน / ซอย',
  other: 'เส้นทางอื่น ๆ',
};

export const ROAD_GEOMETRY_LABELS: Record<RoadGeometry, string> = {
  straight: 'ทางตรง',
  curve: 'ทางโค้ง',
  intersection: 'ทางแยก',
  u_turn: 'จุดกลับรถ',
  bridge: 'บนสะพาน / ทางต่างระดับ',
  slope: 'ทางลาดชัน',
  other: 'ลักษณะอื่น ๆ',
};

export const SURFACE_LABELS: Record<SurfaceCondition, string> = {
  dry: 'ผิวทางแห้งปกติ',
  wet: 'เปียก / ลื่น / น้ำท่วมขัง',
  damaged: 'ชำรุด / หลุมบ่อ / กำลังก่อสร้าง',
  other: 'สภาพอื่น ๆ',
};

export const LIGHTING_LABELS: Record<LightingCondition, string> = {
  daylight: 'กลางวัน (สว่าง)',
  lit_night: 'กลางคืน (มีไฟส่องสว่าง)',
  dark_night: 'กลางคืน (มืด / ไม่มีไฟส่องสว่าง)',
  dusk_dawn: 'โพล้เพล้ / เช้ามืด',
};

export const VICTIM_ROLE_LABELS: Record<VictimRole, string> = {
  driver: 'ผู้ขับขี่',
  passenger: 'ผู้โดยสาร',
  pedestrian: 'คนเดินเท้า',
  other: 'อื่น ๆ',
};

export const GENDER_LABELS: Record<VictimGender, string> = {
  male: 'ชาย',
  female: 'หญิง',
  other: 'อื่น ๆ',
  unknown: 'ไม่ระบุ',
};

export const SAFETY_EQUIP_LABELS: Record<SafetyEquipUsage, string> = {
  yes: 'ใช้ / สวมใส่',
  no: 'ไม่ใช้ / ไม่สวมใส่',
  na: 'ไม่เกี่ยวข้อง',
  unknown: 'ไม่ทราบ',
};

export const ALCOHOL_LABELS: Record<AlcoholStatus, string> = {
  none: 'ไม่ดื่ม',
  suspected: 'สงสัยว่าดื่มสุรา',
  tested_over_limit: 'ตรวจพบแอลกอฮอล์เกินกำหนด',
  tested_under_limit: 'ตรวจพบแต่ไม่เกินกำหนด',
  unknown: 'ไม่ทราบ / รอผลตรวจ',
};

export const OUTCOME_LABELS: Record<HospitalOutcome, string> = {
  outpatient: 'รักษาแบบผู้ป่วยนอก (OPD)',
  admit: 'รับไว้รักษาตัว (Admit)',
  refer: 'ส่งต่อสถานพยาบาลอื่น (Refer)',
  deceased: 'เสียชีวิต',
  unknown: 'อยู่ระหว่างติดตามผล',
};

export const FOLLOW_UP_STAGE_LABELS: Record<FollowUpStage, string> = {
  none: 'ยังไม่บันทึกผลติดตาม',
  day7_checked: 'ติดตามครบ 7 วันแล้ว',
  day30_completed: 'ปิดเคสติดตาม 30 วันสมบูรณ์',
};

export const SECTION_LABELS: Record<FormSection, string> = {
  incident: 'หมวด 1: ข้อมูลเหตุการณ์และพิกัด',
  victim: 'หมวด 2: ข้อมูลผู้ประสบเหตุ',
  vehicle: 'หมวด 3: ยานพาหนะและคู่กรณี',
  risk_road: 'หมวด 4: พฤติกรรมเสี่ยงและสภาพถนน',
  injury: 'หมวด 5: ความรุนแรงและผลการรักษา',
};

export const THAI_PROVINCES = [
  'กรุงเทพมหานคร',
  'กระบี่',
  'กาญจนบุรี',
  'กาฬสินธุ์',
  'กำแพงเพชร',
  'ขอนแก่น',
  'จันทบุรี',
  'ฉะเชิงเทรา',
  'ชลบุรี',
  'ชัยนาท',
  'ชัยภูมิ',
  'ชุมพร',
  'เชียงราย',
  'เชียงใหม่',
  'ตรัง',
  'ตราด',
  'ตาก',
  'นครนายก',
  'นครปฐม',
  'นครพนม',
  'นครราชสีมา',
  'นครศรีธรรมราช',
  'นครสวรรค์',
  'นนทบุรี',
  'นราธิวาส',
  'น่าน',
  'บึงกาฬ',
  'บุรีรัมย์',
  'ปทุมธานี',
  'ประจวบคีรีขันธ์',
  'ปราจีนบุรี',
  'ปัตตานี',
  'พระนครศรีอยุธยา',
  'พะเยา',
  'พังงา',
  'พัทลุง',
  'พิจิตร',
  'พิษณุโลก',
  'เพชรบุรี',
  'เพชรบูรณ์',
  'แพร่',
  'ภูเก็ต',
  'มหาสารคาม',
  'มุกดาหาร',
  'แม่ฮ่องสอน',
  'ยโสธร',
  'ยะลา',
  'ร้อยเอ็ด',
  'ระนอง',
  'ระยอง',
  'ราชบุรี',
  'ลพบุรี',
  'ลำปาง',
  'ลำพูน',
  'เลย',
  'ศรีสะเกษ',
  'สกลนคร',
  'สงขลา',
  'สตูล',
  'สมุทรปราการ',
  'สมุทรสงคราม',
  'สมุทรสาคร',
  'สระแก้ว',
  'สระบุรี',
  'สิงห์บุรี',
  'สุโขทัย',
  'สุพรรณบุรี',
  'สุราษฎร์ธานี',
  'สุรินทร์',
  'หนองคาย',
  'หนองบัวลำภู',
  'อ่างทอง',
  'อำนาจเจริญ',
  'อุดรธานี',
  'อุตรดิตถ์',
  'อุทัยธานี',
  'อุบลราชธานี',
] as const;

export function isFatalSeverity(severity: SeverityLevel): boolean {
  return (
    severity === 'fatal_scene' ||
    severity === 'fatal_transit' ||
    severity === 'fatal_hospital' ||
    severity === 'fatal_30d'
  );
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}
