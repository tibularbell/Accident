import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  MapPin,
  Minus,
  ShieldAlert,
} from 'lucide-react';
import { buildSpatialHotspots } from '../services/hotspotAiService';
import { type AccidentIncident, isFatalSeverity } from '../types/accident';

type CampaignPresetId = 'rolling_7d' | 'new_year' | 'songkran';

interface FestivalSurveillancePanelProps {
  allIncidents: AccidentIncident[];
  onOpenMap?: () => void;
  onSelectIncident?: (inc: AccidentIncident) => void;
}

interface PeriodMetrics {
  total: number;
  fatal: number;
  severe: number;
  alcohol: number;
  noHelmet: number;
  dailyCounts: number[]; // length 7
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildDateWindow(start: Date, days: number): string[] {
  const list: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    list.push(toLocalIsoDate(d));
  }
  return list;
}

function computeMetricsForDates(
  incidents: AccidentIncident[],
  dateList: string[]
): { metrics: PeriodMetrics; matchedIncidents: AccidentIncident[] } {
  const dateIndex = new Map<string, number>();
  dateList.forEach((d, idx) => dateIndex.set(d, idx));

  const dailyCounts = new Array<number>(dateList.length).fill(0);
  const matchedIncidents: AccidentIncident[] = [];
  let total = 0;
  let fatal = 0;
  let severe = 0;
  let alcohol = 0;
  let noHelmet = 0;

  for (const inc of incidents) {
    const idx = dateIndex.get(inc.incidentDate);
    if (idx === undefined) continue;
    matchedIncidents.push(inc);
    total += 1;
    dailyCounts[idx] += 1;
    if (isFatalSeverity(inc.severity)) fatal += 1;
    else if (inc.severity === 'severe') severe += 1;
    if (inc.alcoholSuspected === 'suspected' || inc.alcoholSuspected === 'tested_over_limit') {
      alcohol += 1;
    }
    if (inc.vehicleType === 'motorcycle' && inc.helmetUsed === 'no') {
      noHelmet += 1;
    }
  }

  return {
    metrics: { total, fatal, severe, alcohol, noHelmet, dailyCounts },
    matchedIncidents,
  };
}

function computeDelta(curr: number, prev: number): {
  label: string;
  direction: 'up' | 'down' | 'flat' | 'none';
} {
  if (prev === 0 && curr === 0) return { label: 'เท่าเดิม (0)', direction: 'flat' };
  if (prev === 0) return { label: `+${curr} จาก 0`, direction: 'up' };
  const diff = curr - prev;
  const pct = Math.round((diff / prev) * 100);
  if (diff === 0) return { label: '0% (คงที่)', direction: 'flat' };
  if (diff > 0) return { label: `+${pct}% (+${diff})`, direction: 'up' };
  return { label: `${pct}% (${diff})`, direction: 'down' };
}

export const FestivalSurveillancePanel: React.FC<FestivalSurveillancePanelProps> = ({
  allIncidents,
  onOpenMap,
  onSelectIncident,
}) => {
  const [preset, setPreset] = useState<CampaignPresetId>('rolling_7d');

  const analysis = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();

    let currentDates: string[] = [];
    let baselineDates: string[] = [];
    let windowTitle = '';
    let baselineLabel = '';
    let dayLabels: string[] = [];

    if (preset === 'rolling_7d') {
      const startCurr = new Date(now);
      startCurr.setDate(now.getDate() - 6);
      const startPrev = new Date(now);
      startPrev.setDate(now.getDate() - 13);

      currentDates = buildDateWindow(startCurr, 7);
      baselineDates = buildDateWindow(startPrev, 7);
      windowTitle = 'ช่วงเฝ้าระวัง 7 วันล่าสุด';
      baselineLabel = '7 วันก่อนหน้า';
      dayLabels = currentDates.map((d) => d.slice(5));
    } else if (preset === 'new_year') {
      // Dec 29 (year) - Jan 4 (year+1) if in Dec, else Dec 29 (year-1) - Jan 4 (year)
      const decYear = now.getMonth() >= 10 ? currentYear : currentYear - 1;
      currentDates = buildDateWindow(new Date(decYear, 11, 29), 7);
      baselineDates = buildDateWindow(new Date(decYear - 1, 11, 29), 7);
      windowTitle = `เทศกาลปีใหม่ (29 ธ.ค. ${decYear + 543} – 4 ม.ค. ${decYear + 544})`;
      baselineLabel = `ปีใหม่ปีก่อน (${decYear - 1 + 543})`;
      dayLabels = ['29 ธ.ค.', '30 ธ.ค.', '31 ธ.ค.', '1 ม.ค.', '2 ม.ค.', '3 ม.ค.', '4 ม.ค.'];
    } else {
      // Songkran Apr 11-17
      const skYear = now.getMonth() >= 3 ? currentYear : currentYear - 1;
      currentDates = buildDateWindow(new Date(skYear, 3, 11), 7);
      baselineDates = buildDateWindow(new Date(skYear - 1, 3, 11), 7);
      windowTitle = `เทศกาลสงกรานต์ (11–17 เม.ย. ${skYear + 543})`;
      baselineLabel = `สงกรานต์ปีก่อน (${skYear - 1 + 543})`;
      dayLabels = ['11 เม.ย.', '12 เม.ย.', '13 เม.ย.', '14 เม.ย.', '15 เม.ย.', '16 เม.ย.', '17 เม.ย.'];
    }

    const current = computeMetricsForDates(allIncidents, currentDates);
    const baseline = computeMetricsForDates(allIncidents, baselineDates);

    // Critical Hotspot Alerts: evaluate active window first, or fallback to allIncidents for permanent critical spots if window is empty
    const hotspotSource =
      current.matchedIncidents.length > 0 ? current.matchedIncidents : allIncidents;
    const criticalAlerts = buildSpatialHotspots(hotspotSource)
      .filter((c) => c.fatalCount >= 1 || c.totalCases >= 2 || c.riskScore >= 6)
      .slice(0, 4);

    const maxBar = Math.max(
      1,
      ...current.metrics.dailyCounts,
      ...baseline.metrics.dailyCounts
    );

    return {
      windowTitle,
      baselineLabel,
      dayLabels,
      currentMetrics: current.metrics,
      baselineMetrics: baseline.metrics,
      criticalAlerts,
      maxBar,
      isShowingOverallAlerts: current.matchedIncidents.length === 0 && allIncidents.length > 0,
    };
  }, [allIncidents, preset]);

  const comparisons = [
    {
      label: 'ผู้ประสบเหตุสะสม (7 วัน)',
      curr: analysis.currentMetrics.total,
      prev: analysis.baselineMetrics.total,
      unit: 'ราย',
      accent: 'text-slate-900 dark:text-slate-100',
    },
    {
      label: 'ผู้เสียชีวิตสะสม',
      curr: analysis.currentMetrics.fatal,
      prev: analysis.baselineMetrics.fatal,
      unit: 'ราย',
      accent: 'text-red-600 dark:text-red-400',
    },
    {
      label: 'บาดเจ็บสาหัส',
      curr: analysis.currentMetrics.severe,
      prev: analysis.baselineMetrics.severe,
      unit: 'ราย',
      accent: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'ดื่มแล้วขับ / ไม่สวมหมวกฯ',
      curr: analysis.currentMetrics.alcohol + analysis.currentMetrics.noHelmet,
      prev: analysis.baselineMetrics.alcohol + analysis.baselineMetrics.noHelmet,
      unit: 'ครั้ง',
      accent: 'text-sky-600 dark:text-sky-400',
    },
  ];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      {/* Header & Campaign Preset Selector */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
            <CalendarRange className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              โหมดเฝ้าระวังช่วงเทศกาล 7 วันอันตราย และแจ้งเตือนจุดวิกฤต
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {analysis.windowTitle} · เปรียบเทียบอัตโนมัติกับ {analysis.baselineLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
          {(
            [
              { id: 'rolling_7d', label: '7 วันล่าสุดเทียบก่อนหน้า' },
              { id: 'new_year', label: 'เทศกาลปีใหม่ (29 ธ.ค.–4 ม.ค.)' },
              { id: 'songkran', label: 'สงกรานต์ (11–17 เม.ย.)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPreset(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                preset === tab.id
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4-column YoY / Baseline Comparison Cards */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {comparisons.map((item) => {
          const delta = computeDelta(item.curr, item.prev);
          return (
            <div
              key={item.label}
              className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {item.label}
              </p>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className={`font-mono text-2xl font-bold tabular-nums ${item.accent}`}>
                  {item.curr.toLocaleString('th-TH')}
                  <span className="ml-1 text-xs font-normal text-slate-500">{item.unit}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                    delta.direction === 'up'
                      ? 'text-red-600 dark:text-red-400'
                      : delta.direction === 'down'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {delta.direction === 'up' && <ArrowUpRight className="h-3.5 w-3.5" />}
                  {delta.direction === 'down' && <ArrowDownRight className="h-3.5 w-3.5" />}
                  {delta.direction === 'flat' && <Minus className="h-3 w-3" />}
                  <span>{delta.label}</span>
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
                ฐานเปรียบเทียบ ({analysis.baselineLabel}): {item.prev.toLocaleString('th-TH')} {item.unit}
              </p>
            </div>
          );
        })}
      </div>

      {/* Comparative 7-Day Chart & Critical Alerts Split */}
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        {/* Comparative Day 1-7 Progression */}
        <div className="rounded-lg border border-slate-200 p-4 lg:col-span-5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              สถิติรายวัน (วันที่ 1–7 เทียบช่วงฐาน)
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-600" aria-hidden="true" />
                ช่วงปัจจุบัน
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
                ฐานย้อนหลัง
              </span>
            </div>
          </div>

          <div className="mt-4 flex h-36 items-end gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
            {analysis.dayLabels.map((lbl, idx) => {
              const currVal = analysis.currentMetrics.dailyCounts[idx] || 0;
              const prevVal = analysis.baselineMetrics.dailyCounts[idx] || 0;
              const currH = Math.round((currVal / analysis.maxBar) * 100);
              const prevH = Math.round((prevVal / analysis.maxBar) * 100);
              return (
                <div
                  key={lbl}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  title={`${lbl}: ปัจจุบัน ${currVal} ราย, ฐานย้อนหลัง ${prevVal} ราย`}
                >
                  <div className="flex h-full w-full items-end justify-center gap-1">
                    <div
                      style={{ height: `${currVal > 0 ? Math.max(10, currH) : 3}%` }}
                      className={`w-2.5 rounded-t-xs ${
                        currVal > 0 ? 'bg-sky-600' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    />
                    <div
                      style={{ height: `${prevVal > 0 ? Math.max(10, prevH) : 3}%` }}
                      className={`w-2.5 rounded-t-xs ${
                        prevVal > 0
                          ? 'bg-slate-300 dark:bg-slate-600'
                          : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    />
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-slate-500 whitespace-nowrap dark:text-slate-400">
                    {lbl}
                  </span>
                </div>
              );
            })}
          </div>
          {analysis.baselineMetrics.total === 0 && (
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              ยังไม่มีข้อมูลบันทึกในช่วงฐานเปรียบเทียบ ({analysis.baselineLabel}) บนระบบคลาวด์
            </p>
          )}
        </div>

        {/* Automatic Critical Hotspot Alerts */}
        <div className="rounded-lg border border-slate-200 p-4 lg:col-span-7 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400" />
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                แจ้งเตือนจุดวิกฤตอัตโนมัติ (เกณฑ์เสียชีวิตซ้ำ หรือเกิดเหตุตั้งแต่ 2 ครั้งขึ้นไป)
              </h3>
            </div>
            {onOpenMap && (
              <button
                type="button"
                onClick={onOpenMap}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline whitespace-nowrap shrink-0 dark:text-sky-400"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>เปิดแผนที่วิเคราะห์จุดเสี่ยง</span>
              </button>
            )}
          </div>

          {analysis.isShowingOverallAlerts && (
            <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
              ช่วงวันที่เทศกาลที่เลือกยังไม่มีข้อมูลใหม่ จึงแสดงจุดวิกฤตสะสมทั้งหมดในระบบเพื่อการเฝ้าระวังล่วงหน้า
            </p>
          )}

          {analysis.criticalAlerts.length === 0 ? (
            <div className="mt-3 rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              ยังไม่พบพื้นที่เข้าเกณฑ์แจ้งเตือนจุดวิกฤตในข้อมูลปัจจุบัน
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {analysis.criticalAlerts.map((alert) => {
                const isFatalSpot = alert.fatalCount > 0;
                const drivers: string[] = [];
                if (alert.motoNoHelmetCount > 0) drivers.push(`ไม่สวมหมวกฯ ${alert.motoNoHelmetCount}`);
                if (alert.alcoholCount > 0) drivers.push(`สงสัยดื่มสุรา ${alert.alcoholCount}`);
                if (alert.speedingCount > 0) drivers.push(`ขับเร็ว ${alert.speedingCount}`);
                const firstIncident = allIncidents.find((i) => alert.incidentIds.includes(i.id));

                return (
                  <div
                    key={alert.clusterId}
                    className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${
                      isFatalSpot
                        ? 'border-red-200 bg-red-50/60 dark:border-red-900/50 dark:bg-red-950/25'
                        : 'border-amber-200 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/25'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            isFatalSpot
                              ? 'border-red-300 bg-red-100 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-300'
                              : 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3" />
                          {isFatalSpot ? 'จุดวิกฤต (มีผู้เสียชีวิต)' : 'จุดเฝ้าระวังสูง'}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {alert.areaLabel}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          รวม {alert.totalCases} เคส · เสียชีวิต {alert.fatalCount} · สาหัส {alert.severeCount}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                        {alert.sampleLocations[0] || alert.dominantRoadType} · ช่วงเวลา{' '}
                        {alert.peakTimeWindow}
                        {drivers.length > 0 ? ` · ปัจจัย: ${drivers.join(', ')}` : ''}
                      </p>
                    </div>

                    {firstIncident && onSelectIncident && (
                      <button
                        type="button"
                        onClick={() => onSelectIncident(firstIncident)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        ดูเคสล่าสุด
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
