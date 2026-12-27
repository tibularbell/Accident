import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Link2,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { bulkImportIncidents } from '../services/accidentService';
import {
  buildCsvImportPreview,
  type CsvImportSummary,
  downloadImportTemplateCsv,
  type ImportRowAction,
  type ImportSourceAgency,
} from '../services/csvImportService';
import {
  type AccidentIncident,
  SEVERITY_SHORT_LABELS,
  type UserProfile,
  VEHICLE_LABELS,
} from '../types/accident';

interface CsvImportModalProps {
  isOpen: boolean;
  existingIncidents: AccidentIncident[];
  currentUser: UserProfile;
  scopedProvince?: string;
  onClose: () => void;
  onImported: (msg: string) => void;
}

const SOURCE_LABELS: Record<ImportSourceAgency, string> = {
  rsoc_standard: 'มาตรฐาน ศปถ. (27 มิ.ย. 65)',
  hospital_is: 'ข้อมูล รพ. / IS Trauma',
  ems_1669: 'ข้อมูลกู้ชีพ EMS 1669',
  police: 'ข้อมูลสถานีตำรวจ',
};

type PreviewFilter = 'all' | 'ready' | 'duplicate' | 'error';

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  existingIncidents,
  currentUser,
  scopedProvince,
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [summary, setSummary] = useState<CsvImportSummary | null>(null);
  const [rowActions, setRowActions] = useState<Record<number, ImportRowAction>>({});
  const [filterMode, setFilterMode] = useState<PreviewFilter>('all');
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleRows = useMemo(() => {
    if (!summary) return [];
    return summary.rows.filter((r) => {
      if (filterMode === 'ready') return r.validationErrors.length === 0 && !r.outOfProvinceScope && r.duplicates.length === 0 && !r.batchDuplicateOfRow;
      if (filterMode === 'duplicate') return r.duplicates.length > 0 || Boolean(r.batchDuplicateOfRow);
      if (filterMode === 'error') return r.validationErrors.length > 0 || r.outOfProvinceScope;
      return true;
    });
  }, [summary, filterMode]);

  const selectedImportCounts = useMemo(() => {
    if (!summary) return { create: 0, link: 0, skip: 0 };
    let create = 0;
    let link = 0;
    let skip = 0;
    for (const r of summary.rows) {
      const act = rowActions[r.rowIndex] ?? r.action;
      if (r.validationErrors.length > 0 || r.outOfProvinceScope || act === 'skip') skip += 1;
      else if (act === 'link_group' && r.linkCrashGroupId) link += 1;
      else create += 1;
    }
    return { create, link, skip };
  }, [summary, rowActions]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const parsed = buildCsvImportPreview(
        text,
        existingIncidents,
        currentUser.agency,
        scopedProvince
      );
      if (parsed.totalRows === 0) {
        setErrorMsg('ไม่พบแถวข้อมูลในไฟล์ CSV กรุณาตรวจสอบหัวตารางและการเข้ารหัส UTF-8');
        setSummary(null);
        return;
      }
      setSummary(parsed);
      const initialActions: Record<number, ImportRowAction> = {};
      for (const r of parsed.rows) {
        initialActions[r.rowIndex] = r.action;
      }
      setRowActions(initialActions);
      setFilterMode('all');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ CSV ได้');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleApplyBulkSkipDuplicates = () => {
    if (!summary) return;
    const next = { ...rowActions };
    for (const r of summary.rows) {
      if (r.duplicates.length > 0 || r.batchDuplicateOfRow) {
        next[r.rowIndex] = 'skip';
      }
    }
    setRowActions(next);
  };

  const handleConfirmImport = async () => {
    if (!summary || importing) return;
    const draftsToImport = summary.rows
      .filter((r) => {
        if (r.validationErrors.length > 0 || r.outOfProvinceScope) return false;
        const act = rowActions[r.rowIndex] ?? r.action;
        return act !== 'skip';
      })
      .map((r) => {
        const act = rowActions[r.rowIndex] ?? r.action;
        if (act === 'link_group' && r.linkCrashGroupId) {
          return {
            ...r.draft,
            crashGroupId: r.linkCrashGroupId,
          };
        }
        return r.draft;
      });

    if (draftsToImport.length === 0) {
      setErrorMsg('ยังไม่มีรายการที่เลือกสำหรับนำเข้า');
      return;
    }

    setImporting(true);
    setErrorMsg(null);
    try {
      const count = await bulkImportIncidents(
        draftsToImport,
        currentUser,
        SOURCE_LABELS[summary.detectedSource]
      );
      onImported(`นำเข้าข้อมูลจาก CSV สำเร็จ ${count} รายการ (${SOURCE_LABELS[summary.detectedSource]})`);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างนำเข้าข้อมูล');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="นำเข้าข้อมูลอุบัติเหตุจากไฟล์ CSV"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <FileSpreadsheet className="h-5 w-5 text-sky-600 dark:text-sky-400" />
              <span>นำเข้าไฟล์ CSV หลายรายการ (3 ฐานหลัก: ตำรวจ / กู้ชีพ 1669 / รพ.)</span>
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              ตรวจจับเคสซ้ำอัตโนมัติจากรหัสเคส พิกัด GPS เวลา และอายุ ก่อนบันทึกเข้าสู่ระบบ (สูงสุด 100 รายการต่อครั้ง)
              {scopedProvince ? ` · จำกัดขอบเขตเฉพาะ จ.${scopedProvince}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Upload + Template bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950/60">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {fileName ? `ไฟล์ที่เลือก: ${fileName}` : 'เลือกไฟล์ CSV (UTF-8) จากระบบตำรวจ กู้ชีพ 1669 หรือโรงพยาบาล'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                รองรับหัวตารางภาษาไทย/อังกฤษมาตรฐาน ศปถ. (27 มิ.ย. 2565) และ รพ. (IS/Trauma) โดยอัตโนมัติ
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadImportTemplateCsv(scopedProvince || 'เชียงใหม่')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                <span>ดาวน์โหลดไฟล์ตัวอย่าง</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>เลือกไฟล์ CSV</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {summary && (
            <>
              {/* Stats & filter strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-[11px] text-slate-500">ทั้งหมดในไฟล์</p>
                  <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {summary.totalRows}
                  </p>
                  <p className="text-[10px] text-sky-700 dark:text-sky-400">
                    {SOURCE_LABELS[summary.detectedSource]}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">พร้อมนำเข้า</p>
                  <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {summary.readyCount}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="text-[11px] text-amber-800 dark:text-amber-400">สงสัยเคสซ้ำ</p>
                  <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
                    {summary.duplicateCount}
                  </p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/60 p-3 dark:border-red-900/50 dark:bg-red-950/30">
                  <p className="text-[11px] text-red-700 dark:text-red-400">ข้อผิดพลาด/นอกเขต</p>
                  <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-red-700 dark:text-red-300">
                    {summary.errorCount + summary.blockedScopeCount}
                  </p>
                </div>
              </div>

              {/* Filter controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {(
                    [
                      ['all', `ทั้งหมด (${summary.totalRows})`],
                      ['ready', 'เฉพาะปกติ'],
                      ['duplicate', `สงสัยซ้ำ (${summary.duplicateCount})`],
                      ['error', `ผิดพลาด/นอกเขต (${summary.errorCount + summary.blockedScopeCount})`],
                    ] as Array<[PreviewFilter, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFilterMode(id)}
                      className={`min-h-[34px] rounded-lg border px-3 font-medium transition-colors whitespace-nowrap shrink-0 ${
                        filterMode === id
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-sky-600 dark:bg-sky-600'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {summary.duplicateCount > 0 && (
                  <button
                    type="button"
                    onClick={handleApplyBulkSkipDuplicates}
                    className="min-h-[34px] rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap shrink-0 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                  >
                    ข้ามแถวที่สงสัยซ้ำทั้งหมด
                  </button>
                )}
              </div>

              {/* Preview Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                      <th className="px-3 py-2.5 font-medium">#</th>
                      <th className="px-3 py-2.5 font-medium">รหัสเคส / วันเวลา</th>
                      <th className="px-3 py-2.5 font-medium">พื้นที่ / ยานพาหนะ</th>
                      <th className="px-3 py-2.5 font-medium">ผลการตรวจสอบ</th>
                      <th className="px-3 py-2.5 font-medium">การดำเนินการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {visibleRows.map((row) => {
                      const hasError = row.validationErrors.length > 0 || row.outOfProvinceScope;
                      const dup = row.duplicates[0];
                      const currentAct = rowActions[row.rowIndex] ?? row.action;

                      return (
                        <tr key={row.rowIndex} className={hasError ? 'bg-red-50/40 dark:bg-red-950/15' : dup ? 'bg-amber-50/30 dark:bg-amber-950/15' : ''}>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-slate-500">
                            {row.rowIndex}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                              {row.draft.caseCode}
                            </div>
                            <div className="font-mono text-[11px] tabular-nums text-slate-500">
                              {row.draft.incidentDate} · {row.draft.incidentTime}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              จ.{row.draft.province} · อ.{row.draft.district}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {VEHICLE_LABELS[row.draft.vehicleType]} · {SEVERITY_SHORT_LABELS[row.draft.severity]} · อายุ {row.draft.victimAge || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            {row.validationErrors.length > 0 ? (
                              <div className="text-red-700 dark:text-red-400">
                                {row.validationErrors.join(', ')}
                              </div>
                            ) : row.outOfProvinceScope ? (
                              <div className="text-red-700 dark:text-red-400">
                                นอกขอบเขตสิทธิ์ จ.{scopedProvince}
                              </div>
                            ) : dup ? (
                              <div className="space-y-0.5 text-amber-800 dark:text-amber-300">
                                <div className="flex items-center gap-1 font-medium">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    {dup.matchLevel === 'high' ? 'คล้ายสูงกับ' : 'อาจซ้ำกับ'} {dup.incident.caseCode}
                                  </span>
                                </div>
                                <div className="text-[11px] text-amber-700/90 dark:text-amber-400/90">
                                  {dup.reasons.join(' · ')}
                                </div>
                              </div>
                            ) : row.batchDuplicateOfRow ? (
                              <div className="text-amber-800 dark:text-amber-300">
                                ซ้ำกับแถวที่ {row.batchDuplicateOfRow} ในไฟล์เดียวกัน
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                พร้อมนำเข้า
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {hasError ? (
                              <span className="text-[11px] text-slate-400">ข้ามอัตโนมัติ</span>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <select
                                  value={currentAct}
                                  onChange={(e) =>
                                    setRowActions((prev) => ({
                                      ...prev,
                                      [row.rowIndex]: e.target.value as ImportRowAction,
                                    }))
                                  }
                                  aria-label={`เลือกการดำเนินการแถวที่ ${row.rowIndex}`}
                                  className="min-h-[32px] rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                                >
                                  <option value="import">นำเข้าเป็นเคสใหม่</option>
                                  {row.linkCrashGroupId && (
                                    <option value="link_group">เชื่อมกลุ่มผู้ร่วมคัน ({row.linkCrashGroupId})</option>
                                  )}
                                  <option value="skip">ข้ามรายการนี้</option>
                                </select>
                                {currentAct === 'link_group' && row.linkCrashGroupId && (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-sky-700 dark:text-sky-400">
                                    <Link2 className="h-3 w-3" />
                                    รวมกลุ่ม {row.linkCrashGroupId}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {summary ? (
              <>
                นำเข้าใหม่ <span className="font-mono font-semibold tabular-nums">{selectedImportCounts.create}</span> · เชื่อมร่วมคัน{' '}
                <span className="font-mono font-semibold tabular-nums">{selectedImportCounts.link}</span> · ข้าม{' '}
                <span className="font-mono font-semibold tabular-nums">{selectedImportCounts.skip}</span>
              </>
            ) : (
              'อัปโหลดไฟล์ CSV เพื่อตรวจสอบก่อนบันทึกจริง'
            )}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={
                !summary ||
                importing ||
                selectedImportCounts.create + selectedImportCounts.link === 0
              }
              onClick={() => void handleConfirmImport()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {importing
                  ? 'กำลังนำเข้า...'
                  : `ยืนยันนำเข้า ${selectedImportCounts.create + selectedImportCounts.link} รายการ`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
