import type { AccidentIncident } from '../types/accident';

export interface DuplicateMatch {
  incident: AccidentIncident;
  distanceMeters: number;
  timeDiffMinutes: number;
  ageDiff: number;
  reasons: string[];
  matchLevel: 'high' | 'possible';
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function parseDateTimeMs(dateStr: string, timeStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const safeTime = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '12:00';
  const d = new Date(`${dateStr}T${safeTime}:00`);
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Checks a draft incident against existing incidents to warn about potential
 * duplicate entries across Police, EMS 1669, and Hospital trauma databases.
 */
export function findPotentialDuplicates(
  draft: {
    incidentDate: string;
    incidentTime: string;
    lat: number;
    lng: number;
    victimAge: number;
    province: string;
    district: string;
    vehicleType: string;
  },
  existingIncidents: AccidentIncident[],
  excludeId?: string
): DuplicateMatch[] {
  const draftMs = parseDateTimeMs(draft.incidentDate, draft.incidentTime);
  if (draftMs === null) return [];

  const matches: DuplicateMatch[] = [];

  for (const inc of existingIncidents) {
    if (excludeId && inc.id === excludeId) continue;

    const incMs = parseDateTimeMs(inc.incidentDate, inc.incidentTime);
    if (incMs === null) continue;

    const timeDiffMinutes = Math.round(Math.abs(draftMs - incMs) / 60000);
    if (timeDiffMinutes > 180) continue; // outside 3-hour window

    const distanceMeters = haversineMeters(draft.lat, draft.lng, inc.lat, inc.lng);
    if (distanceMeters > 500) continue; // outside 500m radius

    const ageDiff = Math.abs(draft.victimAge - inc.victimAge);
    const reasons: string[] = [];

    reasons.push(`ห่างกัน ${distanceMeters} ม.`);
    reasons.push(`เวลาต่างกัน ${timeDiffMinutes} นาที`);

    if (ageDiff <= 3) {
      reasons.push(ageDiff === 0 ? `อายุตรงกัน (${inc.victimAge} ปี)` : `อายุใกล้เคียง (±${ageDiff} ปี)`);
    }
    if (draft.vehicleType === inc.vehicleType) {
      reasons.push('ยานพาหนะชนิดเดียวกัน');
    }

    const isHigh = distanceMeters <= 250 && timeDiffMinutes <= 60 && ageDiff <= 2;
    const isPossible = distanceMeters <= 500 && timeDiffMinutes <= 180 && (ageDiff <= 5 || draft.vehicleType === inc.vehicleType);

    if (isHigh || isPossible) {
      matches.push({
        incident: inc,
        distanceMeters,
        timeDiffMinutes,
        ageDiff,
        reasons,
        matchLevel: isHigh ? 'high' : 'possible',
      });
    }
  }

  return matches
    .sort((a, b) => {
      if (a.matchLevel !== b.matchLevel) return a.matchLevel === 'high' ? -1 : 1;
      return a.distanceMeters + a.timeDiffMinutes * 5 - (b.distanceMeters + b.timeDiffMinutes * 5);
    })
    .slice(0, 3);
}

export interface DuplicateCluster {
  id: string;
  incidents: AccidentIncident[];
  reasons: string[];
  matchLevel: 'high' | 'possible';
}

function normRef(val?: string): string {
  return (val || '').trim().toUpperCase();
}

/**
 * Scans incidents to find candidate duplicate clusters across Police, EMS 1669,
 * and Hospital trauma records (matching by shared reference codes or close GPS/time/age).
 */
export function findDuplicateClusters(incidents: AccidentIncident[]): DuplicateCluster[] {
  const n = incidents.length;
  if (n < 2) return [];

  const parent = incidents.map((_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const pairReasons = new Map<string, string[]>();
  const pairLevel = new Map<string, 'high' | 'possible'>();

  const recordEdge = (i: number, j: number, reasons: string[], level: 'high' | 'possible') => {
    union(i, j);
    const root = String(find(i));
    const existing = pairReasons.get(root) || [];
    for (const r of reasons) {
      if (!existing.includes(r)) existing.push(r);
    }
    pairReasons.set(root, existing.slice(0, 4));
    if (level === 'high' || !pairLevel.has(root)) {
      pairLevel.set(root, level);
    }
  };

  for (let i = 0; i < n; i++) {
    const a = incidents[i];
    const aMs = parseDateTimeMs(a.incidentDate, a.incidentTime);
    const aEms = normRef(a.emsRefCode);
    const aPol = normRef(a.policeCaseNo);
    const aHn = normRef(a.hospitalHn);

    for (let j = i + 1; j < n; j++) {
      const b = incidents[j];

      // 1) Shared agency reference code => high confidence duplicate
      const sharedRef: string[] = [];
      if (aEms && aEms === normRef(b.emsRefCode)) sharedRef.push('รหัส 1669 ตรงกัน');
      if (aPol && aPol === normRef(b.policeCaseNo)) sharedRef.push('เลขคดีตรงกัน');
      if (aHn && aHn === normRef(b.hospitalHn)) sharedRef.push('HN ตรงกัน');

      if (sharedRef.length > 0) {
        recordEdge(i, j, sharedRef, 'high');
        continue;
      }

      // Skip pairs already explicitly grouped as different co-victims (same crashGroupId, different age/role)
      if (
        a.crashGroupId &&
        b.crashGroupId &&
        a.crashGroupId === b.crashGroupId &&
        (Math.abs(a.victimAge - b.victimAge) > 2 || a.victimRole !== b.victimRole)
      ) {
        continue;
      }

      // 2) Spatial + temporal + age/vehicle match
      if (aMs === null) continue;
      const bMs = parseDateTimeMs(b.incidentDate, b.incidentTime);
      if (bMs === null) continue;

      const timeDiffMinutes = Math.round(Math.abs(aMs - bMs) / 60000);
      if (timeDiffMinutes > 120) continue;

      const distanceMeters = haversineMeters(a.lat, a.lng, b.lat, b.lng);
      if (distanceMeters > 400) continue;

      const ageDiff = Math.abs(a.victimAge - b.victimAge);
      const isHigh = distanceMeters <= 200 && timeDiffMinutes <= 45 && ageDiff <= 2;
      const isPossible =
        distanceMeters <= 400 &&
        timeDiffMinutes <= 120 &&
        ageDiff <= 3 &&
        a.vehicleType === b.vehicleType;

      if (isHigh || isPossible) {
        const reasons = [`ห่าง ${distanceMeters} ม.`, `เวลาต่าง ${timeDiffMinutes} นาที`];
        if (ageDiff <= 2) reasons.push(`อายุใกล้เคียง (±${ageDiff} ปี)`);
        if (a.vehicleType === b.vehicleType) reasons.push('ยานพาหนะชนิดเดียวกัน');
        recordEdge(i, j, reasons, isHigh ? 'high' : 'possible');
      }
    }
  }

  const groups = new Map<number, AccidentIncident[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const list = groups.get(r) || [];
    list.push(incidents[i]);
    groups.set(r, list);
  }

  const clusters: DuplicateCluster[] = [];
  for (const [root, items] of groups.entries()) {
    if (items.length < 2) continue;
    const key = String(root);
    clusters.push({
      id: `cluster_${items.map((x) => x.id).slice(0, 3).join('_')}`,
      incidents: items.slice(0, 3),
      reasons: pairReasons.get(key) || ['ข้อมูลใกล้เคียงกัน'],
      matchLevel: pairLevel.get(key) || 'possible',
    });
  }

  return clusters.sort((a, b) => {
    if (a.matchLevel !== b.matchLevel) return a.matchLevel === 'high' ? -1 : 1;
    return b.incidents.length - a.incidents.length;
  });
}

