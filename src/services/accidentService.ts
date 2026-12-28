import { type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  type AccidentIncident,
  type AuditAction,
  type AuditLog,
  BLUEPRINT_LIMITS,
  BLUEPRINT_PATTERNS,
  clampString,
  type CustomFieldDefinition,
  type FollowUpStage,
  type HospitalOutcome,
  type HotspotAction,
  type HotspotActionPriority,
  type HotspotActionStatus,
  type MeetingKpiSnapshot,
  type MeetingMinutes,
  type MeetingMinutesStatus,
  type ScenePhoto,
  type SeverityLevel,
  type UserProfile,
  type UserRole,
  type UserStatus,
  type VictimPII,
} from '../types/accident';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'tibularbell@gmail.com';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function ensureUserProfile(user: User): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    const isAdminEmail =
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
      user.emailVerified;

    if (!snap.exists()) {
      const displayName = clampString(
        user.displayName || user.email?.split('@')[0] || 'ผู้ใช้งาน',
        BLUEPRINT_LIMITS.displayNameMax
      );
      const email = clampString(user.email || 'unknown@example.com', BLUEPRINT_LIMITS.emailMax);

      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        agency: isAdminEmail ? 'ศูนย์อำนวยการความปลอดภัยทางถนน (Admin)' : 'รอระบุหน่วยงาน',
        role: isAdminEmail ? 'admin' : 'pending',
        status: isAdminEmail ? 'active' : 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (isAdminEmail) {
      const adminRef = doc(db, 'admins', user.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          email: clampString(user.email || BOOTSTRAPPED_ADMIN_EMAIL, BLUEPRINT_LIMITS.emailMax),
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  return onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as UserProfile);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeIncidents(
  onData: (items: AccidentIncident[]) => void,
  onError: (err: Error) => void,
  maxLimit = 200,
  scopedProvince?: string
): Unsubscribe {
  const path = 'incidents';
  const isScoped = Boolean(scopedProvince && scopedProvince !== 'all');
  const q = isScoped
    ? query(
        collection(db, path),
        where('province', '==', scopedProvince),
        limit(maxLimit)
      )
    : query(
        collection(db, path),
        orderBy('incidentDate', 'desc'),
        limit(maxLimit)
      );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: AccidentIncident[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<AccidentIncident, 'id'>),
        id: d.id,
      }));
      if (isScoped) {
        rows.sort((a, b) =>
          `${b.incidentDate} ${b.incidentTime}`.localeCompare(
            `${a.incidentDate} ${a.incidentTime}`
          )
        );
      }
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeFormFields(
  onData: (fields: CustomFieldDefinition[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'form_fields';
  const q = query(collection(db, path), orderBy('order', 'asc'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: CustomFieldDefinition[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CustomFieldDefinition, 'id'>),
        id: d.id,
      }));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateOwnProfile(
  uid: string,
  displayName: string,
  agency: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampString(displayName || 'เจ้าหน้าที่', BLUEPRINT_LIMITS.displayNameMax),
      agency: clampString(agency || 'ไม่ระบุหน่วยงาน', BLUEPRINT_LIMITS.agencyMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserAccess(
  targetUser: UserProfile,
  role: UserRole,
  status: UserStatus,
  agency: string,
  actor: UserProfile,
  assignedProvince?: string
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    const updatePayload: Record<string, unknown> = {
      role,
      status,
      agency: clampString(agency || targetUser.agency, BLUEPRINT_LIMITS.agencyMax),
      updatedAt: serverTimestamp(),
    };
    if (assignedProvince !== undefined) {
      updatePayload.assignedProvince = clampString(
        assignedProvince === 'all' ? '' : assignedProvince,
        BLUEPRINT_LIMITS.provinceMax
      );
    }
    batch.update(doc(db, 'users', targetUser.uid), updatePayload);

    if (role === 'admin' && status === 'active') {
      batch.set(doc(db, 'admins', targetUser.uid), {
        email: clampString(targetUser.email, BLUEPRINT_LIMITS.emailMax),
        grantedBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    } else if (targetUser.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      batch.delete(doc(db, 'admins', targetUser.uid));
    }

    const logId = makeSafeId('log');
    batch.set(doc(db, 'audit_logs', logId), {
      action: 'update_user_role' as AuditAction,
      targetId: targetUser.uid,
      summary: clampString(
        `อัปเดตสิทธิ์ ${targetUser.email} เป็น ${role} (${status})`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function sanitizeCustomValues(
  raw: Record<string, string | number | boolean>
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  const entries = Object.entries(raw).slice(0, 30);
  for (const [k, v] of entries) {
    if (!BLUEPRINT_PATTERNS.fieldKey.test(k)) continue;
    if (typeof v === 'string') {
      out[k] = v.trim().slice(0, 200);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
    } else if (typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

export type IncidentDraftInput = Omit<
  AccidentIncident,
  'id' | 'reportedBy' | 'createdAt' | 'updatedAt'
>;

export type VictimPIIDraftInput = Omit<
  VictimPII,
  'reportedBy' | 'createdAt' | 'updatedAt'
>;

export async function saveIncidentWithPII(
  existingIncident: AccidentIncident | null,
  incidentInput: IncidentDraftInput,
  piiInput: VictimPIIDraftInput,
  actor: UserProfile
): Promise<string> {
  const isEdit = Boolean(existingIncident);
  const incidentId = existingIncident?.id ?? makeSafeId('inc');
  const path = `incidents/${incidentId}`;

  const safeCaseCode = BLUEPRINT_PATTERNS.caseCode.test(incidentInput.caseCode)
    ? clampString(incidentInput.caseCode, BLUEPRINT_LIMITS.caseCodeMax)
    : `RTI-${Date.now().toString().slice(-6)}`;

  const safeDate = BLUEPRINT_PATTERNS.date.test(incidentInput.incidentDate)
    ? incidentInput.incidentDate
    : new Date().toISOString().slice(0, 10);

  const safeTime = BLUEPRINT_PATTERNS.time.test(incidentInput.incidentTime)
    ? incidentInput.incidentTime
    : '12:00';

  const safeLat = Number.isFinite(incidentInput.lat)
    ? Math.max(-90, Math.min(90, Number(incidentInput.lat.toFixed(6))))
    : 13.7563;
  const safeLng = Number.isFinite(incidentInput.lng)
    ? Math.max(-180, Math.min(180, Number(incidentInput.lng.toFixed(6))))
    : 100.5018;

  const safeAge = Number.isFinite(incidentInput.victimAge)
    ? Math.max(0, Math.min(125, Math.round(incidentInput.victimAge)))
    : 0;

  const cleanGroupId = (incidentInput.crashGroupId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.crashGroupIdMax);

  const safeFollowUpStage: FollowUpStage =
    incidentInput.followUpStage === 'day7_checked' || incidentInput.followUpStage === 'day30_completed'
      ? incidentInput.followUpStage
      : 'none';

  const incidentPayload = {
    caseCode: existingIncident ? existingIncident.caseCode : safeCaseCode,
    crashGroupId: cleanGroupId,
    emsRefCode: clampString(incidentInput.emsRefCode || '', BLUEPRINT_LIMITS.refCodeMax),
    policeCaseNo: clampString(incidentInput.policeCaseNo || '', BLUEPRINT_LIMITS.refCodeMax),
    hospitalHn: clampString(incidentInput.hospitalHn || '', BLUEPRINT_LIMITS.refCodeMax),
    incidentDate: safeDate,
    incidentTime: safeTime,
    province: clampString(incidentInput.province || 'กรุงเทพมหานคร', BLUEPRINT_LIMITS.provinceMax),
    district: clampString(incidentInput.district || 'เมือง', BLUEPRINT_LIMITS.districtMax),
    subdistrict: clampString(incidentInput.subdistrict || '', BLUEPRINT_LIMITS.subdistrictMax),
    locationDetail: clampString(incidentInput.locationDetail || 'ไม่ระบุจุดเกิดเหตุ', BLUEPRINT_LIMITS.locationDetailMax),
    lat: safeLat,
    lng: safeLng,
    roadType: incidentInput.roadType,
    roadGeometry: incidentInput.roadGeometry,
    surfaceCondition: incidentInput.surfaceCondition,
    lightingCondition: incidentInput.lightingCondition,
    victimRole: incidentInput.victimRole,
    victimGender: incidentInput.victimGender,
    victimAge: safeAge,
    victimNationality: clampString(incidentInput.victimNationality || 'ไทย', BLUEPRINT_LIMITS.nationalityMax),
    vehicleType: incidentInput.vehicleType,
    counterpartyVehicle: incidentInput.counterpartyVehicle,
    collisionType: incidentInput.collisionType,
    helmetUsed: incidentInput.helmetUsed,
    seatbeltUsed: incidentInput.seatbeltUsed,
    alcoholSuspected: incidentInput.alcoholSuspected,
    speedingSuspected: Boolean(incidentInput.speedingSuspected),
    ems1669Dispatched: Boolean(incidentInput.ems1669Dispatched),
    severity: incidentInput.severity,
    hospitalOutcome: incidentInput.hospitalOutcome,
    followUpStage: safeFollowUpStage,
    followUpNote: clampString(incidentInput.followUpNote || '', BLUEPRINT_LIMITS.followUpNoteMax),
    customValues: sanitizeCustomValues(incidentInput.customValues || {}),
    reportedBy: existingIncident ? existingIncident.reportedBy : actor.uid,
    reporterAgency: clampString(incidentInput.reporterAgency || actor.agency, BLUEPRINT_LIMITS.agencyMax),
    updatedAt: serverTimestamp(),
  };

  const piiPayload = {
    fullName: clampString(piiInput.fullName || '', BLUEPRINT_LIMITS.fullNameMax),
    nationalIdRef: clampString(piiInput.nationalIdRef || '', BLUEPRINT_LIMITS.nationalIdRefMax),
    phoneNumber: clampString(piiInput.phoneNumber || '', BLUEPRINT_LIMITS.phoneMax),
    homeAddress: clampString(piiInput.homeAddress || '', BLUEPRINT_LIMITS.homeAddressMax),
    medicalNote: clampString(piiInput.medicalNote || '', BLUEPRINT_LIMITS.medicalNoteMax),
    reportedBy: existingIncident ? existingIncident.reportedBy : actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    const incRef = doc(db, 'incidents', incidentId);
    const piiRef = doc(db, 'incidents', incidentId, 'pii', 'victim');
    const logRef = doc(db, 'audit_logs', makeSafeId('log'));

    if (isEdit) {
      batch.update(incRef, incidentPayload);
      const existingPii = await getDoc(piiRef).catch(() => null);
      if (existingPii && existingPii.exists()) {
        batch.update(piiRef, piiPayload);
      } else {
        batch.set(piiRef, { ...piiPayload, createdAt: serverTimestamp() });
      }
    } else {
      batch.set(incRef, { ...incidentPayload, createdAt: serverTimestamp() });
      batch.set(piiRef, { ...piiPayload, createdAt: serverTimestamp() });
    }

    batch.set(logRef, {
      action: (isEdit ? 'update_incident' : 'create_incident') as AuditAction,
      targetId: incidentId,
      summary: clampString(
        `${isEdit ? 'แก้ไข' : 'บันทึก'}เคส ${incidentPayload.caseCode} (${incidentPayload.province})`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return incidentId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function loadVictimPII(incidentId: string): Promise<VictimPII | null> {
  const path = `incidents/${incidentId}/pii/victim`;
  try {
    const snap = await getDoc(doc(db, 'incidents', incidentId, 'pii', 'victim'));
    return snap.exists() ? (snap.data() as VictimPII) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateIncidentFollowUp(
  incident: AccidentIncident,
  severity: SeverityLevel,
  hospitalOutcome: HospitalOutcome,
  followUpStage: FollowUpStage,
  followUpNote: string,
  actor: UserProfile
): Promise<void> {
  const path = `incidents/${incident.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'incidents', incident.id), {
      severity,
      hospitalOutcome,
      followUpStage,
      followUpNote: clampString(followUpNote || '', BLUEPRINT_LIMITS.followUpNoteMax),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'update_incident' as AuditAction,
      targetId: incident.id,
      summary: clampString(
        `อัปเดตผลติดตาม ${incident.caseCode}: ${followUpStage} / ${hospitalOutcome}`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteIncidentRecord(
  incidentId: string,
  caseCode: string,
  actor: UserProfile
): Promise<void> {
  const path = `incidents/${incidentId}`;
  try {
    const piiRef = doc(db, 'incidents', incidentId, 'pii', 'victim');
    const piiSnap = await getDoc(piiRef).catch(() => null);

    const batch = writeBatch(db);
    if (piiSnap && piiSnap.exists()) {
      batch.delete(piiRef);
    }
    batch.delete(doc(db, 'incidents', incidentId));
    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'delete_incident' as AuditAction,
      targetId: incidentId,
      summary: clampString(`ลบเคส ${caseCode}`, BLUEPRINT_LIMITS.summaryMax),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCustomField(
  existingField: CustomFieldDefinition | null,
  input: Omit<CustomFieldDefinition, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  const fieldId = existingField?.id ?? makeSafeId('fld');
  const path = `form_fields/${fieldId}`;

  const cleanKey = input.fieldKey.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, BLUEPRINT_LIMITS.fieldKeyMax) || `field_${Date.now()}`;
  const cleanOptions = input.options
    .map((o) => o.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, BLUEPRINT_LIMITS.fieldOptionsMax);

  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'form_fields', fieldId);

    if (existingField) {
      batch.update(ref, {
        label: clampString(input.label, BLUEPRINT_LIMITS.fieldLabelMax),
        section: input.section,
        fieldType: input.fieldType,
        options: cleanOptions,
        required: Boolean(input.required),
        enabled: Boolean(input.enabled),
        order: Math.max(0, Math.min(999, Math.round(input.order))),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        fieldKey: cleanKey,
        label: clampString(input.label, BLUEPRINT_LIMITS.fieldLabelMax),
        section: input.section,
        fieldType: input.fieldType,
        options: cleanOptions,
        required: Boolean(input.required),
        enabled: Boolean(input.enabled),
        order: Math.max(0, Math.min(999, Math.round(input.order))),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'manage_field' as AuditAction,
      targetId: fieldId,
      summary: clampString(
        `${existingField ? 'แก้ไข' : 'เพิ่ม'}ฟิลด์กำหนดเอง "${input.label}"`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, existingField ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCustomField(
  fieldId: string,
  label: string,
  actor: UserProfile
): Promise<void> {
  const path = `form_fields/${fieldId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'form_fields', fieldId));
    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'manage_field' as AuditAction,
      targetId: fieldId,
      summary: clampString(`ลบฟิลด์กำหนดเอง "${label}"`, BLUEPRINT_LIMITS.summaryMax),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  const path = 'audit_logs';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<AuditLog, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function logCsvExport(count: number, actor: UserProfile): Promise<void> {
  const logId = makeSafeId('log');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      action: 'export_csv' as AuditAction,
      targetId: 'csv_export',
      summary: clampString(`ส่งออกรายงาน CSV จำนวน ${count} รายการ`, BLUEPRINT_LIMITS.summaryMax),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${logId}`);
  }
}

export async function seedSampleIncidents(actor: UserProfile): Promise<number> {
  const today = new Date();
  const fmtDate = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString().slice(0, 10);
  };

  const samples: Array<{
    incident: IncidentDraftInput;
    pii: VictimPIIDraftInput;
  }> = [
    {
      incident: {
        caseCode: `RTI-2565-001`,
        crashGroupId: 'GRP-2565-BKK01',
        incidentDate: fmtDate(0),
        incidentTime: '22:40',
        province: 'กรุงเทพมหานคร',
        district: 'จตุจักร',
        subdistrict: 'จอมพล',
        locationDetail: 'ถ.พหลโยธิน ช่วงแยกเกษตร มุ่งหน้าห้าแยกลาดพร้าว',
        lat: 13.8389,
        lng: 100.5742,
        roadType: 'urban_road',
        roadGeometry: 'intersection',
        surfaceCondition: 'wet',
        lightingCondition: 'lit_night',
        victimRole: 'driver',
        victimGender: 'male',
        victimAge: 24,
        victimNationality: 'ไทย',
        vehicleType: 'motorcycle',
        counterpartyVehicle: 'pickup',
        collisionType: 'side_impact',
        helmetUsed: 'no',
        seatbeltUsed: 'na',
        alcoholSuspected: 'tested_over_limit',
        speedingSuspected: true,
        ems1669Dispatched: true,
        severity: 'severe',
        hospitalOutcome: 'admit',
        followUpStage: 'none',
        followUpNote: 'อยู่ห้องสังเกตอาการ รพ.วิภาวดี',
        customValues: {},
        reporterAgency: actor.agency,
      },
      pii: {
        fullName: 'กรณีศึกษา 1A (ผู้ขับขี่ - ข้อมูลทดสอบ PDPA)',
        nationalIdRef: 'TEST-11008-XXX01',
        phoneNumber: '080-000-0001',
        homeAddress: 'เขตจตุจักร กรุงเทพมหานคร',
        medicalNote: 'ศีรษะกระแทก นำส่งห้องฉุกเฉินโดยหน่วยกู้ชีพ 1669',
      },
    },
    {
      incident: {
        caseCode: `RTI-2565-001-P2`,
        crashGroupId: 'GRP-2565-BKK01',
        incidentDate: fmtDate(0),
        incidentTime: '22:40',
        province: 'กรุงเทพมหานคร',
        district: 'จตุจักร',
        subdistrict: 'จอมพล',
        locationDetail: 'ถ.พหลโยธิน ช่วงแยกเกษตร มุ่งหน้าห้าแยกลาดพร้าว',
        lat: 13.8389,
        lng: 100.5742,
        roadType: 'urban_road',
        roadGeometry: 'intersection',
        surfaceCondition: 'wet',
        lightingCondition: 'lit_night',
        victimRole: 'passenger',
        victimGender: 'female',
        victimAge: 22,
        victimNationality: 'ไทย',
        vehicleType: 'motorcycle',
        counterpartyVehicle: 'pickup',
        collisionType: 'side_impact',
        helmetUsed: 'yes',
        seatbeltUsed: 'na',
        alcoholSuspected: 'none',
        speedingSuspected: true,
        ems1669Dispatched: true,
        severity: 'moderate',
        hospitalOutcome: 'outpatient',
        followUpStage: 'none',
        followUpNote: '',
        customValues: {},
        reporterAgency: actor.agency,
      },
      pii: {
        fullName: 'กรณีศึกษา 1B (ผู้ซ้อนท้ายร่วมคัน - ข้อมูลทดสอบ PDPA)',
        nationalIdRef: 'TEST-11008-XXX12',
        phoneNumber: '080-000-0012',
        homeAddress: 'เขตจตุจักร กรุงเทพมหานคร',
        medicalNote: 'ฟกช้ำข้อศอกขวา เย็บแผลและอนุญาตกลับบ้าน',
      },
    },
    {
      incident: {
        caseCode: `RTI-2565-002`,
        crashGroupId: '',
        incidentDate: fmtDate(1),
        incidentTime: '06:15',
        province: 'เชียงใหม่',
        district: 'เมืองเชียงใหม่',
        subdistrict: 'สุเทพ',
        locationDetail: 'ถ.ห้วยแก้ว ทางโค้งก่อนถึงหน้า มช.',
        lat: 18.8048,
        lng: 98.9545,
        roadType: 'urban_road',
        roadGeometry: 'curve',
        surfaceCondition: 'dry',
        lightingCondition: 'dusk_dawn',
        victimRole: 'driver',
        victimGender: 'female',
        victimAge: 21,
        victimNationality: 'ไทย',
        vehicleType: 'motorcycle',
        counterpartyVehicle: 'none_self',
        collisionType: 'overturn',
        helmetUsed: 'yes',
        seatbeltUsed: 'na',
        alcoholSuspected: 'none',
        speedingSuspected: false,
        ems1669Dispatched: true,
        severity: 'minor',
        hospitalOutcome: 'outpatient',
        followUpStage: 'none',
        followUpNote: '',
        customValues: {},
        reporterAgency: actor.agency,
      },
      pii: {
        fullName: 'กรณีศึกษา 2 (ข้อมูลทดสอบ PDPA)',
        nationalIdRef: 'TEST-15001-XXX02',
        phoneNumber: '080-000-0002',
        homeAddress: 'อ.เมือง จ.เชียงใหม่',
        medicalNote: 'แผลถลอกตามแขนขา กลับบ้านได้',
      },
    },
    {
      incident: {
        caseCode: `RTI-2565-003`,
        crashGroupId: '',
        incidentDate: fmtDate(2),
        incidentTime: '01:20',
        province: 'นครราชสีมา',
        district: 'ปากช่อง',
        subdistrict: 'กลางดง',
        locationDetail: 'ทล.2 (ถ.มิตรภาพ) กม.38 ช่วงลงเนินมอกลางดง',
        lat: 14.6462,
        lng: 101.2471,
        roadType: 'highway',
        roadGeometry: 'slope',
        surfaceCondition: 'dry',
        lightingCondition: 'dark_night',
        victimRole: 'driver',
        victimGender: 'male',
        victimAge: 42,
        victimNationality: 'ไทย',
        vehicleType: 'pickup',
        counterpartyVehicle: 'truck',
        collisionType: 'rear_end',
        helmetUsed: 'na',
        seatbeltUsed: 'no',
        alcoholSuspected: 'none',
        speedingSuspected: true,
        ems1669Dispatched: true,
        severity: 'fatal_scene',
        hospitalOutcome: 'deceased',
        followUpStage: 'day30_completed',
        followUpNote: 'เสียชีวิต ณ จุดเกิดเหตุ',
        customValues: {},
        reporterAgency: actor.agency,
      },
      pii: {
        fullName: 'กรณีศึกษา 3 (ข้อมูลทดสอบ PDPA)',
        nationalIdRef: 'TEST-30001-XXX03',
        phoneNumber: '080-000-0003',
        homeAddress: 'อ.ปากช่อง จ.นครราชสีมา',
        medicalNote: 'เสียชีวิต ณ จุดเกิดเหตุ แพทย์เวรร่วมชันสูตร',
      },
    },
    {
      incident: {
        caseCode: `RTI-2565-004`,
        crashGroupId: '',
        incidentDate: fmtDate(9),
        incidentTime: '17:50',
        province: 'ชลบุรี',
        district: 'ศรีราชา',
        subdistrict: 'บ่อวิน',
        locationDetail: 'ทล.331 แยกปากร่วม นิคมอุตสาหกรรม',
        lat: 13.0385,
        lng: 101.0931,
        roadType: 'highway',
        roadGeometry: 'intersection',
        surfaceCondition: 'wet',
        lightingCondition: 'dusk_dawn',
        victimRole: 'passenger',
        victimGender: 'female',
        victimAge: 33,
        victimNationality: 'ไทย',
        vehicleType: 'sedan',
        counterpartyVehicle: 'pickup',
        collisionType: 'side_impact',
        helmetUsed: 'na',
        seatbeltUsed: 'yes',
        alcoholSuspected: 'none',
        speedingSuspected: false,
        ems1669Dispatched: true,
        severity: 'moderate',
        hospitalOutcome: 'admit',
        followUpStage: 'none',
        followUpNote: 'ครบเกณฑ์ติดตามอาการ 7 วัน',
        customValues: {},
        reporterAgency: actor.agency,
      },
      pii: {
        fullName: 'กรณีศึกษา 4 (ครบกำหนดติดตาม 7 วัน - PDPA)',
        nationalIdRef: 'TEST-20004-XXX04',
        phoneNumber: '080-000-0004',
        homeAddress: 'อ.ศรีราชา จ.ชลบุรี',
        medicalNote: 'กระดูกไหปลาร้าร้าว รับไว้สังเกตอาการ',
      },
    },
    {
      incident: {
        caseCode: `RTI-2565-005`,
        crashGroupId: '',
        incidentDate: fmtDate(4),
        incidentTime: '14:10',
        province: 'ขอนแก่น',
        district: 'เมืองขอนแก่น',
        subdistrict: 'ในเมือง',
        locationDetail: 'ถ.มิตรภาพ จุดกลับรถหน้าห้างสรรพสินค้า',
        lat: 16.4322,
        lng: 102.8236,
        roadType: 'highway',
        roadGeometry: 'u_turn',
        surfaceCondition: 'dry',
        lightingCondition: 'daylight',
        victimRole: 'pedestrian',
        victimGender: 'male',
        victimAge: 61,
        victimNationality: 'ไทย',
        vehicleType: 'pedestrian_none',
        counterpartyVehicle: 'motorcycle',
        collisionType: 'hit_pedestrian',
        helmetUsed: 'na',
        seatbeltUsed: 'na',
        alcoholSuspected: 'none',
        speedingSuspected: true,
        ems1669Dispatched: true,
        severity: 'fatal_hospital',
        hospitalOutcome: 'deceased',
        followUpStage: 'day30_completed',
        followUpNote: 'เสียชีวิตที่ รพ. หลังนำส่ง 6 ชั่วโมง',
        customValues: {},
        reporterAgency: actor.agency,
      },
      pii: {
        fullName: 'กรณีศึกษา 5 (ข้อมูลทดสอบ PDPA)',
        nationalIdRef: 'TEST-40001-XXX05',
        phoneNumber: '080-000-0005',
        homeAddress: 'อ.เมือง จ.ขอนแก่น',
        medicalNote: 'ส่งต่อ ICU โรงพยาบาลศูนย์ เสียชีวิตหลังนำส่ง 6 ชั่วโมง',
      },
    },
    {
      incident: {
        caseCode: `RTI-2565-006`,
        crashGroupId: '',
        incidentDate: fmtDate(32),
        incidentTime: '20:05',
        province: 'สงขลา',
        district: 'หาดใหญ่',
        subdistrict: 'หาดใหญ่',
        locationDetail: 'ทช.สายลพบุรีราเมศวร์ จุดเชื่อมถนนกาญจนวนิช',
        lat: 7.0086,
        lng: 100.4747,
        roadType: 'rural_road',
        roadGeometry: 'straight',
        surfaceCondition: 'dry',
        lightingCondition: 'dark_night',
        victimRole: 'driver',
        victimGender: 'male',
        victimAge: 19,
        victimNationality: 'ไทย',
        vehicleType: 'motorcycle',
        counterpartyVehicle: 'fixed_object',
        collisionType: 'hit_object',
        helmetUsed: 'no',
        seatbeltUsed: 'na',
        alcoholSuspected: 'suspected',
        speedingSuspected: true,
        ems1669Dispatched: false,
        severity: 'severe',
        hospitalOutcome: 'refer',
        followUpStage: 'day7_checked',
        followUpNote: 'ส่งต่อ รพ.สงขลานครินทร์ รอสรุปผลครบ 30 วัน',
        customValues: {},
        reporterAgency: actor.agency,
      },
      pii: {
        fullName: 'กรณีศึกษา 6 (ครบกำหนดติดตาม 30 วัน - PDPA)',
        nationalIdRef: 'TEST-90001-XXX06',
        phoneNumber: '080-000-0006',
        homeAddress: 'อ.หาดใหญ่ จ.สงขลา',
        medicalNote: 'ส่งต่อแผนกศัลยกรรมประสาท รอประเมินผลครบ 30 วัน',
      },
    },
  ];

  const batch = writeBatch(db);
  for (const item of samples) {
    const id = makeSafeId('inc_demo');
    batch.set(doc(db, 'incidents', id), {
      ...item.incident,
      reportedBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'incidents', id, 'pii', 'victim'), {
      ...item.pii,
      reportedBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
    action: 'create_incident' as AuditAction,
    targetId: 'seed_batch',
    summary: clampString(`สร้างข้อมูลตัวอย่างมาตรฐาน 27 มิ.ย. 2565 จำนวน ${samples.length} เคส`, BLUEPRINT_LIMITS.summaryMax),
    actorUid: actor.uid,
    actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  return samples.length;
}

// =============================================================================
// Scene Evidence Photos (PDPA Blurred JPEG Subcollection)
// =============================================================================

export async function loadScenePhotos(incidentId: string): Promise<ScenePhoto[]> {
  const path = `incidents/${incidentId}/photos`;
  try {
    const q = query(collection(db, path), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<ScenePhoto, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function uploadScenePhoto(
  incidentId: string,
  caseCode: string,
  caption: string,
  imageDataUrl: string,
  blurCount: number,
  actor: UserProfile
): Promise<ScenePhoto> {
  const photoId = makeSafeId('pho');
  const path = `incidents/${incidentId}/photos/${photoId}`;

  if (!imageDataUrl.startsWith('data:image/jpeg;base64,')) {
    throw new Error('รองรับเฉพาะภาพ JPEG ที่ผ่านการบีบอัดและเบลอข้อมูลส่วนบุคคลแล้วเท่านั้น');
  }
  if (imageDataUrl.length > BLUEPRINT_LIMITS.photoDataUrlMax) {
    throw new Error('ขนาดไฟล์ภาพหลังบีบอัดยังเกินขีดจำกัด กรุณาลองเลือกภาพใหม่');
  }

  const safeCaption = clampString(caption || 'ภาพจุดเกิดเหตุ (ผ่านการเบลอ PDPA)', BLUEPRINT_LIMITS.photoCaptionMax);
  const safeBlurCount = Math.max(0, Math.min(50, Math.round(blurCount)));

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'incidents', incidentId, 'photos', photoId), {
      caption: safeCaption,
      imageDataUrl,
      blurCount: safeBlurCount,
      reportedBy: actor.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'upload_scene_photo' as AuditAction,
      targetId: incidentId,
      summary: clampString(
        `แนบภาพจุดเกิดเหตุเคส ${caseCode} (เบลอ ${safeBlurCount} จุด)`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      id: photoId,
      caption: safeCaption,
      imageDataUrl,
      blurCount: safeBlurCount,
      reportedBy: actor.uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteScenePhoto(
  incidentId: string,
  photoId: string
): Promise<void> {
  const path = `incidents/${incidentId}/photos/${photoId}`;
  try {
    await deleteDoc(doc(db, 'incidents', incidentId, 'photos', photoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// Hotspot Remediation Kanban Board (/hotspot_actions)
// =============================================================================

export interface HotspotActionDraft {
  title: string;
  areaLabel: string;
  province: string;
  locationDetail: string;
  status: HotspotActionStatus;
  priority: HotspotActionPriority;
  responsibleUnit: string;
  behaviorDriver: string;
  targetDate: string;
  progressNote: string;
}

export function subscribeHotspotActions(
  onData: (items: HotspotAction[]) => void,
  onError: (err: Error) => void,
  scopedProvince?: string
): Unsubscribe {
  const path = 'hotspot_actions';
  const isScoped = Boolean(scopedProvince && scopedProvince !== 'all');
  const q = isScoped
    ? query(collection(db, path), where('province', '==', scopedProvince), limit(150))
    : query(collection(db, path), limit(150));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: HotspotAction[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<HotspotAction, 'id'>),
        id: d.id,
      }));
      const weight: Record<HotspotActionPriority, number> = {
        critical: 0,
        high: 1,
        normal: 2,
      };
      rows.sort((a, b) => weight[a.priority] - weight[b.priority]);
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createHotspotAction(
  draft: HotspotActionDraft,
  actor: UserProfile
): Promise<string> {
  const actionId = makeSafeId('act');
  const path = `hotspot_actions/${actionId}`;
  const safeTargetDate = BLUEPRINT_PATTERNS.date.test(draft.targetDate) ? draft.targetDate : '';

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'hotspot_actions', actionId), {
      title: clampString(draft.title || 'มาตรการปรับปรุงจุดเสี่ยง', BLUEPRINT_LIMITS.actionTitleMax),
      areaLabel: clampString(draft.areaLabel || draft.province, 120),
      province: clampString(draft.province || 'กรุงเทพมหานคร', BLUEPRINT_LIMITS.provinceMax),
      locationDetail: clampString(draft.locationDetail || '', BLUEPRINT_LIMITS.actionLocationMax),
      status: draft.status,
      priority: draft.priority,
      responsibleUnit: clampString(draft.responsibleUnit || actor.agency, BLUEPRINT_LIMITS.agencyMax),
      behaviorDriver: clampString(draft.behaviorDriver || '', BLUEPRINT_LIMITS.actionBehaviorMax),
      targetDate: safeTargetDate,
      progressNote: clampString(draft.progressNote || '', BLUEPRINT_LIMITS.actionNoteMax),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'manage_hotspot_action' as AuditAction,
      targetId: actionId,
      summary: clampString(
        `เพิ่มงานแก้ไขจุดเสี่ยง "${draft.title}" (${draft.province})`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return actionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHotspotAction(
  actionId: string,
  patch: {
    title?: string;
    locationDetail?: string;
    status?: HotspotActionStatus;
    priority?: HotspotActionPriority;
    responsibleUnit?: string;
    behaviorDriver?: string;
    targetDate?: string;
    completedDate?: string;
    progressNote?: string;
  },
  actor: UserProfile
): Promise<void> {
  const path = `hotspot_actions/${actionId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.title !== undefined) cleanPatch.title = clampString(patch.title, BLUEPRINT_LIMITS.actionTitleMax);
  if (patch.locationDetail !== undefined) cleanPatch.locationDetail = clampString(patch.locationDetail, BLUEPRINT_LIMITS.actionLocationMax);
  if (patch.status !== undefined) cleanPatch.status = patch.status;
  if (patch.priority !== undefined) cleanPatch.priority = patch.priority;
  if (patch.responsibleUnit !== undefined) cleanPatch.responsibleUnit = clampString(patch.responsibleUnit, BLUEPRINT_LIMITS.agencyMax);
  if (patch.behaviorDriver !== undefined) cleanPatch.behaviorDriver = clampString(patch.behaviorDriver, BLUEPRINT_LIMITS.actionBehaviorMax);
  if (patch.targetDate !== undefined) cleanPatch.targetDate = BLUEPRINT_PATTERNS.date.test(patch.targetDate) ? patch.targetDate : '';
  if (patch.completedDate !== undefined) cleanPatch.completedDate = BLUEPRINT_PATTERNS.date.test(patch.completedDate) ? patch.completedDate : '';
  if (patch.progressNote !== undefined) cleanPatch.progressNote = clampString(patch.progressNote, BLUEPRINT_LIMITS.actionNoteMax);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'hotspot_actions', actionId), cleanPatch);
    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'manage_hotspot_action' as AuditAction,
      targetId: actionId,
      summary: clampString(
        `อัปเดตสถานะงานแก้ไขจุดเสี่ยง (${patch.status || 'แก้ไขรายละเอียด'})`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHotspotAction(
  actionId: string,
  title: string,
  actor: UserProfile
): Promise<void> {
  const path = `hotspot_actions/${actionId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'hotspot_actions', actionId));
    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'manage_hotspot_action' as AuditAction,
      targetId: actionId,
      summary: clampString(`ลบงานแก้ไขจุดเสี่ยง "${title}"`, BLUEPRINT_LIMITS.summaryMax),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function bulkImportIncidents(
  drafts: IncidentDraftInput[],
  actor: UserProfile,
  sourceLabel: string
): Promise<number> {
  if (drafts.length === 0) return 0;
  const CHUNK_SIZE = 50;
  let importedCount = 0;

  try {
    for (let start = 0; start < drafts.length; start += CHUNK_SIZE) {
      const slice = drafts.slice(start, start + CHUNK_SIZE);
      const batch = writeBatch(db);

      slice.forEach((input, idx) => {
        const incidentId = makeSafeId(`imp${start + idx}`);
        const safeCaseCode = BLUEPRINT_PATTERNS.caseCode.test(input.caseCode)
          ? clampString(input.caseCode, BLUEPRINT_LIMITS.caseCodeMax)
          : `CSV-${Date.now().toString().slice(-6)}-${start + idx + 1}`;
        const safeDate = BLUEPRINT_PATTERNS.date.test(input.incidentDate)
          ? input.incidentDate
          : new Date().toISOString().slice(0, 10);
        const safeTime = BLUEPRINT_PATTERNS.time.test(input.incidentTime)
          ? input.incidentTime
          : '12:00';
        const safeLat = Number.isFinite(input.lat)
          ? Math.max(-90, Math.min(90, Number(input.lat.toFixed(6))))
          : 13.7563;
        const safeLng = Number.isFinite(input.lng)
          ? Math.max(-180, Math.min(180, Number(input.lng.toFixed(6))))
          : 100.5018;
        const safeAge = Number.isFinite(input.victimAge)
          ? Math.max(0, Math.min(125, Math.round(input.victimAge)))
          : 0;
        const cleanGroupId = (input.crashGroupId || '')
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, BLUEPRINT_LIMITS.crashGroupIdMax);
        const safeFollowUpStage: FollowUpStage =
          input.followUpStage === 'day7_checked' || input.followUpStage === 'day30_completed'
            ? input.followUpStage
            : 'none';

        batch.set(doc(db, 'incidents', incidentId), {
          caseCode: safeCaseCode,
          crashGroupId: cleanGroupId,
          emsRefCode: clampString(input.emsRefCode || '', BLUEPRINT_LIMITS.refCodeMax),
          policeCaseNo: clampString(input.policeCaseNo || '', BLUEPRINT_LIMITS.refCodeMax),
          hospitalHn: clampString(input.hospitalHn || '', BLUEPRINT_LIMITS.refCodeMax),
          incidentDate: safeDate,
          incidentTime: safeTime,
          province: clampString(input.province || 'กรุงเทพมหานคร', BLUEPRINT_LIMITS.provinceMax),
          district: clampString(input.district || 'เมือง', BLUEPRINT_LIMITS.districtMax),
          subdistrict: clampString(input.subdistrict || '', BLUEPRINT_LIMITS.subdistrictMax),
          locationDetail: clampString(
            input.locationDetail || 'ไม่ระบุจุดเกิดเหตุ',
            BLUEPRINT_LIMITS.locationDetailMax
          ),
          lat: safeLat,
          lng: safeLng,
          roadType: input.roadType,
          roadGeometry: input.roadGeometry,
          surfaceCondition: input.surfaceCondition,
          lightingCondition: input.lightingCondition,
          victimRole: input.victimRole,
          victimGender: input.victimGender,
          victimAge: safeAge,
          victimNationality: clampString(
            input.victimNationality || 'ไทย',
            BLUEPRINT_LIMITS.nationalityMax
          ),
          vehicleType: input.vehicleType,
          counterpartyVehicle: input.counterpartyVehicle,
          collisionType: input.collisionType,
          helmetUsed: input.helmetUsed,
          seatbeltUsed: input.seatbeltUsed,
          alcoholSuspected: input.alcoholSuspected,
          speedingSuspected: Boolean(input.speedingSuspected),
          ems1669Dispatched: Boolean(input.ems1669Dispatched),
          severity: input.severity,
          hospitalOutcome: input.hospitalOutcome,
          followUpStage: safeFollowUpStage,
          followUpNote: clampString(input.followUpNote || '', BLUEPRINT_LIMITS.followUpNoteMax),
          customValues: {},
          reportedBy: actor.uid,
          reporterAgency: clampString(
            input.reporterAgency || actor.agency,
            BLUEPRINT_LIMITS.agencyMax
          ),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        importedCount += 1;
      });

      if (start + CHUNK_SIZE >= drafts.length) {
        batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
          action: 'create_incident' as AuditAction,
          targetId: 'csv_import',
          summary: clampString(
            `นำเข้าเคสจาก CSV (${sourceLabel}) จำนวน ${importedCount} รายการ`,
            BLUEPRINT_LIMITS.summaryMax
          ),
          actorUid: actor.uid,
          actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }

    return importedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'incidents');
  }
}

// =============================================================================
// Side-by-Side 3-Agency Incident Merge
// =============================================================================

export async function mergeIncidentRecords(
  master: AccidentIncident,
  duplicates: AccidentIncident[],
  mergedValues: Partial<AccidentIncident>,
  actor: UserProfile,
  deleteDuplicates: boolean
): Promise<{ deletedCount: number; linkedCount: number }> {
  if (duplicates.length === 0) {
    return { deletedCount: 0, linkedCount: 0 };
  }

  const canDelete = deleteDuplicates && actor.role === 'admin';
  const safeGroupId = (
    mergedValues.crashGroupId ||
    master.crashGroupId ||
    `MRG-${master.caseCode.slice(-10)}`
  )
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.crashGroupIdMax);

  const safeDate =
    mergedValues.incidentDate && BLUEPRINT_PATTERNS.date.test(mergedValues.incidentDate)
      ? mergedValues.incidentDate
      : master.incidentDate;
  const safeTime =
    mergedValues.incidentTime && BLUEPRINT_PATTERNS.time.test(mergedValues.incidentTime)
      ? mergedValues.incidentTime
      : master.incidentTime;
  const safeLat =
    typeof mergedValues.lat === 'number' && Number.isFinite(mergedValues.lat)
      ? Math.max(-90, Math.min(90, Number(mergedValues.lat.toFixed(6))))
      : master.lat;
  const safeLng =
    typeof mergedValues.lng === 'number' && Number.isFinite(mergedValues.lng)
      ? Math.max(-180, Math.min(180, Number(mergedValues.lng.toFixed(6))))
      : master.lng;
  const safeAge =
    typeof mergedValues.victimAge === 'number' && Number.isFinite(mergedValues.victimAge)
      ? Math.max(0, Math.min(125, Math.round(mergedValues.victimAge)))
      : master.victimAge;

  const masterUpdate = {
    incidentDate: safeDate,
    incidentTime: safeTime,
    province: clampString(mergedValues.province || master.province, BLUEPRINT_LIMITS.provinceMax),
    district: clampString(mergedValues.district || master.district, BLUEPRINT_LIMITS.districtMax),
    subdistrict: clampString(
      mergedValues.subdistrict ?? master.subdistrict,
      BLUEPRINT_LIMITS.subdistrictMax
    ),
    locationDetail: clampString(
      mergedValues.locationDetail || master.locationDetail,
      BLUEPRINT_LIMITS.locationDetailMax
    ),
    lat: safeLat,
    lng: safeLng,
    roadType: mergedValues.roadType ?? master.roadType,
    roadGeometry: mergedValues.roadGeometry ?? master.roadGeometry,
    surfaceCondition: mergedValues.surfaceCondition ?? master.surfaceCondition,
    lightingCondition: mergedValues.lightingCondition ?? master.lightingCondition,
    victimRole: mergedValues.victimRole ?? master.victimRole,
    victimGender: mergedValues.victimGender ?? master.victimGender,
    victimAge: safeAge,
    victimNationality: clampString(
      mergedValues.victimNationality || master.victimNationality,
      BLUEPRINT_LIMITS.nationalityMax
    ),
    vehicleType: mergedValues.vehicleType ?? master.vehicleType,
    counterpartyVehicle: mergedValues.counterpartyVehicle ?? master.counterpartyVehicle,
    collisionType: mergedValues.collisionType ?? master.collisionType,
    helmetUsed: mergedValues.helmetUsed ?? master.helmetUsed,
    seatbeltUsed: mergedValues.seatbeltUsed ?? master.seatbeltUsed,
    alcoholSuspected: mergedValues.alcoholSuspected ?? master.alcoholSuspected,
    speedingSuspected:
      mergedValues.speedingSuspected !== undefined
        ? Boolean(mergedValues.speedingSuspected)
        : master.speedingSuspected,
    ems1669Dispatched:
      mergedValues.ems1669Dispatched !== undefined
        ? Boolean(mergedValues.ems1669Dispatched)
        : master.ems1669Dispatched,
    severity: mergedValues.severity ?? master.severity,
    hospitalOutcome: mergedValues.hospitalOutcome ?? master.hospitalOutcome,
    crashGroupId: safeGroupId,
    emsRefCode: clampString(mergedValues.emsRefCode ?? master.emsRefCode ?? '', BLUEPRINT_LIMITS.refCodeMax),
    policeCaseNo: clampString(
      mergedValues.policeCaseNo ?? master.policeCaseNo ?? '',
      BLUEPRINT_LIMITS.refCodeMax
    ),
    hospitalHn: clampString(
      mergedValues.hospitalHn ?? master.hospitalHn ?? '',
      BLUEPRINT_LIMITS.refCodeMax
    ),
    followUpStage: mergedValues.followUpStage ?? master.followUpStage ?? 'none',
    followUpNote: clampString(
      mergedValues.followUpNote ?? master.followUpNote ?? '',
      BLUEPRINT_LIMITS.followUpNoteMax
    ),
    reporterAgency: clampString(
      mergedValues.reporterAgency || master.reporterAgency,
      BLUEPRINT_LIMITS.agencyMax
    ),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'incidents', master.id), masterUpdate);

    let deletedCount = 0;
    let linkedCount = 0;
    const dupCodes: string[] = [];

    for (const dup of duplicates) {
      if (dup.id === master.id) continue;
      dupCodes.push(dup.caseCode);

      if (canDelete) {
        const piiRef = doc(db, 'incidents', dup.id, 'pii', 'victim');
        const piiSnap = await getDoc(piiRef).catch(() => null);
        if (piiSnap && piiSnap.exists()) {
          batch.delete(piiRef);
        }
        batch.delete(doc(db, 'incidents', dup.id));
        deletedCount += 1;
      } else if (actor.role === 'admin' || dup.reportedBy === actor.uid) {
        const noteText = `[เชื่อมโยงเคสซ้ำกับ ${master.caseCode}] ${dup.followUpNote || ''}`.trim();
        batch.update(doc(db, 'incidents', dup.id), {
          crashGroupId: safeGroupId,
          followUpNote: clampString(noteText, BLUEPRINT_LIMITS.followUpNoteMax),
          updatedAt: serverTimestamp(),
        });
        linkedCount += 1;
      }
    }

    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'merge_incidents' as AuditAction,
      targetId: master.id,
      summary: clampString(
        `รวมข้อมูลเคสซ้ำเข้าสู่ ${master.caseCode} จาก ${dupCodes.join(', ')} (${
          canDelete ? `ลบซ้ำ ${deletedCount} เคส` : `เชื่อมโยงกลุ่ม ${linkedCount} เคส`
        })`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { deletedCount, linkedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `incidents/${master.id}`);
  }
}

// =============================================================================
// Monthly ศปถ. Meeting Minutes Archive (/meeting_minutes)
// =============================================================================

export interface MeetingMinutesDraft {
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
}

export function subscribeMeetingMinutes(
  onData: (items: MeetingMinutes[]) => void,
  onError: (err: Error) => void,
  scopedProvince?: string
): Unsubscribe {
  const path = 'meeting_minutes';
  const isScoped = Boolean(scopedProvince && scopedProvince !== 'all');
  const q = isScoped
    ? query(collection(db, path), where('province', '==', scopedProvince), limit(60))
    : query(collection(db, path), limit(60));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: MeetingMinutes[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<MeetingMinutes, 'id'>),
        id: d.id,
      }));
      rows.sort((a, b) =>
        `${b.monthKey} ${b.meetingDate}`.localeCompare(`${a.monthKey} ${a.meetingDate}`)
      );
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveMeetingMinutes(
  existingId: string | null,
  draft: MeetingMinutesDraft,
  actor: UserProfile
): Promise<string> {
  const meetingId = existingId ?? makeSafeId('mtg');
  const path = `meeting_minutes/${meetingId}`;
  const isEdit = Boolean(existingId);

  const safeMonth = BLUEPRINT_PATTERNS.monthKey.test(draft.monthKey)
    ? draft.monthKey
    : new Date().toISOString().slice(0, 7);
  const safeDate = BLUEPRINT_PATTERNS.date.test(draft.meetingDate)
    ? draft.meetingDate
    : new Date().toISOString().slice(0, 10);
  const safeProvince = clampString(draft.province || 'ทั่วประเทศ', BLUEPRINT_LIMITS.provinceMax);

  const safeKpi: MeetingKpiSnapshot = {
    total: Math.max(0, Math.round(Number(draft.kpiSnapshot.total) || 0)),
    fatal: Math.max(0, Math.round(Number(draft.kpiSnapshot.fatal) || 0)),
    severe: Math.max(0, Math.round(Number(draft.kpiSnapshot.severe) || 0)),
    emsPct: Math.max(0, Math.min(100, Math.round(Number(draft.kpiSnapshot.emsPct) || 0))),
    helmetPct: Math.max(0, Math.min(100, Math.round(Number(draft.kpiSnapshot.helmetPct) || 0))),
    alcoholPct: Math.max(0, Math.min(100, Math.round(Number(draft.kpiSnapshot.alcoholPct) || 0))),
    actionsDone: Math.max(0, Math.round(Number(draft.kpiSnapshot.actionsDone) || 0)),
    actionsTotal: Math.max(0, Math.round(Number(draft.kpiSnapshot.actionsTotal) || 0)),
  };

  try {
    const batch = writeBatch(db);
    if (isEdit) {
      const updatePayload: Record<string, unknown> = {
        monthKey: safeMonth,
        title: clampString(draft.title || 'บันทึกการประชุม ศปถ. ประจำเดือน', BLUEPRINT_LIMITS.meetingTitleMax),
        meetingDate: safeDate,
        chairperson: clampString(draft.chairperson || '', BLUEPRINT_LIMITS.meetingChairMax),
        attendeesSummary: clampString(draft.attendeesSummary || '', BLUEPRINT_LIMITS.meetingAttendeesMax),
        agendaSummary: clampString(draft.agendaSummary || '', BLUEPRINT_LIMITS.meetingAgendaMax),
        resolutionsText: clampString(draft.resolutionsText || '', BLUEPRINT_LIMITS.meetingResolutionsMax),
        kpiSnapshot: safeKpi,
        status: draft.status === 'approved' ? 'approved' : 'draft',
        updatedAt: serverTimestamp(),
      };
      if (actor.role === 'admin') {
        updatePayload.province = safeProvince;
      }
      batch.update(doc(db, 'meeting_minutes', meetingId), updatePayload);
    } else {
      batch.set(doc(db, 'meeting_minutes', meetingId), {
        monthKey: safeMonth,
        title: clampString(draft.title || 'บันทึกการประชุม ศปถ. ประจำเดือน', BLUEPRINT_LIMITS.meetingTitleMax),
        meetingDate: safeDate,
        province: safeProvince,
        chairperson: clampString(draft.chairperson || '', BLUEPRINT_LIMITS.meetingChairMax),
        attendeesSummary: clampString(draft.attendeesSummary || '', BLUEPRINT_LIMITS.meetingAttendeesMax),
        agendaSummary: clampString(draft.agendaSummary || '', BLUEPRINT_LIMITS.meetingAgendaMax),
        resolutionsText: clampString(draft.resolutionsText || '', BLUEPRINT_LIMITS.meetingResolutionsMax),
        kpiSnapshot: safeKpi,
        status: draft.status === 'approved' ? 'approved' : 'draft',
        createdBy: actor.uid,
        createdByName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'manage_meeting_minutes' as AuditAction,
      targetId: meetingId,
      summary: clampString(
        `${isEdit ? 'แก้ไข' : 'บันทึก'}มติประชุม ศปถ. เดือน ${safeMonth} (${safeProvince})`,
        BLUEPRINT_LIMITS.summaryMax
      ),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return meetingId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteMeetingMinutes(
  meetingId: string,
  title: string,
  actor: UserProfile
): Promise<void> {
  const path = `meeting_minutes/${meetingId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'meeting_minutes', meetingId));
    batch.set(doc(db, 'audit_logs', makeSafeId('log')), {
      action: 'manage_meeting_minutes' as AuditAction,
      targetId: meetingId,
      summary: clampString(`ลบบันทึกการประชุม "${title}"`, BLUEPRINT_LIMITS.summaryMax),
      actorUid: actor.uid,
      actorName: clampString(actor.displayName, BLUEPRINT_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
