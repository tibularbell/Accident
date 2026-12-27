import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  HardHat,
  Layers,
  Loader2,
  MapPin,
  ShieldAlert,
  Siren,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  analyzeMapHotspots,
  buildSpatialHotspots,
  type HotspotAiAnalysis,
  type SpatialHotspotCluster,
} from '../services/hotspotAiService';
import type { AccidentIncident, HotspotActionPriority } from '../types/accident';

export interface HotspotActionPrefill {
  title: string;
  areaLabel: string;
  province: string;
  locationDetail: string;
  behaviorDriver: string;
  responsibleUnit: string;
  priority: HotspotActionPriority;
}

interface MapHotspotAnalyzerProps {
  incidents: AccidentIncident[];
  spotTriggerIncident: AccidentIncident | null;
  onClearSpotTrigger?: () => void;
  onHighlightIncidentIds?: (ids: string[]) => void;
  onSendToActionBoard?: (prefill: HotspotActionPrefill) => void;
}

function getRiskLevelClass(level: 'วิกฤต' | 'สูง' | 'เฝ้าระวัง'): string {
  if (level === 'วิกฤต') {
    return 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300';
  }
  if (level === 'สูง') {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-300';
}

export const MapHotspotAnalyzer: React.FC<MapHotspotAnalyzerProps> = ({
  incidents,
  spotTriggerIncident,
  onClearSpotTrigger,
  onHighlightIncidentIds,
  onSendToActionBoard,
}) => {
  const clusters = useMemo(() => buildSpatialHotspots(incidents), [incidents]);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<HotspotAiAnalysis | null>(null);
  const [analyzedScopeLabel, setAnalyzedScopeLabel] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const selectedCluster = useMemo(
    () => clusters.find((c) => c.clusterId === selectedClusterId) || null,
    [clusters, selectedClusterId]
  );

  // Clear stale selection if filters remove the cluster
  useEffect(() => {
    if (selectedClusterId && !clusters.some((c) => c.clusterId === selectedClusterId)) {
      setSelectedClusterId(null);
      onHighlightIncidentIds?.([]);
    }
  }, [clusters, selectedClusterId, onHighlightIncidentIds]);

  const runAnalysis = useCallback(
    async (focusMode: 'single_spot' | 'all_hotspots', targetCluster?: SpatialHotspotCluster) => {
      if (clusters.length === 0) return;

      const chosenClusters =
        focusMode === 'single_spot' && targetCluster ? [targetCluster] : clusters.slice(0, 6);
      const scopeLabel =
        focusMode === 'single_spot' && targetCluster
          ? `${targetCluster.areaLabel}${
              targetCluster.sampleLocations[0] ? ` (${targetCluster.sampleLocations[0]})` : ''
            }`
          : `ภาพรวมจุดเสี่ยง ${chosenClusters.length} พื้นที่ (รวม ${incidents.length} เคสบนแผนที่)`;

      if (targetCluster) {
        setSelectedClusterId(targetCluster.clusterId);
        onHighlightIncidentIds?.(targetCluster.incidentIds);
      } else {
        setSelectedClusterId(null);
        const topIds = chosenClusters.flatMap((c) => c.incidentIds);
        onHighlightIncidentIds?.(topIds);
      }

      setLoading(true);
      setError(null);
      try {
        const result = await analyzeMapHotspots({
          scopeLabel,
          focusMode,
          totalMapCases: incidents.length,
          clusters: chosenClusters,
        });
        setAnalysis(result);
        setAnalyzedScopeLabel(scopeLabel);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์จุดเสี่ยงบนแผนที่ได้');
      } finally {
        setLoading(false);
      }
    },
    [clusters, incidents.length, onHighlightIncidentIds]
  );

  // React to "วิเคราะห์จุดเสี่ยงบริเวณนี้ด้วย AI" from a map pin popup
  useEffect(() => {
    if (!spotTriggerIncident) return;
    const matched = clusters.find((c) => c.incidentIds.includes(spotTriggerIncident.id));
    if (matched) {
      void runAnalysis('single_spot', matched);
      setTimeout(() => {
        panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
    onClearSpotTrigger?.();
  }, [spotTriggerIncident, clusters, runAnalysis, onClearSpotTrigger]);

  const handleSelectClusterCard = (cluster: SpatialHotspotCluster) => {
    if (selectedClusterId === cluster.clusterId) {
      setSelectedClusterId(null);
      onHighlightIncidentIds?.([]);
    } else {
      setSelectedClusterId(cluster.clusterId);
      onHighlightIncidentIds?.(cluster.incidentIds);
    }
  };

  return (
    <section
      ref={panelRef}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 lg:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/60 dark:text-sky-300">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              โมดูลวิเคราะห์จุดเสี่ยงและพฤติกรรมเฉพาะพื้นที่ด้วย AI
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              จัดกลุ่มจุดเกิดเหตุเชิงพื้นที่อัตโนมัติ (เฉพาะสถิติพฤติกรรมและกายภาพถนน ไม่ส่งข้อมูลส่วนบุคคล) เพื่อสรุปมาตรการป้องกันเฉพาะจุด
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedCluster && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void runAnalysis('single_spot', selectedCluster)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900/60"
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>วิเคราะห์เฉพาะ {selectedCluster.areaLabel}</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading || clusters.length === 0}
            onClick={() => void runAnalysis('all_hotspots')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{loading ? 'กำลังวิเคราะห์จุดเสี่ยง...' : 'วิเคราะห์ภาพรวมจุดเสี่ยงทั้งหมด'}</span>
          </button>
        </div>
      </div>

      {clusters.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          ไม่พบข้อมูลจุดเกิดเหตุในตัวกรองปัจจุบันสำหรับจัดกลุ่มจุดเสี่ยง
        </div>
      ) : (
        <>
          {/* Spatial Hotspot Cluster Cards */}
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Layers className="h-3.5 w-3.5 text-slate-500" />
                <span>
                  จุดเสี่ยงจัดอันดับตามดัชนีความรุนแรง (แสดงสูงสุด 6 อันดับแรกจาก {clusters.length} กลุ่มพื้นที่)
                </span>
              </div>
              {selectedClusterId && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClusterId(null);
                    onHighlightIncidentIds?.([]);
                  }}
                  className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  ล้างการเน้นพิกัดบนแผนที่
                </button>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {clusters.slice(0, 6).map((cluster, idx) => {
                const isSelected = selectedClusterId === cluster.clusterId;
                const behaviorTags: string[] = [];
                if (cluster.motoNoHelmetCount > 0) {
                  behaviorTags.push(`ไม่สวมหมวก จยย. ${cluster.motoNoHelmetCount}`);
                }
                if (cluster.alcoholCount > 0) {
                  behaviorTags.push(`สงสัยดื่มสุรา ${cluster.alcoholCount}`);
                }
                if (cluster.speedingCount > 0) {
                  behaviorTags.push(`ขับเร็วเกินกำหนด ${cluster.speedingCount}`);
                }
                if (cluster.darkOrDuskCount > 0) {
                  behaviorTags.push(`มืด/แสงน้อย ${cluster.darkOrDuskCount}`);
                }
                if (cluster.wetOrDamagedCount > 0) {
                  behaviorTags.push(`ผิวทางเปียก/ชำรุด ${cluster.wetOrDamagedCount}`);
                }

                return (
                  <div
                    key={cluster.clusterId}
                    onClick={() => handleSelectClusterCard(cluster)}
                    className={`cursor-pointer rounded-lg border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-sky-500 bg-sky-50/60 dark:border-sky-500 dark:bg-sky-950/30'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-900 font-mono text-[11px] font-semibold text-white dark:bg-slate-700">
                            {idx + 1}
                          </span>
                          <h4 className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {cluster.areaLabel}
                          </h4>
                        </div>
                        <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {cluster.sampleLocations[0] || `${cluster.dominantRoadType} (${cluster.dominantRoadGeometry})`}
                        </p>
                      </div>
                      <span className="shrink-0 rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                        ดัชนี {cluster.riskScore}
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-y border-slate-200/80 py-2 text-center dark:border-slate-800">
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">ทั้งหมด</p>
                        <p className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {cluster.totalCases} เคส
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">เสียชีวิต</p>
                        <p className="text-xs font-semibold tabular-nums text-red-600 dark:text-red-400">
                          {cluster.fatalCount} ราย
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">สาหัส</p>
                        <p className="text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                          {cluster.severeCount} ราย
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                      <p className="truncate">
                        <span className="text-slate-400">พบบ่อย:</span> {cluster.peakTimeWindow} ·{' '}
                        {cluster.dominantCollisionType}
                      </p>
                      {behaviorTags.length > 0 && (
                        <p className="line-clamp-1 text-slate-700 dark:text-slate-200">
                          <span className="text-slate-400">พฤติกรรม:</span> {behaviorTags.join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] tabular-nums text-slate-400">
                        {cluster.centerLat.toFixed(4)}, {cluster.centerLng.toFixed(4)}
                      </span>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={(e) => {
                          e.stopPropagation();
                          void runAnalysis('single_spot', cluster);
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        วิเคราะห์จุดนี้
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* AI Analysis Output */}
          {analysis && (
            <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-400">
                    ผลการวิเคราะห์จุดเสี่ยงและข้อเสนอแนะเชิงพื้นที่
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    ขอบเขต: {analyzedScopeLabel}
                  </p>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  อัปเดต {new Date(analysis.generatedAtIso).toLocaleString('th-TH')}
                </span>
              </div>

              {/* Overview Card */}
              <div className="rounded-lg border border-sky-200/80 bg-sky-50/50 p-3.5 dark:border-sky-900/60 dark:bg-sky-950/30">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  ภาพรวมบริบทความเสี่ยงของพื้นที่
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {analysis.areaOverview}
                </p>
              </div>

              {/* Dominant Area Behaviors */}
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span>พฤติกรรมเสี่ยงเฉพาะจุดที่ตรวจพบจากสถิติพื้นที่</span>
                </h4>
                <div className="grid gap-3 md:grid-cols-3">
                  {analysis.dominantBehaviors.map((item, idx) => (
                    <div
                      key={`${item.behaviorLabel}-${idx}`}
                      className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.behaviorLabel}
                        </p>
                        <span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
                          {item.prevalenceStat}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.riskMechanism}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3-Pillar Site-Specific Recommendations */}
              <div className="grid gap-3 lg:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Wrench className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <span>วิศวกรรมจราจรและกายภาพถนนเฉพาะจุด</span>
                  </h4>
                  <ul className="mt-2.5 space-y-2">
                    {analysis.siteSpecificEngineeringMeasures.map((m, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <HardHat className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span>กวดขันวินัยและมาตรการชุมชนเฉพาะพฤติกรรม</span>
                  </h4>
                  <ul className="mt-2.5 space-y-2">
                    {analysis.enforcementAndCommunityMeasures.map((m, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Siren className="h-4 w-4 text-red-600 dark:text-red-400" />
                    <span>จัดจุดจอดกู้ชีพ 1669 และช่วงเวลาเฝ้าระวัง</span>
                  </h4>
                  <ul className="mt-2.5 space-y-2">
                    {analysis.emsAndResponseMeasures.map((m, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Action Plan Table */}
              <div>
                <h4 className="mb-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  แผนปฏิบัติการป้องกันอุบัติเหตุรายจุดเสี่ยง (สำหรับ ศปถ. อำเภอ/จังหวัด)
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                      <tr className="border-b border-slate-200 dark:border-slate-800">
                        <th className="px-3 py-2.5 font-semibold">จุดเสี่ยง / พื้นที่</th>
                        <th className="px-3 py-2.5 font-semibold">ระดับ</th>
                        <th className="px-3 py-2.5 font-semibold">พฤติกรรมเสี่ยงหลัก</th>
                        <th className="px-3 py-2.5 font-semibold">มาตรการป้องกันเฉพาะจุด</th>
                        <th className="px-3 py-2.5 font-semibold">หน่วยงานหลัก</th>
                        {onSendToActionBoard && (
                          <th className="px-3 py-2.5 text-right font-semibold">ติดตามงาน</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {analysis.hotspotActionPlan.map((row, idx) => (
                        <tr key={idx} className="bg-white dark:bg-slate-900">
                          <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            {row.locationName}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${getRiskLevelClass(
                                row.riskLevel
                              )}`}
                            >
                              {row.riskLevel}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                            {row.keyBehaviorDriver}
                          </td>
                          <td className="px-3 py-2.5 leading-relaxed text-slate-700 dark:text-slate-200">
                            {row.recommendedIntervention}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                            {row.responsibleUnit}
                          </td>
                          {onSendToActionBoard && (
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  const matchedCluster =
                                    selectedCluster ||
                                    clusters.find(
                                      (c) =>
                                        row.locationName.includes(c.district) ||
                                        row.locationName.includes(c.province)
                                    ) ||
                                    clusters[0];
                                  onSendToActionBoard({
                                    title: row.recommendedIntervention.slice(0, 140),
                                    areaLabel: matchedCluster?.areaLabel || row.locationName,
                                    province: matchedCluster?.province || 'กรุงเทพมหานคร',
                                    locationDetail: row.locationName.slice(0, 220),
                                    behaviorDriver: row.keyBehaviorDriver.slice(0, 180),
                                    responsibleUnit: row.responsibleUnit.slice(0, 140),
                                    priority:
                                      row.riskLevel === 'วิกฤต'
                                        ? 'critical'
                                        : row.riskLevel === 'สูง'
                                          ? 'high'
                                          : 'normal',
                                  });
                                }}
                                className="rounded border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                              >
                                + ส่งเข้ากระดาน
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
