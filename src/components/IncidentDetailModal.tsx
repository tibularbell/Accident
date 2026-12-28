import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, GitMerge, Lock, MapPin, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { loadVictimPII } from '../services/accidentService';
import { findPotentialDuplicates } from '../services/duplicateDetection';
import {
  type AccidentIncident,
  ALCOHOL_LABELS,
  COLLISION_LABELS,
  COUNTERPARTY_LABELS,
  type CustomFieldDefinition,
  FOLLOW_UP_STAGE_LABELS,
  GENDER_LABELS,
  isFatalSeverity,
  LIGHTING_LABELS,
  OUTCOME_LABELS,
  ROAD_GEOMETRY_LABELS,
  ROAD_TYPE_LABELS,
  SAFETY_EQUIP_LABELS,
  SEVERITY_LABELS,
  SEVERITY_SHORT_LABELS,
  SURFACE_LABELS,
  type UserProfile,
  VEHICLE_LABELS,
  VICTIM_ROLE_LABELS,
  type VictimPII,
} from '../types/accident';
import { ScenePhotoEditor } from './ScenePhotoEditor';

interface IncidentDetailModalProps {
  incident: AccidentIncident | null;
  allIncidents?: AccidentIncident[];
  currentUser: UserProfile;
  customFields: CustomFieldDefinition[];
  onClose: () => void;
  onEdit: (incident: AccidentIncident, pii: VictimPII | null) => void;
  onDelete: (incident: AccidentIncident) => void;
  onSelectIncident?: (incident: AccidentIncident) => void;
  onOpenMerge?: (items: AccidentIncident[]) => void;
}

export const IncidentDetailModal: React.FC<IncidentDetailModalProps> = ({
  incident,
  allIncidents = [],
  currentUser,
  customFields,
  onClose,
  onEdit,
  onDelete,
  onSelectIncident,
  onOpenMerge,
}) => {
  const [pii, setPii] = useState<VictimPII | null>(null);
  const [piiLoading, setPiiLoading] = useState(false);

  const coVictims = useMemo(() => {
    if (!incident?.crashGroupId) return [];
    return allIncidents.filter(
      (item) => item.crashGroupId === incident.crashGroupId && item.id !== incident.id
    );
  }, [incident, allIncidents]);

  const potentialDups = useMemo(() => {
    if (!incident || allIncidents.length < 2) return [];
    return findPotentialDuplicates(
      {
        incidentDate: incident.incidentDate,
        incidentTime: incident.incidentTime,
        lat: incident.lat,
        lng: incident.lng,
        victimAge: incident.victimAge,
        province: incident.province,
        district: incident.district,
        vehicleType: incident.vehicleType,
      },
      allIncidents,
      incident.id
    );
  }, [incident, allIncidents]);

  const canAccessPII =
    incident !== null &&
    (currentUser.role === 'admin' || incident.reportedBy === currentUser.uid);

  const isTerminal =
    incident !== null &&
    (isFatalSeverity(incident.severity) || incident.hospitalOutcome === 'deceased');

  const canEdit =
    incident !== null &&
    (currentUser.role === 'admin' ||
      (incident.reportedBy === currentUser.uid && !isTerminal));

  useEffect(() => {
    if (!incident || !canAccessPII) {
      setPii(null);
      return;
    }
    let active = true;
    setPiiLoading(true);
    loadVictimPII(incident.id)
      .then((res) => {
        if (active) setPii(res);
      })
      .catch(() => {
        if (active) setPii(null);
      })
      .finally(() => {
        if (active) setPiiLoading(false);
      });
    return () => {
      active = false;
    };
  }, [incident, canAccessPII]);

  if (!incident) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs md:items-center md:p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl md:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                {incident.caseCode}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {incident.incidentDate} {incident.incidentTime} น.
              </span>
              <span aria-hidden="true">·</span>
              <span>จ.{incident.province}</span>
            </div>
            <h3 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
              {SEVERITY_LABELS[incident.severity]}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="ปิดรายละเอียด"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5 text-sm">
          {/* Section 1 */}
          <section className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              หมวด 1 · สถานที่และสภาพแวดล้อมจุดเกิดเหตุ
            </h4>
            <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">จุดเกิดเหตุ</p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {incident.locationDetail}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  ต.{incident.subdistrict || '-'} · อ.{incident.district} · จ.{incident.province}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">พิกัด GPS</p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                  <MapPin className="h-3.5 w-3.5 text-sky-600" />
                  {incident.lat.toFixed(6)}, {incident.lng.toFixed(6)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {ROAD_TYPE_LABELS[incident.roadType]} · {ROAD_GEOMETRY_LABELS[incident.roadGeometry]}
                </p>
              </div>
              {(incident.emsRefCode || incident.policeCaseNo || incident.hospitalHn) && (
                <div className="sm:col-span-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="font-medium text-slate-500 dark:text-slate-400">รหัสอ้างอิง 3 ฐาน:</span>
                  {incident.emsRefCode && (
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      1669: <strong>{incident.emsRefCode}</strong>
                    </span>
                  )}
                  {incident.policeCaseNo && (
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      คดี: <strong>{incident.policeCaseNo}</strong>
                    </span>
                  )}
                  {incident.hospitalHn && (
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      HN: <strong>{incident.hospitalHn}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Section 2: PDPA Isolated PII */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                หมวด 2 · ข้อมูลผู้ประสบเหตุและการคุ้มครองข้อมูลส่วนบุคคล (PDPA)
              </h4>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                {canAccessPII ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    ได้รับสิทธิ์เข้าถึงข้อมูลส่วนบุคคล
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-amber-600" />
                    ซ่อนข้อมูลส่วนบุคคลตามหลัก PDPA
                  </>
                )}
              </span>
            </div>
            <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">ข้อมูลเชิงสถิติ (De-identified)</p>
                <p className="mt-1 text-slate-900 dark:text-slate-100">
                  สถานะ: {VICTIM_ROLE_LABELS[incident.victimRole]} · เพศ: {GENDER_LABELS[incident.victimGender]}
                </p>
                <p className="mt-0.5 tabular-nums text-slate-600 dark:text-slate-300">
                  อายุ: {incident.victimAge} ปี · สัญชาติ: {incident.victimNationality}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">ข้อมูลระบุตัวตน (PII Subcollection)</p>
                {!canAccessPII ? (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    เข้าถึงได้เฉพาะผู้ดูแลระบบหรือเจ้าหน้าที่ผู้บันทึกเคสนี้เท่านั้น
                  </p>
                ) : piiLoading ? (
                  <p className="mt-1 text-xs text-slate-500">กำลังโหลดข้อมูลส่วนบุคคล...</p>
                ) : pii ? (
                  <div className="mt-1 space-y-0.5 text-xs text-slate-700 dark:text-slate-200">
                    <p>ชื่อ-สกุล: {pii.fullName || '-'}</p>
                    <p className="font-mono tabular-nums">
                      อ้างอิง/บัตร: {pii.nationalIdRef || '-'} · โทร: {pii.phoneNumber || '-'}
                    </p>
                    <p>ที่อยู่: {pii.homeAddress || '-'}</p>
                    {pii.medicalNote && <p>บันทึกแพทย์: {pii.medicalNote}</p>}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">ไม่มีข้อมูลส่วนบุคคลเพิ่มเติม</p>
                )}
              </div>
            </div>
          </section>

          {/* Section 3 & 4 */}
          <section className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                หมวด 3 · ยานพาหนะและลักษณะการชน
              </h4>
              <dl className="mt-2 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">ยานพาหนะผู้ประสบเหตุ</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {VEHICLE_LABELS[incident.vehicleType]}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">คู่กรณี</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {COUNTERPARTY_LABELS[incident.counterpartyVehicle]}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">ลักษณะการชน</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {COLLISION_LABELS[incident.collisionType]}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">ผิวทาง / แสงสว่าง</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {SURFACE_LABELS[incident.surfaceCondition]} · {LIGHTING_LABELS[incident.lightingCondition]}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                หมวด 4-5 · พฤติกรรมเสี่ยงและผลการรักษา
              </h4>
              <dl className="mt-2 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">หมวกนิรภัย / เข็มขัด</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {SAFETY_EQUIP_LABELS[incident.helmetUsed]} / {SAFETY_EQUIP_LABELS[incident.seatbeltUsed]}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">แอลกอฮอล์</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {ALCOHOL_LABELS[incident.alcoholSuspected]}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">ขับเร็ว / นำส่ง 1669</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {incident.speedingSuspected ? 'ใช้ความเร็วเกินกำหนด' : 'ปกติ'} ·{' '}
                    {incident.ems1669Dispatched ? 'นำส่งโดย 1669' : 'ไม่ได้ใช้ 1669'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">ผลการรักษา รพ.</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {OUTCOME_LABELS[incident.hospitalOutcome]}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">การติดตามผล 7/30 วัน</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {FOLLOW_UP_STAGE_LABELS[incident.followUpStage || 'none']}
                  </dd>
                </div>
                {incident.followUpNote && (
                  <div className="pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    หมายเหตุติดตาม: {incident.followUpNote}
                  </div>
                )}
              </dl>
            </div>
          </section>

          {incident.crashGroupId && (
            <section className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Users className="h-3.5 w-3.5 text-sky-600" />
                <span>
                  ผู้ประสบเหตุร่วมเหตุการณ์เดียวกัน (กลุ่ม {incident.crashGroupId})
                </span>
              </h4>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                {coVictims.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    ยังไม่มีผู้ประสบเหตุรายอื่นที่เชื่อมโยงกับกลุ่มเหตุการณ์นี้
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {coVictims.map((cv) => (
                      <button
                        key={cv.id}
                        type="button"
                        onClick={() => onSelectIncident?.(cv)}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-800"
                      >
                        <div>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {cv.caseCode}
                          </span>
                          <span className="ml-2 text-slate-600 dark:text-slate-300">
                            {VICTIM_ROLE_LABELS[cv.victimRole]} ({cv.victimAge} ปี)
                          </span>
                        </div>
                        <span className="font-medium text-sky-700 dark:text-sky-400">
                          {SEVERITY_SHORT_LABELS[cv.severity]}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Custom Fields */}
          {customFields.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                ข้อมูลเพิ่มเติมที่กำหนดเองของหน่วยงาน
              </h4>
              <div className="grid gap-2 rounded-xl border border-slate-200 p-4 sm:grid-cols-2 dark:border-slate-800">
                {customFields.map((fld) => {
                  const val = incident.customValues?.[fld.fieldKey];
                  return (
                    <div key={fld.id} className="text-xs">
                      <span className="text-slate-500 dark:text-slate-400">{fld.label}: </span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {typeof val === 'boolean'
                          ? val
                            ? 'ใช่'
                            : 'ไม่ใช่'
                          : val !== undefined && val !== ''
                            ? String(val)
                            : '-'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Scene Evidence Photos with PDPA Blur Editor */}
          <section>
            <ScenePhotoEditor
              incidentId={incident.id}
              caseCode={incident.caseCode}
              currentUser={currentUser}
              canUpload={currentUser.role === 'admin' || currentUser.role === 'officer'}
            />
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            บันทึกโดยหน่วยงาน: {incident.reporterAgency}
            {isTerminal && currentUser.role !== 'admin' && ' · เคสเสียชีวิตล็อกการแก้ไขเฉพาะ Admin'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenMerge && potentialDups.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenMerge([incident, ...potentialDups.slice(0, 2).map((d) => d.incident)])}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
              >
                <GitMerge className="h-3.5 w-3.5" />
                <span>เทียบเคสซ้ำ ({potentialDups.length})</span>
              </button>
            )}
            {currentUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => onDelete(incident)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>ลบเคส</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => onEdit(incident, pii)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>แก้ไขข้อมูลเคส</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
