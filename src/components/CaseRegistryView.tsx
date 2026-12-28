import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Download, GitMerge, Plus, Search, ShieldCheck, Upload } from 'lucide-react';
import {
  type AccidentIncident,
  ALCOHOL_LABELS,
  type CustomFieldDefinition,
  FOLLOW_UP_STAGE_LABELS,
  isFatalSeverity,
  OUTCOME_LABELS,
  ROAD_TYPE_LABELS,
  SAFETY_EQUIP_LABELS,
  SEVERITY_SHORT_LABELS,
  VEHICLE_LABELS,
} from '../types/accident';
import { analyzeDatasetQuality } from '../services/dataQualityService';
import { findDuplicateClusters } from '../services/duplicateDetection';
import { type AgencyReportFormat } from '../services/reportExportService';

interface CaseRegistryViewProps {
  incidents: AccidentIncident[];
  customFields: CustomFieldDefinition[];
  loading: boolean;
  searchQuery: string;
  onSearchChange: (v: string) => void;
  severityFilter: string;
  onSeverityFilterChange: (v: string) => void;
  onSelectIncident: (inc: AccidentIncident) => void;
  onCreateNew: () => void;
  onExportCsv: (format?: AgencyReportFormat) => void;
  onOpenCsvImport?: () => void;
  onOpenMerge?: (items: AccidentIncident[]) => void;
}

export const CaseRegistryView: React.FC<CaseRegistryViewProps> = ({
  incidents,
  customFields,
  loading,
  searchQuery,
  onSearchChange,
  severityFilter,
  onSeverityFilterChange,
  onSelectIncident,
  onCreateNew,
  onExportCsv,
  onOpenCsvImport,
  onOpenMerge,
}) => {
  const [sortAsc, setSortAsc] = useState(false);
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const qualityReport = useMemo(() => analyzeDatasetQuality(incidents), [incidents]);
  const duplicateClusters = useMemo(() => findDuplicateClusters(incidents), [incidents]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const sorted = useMemo(() => {
    const base = incompleteOnly
      ? incidents.filter((inc) => (qualityReport.resultsById[inc.id]?.score ?? 100) < 80)
      : incidents;
    const copy = [...base];
    copy.sort((a, b) => {
      const cmp = `${a.incidentDate} ${a.incidentTime}`.localeCompare(
        `${b.incidentDate} ${b.incidentTime}`
      );
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [incidents, sortAsc, incompleteOnly, qualityReport]);

  const activeCustomCols = useMemo(
    () => customFields.filter((f) => f.enabled).slice(0, 4),
    [customFields]
  );

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of incidents) {
      if (item.crashGroupId) {
        counts[item.crashGroupId] = (counts[item.crashGroupId] || 0) + 1;
      }
    }
    return counts;
  }, [incidents]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="ค้นหาเลขเคส, จังหวัด, อำเภอ, ถนน..."
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={severityFilter}
            onChange={(e) => onSeverityFilterChange(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">ความรุนแรงทั้งหมด</option>
            <option value="fatal">เฉพาะเสียชีวิต</option>
            <option value="severe">เฉพาะบาดเจ็บสาหัส</option>
            <option value="moderate">เฉพาะปานกลาง</option>
            <option value="minor">เฉพาะเล็กน้อย</option>
          </select>

          <button
            type="button"
            onClick={() => setSortAsc((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            <span>{sortAsc ? 'เก่าสุดก่อน' : 'ล่าสุดก่อน'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenCsvImport && (
            <button
              type="button"
              onClick={onOpenCsvImport}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-100 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>นำเข้า CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onExportCsv('rsoc_standard')}
            disabled={sorted.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span>ศปถ. CSV ({sorted.length})</span>
          </button>
          <button
            type="button"
            onClick={() => onExportCsv('hospital_is')}
            disabled={sorted.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
          >
            <Download className="h-3.5 w-3.5" />
            <span>รพ. IS</span>
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <Plus className="h-4 w-4" />
            <span>เพิ่มเคส</span>
          </button>
        </div>
      </div>

      {/* Compact Data Quality Strip */}
      {!loading && incidents.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
              <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              คะแนนความสมบูรณ์เฉลี่ย:{' '}
              <span
                className={`font-mono font-bold tabular-nums ${
                  qualityReport.averageScore >= 90
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : qualityReport.averageScore >= 70
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
                }`}
              >
                {qualityReport.averageScore}/100
              </span>
            </span>
            <span className="text-slate-400">|</span>
            <span className="text-slate-600 dark:text-slate-300">
              ขาดข้อมูลหลายจุด (<span className="font-mono tabular-nums">&lt;70</span>):{' '}
              <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                {qualityReport.poorCount}
              </span>{' '}
              เคส
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIncompleteOnly((v) => !v)}
            className={`min-h-[32px] rounded-lg border px-3 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              incompleteOnly
                ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-300'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
            }`}
          >
            {incompleteOnly ? 'แสดงทั้งหมด' : 'กรองเฉพาะเคสไม่สมบูรณ์ (<80)'}
          </button>
        </div>
      )}

      {/* Duplicate Merge Action Strip */}
      {!loading && onOpenMerge && (duplicateClusters.length > 0 || selectedIds.length >= 2) && (
        <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/25">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
              <GitMerge className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <span>
                {duplicateClusters.length > 0
                  ? `ตรวจพบคู่เคสที่อาจซ้ำข้ามหน่วยงาน ${duplicateClusters.length} กลุ่ม`
                  : 'เทียบข้อมูลเคสที่เลือกไว้แบบเคียงข้าง'}
              </span>
            </div>
            {selectedIds.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  const items = selectedIds
                    .map((id) => incidents.find((i) => i.id === id))
                    .filter((x): x is AccidentIncident => Boolean(x));
                  if (items.length >= 2) {
                    onOpenMerge(items);
                    setSelectedIds([]);
                  }
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-[11px] font-semibold text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
              >
                <GitMerge className="h-3.5 w-3.5" />
                <span>เทียบและรวมเคสที่เลือก ({selectedIds.length})</span>
              </button>
            )}
          </div>

          {duplicateClusters.length > 0 && (
            <div className="grid gap-2 md:grid-cols-2">
              {duplicateClusters.slice(0, 4).map((cl) => (
                <div
                  key={cl.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-amber-200/80 bg-white px-3 py-2 dark:border-amber-900/50 dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {cl.incidents.map((i) => i.caseCode).join(' ↔ ')}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {cl.reasons.join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenMerge(cl.incidents)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                  >
                    <GitMerge className="h-3 w-3" />
                    <span>เทียบและรวม</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <p className="p-6 text-sm text-slate-500">กำลังโหลดทะเบียนข้อมูล...</p>
        ) : sorted.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              ไม่พบรายการเคสอุบัติเหตุที่ตรงกับเงื่อนไข
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  {onOpenMerge && (
                    <th className="w-10 px-3 py-3 text-center font-medium" title="เลือก 2-3 เคสเพื่อเทียบและรวม">
                      รวม
                    </th>
                  )}
                  <th className="px-4 py-3 font-medium">รหัสเคส</th>
                  <th className="px-4 py-3 font-medium">วัน-เวลา</th>
                  <th className="px-4 py-3 font-medium">จังหวัด / สถานที่</th>
                  <th className="px-4 py-3 font-medium">ถนน</th>
                  <th className="px-4 py-3 font-medium">ยานพาหนะ</th>
                  <th className="px-4 py-3 font-medium">หมวก / สุรา</th>
                  <th className="px-4 py-3 font-medium">ความรุนแรง / รพ.</th>
                  <th className="px-4 py-3 font-medium">คุณภาพ</th>
                  {activeCustomCols.map((f) => (
                    <th key={f.id} className="px-4 py-3 font-medium">
                      {f.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sorted.map((inc) => {
                  const fatal = isFatalSeverity(inc.severity);
                  const isChecked = selectedIds.includes(inc.id);
                  return (
                    <tr
                      key={inc.id}
                      onClick={() => onSelectIncident(inc)}
                      className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                        isChecked ? 'bg-sky-50/50 dark:bg-sky-950/30' : ''
                      }`}
                    >
                      {onOpenMerge && (
                        <td
                          className="px-3 py-3 text-center"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelect(inc.id);
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            aria-label={`เลือกเคส ${inc.caseCode} เพื่อเทียบและรวม`}
                            className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 font-mono font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                        <div>{inc.caseCode}</div>
                        {inc.crashGroupId && (
                          <div className="mt-0.5 text-[10px] font-normal text-sky-700 dark:text-sky-400">
                            กลุ่ม {inc.crashGroupId} ({groupCounts[inc.crashGroupId] || 1} ราย)
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap dark:text-slate-300">
                        {inc.incidentDate} · {inc.incidentTime}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          จ.{inc.province} · อ.{inc.district}
                        </div>
                        <div className="max-w-[220px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {inc.locationDetail}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap dark:text-slate-300">
                        {ROAD_TYPE_LABELS[inc.roadType]}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap dark:text-slate-300">
                        {VEHICLE_LABELS[inc.vehicleType]}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600 whitespace-nowrap dark:text-slate-300">
                        <div>หมวก: {SAFETY_EQUIP_LABELS[inc.helmetUsed]}</div>
                        <div>สุรา: {ALCOHOL_LABELS[inc.alcoholSuspected]}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div
                          className={`font-medium ${
                            fatal
                              ? 'text-red-600 dark:text-red-400'
                              : inc.severity === 'severe'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {SEVERITY_SHORT_LABELS[inc.severity]}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {OUTCOME_LABELS[inc.hospitalOutcome]}
                        </div>
                        {inc.followUpStage && inc.followUpStage !== 'none' && (
                          <div className="text-[10px] text-sky-700 dark:text-sky-400">
                            {FOLLOW_UP_STAGE_LABELS[inc.followUpStage]}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {(() => {
                          const q = qualityReport.resultsById[inc.id];
                          if (!q) return '-';
                          return (
                            <div
                              title={[...q.logicWarnings, ...q.missingFields].join(' · ') || 'ข้อมูลครบถ้วน'}
                              className={`font-mono font-semibold tabular-nums ${
                                q.score >= 90
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : q.score >= 70
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {q.score}%
                            </div>
                          );
                        })()}
                      </td>
                      {activeCustomCols.map((f) => {
                        const val = inc.customValues?.[f.fieldKey];
                        return (
                          <td
                            key={f.id}
                            className="px-4 py-3 text-slate-600 whitespace-nowrap dark:text-slate-300"
                          >
                            {typeof val === 'boolean'
                              ? val
                                ? 'ใช่'
                                : 'ไม่'
                              : val !== undefined && val !== ''
                                ? String(val)
                                : '-'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
