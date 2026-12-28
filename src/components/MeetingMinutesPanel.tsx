import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Edit3,
  FilePlus2,
  Loader2,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteMeetingMinutes,
  saveMeetingMinutes,
  subscribeMeetingMinutes,
} from '../services/accidentService';
import {
  type AccidentIncident,
  BLUEPRINT_LIMITS,
  type HotspotAction,
  isFatalSeverity,
  MEETING_STATUS_LABELS,
  type MeetingKpiSnapshot,
  type MeetingMinutes,
  type MeetingMinutesStatus,
  THAI_PROVINCES,
  type UserProfile,
} from '../types/accident';

interface MeetingMinutesPanelProps {
  incidents: AccidentIncident[];
  hotspotActions: HotspotAction[];
  currentUser: UserProfile;
  scopedProvince?: string;
  initialMonthKey?: string | null;
  onClearInitialMonth?: () => void;
  onNotify?: (msg: string) => void;
}

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

function formatThaiMonth(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return ym;
  return `${THAI_MONTHS[m - 1]} ${y + 543}`;
}

function computeMonthKpiSnapshot(
  incidents: AccidentIncident[],
  hotspotActions: HotspotAction[],
  monthKey: string
): MeetingKpiSnapshot {
  const rows = incidents.filter((i) => i.incidentDate.startsWith(monthKey));
  const total = rows.length;
  const fatal = rows.filter((i) => isFatalSeverity(i.severity)).length;
  const severe = rows.filter((i) => i.severity === 'severe').length;
  const ems = rows.filter((i) => i.ems1669Dispatched).length;
  const motos = rows.filter((i) => i.vehicleType === 'motorcycle');
  const helmetOk = motos.filter((i) => i.helmetUsed === 'yes').length;
  const alcohol = rows.filter(
    (i) => i.alcoholSuspected === 'suspected' || i.alcoholSuspected === 'tested_over_limit'
  ).length;
  const actionsDone = hotspotActions.filter((a) => a.status === 'done').length;
  return {
    total,
    fatal,
    severe,
    emsPct: total > 0 ? Math.round((ems / total) * 100) : 0,
    helmetPct: motos.length > 0 ? Math.round((helmetOk / motos.length) * 100) : 0,
    alcoholPct: total > 0 ? Math.round((alcohol / total) * 100) : 0,
    actionsDone,
    actionsTotal: hotspotActions.length,
  };
}

export const MeetingMinutesPanel: React.FC<MeetingMinutesPanelProps> = ({
  incidents,
  hotspotActions,
  currentUser,
  scopedProvince,
  initialMonthKey,
  onClearInitialMonth,
  onNotify,
}) => {
  const [records, setRecords] = useState<MeetingMinutes[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedRecord, setSelectedRecord] = useState<MeetingMinutes | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const defaultMonth = new Date().toISOString().slice(0, 7);
  const defaultDate = new Date().toISOString().slice(0, 10);

  const [monthKey, setMonthKey] = useState(defaultMonth);
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(defaultDate);
  const [province, setProvince] = useState(scopedProvince || 'ทั่วประเทศ');
  const [chairperson, setChairperson] = useState('');
  const [attendeesSummary, setAttendeesSummary] = useState('');
  const [agendaSummary, setAgendaSummary] = useState('');
  const [resolutionsText, setResolutionsText] = useState('');
  const [status, setStatus] = useState<MeetingMinutesStatus>('draft');

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeMeetingMinutes(
      (rows) => {
        setRecords(rows);
        setLoading(false);
      },
      (err) => {
        setErrorMsg(err.message);
        setLoading(false);
      },
      scopedProvince
    );
    return unsub;
  }, [scopedProvince]);

  const openCreateEditor = (mk?: string) => {
    const targetMonth = mk || defaultMonth;
    setEditingId(null);
    setMonthKey(targetMonth);
    setTitle(`การประชุมคณะอนุกรรมการ ศปถ. ประจำเดือน${formatThaiMonth(targetMonth)}`);
    setMeetingDate(defaultDate);
    setProvince(scopedProvince || 'ทั่วประเทศ');
    setChairperson('');
    setAttendeesSummary('ตำรวจ, แขวงทางหลวง/อบจ., รพ., กู้ชีพ 1669, ปภ.');
    setAgendaSummary('');
    setResolutionsText('');
    setStatus('draft');
    setErrorMsg(null);
    setEditorOpen(true);
  };

  useEffect(() => {
    if (initialMonthKey) {
      openCreateEditor(initialMonthKey);
      onClearInitialMonth?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMonthKey]);

  const openEditEditor = (rec: MeetingMinutes) => {
    setEditingId(rec.id);
    setMonthKey(rec.monthKey);
    setTitle(rec.title);
    setMeetingDate(rec.meetingDate);
    setProvince(rec.province);
    setChairperson(rec.chairperson);
    setAttendeesSummary(rec.attendeesSummary);
    setAgendaSummary(rec.agendaSummary);
    setResolutionsText(rec.resolutionsText);
    setStatus(rec.status);
    setErrorMsg(null);
    setEditorOpen(true);
  };

  const liveSnapshot = useMemo(
    () => computeMonthKpiSnapshot(incidents, hotspotActions, monthKey),
    [incidents, hotspotActions, monthKey]
  );

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      `${r.monthKey} ${formatThaiMonth(r.monthKey)} ${r.title} ${r.province} ${r.chairperson} ${r.resolutionsText}`
        .toLowerCase()
        .includes(q)
    );
  }, [records, searchTerm]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('กรุณาระบุชื่อการประชุม');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const kpiToSave = editingId
        ? records.find((r) => r.id === editingId)?.kpiSnapshot || liveSnapshot
        : liveSnapshot;
      await saveMeetingMinutes(
        editingId,
        {
          monthKey,
          title,
          meetingDate,
          province: scopedProvince || province || 'ทั่วประเทศ',
          chairperson,
          attendeesSummary,
          agendaSummary,
          resolutionsText,
          kpiSnapshot: kpiToSave,
          status,
        },
        currentUser
      );
      setEditorOpen(false);
      onNotify?.(
        editingId
          ? `อัปเดตบันทึกการประชุมเดือน${formatThaiMonth(monthKey)}แล้ว`
          : `บันทึกมติการประชุมเดือน${formatThaiMonth(monthKey)}เข้าคลังเรียบร้อยแล้ว`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถบันทึกมติการประชุมได้');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rec: MeetingMinutes) => {
    try {
      await deleteMeetingMinutes(rec.id, rec.title, currentUser);
      if (selectedRecord?.id === rec.id) setSelectedRecord(null);
      onNotify?.(`ลบบันทึกการประชุม "${rec.title}" เรียบร้อยแล้ว`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถลบรายการได้');
    }
  };

  const isAdmin = currentUser.role === 'admin';

  return (
    <div className="space-y-4">
      {/* Header Control Bar */}
      <div className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <BookOpen className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>บันทึกมติที่ประชุม ศปถ. และคลังรายงานย้อนหลังรายเดือน</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            จัดเก็บมติสั่งการพร้อมภาพรวมตัวเลขสถิติ ณ เดือนที่ประชุม ({records.length} ฉบับ)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาเดือน, มติ, ประธาน..."
              className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <button
            type="button"
            onClick={() => openCreateEditor()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>บันทึกมติประชุมใหม่</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="no-print flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Archive List */}
      <div className="no-print">
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            กำลังโหลดคลังมติที่ประชุม...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
            <BookOpen className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
              ยังไม่มีบันทึกมติที่ประชุมในคลัง
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              กด &ldquo;บันทึกมติประชุมใหม่&rdquo; เพื่อบันทึกวาระ ข้อสั่งการ และเก็บ snapshot ตัวเลขประจำเดือน
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filteredRecords.map((rec) => {
              const canEdit =
                isAdmin || (rec.createdBy === currentUser.uid && rec.status !== 'approved');
              const active = selectedRecord?.id === rec.id;
              return (
                <div
                  key={rec.id}
                  onClick={() => setSelectedRecord(rec)}
                  className={`cursor-pointer rounded-xl border bg-white p-4 transition-colors dark:bg-slate-900 ${
                    active
                      ? 'border-sky-500 ring-1 ring-sky-500/40'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                        ประจำเดือน{formatThaiMonth(rec.monthKey)} · {rec.province}
                      </p>
                      <h3 className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {rec.title}
                      </h3>
                    </div>
                    <span
                      className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                        rec.status === 'approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {MEETING_STATUS_LABELS[rec.status]}
                    </span>
                  </div>

                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    วันที่ประชุม: <span className="font-mono tabular-nums">{rec.meetingDate}</span> · ประธาน:{' '}
                    {rec.chairperson || '-'}
                  </p>

                  {/* Compact KPI Snapshot Row */}
                  <div className="mt-3 grid grid-cols-4 gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2 text-center text-[11px] dark:border-slate-800 dark:bg-slate-950">
                    <div>
                      <p className="text-slate-500">เคสรวม</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {rec.kpiSnapshot.total}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">เสียชีวิต</p>
                      <p className="font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                        {rec.kpiSnapshot.fatal}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">EMS 1669</p>
                      <p className="font-mono font-bold tabular-nums text-sky-700 dark:text-sky-400">
                        {rec.kpiSnapshot.emsPct}%
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">จุดเสี่ยงเสร็จ</p>
                      <p className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {rec.kpiSnapshot.actionsDone}/{rec.kpiSnapshot.actionsTotal}
                      </p>
                    </div>
                  </div>

                  {rec.resolutionsText && (
                    <p className="mt-2.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                      มติ: {rec.resolutionsText}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditEditor(rec);
                        }}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3 w-3" />
                        แก้ไข
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(rec);
                        }}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-red-200 px-2.5 text-[11px] font-medium text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3 w-3" />
                        ลบ
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Meeting Printable Sheet */}
      {selectedRecord && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 print:border-0 print:p-0 dark:border-slate-800 dark:bg-slate-900 print:dark:bg-white print:dark:text-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800 print:border-slate-400">
            <div>
              <p className="text-xs font-semibold text-sky-700 dark:text-sky-400 print:text-slate-700">
                รายงานบันทึกการประชุมคณะอนุกรรมการความปลอดภัยทางถนน (ศปถ.) · {selectedRecord.province}
              </p>
              <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100 print:text-slate-900">
                {selectedRecord.title}
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                ประจำเดือน{formatThaiMonth(selectedRecord.monthKey)} · วันที่ประชุม{' '}
                {selectedRecord.meetingDate} · สถานะ: {MEETING_STATUS_LABELS[selectedRecord.status]}
              </p>
            </div>
            <div className="no-print flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>พิมพ์บันทึกมติ</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                aria-label="ปิดตัวอย่าง"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-300">
              <p className="text-slate-500">ประธานที่ประชุม</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                {selectedRecord.chairperson || '-'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-300">
              <p className="text-slate-500">หน่วยงานที่เข้าร่วมประชุม</p>
              <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 print:text-slate-900">
                {selectedRecord.attendeesSummary || '-'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs">
            <div className="rounded-lg border border-slate-200 p-2.5 text-center dark:border-slate-800 print:border-slate-300">
              <p className="text-slate-500">ผู้ประสบเหตุรวม</p>
              <p className="font-mono text-lg font-bold tabular-nums">{selectedRecord.kpiSnapshot.total}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5 text-center dark:border-slate-800 print:border-slate-300">
              <p className="text-red-600">เสียชีวิต (30 วัน)</p>
              <p className="font-mono text-lg font-bold tabular-nums text-red-600">
                {selectedRecord.kpiSnapshot.fatal}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5 text-center dark:border-slate-800 print:border-slate-300">
              <p className="text-amber-700">บาดเจ็บสาหัส</p>
              <p className="font-mono text-lg font-bold tabular-nums text-amber-600">
                {selectedRecord.kpiSnapshot.severe}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5 text-center dark:border-slate-800 print:border-slate-300">
              <p className="text-slate-500">EMS 1669 / หมวก</p>
              <p className="font-mono text-lg font-bold tabular-nums">
                {selectedRecord.kpiSnapshot.emsPct}% / {selectedRecord.kpiSnapshot.helmetPct}%
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5 text-center dark:border-slate-800 print:border-slate-300">
              <p className="text-slate-500">แก้ไขจุดเสี่ยง</p>
              <p className="font-mono text-lg font-bold tabular-nums text-emerald-700">
                {selectedRecord.kpiSnapshot.actionsDone}/{selectedRecord.kpiSnapshot.actionsTotal}
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs leading-relaxed">
            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800 print:border-slate-300">
              <p className="font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                วาระและสาระสำคัญของการประชุม
              </p>
              <p className="mt-1.5 whitespace-pre-wrap text-slate-700 dark:text-slate-300 print:text-slate-800">
                {selectedRecord.agendaSummary || '-'}
              </p>
            </div>
            <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3.5 dark:border-sky-900/50 dark:bg-sky-950/25 print:border-slate-400 print:bg-slate-50">
              <p className="font-semibold text-sky-900 dark:text-sky-300 print:text-slate-900">
                มติที่ประชุมและข้อสั่งการมอบหมายหน่วยงาน
              </p>
              <p className="mt-1.5 whitespace-pre-wrap text-slate-800 dark:text-slate-200 print:text-slate-900">
                {selectedRecord.resolutionsText || '-'}
              </p>
            </div>
          </div>

          <div className="print-only pt-8">
            <div className="grid grid-cols-2 gap-12 text-xs text-slate-800">
              <div className="text-center">
                <p>ลงชื่อ ....................................................... ผู้บันทึกรายงาน</p>
                <p className="mt-2">({selectedRecord.createdByName})</p>
              </div>
              <div className="text-center">
                <p>ลงชื่อ ....................................................... ประธานที่ประชุม</p>
                <p className="mt-2">({selectedRecord.chairperson || '.......................................................'})</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Editor Modal */}
      {editorOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs md:items-center md:p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl md:rounded-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'แก้ไขบันทึกมติที่ประชุม ศปถ.' : 'บันทึกมติที่ประชุม ศปถ. ประจำเดือน'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    ประจำเดือน (ค.ศ. YYYY-MM)
                  </label>
                  <input
                    type="month"
                    value={monthKey}
                    onChange={(e) => setMonthKey(e.target.value)}
                    required
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    วันที่ประชุม
                  </label>
                  <input
                    type="date"
                    value={meetingDate}
                    onChange={(e) => setMeetingDate(e.target.value)}
                    required
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  ชื่อการประชุม
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.meetingTitleMax}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    พื้นที่ / จังหวัด
                  </label>
                  {scopedProvince ? (
                    <input
                      type="text"
                      value={scopedProvince}
                      disabled
                      className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-100 px-3 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    />
                  ) : (
                    <select
                      value={province}
                      onChange={(e) => setProvince(e.target.value)}
                      className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="ทั่วประเทศ">ทั่วประเทศ / ภาพรวม</option>
                      {THAI_PROVINCES.map((p) => (
                        <option key={p} value={p}>
                          จ.{p}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    ประธานที่ประชุม
                  </label>
                  <input
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.meetingChairMax}
                    value={chairperson}
                    onChange={(e) => setChairperson(e.target.value)}
                    placeholder="เช่น ผู้ว่าราชการจังหวัด / รองผู้ว่าฯ"
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  หน่วยงานที่เข้าร่วมประชุม
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.meetingAttendeesMax}
                  value={attendeesSummary}
                  onChange={(e) => setAttendeesSummary(e.target.value)}
                  className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              {/* Snapshot Preview */}
              {!editingId && (
                <div className="rounded-lg border border-sky-200 bg-sky-50/60 px-3 py-2 text-[11px] text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
                  <strong>ภาพรวมสถิติที่จะบันทึกแนบเดือน {formatThaiMonth(monthKey)}:</strong>{' '}
                  เคสรวม {liveSnapshot.total} · เสียชีวิต {liveSnapshot.fatal} · สาหัส{' '}
                  {liveSnapshot.severe} · EMS 1669 {liveSnapshot.emsPct}% · สวมหมวก{' '}
                  {liveSnapshot.helmetPct}% · จุดเสี่ยงเสร็จ {liveSnapshot.actionsDone}/
                  {liveSnapshot.actionsTotal}
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  สรุปวาระและประเด็นที่นำเสนอ
                </label>
                <textarea
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.meetingAgendaMax}
                  value={agendaSummary}
                  onChange={(e) => setAgendaSummary(e.target.value)}
                  placeholder="สรุปจุดเสี่ยงสำคัญ แนวโน้มเทียบเดือนก่อน หรือปัญหาอุปสรรคจากที่ประชุม..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  มติที่ประชุมและข้อสั่งการมอบหมายหน่วยงาน
                </label>
                <textarea
                  rows={4}
                  maxLength={BLUEPRINT_LIMITS.meetingResolutionsMax}
                  value={resolutionsText}
                  onChange={(e) => setResolutionsText(e.target.value)}
                  placeholder="1) มอบหมายแขวงทางหลวงติดตั้งไฟส่องสว่าง... ภายในวันที่...\n2) มอบหมายตำรวจตั้งจุดสกัดช่วง 18:00-22:00 น. ..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  สถานะเอกสาร
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as MeetingMinutesStatus)}
                  className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="draft">ฉบับร่าง (แก้ไขเพิ่มเติมได้)</option>
                  <option value="approved">รับรองมติแล้ว (ล็อกสำหรับเจ้าหน้าที่ทั่วไป)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>{saving ? 'กำลังบันทึก...' : 'บันทึกมติเข้าคลัง'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
