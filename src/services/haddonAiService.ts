import { auth } from '../firebase';

export interface HaddonAiPattern {
  title: string;
  phase: 'Pre-Crash' | 'Crash' | 'Post-Crash' | 'Cross-Phase';
  factor: 'Human' | 'Vehicle' | 'Environment' | 'System';
  severityImpact: string;
  evidenceStat: string;
}

export interface HaddonAiPriorityAction {
  actionTitle: string;
  targetAgency: string;
  timeframe: string;
  expectedOutcome: string;
}

export interface HaddonAiAnalysis {
  executiveSummary: string;
  highRiskPatterns: HaddonAiPattern[];
  matrixRecommendations: {
    preCrash: string[];
    crash: string[];
    postCrash: string[];
  };
  priorityActions: HaddonAiPriorityAction[];
  generatedAtIso: string;
  modelUsed?: string;
}

export interface HaddonAggregatePayload {
  dateRangeLabel: string;
  agencyName: string;
  total: number;
  fatal: number;
  severe: number;
  fatal30d: number;
  alcoholCount: number;
  speedingCount: number;
  motoCount: number;
  pickupTruckCount: number;
  darkOrDuskCount: number;
  wetOrDamagedCount: number;
  riskGeometryCount: number;
  motoNoHelmet: number;
  carNoBelt: number;
  headOnOrSide: number;
  overturnCount: number;
  fixedObjectCount: number;
  highwayCount: number;
  emsYes: number;
  emsNo: number;
  admitRefer: number;
  followUpDue: number;
  topProvinces: Array<{ province: string; total: number; severe: number; fatal: number }>;
  roadSummary: Array<{ label: string; count: number; pct: number }>;
  vehSummary: Array<{ label: string; count: number; pct: number }>;
  peakHours: Array<{ windowLabel: string; count: number }>;
}

export async function analyzeHaddonPatterns(
  payload: HaddonAggregatePayload
): Promise<HaddonAiAnalysis> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งานการวิเคราะห์ด้วย AI');
  }

  const idToken = await user.getIdToken();
  const response = await fetch('/api/haddon-analysis', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<HaddonAiAnalysis> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || `ไม่สามารถวิเคราะห์ข้อมูลได้ (HTTP ${response.status})`);
  }

  if (!data.executiveSummary || !Array.isArray(data.highRiskPatterns)) {
    throw new Error('รูปแบบผลลัพธ์จากระบบ AI ไม่สมบูรณ์ กรุณาลองใหม่อีกครั้ง');
  }

  return data as HaddonAiAnalysis;
}
