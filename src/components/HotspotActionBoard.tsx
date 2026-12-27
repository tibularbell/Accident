import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  createHotspotAction,
  deleteHotspotAction,
  updateHotspotAction,
} from '../services/accidentService';
import {
  type AccidentIncident,
  BLUEPRINT_LIMITS,
  HOTSPOT_PRIORITY_LABELS,
  HOTSPOT_STATUS_LABELS,
  type HotspotAction,
  type HotspotActionPriority,
  type HotspotActionStatus,
  THAI_PROVINCES,
  type UserProfile,
} from '../types/accident';

interface HotspotActionBoardProps {
  actions: HotspotAction[];
  incidents?: AccidentIncident[];
  currentUser: UserProfile;
  loading: boolean;
  prefillDraft?: {
    title: string;
    areaLabel: string;
    province: string;
    locationDetail: string;
    behaviorDriver: string;
    responsibleUnit: string;
    priority: HotspotActionPriority;
  } | null;
  onClearPrefill?: () => void;
  onNotify: (msg: string) => void;
}

function computeBeforeAfterImpact(
  action: HotspotAction,
  incidents: AccidentIncident[]
): {
  pivotDate: string;
  beforeCount: number;
  afterCount: number;
  pctChange: number | null;
  scopeLabel: string;
} | null {
  if (action.status !== 'done' || incidents.length === 0) return null;

  // Determine pivot date: explicit completedDate > targetDate > updatedAt > today
  let pivotDate = action.completedDate || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pivotDate)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(action.targetDate || '')) {
      pivotDate = action.targetDate;
    } else if (
      action.updatedAt &&
      typeof action.updatedAt === 'object' &&
      'seconds' in action.updatedAt &&
      typeof (action.updatedAt as { seconds: unknown }).seconds === 'number'
    ) {
      pivotDate = new Date((action.updatedAt as { seconds: number }).seconds * 1000)
        .toISOString()
        .slice(0, 10);
    } else {
      pivotDate = new Date().toISOString().slice(0, 10);
    }
  }

  const pivotMs = new Date(`${pivotDate}T12:00:00`).getTime();
  if (!Number.isFinite(pivotMs)) return null;
  const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

  const sameProvince = incidents.filter((i) => i.province === action.province);
  const locText = `${action.areaLabel} ${action.locationDetail}`.toLowerCase();
  const districtMatches = sameProvince.filter(
    (i) => i.district && locText.includes(i.district.toLowerCase())
  );
  const pool = districtMatches.length > 0 ? districtMatches : sameProvince;
  const scopeLabel = districtMatches.length > 0 ? 'พื้นที่ใกล้เคียง' : `ทั้ง จ.${action.province}`;

  let beforeCount = 0;
  let afterCount = 0;
  for (const inc of pool) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inc.incidentDate)) continue;
    const ms = new Date(`${inc.incidentDate}T12:00:00`).getTime();
    if (ms >= pivotMs - WINDOW_MS && ms < pivotMs) beforeCount += 1;
    else if (ms >= pivotMs && ms <= pivotMs + WINDOW_MS) afterCount += 1;
  }

  const pctChange =
    beforeCount > 0 ? Math.round(((afterCount - beforeCount) / beforeCount) * 100) : null;

  return { pivotDate, beforeCount, afterCount, pctChange, scopeLabel };
}

const COLUMNS: Array<{
  status: HotspotActionStatus;
  title: string;
  subtitle: string;
  icon: typeof Clock;
  headerBorder: string;
}> = [
  {
    status: 'pending',
    title: 'รอดำเนินการ',
    subtitle: 'มติที่ประชุม ศปถ. / รอจัดสรรงบ',
    icon: Clock,
    headerBorder: 'border-t-amber-500',
  },
  {
    status: 'in_progress',
    title: 'กำลังแก้ไข',
    subtitle: 'แขวงทางหลวง / อปท. กำลังลงพื้นที่',
    icon: Wrench,
    headerBorder: 'border-t-sky-600',
  },
  {
    status: 'done',
    title: 'เสร็จสิ้นแล้ว',
    subtitle: 'ปรับปรุงกายภาพ/ติดตั้งอุปกรณ์เรียบร้อย',
    icon: CheckCircle2,
    headerBorder: 'border-t-emerald-600',
  },
];

function getPriorityStyle(priority: HotspotActionPriority): string {
  if (priority === 'critical') {
    return 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300';
  }
  if (priority === 'high') {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
}

export const HotspotActionBoard: React.FC<HotspotActionBoardProps> = ({
  actions,
  incidents = [],
  currentUser,
  loading,
  prefillDraft,
  onClearPrefill,
  onNotify,
}) => {
  const [formOpen, setFormOpen] = useState<boolean>(Boolean(prefillDraft));
  const [title, setTitle] = useState(prefillDraft?.title || '');
  const [province, setProvince] = useState(
    currentUser.assignedProvince || prefillDraft?.province || 'กรุงเทพมหานคร'
  );
  const [locationDetail, setLocationDetail] = useState(prefillDraft?.locationDetail || '');
  const [behaviorDriver, setBehaviorDriver] = useState(prefillDraft?.behaviorDriver || '');
  const [responsibleUnit, setResponsibleUnit] = useState(
    prefillDraft?.responsibleUnit || 'แขวงทางหลวง / อปท. ในพื้นที่'
  );
  const [priority, setPriority] = useState<HotspotActionPriority>(
    prefillDraft?.priority || 'high'
  );
  const [targetDate, setTargetDate] = useState('');
  const [progressNote, setProgressNote] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('all');

  // Sync incoming prefill from AI analyzer
  React.useEffect(() => {
    if (!prefillDraft) return;
    setTitle(prefillDraft.title);
    setProvince(currentUser.assignedProvince || prefillDraft.province || 'กรุงเทพมหานคร');
    setLocationDetail(prefillDraft.locationDetail);
    setBehaviorDriver(prefillDraft.behaviorDriver);
    setResponsibleUnit(prefillDraft.responsibleUnit || 'แขวงทางหลวง / อปท. ในพื้นที่');
    setPriority(prefillDraft.priority);
    setProgressNote('');
    setFormOpen(true);
    onClearPrefill?.();
  }, [prefillDraft, currentUser.assignedProvince, onClearPrefill]);

  const filteredActions = useMemo(() => {
    if (provinceFilter === 'all') return actions;
    return actions.filter((a) => a.province === provinceFilter);
  }, [actions, provinceFilter]);

  const availableProvinces = useMemo(() => {
    const s = new Set(actions.map((a) => a.province));
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'th'));
  }, [actions]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await createHotspotAction(
        {
          title: title.trim(),
          areaLabel: `จ.${province}`,
          province,
          locationDetail: locationDetail.trim(),
          status: 'pending',
          priority,
          responsibleUnit: responsibleUnit.trim() || currentUser.agency,
          behaviorDriver: behaviorDriver.trim(),
          targetDate,
          progressNote: progressNote.trim(),
        },
        currentUser
      );
      setTitle('');
      setLocationDetail('');
      setBehaviorDriver('');
      setTargetDate('');
      setProgressNote('');
      setFormOpen(false);
      onNotify('เพิ่มงานแก้ไขจุดเสี่ยงเข้ากระดานติดตามแล้ว');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStatus = async (item: HotspotAction, nextStatus: HotspotActionStatus) => {
    const patch: { status: HotspotActionStatus; completedDate?: string } = { status: nextStatus };
    if (nextStatus === 'done') {
      patch.completedDate = item.completedDate || new Date().toISOString().slice(0, 10);
    } else if (item.status === 'done') {
      patch.completedDate = '';
    }
    await updateHotspotAction(item.id, patch, currentUser);
    onNotify(`ย้าย "${item.title}" ไปสถานะ ${HOTSPOT_STATUS_LABELS[nextStatus]} แล้ว`);
  };

  const handleSaveNote = async (item: HotspotAction) => {
    await updateHotspotAction(item.id, { progressNote: noteDraft }, currentUser);
    setEditingNoteId(null);
    onNotify('อัปเดตบันทึกความคืบหน้าเรียบร้อยแล้ว');
  };

  const handleDelete = async (item: HotspotAction) => {
    await deleteHotspotAction(item.id, item.title, currentUser);
    onNotify(`ลบรายการ "${item.title}" แล้ว`);
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/60 dark:text-sky-300">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              กระดานติดตามสถานะการแก้ไขจุดเสี่ยง (มติ ศปถ.)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ติดตามงานปรับปรุงกายภาพถนนและกวดขันวินัยรายจุดเสี่ยงแบบเรียลไทม์ ({filteredActions.length} งาน)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!currentUser.assignedProvince && availableProvinces.length > 1 && (
            <select
              value={provinceFilter}
              onChange={(e) => setProvinceFilter(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">ทุกจังหวัด</option>
              {availableProvinces.map((p) => (
                <option key={p} value={p}>
                  จ.{p}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            {formOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{formOpen ? 'ปิดฟอร์ม' : 'เพิ่มแผนแก้ไขจุดเสี่ยง'}</span>
          </button>
        </div>
      </div>

      {/* Add Task Form */}
      {formOpen && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-4 dark:border-sky-900/60 dark:bg-sky-950/20"
        >
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            สร้างรายการติดตามการแก้ไขจุดเสี่ยงใหม่
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                มาตรการ / งานที่ต้องดำเนินการ *
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.actionTitleMax}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น ติดตั้งไฟส่องสว่างและเสาล้มลุกทางโค้ง กม.38"
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                จังหวัด *
              </label>
              <select
                value={province}
                disabled={Boolean(currentUser.assignedProvince) && currentUser.role !== 'admin'}
                onChange={(e) => setProvince(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {THAI_PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                ระดับความสำคัญ
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as HotspotActionPriority)}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="critical">วิกฤต (เร่งด่วนที่สุด)</option>
                <option value="high">สูง</option>
                <option value="normal">ปกติ</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                พิกัด / จุดเสี่ยง
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.actionLocationMax}
                value={locationDetail}
                onChange={(e) => setLocationDetail(e.target.value)}
                placeholder="เช่น ทล.2 ช่วงลงเนินมอกลางดง"
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                หน่วยงานรับผิดชอบ *
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.agencyMax}
                value={responsibleUnit}
                onChange={(e) => setResponsibleUnit(e.target.value)}
                placeholder="เช่น แขวงทางหลวง / เทศบาล / สภ."
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                กำหนดแล้วเสร็จ (ถ้ามี)
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.actionBehaviorMax}
              value={behaviorDriver}
              onChange={(e) => setBehaviorDriver(e.target.value)}
              placeholder="พฤติกรรมเสี่ยงที่พบ (เช่น ขับเร็วกลางคืน ไม่สวมหมวกฯ)"
              className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.actionNoteMax}
                value={progressNote}
                onChange={(e) => setProgressNote(e.target.value)}
                placeholder="หมายเหตุเริ่มต้น (ถ้ามี)"
                className="min-h-[38px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกรายการ'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 3-Column Kanban Board */}
      {loading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((col) => {
            const Icon = col.icon;
            const items = filteredActions.filter((a) => a.status === col.status);
            return (
              <div
                key={col.status}
                className={`flex min-h-[320px] flex-col rounded-xl border border-slate-200 border-t-4 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 ${col.headerBorder}`}
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <Icon className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                      <span>{col.title}</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {col.subtitle}
                    </p>
                  </div>
                  <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    {items.length}
                  </span>
                </div>

                {items.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400 dark:border-slate-800">
                    ยังไม่มีรายการในสถานะนี้
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getPriorityStyle(
                              item.priority
                            )}`}
                          >
                            {HOTSPOT_PRIORITY_LABELS[item.priority]}
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              จ.{item.province}
                            </span>
                            {currentUser.role === 'admin' && (
                              <button
                                type="button"
                                onClick={() => void handleDelete(item)}
                                className="rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                                aria-label="ลบรายการ"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <h4 className="mt-2 text-xs font-semibold leading-snug text-slate-900 dark:text-slate-100">
                          {item.title}
                        </h4>
                        {item.locationDetail && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            จุดเกิดเหตุ: {item.locationDetail}
                          </p>
                        )}
                        {item.behaviorDriver && (
                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            ปัจจัยเสี่ยง: {item.behaviorDriver}
                          </p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                            {item.responsibleUnit}
                          </span>
                          {(item.completedDate || item.targetDate) && (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Calendar className="h-3 w-3" />
                              {item.status === 'done' && item.completedDate
                                ? `เสร็จ ${item.completedDate}`
                                : item.targetDate}
                            </span>
                          )}
                        </div>

                        {/* Automatic Before/After 30-day Impact Evaluation */}
                        {item.status === 'done' && (() => {
                          const impact = computeBeforeAfterImpact(item, incidents);
                          if (!impact) return null;
                          const decreased = impact.afterCount < impact.beforeCount;
                          const increased = impact.afterCount > impact.beforeCount;
                          return (
                            <div
                              className={`mt-2 rounded border px-2.5 py-1.5 text-[11px] ${
                                decreased
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                                  : increased
                                    ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 font-semibold">
                                <span>ผล 30 วัน ({impact.scopeLabel})</span>
                                <span className="font-mono tabular-nums">
                                  {impact.pctChange !== null
                                    ? impact.pctChange > 0
                                      ? `▲ +${impact.pctChange}%`
                                      : impact.pctChange < 0
                                        ? `▼ ${impact.pctChange}%`
                                        : '0%'
                                    : 'รอข้อมูล'}
                                </span>
                              </div>
                              <p className="mt-0.5 font-mono text-[10px] tabular-nums opacity-90">
                                ก่อนแก้ {impact.beforeCount} เคส → หลังแก้ {impact.afterCount} เคส (เทียบ ณ {impact.pivotDate})
                              </p>
                            </div>
                          );
                        })()}

                        {/* Inline Progress Note */}
                        {editingNoteId === item.id ? (
                          <div className="mt-2 space-y-1.5">
                            <textarea
                              rows={2}
                              maxLength={BLUEPRINT_LIMITS.actionNoteMax}
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                              placeholder="อัปเดตผลดำเนินงาน..."
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="rounded px-2 py-1 text-[10px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveNote(item)}
                                className="rounded bg-sky-600 px-2.5 py-1 text-[10px] font-semibold text-white"
                              >
                                บันทึก
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(item.id);
                              setNoteDraft(item.progressNote || '');
                            }}
                            className="mt-2 w-full rounded bg-slate-50 px-2 py-1.5 text-left text-[11px] text-slate-600 hover:bg-slate-100 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            {item.progressNote
                              ? `ความคืบหน้า: ${item.progressNote}`
                              : '+ เพิ่มบันทึกความคืบหน้า'}
                          </button>
                        )}

                        {/* Status Transition Controls */}
                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                          {item.status !== 'pending' ? (
                            <button
                              type="button"
                              onClick={() =>
                                void handleMoveStatus(
                                  item,
                                  item.status === 'done' ? 'in_progress' : 'pending'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <ArrowLeft className="h-3 w-3" />
                              <span>ย้อนกลับ</span>
                            </button>
                          ) : (
                            <span />
                          )}

                          {item.status !== 'done' && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleMoveStatus(
                                  item,
                                  item.status === 'pending' ? 'in_progress' : 'done'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                            >
                              <span>
                                {item.status === 'pending' ? 'เริ่มดำเนินการ' : 'ปิดงาน (เสร็จสิ้น)'}
                              </span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
