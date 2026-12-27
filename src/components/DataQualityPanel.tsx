import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { analyzeDatasetQuality } from '../services/dataQualityService';
import type { AccidentIncident } from '../types/accident';

interface DataQualityPanelProps {
  incidents: AccidentIncident[];
  onSelectIncident?: (inc: AccidentIncident) => void;
}

export const DataQualityPanel: React.FC<DataQualityPanelProps> = ({
  incidents,
  onSelectIncident,
}) => {
  const report = useMemo(() => analyzeDatasetQuality(incidents), [incidents]);

  const gradeLabel =
    report.averageScore >= 90
      ? 'ดีเยี่ยม พร้อมส่งรายงาน ศปถ.'
      : report.averageScore >= 70
        ? 'ปานกลาง ควรเติมข้อมูลที่ขาดก่อนส่งออก'
        : 'ต้องปรับปรุงเร่งด่วน ข้อมูลสำคัญขาดหลายจุด';

  const scoreColor =
    report.averageScore >= 90
      ? 'text-emerald-700 dark:text-emerald-400'
      : report.averageScore >= 70
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-red-700 dark:text-red-400';

  return (
    <div className="space-y-5">
      {/* Top KPI Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">คะแนนความสมบูรณ์เฉลี่ย</p>
          <p className={`mt-1 font-mono text-3xl font-bold tabular-nums ${scoreColor}`}>
            {report.averageScore}
            <span className="text-base font-normal text-slate-400">/100</span>
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            {gradeLabel}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-emerald-700 dark:text-emerald-400">เคสคุณภาพดีเยี่ยม (≥90)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {report.excellentCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {report.totalCases > 0 ? Math.round((report.excellentCount / report.totalCases) * 100) : 0}% ของทั้งหมด
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-amber-700 dark:text-amber-400">ควรเติมข้อมูล (70–89)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {report.fairCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {report.totalCases > 0 ? Math.round((report.fairCount / report.totalCases) * 100) : 0}% ของทั้งหมด
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-red-700 dark:text-red-400">ข้อมูลขาดหลายจุด (&lt;70)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-700 dark:text-red-400">
            {report.poorCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {report.totalCases > 0 ? Math.round((report.poorCount / report.totalCases) * 100) : 0}% ของทั้งหมด
          </p>
        </div>
      </div>

      {/* Dimension breakdown + Top Issues */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>คะแนนความครบถ้วนแยกตามหมวดมาตรฐาน 27 มิ.ย. 65</span>
          </h3>
          <div className="mt-4 space-y-3">
            {report.dimensionAverages.map((dim) => {
              const barColor =
                dim.scorePct >= 90
                  ? 'bg-emerald-500'
                  : dim.scorePct >= 70
                    ? 'bg-amber-500'
                    : 'bg-red-500';
              return (
                <div key={dim.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {dim.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {dim.avgPoints}/{dim.maxPoints} ({dim.scorePct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.min(100, Math.max(0, dim.scorePct))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>ประเด็นข้อมูลขาด / ไม่สอดคล้องที่พบบ่อยที่สุด</span>
          </h3>
          {report.topIssues.length === 0 ? (
            <div className="mt-6 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              <span>ข้อมูลทุกหมวดครบถ้วนและสอดคล้องตามเกณฑ์มาตรฐาน</span>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {report.topIssues.map((issue) => (
                <li key={issue.label} className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-slate-700 dark:text-slate-200">{issue.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-amber-700 whitespace-nowrap dark:text-amber-400">
                    {issue.count} เคส ({issue.pct}%)
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Lowest Scoring Cases Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            รายการเคสที่ควรตรวจสอบแก้ไขก่อนส่งรายงาน ({report.lowestCases.length} รายการแรก)
          </h3>
        </div>
        {report.lowestCases.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">
            ไม่พบเคสที่คะแนนความสมบูรณ์ต่ำกว่า 90
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <th className="px-4 py-2.5 font-medium">รหัสเคส</th>
                  <th className="px-4 py-2.5 font-medium">คะแนน</th>
                  <th className="px-4 py-2.5 font-medium">พื้นที่</th>
                  <th className="px-4 py-2.5 font-medium">ข้อมูลที่ขาด / ข้อสังเกต</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.lowestCases.map(({ incident, result }) => (
                  <tr
                    key={incident.id}
                    onClick={() => onSelectIncident?.(incident)}
                    className={onSelectIncident ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60' : ''}
                  >
                    <td className="px-4 py-2.5 font-mono font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                      {incident.caseCode}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          result.score < 70
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {result.score}/100
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap dark:text-slate-300">
                      จ.{incident.province} · อ.{incident.district}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {[...result.logicWarnings, ...result.missingFields].join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
