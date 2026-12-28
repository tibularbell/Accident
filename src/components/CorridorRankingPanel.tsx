import React, { useMemo } from 'react';
import { Route, X } from 'lucide-react';
import {
  type AccidentIncident,
  isFatalSeverity,
  ROAD_TYPE_LABELS,
} from '../types/accident';

interface CorridorRankingPanelProps {
  incidents: AccidentIncident[];
  highlightedIds: string[];
  onHighlightIds: (ids: string[]) => void;
}

interface CorridorStat {
  key: string;
  label: string;
  province: string;
  count: number;
  fatal: number;
  severe: number;
  score: number;
  dominantRisk: string;
  peakSlot: string;
  ids: string[];
}

function normalizeCorridorName(inc: AccidentIncident): { key: string; label: string } {
  const detail = (inc.locationDetail || '').replace(/\s+/g, ' ').trim();

  // Match Thai highway / rural road / street names
  const highwayMatch = detail.match(/(ทล\.?\s*\d{1,4})/);
  if (highwayMatch) {
    const code = highwayMatch[1].replace(/\s+/g, '').replace(/^ทล(?!\.)/, 'ทล.');
    return {
      key: `${inc.province}::${code}`,
      label: `ทางหลวง ${code}`,
    };
  }

  const ruralMatch = detail.match(/(ทช\.?\s*[ก-ฮ]{1,3}\.?\s*\d{1,4})/);
  if (ruralMatch) {
    const code = ruralMatch[1].replace(/\s+/g, ' ').trim();
    return {
      key: `${inc.province}::${code}`,
      label: `ทางหลวงชนบท ${code}`,
    };
  }

  const roadMatch = detail.match(/((?:ถนน|ถ\.)\s*[^\s,·()]{2,28})/);
  if (roadMatch) {
    const name = roadMatch[1].replace(/^ถ\.\s*/, 'ถนน').replace(/\s+/g, '');
    return {
      key: `${inc.province}::${name}`,
      label: name,
    };
  }

  const soiMatch = detail.match(/(ซอย\s*[^\s,·()]{1,20})/);
  if (soiMatch) {
    const name = soiMatch[1].replace(/\s+/g, '');
    return {
      key: `${inc.province}::${inc.district}::${name}`,
      label: `${name} (อ.${inc.district})`,
    };
  }

  const fallback = `อ.${inc.district || 'ไม่ระบุ'} (${ROAD_TYPE_LABELS[inc.roadType]})`;
  return {
    key: `${inc.province}::${inc.district}::${inc.roadType}`,
    label: fallback,
  };
}

function getTimeSlot(timeStr: string): string {
  const hour = Number.parseInt((timeStr || '').split(':')[0], 10);
  if (Number.isNaN(hour)) return 'ไม่ระบุ';
  if (hour >= 0 && hour < 6) return '00:00–05:59 น.';
  if (hour < 10) return '06:00–09:59 น.';
  if (hour < 16) return '10:00–15:59 น.';
  if (hour < 20) return '16:00–19:59 น.';
  return '20:00–23:59 น.';
}

function getDominantRisk(items: AccidentIncident[]): string {
  const counts: Record<string, number> = {
    ขับเร็วเกินกำหนด: 0,
    เมาสุรา: 0,
    ไม่สวมหมวกนิรภัย: 0,
    แสงสว่างน้อย: 0,
    ถนนเปียกหรือชำรุด: 0,
  };

  for (const inc of items) {
    if (inc.speedingSuspected) counts['ขับเร็วเกินกำหนด'] += 1;
    if (
      inc.alcoholSuspected === 'suspected' ||
      inc.alcoholSuspected === 'tested_over_limit'
    ) {
      counts['เมาสุรา'] += 1;
    }
    if (inc.vehicleType === 'motorcycle' && inc.helmetUsed === 'no') {
      counts['ไม่สวมหมวกนิรภัย'] += 1;
    }
    if (inc.lightingCondition === 'dark_night' || inc.lightingCondition === 'dusk_dawn') {
      counts['แสงสว่างน้อย'] += 1;
    }
    if (inc.surfaceCondition === 'wet' || inc.surfaceCondition === 'damaged') {
      counts['ถนนเปียกหรือชำรุด'] += 1;
    }
  }

  let bestLabel = 'ไม่พบปัจจัยเสี่ยงเฉพาะ';
  let bestCount = 0;
  for (const [label, cnt] of Object.entries(counts)) {
    if (cnt > bestCount) {
      bestCount = cnt;
      bestLabel = label;
    }
  }
  return bestCount > 0 ? bestLabel : 'ไม่พบปัจจัยเสี่ยงเฉพาะ';
}

export const CorridorRankingPanel: React.FC<CorridorRankingPanelProps> = ({
  incidents,
  highlightedIds,
  onHighlightIds,
}) => {
  const ranked = useMemo<CorridorStat[]>(() => {
    const groups = new Map<string, { label: string; province: string; items: AccidentIncident[] }>();

    for (const inc of incidents) {
      const { key, label } = normalizeCorridorName(inc);
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(inc);
      } else {
        groups.set(key, { label, province: inc.province, items: [inc] });
      }
    }

    const stats: CorridorStat[] = [];
    for (const [key, group] of groups.entries()) {
      const count = group.items.length;
      const fatal = group.items.filter((i) => isFatalSeverity(i.severity)).length;
      const severe = group.items.filter((i) => i.severity === 'severe').length;
      const score = fatal * 5 + severe * 2 + count;

      const slotCounts: Record<string, number> = {};
      for (const i of group.items) {
        const slot = getTimeSlot(i.incidentTime);
        slotCounts[slot] = (slotCounts[slot] || 0) + 1;
      }
      const peakSlot =
        Object.entries(slotCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'ไม่ระบุ';

      stats.push({
        key,
        label: group.label,
        province: group.province,
        count,
        fatal,
        severe,
        score,
        dominantRisk: getDominantRisk(group.items),
        peakSlot,
        ids: group.items.map((i) => i.id),
      });
    }

    return stats.sort((a, b) => b.score - a.score || b.count - a.count).slice(0, 10);
  }, [incidents]);

  const maxScore = ranked[0]?.score || 1;

  const isRowActive = (ids: string[]) =>
    ids.length > 0 &&
    highlightedIds.length === ids.length &&
    ids.every((id) => highlightedIds.includes(id));

  if (incidents.length === 0) return null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
            <Route className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              จัดอันดับสายทางเสี่ยงสูง (Top 10 Corridors)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              คำนวณคะแนนความเสี่ยงถ่วงน้ำหนัก (เสียชีวิต×5 + สาหัส×2 + รวมเหตุการณ์) คลิกแถวเพื่อเน้นหมุดบนแผนที่
            </p>
          </div>
        </div>
        {highlightedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onHighlightIds([])}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
            <span>ล้างการเน้น ({highlightedIds.length})</span>
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <th className="py-2 pr-2 font-medium w-10">อันดับ</th>
              <th className="py-2 px-2 font-medium">สายทาง / พื้นที่</th>
              <th className="py-2 px-2 font-medium text-right">รวมเคส</th>
              <th className="py-2 px-2 font-medium text-right">เสียชีวิต</th>
              <th className="py-2 px-2 font-medium text-right">สาหัส</th>
              <th className="py-2 px-2 font-medium">ปัจจัยเสี่ยงหลัก</th>
              <th className="py-2 px-2 font-medium">ช่วงเวลาเสี่ยง</th>
              <th className="py-2 pl-2 font-medium w-36 text-right">ดัชนีความเสี่ยง</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {ranked.map((row, idx) => {
              const active = isRowActive(row.ids);
              const barPct = Math.max(8, Math.round((row.score / maxScore) * 100));
              const scoreTone =
                row.fatal > 0
                  ? 'bg-red-600 dark:bg-red-500'
                  : row.severe > 0
                    ? 'bg-amber-500'
                    : 'bg-sky-600 dark:bg-sky-500';
              return (
                <tr
                  key={row.key}
                  onClick={() => onHighlightIds(active ? [] : row.ids)}
                  className={`cursor-pointer transition-colors ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/50'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <td className="py-2.5 pr-2 font-mono font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                    #{idx + 1}
                  </td>
                  <td className="py-2.5 px-2">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {row.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      จ.{row.province}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {row.count}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                    {row.fatal}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                    {row.severe}
                  </td>
                  <td className="py-2.5 px-2 text-slate-700 dark:text-slate-300">
                    {row.dominantRisk}
                  </td>
                  <td className="py-2.5 px-2 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                    {row.peakSlot}
                  </td>
                  <td className="py-2.5 pl-2">
                    <div className="flex items-center justify-end gap-2">
                      <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${scoreTone}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <span className="w-7 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {row.score}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
