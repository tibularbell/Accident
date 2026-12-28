import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  Plus,
  Printer,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { AccidentMap } from './components/AccidentMap';
import { AdminStudioView } from './components/AdminStudioView';
import { CaseMergeModal } from './components/CaseMergeModal';
import { CaseRegistryView } from './components/CaseRegistryView';
import { CorridorRankingPanel } from './components/CorridorRankingPanel';
import { CsvImportModal } from './components/CsvImportModal';
import { ExecutiveSummaryModal } from './components/ExecutiveSummaryModal';
import { FollowUpQueueView, getFollowUpAlertStatus } from './components/FollowUpQueueView';
import { HaddonReportView } from './components/HaddonReportView';
import { HotspotActionBoard } from './components/HotspotActionBoard';
import { IncidentDetailModal } from './components/IncidentDetailModal';
import { IncidentFormModal } from './components/IncidentFormModal';
import {
  type HotspotActionPrefill,
  MapHotspotAnalyzer,
} from './components/MapHotspotAnalyzer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RealTimeDashboard } from './components/RealTimeDashboard';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  deleteIncidentRecord,
  ensureUserProfile,
  logCsvExport,
  subscribeFormFields,
  subscribeHotspotActions,
  subscribeIncidents,
  subscribeUserProfile,
  updateOwnProfile,
} from './services/accidentService';
import {
  type AgencyReportFormat,
  exportAgencyStandardCsv,
} from './services/reportExportService';
import {
  type AccidentIncident,
  BLUEPRINT_LIMITS,
  type CustomFieldDefinition,
  type HotspotAction,
  isFatalSeverity,
  OUTCOME_LABELS,
  ROAD_TYPE_LABELS,
  SEVERITY_LABELS,
  type UserProfile,
  VEHICLE_LABELS,
  type VictimPII,
} from './types/accident';

type NavView = 'dashboard' | 'map' | 'actions' | 'followup' | 'haddon' | 'registry' | 'admin';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('rti_theme') === 'dark';
  });

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [incidents, setIncidents] = useState<AccidentIncident[]>([]);
  const [incidentsLoading, setIncidentsLoading] = useState(true);
  const [hotspotActions, setHotspotActions] = useState<HotspotAction[]>([]);
  const [actionsLoading, setActionsLoading] = useState(true);
  const [actionPrefill, setActionPrefill] = useState<HotspotActionPrefill | null>(null);
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [vehicleFilter, setVehicleFilter] = useState('all');
  const [dateRange, setDateRange] = useState<'7d' | '30d' | 'all'>('all');

  // Modals & notifications
  const [formOpen, setFormOpen] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [execSummaryOpen, setExecSummaryOpen] = useState(false);
  const [editingIncident, setEditingIncident] = useState<AccidentIncident | null>(null);
  const [editingPII, setEditingPII] = useState<VictimPII | null>(null);
  const [detailIncident, setDetailIncident] = useState<AccidentIncident | null>(null);
  const [highlightedMapIds, setHighlightedMapIds] = useState<string[]>([]);
  const [spotAnalyzeTarget, setSpotAnalyzeTarget] = useState<AccidentIncident | null>(null);
  const [mergeCandidates, setMergeCandidates] = useState<AccidentIncident[] | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Pending user agency edit
  const [pendingAgency, setPendingAgency] = useState('');
  const [savingAgency, setSavingAgency] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('rti_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('rti_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await ensureUserProfile(user);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'ไม่สามารถเตรียมข้อมูลผู้ใช้ได้');
        }
      } else {
        setUserProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsub = subscribeUserProfile(
      firebaseUser.uid,
      (prof) => {
        setUserProfile(prof);
        if (prof) setPendingAgency(prof.agency);
      },
      (err) => setRuntimeError(err.message)
    );
    return unsub;
  }, [authReady, firebaseUser]);

  const isAuthorized =
    Boolean(userProfile) &&
    userProfile?.status === 'active' &&
    (userProfile.role === 'admin' || userProfile.role === 'officer');

  const scopedProvince = useMemo(() => {
    if (!userProfile || userProfile.role === 'admin') return undefined;
    const p = userProfile.assignedProvince?.trim();
    if (!p || p === 'all') return undefined;
    return p;
  }, [userProfile]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !isAuthorized) {
      setIncidents([]);
      setIncidentsLoading(false);
      setHotspotActions([]);
      setActionsLoading(false);
      return;
    }

    setIncidentsLoading(true);
    setActionsLoading(true);

    const unsubInc = subscribeIncidents(
      (rows) => {
        setIncidents(rows);
        setIncidentsLoading(false);
      },
      (err) => {
        setRuntimeError(err.message);
        setIncidentsLoading(false);
      },
      200,
      scopedProvince
    );

    const unsubActions = subscribeHotspotActions(
      (rows) => {
        setHotspotActions(rows);
        setActionsLoading(false);
      },
      (err) => {
        setRuntimeError(err.message);
        setActionsLoading(false);
      },
      scopedProvince
    );

    const unsubFields = subscribeFormFields(
      (fields) => setCustomFields(fields),
      (err) => setRuntimeError(err.message)
    );

    return () => {
      unsubInc();
      unsubActions();
      unsubFields();
    };
  }, [authReady, firebaseUser, isAuthorized, scopedProvince]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3800);
  };

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    return incidents.filter((inc) => {
      if (dateRange !== 'all') {
        const incDate = new Date(inc.incidentDate);
        const diffDays = (now.getTime() - incDate.getTime()) / (1000 * 60 * 60 * 24);
        if (dateRange === '7d' && diffDays > 7) return false;
        if (dateRange === '30d' && diffDays > 30) return false;
      }

      if (severityFilter === 'fatal' && !isFatalSeverity(inc.severity)) return false;
      if (
        severityFilter !== 'all' &&
        severityFilter !== 'fatal' &&
        inc.severity !== severityFilter
      ) {
        return false;
      }

      if (vehicleFilter !== 'all' && inc.vehicleType !== vehicleFilter) return false;

      if (q) {
        const hay = `${inc.caseCode} ${inc.emsRefCode || ''} ${inc.policeCaseNo || ''} ${inc.hospitalHn || ''} ${inc.province} ${inc.district} ${inc.locationDetail}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [incidents, searchQuery, severityFilter, vehicleFilter, dateRange]);

  const urgentFollowUpCount = useMemo(() => {
    return incidents.filter((inc) => {
      const s = getFollowUpAlertStatus(inc);
      return s === 'due7' || s === 'due30';
    }).length;
  }, [incidents]);

  const openActionCount = useMemo(() => {
    return hotspotActions.filter((a) => a.status !== 'done').length;
  }, [hotspotActions]);

  const handleExportCsv = async (format: AgencyReportFormat = 'rsoc_standard') => {
    if (!userProfile || filteredIncidents.length === 0) return;
    exportAgencyStandardCsv(format, filteredIncidents, customFields);
    await logCsvExport(filteredIncidents.length, userProfile).catch(() => null);
    const label =
      format === 'hospital_is' ? 'รายงาน รพ. (IS/Trauma CSV)' : 'รายงานมาตรฐาน ศปถ. (CSV)';
    showToast(`ส่งออก${label} จำนวน ${filteredIncidents.length} รายการเรียบร้อยแล้ว`);
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้');
    }
  };

  const handleDeleteIncident = async (inc: AccidentIncident) => {
    if (!userProfile) return;
    await deleteIncidentRecord(inc.id, inc.caseCode, userProfile);
    setDetailIncident(null);
    showToast(`ลบเคส ${inc.caseCode} เรียบร้อยแล้ว`);
  };

  // Loading auth gate
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            กำลังตรวจสอบสิทธิ์การเข้าถึงระบบคลาวด์...
          </p>
        </div>
      </div>
    );
  }

  // Unauthenticated screen
  if (!firebaseUser) {
    return (
      <div className="flex min-h-screen flex-col justify-between bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header className="flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
            RTI Surveillance 2565
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="สลับโหมดสีหน้าจอ"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-4xl flex-1 items-center px-6 py-12">
          <div className="grid w-full gap-8 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-7">
              <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
                ระบบสารสนเทศความปลอดภัยทางถนน · มาตรฐานปรับปรุง 27 มิถุนายน 2565
              </p>
              <h1 className="text-balance text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-slate-100">
                ระบบเก็บข้อมูลการบาดเจ็บและเสียชีวิตจากอุบัติเหตุทางถนนบนคลาวด์
              </h1>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                ออกแบบเพื่อเจ้าหน้าที่กู้ภัย พยาบาล ตำรวจ และศูนย์อำนวยการความปลอดภัยทางถนน
                รองรับการบันทึก 5 หมวดมาตรฐาน ปรับแต่งฟิลด์เพิ่มเติมได้ ปักหมุดจุดเสี่ยงบนแผนที่
                และแยกเก็บข้อมูลส่วนบุคคลตามหลัก PDPA บน Firebase Firestore
              </p>
              <div className="grid gap-3 pt-2 text-xs text-slate-600 sm:grid-cols-3 dark:text-slate-300">
                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">มาตรฐาน 27 มิ.ย. 65</p>
                  <p className="mt-1">ครบ 5 หมวดหลักและติดตาม 30 วัน</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">ความปลอดภัย PDPA</p>
                  <p className="mt-1">แยกเก็บข้อมูลบุคคลระดับเอกสาร</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">PWA ทุกแพลตฟอร์ม</p>
                  <p className="mt-1">ใช้งานได้ทั้งคอม แท็บเล็ต และมือถือ</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">
                ยืนยันตัวตนเพื่อเข้าใช้งานระบบ
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                เพื่อคุ้มครองข้อมูลส่วนบุคคลของผู้ประสบอุบัติเหตุ กรุณาเข้าสู่ระบบด้วยบัญชี Google ที่ได้รับสิทธิ์
              </p>

              {authError && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <LogIn className="h-4 w-4" />
                <span>เข้าสู่ระบบด้วย Google</span>
              </button>
            </div>
          </div>
        </main>

        <footer className="border-t border-slate-200 px-6 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          ระบบข้อมูลอุบัติเหตุทางถนน · มาตรฐานปรับปรุง 27 มิถุนายน 2565
        </footer>
        <OfflineIndicator />
      </div>
    );
  }

  // Authenticated but pending / suspended approval gate
  if (userProfile && !isAuthorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {userProfile.status === 'suspended'
              ? 'บัญชีของคุณถูกระงับสิทธิ์ชั่วคราว'
              : 'บัญชีอยู่ระหว่างรอผู้ดูแลระบบอนุมัติสิทธิ์'}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            เพื่อความปลอดภัยของข้อมูลผู้บาดเจ็บและเสียชีวิต กรุณาแจ้งผู้ดูแลระบบอนุมัติอีเมล{' '}
            <span className="font-mono font-medium">{userProfile.email}</span> ก่อนเข้าดูหรือบันทึกข้อมูล
          </p>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingAgency(true);
              try {
                await updateOwnProfile(userProfile.uid, userProfile.displayName, pendingAgency);
                showToast('อัปเดตชื่อหน่วยงานแล้ว');
              } finally {
                setSavingAgency(false);
              }
            }}
            className="mt-5 space-y-3"
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                ระบุชื่อหน่วยงาน / โรงพยาบาล / หน่วยกู้ภัยของคุณ
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.agencyMax}
                value={pendingAgency}
                onChange={(e) => setPendingAgency(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={savingAgency}
              className="min-h-[42px] w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600"
            >
              {savingAgency ? 'กำลังบันทึก...' : 'อัปเดตชื่อหน่วยงาน'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => void signOutUser()}
            className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const navItems: Array<{
    id: NavView;
    label: string;
    mobileLabel: string;
    icon: typeof Activity;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'แดชบอร์ด', mobileLabel: 'แดชบอร์ด', icon: Activity },
    { id: 'map', label: 'แผนที่จุดเสี่ยง', mobileLabel: 'แผนที่', icon: MapPin },
    {
      id: 'actions',
      label: 'กระดานแก้ไขจุดเสี่ยง',
      mobileLabel: 'แก้ไข',
      icon: ClipboardCheck,
      count: openActionCount,
    },
    {
      id: 'followup',
      label: 'คิวติดตาม 7/30 วัน',
      mobileLabel: 'ติดตาม',
      icon: CalendarClock,
      count: urgentFollowUpCount,
    },
    { id: 'haddon', label: 'รายงาน ศปถ. / Haddon', mobileLabel: 'ศปถ.', icon: FileSpreadsheet },
    { id: 'registry', label: 'ทะเบียนข้อมูล', mobileLabel: 'ทะเบียน', icon: ClipboardList },
    { id: 'admin', label: 'ตั้งค่า/สิทธิ์', mobileLabel: 'ตั้งค่า', icon: SlidersHorizontal },
  ];

  const mobileNavItems = navItems.filter((n) => n.id !== 'admin' && n.id !== 'actions');
  const activeNavTitle = navItems.find((n) => n.id === activeView)?.label || 'แดชบอร์ด';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 print:bg-white print:text-slate-900">
      {/* Desktop Sidebar (256px) */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <p className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
            RTI Surveillance 2565
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            มาตรฐาน 27 มิถุนายน 2565
          </p>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && item.count > 0 && (
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      active ? 'text-white' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    ({item.count})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {userProfile && (
          <div className="border-t border-slate-200 p-4 dark:border-slate-800">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {userProfile.displayName}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {userProfile.role === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'เจ้าหน้าที่ (Officer)'} ·{' '}
              {userProfile.agency}
            </p>
            <p className="mt-1 truncate text-[11px] font-medium text-sky-700 dark:text-sky-400">
              {scopedProvince ? `ขอบเขตข้อมูล: เฉพาะ จ.${scopedProvince}` : 'ขอบเขตข้อมูล: ทุกจังหวัด'}
            </p>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="mt-3 inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex min-w-0 flex-1 flex-col pb-20 lg:pb-0 print:pb-0 ${
          execSummaryOpen ? 'print:hidden' : ''
        }`}
      >
        {/* Top Bar (3-zone contract) */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:h-16 lg:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="font-semibold text-slate-900 whitespace-nowrap shrink-0 lg:hidden">
              RTI 2565
            </span>
            <span className="text-slate-300 lg:hidden" aria-hidden="true">/</span>
            <h1 className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {activeNavTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setExecSummaryOpen(true)}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 sm:px-3 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label="พิมพ์รายงานสรุปผู้บริหาร A4"
              title="พิมพ์รายงานสรุปผู้บริหาร A4 สำหรับประชุม ศปถ."
            >
              <Printer className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">สรุปผู้บริหาร A4</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('actions')}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border lg:hidden ${
                activeView === 'actions'
                  ? 'border-sky-600 bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              aria-label="กระดานติดตามการแก้ไขจุดเสี่ยง"
            >
              <ClipboardCheck className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border lg:hidden ${
                activeView === 'admin'
                  ? 'border-sky-600 bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              aria-label="ตั้งค่าและสิทธิ์ผู้ใช้งาน"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="สลับโหมดสีหน้าจอ"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingIncident(null);
                setEditingPII(null);
                setFormOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>บันทึกเหตุการณ์</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-6 print:max-w-none print:p-0">
          {runtimeError && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {runtimeError}
            </div>
          )}

          {activeView === 'dashboard' && (
            <RealTimeDashboard
              incidents={filteredIncidents}
              allIncidents={incidents}
              loading={incidentsLoading}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              severityFilter={severityFilter}
              onSeverityFilterChange={setSeverityFilter}
              vehicleFilter={vehicleFilter}
              onVehicleFilterChange={setVehicleFilter}
              dateRange={dateRange}
              onDateRangeChange={setDateRange}
              onSelectIncident={setDetailIncident}
              onOpenMap={() => setActiveView('map')}
              onCreateNew={() => {
                setEditingIncident(null);
                setEditingPII(null);
                setFormOpen(true);
              }}
              onExportCsv={(fmt) => void handleExportCsv(fmt)}
            />
          )}

          {activeView === 'map' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    แผนที่พิกัดจุดเกิดเหตุและจุดเสี่ยงอุบัติเหตุ
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    แสดงผลแบบเรียลไทม์ตามตัวกรอง ({filteredIncidents.length} จุดเกิดเหตุ)
                  </p>
                </div>
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="all">ความรุนแรงทั้งหมด</option>
                  <option value="fatal">เฉพาะเสียชีวิต</option>
                  <option value="severe">เฉพาะบาดเจ็บสาหัส</option>
                  <option value="moderate">เฉพาะปานกลาง</option>
                  <option value="minor">เฉพาะเล็กน้อย</option>
                </select>
              </div>
              <AccidentMap
                incidents={filteredIncidents}
                highlightedIncidentIds={highlightedMapIds}
                onSelectIncident={setDetailIncident}
                onAnalyzeSpot={(inc) => setSpotAnalyzeTarget(inc)}
              />
              <CorridorRankingPanel
                incidents={filteredIncidents}
                highlightedIds={highlightedMapIds}
                onHighlightIds={setHighlightedMapIds}
              />
              <MapHotspotAnalyzer
                incidents={filteredIncidents}
                spotTriggerIncident={spotAnalyzeTarget}
                onClearSpotTrigger={() => setSpotAnalyzeTarget(null)}
                onHighlightIncidentIds={setHighlightedMapIds}
                onSendToActionBoard={(prefill) => {
                  setActionPrefill(prefill);
                  setActiveView('actions');
                }}
              />
            </div>
          )}

          {activeView === 'actions' && userProfile && (
            <HotspotActionBoard
              actions={hotspotActions}
              incidents={incidents}
              currentUser={userProfile}
              loading={actionsLoading}
              prefillDraft={actionPrefill}
              onClearPrefill={() => setActionPrefill(null)}
              onNotify={showToast}
            />
          )}

          {activeView === 'followup' && userProfile && (
            <FollowUpQueueView
              incidents={incidents}
              currentUser={userProfile}
              onSelectIncident={setDetailIncident}
              onNotify={showToast}
            />
          )}

          {activeView === 'haddon' && userProfile && (
            <HaddonReportView
              incidents={filteredIncidents}
              allIncidents={incidents}
              hotspotActions={hotspotActions}
              currentUser={userProfile}
              dateRange={dateRange}
              onDateRangeChange={setDateRange}
              onExportCsv={(fmt) => void handleExportCsv(fmt)}
              onSelectIncident={setDetailIncident}
              onOpenExecutiveSummary={() => setExecSummaryOpen(true)}
              scopedProvince={scopedProvince}
              onNotify={showToast}
            />
          )}

          {activeView === 'registry' && (
            <CaseRegistryView
              incidents={filteredIncidents}
              customFields={customFields}
              loading={incidentsLoading}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              severityFilter={severityFilter}
              onSeverityFilterChange={setSeverityFilter}
              onSelectIncident={setDetailIncident}
              onCreateNew={() => {
                setEditingIncident(null);
                setEditingPII(null);
                setFormOpen(true);
              }}
              onExportCsv={(fmt) => void handleExportCsv(fmt)}
              onOpenCsvImport={() => setCsvImportOpen(true)}
              onOpenMerge={(items) => setMergeCandidates(items)}
            />
          )}

          {activeView === 'admin' && userProfile && (
            <AdminStudioView
              currentUser={userProfile}
              customFields={customFields}
              onNotify={showToast}
            />
          )}
        </main>
      </div>

      {/* Mobile PWA Bottom Tab Bar (Thumb Zone, <= 64px) */}
      <nav className="no-print fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                active
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">
                {item.mobileLabel}
                {item.count !== undefined && item.count > 0 ? ` (${item.count})` : ''}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {formOpen && userProfile && (
        <IncidentFormModal
          isOpen={formOpen}
          editingIncident={editingIncident}
          editingPII={editingPII}
          currentUser={userProfile}
          customFields={customFields}
          allIncidents={incidents}
          onClose={() => {
            setFormOpen(false);
            setEditingIncident(null);
            setEditingPII(null);
          }}
          onSaved={(msg) => showToast(msg)}
        />
      )}

      {detailIncident && userProfile && (
        <IncidentDetailModal
          incident={detailIncident}
          allIncidents={incidents}
          currentUser={userProfile}
          customFields={customFields}
          onClose={() => setDetailIncident(null)}
          onSelectIncident={(inc) => setDetailIncident(inc)}
          onEdit={(inc, pii) => {
            setDetailIncident(null);
            setEditingIncident(inc);
            setEditingPII(pii);
            setFormOpen(true);
          }}
          onDelete={(inc) => void handleDeleteIncident(inc)}
          onOpenMerge={(items) => {
            setDetailIncident(null);
            setMergeCandidates(items);
          }}
        />
      )}

      {csvImportOpen && userProfile && (
        <CsvImportModal
          isOpen={csvImportOpen}
          existingIncidents={incidents}
          currentUser={userProfile}
          scopedProvince={scopedProvince}
          onClose={() => setCsvImportOpen(false)}
          onImported={(msg) => showToast(msg)}
        />
      )}

      {execSummaryOpen && userProfile && (
        <ExecutiveSummaryModal
          isOpen={execSummaryOpen}
          incidents={incidents}
          hotspotActions={hotspotActions}
          currentUser={userProfile}
          scopedProvince={scopedProvince}
          onClose={() => setExecSummaryOpen(false)}
        />
      )}

      {mergeCandidates && userProfile && (
        <CaseMergeModal
          incidents={mergeCandidates}
          currentUser={userProfile}
          onClose={() => setMergeCandidates(null)}
          onMerged={(msg) => showToast(msg)}
        />
      )}

      {toastMsg && (
        <div
          role="status"
          className="no-print fixed right-4 top-20 z-50 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:border-slate-700 dark:bg-sky-600"
        >
          {toastMsg}
        </div>
      )}

      <OfflineIndicator currentUser={userProfile} onSynced={showToast} />
    </div>
  );
}
