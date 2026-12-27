import { auth } from '../firebase';

export interface ExecutiveAiBriefingInput {
  monthLabel: string;
  provinceLabel: string;
  agencyName: string;
  total: number;
  prevTotal: number;
  fatal: number;
  prevFatal: number;
  severe: number;
  emsPct: number;
  motoHelmetPct: number;
  alcoholPct: number;
  speedingPct: number;
  peakTimeLabel: string;
  topDistricts: Array<{ name: string; total: number; severe: number; fatal: number }>;
  actionsTotal: number;
  actionsDone: number;
  actionsOverdue: number;
  qualityScore: number;
}

export interface ExecutiveAiBriefing {
  executiveNarrative: string;
  keyRiskHeadline: string;
  directives: Array<{
    title: string;
    owner: string;
    deadline: string;
    expectedImpact: string;
  }>;
  generatedAtIso: string;
}

export async function generateExecutiveAiBriefing(
  input: ExecutiveAiBriefingInput
): Promise<ExecutiveAiBriefing> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งานการสร้างบทสรุปผู้บริหารด้วย AI');
  }

  const idToken = await user.getIdToken();
  const response = await fetch('/api/executive-summary', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `ไม่สามารถสร้างบทสรุปผู้บริหารได้ (${response.status})`);
  }

  return (await response.json()) as ExecutiveAiBriefing;
}
