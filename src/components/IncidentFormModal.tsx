import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Lock,
  Save,
  UserPlus,
  Users,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  type IncidentDraftInput,
  saveIncidentWithPII,
  type VictimPIIDraftInput,
} from '../services/accidentService';
import { type ParsedFieldNote } from '../services/fieldParserAiService';
import { findPotentialDuplicates } from '../services/duplicateDetection';
import { enqueueOfflineIncident } from '../services/offlineQueue';
import {
  type AccidentIncident,
  ALCOHOL_LABELS,
  type AlcoholStatus,
  BLUEPRINT_LIMITS,
  BLUEPRINT_PATTERNS,
  COLLISION_LABELS,
  type CollisionType,
  COUNTERPARTY_LABELS,
  type CounterpartyVehicle,
  type CustomFieldDefinition,
  FOLLOW_UP_STAGE_LABELS,
  type FollowUpStage,
  type FormSection,
  GENDER_LABELS,
  type HospitalOutcome,
  LIGHTING_LABELS,
  type LightingCondition,
  OUTCOME_LABELS,
  ROAD_GEOMETRY_LABELS,
  ROAD_TYPE_LABELS,
  type RoadGeometry,
  type RoadType,
  SAFETY_EQUIP_LABELS,
  type SafetyEquipUsage,
  SEVERITY_LABELS,
  type SeverityLevel,
  SURFACE_LABELS,
  type SurfaceCondition,
  THAI_PROVINCES,
  type UserProfile,
  VEHICLE_LABELS,
  type VehicleType,
  VICTIM_ROLE_LABELS,
  type VictimGender,
  type VictimPII,
  type VictimRole,
} from '../types/accident';
import { AccidentMap } from './AccidentMap';
import { VoiceFieldAssistant } from './VoiceFieldAssistant';

interface IncidentFormModalProps {
  isOpen: boolean;
  editingIncident: AccidentIncident | null;
  editingPII: VictimPII | null;
  allIncidents?: AccidentIncident[];
  currentUser: UserProfile;
  customFields: CustomFieldDefinition[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

type EntryMode = 'rapid' | 'standard';

const STEPS: Array<{ key: FormSection; shortTitle: string; title: string }> = [
  { key: 'incident', shortTitle: '1. เหตุการณ์', title: 'หมวด 1: ข้อมูลเหตุการณ์และพิกัดจุดเกิดเหตุ' },
  { key: 'victim', shortTitle: '2. ผู้ประสบเหตุ', title: 'หมวด 2: ข้อมูลผู้ประสบเหตุและการแยกเก็บ PDPA' },
  { key: 'vehicle', shortTitle: '3. ยานพาหนะ', title: 'หมวด 3: ข้อมูลยานพาหนะและคู่กรณี' },
  { key: 'risk_road', shortTitle: '4. ปัจจัยเสี่ยง', title: 'หมวด 4: พฤติกรรมเสี่ยงและสภาพถนน' },
  { key: 'injury', shortTitle: '5. ความรุนแรง', title: 'หมวด 5: ความรุนแรง ผลการรักษา และติดตาม 30 วัน' },
];

function generateCaseBase(): string {
  const yearBe = new Date().getFullYear() + 543;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RTI-${yearBe}-${rand}`;
}

function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('failed to fetch')
  );
}

export const IncidentFormModal: React.FC<IncidentFormModalProps> = ({
  isOpen,
  editingIncident,
  editingPII,
  allIncidents = [],
  currentUser,
  customFields,
  onClose,
  onSaved,
}) => {
  const scopedProvince =
    currentUser.role !== 'admin' && currentUser.assignedProvince
      ? currentUser.assignedProvince
      : '';
  const [entryMode, setEntryMode] = useState<EntryMode>(() =>
    editingIncident ? 'standard' : 'rapid'
  );
  const [step, setStep] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [groupBanner, setGroupBanner] = useState<string | null>(null);

  const [baseCaseCode] = useState<string>(() =>
    editingIncident ? editingIncident.caseCode : generateCaseBase()
  );
  const [victimSeq, setVictimSeq] = useState<number>(1);

  const nowDate = new Date().toISOString().slice(0, 10);
  const nowTime = new Date().toTimeString().slice(0, 5);

  const [form, setForm] = useState<IncidentDraftInput>(() =>
    editingIncident
      ? {
          caseCode: editingIncident.caseCode,
          crashGroupId: editingIncident.crashGroupId || '',
          emsRefCode: editingIncident.emsRefCode || '',
          policeCaseNo: editingIncident.policeCaseNo || '',
          hospitalHn: editingIncident.hospitalHn || '',
          incidentDate: editingIncident.incidentDate,
          incidentTime: editingIncident.incidentTime,
          province: editingIncident.province,
          district: editingIncident.district,
          subdistrict: editingIncident.subdistrict,
          locationDetail: editingIncident.locationDetail,
          lat: editingIncident.lat,
          lng: editingIncident.lng,
          roadType: editingIncident.roadType,
          roadGeometry: editingIncident.roadGeometry,
          surfaceCondition: editingIncident.surfaceCondition,
          lightingCondition: editingIncident.lightingCondition,
          victimRole: editingIncident.victimRole,
          victimGender: editingIncident.victimGender,
          victimAge: editingIncident.victimAge,
          victimNationality: editingIncident.victimNationality,
          vehicleType: editingIncident.vehicleType,
          counterpartyVehicle: editingIncident.counterpartyVehicle,
          collisionType: editingIncident.collisionType,
          helmetUsed: editingIncident.helmetUsed,
          seatbeltUsed: editingIncident.seatbeltUsed,
          alcoholSuspected: editingIncident.alcoholSuspected,
          speedingSuspected: editingIncident.speedingSuspected,
          ems1669Dispatched: editingIncident.ems1669Dispatched,
          severity: editingIncident.severity,
          hospitalOutcome: editingIncident.hospitalOutcome,
          followUpStage: editingIncident.followUpStage || 'none',
          followUpNote: editingIncident.followUpNote || '',
          customValues: editingIncident.customValues || {},
          reporterAgency: editingIncident.reporterAgency,
        }
      : {
          caseCode: baseCaseCode,
          crashGroupId: '',
          emsRefCode: '',
          policeCaseNo: '',
          hospitalHn: '',
          incidentDate: nowDate,
          incidentTime: nowTime,
          province: scopedProvince || 'กรุงเทพมหานคร',
          district: scopedProvince ? 'เมือง' : 'จตุจักร',
          subdistrict: '',
          locationDetail: '',
          lat: 13.7563,
          lng: 100.5018,
          roadType: 'urban_road',
          roadGeometry: 'straight',
          surfaceCondition: 'dry',
          lightingCondition: 'daylight',
          victimRole: 'driver',
          victimGender: 'male',
          victimAge: 30,
          victimNationality: 'ไทย',
          vehicleType: 'motorcycle',
          counterpartyVehicle: 'none_self',
          collisionType: 'overturn',
          helmetUsed: 'unknown',
          seatbeltUsed: 'na',
          alcoholSuspected: 'none',
          speedingSuspected: false,
          ems1669Dispatched: true,
          severity: 'moderate',
          hospitalOutcome: 'admit',
          followUpStage: 'none',
          followUpNote: '',
          customValues: {},
          reporterAgency: currentUser.agency,
        }
  );

  const [pii, setPii] = useState<VictimPIIDraftInput>(() =>
    editingPII
      ? {
          fullName: editingPII.fullName,
          nationalIdRef: editingPII.nationalIdRef,
          phoneNumber: editingPII.phoneNumber,
          homeAddress: editingPII.homeAddress,
          medicalNote: editingPII.medicalNote,
        }
      : {
          fullName: '',
          nationalIdRef: '',
          phoneNumber: '',
          homeAddress: '',
          medicalNote: '',
        }
  );

  const activeCustomFields = useMemo(
    () => customFields.filter((f) => f.enabled),
    [customFields]
  );

  const duplicateMatches = useMemo(() => {
    if (editingIncident || allIncidents.length === 0) return [];
    return findPotentialDuplicates(
      {
        incidentDate: form.incidentDate,
        incidentTime: form.incidentTime,
        lat: form.lat,
        lng: form.lng,
        victimAge: form.victimAge,
        province: form.province,
        district: form.district,
        vehicleType: form.vehicleType,
      },
      allIncidents
    );
  }, [
    editingIncident,
    allIncidents,
    form.incidentDate,
    form.incidentTime,
    form.lat,
    form.lng,
    form.victimAge,
    form.province,
    form.district,
    form.vehicleType,
  ]);

  if (!isOpen) return null;

  const currentSection = STEPS[step].key;
  const sectionFields = activeCustomFields.filter((f) => f.section === currentSection);

  const updateCustomValue = (key: string, val: string | number | boolean) => {
    setForm((prev) => ({
      ...prev,
      customValues: {
        ...prev.customValues,
        [key]: val,
      },
    }));
  };

  const handleApplyParsedVoiceNote = (parsed: ParsedFieldNote) => {
    setForm((prev) => {
      const next = { ...prev };
      if (parsed.province && !scopedProvince) {
        const matchedProv = THAI_PROVINCES.find(
          (p) => p === parsed.province || p.includes(parsed.province || '')
        );
        if (matchedProv) next.province = matchedProv;
      }
      if (parsed.district) next.district = parsed.district.slice(0, BLUEPRINT_LIMITS.districtMax);
      if (parsed.subdistrict) {
        next.subdistrict = parsed.subdistrict.slice(0, BLUEPRINT_LIMITS.subdistrictMax);
      }
      if (parsed.locationDetail) {
        next.locationDetail = parsed.locationDetail.slice(0, BLUEPRINT_LIMITS.locationDetailMax);
      } else if (parsed.conciseSummary && !next.locationDetail.trim()) {
        next.locationDetail = parsed.conciseSummary.slice(0, BLUEPRINT_LIMITS.locationDetailMax);
      }
      if (parsed.incidentDate && BLUEPRINT_PATTERNS.date.test(parsed.incidentDate)) {
        next.incidentDate = parsed.incidentDate;
      }
      if (parsed.incidentTime && BLUEPRINT_PATTERNS.time.test(parsed.incidentTime)) {
        next.incidentTime = parsed.incidentTime;
      }
      if (parsed.emsRefCode) {
        next.emsRefCode = parsed.emsRefCode.slice(0, BLUEPRINT_LIMITS.refCodeMax);
      }
      if (parsed.policeCaseNo) {
        next.policeCaseNo = parsed.policeCaseNo.slice(0, BLUEPRINT_LIMITS.refCodeMax);
      }
      if (parsed.hospitalHn) {
        next.hospitalHn = parsed.hospitalHn.slice(0, BLUEPRINT_LIMITS.refCodeMax);
      }
      if (parsed.roadType) next.roadType = parsed.roadType;
      if (parsed.roadGeometry) next.roadGeometry = parsed.roadGeometry;
      if (parsed.surfaceCondition) next.surfaceCondition = parsed.surfaceCondition;
      if (parsed.lightingCondition) next.lightingCondition = parsed.lightingCondition;
      if (parsed.victimRole) next.victimRole = parsed.victimRole;
      if (parsed.victimGender) next.victimGender = parsed.victimGender;
      if (typeof parsed.victimAge === 'number' && parsed.victimAge >= 0 && parsed.victimAge <= 125) {
        next.victimAge = Math.round(parsed.victimAge);
      }
      if (parsed.vehicleType) next.vehicleType = parsed.vehicleType;
      if (parsed.counterpartyVehicle) next.counterpartyVehicle = parsed.counterpartyVehicle;
      if (parsed.collisionType) next.collisionType = parsed.collisionType;
      if (parsed.helmetUsed) next.helmetUsed = parsed.helmetUsed;
      if (parsed.seatbeltUsed) next.seatbeltUsed = parsed.seatbeltUsed;
      if (parsed.alcoholSuspected) next.alcoholSuspected = parsed.alcoholSuspected;
      if (typeof parsed.speedingSuspected === 'boolean') {
        next.speedingSuspected = parsed.speedingSuspected;
      }
      if (typeof parsed.ems1669Dispatched === 'boolean') {
        next.ems1669Dispatched = parsed.ems1669Dispatched;
      }
      if (parsed.severity) next.severity = parsed.severity;
      if (parsed.hospitalOutcome) next.hospitalOutcome = parsed.hospitalOutcome;
      return next;
    });
  };

  const handleLocateGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('เบราว์เซอร์ไม่รองรับการดึงพิกัด GPS อัตโนมัติ');
      return;
    }
    setGpsLoading(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((p) => ({
          ...p,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        }));
        setGpsLoading(false);
      },
      () => {
        setErrorMsg('ไม่สามารถเข้าถึงตำแหน่ง GPS ได้ กรุณาปักหมุดบนแผนที่หรือกรอกพิกัดเอง');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const validateBeforeSave = (): string | null => {
    if (!form.caseCode.trim()) return 'กรุณาระบุรหัสเคส';
    if (!form.province.trim() || !form.district.trim() || !form.locationDetail.trim()) {
      return 'กรุณาระบุจังหวัด อำเภอ และรายละเอียดจุดเกิดเหตุให้ครบถ้วน';
    }
    for (const fld of activeCustomFields) {
      if (fld.required) {
        const val = form.customValues[fld.fieldKey];
        if (val === undefined || val === '') {
          return `กรุณากรอกข้อมูลในฟิลด์บังคับ: ${fld.label}`;
        }
      }
    }
    return null;
  };

  const persistIncident = async (addNextVictim: boolean) => {
    const validationErr = validateBeforeSave();
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    const activeGroupId =
      addNextVictim && !form.crashGroupId?.trim()
        ? `GRP-${Date.now().toString().slice(-6)}`
        : form.crashGroupId?.trim() || '';

    const payloadForm: IncidentDraftInput = {
      ...form,
      crashGroupId: activeGroupId,
    };

    let savedOffline = false;
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine && !editingIncident) {
        enqueueOfflineIncident(payloadForm, pii);
        savedOffline = true;
      } else {
        try {
          await saveIncidentWithPII(editingIncident, payloadForm, pii, currentUser);
        } catch (err) {
          if (!editingIncident && isLikelyNetworkError(err)) {
            enqueueOfflineIncident(payloadForm, pii);
            savedOffline = true;
          } else {
            throw err;
          }
        }
      }

      if (addNextVictim && !editingIncident) {
        const nextSeq = victimSeq + 1;
        setVictimSeq(nextSeq);
        const nextCaseCode = `${baseCaseCode}-P${nextSeq}`.slice(0, BLUEPRINT_LIMITS.caseCodeMax);
        setForm((prev) => ({
          ...prev,
          caseCode: nextCaseCode,
          crashGroupId: activeGroupId,
          victimRole: 'passenger',
          victimGender: 'male',
          victimAge: 25,
          helmetUsed: prev.vehicleType === 'motorcycle' ? 'unknown' : 'na',
          seatbeltUsed:
            prev.vehicleType === 'sedan' || prev.vehicleType === 'pickup' ? 'unknown' : 'na',
          alcoholSuspected: 'none',
          severity: 'moderate',
          hospitalOutcome: 'admit',
          followUpStage: 'none',
          followUpNote: '',
        }));
        setPii({
          fullName: '',
          nationalIdRef: '',
          phoneNumber: '',
          homeAddress: '',
          medicalNote: '',
        });
        const modeHint = savedOffline
          ? 'บันทึกผู้ประสบเหตุลงคิวออฟไลน์แล้ว'
          : 'บันทึกผู้ประสบเหตุขึ้นคลาวด์แล้ว';
        setGroupBanner(
          `${modeHint} — กำลังกรอกข้อมูลผู้ประสบเหตุคนที่ ${nextSeq} (กลุ่มเหตุการณ์ ${activeGroupId})`
        );
        onSaved(`${modeHint} (${payloadForm.caseCode})`);
      } else {
        const msg = savedOffline
          ? `ไม่มีสัญญาณ: เก็บเคส ${payloadForm.caseCode} ลงคิวออฟไลน์และจะซิงก์อัตโนมัติ`
          : editingIncident
            ? 'อัปเดตข้อมูลเคสเรียบร้อยแล้ว'
            : `บันทึกข้อมูลเคส ${payloadForm.caseCode} ขึ้นคลาวด์สำเร็จ`;
        onSaved(msg);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistIncident(false);
  };

  const renderCustomFieldInputs = (fields: CustomFieldDefinition[]) => {
    if (fields.length === 0) return null;
    return (
      <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <p className="text-xs font-semibold text-sky-700 dark:text-sky-400">
          ฟิลด์เพิ่มเติมของหน่วยงาน
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((fld) => {
            const val = form.customValues[fld.fieldKey];
            return (
              <div key={fld.id}>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {fld.label}
                  {fld.required && <span className="ml-1 text-red-600">*</span>}
                </label>
                {fld.fieldType === 'select' ? (
                  <select
                    value={typeof val === 'string' ? val : ''}
                    onChange={(e) => updateCustomValue(fld.fieldKey, e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="">-- เลือกข้อมูล --</option>
                    {fld.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : fld.fieldType === 'boolean' ? (
                  <label className="flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(val)}
                      onChange={(e) => updateCustomValue(fld.fieldKey, e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    <span>ใช่ / มีรายการนี้</span>
                  </label>
                ) : (
                  <input
                    type={
                      fld.fieldType === 'number'
                        ? 'number'
                        : fld.fieldType === 'date'
                          ? 'date'
                          : 'text'
                    }
                    value={val !== undefined ? String(val) : ''}
                    maxLength={200}
                    onChange={(e) =>
                      updateCustomValue(
                        fld.fieldKey,
                        fld.fieldType === 'number' ? Number(e.target.value) : e.target.value
                      )
                    }
                    className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs md:items-center md:p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex max-h-[95vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl md:rounded-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-sky-700 dark:text-sky-400">
              แบบเก็บข้อมูลอุบัติเหตุทางถนน (ปรับปรุง 27 มิ.ย. 2565)
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingIncident
                  ? `แก้ไขเคส ${editingIncident.caseCode}`
                  : victimSeq > 1
                    ? `บันทึกผู้ประสบเหตุคนที่ ${victimSeq} (ร่วมเหตุการณ์)`
                    : 'บันทึกเหตุการณ์อุบัติเหตุทางถนน'}
              </h2>
              {form.crashGroupId && (
                <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                  <Users className="h-3 w-3" />
                  {form.crashGroupId}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode Toggle */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setEntryMode('rapid')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  entryMode === 'rapid'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>บันทึกด่วนหน้างาน</span>
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('standard')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  entryMode === 'standard'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <span>มาตรฐาน 5 ขั้นตอน</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Standard Stepper Tabs */}
        {entryMode === 'standard' && (
          <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-950">
            {STEPS.map((s, idx) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setStep(idx)}
                className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  step === idx
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {s.shortTitle}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {typeof navigator !== 'undefined' && !navigator.onLine && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>ขณะนี้ไม่มีสัญญาณอินเทอร์เน็ต ระบบจะเก็บเคสไว้ในคิวเครื่องและส่งขึ้นคลาวด์อัตโนมัติเมื่อออนไลน์</span>
            </div>
          )}

          {groupBanner && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
              <Users className="h-4 w-4 shrink-0" />
              <span>{groupBanner}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <VoiceFieldAssistant
            defaultExpanded={!editingIncident}
            onApplyParsed={handleApplyParsedVoiceNote}
          />

          {duplicateMatches.length > 0 && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <p className="font-semibold">
                แจ้งเตือนพบเคสที่อาจซ้ำซ้อน ({duplicateMatches.length} รายการ) จากพิกัด เวลา และอายุผู้ประสบเหตุ
              </p>
              <div className="mt-2 space-y-2">
                {duplicateMatches.map((m) => (
                  <div
                    key={m.incident.id}
                    className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-white/90 p-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/50 dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {m.incident.caseCode} · {m.incident.incidentDate} {m.incident.incidentTime} น.
                      </p>
                      <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {m.incident.locationDetail} · {m.reasons.join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const grp =
                          m.incident.crashGroupId || `GRP-${m.incident.caseCode.slice(-8)}`;
                        setForm((prev) => ({
                          ...prev,
                          crashGroupId: grp,
                        }));
                        setGroupBanner(
                          `เชื่อมโยงกับเคส ${m.incident.caseCode} ในกลุ่มเหตุการณ์ ${grp} แล้ว (กรณีเป็นผู้ประสบเหตุร่วมคัน)`
                        );
                      }}
                      className="rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-300"
                    >
                      เชื่อมโยงเป็นผู้ประสบเหตุร่วมคัน
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {entryMode === 'rapid' ? (
            <div className="space-y-5">
              {/* Block 1: Rapid Crash Scene */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    1. พิกัดและสถานที่เกิดเหตุ (ส่งต่ออัตโนมัติเมื่อเพิ่มผู้ประสบเหตุคนถัดไป)
                  </h3>
                  <button
                    type="button"
                    onClick={handleLocateGps}
                    disabled={gpsLoading}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>{gpsLoading ? 'กำลังหาพิกัด...' : 'ดึงพิกัด GPS ปัจจุบัน'}</span>
                  </button>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      รหัสเคส *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(editingIncident)}
                      maxLength={BLUEPRINT_LIMITS.caseCodeMax}
                      value={form.caseCode}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          caseCode: e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''),
                        }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      วันที่ *
                    </label>
                    <input
                      type="date"
                      required
                      value={form.incidentDate}
                      onChange={(e) => setForm((p) => ({ ...p, incidentDate: e.target.value }))}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      เวลา *
                    </label>
                    <input
                      type="time"
                      required
                      value={form.incidentTime}
                      onChange={(e) => setForm((p) => ({ ...p, incidentTime: e.target.value }))}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      จังหวัด *
                    </label>
                    <select
                      value={form.province}
                      disabled={Boolean(scopedProvince)}
                      onChange={(e) => setForm((p) => ({ ...p, province: e.target.value }))}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {THAI_PROVINCES.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      อำเภอ / เขต *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={BLUEPRINT_LIMITS.districtMax}
                      value={form.district}
                      onChange={(e) => setForm((p) => ({ ...p, district: e.target.value }))}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      จุดเกิดเหตุ / ถนน / กม. *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={BLUEPRINT_LIMITS.locationDetailMax}
                      placeholder="เช่น ทล.2 กม.38 หน้าตลาด..."
                      value={form.locationDetail}
                      onChange={(e) => setForm((p) => ({ ...p, locationDetail: e.target.value }))}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      ประเภทถนน
                    </label>
                    <select
                      value={form.roadType}
                      onChange={(e) => setForm((p) => ({ ...p, roadType: e.target.value as RoadType }))}
                      className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(ROAD_TYPE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      แสงสว่าง
                    </label>
                    <select
                      value={form.lightingCondition}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, lightingCondition: e.target.value as LightingCondition }))
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(LIGHTING_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      ละติจูด
                    </label>
                    <input
                      type="number"
                      step="0.000001"
                      value={form.lat}
                      onChange={(e) => setForm((p) => ({ ...p, lat: Number(e.target.value) }))}
                      className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      ลองจิจูด
                    </label>
                    <input
                      type="number"
                      step="0.000001"
                      value={form.lng}
                      onChange={(e) => setForm((p) => ({ ...p, lng: Number(e.target.value) }))}
                      className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              {/* Block 2: Rapid Victim + Vehicle + Severity */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  2. ผู้ประสบเหตุ ยานพาหนะ ความเสี่ยง และระดับความรุนแรง
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      สถานะ
                    </label>
                    <select
                      value={form.victimRole}
                      onChange={(e) => setForm((p) => ({ ...p, victimRole: e.target.value as VictimRole }))}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(VICTIM_ROLE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      เพศ
                    </label>
                    <select
                      value={form.victimGender}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, victimGender: e.target.value as VictimGender }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(GENDER_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      อายุ (ปี)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={125}
                      value={form.victimAge}
                      onChange={(e) => setForm((p) => ({ ...p, victimAge: Number(e.target.value) }))}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      ยานพาหนะผู้ประสบเหตุ
                    </label>
                    <select
                      value={form.vehicleType}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, vehicleType: e.target.value as VehicleType }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(VEHICLE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      คู่กรณี
                    </label>
                    <select
                      value={form.counterpartyVehicle}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          counterpartyVehicle: e.target.value as CounterpartyVehicle,
                        }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(COUNTERPARTY_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      หมวกนิรภัย
                    </label>
                    <select
                      value={form.helmetUsed}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, helmetUsed: e.target.value as SafetyEquipUsage }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(SAFETY_EQUIP_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      แอลกอฮอล์
                    </label>
                    <select
                      value={form.alcoholSuspected}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, alcoholSuspected: e.target.value as AlcoholStatus }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(ALCOHOL_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      เข็มขัดนิรภัย
                    </label>
                    <select
                      value={form.seatbeltUsed}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, seatbeltUsed: e.target.value as SafetyEquipUsage }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(SAFETY_EQUIP_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      ระดับความรุนแรง *
                    </label>
                    <select
                      value={form.severity}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, severity: e.target.value as SeverityLevel }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(SEVERITY_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      ผลการรักษา / จำหน่าย รพ. *
                    </label>
                    <select
                      value={form.hospitalOutcome}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          hospitalOutcome: e.target.value as HospitalOutcome,
                        }))
                      }
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {Object.entries(OUTCOME_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 text-xs text-slate-800 dark:border-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={form.ems1669Dispatched}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, ems1669Dispatched: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    <span>นำส่งโดยระบบการแพทย์ฉุกเฉิน 1669</span>
                  </label>
                  <label className="flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 text-xs text-slate-800 dark:border-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={form.speedingSuspected}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, speedingSuspected: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    <span>สงสัยใช้ความเร็วเกินกฎหมายกำหนด</span>
                  </label>
                </div>
              </div>

              {/* Block 3: Rapid PDPA PII */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Lock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <span>ข้อมูลส่วนบุคคล PDPA (บันทึกแยกเก็บปลอดภัย)</span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    placeholder="ชื่อ-นามสกุลผู้ประสบเหตุ"
                    maxLength={BLUEPRINT_LIMITS.fullNameMax}
                    value={pii.fullName}
                    onChange={(e) => setPii((p) => ({ ...p, fullName: e.target.value }))}
                    className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    placeholder="เบอร์โทรศัพท์ / ญาติ"
                    maxLength={BLUEPRINT_LIMITS.phoneMax}
                    value={pii.phoneNumber}
                    onChange={(e) => setPii((p) => ({ ...p, phoneNumber: e.target.value }))}
                    className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    placeholder="อาการบาดเจ็บเบื้องต้น / โรงพยาบาลรับส่ง"
                    maxLength={BLUEPRINT_LIMITS.medicalNoteMax}
                    value={pii.medicalNote}
                    onChange={(e) => setPii((p) => ({ ...p, medicalNote: e.target.value }))}
                    className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {renderCustomFieldInputs(activeCustomFields)}
            </div>
          ) : (
            <>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {STEPS[step].title}
              </h3>

              {step === 0 && (
                <div className="mt-4 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        รหัสอ้างอิงเคส <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        disabled={Boolean(editingIncident)}
                        maxLength={BLUEPRINT_LIMITS.caseCodeMax}
                        value={form.caseCode}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            caseCode: e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''),
                          }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        รหัสกลุ่มเหตุการณ์ (ถ้ามี)
                      </label>
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.crashGroupIdMax}
                        placeholder="เช่น GRP-2565-01"
                        value={form.crashGroupId || ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            crashGroupId: e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''),
                          }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div className="sm:col-span-2 grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          เลขรับแจ้ง EMS 1669
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.refCodeMax}
                          placeholder="เช่น EMS-69-0142"
                          value={form.emsRefCode || ''}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, emsRefCode: e.target.value }))
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          เลขคดีตำรวจ (สภ.)
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.refCodeMax}
                          placeholder="เช่น สภ.123/2569"
                          value={form.policeCaseNo || ''}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, policeCaseNo: e.target.value }))
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          HN โรงพยาบาล
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.refCodeMax}
                          placeholder="เช่น HN-0045123"
                          value={form.hospitalHn || ''}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, hospitalHn: e.target.value }))
                          }
                          className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        วันที่เกิดเหตุ <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={form.incidentDate}
                        onChange={(e) => setForm((p) => ({ ...p, incidentDate: e.target.value }))}
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        เวลาเกิดเหตุ <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="time"
                        required
                        value={form.incidentTime}
                        onChange={(e) => setForm((p) => ({ ...p, incidentTime: e.target.value }))}
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        จังหวัด <span className="text-red-600">*</span>
                      </label>
                      <select
                        value={form.province}
                        onChange={(e) => setForm((p) => ({ ...p, province: e.target.value }))}
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {THAI_PROVINCES.map((prov) => (
                          <option key={prov} value={prov}>
                            {prov}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        อำเภอ / เขต <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={BLUEPRINT_LIMITS.districtMax}
                        value={form.district}
                        onChange={(e) => setForm((p) => ({ ...p, district: e.target.value }))}
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ตำบล / แขวง
                      </label>
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.subdistrictMax}
                        value={form.subdistrict}
                        onChange={(e) => setForm((p) => ({ ...p, subdistrict: e.target.value }))}
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      รายละเอียดจุดเกิดเหตุ / ถนน / หลักกิโลเมตร <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={BLUEPRINT_LIMITS.locationDetailMax}
                      placeholder="เช่น ทล.2 ถนนมิตรภาพ กม.38 ช่วงทางโค้งหน้าโรงเรียน..."
                      value={form.locationDetail}
                      onChange={(e) => setForm((p) => ({ ...p, locationDetail: e.target.value }))}
                      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ละติจูด (Latitude)
                      </label>
                      <input
                        type="number"
                        step="0.000001"
                        value={form.lat}
                        onChange={(e) => setForm((p) => ({ ...p, lat: Number(e.target.value) }))}
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ลองจิจูด (Longitude)
                      </label>
                      <input
                        type="number"
                        step="0.000001"
                        value={form.lng}
                        onChange={(e) => setForm((p) => ({ ...p, lng: Number(e.target.value) }))}
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleLocateGps}
                      disabled={gpsLoading}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                    >
                      <Crosshair className="h-4 w-4" />
                      <span>{gpsLoading ? 'กำลังระบุ...' : 'ใช้พิกัด GPS ปัจจุบัน'}</span>
                    </button>
                  </div>

                  <AccidentMap
                    incidents={[]}
                    pickerMode
                    pickedLat={form.lat}
                    pickedLng={form.lng}
                    onPickLocation={(lat, lng) => setForm((p) => ({ ...p, lat, lng }))}
                    heightClassName="h-[240px]"
                  />

                  {renderCustomFieldInputs(sectionFields)}
                </div>
              )}

              {step === 1 && (
                <div className="mt-4 space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        สถานะผู้ประสบเหตุ
                      </label>
                      <select
                        value={form.victimRole}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, victimRole: e.target.value as VictimRole }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(VICTIM_ROLE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        เพศ
                      </label>
                      <select
                        value={form.victimGender}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, victimGender: e.target.value as VictimGender }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(GENDER_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        อายุ (ปี)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={125}
                        value={form.victimAge}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, victimAge: Number(e.target.value) }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        สัญชาติ
                      </label>
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.nationalityMax}
                        value={form.victimNationality}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, victimNationality: e.target.value }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Lock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                      <span>ข้อมูลส่วนบุคคลแยกเก็บเฉพาะสิทธิ์ (PDPA Subcollection)</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      ข้อมูลในกรอบนี้จะถูกแยกเก็บในคอลเลกชันลับ เข้าถึงได้เฉพาะคุณและผู้ดูแลระบบเท่านั้น ไม่แสดงบนแดชบอร์ดสถิติรวม
                    </p>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          ชื่อ-นามสกุล ผู้ประสบเหตุ
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.fullNameMax}
                          value={pii.fullName}
                          onChange={(e) => setPii((p) => ({ ...p, fullName: e.target.value }))}
                          className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          เลขอ้างอิง / บัตรประชาชน (ถ้ามี)
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.nationalIdRefMax}
                          value={pii.nationalIdRef}
                          onChange={(e) => setPii((p) => ({ ...p, nationalIdRef: e.target.value }))}
                          className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          เบอร์โทรศัพท์ติดต่อ / ญาติ
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.phoneMax}
                          value={pii.phoneNumber}
                          onChange={(e) => setPii((p) => ({ ...p, phoneNumber: e.target.value }))}
                          className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          ภูมิลำเนา / ที่อยู่
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.homeAddressMax}
                          value={pii.homeAddress}
                          onChange={(e) => setPii((p) => ({ ...p, homeAddress: e.target.value }))}
                          className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div className="mt-4">
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        บันทึกอาการบาดเจ็บ / หมายเหตุทางการแพทย์
                      </label>
                      <textarea
                        rows={2}
                        maxLength={BLUEPRINT_LIMITS.medicalNoteMax}
                        value={pii.medicalNote}
                        onChange={(e) => setPii((p) => ({ ...p, medicalNote: e.target.value }))}
                        className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {renderCustomFieldInputs(sectionFields)}
                </div>
              )}

              {step === 2 && (
                <div className="mt-4 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ประเภทยานพาหนะผู้ประสบเหตุ
                      </label>
                      <select
                        value={form.vehicleType}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, vehicleType: e.target.value as VehicleType }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(VEHICLE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ยานพาหนะ / คู่กรณี
                      </label>
                      <select
                        value={form.counterpartyVehicle}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            counterpartyVehicle: e.target.value as CounterpartyVehicle,
                          }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(COUNTERPARTY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ลักษณะการชน / การเกิดเหตุ
                      </label>
                      <select
                        value={form.collisionType}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, collisionType: e.target.value as CollisionType }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(COLLISION_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {renderCustomFieldInputs(sectionFields)}
                </div>
              )}

              {step === 3 && (
                <div className="mt-4 space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ประเภทถนน
                      </label>
                      <select
                        value={form.roadType}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, roadType: e.target.value as RoadType }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(ROAD_TYPE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ลักษณะทางกายภาพถนน
                      </label>
                      <select
                        value={form.roadGeometry}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, roadGeometry: e.target.value as RoadGeometry }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(ROAD_GEOMETRY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        สภาพผิวทาง
                      </label>
                      <select
                        value={form.surfaceCondition}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            surfaceCondition: e.target.value as SurfaceCondition,
                          }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(SURFACE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        สภาพแสงสว่าง
                      </label>
                      <select
                        value={form.lightingCondition}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            lightingCondition: e.target.value as LightingCondition,
                          }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(LIGHTING_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        การสวมหมวกนิรภัย (รถ จยย.)
                      </label>
                      <select
                        value={form.helmetUsed}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, helmetUsed: e.target.value as SafetyEquipUsage }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(SAFETY_EQUIP_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        การคาดเข็มขัดนิรภัย (รถยนต์)
                      </label>
                      <select
                        value={form.seatbeltUsed}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, seatbeltUsed: e.target.value as SafetyEquipUsage }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(SAFETY_EQUIP_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        พฤติกรรมการดื่มแอลกอฮอล์
                      </label>
                      <select
                        value={form.alcoholSuspected}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, alcoholSuspected: e.target.value as AlcoholStatus }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(ALCOHOL_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-800 dark:border-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={form.speedingSuspected}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, speedingSuspected: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    <span>สงสัยหรือตรวจพบการใช้ความเร็วเกินกว่ากฎหมายกำหนด</span>
                  </label>

                  {renderCustomFieldInputs(sectionFields)}
                </div>
              )}

              {step === 4 && (
                <div className="mt-4 space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ระดับความรุนแรง (รวมติดตามการเสียชีวิต 30 วัน)
                      </label>
                      <select
                        value={form.severity}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, severity: e.target.value as SeverityLevel }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(SEVERITY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        ผลการรักษา / สถานะการจำหน่ายโรงพยาบาล
                      </label>
                      <select
                        value={form.hospitalOutcome}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            hospitalOutcome: e.target.value as HospitalOutcome,
                          }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(OUTCOME_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        สถานะติดตามผู้ป่วย 7 วัน / 30 วัน
                      </label>
                      <select
                        value={form.followUpStage || 'none'}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            followUpStage: e.target.value as FollowUpStage,
                          }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Object.entries(FOLLOW_UP_STAGE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        หมายเหตุการติดตามผล
                      </label>
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.followUpNoteMax}
                        value={form.followUpNote || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, followUpNote: e.target.value }))
                        }
                        placeholder="เช่น ส่งตัวรักษาต่อ รพ.ศูนย์..."
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-800 dark:border-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={form.ems1669Dispatched}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, ems1669Dispatched: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-slate-300 text-sky-600"
                      />
                      <span>นำส่งผู้ประสบเหตุโดยระบบการแพทย์ฉุกเฉิน 1669</span>
                    </label>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        หน่วยงานผู้รายงาน
                      </label>
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.agencyMax}
                        value={form.reporterAgency}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, reporterAgency: e.target.value }))
                        }
                        className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {renderCustomFieldInputs(sectionFields)}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950">
          {entryMode === 'standard' ? (
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>ย้อนกลับ</span>
            </button>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              บันทึกครบ 5 หมวดมาตรฐาน 27 มิ.ย. 2565 พร้อมแยกเก็บ PDPA
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!editingIncident && (entryMode === 'rapid' || step === STEPS.length - 1) && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void persistIncident(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <UserPlus className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <span>บันทึกและเพิ่มผู้ประสบเหตุคนถัดไป</span>
              </button>
            )}

            {entryMode === 'standard' && step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <span>ถัดไป</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'กำลังบันทึก...' : 'บันทึกเคสนี้'}</span>
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};
