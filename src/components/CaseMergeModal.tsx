import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, GitMerge, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import { mergeIncidentRecords } from '../services/accidentService';
import {
  type AccidentIncident,
  ALCOHOL_LABELS,
  COLLISION_LABELS,
  COUNTERPARTY_LABELS,
  GENDER_LABELS,
  LIGHTING_LABELS,
  OUTCOME_LABELS,
  ROAD_GEOMETRY_LABELS,
  ROAD_TYPE_LABELS,
  SAFETY_EQUIP_LABELS,
  SEVERITY_SHORT_LABELS,
  type SeverityLevel,
  SURFACE_LABELS,
  type UserProfile,
  VEHICLE_LABELS,
  VICTIM_ROLE_LABELS,
} from '../types/accident';

interface CaseMergeModalProps {
  incidents: AccidentIncident[];
  currentUser: UserProfile;
  onClose: () => void;
  onMerged: (msg: string) => void;
}

const SEVERITY_RANK: Record<SeverityLevel, number> = {
  minor: 1,
  moderate: 2,
  severe: 3,
  fatal_30d: 4,
  fatal_hospital: 5,
  fatal_transit: 6,
  fatal_scene: 7,
};

type MergeFieldKey =
  | 'incidentDate'
  | 'incidentTime'
  | 'province'
  | 'district'
  | 'subdistrict'
  | 'locationDetail'
  | 'coords'
  | 'roadType'
  | 'roadGeometry'
  | 'surfaceCondition'
  | 'lightingCondition'
  | 'victimRole'
  | 'victimGender'
  | 'victimAge'
  | 'victimNationality'
  | 'vehicleType'
  | 'counterpartyVehicle'
  | 'collisionType'
  | 'helmetUsed'
  | 'seatbeltUsed'
  | 'alcoholSuspected'
  | 'speedingSuspected'
  | 'ems1669Dispatched'
  | 'severity'
  | 'hospitalOutcome'
  | 'emsRefCode'
  | 'policeCaseNo'
  | 'hospitalHn'
  | 'followUpNote';

interface FieldSpec {
  key: MergeFieldKey;
  label: string;
  section: string;
  format: (inc: AccidentIncident) => string;
}

const FIELD_SPECS: FieldSpec[] = [
  { key: 'incidentDate', label: 'วันที่เกิดเหตุ', section: 'เวลา/สถานที่', format: (i) => i.incidentDate || '-' },
  { key: 'incidentTime', label: 'เวลาเกิดเหตุ', section: 'เวลา/สถานที่', format: (i) => `${i.incidentTime || '-'} น.` },
  { key: 'province', label: 'จังหวัด', section: 'เวลา/สถานที่', format: (i) => i.province || '-' },
  { key: 'district', label: 'อำเภอ/เขต', section: 'เวลา/สถานที่', format: (i) => i.district || '-' },
  { key: 'subdistrict', label: 'ตำบล/แขวง', section: 'เวลา/สถานที่', format: (i) => i.subdistrict || '-' },
  { key: 'locationDetail', label: 'จุดเกิดเหตุ / ถนน', section: 'เวลา/สถานที่', format: (i) => i.locationDetail || '-' },
  { key: 'coords', label: 'พิกัด GPS', section: 'เวลา/สถานที่', format: (i) => `${i.lat.toFixed(5)}, ${i.lng.toFixed(5)}` },
  { key: 'roadType', label: 'ประเภทถนน', section: 'ถนน/สภาพแวดล้อม', format: (i) => ROAD_TYPE_LABELS[i.roadType] },
  { key: 'roadGeometry', label: 'ลักษณะกายภาพถนน', section: 'ถนน/สภาพแวดล้อม', format: (i) => ROAD_GEOMETRY_LABELS[i.roadGeometry] },
  { key: 'surfaceCondition', label: 'สภาพผิวทาง', section: 'ถนน/สภาพแวดล้อม', format: (i) => SURFACE_LABELS[i.surfaceCondition] },
  { key: 'lightingCondition', label: 'แสงสว่าง', section: 'ถนน/สภาพแวดล้อม', format: (i) => LIGHTING_LABELS[i.lightingCondition] },
  { key: 'victimRole', label: 'สถานะผู้ประสบเหตุ', section: 'ผู้ประสบเหตุ/รถ', format: (i) => VICTIM_ROLE_LABELS[i.victimRole] },
  { key: 'victimGender', label: 'เพศ', section: 'ผู้ประสบเหตุ/รถ', format: (i) => GENDER_LABELS[i.victimGender] },
  { key: 'victimAge', label: 'อายุ (ปี)', section: 'ผู้ประสบเหตุ/รถ', format: (i) => `${i.victimAge} ปี` },
  { key: 'victimNationality', label: 'สัญชาติ', section: 'ผู้ประสบเหตุ/รถ', format: (i) => i.victimNationality || '-' },
  { key: 'vehicleType', label: 'ยานพาหนะ', section: 'ผู้ประสบเหตุ/รถ', format: (i) => VEHICLE_LABELS[i.vehicleType] },
  { key: 'counterpartyVehicle', label: 'คู่กรณี', section: 'ผู้ประสบเหตุ/รถ', format: (i) => COUNTERPARTY_LABELS[i.counterpartyVehicle] },
  { key: 'collisionType', label: 'ลักษณะการชน', section: 'ผู้ประสบเหตุ/รถ', format: (i) => COLLISION_LABELS[i.collisionType] },
  { key: 'helmetUsed', label: 'หมวกนิรภัย', section: 'พฤติกรรม/ความรุนแรง', format: (i) => SAFETY_EQUIP_LABELS[i.helmetUsed] },
  { key: 'seatbeltUsed', label: 'เข็มขัดนิรภัย', section: 'พฤติกรรม/ความรุนแรง', format: (i) => SAFETY_EQUIP_LABELS[i.seatbeltUsed] },
  { key: 'alcoholSuspected', label: 'แอลกอฮอล์', section: 'พฤติกรรม/ความรุนแรง', format: (i) => ALCOHOL_LABELS[i.alcoholSuspected] },
  { key: 'speedingSuspected', label: 'ขับเร็วเกินกำหนด', section: 'พฤติกรรม/ความรุนแรง', format: (i) => (i.speedingSuspected ? 'ใช่' : 'ไม่ระบุ/ปกติ') },
  { key: 'ems1669Dispatched', label: 'นำส่งโดย 1669', section: 'พฤติกรรม/ความรุนแรง', format: (i) => (i.ems1669Dispatched ? 'ใช่ (1669 ออกเหตุ)' : 'ไม่') },
  { key: 'severity', label: 'ระดับความรุนแรง', section: 'พฤติกรรม/ความรุนแรง', format: (i) => SEVERITY_SHORT_LABELS[i.severity] },
  { key: 'hospitalOutcome', label: 'ผลการรักษา รพ.', section: 'พฤติกรรม/ความรุนแรง', format: (i) => OUTCOME_LABELS[i.hospitalOutcome] },
  { key: 'emsRefCode', label: 'รหัสสั่งการ 1669', section: 'รหัสอ้างอิง 3 ฐาน', format: (i) => i.emsRefCode || '-' },
  { key: 'policeCaseNo', label: 'เลขคดีตำรวจ', section: 'รหัสอ้างอิง 3 ฐาน', format: (i) => i.policeCaseNo || '-' },
  { key: 'hospitalHn', label: 'HN โรงพยาบาล', section: 'รหัสอ้างอิง 3 ฐาน', format: (i) => i.hospitalHn || '-' },
  { key: 'followUpNote', label: 'หมายเหตุติดตาม', section: 'รหัสอ้างอิง 3 ฐาน', format: (i) => i.followUpNote || '-' },
];

function computeSmartChoices(items: AccidentIncident[]): Record<MergeFieldKey, number> {
  const choices = {} as Record<MergeFieldKey, number>;

  const pickFirstNonEmpty = (getter: (i: AccidentIncident) => string) => {
    const idx = items.findIndex((x) => {
      const v = getter(x).trim();
      return v.length > 0 && v !== 'unknown' && v !== 'other';
    });
    return idx >= 0 ? idx : 0;
  };

  for (const spec of FIELD_SPECS) {
    if (spec.key === 'severity') {
      let best = 0;
      for (let i = 1; i < items.length; i++) {
        if (SEVERITY_RANK[items[i].severity] > SEVERITY_RANK[items[best].severity]) best = i;
      }
      choices[spec.key] = best;
    } else if (spec.key === 'alcoholSuspected') {
      const rank = (s: string) =>
        s === 'tested_over_limit' ? 4 : s === 'tested_under_limit' ? 3 : s === 'suspected' ? 2 : s === 'none' ? 1 : 0;
      let best = 0;
      for (let i = 1; i < items.length; i++) {
        if (rank(items[i].alcoholSuspected) > rank(items[best].alcoholSuspected)) best = i;
      }
      choices[spec.key] = best;
    } else if (spec.key === 'ems1669Dispatched') {
      const idx = items.findIndex((x) => x.ems1669Dispatched);
      choices[spec.key] = idx >= 0 ? idx : 0;
    } else if (spec.key === 'speedingSuspected') {
      const idx = items.findIndex((x) => x.speedingSuspected);
      choices[spec.key] = idx >= 0 ? idx : 0;
    } else if (spec.key === 'helmetUsed') {
      const idx = items.findIndex((x) => x.helmetUsed === 'yes' || x.helmetUsed === 'no');
      choices[spec.key] = idx >= 0 ? idx : 0;
    } else if (spec.key === 'seatbeltUsed') {
      const idx = items.findIndex((x) => x.seatbeltUsed === 'yes' || x.seatbeltUsed === 'no');
      choices[spec.key] = idx >= 0 ? idx : 0;
    } else if (spec.key === 'locationDetail' || spec.key === 'followUpNote') {
      let best = 0;
      for (let i = 1; i < items.length; i++) {
        if ((items[i][spec.key] || '').length > (items[best][spec.key] || '').length) best = i;
      }
      choices[spec.key] = best;
    } else if (spec.key === 'emsRefCode' || spec.key === 'policeCaseNo' || spec.key === 'hospitalHn') {
      const refKey = spec.key;
      choices[refKey] = pickFirstNonEmpty((x) => x[refKey] || '');
    } else if (spec.key === 'subdistrict' || spec.key === 'victimNationality') {
      const textKey = spec.key;
      choices[textKey] = pickFirstNonEmpty((x) => x[textKey] || '');
    } else if (spec.key === 'hospitalOutcome') {
      const idx = items.findIndex((x) => x.hospitalOutcome !== 'unknown');
      choices[spec.key] = idx >= 0 ? idx : 0;
    } else if (spec.key === 'victimAge') {
      const idx = items.findIndex((x) => x.victimAge > 0);
      choices[spec.key] = idx >= 0 ? idx : 0;
    } else {
      choices[spec.key] = 0;
    }
  }

  return choices;
}

function getSourceTag(inc: AccidentIncident): string {
  const tags: string[] = [];
  if (inc.policeCaseNo) tags.push('ตำรวจ');
  if (inc.emsRefCode || inc.ems1669Dispatched) tags.push('1669');
  if (inc.hospitalHn) tags.push('รพ.');
  return tags.length > 0 ? tags.join(' / ') : inc.reporterAgency;
}

export const CaseMergeModal: React.FC<CaseMergeModalProps> = ({
  incidents,
  currentUser,
  onClose,
  onMerged,
}) => {
  const candidates = useMemo(() => incidents.slice(0, 3), [incidents]);
  const [masterIdx, setMasterIdx] = useState(0);
  const [choices, setChoices] = useState<Record<MergeFieldKey, number>>(() =>
    computeSmartChoices(candidates)
  );
  const [deleteDuplicates, setDeleteDuplicates] = useState(currentUser.role === 'admin');
  const [showDiffOnly, setShowDiffOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAdmin = currentUser.role === 'admin';

  const visibleSpecs = useMemo(() => {
    if (!showDiffOnly) return FIELD_SPECS;
    return FIELD_SPECS.filter((spec) => {
      const vals = candidates.map((c) => spec.format(c));
      return new Set(vals).size > 1;
    });
  }, [showDiffOnly, candidates]);

  const diffCount = useMemo(() => {
    return FIELD_SPECS.filter((spec) => new Set(candidates.map((c) => spec.format(c))).size > 1).length;
  }, [candidates]);

  const handleSmartAutoPick = () => {
    setChoices(computeSmartChoices(candidates));
  };

  const handleCommitMerge = async () => {
    if (candidates.length < 2) return;
    const master = candidates[masterIdx] || candidates[0];
    const duplicates = candidates.filter((c) => c.id !== master.id);

    setSaving(true);
    setErrorMsg(null);

    try {
      const pick = <K extends keyof AccidentIncident>(field: MergeFieldKey, key: K) => {
        const idx = choices[field] ?? 0;
        return (candidates[idx] || master)[key];
      };

      const coordsSrc = candidates[choices.coords ?? 0] || master;

      const mergedValues: Partial<AccidentIncident> = {
        incidentDate: pick('incidentDate', 'incidentDate'),
        incidentTime: pick('incidentTime', 'incidentTime'),
        province: pick('province', 'province'),
        district: pick('district', 'district'),
        subdistrict: pick('subdistrict', 'subdistrict'),
        locationDetail: pick('locationDetail', 'locationDetail'),
        lat: coordsSrc.lat,
        lng: coordsSrc.lng,
        roadType: pick('roadType', 'roadType'),
        roadGeometry: pick('roadGeometry', 'roadGeometry'),
        surfaceCondition: pick('surfaceCondition', 'surfaceCondition'),
        lightingCondition: pick('lightingCondition', 'lightingCondition'),
        victimRole: pick('victimRole', 'victimRole'),
        victimGender: pick('victimGender', 'victimGender'),
        victimAge: pick('victimAge', 'victimAge'),
        victimNationality: pick('victimNationality', 'victimNationality'),
        vehicleType: pick('vehicleType', 'vehicleType'),
        counterpartyVehicle: pick('counterpartyVehicle', 'counterpartyVehicle'),
        collisionType: pick('collisionType', 'collisionType'),
        helmetUsed: pick('helmetUsed', 'helmetUsed'),
        seatbeltUsed: pick('seatbeltUsed', 'seatbeltUsed'),
        alcoholSuspected: pick('alcoholSuspected', 'alcoholSuspected'),
        speedingSuspected: pick('speedingSuspected', 'speedingSuspected'),
        ems1669Dispatched: pick('ems1669Dispatched', 'ems1669Dispatched'),
        severity: pick('severity', 'severity'),
        hospitalOutcome: pick('hospitalOutcome', 'hospitalOutcome'),
        emsRefCode: pick('emsRefCode', 'emsRefCode'),
        policeCaseNo: pick('policeCaseNo', 'policeCaseNo'),
        hospitalHn: pick('hospitalHn', 'hospitalHn'),
        followUpNote: pick('followUpNote', 'followUpNote'),
      };

      const result = await mergeIncidentRecords(
        master,
        duplicates,
        mergedValues,
        currentUser,
        isAdmin && deleteDuplicates
      );

      if (result.deletedCount > 0) {
        onMerged(
          `รวมข้อมูลเข้าสู่ ${master.caseCode} และลบรายการซ้ำ ${result.deletedCount} รายการแล้ว`
        );
      } else {
        onMerged(
          `รวมข้อมูลเข้าสู่ ${master.caseCode} และเชื่อมโยงกลุ่ม ${result.linkedCount} รายการแล้ว`
        );
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถรวมข้อมูลเคสซ้ำได้');
    } finally {
      setSaving(false);
    }
  };

  if (candidates.length < 2) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 backdrop-blur-xs md:items-center md:p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl md:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-sky-700 dark:text-sky-400">
              <GitMerge className="h-4 w-4" />
              <span className="text-xs font-semibold">เทียบและรวมเคสซ้ำ 3 หน่วยงาน</span>
            </div>
            <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
              เลือกข้อมูลที่ถูกต้องทีละช่องจาก {candidates.length} รายการ
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              คลิกเลือกช่องข้อมูลที่ต้องการเก็บไว้ในเคสหลัก (พบความแตกต่าง {diffCount} ช่อง)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="ปิดหน้าต่างรวมเคส"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSmartAutoPick}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>เลือกค่าที่ดีที่สุดอัตโนมัติ</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDiffOnly((v) => !v)}
              className={`min-h-[34px] rounded-lg border px-3 font-medium transition-colors ${
                showDiffOnly
                  ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {showDiffOnly ? 'แสดงทุกช่อง' : `แสดงเฉพาะช่องที่ต่างกัน (${diffCount})`}
            </button>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            รวมรหัสอ้างอิง 1669 / เลขคดี / HN ไว้ในเคสหลักอัตโนมัติ
          </span>
        </div>

        {/* Comparison Table */}
        <div className="flex-1 overflow-auto p-4">
          {errorMsg && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-950">
                <tr>
                  <th className="w-40 border-b border-r border-slate-200 px-3 py-3 font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200">
                    หัวข้อข้อมูล
                  </th>
                  {candidates.map((inc, idx) => {
                    const isMaster = idx === masterIdx;
                    return (
                      <th
                        key={inc.id}
                        className={`min-w-[210px] border-b border-r border-slate-200 px-3 py-2.5 align-top last:border-r-0 dark:border-slate-800 ${
                          isMaster ? 'bg-sky-50 dark:bg-sky-950/50' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                              {inc.caseCode}
                            </p>
                            <p className="truncate text-[11px] font-normal text-slate-500 dark:text-slate-400">
                              {getSourceTag(inc)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setMasterIdx(idx)}
                            className={`rounded-md px-2 py-1 text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                              isMaster
                                ? 'bg-sky-600 text-white'
                                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                            }`}
                          >
                            {isMaster ? 'เคสหลัก' : 'ตั้งเป็นหลัก'}
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleSpecs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={candidates.length + 1}
                      className="p-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      ไม่พบช่องข้อมูลที่แตกต่างกันระหว่างรายการเหล่านี้
                    </td>
                  </tr>
                ) : (
                  visibleSpecs.map((spec) => {
                    const vals = candidates.map((c) => spec.format(c));
                    const hasDiff = new Set(vals).size > 1;
                    return (
                      <tr
                        key={spec.key}
                        className={hasDiff ? 'bg-amber-50/35 dark:bg-amber-950/15' : ''}
                      >
                        <td className="border-r border-slate-200 px-3 py-2.5 align-top font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300">
                          <div>{spec.label}</div>
                          <div className="text-[10px] font-normal text-slate-400">
                            {spec.section}
                          </div>
                        </td>
                        {candidates.map((inc, idx) => {
                          const selected = (choices[spec.key] ?? 0) === idx;
                          const valText = vals[idx];
                          return (
                            <td
                              key={`${spec.key}-${inc.id}`}
                              onClick={() =>
                                setChoices((prev) => ({
                                  ...prev,
                                  [spec.key]: idx,
                                }))
                              }
                              className={`cursor-pointer border-r border-slate-200 px-3 py-2.5 align-top transition-colors last:border-r-0 dark:border-slate-800 ${
                                selected
                                  ? 'bg-sky-50/90 text-slate-950 ring-1 ring-inset ring-sky-500 dark:bg-sky-950/60 dark:text-slate-50'
                                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                              }`}
                            >
                              <div className="flex items-start gap-2">
                                <span
                                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                    selected
                                      ? 'border-sky-600 bg-sky-600 text-white'
                                      : 'border-slate-300 dark:border-slate-600'
                                  }`}
                                >
                                  {selected && <CheckCircle2 className="h-3 w-3" />}
                                </span>
                                <span className={`break-words ${selected ? 'font-semibold' : ''}`}>
                                  {valText}
                                </span>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-950">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {isAdmin ? (
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={deleteDuplicates}
                  onChange={(e) => setDeleteDuplicates(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
                />
                <span className="inline-flex items-center gap-1.5">
                  <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                  ลบรายการที่ซ้ำออกหลังรวมข้อมูลสำเร็จ (คงเหลือเฉพาะเคสหลัก{' '}
                  <strong className="font-mono">{candidates[masterIdx]?.caseCode}</strong>)
                </span>
              </label>
            ) : (
              <span>
                สิทธิ์เจ้าหน้าที่: ระบบจะอัปเดตเคสหลัก{' '}
                <strong className="font-mono">{candidates[masterIdx]?.caseCode}</strong>{' '}
                และเชื่อมโยงกลุ่มเดียวกัน (การลบถาวรใช้สิทธิ์ Admin)
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCommitMerge()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GitMerge className="h-4 w-4" />
              )}
              <span>
                {saving ? 'กำลังรวมข้อมูล...' : 'ยืนยันการรวมข้อมูลเคส'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
