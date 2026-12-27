import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  Lock,
  Save,
  X,
} from 'lucide-react';
import { updateIncidentFollowUp } from '../services/accidentService';
import {
  type AccidentIncident,
  BLUEPRINT_LIMITS,
  FOLLOW_UP_STAGE_LABELS,
  type FollowUpStage,
  type HospitalOutcome,
  isFatalSeverity,
  OUTCOME_LABELS,
  SEVERITY_LABELS,
  SEVERITY_SHORT_LABELS,
  type SeverityLevel,
  type UserProfile,
  VEHICLE_LABELS,
} from '../types/accident';

interface FollowUpQueueViewProps {
  incidents: AccidentIncident[];
  currentUser: UserProfile;
  onSelectIncident: (inc: AccidentIncident) => void;
  onNotify: (msg: string) => void;
}

export function getElapsedDays(incidentDate: string): number {
  const ts = new Date(`${incidentDate}T00:00:00`).getTime();
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24)));
}

export function getFollowUpAlertStatus(inc: AccidentIncident): 'due30' | 'due7' | 'monitoring' | 'completed' {
  const stage = inc.followUpStage || 'none';
  if (stage === 'day30_completed' || isFatalSeverity(inc.severity) || inc.hospitalOutcome === 'deceased') {
    return 'completed';
  }
  if (inc.hospitalOutcome === 'outpatient') {
    return 'completed';
  }
  const days = getElapsedDays(inc.incidentDate);
  if (days >= 30) return 'due30';
  if (days >= 7 && stage === 'none') return 'due7';
  return 'monitoring';
}

export const FollowUpQueueView: React.FC<FollowUpQueueViewProps> = ({
  incidents,
  currentUser,
  onSelectIncident,
  onNotify,
}) => {
  const [tab, setTab] = useState<'urgent' | 'monitoring' | 'completed'>('urgent');
  const [updatingTarget, setUpdatingTarget] = useState<AccidentIncident | null>(null);
  const [nextStage, setNextStage] = useState<FollowUpStage>('day7_checked');
  const [nextOutcome, setNextOutcome] = useState<HospitalOutcome>('admit');
  const [nextSeverity, setNextSeverity] = useState<SeverityLevel>('moderate');
  const [nextNote, setNextNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const categorized = useMemo(() => {
    const due30: Array<{ inc: AccidentIncident; days: number }> = [];
    const due7: Array<{ inc: AccidentIncident; days: number }> = [];
    const monitoring: Array<{ inc: AccidentIncident; days: number }> = [];
    const completed: Array<{ inc: AccidentIncident; days: number }> = [];

    for (const inc of incidents) {
      const days = getElapsedDays(inc.incidentDate);
      const status = getFollowUpAlertStatus(inc);
      if (status === 'due30') due30.push({ inc, days });
      else if (status === 'due7') due7.push({ inc, days });
      else if (status === 'monitoring') monitoring.push({ inc, days });
      else if (
        inc.hospitalOutcome === 'admit' ||
        inc.hospitalOutcome === 'refer' ||
        inc.followUpStage === 'day30_completed' ||
        inc.severity === 'fatal_30d'
      ) {
        completed.push({ inc, days });
      }
    }

    due30.sort((a, b) => b.days - a.days);
    due7.sort((a, b) => b.days - a.days);
    monitoring.sort((a, b) => b.days - a.days);
    completed.sort((a, b) => b.days - a.days);

    return {
      urgent: [...due30.map((x) => ({ ...x, bucket: 'due30' as const })), ...due7.map((x) => ({ ...x, bucket: 'due7' as const }))],
      due30Count: due30.length,
      due7Count: due7.length,
      monitoring,
      completed,
    };
  }, [incidents]);

  const openUpdateModal = (inc: AccidentIncident, days: number) => {
    setUpdatingTarget(inc);
    setErrMsg(null);
    setNextOutcome(inc.hospitalOutcome);
    setNextSeverity(inc.severity);
    setNextNote(inc.followUpNote || '');
    if (days >= 30) {
      setNextStage('day30_completed');
    } else if ((inc.followUpStage || 'none') === 'none') {
      setNextStage('day7_checked');
    } else {
      setNextStage(inc.followUpStage || 'day7_checked');
    }
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updatingTarget) return;

    setSaving(true);
    setErrMsg(null);
    try {
      await updateIncidentFollowUp(
        updatingTarget,
        nextSeverity,
        nextOutcome,
        nextStage,
        nextNote,
        currentUser
      );
      onNotify(`อัปเดตผลติดตาม ${updatingTarget.caseCode} เรียบร้อยแล้ว`);
      setUpdatingTarget(null);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'ไม่สามารถบันทึกผลติดตามได้');
    } finally {
      setSaving(false);
    }
  };

  const rowsToShow =
    tab === 'urgent'
      ? categorized.urgent
      : tab === 'monitoring'
        ? categorized.monitoring.map((x) => ({ ...x, bucket: 'monitoring' as const }))
        : categorized.completed.map((x) => ({ ...x, bucket: 'completed' as const }));

  return (
    <div className="space-y-5">
      {/* 3-Card Alert Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-red-200 bg-white p-5 dark:border-red-900/40 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-red-700 dark:text-red-400">
              ครบกำหนดติดตาม 30 วัน (เร่งด่วน)
            </p>
            <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {categorized.due30Count}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            ผู้ป่วย Admit/Refer ที่เกิน 30 วันและยังไม่ปิดเคส
          </p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-white p-5 dark:border-amber-900/40 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
              ครบกำหนดติดตาม 7 วัน
            </p>
            <CalendarClock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {categorized.due7Count}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            ผู้ป่วย Admit/Refer ที่ถึงเกณฑ์ตรวจเช็ก 7 วันแรก
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              อยู่ระหว่างเฝ้าระวังต่อเนื่อง
            </p>
            <Clock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {categorized.monitoring.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            ยังไม่ครบเกณฑ์ 7 วัน หรือผ่านเกณฑ์ 7 วันแล้วรอครบ 30 วัน
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('urgent')}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'urgent'
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            ต้องติดตามเร่งด่วน ({categorized.urgent.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('monitoring')}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'monitoring'
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            อยู่ระหว่างเฝ้าระวัง ({categorized.monitoring.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('completed')}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'completed'
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            ปิดเคสติดตาม 30 วันแล้ว ({categorized.completed.length})
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          มาตรฐาน 27 มิ.ย. 2565 กำหนดติดตามผู้ป่วย Admit/Refer ครบ 7 และ 30 วัน
        </p>
      </div>

      {/* Queue List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {rowsToShow.length === 0 ? (
          <div className="p-10 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600 dark:text-emerald-400" />
            <p className="mt-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              ไม่มีรายการค้างติดตามในหมวดนี้
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              เคสผู้ป่วย Admit / Refer ทั้งหมดได้รับการอัปเดตสถานะตามเกณฑ์แล้ว
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <th className="px-4 py-3 font-medium">รหัสเคส</th>
                  <th className="px-4 py-3 font-medium">วันเกิดเหตุ / ผ่านมา</th>
                  <th className="px-4 py-3 font-medium">พื้นที่ / ยานพาหนะ</th>
                  <th className="px-4 py-3 font-medium">สถานะรักษาปัจจุบัน</th>
                  <th className="px-4 py-3 font-medium">ความคืบหน้าติดตาม</th>
                  <th className="px-4 py-3 text-right font-medium">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rowsToShow.map(({ inc, days, bucket }) => {
                  const isTerminal =
                    isFatalSeverity(inc.severity) || inc.hospitalOutcome === 'deceased';
                  const canUpdate =
                    currentUser.role === 'admin' ||
                    (inc.reportedBy === currentUser.uid && !isTerminal);

                  return (
                    <tr
                      key={inc.id}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-3 font-mono font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                        <div>{inc.caseCode}</div>
                        <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                          อายุ {inc.victimAge} ปี
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {inc.incidentDate}
                        </div>
                        <div
                          className={`mt-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                            bucket === 'due30'
                              ? 'text-red-600 dark:text-red-400'
                              : bucket === 'due7'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          ผ่านมาแล้ว {days} วัน
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          จ.{inc.province} · อ.{inc.district}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {VEHICLE_LABELS[inc.vehicleType]}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {OUTCOME_LABELS[inc.hospitalOutcome]}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {SEVERITY_SHORT_LABELS[inc.severity]}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {FOLLOW_UP_STAGE_LABELS[inc.followUpStage || 'none']}
                        </div>
                        {inc.followUpNote && (
                          <div className="max-w-[200px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {inc.followUpNote}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectIncident(inc)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>ดู</span>
                          </button>

                          {canUpdate ? (
                            <button
                              type="button"
                              onClick={() => openUpdateModal(inc, days)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              <span>บันทึกผลติดตาม</span>
                            </button>
                          ) : (
                            <span
                              title="อัปเดตได้เฉพาะผู้บันทึกเคสนี้หรือ Admin"
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] text-slate-400 dark:border-slate-800"
                            >
                              <Lock className="h-3 w-3" />
                              <span>เฉพาะเจ้าของ/Admin</span>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Follow-Up Update Modal */}
      {updatingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveFollowUp(e)}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div>
                <p className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">
                  {updatingTarget.caseCode}
                </p>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  บันทึกผลการติดตามอาการ 7 / 30 วัน
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUpdatingTarget(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-sm">
              {errMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {errMsg}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  รอบการติดตามผล
                </label>
                <select
                  value={nextStage}
                  onChange={(e) => setNextStage(e.target.value as FollowUpStage)}
                  className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {Object.entries(FOLLOW_UP_STAGE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    ผลการรักษาล่าสุด
                  </label>
                  <select
                    value={nextOutcome}
                    onChange={(e) => {
                      const val = e.target.value as HospitalOutcome;
                      setNextOutcome(val);
                      if (val === 'deceased' && !isFatalSeverity(nextSeverity)) {
                        setNextSeverity('fatal_30d');
                        setNextStage('day30_completed');
                      }
                    }}
                    className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {Object.entries(OUTCOME_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    ระดับความรุนแรงล่าสุด
                  </label>
                  <select
                    value={nextSeverity}
                    onChange={(e) => setNextSeverity(e.target.value as SeverityLevel)}
                    className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {Object.entries(SEVERITY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  บันทึกรายละเอียดผลติดตาม (เช่น จำหน่ายกลับบ้าน / เสียชีวิตวันใด)
                </label>
                <textarea
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.followUpNoteMax}
                  value={nextNote}
                  onChange={(e) => setNextNote(e.target.value)}
                  placeholder="ระบุข้อมูลจากโรงพยาบาลหรือการติดตามเยี่ยมบ้าน..."
                  className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setUpdatingTarget(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'กำลังบันทึก...' : 'บันทึกผลติดตาม'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
