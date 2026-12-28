import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  Download,
  FileSpreadsheet,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { analyzeDatasetQuality } from '../services/dataQualityService';
import {
  analyzeHaddonPatterns,
  type HaddonAiAnalysis,
} from '../services/haddonAiService';
import {
  type AccidentIncident,
  type HotspotAction,
  isFatalSeverity,
  ROAD_TYPE_LABELS,
  type RoadType,
  type UserProfile,
  VEHICLE_LABELS,
  type VehicleType,
} from '../types/accident';
import { DataQualityPanel } from './DataQualityPanel';
import { getFollowUpAlertStatus } from './FollowUpQueueView';
import { MeetingMinutesPanel } from './MeetingMinutesPanel';
import { MonthlyProgressReport } from './MonthlyProgressReport';

import { type AgencyReportFormat } from '../services/reportExportService';

interface HaddonReportViewProps {
  incidents: AccidentIncident[];
  allIncidents?: AccidentIncident[];
  hotspotActions?: HotspotAction[];
  currentUser: UserProfile;
  dateRange: '7d' | '30d' | 'all';
  onDateRangeChange: (v: '7d' | '30d' | 'all') => void;
  onExportCsv: (format?: AgencyReportFormat) => void;
  onSelectIncident?: (inc: AccidentIncident) => void;
  onOpenExecutiveSummary?: () => void;
  scopedProvince?: string;
  onNotify?: (msg: string) => void;
}

const PHASE_THAI_LABEL: Record<string, string> = {
  'Pre-Crash': 'ก่อนเกิดเหตุ',
  Crash: 'ขณะเกิดเหตุ',
  'Post-Crash': 'หลังเกิดเหตุ',
  'Cross-Phase': 'เชื่อมโยงหลายระยะ',
};

const FACTOR_THAI_LABEL: Record<string, string> = {
  Human: 'ปัจจัยคน',
  Vehicle: 'ปัจจัยยานพาหนะ',
  Environment: 'ถนนและสิ่งแวดล้อม',
  System: 'ระบบการแพทย์/ช่วยเหลือ',
};

export const HaddonReportView: React.FC<HaddonReportViewProps> = ({
  incidents,
  allIncidents,
  hotspotActions = [],
  currentUser,
  dateRange,
  onDateRangeChange,
  onExportCsv,
  onSelectIncident,
  onOpenExecutiveSummary,
  scopedProvince,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'haddon' | 'monthly' | 'minutes' | 'quality'>('haddon');
  const [pendingMeetingMonth, setPendingMeetingMonth] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<HaddonAiAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const qualitySummary = useMemo(() => analyzeDatasetQuality(incidents), [incidents]);

  const analysis = useMemo(() => {
    const total = incidents.length;
    const fatal = incidents.filter((i) => isFatalSeverity(i.severity)).length;
    const severe = incidents.filter((i) => i.severity === 'severe').length;

    // Pre-Crash
    const alcoholCount = incidents.filter(
      (i) => i.alcoholSuspected === 'suspected' || i.alcoholSuspected === 'tested_over_limit'
    ).length;
    const speedingCount = incidents.filter((i) => i.speedingSuspected).length;
    const motoCount = incidents.filter((i) => i.vehicleType === 'motorcycle').length;
    const pickupTruckCount = incidents.filter(
      (i) => i.vehicleType === 'pickup' || i.vehicleType === 'truck' || i.vehicleType === 'van_bus'
    ).length;
    const darkOrDuskCount = incidents.filter(
      (i) => i.lightingCondition === 'dark_night' || i.lightingCondition === 'dusk_dawn'
    ).length;
    const wetOrDamagedCount = incidents.filter(
      (i) => i.surfaceCondition === 'wet' || i.surfaceCondition === 'damaged'
    ).length;
    const riskGeometryCount = incidents.filter((i) =>
      ['curve', 'intersection', 'u_turn', 'slope'].includes(i.roadGeometry)
    ).length;

    // Crash
    const motoNoHelmet = incidents.filter(
      (i) => i.vehicleType === 'motorcycle' && i.helmetUsed === 'no'
    ).length;
    const carNoBelt = incidents.filter(
      (i) =>
        (i.vehicleType === 'sedan' || i.vehicleType === 'pickup' || i.vehicleType === 'van_bus') &&
        i.seatbeltUsed === 'no'
    ).length;
    const headOnOrSide = incidents.filter(
      (i) => i.collisionType === 'head_on' || i.collisionType === 'side_impact'
    ).length;
    const overturnCount = incidents.filter((i) => i.collisionType === 'overturn').length;
    const fixedObjectCount = incidents.filter(
      (i) => i.counterpartyVehicle === 'fixed_object' || i.collisionType === 'hit_object'
    ).length;
    const highwayCount = incidents.filter((i) => i.roadType === 'highway').length;

    // Post-Crash
    const emsYes = incidents.filter((i) => i.ems1669Dispatched).length;
    const emsNo = total - emsYes;
    const admitRefer = incidents.filter(
      (i) => i.hospitalOutcome === 'admit' || i.hospitalOutcome === 'refer'
    ).length;
    const followUpDue = incidents.filter((i) => {
      const s = getFollowUpAlertStatus(i);
      return s === 'due7' || s === 'due30';
    }).length;
    const fatal30d = incidents.filter((i) => i.severity === 'fatal_30d').length;

    // Peak hour windows
    const timeBuckets: Record<string, number> = {
      '00:00-05:59 (กลางดึก-เช้ามืด)': 0,
      '06:00-11:59 (ช่วงเช้า)': 0,
      '12:00-17:59 (ช่วงบ่าย)': 0,
      '18:00-23:59 (ช่วงค่ำ-กลางคืน)': 0,
    };
    for (const inc of incidents) {
      const hr = Number((inc.incidentTime || '12:00').split(':')[0]);
      if (hr >= 0 && hr < 6) timeBuckets['00:00-05:59 (กลางดึก-เช้ามืด)'] += 1;
      else if (hr >= 6 && hr < 12) timeBuckets['06:00-11:59 (ช่วงเช้า)'] += 1;
      else if (hr >= 12 && hr < 18) timeBuckets['12:00-17:59 (ช่วงบ่าย)'] += 1;
      else timeBuckets['18:00-23:59 (ช่วงค่ำ-กลางคืน)'] += 1;
    }
    const peakHours = Object.entries(timeBuckets).map(([windowLabel, count]) => ({
      windowLabel,
      count,
    }));

    // Province summary
    const provMap: Record<string, { province: string; total: number; severe: number; fatal: number }> = {};
    for (const inc of incidents) {
      if (!provMap[inc.province]) {
        provMap[inc.province] = { province: inc.province, total: 0, severe: 0, fatal: 0 };
      }
      provMap[inc.province].total += 1;
      if (inc.severity === 'severe') provMap[inc.province].severe += 1;
      if (isFatalSeverity(inc.severity)) provMap[inc.province].fatal += 1;
    }
    const topProvinces = Object.values(provMap)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    // Road type summary
    const roadMap: Record<string, number> = {};
    for (const inc of incidents) {
      roadMap[inc.roadType] = (roadMap[inc.roadType] || 0) + 1;
    }
    const roadSummary = Object.entries(roadMap)
      .map(([type, count]) => ({
        type: type as RoadType,
        label: ROAD_TYPE_LABELS[type as RoadType] || type,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    // Vehicle summary
    const vehMap: Record<string, number> = {};
    for (const inc of incidents) {
      vehMap[inc.vehicleType] = (vehMap[inc.vehicleType] || 0) + 1;
    }
    const vehSummary = Object.entries(vehMap)
      .map(([type, count]) => ({
        type: type as VehicleType,
        label: VEHICLE_LABELS[type as VehicleType] || type,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const pct = (n: number, denom = total) =>
      denom > 0 ? `${Math.round((n / denom) * 100)}%` : '0%';

    return {
      total,
      fatal,
      severe,
      alcoholCount,
      speedingCount,
      motoCount,
      pickupTruckCount,
      darkOrDuskCount,
      wetOrDamagedCount,
      riskGeometryCount,
      motoNoHelmet,
      carNoBelt,
      headOnOrSide,
      overturnCount,
      fixedObjectCount,
      highwayCount,
      emsYes,
      emsNo,
      admitRefer,
      followUpDue,
      fatal30d,
      peakHours,
      topProvinces,
      roadSummary,
      vehSummary,
      pct,
    };
  }, [incidents]);

  const dateRangeLabel =
    dateRange === '7d' ? '7 วันล่าสุด' : dateRange === '30d' ? '30 วันล่าสุด' : 'ข้อมูลทั้งหมดในระบบ';

  const generatedDate = new Date().toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const handleRunAiAnalysis = async () => {
    if (analysis.total === 0 || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const result = await analyzeHaddonPatterns({
        dateRangeLabel,
        agencyName: currentUser.agency,
        total: analysis.total,
        fatal: analysis.fatal,
        severe: analysis.severe,
        fatal30d: analysis.fatal30d,
        alcoholCount: analysis.alcoholCount,
        speedingCount: analysis.speedingCount,
        motoCount: analysis.motoCount,
        pickupTruckCount: analysis.pickupTruckCount,
        darkOrDuskCount: analysis.darkOrDuskCount,
        wetOrDamagedCount: analysis.wetOrDamagedCount,
        riskGeometryCount: analysis.riskGeometryCount,
        motoNoHelmet: analysis.motoNoHelmet,
        carNoBelt: analysis.carNoBelt,
        headOnOrSide: analysis.headOnOrSide,
        overturnCount: analysis.overturnCount,
        fixedObjectCount: analysis.fixedObjectCount,
        highwayCount: analysis.highwayCount,
        emsYes: analysis.emsYes,
        emsNo: analysis.emsNo,
        admitRefer: analysis.admitRefer,
        followUpDue: analysis.followUpDue,
        topProvinces: analysis.topProvinces,
        roadSummary: analysis.roadSummary.map((r) => ({
          label: r.label,
          count: r.count,
          pct: r.pct,
        })),
        vehSummary: analysis.vehSummary.map((v) => ({
          label: v.label,
          count: v.count,
          pct: v.pct,
        })),
        peakHours: analysis.peakHours,
      });
      setAiAnalysis(result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ด้วย AI ได้');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-report Tab Switcher (hidden on print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('haddon')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'haddon'
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Haddon Matrix & AI</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('monthly')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'monthly'
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <CalendarDays className="h-4 w-4" />
            <span>สรุปความคืบหน้ารายเดือน</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('minutes')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'minutes'
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>มติประชุม & คลัง</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('quality')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'quality'
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>
              ตรวจคุณภาพข้อมูล ({qualitySummary.averageScore}%)
            </span>
          </button>
        </div>

        {activeTab === 'haddon' && qualitySummary.poorCount > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('quality')}
            className="mr-1 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-[11px] font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap shrink-0 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
          >
            <AlertCircle className="h-3.5 w-3.5" />
            <span>มี {qualitySummary.poorCount} เคสข้อมูลขาดก่อนส่งออก</span>
          </button>
        )}
      </div>

      {activeTab === 'monthly' && (
        <MonthlyProgressReport
          incidents={allIncidents ?? incidents}
          hotspotActions={hotspotActions}
          currentUser={currentUser}
          onOpenExecutiveSummary={onOpenExecutiveSummary}
          onRecordMinutes={(mk) => {
            setPendingMeetingMonth(mk);
            setActiveTab('minutes');
          }}
        />
      )}

      {activeTab === 'minutes' && (
        <MeetingMinutesPanel
          incidents={allIncidents ?? incidents}
          hotspotActions={hotspotActions}
          currentUser={currentUser}
          scopedProvince={scopedProvince}
          initialMonthKey={pendingMeetingMonth}
          onClearInitialMonth={() => setPendingMeetingMonth(null)}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'quality' && (
        <DataQualityPanel
          incidents={incidents}
          onSelectIncident={onSelectIncident}
        />
      )}

      {activeTab === 'haddon' && (
        <>
          {/* Screen Control Bar (hidden on print) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            ตารางวิเคราะห์ Haddon Matrix และรายงานสรุปการประชุม ศปถ.
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ประมวลผลจากข้อมูลเชิงสถิติแบบไม่ระบุตัวตน {analysis.total.toLocaleString('th-TH')} ราย ({dateRangeLabel})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={dateRange}
            onChange={(e) => onDateRangeChange(e.target.value as '7d' | '30d' | 'all')}
            aria-label="ช่วงเวลาของรายงาน"
            className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">ทุกช่วงเวลา</option>
            <option value="7d">7 วันล่าสุด</option>
            <option value="30d">30 วันล่าสุด</option>
          </select>

          <button
            type="button"
            onClick={() => void handleRunAiAnalysis()}
            disabled={analysis.total === 0 || aiLoading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className={`h-4 w-4 ${aiLoading ? 'animate-pulse' : ''}`} />
            <span>
              {aiLoading
                ? 'กำลังวิเคราะห์ด้วย AI...'
                : aiAnalysis
                  ? 'วิเคราะห์รูปแบบเสี่ยง AI ใหม่'
                  : 'วิเคราะห์รูปแบบเสี่ยงด้วย AI'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onExportCsv('rsoc_standard')}
            disabled={analysis.total === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span>ส่งออก ศปถ. CSV</span>
          </button>

          <button
            type="button"
            onClick={() => onExportCsv('hospital_is')}
            disabled={analysis.total === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
          >
            <Download className="h-3.5 w-3.5" />
            <span>ส่งออก รพ. (IS)</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            <Printer className="h-4 w-4" />
            <span>พิมพ์ / บันทึก PDF ศปถ.</span>
          </button>
        </div>
      </div>

      {aiError && (
        <div className="no-print flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">ไม่สามารถวิเคราะห์รูปแบบความเสี่ยงด้วย Gemini AI ได้</p>
            <p className="mt-0.5">{aiError}</p>
          </div>
        </div>
      )}

      {/* Printable A4 Sheet */}
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 print:border-0 print:p-0 dark:border-slate-800 dark:bg-slate-900 print:dark:bg-white print:dark:text-slate-900">
        {/* Formal Print Header */}
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800 print:border-slate-300">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-sky-700 dark:text-sky-400 print:text-slate-700">
                ศูนย์อำนวยการความปลอดภัยทางถนน (ศปถ.) · มาตรฐานแบบเก็บข้อมูล 27 มิถุนายน 2565
              </p>
              <h1 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 print:text-slate-900">
                รายงานสรุปสถานการณ์และการวิเคราะห์ปัจจัยเสี่ยง Haddon Matrix
              </h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 print:text-slate-600">
                ขอบเขตข้อมูล: {dateRangeLabel} · หน่วยงานจัดทำ: {currentUser.agency}
              </p>
            </div>
            <div className="text-right text-xs text-slate-600 dark:text-slate-300 print:text-slate-600">
              <p>วันที่ออกรายงาน</p>
              <p className="font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                {generatedDate}
              </p>
              <p className="mt-0.5 text-[11px]">ผู้จัดทำ: {currentUser.displayName}</p>
            </div>
          </div>

          {/* Executive KPI Line */}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-300">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 print:text-slate-600">
                ผู้ประสบเหตุรวม
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 print:text-slate-900">
                {analysis.total.toLocaleString('th-TH')}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-300">
              <p className="text-[11px] text-red-600 dark:text-red-400 print:text-red-700">
                เสียชีวิตรวม (30 วัน)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-600 dark:text-red-400 print:text-red-700">
                {analysis.fatal.toLocaleString('th-TH')}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-300">
              <p className="text-[11px] text-amber-700 dark:text-amber-400 print:text-amber-800">
                บาดเจ็บสาหัส
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 print:text-amber-800">
                {analysis.severe.toLocaleString('th-TH')}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-300">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 print:text-slate-600">
                อัตราเข้าถึง EMS 1669
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400 print:text-slate-900">
                {analysis.pct(analysis.emsYes)}
              </p>
            </div>
          </div>
        </div>

        {/* 3x3 Haddon Matrix Table */}
        <section className="print-break-inside-avoid">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
            1. ตารางวิเคราะห์ปัจจัยเสี่ยงเชิงระบบ (Haddon Matrix)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-slate-300 text-xs dark:border-slate-700 print:border-slate-400">
              <thead>
                <tr className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100 print:bg-slate-100 print:text-slate-900">
                  <th className="w-36 border border-slate-300 px-3 py-2.5 text-left font-semibold dark:border-slate-700 print:border-slate-400">
                    ระยะเวลา / ปัจจัย
                  </th>
                  <th className="border border-slate-300 px-3 py-2.5 text-left font-semibold dark:border-slate-700 print:border-slate-400">
                    คน (Human)
                  </th>
                  <th className="border border-slate-300 px-3 py-2.5 text-left font-semibold dark:border-slate-700 print:border-slate-400">
                    ยานพาหนะ (Vehicle)
                  </th>
                  <th className="border border-slate-300 px-3 py-2.5 text-left font-semibold dark:border-slate-700 print:border-slate-400">
                    ถนนและสิ่งแวดล้อม (Environment)
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Pre-Crash */}
                <tr>
                  <th className="border border-slate-300 bg-slate-50 px-3 py-3 text-left align-top font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 print:border-slate-400 print:bg-slate-50 print:text-slate-900">
                    <div>ก่อนเกิดเหตุ</div>
                    <div className="mt-0.5 text-[11px] font-normal text-slate-500">Pre-Crash</div>
                  </th>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>ดื่มแล้วขับ / สงสัยดื่มสุรา</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.alcoholCount} ({analysis.pct(analysis.alcoholCount)})
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>ขับรถเร็วเกินกำหนด</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.speedingCount} ({analysis.pct(analysis.speedingCount)})
                        </span>
                      </li>
                    </ul>
                  </td>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>รถจักรยานยนต์</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.motoCount} ({analysis.pct(analysis.motoCount)})
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>รถกระบะ / บรรทุก / โดยสาร</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.pickupTruckCount} ({analysis.pct(analysis.pickupTruckCount)})
                        </span>
                      </li>
                    </ul>
                  </td>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>มืดไม่มีไฟ / โพล้เพล้</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.darkOrDuskCount} ({analysis.pct(analysis.darkOrDuskCount)})
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>ผิวทางเปียก / ชำรุด</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.wetOrDamagedCount} ({analysis.pct(analysis.wetOrDamagedCount)})
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>ทางโค้ง / แยก / จุดกลับรถ</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.riskGeometryCount} ({analysis.pct(analysis.riskGeometryCount)})
                        </span>
                      </li>
                    </ul>
                  </td>
                </tr>

                {/* Crash */}
                <tr>
                  <th className="border border-slate-300 bg-slate-50 px-3 py-3 text-left align-top font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 print:border-slate-400 print:bg-slate-50 print:text-slate-900">
                    <div>ขณะเกิดเหตุ</div>
                    <div className="mt-0.5 text-[11px] font-normal text-slate-500">Crash</div>
                  </th>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>จยย. ไม่สวมหมวกนิรภัย</span>
                        <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400 print:text-red-700">
                          {analysis.motoNoHelmet} ({analysis.pct(analysis.motoNoHelmet, analysis.motoCount)})
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>รถยนต์ไม่คาดเข็มขัดนิรภัย</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.carNoBelt} ราย
                        </span>
                      </li>
                    </ul>
                  </td>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>ชนประสานงา / ด้านข้าง</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.headOnOrSide} ({analysis.pct(analysis.headOnOrSide)})
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>พลิกคว่ำ / เสียหลัก</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.overturnCount} ({analysis.pct(analysis.overturnCount)})
                        </span>
                      </li>
                    </ul>
                  </td>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>ชนเสาไฟฟ้า / สิ่งกีดขวาง</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.fixedObjectCount} ({analysis.pct(analysis.fixedObjectCount)})
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>เกิดเหตุบนทางหลวงแผ่นดิน</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.highwayCount} ({analysis.pct(analysis.highwayCount)})
                        </span>
                      </li>
                    </ul>
                  </td>
                </tr>

                {/* Post-Crash */}
                <tr>
                  <th className="border border-slate-300 bg-slate-50 px-3 py-3 text-left align-top font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 print:border-slate-400 print:bg-slate-50 print:text-slate-900">
                    <div>หลังเกิดเหตุ</div>
                    <div className="mt-0.5 text-[11px] font-normal text-slate-500">Post-Crash</div>
                  </th>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>บาดเจ็บสาหัส (วิกฤต)</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.severe} ราย
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>เสียชีวิตภายใน 30 วัน</span>
                        <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400 print:text-red-700">
                          {analysis.fatal30d} ราย
                        </span>
                      </li>
                    </ul>
                  </td>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>นำส่งโดย EMS 1669</span>
                        <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 print:text-slate-900">
                          {analysis.emsYes} ({analysis.pct(analysis.emsYes)})
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>นำส่งเอง / ไม่ได้ใช้ 1669</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.emsNo} ({analysis.pct(analysis.emsNo)})
                        </span>
                      </li>
                    </ul>
                  </td>
                  <td className="border border-slate-300 px-3 py-3 align-top dark:border-slate-700 print:border-slate-400">
                    <ul className="space-y-1.5 text-slate-700 dark:text-slate-200 print:text-slate-800">
                      <li className="flex justify-between gap-2">
                        <span>รับไว้รักษา / ส่งต่อ (Admit/Refer)</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {analysis.admitRefer} ราย
                        </span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span>ค้างติดตามผลครบ 7/30 วัน</span>
                        <span className="font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400 print:text-amber-800">
                          {analysis.followUpDue} ราย
                        </span>
                      </li>
                    </ul>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Breakdown Tables: Province + Road Type & Vehicle */}
        <section className="grid gap-6 md:grid-cols-2 print-break-inside-avoid">
          <div>
            <h2 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
              2. สรุปสถิติรายจังหวัด (สูงสุด 8 ลำดับ)
            </h2>
            <table className="w-full border-collapse border border-slate-200 text-xs dark:border-slate-800 print:border-slate-400">
              <thead>
                <tr className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300 print:bg-slate-100 print:text-slate-900">
                  <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                    จังหวัด
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-right dark:border-slate-800 print:border-slate-400">
                    ทั้งหมด
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-right dark:border-slate-800 print:border-slate-400">
                    สาหัส
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-right dark:border-slate-800 print:border-slate-400">
                    เสียชีวิต
                  </th>
                </tr>
              </thead>
              <tbody>
                {analysis.topProvinces.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-4 text-center text-slate-500">
                      ยังไม่มีข้อมูล
                    </td>
                  </tr>
                ) : (
                  analysis.topProvinces.map((p) => (
                    <tr key={p.province}>
                      <td className="border border-slate-200 px-3 py-2 font-medium dark:border-slate-800 print:border-slate-400">
                        จ.{p.province}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono tabular-nums dark:border-slate-800 print:border-slate-400">
                        {p.total}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono tabular-nums dark:border-slate-800 print:border-slate-400">
                        {p.severe}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono font-semibold tabular-nums text-red-600 dark:border-slate-800 dark:text-red-400 print:border-slate-400 print:text-red-700">
                        {p.fatal}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
              3. จำแนกตามประเภทถนนและยานพาหนะ
            </h2>
            <div className="space-y-3">
              <table className="w-full border-collapse border border-slate-200 text-xs dark:border-slate-800 print:border-slate-400">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300 print:bg-slate-100 print:text-slate-900">
                    <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                      ประเภทถนน
                    </th>
                    <th className="border border-slate-200 px-3 py-2 text-right dark:border-slate-800 print:border-slate-400">
                      จำนวน (ร้อยละ)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.roadSummary.slice(0, 5).map((r) => (
                    <tr key={r.type}>
                      <td className="border border-slate-200 px-3 py-2 dark:border-slate-800 print:border-slate-400">
                        {r.label}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono tabular-nums dark:border-slate-800 print:border-slate-400">
                        {r.count} ({r.pct}%)
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <table className="w-full border-collapse border border-slate-200 text-xs dark:border-slate-800 print:border-slate-400">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300 print:bg-slate-100 print:text-slate-900">
                    <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                      ประเภทยานพาหนะผู้ประสบเหตุ
                    </th>
                    <th className="border border-slate-200 px-3 py-2 text-right dark:border-slate-800 print:border-slate-400">
                      จำนวน (ร้อยละ)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.vehSummary.slice(0, 5).map((v) => (
                    <tr key={v.type}>
                      <td className="border border-slate-200 px-3 py-2 dark:border-slate-800 print:border-slate-400">
                        {v.label}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono tabular-nums dark:border-slate-800 print:border-slate-400">
                        {v.count} ({v.pct}%)
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* AI Pattern Analysis Section (Printable + On-Screen) */}
        {aiAnalysis ? (
          <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800 print:border-slate-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                <Sparkles className="h-4 w-4 text-sky-600 print:text-slate-700" />
                <span>4. การวิเคราะห์รูปแบบความเสี่ยงและข้อเสนอแนะเชิงนโยบาย (AI Pattern Analysis)</span>
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 print:text-slate-600">
                วิเคราะห์เมื่อ {new Date(aiAnalysis.generatedAtIso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.
              </span>
            </div>

            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs leading-relaxed text-slate-800 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-slate-200 print:border-slate-400 print:bg-slate-50 print:text-slate-900">
              <p className="font-semibold text-sky-800 dark:text-sky-300 print:text-slate-900">
                บทสรุปผู้บริหารสำหรับที่ประชุม ศปถ.
              </p>
              <p className="mt-1.5">{aiAnalysis.executiveSummary}</p>
            </div>

            {/* High Risk Patterns */}
            <div className="print-break-inside-avoid space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 print:text-slate-900">
                รูปแบบความเสี่ยงสูงที่ตรวจพบจากข้อมูลสถิติ
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {aiAnalysis.highRiskPatterns.map((pat, idx) => (
                  <div
                    key={`${pat.title}-${idx}`}
                    className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800 print:border-slate-400"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                        {idx + 1}. {pat.title}
                      </p>
                      <span className="font-mono text-[10px] text-sky-700 whitespace-nowrap dark:text-sky-400 print:text-slate-700">
                        {PHASE_THAI_LABEL[pat.phase] || pat.phase} · {FACTOR_THAI_LABEL[pat.factor] || pat.factor}
                      </span>
                    </div>
                    <p className="mt-1.5 font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300 print:text-slate-800">
                      หลักฐานเชิงสถิติ: {pat.evidenceStat}
                    </p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400 print:text-slate-700">
                      ผลกระทบ: {pat.severityImpact}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Matrix Countermeasures */}
            <div className="print-break-inside-avoid space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 print:text-slate-900">
                ข้อเสนอแนะมาตรการป้องกันและลดความสูญเสียตามระยะ Haddon Matrix
              </h3>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800 print:border-slate-400">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                    ก่อนเกิดเหตุ (Pre-Crash)
                  </p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-600 dark:text-slate-300 print:text-slate-800">
                    {aiAnalysis.matrixRecommendations.preCrash.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800 print:border-slate-400">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                    ขณะเกิดเหตุ (Crash)
                  </p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-600 dark:text-slate-300 print:text-slate-800">
                    {aiAnalysis.matrixRecommendations.crash.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800 print:border-slate-400">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
                    หลังเกิดเหตุ (Post-Crash)
                  </p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-600 dark:text-slate-300 print:text-slate-800">
                    {aiAnalysis.matrixRecommendations.postCrash.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Priority Action Table */}
            <div className="print-break-inside-avoid space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 print:text-slate-900">
                แผนปฏิบัติการเร่งด่วนเสนอที่ประชุม ศปถ.
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-200 text-xs dark:border-slate-800 print:border-slate-400">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 dark:bg-slate-950 dark:text-slate-300 print:bg-slate-100 print:text-slate-900">
                      <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                        มาตรการเร่งด่วน
                      </th>
                      <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                        หน่วยงานรับผิดชอบ
                      </th>
                      <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                        กรอบเวลา
                      </th>
                      <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                        ผลลัพธ์ที่คาดหวัง
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {aiAnalysis.priorityActions.map((act, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-200 px-3 py-2 font-medium text-slate-900 dark:border-slate-800 dark:text-slate-100 print:border-slate-400 print:text-slate-900">
                          {act.actionTitle}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-slate-700 dark:border-slate-800 dark:text-slate-300 print:border-slate-400 print:text-slate-800">
                          {act.targetAgency}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 font-mono whitespace-nowrap text-slate-700 dark:border-slate-800 dark:text-slate-300 print:border-slate-400 print:text-slate-800">
                          {act.timeframe}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-slate-700 dark:border-slate-800 dark:text-slate-300 print:border-slate-400 print:text-slate-800">
                          {act.expectedOutcome}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : (
          <section className="no-print rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center dark:border-slate-700 dark:bg-slate-950/60">
            <Sparkles className="mx-auto h-6 w-6 text-sky-600 dark:text-sky-400" />
            <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              ยังไม่ได้สร้างบทวิเคราะห์ความเสี่ยงและข้อเสนอแนะด้วย AI
            </h3>
            <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500 dark:text-slate-400">
              กดปุ่ม &ldquo;วิเคราะห์รูปแบบเสี่ยงด้วย AI&rdquo; เพื่อประมวลผลสถิติ Haddon Matrix แบบไม่ระบุตัวตน (ไม่ส่งข้อมูลส่วนบุคคล PDPA)
              เพื่อสรุปปัจจัยเสี่ยงหลักและข้อเสนอแนะพร้อมพิมพ์เข้าประชุม ศปถ.
            </p>
            <button
              type="button"
              onClick={() => void handleRunAiAnalysis()}
              disabled={analysis.total === 0 || aiLoading}
              className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>{aiLoading ? 'กำลังวิเคราะห์...' : 'เริ่มวิเคราะห์ความเสี่ยงด้วย Gemini AI'}</span>
            </button>
          </section>
        )}

        {/* Print Signature Block */}
        <div className="print-only pt-8">
          <div className="grid grid-cols-2 gap-12 text-xs text-slate-800">
            <div className="text-center">
              <p>ลงชื่อ ....................................................... ผู้รายงาน</p>
              <p className="mt-2">({currentUser.displayName})</p>
              <p className="mt-0.5 text-slate-600">{currentUser.agency}</p>
            </div>
            <div className="text-center">
              <p>ลงชื่อ ....................................................... ประธาน / ผู้รับรองรายงาน ศปถ.</p>
              <p className="mt-2">(.......................................................)</p>
              <p className="mt-0.5 text-slate-600">วันที่ ........... / ........... / ...........</p>
            </div>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
