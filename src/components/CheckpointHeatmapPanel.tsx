import React, { useMemo, useState } from 'react';
import { Clock, ShieldAlert } from 'lucide-react';
import { type AccidentIncident, isFatalSeverity } from '../types/accident';

interface CheckpointHeatmapPanelProps {
  incidents: AccidentIncident[];
}

const DAY_LABELS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const DAY_FULL_LABELS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const TIME_BLOCKS = [
  { key: 0, label: '00–03', range: '00:00–03:59 น.' },
  { key: 1, label: '04–07', range: '04:00–07:59 น.' },
  { key: 2, label: '08–11', range: '08:00–11:59 น.' },
  { key: 3, label: '12–15', range: '12:00–15:59 น.' },
  { key: 4, label: '16–19', range: '16:00–19:59 น.' },
  { key: 5, label: '20–23', range: '20:00–23:59 น.' },
];

interface CellStat {
  dayIdx: number;
  blockIdx: number;
  total: number;
  fatal: number;
  severe: number;
  alcohol: number;
  speeding: number;
  noHelmet: number;
  districtCounts: Record<string, number>;
}

function getHeatClass(total: number, maxTotal: number, fatal: number): string {
  if (total === 0) return 'bg-slate-50 text-slate-300 dark:bg-slate-950/60 dark:text-slate-700';
  const ratio = maxTotal > 0 ? total / maxTotal : 0;
  if (fatal > 0 || ratio >= 0.75) {
    return 'bg-red-600 text-white dark:bg-red-600 dark:text-white';
  }
  if (ratio >= 0.5) {
    return 'bg-amber-500 text-white dark:bg-amber-500 dark:text-slate-950';
  }
  if (ratio >= 0.25) {
    return 'bg-sky-500 text-white dark:bg-sky-500 dark:text-white';
  }
  return 'bg-sky-100 text-sky-900 dark:bg-sky-950/70 dark:text-sky-200';
}

function getDominantRisk(cell: CellStat): string {
  const candidates: Array<{ label: string; count: number }> = [
    { label: 'เมาแล้วขับ', count: cell.alcohol },
    { label: 'ขับรถเร็ว', count: cell.speeding },
    { label: 'ไม่สวมหมวกฯ', count: cell.noHelmet },
  ].sort((a, b) => b.count - a.count);
  return candidates[0].count > 0 ? candidates[0].label : 'ตรวจวินัยจราจรทั่วไป';
}

function getTopDistrict(cell: CellStat): string {
  const entries = Object.entries(cell.districtCounts).sort((a, b) => b[1] - a[1]);
  return entries[0]?.[0] || '-';
}

export const CheckpointHeatmapPanel: React.FC<CheckpointHeatmapPanelProps> = ({ incidents }) => {
  const [selectedCell, setSelectedCell] = useState<{ dayIdx: number; blockIdx: number } | null>(null);

  const { grid, maxTotal, topSlots } = useMemo(() => {
    const matrix: CellStat[][] = Array.from({ length: 7 }, (_, dayIdx) =>
      Array.from({ length: 6 }, (_, blockIdx) => ({
        dayIdx,
        blockIdx,
        total: 0,
        fatal: 0,
        severe: 0,
        alcohol: 0,
        speeding: 0,
        noHelmet: 0,
        districtCounts: {},
      }))
    );

    let peak = 0;

    for (const inc of incidents) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(inc.incidentDate)) continue;
      const d = new Date(`${inc.incidentDate}T12:00:00`);
      const dayIdx = d.getDay();
      if (!Number.isFinite(dayIdx) || dayIdx < 0 || dayIdx > 6) continue;

      const hr = Number((inc.incidentTime || '12:00').split(':')[0]);
      const safeHr = Number.isFinite(hr) ? Math.max(0, Math.min(23, hr)) : 12;
      const blockIdx = Math.floor(safeHr / 4);

      const cell = matrix[dayIdx][blockIdx];
      cell.total += 1;
      if (isFatalSeverity(inc.severity)) cell.fatal += 1;
      if (inc.severity === 'severe') cell.severe += 1;
      if (inc.alcoholSuspected === 'suspected' || inc.alcoholSuspected === 'tested_over_limit') {
        cell.alcohol += 1;
      }
      if (inc.speedingSuspected) cell.speeding += 1;
      if (inc.vehicleType === 'motorcycle' && inc.helmetUsed === 'no') cell.noHelmet += 1;

      const distKey = inc.district ? `อ.${inc.district}` : `จ.${inc.province}`;
      cell.districtCounts[distKey] = (cell.districtCounts[distKey] || 0) + 1;

      if (cell.total > peak) peak = cell.total;
    }

    const flat = matrix
      .flat()
      .filter((c) => c.total > 0)
      .sort((a, b) => {
        const scoreA = a.total + a.fatal * 2 + a.severe;
        const scoreB = b.total + b.fatal * 2 + b.severe;
        return scoreB - scoreA;
      })
      .slice(0, 3);

    return { grid: matrix, maxTotal: peak, topSlots: flat };
  }, [incidents]);

  const activeCell = selectedCell ? grid[selectedCell.dayIdx][selectedCell.blockIdx] : null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Clock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>แผนผังช่วงเวลาและวันเสี่ยงสูง (สำหรับจัดกำลังจุดสกัด/ตั้งด่าน)</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            คลิกที่ช่องเพื่อดูพื้นที่และพฤติกรรมเสี่ยงเด่นประจำช่วงเวลา (สีแดง = มีผู้เสียชีวิตหรือหนาแน่นสูงสุด)
          </p>
        </div>

        <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-sky-100 dark:bg-sky-950" /> น้อย
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-sky-500" /> ปานกลาง
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" /> สูง
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-red-600" /> วิกฤต/เสียชีวิต
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        {/* 7x6 Heatmap Matrix */}
        <div className="overflow-x-auto lg:col-span-8">
          <table className="w-full min-w-[460px] border-separate border-spacing-1 text-center text-xs">
            <thead>
              <tr>
                <th className="w-12 px-1 py-1 text-left text-[11px] font-medium text-slate-500">
                  วัน / เวลา
                </th>
                {TIME_BLOCKS.map((blk) => (
                  <th key={blk.key} className="px-1 py-1 font-mono text-[11px] font-medium text-slate-500">
                    {blk.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAY_LABELS.map((dayLabel, dayIdx) => (
                <tr key={dayLabel}>
                  <th className="px-1 py-1 text-left text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {dayLabel}
                  </th>
                  {TIME_BLOCKS.map((blk) => {
                    const cell = grid[dayIdx][blk.key];
                    const isSelected =
                      selectedCell?.dayIdx === dayIdx && selectedCell?.blockIdx === blk.key;
                    return (
                      <td key={blk.key}>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedCell(isSelected ? null : { dayIdx, blockIdx: blk.key })
                          }
                          title={`วัน${DAY_FULL_LABELS[dayIdx]} ${blk.range}: ${cell.total} เคส (เสียชีวิต ${cell.fatal})`}
                          className={`flex h-9 w-full flex-col items-center justify-center rounded-md font-mono text-xs font-semibold tabular-nums transition-transform hover:scale-[1.03] ${getHeatClass(
                            cell.total,
                            maxTotal,
                            cell.fatal
                          )} ${isSelected ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white' : ''}`}
                        >
                          <span>{cell.total > 0 ? cell.total : '·'}</span>
                          {cell.fatal > 0 && (
                            <span className="text-[9px] leading-none opacity-90">
                              ตาย {cell.fatal}
                            </span>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Recommended Checkpoint Slots + Selected Cell Detail */}
        <div className="flex flex-col gap-3 lg:col-span-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <ShieldAlert className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
              <span>3 ช่วงเวลาแนะนำตั้งจุดสกัดเร่งด่วน</span>
            </p>
            {topSlots.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">ยังไม่มีข้อมูลเพียงพอ</p>
            ) : (
              <ul className="mt-2 space-y-2 text-xs">
                {topSlots.map((slot, idx) => (
                  <li
                    key={`${slot.dayIdx}-${slot.blockIdx}`}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {idx + 1}. วัน{DAY_FULL_LABELS[slot.dayIdx]} {TIME_BLOCKS[slot.blockIdx].label} น.
                      </span>
                      <span className="font-mono text-[11px] font-bold tabular-nums text-red-600 dark:text-red-400">
                        {slot.total} เคส
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      พื้นที่: {getTopDistrict(slot)} · เน้น{getDominantRisk(slot)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {activeCell && activeCell.total > 0 && (
            <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs dark:border-sky-900/60 dark:bg-sky-950/30">
              <p className="font-semibold text-sky-900 dark:text-sky-200">
                รายละเอียดวัน{DAY_FULL_LABELS[activeCell.dayIdx]} {TIME_BLOCKS[activeCell.blockIdx].range}
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                <span>รวม: <strong className="font-mono">{activeCell.total}</strong> เคส</span>
                <span>เสียชีวิต: <strong className="font-mono text-red-600 dark:text-red-400">{activeCell.fatal}</strong> ราย</span>
                <span>สาหัส: <strong className="font-mono">{activeCell.severe}</strong> ราย</span>
                <span>สุรา: <strong className="font-mono">{activeCell.alcohol}</strong> ราย</span>
                <span>ขับเร็ว: <strong className="font-mono">{activeCell.speeding}</strong> ราย</span>
                <span>ไม่สวมหมวก: <strong className="font-mono">{activeCell.noHelmet}</strong> ราย</span>
              </div>
              <p className="mt-1.5 text-[11px] text-sky-800 dark:text-sky-300">
                พื้นที่เกิดเหตุบ่อยสุด: {getTopDistrict(activeCell)}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
