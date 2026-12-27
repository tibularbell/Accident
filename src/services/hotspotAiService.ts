import { auth } from '../firebase';
import {
  type AccidentIncident,
  COLLISION_LABELS,
  isFatalSeverity,
  ROAD_GEOMETRY_LABELS,
  ROAD_TYPE_LABELS,
} from '../types/accident';

export interface SpatialHotspotCluster {
  clusterId: string;
  areaLabel: string;
  province: string;
  district: string;
  sampleLocations: string[];
  centerLat: number;
  centerLng: number;
  totalCases: number;
  fatalCount: number;
  severeCount: number;
  riskScore: number;
  alcoholCount: number;
  speedingCount: number;
  motoCount: number;
  motoNoHelmetCount: number;
  carNoBeltCount: number;
  pedestrianCount: number;
  darkOrDuskCount: number;
  wetOrDamagedCount: number;
  emsDispatchedCount: number;
  peakTimeWindow: string;
  dominantRoadType: string;
  dominantRoadGeometry: string;
  dominantCollisionType: string;
  incidentIds: string[];
}

export interface HotspotBehaviorItem {
  behaviorLabel: string;
  prevalenceStat: string;
  riskMechanism: string;
}

export interface HotspotActionItem {
  locationName: string;
  riskLevel: 'วิกฤต' | 'สูง' | 'เฝ้าระวัง';
  keyBehaviorDriver: string;
  recommendedIntervention: string;
  responsibleUnit: string;
}

export interface HotspotAiAnalysis {
  areaOverview: string;
  dominantBehaviors: HotspotBehaviorItem[];
  siteSpecificEngineeringMeasures: string[];
  enforcementAndCommunityMeasures: string[];
  emsAndResponseMeasures: string[];
  hotspotActionPlan: HotspotActionItem[];
  generatedAtIso: string;
  modelUsed?: string;
}

function getMostFrequent(counts: Record<string, number>, fallback: string): string {
  let bestKey = fallback;
  let bestVal = -1;
  for (const [k, v] of Object.entries(counts)) {
    if (v > bestVal) {
      bestVal = v;
      bestKey = k;
    }
  }
  return bestKey;
}

function getTimeBucket(timeStr: string): string {
  const hr = Number((timeStr || '12:00').split(':')[0]);
  if (hr >= 0 && hr < 6) return '00:00–05:59 น. (กลางดึก-เช้ามืด)';
  if (hr >= 6 && hr < 12) return '06:00–11:59 น. (ช่วงเช้า)';
  if (hr >= 12 && hr < 18) return '12:00–17:59 น. (ช่วงบ่าย)';
  return '18:00–23:59 น. (ช่วงค่ำ-กลางคืน)';
}

export function buildSpatialHotspots(incidents: AccidentIncident[]): SpatialHotspotCluster[] {
  const groups = new Map<string, AccidentIncident[]>();

  for (const inc of incidents) {
    // Spatial bucket ~3km grid + province/district grouping so nearby crashes cluster together
    const latBucket = Math.round(inc.lat / 0.03) * 0.03;
    const lngBucket = Math.round(inc.lng / 0.03) * 0.03;
    const key = `${inc.province}_${inc.district}_${latBucket.toFixed(2)}_${lngBucket.toFixed(2)}`;
    const list = groups.get(key);
    if (list) {
      list.push(inc);
    } else {
      groups.set(key, [inc]);
    }
  }

  const clusters: SpatialHotspotCluster[] = [];

  for (const [key, items] of groups.entries()) {
    const first = items[0];
    const totalCases = items.length;
    let fatalCount = 0;
    let severeCount = 0;
    let alcoholCount = 0;
    let speedingCount = 0;
    let motoCount = 0;
    let motoNoHelmetCount = 0;
    let carNoBeltCount = 0;
    let pedestrianCount = 0;
    let darkOrDuskCount = 0;
    let wetOrDamagedCount = 0;
    let emsDispatchedCount = 0;
    let latSum = 0;
    let lngSum = 0;

    const timeCounts: Record<string, number> = {};
    const roadTypeCounts: Record<string, number> = {};
    const roadGeomCounts: Record<string, number> = {};
    const collisionCounts: Record<string, number> = {};
    const locationsSet = new Set<string>();

    for (const inc of items) {
      latSum += inc.lat;
      lngSum += inc.lng;
      if (inc.locationDetail) locationsSet.add(inc.locationDetail);

      if (isFatalSeverity(inc.severity)) fatalCount += 1;
      else if (inc.severity === 'severe') severeCount += 1;

      if (inc.alcoholSuspected === 'suspected' || inc.alcoholSuspected === 'tested_over_limit') {
        alcoholCount += 1;
      }
      if (inc.speedingSuspected) speedingCount += 1;
      if (inc.vehicleType === 'motorcycle') {
        motoCount += 1;
        if (inc.helmetUsed === 'no') motoNoHelmetCount += 1;
      }
      if (
        (inc.vehicleType === 'sedan' ||
          inc.vehicleType === 'pickup' ||
          inc.vehicleType === 'van_bus') &&
        inc.seatbeltUsed === 'no'
      ) {
        carNoBeltCount += 1;
      }
      if (inc.victimRole === 'pedestrian' || inc.vehicleType === 'pedestrian_none') {
        pedestrianCount += 1;
      }
      if (inc.lightingCondition === 'dark_night' || inc.lightingCondition === 'dusk_dawn') {
        darkOrDuskCount += 1;
      }
      if (inc.surfaceCondition === 'wet' || inc.surfaceCondition === 'damaged') {
        wetOrDamagedCount += 1;
      }
      if (inc.ems1669Dispatched) emsDispatchedCount += 1;

      const tb = getTimeBucket(inc.incidentTime);
      timeCounts[tb] = (timeCounts[tb] || 0) + 1;

      const rt = ROAD_TYPE_LABELS[inc.roadType] || inc.roadType;
      roadTypeCounts[rt] = (roadTypeCounts[rt] || 0) + 1;

      const rg = ROAD_GEOMETRY_LABELS[inc.roadGeometry] || inc.roadGeometry;
      roadGeomCounts[rg] = (roadGeomCounts[rg] || 0) + 1;

      const col = COLLISION_LABELS[inc.collisionType] || inc.collisionType;
      collisionCounts[col] = (collisionCounts[col] || 0) + 1;
    }

    const riskScore = fatalCount * 5 + severeCount * 3 + totalCases;

    clusters.push({
      clusterId: key,
      areaLabel: `อ.${first.district} จ.${first.province}`,
      province: first.province,
      district: first.district,
      sampleLocations: Array.from(locationsSet).slice(0, 3),
      centerLat: Number((latSum / totalCases).toFixed(6)),
      centerLng: Number((lngSum / totalCases).toFixed(6)),
      totalCases,
      fatalCount,
      severeCount,
      riskScore,
      alcoholCount,
      speedingCount,
      motoCount,
      motoNoHelmetCount,
      carNoBeltCount,
      pedestrianCount,
      darkOrDuskCount,
      wetOrDamagedCount,
      emsDispatchedCount,
      peakTimeWindow: getMostFrequent(timeCounts, '18:00–23:59 น.'),
      dominantRoadType: getMostFrequent(roadTypeCounts, 'ถนนในเขตเมือง'),
      dominantRoadGeometry: getMostFrequent(roadGeomCounts, 'ทางตรง'),
      dominantCollisionType: getMostFrequent(collisionCounts, 'พลิกคว่ำ'),
      incidentIds: items.map((i) => i.id),
    });
  }

  return clusters.sort((a, b) => b.riskScore - a.riskScore);
}

export async function analyzeMapHotspots(params: {
  scopeLabel: string;
  focusMode: 'single_spot' | 'all_hotspots';
  totalMapCases: number;
  clusters: SpatialHotspotCluster[];
}): Promise<HotspotAiAnalysis> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งานการวิเคราะห์จุดเสี่ยงด้วย AI');
  }

  const idToken = await user.getIdToken();
  const response = await fetch('/api/hotspot-analysis', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      scopeLabel: params.scopeLabel,
      focusMode: params.focusMode,
      totalMapCases: params.totalMapCases,
      clusters: params.clusters.slice(0, 8).map((c) => ({
        areaLabel: c.areaLabel,
        sampleLocations: c.sampleLocations,
        centerLat: c.centerLat,
        centerLng: c.centerLng,
        totalCases: c.totalCases,
        fatalCount: c.fatalCount,
        severeCount: c.severeCount,
        alcoholCount: c.alcoholCount,
        speedingCount: c.speedingCount,
        motoCount: c.motoCount,
        motoNoHelmetCount: c.motoNoHelmetCount,
        carNoBeltCount: c.carNoBeltCount,
        pedestrianCount: c.pedestrianCount,
        darkOrDuskCount: c.darkOrDuskCount,
        wetOrDamagedCount: c.wetOrDamagedCount,
        emsDispatchedCount: c.emsDispatchedCount,
        peakTimeWindow: c.peakTimeWindow,
        dominantRoadType: c.dominantRoadType,
        dominantRoadGeometry: c.dominantRoadGeometry,
        dominantCollisionType: c.dominantCollisionType,
      })),
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<HotspotAiAnalysis> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || `ไม่สามารถวิเคราะห์จุดเสี่ยงได้ (HTTP ${response.status})`);
  }

  if (!data.areaOverview || !Array.isArray(data.hotspotActionPlan)) {
    throw new Error('รูปแบบผลลัพธ์จากระบบ AI ไม่สมบูรณ์ กรุณาลองใหม่อีกครั้ง');
  }

  return data as HotspotAiAnalysis;
}
