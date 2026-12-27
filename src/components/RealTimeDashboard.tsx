import React, { useMemo } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import { type AgencyReportFormat } from '../services/reportExportService';
import {
  type AccidentIncident,
  isFatalSeverity,
  ROAD_TYPE_LABELS,
  SEVERITY_SHORT_LABELS,
  VEHICLE_LABELS,
  type VehicleType,
} from '../types/accident';
import { CheckpointHeatmapPanel } from './CheckpointHeatmapPanel';
import { FestivalSurveillancePanel } from './FestivalSurveillancePanel';

interface RealTimeDashboardProps {
  incidents: AccidentIncident[];
  allIncidents: AccidentIncident[];
  loading: boolean;
  searchQuery: string;
  onSearchChange: (v: string) => void;
  severityFilter: string;
  onSeverityFilterChange: (v: string) => void;
  vehicleFilter: string;
  onVehicleFilterChange: (v: string) => void;
  dateRange: '7d' | '30d' | 'all';
  onDateRangeChange: (v: '7d' | '30d' | 'all') => void;
  onSelectIncident: (inc: AccidentIncident) => void;
  onOpenMap: () => void;
  onCreateNew: () => void;
  onExportCsv: (format?: AgencyReportFormat) => void;
}

export const RealTimeDashboard: React.FC<RealTimeDashboardProps> = ({
  incidents,
  allIncidents,
  loading,
  searchQuery,
  onSearchChange,
  severityFilter,
  onSeverityFilterChange,
  vehicleFilter,
  onVehicleFilterChange,
  dateRange,
  onDateRangeChange,
  onSelectIncident,
  onOpenMap,
  onCreateNew,
  onExportCsv,
}) => {
  const stats = useMemo(() => {
    const total = incidents.length;
    const fatal = incidents.filter((i) => isFatalSeverity(i.severity)).length;
    const severe = incidents.filter((i) => i.severity === 'severe').length;
    const minorOrMod = incidents.filter(
      (i) => i.severity === 'minor' || i.severity === 'moderate'
    ).length;

    const motoCases = incidents.filter((i) => i.vehicleType === 'motorcycle');
    const helmetUsedCount = motoCases.filter((i) => i.helmetUsed === 'yes').length;
    const helmetRate =
      motoCases.length > 0 ? Math.round((helmetUsedCount / motoCases.length) * 100) : 0;

    const emsCount = incidents.filter((i) => i.ems1669Dispatched).length;
    const emsRate = total > 0 ? Math.round((emsCount / total) * 100) : 0;

    const alcoholRisk = incidents.filter(
      (i) => i.alcoholSuspected === 'suspected' || i.alcoholSuspected === 'tested_over_limit'
    ).length;
    const speedingRisk = incidents.filter((i) => i.speedingSuspected).length;
    const noHelmetRisk = motoCases.filter((i) => i.helmetUsed === 'no').length;
    const noBeltRisk = incidents.filter(
      (i) =>
        (i.vehicleType === 'sedan' || i.vehicleType === 'pickup') && i.seatbeltUsed === 'no'
    ).length;

    // Group by date (up to last 10 active dates sorted ascending)
    const dateMap: Record<string, { date: string; injured: number; fatal: number }> = {};
    for (const item of incidents) {
      if (!dateMap[item.incidentDate]) {
        dateMap[item.incidentDate] = { date: item.incidentDate, injured: 0, fatal: 0 };
      }
      if (isFatalSeverity(item.severity)) {
        dateMap[item.incidentDate].fatal += 1;
      } else {
        dateMap[item.incidentDate].injured += 1;
      }
    }
    const dailySeries = Object.values(dateMap)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-10);

    // Group by vehicle type
    const vehicleMap: Record<string, number> = {};
    for (const item of incidents) {
      vehicleMap[item.vehicleType] = (vehicleMap[item.vehicleType] || 0) + 1;
    }
    const vehicleBreakdown = Object.entries(vehicleMap)
      .map(([type, count]) => ({
        type: type as VehicleType,
        label: VEHICLE_LABELS[type as VehicleType] || type,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      total,
      fatal,
      severe,
      minorOrMod,
      helmetRate,
      motoCount: motoCases.length,
      emsRate,
      emsCount,
      alcoholRisk,
      speedingRisk,
      noHelmetRisk,
      noBeltRisk,
      dailySeries,
      vehicleBreakdown,
    };
  }, [incidents]);

  const maxDailyTotal = useMemo(() => {
    return Math.max(1, ...stats.dailySeries.map((d) => d.injured + d.fatal));
  }, [stats.dailySeries]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-column KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            ผู้ประสบเหตุทั้งหมด (ตามตัวกรอง)
          </p>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {stats.total.toLocaleString('th-TH')}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            นำส่ง EMS 1669: <span className="font-mono tabular-nums">{stats.emsRate}%</span> ({stats.emsCount} ราย)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-red-600 dark:text-red-400">
            เสียชีวิต (รวมจุดเกิดเหตุ / 30 วัน)
          </p>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {stats.fatal.toLocaleString('th-TH')}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            อัตราเสียชีวิต:{' '}
            <span className="font-mono tabular-nums">
              {stats.total > 0 ? Math.round((stats.fatal / stats.total) * 100) : 0}%
            </span>{' '}
            ของผู้ประสบเหตุ
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            บาดเจ็บสาหัส (Admit / วิกฤต)
          </p>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {stats.severe.toLocaleString('th-TH')}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            เล็กน้อยและปานกลาง:{' '}
            <span className="font-mono tabular-nums">{stats.minorOrMod.toLocaleString('th-TH')}</span> ราย
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            สวมหมวกนิรภัย (ผู้ขับ/ซ้อน จยย.)
          </p>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-sky-600 dark:text-sky-400">
            {stats.helmetRate}%
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            จากกลุ่มรถจักรยานยนต์ทั้งหมด{' '}
            <span className="font-mono tabular-nums">{stats.motoCount}</span> ราย
          </p>
        </div>
      </div>

      {/* Festival Surveillance & Automatic Critical Hotspot Alerts */}
      <FestivalSurveillancePanel
        allIncidents={allIncidents}
        onOpenMap={onOpenMap}
        onSelectIncident={onSelectIncident}
      />

      {/* Filters Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="ค้นหารหัสเคส, จังหวัด, อำเภอ, สถานที่..."
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={dateRange}
            onChange={(e) => onDateRangeChange(e.target.value as '7d' | '30d' | 'all')}
            aria-label="กรองช่วงเวลา"
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">ทุกช่วงเวลา</option>
            <option value="7d">7 วันล่าสุด</option>
            <option value="30d">30 วันล่าสุด</option>
          </select>

          <select
            value={severityFilter}
            onChange={(e) => onSeverityFilterChange(e.target.value)}
            aria-label="กรองระดับความรุนแรง"
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">ความรุนแรงทั้งหมด</option>
            <option value="fatal">เฉพาะเสียชีวิต (ทุกระยะ)</option>
            <option value="severe">เฉพาะบาดเจ็บสาหัส</option>
            <option value="moderate">เฉพาะปานกลาง</option>
            <option value="minor">เฉพาะเล็กน้อย</option>
          </select>

          <select
            value={vehicleFilter}
            onChange={(e) => onVehicleFilterChange(e.target.value)}
            aria-label="กรองประเภทยานพาหนะ"
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">ยานพาหนะทั้งหมด</option>
            {Object.entries(VEHICLE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onExportCsv('rsoc_standard')}
            disabled={incidents.length === 0}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>ส่งออก ศปถ.</span>
          </button>
          <button
            type="button"
            onClick={() => onExportCsv('hospital_is')}
            disabled={incidents.length === 0}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900/60"
          >
            <Download className="h-3.5 w-3.5" />
            <span>ส่งออก รพ. (IS)</span>
          </button>
        </div>
      </div>

      {incidents.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            ยังไม่มีข้อมูลอุบัติเหตุในระบบหรือตามเงื่อนไขที่กรอง
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            เริ่มต้นบันทึกเคสอุบัติเหตุตามแบบมาตรฐาน 27 มิถุนายน 2565 หรือปรับตัวกรองค้นหาด้านบน
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <Plus className="h-4 w-4" />
            <span>บันทึกข้อมูลเหตุการณ์แรก</span>
          </button>
        </div>
      ) : (
        <>
          {/* Charts Grid */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Daily Trend Bar Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    แนวโน้มผู้บาดเจ็บและผู้เสียชีวิตตามวันเกิดเหตุ
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    แสดงข้อมูลล่าสุดสูงสุด 10 วันที่มีการบันทึกบนคลาวด์
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-sky-600" aria-hidden="true" />
                    บาดเจ็บ
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-red-600" aria-hidden="true" />
                    เสียชีวิต
                  </span>
                </div>
              </div>

              <div className="mt-6 flex h-52 items-end gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                {stats.dailySeries.map((day) => {
                  const totalDay = day.injured + day.fatal;
                  const injuredH = Math.round((day.injured / maxDailyTotal) * 100);
                  const fatalH = Math.round((day.fatal / maxDailyTotal) * 100);
                  return (
                    <div
                      key={day.date}
                      className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                      title={`${day.date}: บาดเจ็บ ${day.injured}, เสียชีวิต ${day.fatal}`}
                    >
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {totalDay}
                      </span>
                      <div className="flex w-full max-w-[36px] flex-1 flex-col justify-end gap-0.5">
                        {day.fatal > 0 && (
                          <div
                            style={{ height: `${Math.max(8, fatalH)}%` }}
                            className="w-full rounded-t-sm bg-red-600 transition-opacity group-hover:opacity-85"
                          />
                        )}
                        {day.injured > 0 && (
                          <div
                            style={{ height: `${Math.max(8, injuredH)}%` }}
                            className={`w-full bg-sky-600 transition-opacity group-hover:opacity-85 ${
                              day.fatal === 0 ? 'rounded-t-sm' : ''
                            }`}
                          />
                        )}
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                        {day.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Vehicle & Risk Factors */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                สัดส่วนยานพาหนะและปัจจัยเสี่ยงหลัก
              </h3>
              <div className="mt-4 space-y-3">
                {stats.vehicleBreakdown.slice(0, 5).map((item) => (
                  <div key={item.type}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {item.count} ราย ({item.pct}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        style={{ width: `${item.pct}%` }}
                        className="h-full rounded-full bg-sky-600 dark:bg-sky-500"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  พฤติกรรมเสี่ยงที่ตรวจพบ
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">ไม่สวมหมวกฯ</span>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {stats.noHelmetRisk} ราย
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">ไม่คาดเข็มขัดฯ</span>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {stats.noBeltRisk} ราย
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">เกี่ยวข้องแอลกอฮอล์</span>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {stats.alcoholRisk} ราย
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">ขับเร็วเกินกำหนด</span>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {stats.speedingRisk} ราย
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <CheckpointHeatmapPanel incidents={incidents} />

          {/* Real-time Incident Feed Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                รายการข้อมูลอุบัติเหตุล่าสุด (อัปเดตเรียลไทม์)
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {incidents.length} รายการ
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    <th className="px-4 py-3 font-medium">รหัสเคส</th>
                    <th className="px-4 py-3 font-medium">วัน-เวลา</th>
                    <th className="px-4 py-3 font-medium">พื้นที่ / จุดเกิดเหตุ</th>
                    <th className="px-4 py-3 font-medium">ยานพาหนะ</th>
                    <th className="px-4 py-3 font-medium">ความรุนแรง</th>
                    <th className="px-4 py-3 text-right font-medium">อายุ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {incidents.slice(0, 25).map((inc) => {
                    const fatal = isFatalSeverity(inc.severity);
                    return (
                      <tr
                        key={inc.id}
                        onClick={() => onSelectIncident(inc)}
                        className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <td className="px-4 py-3 font-mono font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                          {inc.caseCode}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap dark:text-slate-300">
                          {inc.incidentDate} · {inc.incidentTime}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                          <div className="max-w-xs truncate font-medium">{inc.locationDetail}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            อ.{inc.district} · จ.{inc.province} · {ROAD_TYPE_LABELS[inc.roadType]}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap dark:text-slate-300">
                          {VEHICLE_LABELS[inc.vehicleType]}
                        </td>
                        <td
                          className={`px-4 py-3 font-medium whitespace-nowrap ${
                            fatal
                              ? 'text-red-600 dark:text-red-400'
                              : inc.severity === 'severe'
                                ? 'text-amber-600 dark:text-amber-400'
                                : inc.severity === 'moderate'
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {SEVERITY_SHORT_LABELS[inc.severity]}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap dark:text-slate-200">
                          {inc.victimAge} ปี
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
