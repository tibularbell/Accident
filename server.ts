import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProduction = process.env.NODE_ENV === 'production';

interface FirebaseAppletConfig {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = fs.readFileSync(cfgPath, 'utf-8');
      return JSON.parse(raw) as FirebaseAppletConfig;
    }
  } catch {
    // Ignore missing/invalid config
  }
  return {};
}

const firebaseCfg = loadFirebaseConfig();

async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<{
  uid: string;
  email: string;
} | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) return null;

  const apiKey = firebaseCfg.apiKey;
  if (!apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.emailVerified) return null;
    return {
      uid: user.localId,
      email: user.email || '',
    };
  } catch {
    return null;
  }
}

interface HaddonSummaryInput {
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

function clampText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function toSafeCount(val: unknown, max = 1_000_000): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(max, Math.round(num));
}

function sanitizeSummaryInput(raw: unknown): HaddonSummaryInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const total = toSafeCount(obj.total);
  if (total <= 0) return null;

  const mapTopProvinces = Array.isArray(obj.topProvinces)
    ? obj.topProvinces.slice(0, 10).map((item) => {
        const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          province: clampText(p.province, 80),
          total: toSafeCount(p.total),
          severe: toSafeCount(p.severe),
          fatal: toSafeCount(p.fatal),
        };
      })
    : [];

  const mapLabeled = (arr: unknown) =>
    Array.isArray(arr)
      ? arr.slice(0, 10).map((item) => {
          const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            label: clampText(r.label, 80),
            count: toSafeCount(r.count),
            pct: toSafeCount(r.pct, 100),
          };
        })
      : [];

  const mapPeakHours = Array.isArray(obj.peakHours)
    ? obj.peakHours.slice(0, 8).map((item) => {
        const h = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          windowLabel: clampText(h.windowLabel, 40),
          count: toSafeCount(h.count),
        };
      })
    : [];

  return {
    dateRangeLabel: clampText(obj.dateRangeLabel, 60) || 'ทั้งหมด',
    agencyName: clampText(obj.agencyName, 160) || 'ศปถ.',
    total,
    fatal: toSafeCount(obj.fatal),
    severe: toSafeCount(obj.severe),
    fatal30d: toSafeCount(obj.fatal30d),
    alcoholCount: toSafeCount(obj.alcoholCount),
    speedingCount: toSafeCount(obj.speedingCount),
    motoCount: toSafeCount(obj.motoCount),
    pickupTruckCount: toSafeCount(obj.pickupTruckCount),
    darkOrDuskCount: toSafeCount(obj.darkOrDuskCount),
    wetOrDamagedCount: toSafeCount(obj.wetOrDamagedCount),
    riskGeometryCount: toSafeCount(obj.riskGeometryCount),
    motoNoHelmet: toSafeCount(obj.motoNoHelmet),
    carNoBelt: toSafeCount(obj.carNoBelt),
    headOnOrSide: toSafeCount(obj.headOnOrSide),
    overturnCount: toSafeCount(obj.overturnCount),
    fixedObjectCount: toSafeCount(obj.fixedObjectCount),
    highwayCount: toSafeCount(obj.highwayCount),
    emsYes: toSafeCount(obj.emsYes),
    emsNo: toSafeCount(obj.emsNo),
    admitRefer: toSafeCount(obj.admitRefer),
    followUpDue: toSafeCount(obj.followUpDue),
    topProvinces: mapTopProvinces,
    roadSummary: mapLabeled(obj.roadSummary),
    vehSummary: mapLabeled(obj.vehSummary),
    peakHours: mapPeakHours,
  };
}

const HADDON_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: {
      type: 'string',
      description: 'สรุปภาพรวมสถานการณ์ความเสี่ยงและรูปแบบอุบัติเหตุสำคัญ 2-3 ประโยคสำหรับที่ประชุม ศปถ.',
    },
    highRiskPatterns: {
      type: 'array',
      description: 'รูปแบบความเสี่ยงหลัก 3-5 รูปแบบที่พบชัดเจนจากข้อมูลสถิติ',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          phase: { type: 'string', enum: ['Pre-Crash', 'Crash', 'Post-Crash', 'Cross-Phase'] },
          factor: { type: 'string', enum: ['Human', 'Vehicle', 'Environment', 'System'] },
          severityImpact: { type: 'string' },
          evidenceStat: { type: 'string' },
        },
        required: ['title', 'phase', 'factor', 'severityImpact', 'evidenceStat'],
      },
    },
    matrixRecommendations: {
      type: 'object',
      description: 'ข้อเสนอแนะเชิงมาตรการป้องกันตามระยะ Haddon Matrix',
      properties: {
        preCrash: {
          type: 'array',
          items: { type: 'string' },
        },
        crash: {
          type: 'array',
          items: { type: 'string' },
        },
        postCrash: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['preCrash', 'crash', 'postCrash'],
    },
    priorityActions: {
      type: 'array',
      description: 'มาตรการเร่งด่วน 3-4 ข้อ พร้อมหน่วยงานรับผิดชอบและกรอบเวลา',
      items: {
        type: 'object',
        properties: {
          actionTitle: { type: 'string' },
          targetAgency: { type: 'string' },
          timeframe: { type: 'string' },
          expectedOutcome: { type: 'string' },
        },
        required: ['actionTitle', 'targetAgency', 'timeframe', 'expectedOutcome'],
      },
    },
  },
  required: ['executiveSummary', 'highRiskPatterns', 'matrixRecommendations', 'priorityActions'],
};

interface HotspotClusterSummary {
  areaLabel: string;
  sampleLocations: string[];
  centerLat: number;
  centerLng: number;
  totalCases: number;
  fatalCount: number;
  severeCount: number;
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
}

interface HotspotAnalysisInput {
  scopeLabel: string;
  focusMode: 'single_spot' | 'all_hotspots';
  totalMapCases: number;
  clusters: HotspotClusterSummary[];
}

function toSafeCoord(val: unknown, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(min, Math.min(max, Number(n.toFixed(6))));
}

function sanitizeHotspotInput(raw: unknown): HotspotAnalysisInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const totalMapCases = toSafeCount(obj.totalMapCases);
  if (totalMapCases <= 0 || !Array.isArray(obj.clusters) || obj.clusters.length === 0) {
    return null;
  }

  const clusters: HotspotClusterSummary[] = obj.clusters.slice(0, 8).map((item) => {
    const c = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const sampleLocations = Array.isArray(c.sampleLocations)
      ? c.sampleLocations
          .slice(0, 4)
          .map((loc) => clampText(loc, 160))
          .filter(Boolean)
      : [];
    return {
      areaLabel: clampText(c.areaLabel, 120) || 'พื้นที่ไม่ระบุ',
      sampleLocations,
      centerLat: toSafeCoord(c.centerLat, -90, 90),
      centerLng: toSafeCoord(c.centerLng, -180, 180),
      totalCases: toSafeCount(c.totalCases),
      fatalCount: toSafeCount(c.fatalCount),
      severeCount: toSafeCount(c.severeCount),
      alcoholCount: toSafeCount(c.alcoholCount),
      speedingCount: toSafeCount(c.speedingCount),
      motoCount: toSafeCount(c.motoCount),
      motoNoHelmetCount: toSafeCount(c.motoNoHelmetCount),
      carNoBeltCount: toSafeCount(c.carNoBeltCount),
      pedestrianCount: toSafeCount(c.pedestrianCount),
      darkOrDuskCount: toSafeCount(c.darkOrDuskCount),
      wetOrDamagedCount: toSafeCount(c.wetOrDamagedCount),
      emsDispatchedCount: toSafeCount(c.emsDispatchedCount),
      peakTimeWindow: clampText(c.peakTimeWindow, 60),
      dominantRoadType: clampText(c.dominantRoadType, 80),
      dominantRoadGeometry: clampText(c.dominantRoadGeometry, 80),
      dominantCollisionType: clampText(c.dominantCollisionType, 80),
    };
  });

  if (clusters.every((c) => c.totalCases <= 0)) return null;

  return {
    scopeLabel: clampText(obj.scopeLabel, 120) || 'ภาพรวมจุดเสี่ยงบนแผนที่',
    focusMode: obj.focusMode === 'single_spot' ? 'single_spot' : 'all_hotspots',
    totalMapCases,
    clusters,
  };
}

const HOTSPOT_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    areaOverview: {
      type: 'string',
      description: 'สรุปลักษณะจุดเสี่ยง บริบทกายภาพถนน และความรุนแรงในพื้นที่ 2-3 ประโยค',
    },
    dominantBehaviors: {
      type: 'array',
      description: 'พฤติกรรมเสี่ยงและปัจจัยสภาพแวดล้อมเฉพาะจุด 3-4 ข้อที่ขับเคลื่อนอุบัติเหตุ',
      items: {
        type: 'object',
        properties: {
          behaviorLabel: { type: 'string' },
          prevalenceStat: { type: 'string' },
          riskMechanism: { type: 'string' },
        },
        required: ['behaviorLabel', 'prevalenceStat', 'riskMechanism'],
      },
    },
    siteSpecificEngineeringMeasures: {
      type: 'array',
      description: 'มาตรการวิศวกรรมจราจรและปรับปรุงกายภาพถนนเฉพาะจุด 3-4 ข้อ',
      items: { type: 'string' },
    },
    enforcementAndCommunityMeasures: {
      type: 'array',
      description: 'มาตรการบังคับใช้กฎหมาย ด่านชุมชน และปรับพฤติกรรมในพื้นที่ 3-4 ข้อ',
      items: { type: 'string' },
    },
    emsAndResponseMeasures: {
      type: 'array',
      description: 'มาตรการยกระดับการตอบสนองฉุกเฉิน 1669 และจุดเฝ้าระวังตามช่วงเวลา 2-3 ข้อ',
      items: { type: 'string' },
    },
    hotspotActionPlan: {
      type: 'array',
      description: 'แผนจัดการจุดเสี่ยงเฉพาะจุด 2-5 จุด พร้อมระดับความเสี่ยงและหน่วยงานรับผิดชอบ',
      items: {
        type: 'object',
        properties: {
          locationName: { type: 'string' },
          riskLevel: { type: 'string', enum: ['วิกฤต', 'สูง', 'เฝ้าระวัง'] },
          keyBehaviorDriver: { type: 'string' },
          recommendedIntervention: { type: 'string' },
          responsibleUnit: { type: 'string' },
        },
        required: [
          'locationName',
          'riskLevel',
          'keyBehaviorDriver',
          'recommendedIntervention',
          'responsibleUnit',
        ],
      },
    },
  },
  required: [
    'areaOverview',
    'dominantBehaviors',
    'siteSpecificEngineeringMeasures',
    'enforcementAndCommunityMeasures',
    'emsAndResponseMeasures',
    'hotspotActionPlan',
  ],
};

const FIELD_NOTE_PARSE_SCHEMA = {
  type: 'object',
  properties: {
    conciseSummary: {
      type: 'string',
      description: 'สรุปเหตุการณ์หน้างาน 1 ประโยคแบบไม่ระบุตัวตนบุคคล',
    },
    province: { type: 'string' },
    district: { type: 'string' },
    subdistrict: { type: 'string' },
    locationDetail: { type: 'string' },
    incidentDate: {
      type: 'string',
      description: 'วันที่เกิดเหตุรูปแบบ YYYY-MM-DD (ค.ศ. เช่น 25/12/2567 -> "2024-12-25") หากไม่ระบุให้ส่ง ""',
    },
    incidentTime: { type: 'string' },
    emsRefCode: {
      type: 'string',
      description: 'รหัสสั่งการกู้ชีพ 1669 ถ้ามีระบุในข้อความ',
    },
    policeCaseNo: {
      type: 'string',
      description: 'เลขคดีหรือเลข ปจว. ตำรวจ ถ้ามีระบุในข้อความ',
    },
    hospitalHn: {
      type: 'string',
      description: 'รหัสผู้ป่วยโรงพยาบาล HN ถ้ามีระบุในข้อความ',
    },
    roadType: {
      type: 'string',
      enum: ['highway', 'rural_road', 'urban_road', 'local_soi', 'other', ''],
    },
    roadGeometry: {
      type: 'string',
      enum: ['straight', 'curve', 'intersection', 'u_turn', 'bridge', 'slope', 'other', ''],
    },
    surfaceCondition: {
      type: 'string',
      enum: ['dry', 'wet', 'damaged', 'other', ''],
    },
    lightingCondition: {
      type: 'string',
      enum: ['daylight', 'lit_night', 'dark_night', 'dusk_dawn', ''],
    },
    victimRole: {
      type: 'string',
      enum: ['driver', 'passenger', 'pedestrian', 'other', ''],
    },
    victimGender: {
      type: 'string',
      enum: ['male', 'female', 'other', 'unknown', ''],
    },
    victimAge: {
      type: 'number',
    },
    vehicleType: {
      type: 'string',
      enum: ['motorcycle', 'sedan', 'pickup', 'van_bus', 'truck', 'bicycle', 'pedestrian_none', 'other', ''],
    },
    counterpartyVehicle: {
      type: 'string',
      enum: ['none_self', 'motorcycle', 'sedan', 'pickup', 'truck', 'bus', 'pedestrian', 'fixed_object', 'other', ''],
    },
    collisionType: {
      type: 'string',
      enum: ['overturn', 'rear_end', 'head_on', 'side_impact', 'hit_object', 'hit_pedestrian', 'other', ''],
    },
    helmetUsed: {
      type: 'string',
      enum: ['yes', 'no', 'na', 'unknown', ''],
    },
    seatbeltUsed: {
      type: 'string',
      enum: ['yes', 'no', 'na', 'unknown', ''],
    },
    alcoholSuspected: {
      type: 'string',
      enum: ['none', 'suspected', 'tested_over_limit', 'tested_under_limit', 'unknown', ''],
    },
    speedingSuspected: { type: 'boolean' },
    ems1669Dispatched: { type: 'boolean' },
    severity: {
      type: 'string',
      enum: ['minor', 'moderate', 'severe', 'fatal_scene', 'fatal_transit', 'fatal_hospital', 'fatal_30d', ''],
    },
    hospitalOutcome: {
      type: 'string',
      enum: ['outpatient', 'admit', 'refer', 'deceased', 'unknown', ''],
    },
    detectedSignals: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['conciseSummary', 'detectedSignals'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/haddon-analysis', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedUser) {
      res.status(401).json({
        error: 'กรุณาเข้าสู่ระบบด้วยบัญชี Google ที่ยืนยันตัวตนแล้วก่อนใช้งานการวิเคราะห์ AI',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets ของเซิร์ฟเวอร์',
      });
      return;
    }

    const sanitized = sanitizeSummaryInput(req.body);
    if (!sanitized) {
      res.status(400).json({
        error: 'ข้อมูลสถิติไม่เพียงพอสำหรับการวิเคราะห์ (ต้องมีข้อมูลอย่างน้อย 1 รายการ)',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction =
      'คุณคือผู้เชี่ยวชาญด้านระบาดวิทยาการบาดเจ็บและความปลอดภัยทางถนนของประเทศไทย ' +
      'วิเคราะห์ข้อมูลสถิติ Haddon Matrix (มาตรฐานแบบเก็บข้อมูล 27 มิถุนายน 2565) ' +
      'เพื่อสรุปรูปแบบการเกิดอุบัติเหตุที่มีความเสี่ยงสูงและจัดทำข้อเสนอแนะเชิงปฏิบัติการที่ชัดเจน ' +
      'อ้างอิงเฉพาะตัวเลขสถิติจากข้อมูลที่ได้รับเท่านั้น ห้ามแต่งตัวเลขหรือข้อมูลส่วนบุคคล ' +
      'ตอบกลับเป็นภาษาไทยที่กระชับ ชัดเจน พร้อมนำไปใช้อ่านในการประชุม ศปถ.';

    const promptInput =
      `วิเคราะห์ข้อมูลสถิติอุบัติเหตุทางถนน (De-identified Aggregate Data) ดังนี้:\n` +
      JSON.stringify(sanitized, null, 2);

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: promptInput,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'medium',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: HADDON_ANALYSIS_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'โมเดลไม่ได้ส่งผลลัพธ์กลับมา กรุณาลองใหม่อีกครั้ง',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.json({
        ...parsed,
        generatedAtIso: new Date().toISOString(),
        modelUsed: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 500;
      const errMsg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเรียก Gemini API';
      console.error('Gemini Haddon analysis error:', status, errMsg);

      if (status === 403 || status === 400) {
        res.status(status).json({
          error: 'ไม่สามารถเรียกใช้ Gemini API ได้ กรุณาตรวจสอบ GEMINI_API_KEY ใน Settings > Secrets',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'ใช้งานเกินโควตาชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง',
        });
        return;
      }
      res.status(502).json({
        error: `การวิเคราะห์ด้วย Gemini ขัดข้อง: ${errMsg}`,
      });
    }
  });

  app.post('/api/hotspot-analysis', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedUser) {
      res.status(401).json({
        error: 'กรุณาเข้าสู่ระบบด้วยบัญชี Google ที่ยืนยันตัวตนแล้วก่อนใช้งานการวิเคราะห์จุดเสี่ยง AI',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets ของเซิร์ฟเวอร์',
      });
      return;
    }

    const sanitized = sanitizeHotspotInput(req.body);
    if (!sanitized) {
      res.status(400).json({
        error: 'ไม่มีข้อมูลจุดเกิดเหตุเพียงพอสำหรับการวิเคราะห์จุดเสี่ยง',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction =
      'คุณคือวิศวกรความปลอดภัยทางถนนและผู้เชี่ยวชาญการจัดการจุดเสี่ยงอุบัติเหตุ (Black Spot Management) ของประเทศไทย ' +
      'วิเคราะห์กลุ่มจุดเกิดเหตุและพฤติกรรมเสี่ยงเฉพาะพื้นที่ (เช่น ไม่สวมหมวกนิรภัย ขับเร็ว ดื่มสุรา ข้ามถนน ถนนมืด ทางโค้ง/ทางแยก) ' +
      'เพื่อแนะนำมาตรการแก้ไขเฉพาะจุดทั้งด้านวิศวกรรมจราจร การบังคับใช้กฎหมาย ด่านชุมชน และการกู้ชีพ 1669 ที่ปฏิบัติได้จริงในพื้นที่นั้น ' +
      'อ้างอิงเฉพาะข้อมูลสถิติและชื่อถนน/พื้นที่ที่ส่งมาเท่านั้น ห้ามแต่งข้อมูลหรืออ้างข้อมูลส่วนบุคคล ' +
      'ตอบกลับเป็นภาษาไทยที่ชัดเจน ตรงจุด และพร้อมใช้งานสำหรับ ศปถ.จังหวัด/อำเภอ และแขวงทางหลวง';

    const promptInput =
      `วิเคราะห์จุดเสี่ยงอุบัติเหตุเฉพาะพื้นที่ (${sanitized.focusMode === 'single_spot' ? 'เจาะจงพื้นที่' : 'ภาพรวมจุดเสี่ยงบนแผนที่'}):\n` +
      JSON.stringify(sanitized, null, 2);

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: promptInput,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'medium',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: HOTSPOT_ANALYSIS_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'โมเดลไม่ได้ส่งผลลัพธ์กลับมา กรุณาลองใหม่อีกครั้ง',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.json({
        ...parsed,
        generatedAtIso: new Date().toISOString(),
        modelUsed: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 500;
      const errMsg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเรียก Gemini API';
      console.error('Gemini Hotspot analysis error:', status, errMsg);

      if (status === 403 || status === 400) {
        res.status(status).json({
          error: 'ไม่สามารถเรียกใช้ Gemini API ได้ กรุณาตรวจสอบ GEMINI_API_KEY ใน Settings > Secrets',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'ใช้งานเกินโควตาชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง',
        });
        return;
      }
      res.status(502).json({
        error: `การวิเคราะห์จุดเสี่ยงด้วย Gemini ขัดข้อง: ${errMsg}`,
      });
    }
  });

  app.post('/api/parse-field-note', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedUser) {
      res.status(401).json({
        error: 'กรุณาเข้าสู่ระบบด้วยบัญชี Google ที่ยืนยันตัวตนแล้วก่อนใช้งานการถอดข้อความหน้างานด้วย AI',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets ของเซิร์ฟเวอร์',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawNote = clampText(body.rawNote, 1500);
    if (rawNote.length < 6) {
      res.status(400).json({
        error: 'กรุณาพิมพ์หรือพูดข้อความเหตุการณ์อย่างน้อย 6 ตัวอักษร',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction =
      'คุณคือผู้ช่วยเจ้าหน้าที่กู้ชีพและ ศปถ. ที่เชี่ยวชาญการถอดข้อความแชทกลุ่มแจ้งเหตุ (LINE / วิทยุสื่อสาร / รายงาน ว.40) หรือคำพูดหน้างาน ' +
      'ลงในโครงสร้างแบบเก็บข้อมูลอุบัติเหตุทางถนนมาตรฐาน 27 มิถุนายน 2565 ของประเทศไทย ' +
      'กติกาสำคัญ: ' +
      '1) ถอดเฉพาะข้อมูลที่ปรากฏชัดเจนในข้อความ ห้ามเดาข้อมูลที่ไม่ได้ระบุ (หากไม่ระบุให้ส่งค่าว่าง "" และไม่ต้องส่ง victimAge หรือ boolean ที่ไม่มั่นใจ) ' +
      '2) ห้ามส่งคืนชื่อ-สกุล เลขบัตรประชาชน เบอร์โทรศัพท์ ทะเบียนรถ หรือข้อมูลส่วนบุคคลของผู้ประสบเหตุเด็ดขาด ' +
      '3) หากระบุวันที่ภาษาไทย/พ.ศ. เช่น 25/12/67 หรือ 25 ธ.ค. 2567 ให้แปลงเป็น ค.ศ. รูปแบบ YYYY-MM-DD เช่น "2024-12-25" ' +
      '4) หากระบุเวลา เช่น สี่ทุ่มครึ่ง -> "22:30", 21.40 น. -> "21:40", ตีสอง -> "02:00" ' +
      '5) ดึงรหัสอ้างอิง emsRefCode (รหัสสั่งการ 1669), policeCaseNo (เลขคดี/ปจว.), hospitalHn (HN) หากมีระบุชัดเจน ' +
      '6) ให้ detectedSignals เป็นรายการสั้นๆ ของข้อเท็จจริงที่ถอดได้ (เช่น "จยย. ชนกระบะ", "ไม่สวมหมวก", "แยกไฟแดง", "รหัส 1669")';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: `ข้อความบันทึกเหตุการณ์หน้างาน:\n"${rawNote}"`,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: FIELD_NOTE_PARSE_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'โมเดลไม่ได้ส่งผลลัพธ์กลับมา กรุณาลองใหม่อีกครั้ง',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.json(parsed);
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 500;
      const errMsg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเรียก Gemini API';
      console.error('Gemini field note parse error:', status, errMsg);

      if (status === 403 || status === 400) {
        res.status(status).json({
          error: 'ไม่สามารถเรียกใช้ Gemini API ได้ กรุณาตรวจสอบ GEMINI_API_KEY ใน Settings > Secrets',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'ใช้งานเกินโควตาชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง',
        });
        return;
      }
      res.status(502).json({
        error: `การถอดข้อความหน้างานด้วย Gemini ขัดข้อง: ${errMsg}`,
      });
    }
  });

  app.post('/api/executive-summary', async (req: Request, res: Response) => {
    const verifiedUser = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!verifiedUser) {
      res.status(401).json({
        error: 'กรุณาเข้าสู่ระบบด้วยบัญชี Google ที่ยืนยันตัวตนแล้วก่อนสร้างบทสรุปผู้บริหารด้วย AI',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets ของเซิร์ฟเวอร์',
      });
      return;
    }

    const raw = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const monthLabel = clampText(raw.monthLabel, 60) || 'ประจำเดือน';
    const provinceLabel = clampText(raw.provinceLabel, 80) || 'ภาพรวมทุกจังหวัด';
    const agencyName = clampText(raw.agencyName, 160) || 'ศปถ.';
    const total = toSafeCount(raw.total);
    const prevTotal = toSafeCount(raw.prevTotal);
    const fatal = toSafeCount(raw.fatal);
    const prevFatal = toSafeCount(raw.prevFatal);
    const severe = toSafeCount(raw.severe);
    const emsPct = toSafeCount(raw.emsPct, 100);
    const motoHelmetPct = toSafeCount(raw.motoHelmetPct, 100);
    const alcoholPct = toSafeCount(raw.alcoholPct, 100);
    const speedingPct = toSafeCount(raw.speedingPct, 100);
    const peakTimeLabel = clampText(raw.peakTimeLabel, 60) || '-';
    const actionsTotal = toSafeCount(raw.actionsTotal);
    const actionsDone = toSafeCount(raw.actionsDone);
    const actionsOverdue = toSafeCount(raw.actionsOverdue);
    const qualityScore = toSafeCount(raw.qualityScore, 100);
    const topDistricts = Array.isArray(raw.topDistricts)
      ? raw.topDistricts.slice(0, 6).map((item) => {
          const d = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            name: clampText(d.name, 80),
            total: toSafeCount(d.total),
            severe: toSafeCount(d.severe),
            fatal: toSafeCount(d.fatal),
          };
        })
      : [];

    const schema = {
      type: 'object',
      properties: {
        executiveNarrative: { type: 'string' },
        keyRiskHeadline: { type: 'string' },
        directives: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              owner: { type: 'string' },
              deadline: { type: 'string' },
              expectedImpact: { type: 'string' },
            },
            required: ['title', 'owner', 'deadline', 'expectedImpact'],
          },
        },
      },
      required: ['executiveNarrative', 'keyRiskHeadline', 'directives'],
    };

    const promptData = JSON.stringify(
      {
        monthLabel,
        provinceLabel,
        agencyName,
        total,
        prevTotal,
        fatal,
        prevFatal,
        severe,
        emsPct,
        motoHelmetPct,
        alcoholPct,
        speedingPct,
        peakTimeLabel,
        topDistricts,
        actionsTotal,
        actionsDone,
        actionsOverdue,
        qualityScore,
      },
      null,
      2
    );

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `ข้อมูลสถิติภาพรวมแบบไม่ระบุตัวตนสำหรับที่ประชุม ศปถ.:\n${promptData}\n\nโปรดเขียนบทสรุปผู้บริหารและข้อสั่งการเร่งด่วนสำหรับพิมพ์ลงในรายงาน A4`,
        system_instruction:
          'คุณคือเลขานุการศูนย์อำนวยการความปลอดภัยทางถนน (ศปถ.) เขียนภาษาไทยทางการ กระชับ ตรงประเด็น เหมาะสำหรับพิมพ์ในหน้าเดียว A4 นำเสนอผู้ว่าราชการจังหวัด/ประธาน ศปถ. ' +
          '1) executiveNarrative: สรุปภาพรวมสถานการณ์เทียบเดือนก่อน 2-3 ประโยค (อ้างอิงตัวเลขจริงที่ส่งมาเท่านั้น ห้ามแต่งตัวเลขเพิ่ม) ' +
          '2) keyRiskHeadline: พาดหัวประเด็นความเสี่ยงสูงสุด 1 ประโยคสั้นๆ ' +
          '3) directives: ข้อสั่งการปฏิบัติจริง 3 ข้อ ระบุหัวข้อชัดเจน หน่วยงานเจ้าภาพ (owner) กรอบเวลา (deadline) และผลที่คาดหวัง (expectedImpact)',
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'โมเดลไม่ได้ส่งผลลัพธ์กลับมา กรุณาลองใหม่อีกครั้ง' });
        return;
      }
      const parsed = JSON.parse(rawText) as {
        executiveNarrative: string;
        keyRiskHeadline: string;
        directives: Array<{
          title: string;
          owner: string;
          deadline: string;
          expectedImpact: string;
        }>;
      };
      res.json({
        executiveNarrative: clampText(parsed.executiveNarrative, 900),
        keyRiskHeadline: clampText(parsed.keyRiskHeadline, 200),
        directives: Array.isArray(parsed.directives)
          ? parsed.directives.slice(0, 4).map((d) => ({
              title: clampText(d.title, 180),
              owner: clampText(d.owner, 120),
              deadline: clampText(d.deadline, 60),
              expectedImpact: clampText(d.expectedImpact, 160),
            }))
          : [],
        generatedAtIso: new Date().toISOString(),
      });
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 500;
      const errMsg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเรียก Gemini API';
      console.error('Gemini executive summary error:', status, errMsg);
      if (status === 429) {
        res.status(429).json({
          error: 'ใช้งานเกินโควตาชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง',
        });
        return;
      }
      res.status(502).json({
        error: `ไม่สามารถสร้างบทสรุปผู้บริหารด้วย AI ได้: ${errMsg}`,
      });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RTI Surveillance 2565 server running on port ${PORT}`);
  });
}

void startServer();
