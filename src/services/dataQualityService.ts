import {
  type AccidentIncident,
  isFatalSeverity,
} from '../types/accident';
import { getFollowUpAlertStatus } from '../components/FollowUpQueueView';

export type QualityGrade = 'excellent' | 'fair' | 'poor';

export interface IncidentQualityResult {
  incidentId: string;
  caseCode: string;
  score: number; // 0..100
  grade: QualityGrade;
  missingFields: string[];
  logicWarnings: string[];
  dimensions: {
    location: number; // 0..20
    victim: number; // 0..20
    vehicle: number; // 0..15
    safetyRisk: number; // 0..25
    outcomeFollowUp: number; // 0..20
  };
}

export interface AggregateQualityReport {
  totalCases: number;
  averageScore: number;
  excellentCount: number; // >= 90
  fairCount: number; // 70..89
  poorCount: number; // < 70
  dimensionAverages: Array<{
    key: string;
    label: string;
    scorePct: number;
    maxPoints: number;
    avgPoints: number;
  }>;
  topIssues: Array<{
    label: string;
    count: number;
    pct: number;
  }>;
  resultsById: Record<string, IncidentQualityResult>;
  lowestCases: Array<{
    incident: AccidentIncident;
    result: IncidentQualityResult;
  }>;
}

function isValidThailandCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 5.5 &&
    lat <= 20.6 &&
    lng >= 97.2 &&
    lng <= 105.7
  );
}

/**
 * Deterministic data completeness & logical consistency audit aligned with the
 * Thai Road Safety Center (ศปถ.) 27 มิ.ย. 2565 reporting standard.
 */
export function evaluateIncidentQuality(incident: AccidentIncident): IncidentQualityResult {
  const missingFields: string[] = [];
  const logicWarnings: string[] = [];

  // 1. Location & Coordinates (20 pts)
  let location = 0;
  if (incident.province?.trim() && incident.district?.trim()) location += 6;
  else missingFields.push('จังหวัด/อำเภอ');

  if (incident.subdistrict?.trim()) location += 4;
  else missingFields.push('ตำบล');

  if (incident.locationDetail?.trim() && incident.locationDetail.trim() !== 'ไม่ระบุจุดเกิดเหตุ') {
    location += 4;
  } else {
    missingFields.push('รายละเอียดจุดเกิดเหตุ');
  }

  if (isValidThailandCoord(incident.lat, incident.lng)) location += 6;
  else logicWarnings.push('พิกัด GPS อยู่นอกขอบเขตประเทศไทย');

  // 2. Victim profile (20 pts)
  let victim = 0;
  if (incident.victimAge > 0 && incident.victimAge <= 120) victim += 7;
  else missingFields.push('อายุผู้ประสบเหตุ');

  if (incident.victimGender !== 'unknown') victim += 5;
  else missingFields.push('เพศผู้ประสบเหตุ');

  if (incident.victimRole) victim += 4;
  if (incident.victimNationality?.trim()) victim += 4;
  else missingFields.push('สัญชาติ');

  // 3. Vehicle & collision (15 pts)
  let vehicle = 0;
  if (incident.vehicleType && incident.vehicleType !== 'other') vehicle += 5;
  else missingFields.push('ประเภทยานพาหนะ');

  if (incident.counterpartyVehicle && incident.counterpartyVehicle !== 'other') vehicle += 5;
  else missingFields.push('คู่กรณี');

  if (incident.collisionType && incident.collisionType !== 'other') vehicle += 5;
  else missingFields.push('ลักษณะการชน');

  // 4. Safety equipment & risk behavior (25 pts)
  let safetyRisk = 0;
  if (incident.vehicleType === 'motorcycle' || incident.vehicleType === 'bicycle') {
    if (incident.helmetUsed === 'yes' || incident.helmetUsed === 'no') safetyRisk += 10;
    else missingFields.push('สถานะสวมหมวกนิรภัย');

    if (incident.seatbeltUsed === 'yes') {
      logicWarnings.push('รถจักรยานยนต์/จักรยานระบุคาดเข็มขัดนิรภัย');
    }
    safetyRisk += 5; // seatbelt N/A credit
  } else if (
    incident.vehicleType === 'sedan' ||
    incident.vehicleType === 'pickup' ||
    incident.vehicleType === 'van_bus' ||
    incident.vehicleType === 'truck'
  ) {
    if (incident.seatbeltUsed === 'yes' || incident.seatbeltUsed === 'no') safetyRisk += 10;
    else missingFields.push('สถานะคาดเข็มขัดนิรภัย');
    safetyRisk += 5; // helmet N/A credit
  } else {
    safetyRisk += 15;
  }

  if (incident.alcoholSuspected !== 'unknown') safetyRisk += 10;
  else missingFields.push('สถานะแอลกอฮอล์');

  // 5. Hospital outcome & 30-day follow-up (20 pts)
  let outcomeFollowUp = 0;
  if (incident.hospitalOutcome !== 'unknown') outcomeFollowUp += 12;
  else missingFields.push('ผลการรักษา รพ.');

  const fatal = isFatalSeverity(incident.severity);
  if (fatal && incident.hospitalOutcome !== 'deceased' && incident.hospitalOutcome !== 'unknown') {
    logicWarnings.push('ความรุนแรงระบุเสียชีวิตแต่ผล รพ. ไม่ตรงกัน');
  }
  if (!fatal && incident.hospitalOutcome === 'deceased') {
    logicWarnings.push('ผล รพ. ระบุเสียชีวิตแต่ระดับความรุนแรงยังไม่เป็นเสียชีวิต');
  }

  const followStatus = getFollowUpAlertStatus(incident);
  if (followStatus === 'due7' || followStatus === 'due30') {
    missingFields.push(followStatus === 'due30' ? 'ค้างติดตามผล 30 วัน' : 'ค้างติดตามผล 7 วัน');
  } else {
    outcomeFollowUp += 8;
  }

  // Slight penalty for logical inconsistencies
  const rawScore =
    location + victim + vehicle + safetyRisk + outcomeFollowUp - logicWarnings.length * 5;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const grade: QualityGrade = score >= 90 ? 'excellent' : score >= 70 ? 'fair' : 'poor';

  return {
    incidentId: incident.id,
    caseCode: incident.caseCode,
    score,
    grade,
    missingFields,
    logicWarnings,
    dimensions: {
      location,
      victim,
      vehicle,
      safetyRisk,
      outcomeFollowUp,
    },
  };
}

export function analyzeDatasetQuality(incidents: AccidentIncident[]): AggregateQualityReport {
  const resultsById: Record<string, IncidentQualityResult> = {};
  const issueCounts: Record<string, number> = {};

  let totalScore = 0;
  let excellentCount = 0;
  let fairCount = 0;
  let poorCount = 0;

  let sumLoc = 0;
  let sumVic = 0;
  let sumVeh = 0;
  let sumRisk = 0;
  let sumOut = 0;

  const scoredPairs: Array<{ incident: AccidentIncident; result: IncidentQualityResult }> = [];

  for (const inc of incidents) {
    const res = evaluateIncidentQuality(inc);
    resultsById[inc.id] = res;
    scoredPairs.push({ incident: inc, result: res });

    totalScore += res.score;
    if (res.grade === 'excellent') excellentCount += 1;
    else if (res.grade === 'fair') fairCount += 1;
    else poorCount += 1;

    sumLoc += res.dimensions.location;
    sumVic += res.dimensions.victim;
    sumVeh += res.dimensions.vehicle;
    sumRisk += res.dimensions.safetyRisk;
    sumOut += res.dimensions.outcomeFollowUp;

    for (const m of res.missingFields) {
      issueCounts[m] = (issueCounts[m] || 0) + 1;
    }
    for (const w of res.logicWarnings) {
      issueCounts[w] = (issueCounts[w] || 0) + 1;
    }
  }

  const totalCases = incidents.length;
  const avg = (sum: number) => (totalCases > 0 ? sum / totalCases : 0);

  const dimensionAverages = [
    {
      key: 'location',
      label: 'พิกัดและสถานที่',
      maxPoints: 20,
      avgPoints: Number(avg(sumLoc).toFixed(1)),
      scorePct: totalCases > 0 ? Math.round((avg(sumLoc) / 20) * 100) : 0,
    },
    {
      key: 'victim',
      label: 'ข้อมูลผู้ประสบเหตุ',
      maxPoints: 20,
      avgPoints: Number(avg(sumVic).toFixed(1)),
      scorePct: totalCases > 0 ? Math.round((avg(sumVic) / 20) * 100) : 0,
    },
    {
      key: 'vehicle',
      label: 'ยานพาหนะและการชน',
      maxPoints: 15,
      avgPoints: Number(avg(sumVeh).toFixed(1)),
      scorePct: totalCases > 0 ? Math.round((avg(sumVeh) / 15) * 100) : 0,
    },
    {
      key: 'safetyRisk',
      label: 'อุปกรณ์นิรภัย/สุรา',
      maxPoints: 25,
      avgPoints: Number(avg(sumRisk).toFixed(1)),
      scorePct: totalCases > 0 ? Math.round((avg(sumRisk) / 25) * 100) : 0,
    },
    {
      key: 'outcomeFollowUp',
      label: 'ผล รพ. และติดตาม 30 วัน',
      maxPoints: 20,
      avgPoints: Number(avg(sumOut).toFixed(1)),
      scorePct: totalCases > 0 ? Math.round((avg(sumOut) / 20) * 100) : 0,
    },
  ];

  const topIssues = Object.entries(issueCounts)
    .map(([label, count]) => ({
      label,
      count,
      pct: totalCases > 0 ? Math.round((count / totalCases) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const lowestCases = scoredPairs
    .filter((p) => p.result.score < 90)
    .sort((a, b) => a.result.score - b.result.score)
    .slice(0, 10);

  return {
    totalCases,
    averageScore: totalCases > 0 ? Math.round(totalScore / totalCases) : 0,
    excellentCount,
    fairCount,
    poorCount,
    dimensionAverages,
    topIssues,
    resultsById,
    lowestCases,
  };
}
