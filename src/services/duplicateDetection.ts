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
