import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Printer,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  type ExecutiveAiBriefing,
  generateExecutiveAiBriefing,
} from '../services/executiveAiService';
import { getFollowUpAlertStatus } from './FollowUpQueueView';
import { analyzeDatasetQuality } from '../services/dataQualityService';
import {
  type AccidentIncident,
  HOTSPOT_PRIORITY_LABELS,
  HOTSPOT_STATUS_LABELS,
  type HotspotAction,
  isFatalSeverity,
  type UserProfile,
  VEHICLE_LABELS,
  type VehicleType,
} from '../types/accident';

interface ExecutiveSummaryModalProps {
  isOpen: boolean;
  incidents: AccidentIncident[];
  hotspotActions: HotspotAction[];
  currentUser: UserProfile;
  scopedProvince?: string;
  onClose: () => void;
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

function getPrevMonth(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  let y = Number(yStr);
  let m = Number(mStr) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export const ExecutiveSummaryModal: React.FC<ExecutiveSummaryModalProps> = ({
  isOpen,
  incidents,
  hotspotActions,
  currentUser,
  scopedProvince,
  onClose,
}) => {
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(new Date().toISOString().slice(0, 7));
    for (const inc of incidents) {
      if (/^\d{4}-\d{2}/.test(inc.incidentDate)) {
        set.add(inc.incidentDate.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [incidents]);

  const availableProvinces = useMemo(() => {
    if (scopedProvince) return [scopedProvince];
    const set = new Set<string>();
    for (const inc of incidents) {
      if (inc.province) set.add(inc.province);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [incidents, scopedProvince]);

  const [selectedMonth, setSelectedMonth] = useState<string>(
    () => availableMonths[0] || new Date().toISOString().slice(0, 7)
  );
  const [provinceFilter, setProvinceFilter] = useState<string>(scopedProvince || 'all');
  const [aiBriefing, setAiBriefing] = useState<ExecutiveAiBriefing | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const summary = useMemo(() => {
    const effectiveProvince = scopedProvince || (provinceFilter !== 'all' ? provinceFilter : undefined);
    const prevYm = getPrevMonth(selectedMonth);

    const matchProvince = (p: string) => !effectiveProvince || p === effectiveProvince;
    const curRows = incidents.filter(
      (i) => i.incidentDate.startsWith(selectedMonth) && matchProvince(i.province)
    );
    const prevRows = incidents.filter(
      (i) => i.incidentDate.startsWith(prevYm) && matchProvince(i.province)
    );
    const scopedActions = hotspotActions.filter((a) => matchProvince(a.province));

    const calc = (rows: AccidentIncident[]) => {
      const total = rows.length;
      const fatal = rows.filter((i) => isFatalSeverity(i.severity)).length;
      const severe = rows.filter((i) => i.severity === 'severe').length;
      const ems = rows.filter((i) => i.ems1669Dispatched).length;
      const motos = rows.filter((i) => i.vehicleType === 'motorcycle');
      const motoHelmetNo = motos.filter((i) => i.helmetUsed === 'no').length;
      const motoHelmetYes = motos.filter((i) => i.helmetUsed === 'yes').length;
      const alcohol = rows.filter(
        (i) => i.alcoholSuspected === 'suspected' || i.alcoholSuspected === 'tested_over_limit'
      ).length;
      const speeding = rows.filter((i) => i.speedingSuspected).length;
      const dark = rows.filter(
        (i) => i.lightingCondition === 'dark_night' || i.lightingCondition === 'dusk_dawn'
      ).length;
      return {
        total,
        fatal,
        severe,
        ems,
        emsPct: total > 0 ? Math.round((ems / total) * 100) : 0,
        motoTotal: motos.length,
        motoHelmetNo,
        motoHelmetPct: motos.length > 0 ? Math.round((motoHelmetYes / motos.length) * 100) : 0,
        alcohol,
        alcoholPct: total > 0 ? Math.round((alcohol / total) * 100) : 0,
        speeding,
        speedingPct: total > 0 ? Math.round((speeding / total) * 100) : 0,
        dark,
        darkPct: total > 0 ? Math.round((dark / total) * 100) : 0,
      };
    };

    const current = calc(curRows);
    const previous = calc(prevRows);

    // Top districts
    const distMap: Record<string, { name: string; total: number; severe: number; fatal: number }> = {};
    const vehMap: Record<string, number> = {};
    const timeBuckets = [
      { key: '00-05', label: '00:00–05:59 น. (กลางดึก)', count: 0 },
      { key: '06-11', label: '06:00–11:59 น. (เช้า)', count: 0 },
      { key: '12-17', label: '12:00–17:59 น. (บ่าย)', count: 0 },
      { key: '18-23', label: '18:00–23:59 น. (ค่ำ-ดึก)', count: 0 },
    ];

    let followUpDue = 0;
    for (const inc of curRows) {
      const dKey = `${inc.province}|${inc.district}`;
      if (!distMap[dKey]) {
        distMap[dKey] = {
          name: effectiveProvince ? `อ.${inc.district}` : `อ.${inc.district} จ.${inc.province}`,
          total: 0,
          severe: 0,
          fatal: 0,
        };
      }
      distMap[dKey].total += 1;
      if (inc.severity === 'severe') distMap[dKey].severe += 1;
      if (isFatalSeverity(inc.severity)) distMap[dKey].fatal += 1;

      vehMap[inc.vehicleType] = (vehMap[inc.vehicleType] || 0) + 1;

      const hr = Number((inc.incidentTime || '12:00').split(':')[0]);
      if (hr < 6) timeBuckets[0].count += 1;
      else if (hr < 12) timeBuckets[1].count += 1;
      else if (hr < 18) timeBuckets[2].count += 1;
      else timeBuckets[3].count += 1;

      const fs = getFollowUpAlertStatus(inc);
      if (fs === 'due7' || fs === 'due30') followUpDue += 1;
    }

    const topDistricts = Object.values(distMap)
      .sort((a, b) => b.fatal - a.fatal || b.severe - a.severe || b.total - a.total)
      .slice(0, 6);

    const topVehicles = Object.entries(vehMap)
      .map(([type, count]) => ({
        type: type as VehicleType,
        label: VEHICLE_LABELS[type as VehicleType] || type,
        count,
        pct: current.total > 0 ? Math.round((count / current.total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    const peakBucket = [...timeBuckets].sort((a, b) => b.count - a.count)[0];
    const maxBucketCount = Math.max(1, ...timeBuckets.map((b) => b.count));

    const quality = analyzeDatasetQuality(curRows);

    const todayStr = new Date().toISOString().slice(0, 10);
    const pending = scopedActions.filter((a) => a.status === 'pending').length;
    const inProgress = scopedActions.filter((a) => a.status === 'in_progress').length;
    const done = scopedActions.filter((a) => a.status === 'done').length;
    const overdue = scopedActions.filter(
      (a) => a.status !== 'done' && a.targetDate && a.targetDate < todayStr
    ).length;
    const completionPct =
      scopedActions.length > 0 ? Math.round((done / scopedActions.length) * 100) : 0;

    // Sort priority actions: overdue / critical / in_progress first
    const priorityActions = [...scopedActions]
      .sort((a, b) => {
        const aOverdue = a.status !== 'done' && a.targetDate && a.targetDate < todayStr ? 1 : 0;
        const bOverdue = b.status !== 'done' && b.targetDate && b.targetDate < todayStr ? 1 : 0;
        if (aOverdue !== bOverdue) return bOverdue - aOverdue;
        const statusOrder = { in_progress: 0, pending: 1, done: 2 };
        return statusOrder[a.status] - statusOrder[b.status];
      })
      .slice(0, 6);

    // Deterministic Key Takeaways
    const takeaways: string[] = [];
    if (current.total === 0) {
      takeaways.push('ยังไม่มีรายการอุบัติเหตุที่บันทึกในเดือนและขอบเขตพื้นที่ที่เลือก');
    } else {
      if (topDistricts[0]) {
        takeaways.push(
          `พื้นที่เฝ้าระวังอันดับ 1 คือ ${topDistricts[0].name} เกิดเหตุ ${topDistricts[0].total} ราย (บาดเจ็บสาหัส ${topDistricts[0].severe} ราย, เสียชีวิต ${topDistricts[0].fatal} ราย)`
        );
      }
      if (peakBucket && peakBucket.count > 0) {
        takeaways.push(
          `ช่วงเวลาที่เกิดเหตุหนาแน่นที่สุดคือ ${peakBucket.label} จำนวน ${peakBucket.count} ราย (${Math.round((peakBucket.count / current.total) * 100)}%) ควรเน้นจัดจุดสกัดและแสงสว่างช่วงเวลาดังกล่าว`
        );
      }
      if (current.motoTotal > 0) {
        takeaways.push(
          `รถจักรยานยนต์คิดเป็น ${Math.round((current.motoTotal / current.total) * 100)}% ของเหตุการณ์ทั้งหมด และมีผู้ไม่สวมหมวกนิรภัย ${current.motoHelmetNo} ราย`
        );
      }
      if (current.alcohol > 0 || current.speeding > 0) {
        takeaways.push(
          `ปัจจัยเสี่ยงด้านพฤติกรรมหลัก: เกี่ยวข้องแอลกอฮอล์ ${current.alcohol} ราย (${current.alcoholPct}%) และขับรถเร็วเกินกำหนด ${current.speeding} ราย (${current.speedingPct}%)`
        );
      }
      if (followUpDue > 0) {
        takeaways.push(
          `มีผู้ป่วย Admit/Refer ค้างติดตามผล 7/30 วัน จำนวน ${followUpDue} ราย และงานแก้ไขจุดเสี่ยงเกินกำหนด ${overdue} รายการ`
        );
      }
    }

    return {
      effectiveProvince,
      prevYm,
      current,
      previous,
      topDistricts,
      topVehicles,
      timeBuckets,
      maxBucketCount,
      quality,
      takeaways,
      actions: {
        total: scopedActions.length,
        pending,
        inProgress,
        done,
        overdue,
        completionPct,
        priorityActions,
      },
      todayStr,
    };
  }, [incidents, hotspotActions, selectedMonth, provinceFilter, scopedProvince]);

  if (!isOpen) return null;

  const docRefCode = `RSOC-${selectedMonth.replace('-', '')}`;
  const printedAt = new Date().toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const renderDelta = (curVal: number, prevVal: number, lowerBetter = true) => {
    const diff = curVal - prevVal;
    if (diff === 0) return <span className="text-slate-500">เท่าเดือนก่อน</span>;
    const good = lowerBetter ? diff < 0 : diff > 0;
    return (
      <span className={good ? 'text-emerald-700' : 'text-red-700'}>
        {diff > 0 ? `▲ +${diff}` : `▼ ${diff}`} จากเดือนก่อน
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/75 backdrop-blur-xs print:static print:inset-auto print:block print:bg-white print:backdrop-blur-none"
      role="dialog"
      aria-modal="true"
      aria-label="รายงานสรุปผู้บริหาร A4 ประชุม ศปถ."
    >
      {/* Modal Action Toolbar (Hidden when printing) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 bg-slate-900 px-4 py-3 text-white sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold">
                รายงานสรุปผู้บริหารพร้อมพิมพ์ (A4 · ประชุม ศปถ. ประจำเดือน)
              </h2>
              <p className="text-[11px] text-slate-300">
                จัดหน้ากระดาษ A4 แนวตั้งอัตโนมัติ · พิมพ์ได้ทันทีหรือเลือกบันทึกเป็น PDF
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="เลือกเดือนที่นำเสนอ"
              className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-800 px-2.5 text-xs text-white"
            >
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatThaiMonth(ym)}
                </option>
              ))}
            </select>

            {!scopedProvince && availableProvinces.length > 1 && (
              <select
                value={provinceFilter}
                onChange={(e) => setProvinceFilter(e.target.value)}
                aria-label="เลือกขอบเขตจังหวัด"
                className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-800 px-2.5 text-xs text-white"
              >
                <option value="all">ทุกจังหวัด</option>
                {availableProvinces.map((p) => (
                  <option key={p} value={p}>
                    จ.{p}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={aiLoading || summary.current.total === 0}
            onClick={async () => {
              setAiLoading(true);
              setAiError(null);
              try {
                const topPeak = [...summary.timeBuckets].sort((a, b) => b.count - a.count)[0];
                const res = await generateExecutiveAiBriefing({
                  monthLabel: formatThaiMonth(selectedMonth),
                  provinceLabel: summary.effectiveProvince
                    ? `จังหวัด${summary.effectiveProvince}`
                    : 'ภาพรวมทุกจังหวัด',
                  agencyName: currentUser.agency,
                  total: summary.current.total,
                  prevTotal: summary.previous.total,
                  fatal: summary.current.fatal,
                  prevFatal: summary.previous.fatal,
                  severe: summary.current.severe,
                  emsPct: summary.current.emsPct,
                  motoHelmetPct: summary.current.motoHelmetPct,
                  alcoholPct: summary.current.alcoholPct,
                  speedingPct: summary.current.speedingPct,
                  peakTimeLabel: topPeak?.label || '-',
                  topDistricts: summary.topDistricts.slice(0, 5),
                  actionsTotal: summary.actions.total,
                  actionsDone: summary.actions.done,
                  actionsOverdue: summary.actions.overdue,
                  qualityScore: summary.quality.averageScore,
                });
                setAiBriefing(res);
              } catch (err) {
                setAiError(err instanceof Error ? err.message : 'ไม่สามารถสร้างบทสรุป AI ได้');
              } finally {
                setAiLoading(false);
              }
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-950/60 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-900/70 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{aiLoading ? 'กำลังสรุป...' : aiBriefing ? 'สร้างข้อสั่งการ AI ใหม่' : 'สร้างบทสรุป & ข้อสั่งการ AI'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-500 px-4 text-xs font-semibold text-white hover:bg-sky-400 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" />
            <span>สั่งพิมพ์ / บันทึก PDF (A4)</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-600 text-slate-300 hover:bg-slate-800 hover:text-white"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {aiError && (
        <div className="no-print border-b border-red-200 bg-red-50 px-6 py-2 text-xs text-red-700">
          {aiError}
        </div>
      )}

      {/* Scrollable Preview Area -> Seamless Full-Bleed A4 on Print */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:overflow-visible print:p-0">
        <article className="a4-print-sheet mx-auto w-full max-w-[210mm] min-h-[297mm] rounded-lg border border-slate-300 bg-white p-[12mm] text-slate-900 shadow-2xl">
          {/* Formal Executive Document Header */}
          <header className="border-b-2 border-slate-900 pb-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold tracking-wide text-sky-800">
                  ศูนย์อำนวยการความปลอดภัยทางถนน (ศปถ.) · มาตรฐานข้อมูล 27 มิถุนายน 2565
                </p>
                <h1 className="mt-1 text-[20px] font-bold leading-snug text-slate-900">
                  รายงานสรุปผู้บริหารประจำเดือน (Executive Summary Report)
                </h1>
                <p className="mt-0.5 text-xs text-slate-700">
                  ประจำเดือน<span className="font-semibold">{formatThaiMonth(selectedMonth)}</span> · พื้นที่:{' '}
                  <span className="font-semibold">
                    {summary.effectiveProvince ? `จังหวัด${summary.effectiveProvince}` : 'ภาพรวมทุกจังหวัด'}
                  </span>{' '}
                  · เทียบกับเดือน{formatThaiMonth(summary.prevYm)}
                </p>
              </div>
              <div className="shrink-0 text-right text-[10px] leading-relaxed text-slate-600">
                <p className="font-mono font-semibold text-slate-900">เอกสาร: {docRefCode}</p>
                <p>พิมพ์เมื่อ: {printedAt} น.</p>
                <p>หน่วยงาน: {currentUser.agency}</p>
              </div>
            </div>
          </header>

          {/* Section 1: Executive KPIs */}
          <section className="print-break-inside-avoid mt-4">
            <h2 className="mb-2 text-xs font-bold text-slate-900">
              1. ตัวชี้วัดสถานการณ์หลัก (Executive KPIs)
            </h2>
            <div className="grid grid-cols-5 gap-2">
              <div className="rounded border border-slate-300 bg-slate-50/70 p-2.5">
                <p className="text-[10px] text-slate-600">ผู้ประสบเหตุรวม</p>
                <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-900">
                  {summary.current.total}
                </p>
                <p className="mt-0.5 text-[9px] font-medium">
                  {renderDelta(summary.current.total, summary.previous.total, true)}
                </p>
              </div>
              <div className="rounded border border-red-300 bg-red-50/60 p-2.5">
                <p className="text-[10px] font-medium text-red-800">เสียชีวิต (30 วัน)</p>
                <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-red-700">
                  {summary.current.fatal}
                </p>
                <p className="mt-0.5 text-[9px] font-medium">
                  {renderDelta(summary.current.fatal, summary.previous.fatal, true)}
                </p>
              </div>
              <div className="rounded border border-amber-300 bg-amber-50/60 p-2.5">
                <p className="text-[10px] font-medium text-amber-900">บาดเจ็บสาหัส</p>
                <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-amber-800">
                  {summary.current.severe}
                </p>
                <p className="mt-0.5 text-[9px] font-medium">
                  {renderDelta(summary.current.severe, summary.previous.severe, true)}
                </p>
              </div>
              <div className="rounded border border-slate-300 bg-slate-50/70 p-2.5">
                <p className="text-[10px] text-slate-600">เข้าถึง EMS 1669</p>
                <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-sky-800">
                  {summary.current.emsPct}%
                </p>
                <p className="mt-0.5 text-[9px] font-medium">
                  {renderDelta(summary.current.emsPct, summary.previous.emsPct, false)}
                </p>
              </div>
              <div className="rounded border border-emerald-300 bg-emerald-50/60 p-2.5">
                <p className="text-[10px] font-medium text-emerald-900">แก้ไขจุดเสี่ยงเสร็จ</p>
                <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-emerald-800">
                  {summary.actions.completionPct}%
                </p>
                <p className="mt-0.5 text-[9px] text-emerald-900">
                  เสร็จ {summary.actions.done}/{summary.actions.total} จุด
                </p>
              </div>
            </div>
          </section>

          {/* Section 2: Key Takeaways + Optional AI Executive Briefing */}
          <section className="print-break-inside-avoid mt-4 rounded border border-slate-300 bg-slate-50 p-3">
            <h2 className="mb-1.5 text-xs font-bold text-slate-900">
              2. บทสรุปสถานการณ์และประเด็นสำคัญเพื่อพิจารณาสั่งการ
            </h2>
            {aiBriefing ? (
              <div className="space-y-2 text-[11px] leading-relaxed text-slate-800">
                <p className="font-semibold text-sky-900">{aiBriefing.keyRiskHeadline}</p>
                <p>{aiBriefing.executiveNarrative}</p>
                {aiBriefing.directives.length > 0 && (
                  <div className="mt-2 rounded border border-slate-300 bg-white p-2">
                    <p className="mb-1 text-[10.5px] font-bold text-slate-900">
                      ข้อสั่งการเร่งด่วนเสนอที่ประชุม ศปถ. (ร่างโดย AI จากข้อมูลสถิติจริง)
                    </p>
                    <ol className="list-decimal space-y-1 pl-4 text-[10.5px]">
                      {aiBriefing.directives.map((dir, i) => (
                        <li key={i}>
                          <span className="font-semibold">{dir.title}</span> — เจ้าภาพ: {dir.owner} (ภายใน {dir.deadline}) · เป้าหมาย: {dir.expectedImpact}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            ) : (
              <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-800">
                {summary.takeaways.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
          </section>

          {/* Section 3: Districts & Risk Profile (Side-by-side compact A4) */}
          <section className="print-break-inside-avoid mt-4 grid grid-cols-12 gap-3.5">
            <div className="col-span-7">
              <h2 className="mb-1.5 text-xs font-bold text-slate-900">
                3. พื้นที่เฝ้าระวังสูงสุดรายอำเภอ (เรียงตามผู้เสียชีวิต/ความรุนแรง)
              </h2>
              <table className="w-full border-collapse border border-slate-300 text-[10.5px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">พื้นที่</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">รวม</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">สาหัส</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">เสียชีวิต</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">สัดส่วน</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.topDistricts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="border border-slate-300 p-3 text-center text-slate-500">
                        ไม่มีข้อมูลในเดือนที่เลือก
                      </td>
                    </tr>
                  ) : (
                    summary.topDistricts.map((d) => (
                      <tr key={d.name}>
                        <td className="border border-slate-300 px-2 py-1.5 font-medium">{d.name}</td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {d.total}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {d.severe}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold tabular-nums text-red-700">
                          {d.fatal}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums text-slate-600">
                          {summary.current.total > 0
                            ? Math.round((d.total / summary.current.total) * 100)
                            : 0}
                          %
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="col-span-5">
              <h2 className="mb-1.5 text-xs font-bold text-slate-900">
                4. ปัจจัยเสี่ยงและพาหนะหลัก
              </h2>
              <div className="space-y-2 rounded border border-slate-300 p-2.5 text-[10.5px]">
                {[
                  {
                    label: 'สวมหมวกนิรภัย (เฉพาะ จยย.)',
                    pct: summary.current.motoHelmetPct,
                    bar: 'bg-sky-700',
                  },
                  {
                    label: 'เกี่ยวข้องแอลกอฮอล์',
                    pct: summary.current.alcoholPct,
                    bar: 'bg-red-600',
                  },
                  {
                    label: 'ขับรถเร็วเกินกำหนด',
                    pct: summary.current.speedingPct,
                    bar: 'bg-amber-600',
                  },
                  {
                    label: 'แสงสว่างน้อย / มืดไม่มีไฟ',
                    pct: summary.current.darkPct,
                    bar: 'bg-slate-700',
                  },
                ].map((metric) => (
                  <div key={metric.label} className="space-y-0.5">
                    <div className="flex justify-between">
                      <span className="text-slate-700">{metric.label}</span>
                      <span className="font-mono font-bold tabular-nums">{metric.pct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${metric.bar}`}
                        style={{ width: `${Math.min(100, Math.max(0, metric.pct))}%` }}
                      />
                    </div>
                  </div>
                ))}

                {summary.topVehicles.length > 0 && (
                  <div className="border-t border-slate-200 pt-2">
                    <p className="mb-1 text-[10px] font-semibold text-slate-600">
                      สัดส่วนยานพาหนะสูงสุด
                    </p>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
                      {summary.topVehicles.map((v) => (
                        <div key={v.type} className="flex justify-between">
                          <span className="truncate">{v.label}</span>
                          <span className="font-mono tabular-nums font-semibold">{v.pct}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Section 5: Time-of-day distribution */}
          <section className="print-break-inside-avoid mt-4">
            <h2 className="mb-1.5 text-xs font-bold text-slate-900">
              5. การกระจายอุบัติเหตุตามช่วงเวลา (สำหรับจัดจุดตรวจ/จุดสกัด)
            </h2>
            <div className="grid grid-cols-4 gap-2 rounded border border-slate-300 p-2.5 text-[10px]">
              {summary.timeBuckets.map((b) => {
                const heightPct = Math.round((b.count / summary.maxBucketCount) * 100);
                return (
                  <div key={b.key} className="flex flex-col justify-between gap-1.5">
                    <div className="flex h-12 items-end rounded bg-slate-100 px-2 pb-1">
                      <div
                        className="w-full rounded-t bg-slate-800"
                        style={{ height: `${b.count > 0 ? Math.max(12, heightPct) : 0}%` }}
                      />
                    </div>
                    <div>
                      <p className="truncate font-medium text-slate-800">{b.label}</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900">
                        {b.count} ราย
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section 6: Hotspot Action Progress & Resolution Tracking */}
          <section className="print-break-inside-avoid mt-4">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-slate-900">
                6. ความคืบหน้าการแก้ไขจุดเสี่ยงตามมติ ศปถ. (Top 6 งานสำคัญ)
              </h2>
              <div className="flex items-center gap-3 text-[10px] font-medium text-slate-700">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 text-amber-700" /> รอทำ {summary.actions.pending}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Wrench className="h-3 w-3 text-sky-700" /> กำลังทำ {summary.actions.inProgress}
                </span>
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3 text-emerald-700" /> เสร็จ {summary.actions.done}
                </span>
                {summary.actions.overdue > 0 && (
                  <span className="inline-flex items-center gap-1 font-bold text-red-700">
                    <AlertTriangle className="h-3 w-3" /> เกินกำหนด {summary.actions.overdue}
                  </span>
                )}
              </div>
            </div>

            <table className="w-full border-collapse border border-slate-300 text-[10px]">
              <thead>
                <tr className="bg-slate-100 text-slate-800">
                  <th className="border border-slate-300 px-2 py-1.5 text-left">จุดเสี่ยง / มาตรการ</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">ความเร่งด่วน</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">หน่วยงานเจ้าภาพ</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-center">กำหนดเสร็จ</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-center">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {summary.actions.priorityActions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="border border-slate-300 p-3 text-center text-slate-500">
                      ยังไม่มีรายการติดตามการแก้ไขจุดเสี่ยง
                    </td>
                  </tr>
                ) : (
                  summary.actions.priorityActions.map((act) => {
                    const overdue =
                      act.status !== 'done' && act.targetDate && act.targetDate < summary.todayStr;
                    return (
                      <tr key={act.id}>
                        <td className="border border-slate-300 px-2 py-1.5">
                          <div className="font-semibold text-slate-900">{act.title}</div>
                          <div className="text-[9.5px] text-slate-600">
                            จ.{act.province} · {act.areaLabel}
                          </div>
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                          {HOTSPOT_PRIORITY_LABELS[act.priority]}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5">{act.responsibleUnit}</td>
                        <td
                          className={`border border-slate-300 px-2 py-1.5 text-center font-mono whitespace-nowrap ${
                            overdue ? 'font-bold text-red-700' : 'text-slate-700'
                          }`}
                        >
                          {act.targetDate || '-'}
                          {overdue ? ' (เกินกำหนด)' : ''}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-medium whitespace-nowrap">
                          {HOTSPOT_STATUS_LABELS[act.status]}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </section>

          {/* Section 7: Data Quality Assurance Strip */}
          <section className="print-break-inside-avoid mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-[10.5px]">
            <div className="flex items-center gap-1.5 font-medium text-slate-800">
              <ShieldCheck className="h-3.5 w-3.5 text-sky-800" />
              <span>คุณภาพความสมบูรณ์ข้อมูลประจำเดือน (มาตรฐาน 27 มิ.ย. 2565):</span>
              <span className="font-mono font-bold tabular-nums text-slate-900">
                {summary.quality.averageScore}/100
              </span>
            </div>
            <div className="text-[10px] text-slate-600">
              ดีเยี่ยม {summary.quality.excellentCount} · ควรปรับปรุง {summary.quality.fairCount} · ขาดหลายจุด{' '}
              <span className="font-mono font-semibold tabular-nums text-red-700">
                {summary.quality.poorCount}
              </span>{' '}
              เคส (ข้อมูลไม่ระบุตัวตนตามหลัก PDPA)
            </div>
          </section>

          {/* Official Signature Block */}
          <footer className="print-break-inside-avoid mt-6 border-t border-slate-300 pt-5">
            <div className="grid grid-cols-2 gap-10 text-center text-[11px] text-slate-800">
              <div>
                <p>ลงชื่อ ............................................................ ผู้จัดทำรายงาน</p>
                <p className="mt-1.5 font-medium">({currentUser.displayName})</p>
                <p className="text-[10px] text-slate-600">{currentUser.agency}</p>
              </div>
              <div>
                <p>ลงชื่อ ............................................................ ประธาน / ผู้รับรองรายงาน ศปถ.</p>
                <p className="mt-1.5 font-medium">(............................................................)</p>
                <p className="text-[10px] text-slate-600">วันที่ ........... / ........... / ...........</p>
              </div>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
};
