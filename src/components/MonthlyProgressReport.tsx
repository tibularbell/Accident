import React, { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, Printer, Wrench } from 'lucide-react';
import { analyzeDatasetQuality } from '../services/dataQualityService';
import {
  type AccidentIncident,
  HOTSPOT_STATUS_LABELS,
  type HotspotAction,
  isFatalSeverity,
  type UserProfile,
  VEHICLE_LABELS,
  type VehicleType,
} from '../types/accident';

interface MonthlyProgressReportProps {
  incidents: AccidentIncident[];
  hotspotActions: HotspotAction[];
  currentUser: UserProfile;
  onOpenExecutiveSummary?: () => void;
  onRecordMinutes?: (monthKey: string) => void;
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

export const MonthlyProgressReport: React.FC<MonthlyProgressReportProps> = ({
  incidents,
  hotspotActions,
  currentUser,
  onOpenExecutiveSummary,
  onRecordMinutes,
}) => {
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    const currentYm = new Date().toISOString().slice(0, 7);
    set.add(currentYm);
    for (const inc of incidents) {
      if (/^\d{4}-\d{2}/.test(inc.incidentDate)) {
        set.add(inc.incidentDate.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [incidents]);

  const [selectedMonth, setSelectedMonth] = useState<string>(
    () => availableMonths[0] || new Date().toISOString().slice(0, 7)
  );

  const report = useMemo(() => {
    const prevYm = getPrevMonth(selectedMonth);
    const cur = incidents.filter((i) => i.incidentDate.startsWith(selectedMonth));
    const prev = incidents.filter((i) => i.incidentDate.startsWith(prevYm));

    const calcMetrics = (rows: AccidentIncident[]) => {
      const total = rows.length;
      const fatal = rows.filter((i) => isFatalSeverity(i.severity)).length;
      const severe = rows.filter((i) => i.severity === 'severe').length;
      const ems = rows.filter((i) => i.ems1669Dispatched).length;
      const motos = rows.filter((i) => i.vehicleType === 'motorcycle');
      const helmetOk = motos.filter((i) => i.helmetUsed === 'yes').length;
      const alcohol = rows.filter(
        (i) => i.alcoholSuspected === 'suspected' || i.alcoholSuspected === 'tested_over_limit'
      ).length;
      return {
        total,
        fatal,
        severe,
        emsPct: total > 0 ? Math.round((ems / total) * 100) : 0,
        helmetPct: motos.length > 0 ? Math.round((helmetOk / motos.length) * 100) : 0,
        alcoholPct: total > 0 ? Math.round((alcohol / total) * 100) : 0,
      };
    };

    const current = calcMetrics(cur);
    const previous = calcMetrics(prev);

    const distMap: Record<string, { label: string; total: number; severe: number; fatal: number }> = {};
    const vehMap: Record<string, number> = {};
    for (const inc of cur) {
      const key = `${inc.province}|${inc.district}`;
      if (!distMap[key]) {
        distMap[key] = { label: `อ.${inc.district} จ.${inc.province}`, total: 0, severe: 0, fatal: 0 };
      }
      distMap[key].total += 1;
      if (inc.severity === 'severe') distMap[key].severe += 1;
      if (isFatalSeverity(inc.severity)) distMap[key].fatal += 1;

      vehMap[inc.vehicleType] = (vehMap[inc.vehicleType] || 0) + 1;
    }

    const topDistricts = Object.values(distMap)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    const topVehicles = Object.entries(vehMap)
      .map(([type, count]) => ({
        type: type as VehicleType,
        label: VEHICLE_LABELS[type as VehicleType] || type,
        count,
        pct: current.total > 0 ? Math.round((count / current.total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const quality = analyzeDatasetQuality(cur);

    const todayStr = new Date().toISOString().slice(0, 10);
    const actionPending = hotspotActions.filter((a) => a.status === 'pending').length;
    const actionInProgress = hotspotActions.filter((a) => a.status === 'in_progress').length;
    const actionDone = hotspotActions.filter((a) => a.status === 'done').length;
    const actionOverdue = hotspotActions.filter(
      (a) => a.status !== 'done' && a.targetDate && a.targetDate < todayStr
    ).length;
    const actionCompletionPct =
      hotspotActions.length > 0 ? Math.round((actionDone / hotspotActions.length) * 100) : 0;

    return {
      prevYm,
      current,
      previous,
      topDistricts,
      topVehicles,
      quality,
      actions: {
        total: hotspotActions.length,
        pending: actionPending,
        inProgress: actionInProgress,
        done: actionDone,
        overdue: actionOverdue,
        completionPct: actionCompletionPct,
        items: hotspotActions.slice(0, 12),
      },
      todayStr,
    };
  }, [incidents, hotspotActions, selectedMonth]);

  const formatDelta = (curVal: number, prevVal: number, inverseBetter = true) => {
    const diff = curVal - prevVal;
    if (diff === 0) return <span className="text-slate-500">เท่าเดือนก่อน</span>;
    const isGood = inverseBetter ? diff < 0 : diff > 0;
    return (
      <span className={isGood ? 'text-emerald-700 dark:text-emerald-400 print:text-slate-700' : 'text-red-600 dark:text-red-400 print:text-red-700'}>
        {diff > 0 ? `+${diff}` : diff} จากเดือนก่อน
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Control Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <CalendarDays className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            เลือกเดือนสรุปผลรายงานผู้บริหาร ศปถ.:
          </span>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="เลือกเดือนสรุปผล"
            className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            {availableMonths.map((ym) => (
              <option key={ym} value={ym}>
                {formatThaiMonth(ym)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRecordMinutes && (
            <button
              type="button"
              onClick={() => onRecordMinutes(selectedMonth)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <CalendarDays className="h-4 w-4" />
              <span>บันทึกมติเดือนนี้</span>
            </button>
          )}
          {onOpenExecutiveSummary && (
            <button
              type="button"
              onClick={onOpenExecutiveSummary}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
            >
              <Printer className="h-4 w-4" />
              <span>พิมพ์สรุปผู้บริหารแบบ A4</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <Printer className="h-4 w-4" />
            <span>พิมพ์หน้ารายงานนี้</span>
          </button>
        </div>
      </div>

      {/* Printable Monthly Executive Sheet */}
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 print:border-0 print:p-0 dark:border-slate-800 dark:bg-slate-900 print:dark:bg-white print:dark:text-slate-900">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800 print:border-slate-300">
          <p className="text-xs font-semibold text-sky-700 dark:text-sky-400 print:text-slate-700">
            รายงานสรุปผลลัพธ์ความคืบหน้ารายเดือน · ศูนย์อำนวยการความปลอดภัยทางถนน (ศปถ.)
          </p>
          <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 print:text-slate-900">
            สรุปสถานการณ์อุบัติเหตุและการแก้ไขจุดเสี่ยง ประจำเดือน{formatThaiMonth(selectedMonth)}
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 print:text-slate-600">
            เปรียบเทียบกับเดือน{formatThaiMonth(report.prevYm)} · หน่วยงานจัดทำ: {currentUser.agency}
          </p>
        </div>

        {/* Executive KPI Grid */}
        <section className="print-break-inside-avoid grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-400">
            <p className="text-[11px] text-slate-500">ผู้ประสบเหตุรวม</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 print:text-slate-900">
              {report.current.total}
            </p>
            <p className="mt-0.5 text-[10px] font-medium">
              {formatDelta(report.current.total, report.previous.total, true)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-400">
            <p className="text-[11px] text-red-600 dark:text-red-400 print:text-red-700">เสียชีวิต (30 วัน)</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-600 dark:text-red-400 print:text-red-700">
              {report.current.fatal}
            </p>
            <p className="mt-0.5 text-[10px] font-medium">
              {formatDelta(report.current.fatal, report.previous.fatal, true)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-400">
            <p className="text-[11px] text-slate-500">EMS 1669 ออกเหตุ</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400 print:text-slate-900">
              {report.current.emsPct}%
            </p>
            <p className="mt-0.5 text-[10px] font-medium">
              {formatDelta(report.current.emsPct, report.previous.emsPct, false)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-400">
            <p className="text-[11px] text-slate-500">แก้ไขจุดเสี่ยงสำเร็จ</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 print:text-slate-900">
              {report.actions.completionPct}%
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              เสร็จ {report.actions.done}/{report.actions.total} จุด
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800 print:border-slate-400">
            <p className="text-[11px] text-slate-500">คุณภาพข้อมูลเดือนนี้</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 print:text-slate-900">
              {report.quality.averageScore}
              <span className="text-xs font-normal text-slate-400">/100</span>
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              ขาดหลายจุด {report.quality.poorCount} เคส
            </p>
          </div>
        </section>

        {/* District & Vehicle Breakdown */}
        <section className="print-break-inside-avoid grid gap-5 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
              1. สถิติรายอำเภอประจำเดือน (สูงสุด 8 พื้นที่)
            </h3>
            <table className="w-full border-collapse border border-slate-200 text-xs dark:border-slate-800 print:border-slate-400">
              <thead>
                <tr className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300 print:bg-slate-100 print:text-slate-900">
                  <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                    พื้นที่
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-right dark:border-slate-800 print:border-slate-400">
                    รวม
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
                {report.topDistricts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-4 text-center text-slate-500">
                      ไม่มีข้อมูลในเดือนที่เลือก
                    </td>
                  </tr>
                ) : (
                  report.topDistricts.map((d) => (
                    <tr key={d.label}>
                      <td className="border border-slate-200 px-3 py-2 dark:border-slate-800 print:border-slate-400">
                        {d.label}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono tabular-nums dark:border-slate-800 print:border-slate-400">
                        {d.total}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono tabular-nums dark:border-slate-800 print:border-slate-400">
                        {d.severe}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono font-semibold tabular-nums text-red-600 dark:border-slate-800 dark:text-red-400 print:border-slate-400 print:text-red-700">
                        {d.fatal}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
              2. ตัวชี้วัดพฤติกรรมเสี่ยงและยานพาหนะ
            </h3>
            <div className="mb-3 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800 print:border-slate-400">
                <p className="text-slate-500">จยย. สวมหมวกนิรภัย</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100 print:text-slate-900">
                  {report.current.helmetPct}%
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800 print:border-slate-400">
                <p className="text-slate-500">เกี่ยวข้องแอลกอฮอล์</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400 print:text-slate-900">
                  {report.current.alcoholPct}%
                </p>
              </div>
            </div>
            <table className="w-full border-collapse border border-slate-200 text-xs dark:border-slate-800 print:border-slate-400">
              <thead>
                <tr className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300 print:bg-slate-100 print:text-slate-900">
                  <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                    ยานพาหนะ
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-right dark:border-slate-800 print:border-slate-400">
                    จำนวน (ร้อยละ)
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.topVehicles.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="p-4 text-center text-slate-500">
                      ไม่มีข้อมูลในเดือนที่เลือก
                    </td>
                  </tr>
                ) : (
                  report.topVehicles.map((v) => (
                    <tr key={v.type}>
                      <td className="border border-slate-200 px-3 py-2 dark:border-slate-800 print:border-slate-400">
                        {v.label}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right font-mono tabular-nums dark:border-slate-800 print:border-slate-400">
                        {v.count} ({v.pct}%)
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Hotspot Remediation Progress */}
        <section className="print-break-inside-avoid space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
              3. ความคืบหน้าการแก้ไขจุดเสี่ยงตามมติ ศปถ.
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 print:text-slate-800">
                <Clock className="h-3.5 w-3.5" /> รอทำ {report.actions.pending}
              </span>
              <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 print:text-slate-800">
                <Wrench className="h-3.5 w-3.5" /> กำลังทำ {report.actions.inProgress}
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 print:text-slate-800">
                <CheckCircle2 className="h-3.5 w-3.5" /> เสร็จแล้ว {report.actions.done}
              </span>
              {report.actions.overdue > 0 && (
                <span className="font-semibold text-red-600 dark:text-red-400 print:text-red-700">
                  เกินกำหนด {report.actions.overdue} รายการ
                </span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-slate-200 text-xs dark:border-slate-800 print:border-slate-400">
              <thead>
                <tr className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300 print:bg-slate-100 print:text-slate-900">
                  <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                    จุดเสี่ยง / มาตรการ
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                    หน่วยงานเจ้าภาพ
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                    กำหนดเสร็จ
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-left dark:border-slate-800 print:border-slate-400">
                    สถานะ
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.actions.items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-4 text-center text-slate-500">
                      ยังไม่มีรายการติดตามการแก้ไขจุดเสี่ยงบนกระดาน
                    </td>
                  </tr>
                ) : (
                  report.actions.items.map((act) => {
                    const overdue = act.status !== 'done' && act.targetDate && act.targetDate < report.todayStr;
                    return (
                      <tr key={act.id}>
                        <td className="border border-slate-200 px-3 py-2 dark:border-slate-800 print:border-slate-400">
                          <div className="font-medium text-slate-900 dark:text-slate-100 print:text-slate-900">
                            {act.title}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            จ.{act.province} · {act.areaLabel}
                          </div>
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-slate-700 dark:border-slate-800 dark:text-slate-300 print:border-slate-400 print:text-slate-800">
                          {act.responsibleUnit}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 font-mono whitespace-nowrap dark:border-slate-800 print:border-slate-400">
                          <span className={overdue ? 'font-semibold text-red-600 print:text-red-700' : ''}>
                            {act.targetDate || '-'}
                          </span>
                        </td>
                        <td className="border border-slate-200 px-3 py-2 whitespace-nowrap font-medium dark:border-slate-800 print:border-slate-400">
                          {HOTSPOT_STATUS_LABELS[act.status]}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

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
    </div>
  );
};
