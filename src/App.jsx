import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Headphones,
  Crown,
  TableProperties,
  Users,
  RefreshCw,
  Settings,
  Sun,
  Moon,
  LogOut,
  User,
  Menu,
  ChevronLeft,
  ChevronRight,
  Database,
  X,
  Activity,
  AlertTriangle,
  CalendarDays,
  Clock,
  Image as ImageIcon,
  Upload,
  Trash2,
  Flag,
  Bell,
  Layers,
  BarChart3,
  ExternalLink,
  ChevronDown,
  UserCog,
} from 'lucide-react';
import {
  readExcel,
  fetchGoogleSheet,
  readExcelRawMatrix,
  fetchGoogleSheetRawMatrix,
  parseBd3ResultsMatrix,
  parseDataFallosMatrix,
  parseParametrosAuditoriaMatrix,
  parsePlanillaSheetMatrix,
} from './utils/readExcel';
import { parseErrorDate } from './utils/dateUtils';
import {
  applyGlobalAccentTheme,
  loadAccentTheme,
} from './utils/themeAccent';
import { supabase, isSupabaseConfigured } from './utils/supabaseClient';
import { getFlag } from './pages/Operators';
import TablaResultados from './pages/TablaResultados';
import VentasMes from './pages/VentasMes';
import Planilla from './pages/Planilla';
import OrdenesCampanas from './pages/OrdenesCampanas';
import ReporteCampanas from './pages/ReporteCampanas';
import Errores from './pages/Errores';
import Reportes from './pages/Reportes';
import PerfilOperador from './pages/PerfilOperador';
import Usuarios from './pages/Usuarios';
import Login from './pages/Login';
import ImportHoursCard from './components/ImportHoursCard';
import ReportOrderModal from './components/ReportOrderModal';
import ProfileModal from './components/ProfileModal';
import ToolsDrawer, {
  DEFAULT_APP_RESOURCES,
  normalizeAppResources,
} from './components/ToolsDrawer';
import './App.css';

const DEFAULT_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1r586X_ibh0v3q79aaRBGsysxL8ibishyHgKvHZ0fz3A/edit?gid=1144886370#gid=1144886370';

const DEFAULT_ERRORS_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1GfGM3Q_Nqf6juWcJog0ArCRb3CfyrPByPKPtjFvzhRQ/edit?gid=1935832559#gid=1935832559';
const DEFAULT_ERRORS_TAB = 'DataFallos';
const DEFAULT_PARAMS_TAB = 'ParametrosAuditoria';

const GLOBAL_BG_OPTIONS = [
  { id: 'rocas', label: 'Rocas Grises' },
  { id: 'aurora', label: 'Aurora Tech' },
  { id: 'minimalista', label: 'Minimalista' },
];

const DEFAULT_RATES = {
  CHILE: 980.39,
  COLOMBIA: 4200.0,
  'COSTA RICA': 515.0,
  ECUADOR: 1.0,
  MEXICO: 19.8,
  PSMEXICO: 19.8,
  PARAGUAY: 7800.0,
  PERU: 3.75,
  URUGUAY: 41.5,
  DEFAULT: 980.39,
};

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function cleanOperatorCode(rawCode) {
  if (!rawCode) return '';
  return String(rawCode).replace(/\s+/g, '').trim().toUpperCase();
}

function getRowValue(row, possibleKeys) {
  if (!row) return '';
  const rowKeys = Object.keys(row);
  for (const candidate of possibleKeys) {
    const foundKey = rowKeys.find(
      (k) => normalizeText(k) === normalizeText(candidate)
    );
    if (foundKey !== undefined && row[foundKey] !== undefined && row[foundKey] !== '') {
      return row[foundKey];
    }
  }
  return '';
}

function findOperatorCodeInRow(row, preferredKeys) {
  if (!row) return '';
  const byKey = getRowValue(row, preferredKeys);
  if (byKey && /[A-Z0-9]+-\d+/i.test(String(byKey))) {
    return cleanOperatorCode(byKey);
  }
  for (const val of Object.values(row)) {
    const str = String(val || '').trim();
    if (/^(PEROP|COLOP|MEXOP|ECUOP|[A-Z]{3,8}[0-9A-Z]*-\d+)$/i.test(str)) {
      return cleanOperatorCode(str);
    }
  }
  return cleanOperatorCode(byKey);
}

function parsePrice(rawPrice) {
  if (typeof rawPrice === 'number') return Number.isFinite(rawPrice) ? rawPrice : 0;
  if (!rawPrice) return 0;
  const str = String(rawPrice).trim();
  const cleaned = str
    .replace(/[^\d.,-]/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function classifyStatus(rawStatus, rawSubStatus) {
  const subCode = String(rawSubStatus || '').match(/\b(501|503|505|508|517|527|534|535|601|602|607|612|613|614|616)\b/);
  if (subCode) {
    return subCode[1].startsWith('5') ? 'reject' : 'trash';
  }
  const st = normalizeText(`${rawStatus || ''} ${rawSubStatus || ''}`);
  if (!st || st.includes('approv') || st.includes('aprob') || st.includes('venta') || st.includes('confirm')) {
    return 'approve';
  }
  if (
    st.includes('trash') ||
    st.includes('basura') ||
    st.includes('spam') ||
    st.includes('duplic') ||
    st.includes('test') ||
    st.includes('invalid') ||
    st.includes('fake')
  ) {
    return 'trash';
  }
  if (
    st.includes('reject') ||
    st.includes('rechaz') ||
    st.includes('cancel') ||
    st.includes('anulad') ||
    st.includes('deneg')
  ) {
    return 'reject';
  }
  return 'pending';
}

function resolveTeamLeaderByName(rawTl, knownTeamLeaders) {
  const raw = String(rawTl || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const normRaw = normalizeText(raw);

  // 1. Coincidencia exacta normalizada
  const exact = knownTeamLeaders.find((tl) => normalizeText(tl) === normRaw);
  if (exact) return exact;

  // 2. Coincidencia por primer nombre + último apellido
  const rawTokens = normRaw.split(' ').filter(Boolean);
  if (rawTokens.length >= 2) {
    const rawFirstLast = `${rawTokens[0]} ${rawTokens[rawTokens.length - 1]}`;
    const byFirstLast = knownTeamLeaders.find((tl) => {
      const tlTokens = normalizeText(tl).split(' ').filter(Boolean);
      if (tlTokens.length < 2) return false;
      const tlFirstLast = `${tlTokens[0]} ${tlTokens[tlTokens.length - 1]}`;
      return tlFirstLast === rawFirstLast;
    });
    if (byFirstLast) return byFirstLast;
  }

  // 3. Coincidencia parcial (uno contiene al otro)
  const partial = knownTeamLeaders.find((tl) => {
    const normTl = normalizeText(tl);
    return normTl.includes(normRaw) || normRaw.includes(normTl);
  });
  if (partial) return partial;

  return raw;
}

function buildBd3Snapshot(rows = []) {
  const snap = {};
  rows.forEach((r) => {
    const code = cleanOperatorCode(r.usuario);
    if (!code) return;
    const ventas = Number(r.ventas) || 0;
    const reject = Number(r.reject) || 0;
    const trash = Number(r.trash) || 0;
    const total = ventas + reject + trash;
    const approvePct = total > 0 ? (ventas / total) * 100 : 0;
    const checkUsd = Number(r.check) || 0;
    snap[code] = {
      approvePct: Number(approvePct.toFixed(2)),
      ventas,
      checkUsd: Number(checkUsd.toFixed(2)),
    };
  });
  return snap;
}

function ReindeerLoader({ subtitle = 'Cargando datos operativos...' }) {
  return (
    <div className="gtl-login-wrapper">
      <div
        className="gtl-card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          padding: '30px 42px',
          textAlign: 'center',
          minWidth: '280px',
        }}
      >
        <div className="gtl-reindeer-runner">
          <svg
            width="84"
            height="84"
            viewBox="0 0 84 84"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Astas */}
            <path
              d="M32 24 C28 16, 22 14, 18 10 M26 16 C27 12, 29 10, 31 8 M52 24 C56 16, 62 14, 66 10 M58 16 C57 12, 55 10, 53 8"
              stroke="#D97706"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            {/* Orejas */}
            <ellipse cx="28" cy="27" rx="5" ry="3" transform="rotate(-25 28 27)" fill="#92400E" />
            <ellipse cx="56" cy="27" rx="5" ry="3" transform="rotate(25 56 27)" fill="#92400E" />
            {/* Cuerpo corriendo */}
            <ellipse cx="42" cy="52" rx="18" ry="11" fill="#B45309" />
            {/* Patas en trote */}
            <path
              d="M30 60 L22 72 M36 61 L33 74 M48 61 L52 74 M54 60 L63 71"
              stroke="#78350F"
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Cola */}
            <circle cx="23" cy="48" r="3.5" fill="#FEF3C7" />
            {/* Cabeza */}
            <circle cx="42" cy="34" r="14" fill="#B45309" />
            {/* Hocico */}
            <ellipse cx="42" cy="40" rx="8" ry="5.5" fill="#FDE68A" />
            {/* Nariz roja brillante */}
            <circle cx="42" cy="39" r="4" fill="#F43F5E" />
            <circle cx="40.8" cy="37.8" r="1.2" fill="#FDA4AF" />
            {/* Ojos */}
            <circle cx="36.5" cy="31.5" r="2" fill="#0F172A" />
            <circle cx="47.5" cy="31.5" r="2" fill="#0F172A" />
            {/* Bufanda Tech Cyan */}
            <path
              d="M31 44 Q42 49 53 44"
              stroke="#06B6D4"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="gtl-reindeer-shadow" />
        <div
          style={{
            fontWeight: 800,
            fontSize: '18px',
            color: 'var(--accent-Warm)',
            letterSpacing: '0.02em',
          }}
        >
          Ya casi llego! JO JO JO
        </div>
        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
          {subtitle}
        </div>
      </div>
    </div>
  );
}

const DEFAULT_AVATAR = { type: 'color', color: '#06B6D4', imageData: '' };
const DEFAULT_UI_PREFS = {
  theme: 'light',
  bgPreset: 'minimalista',
  customBg: '',
  avatar: DEFAULT_AVATAR,
};

function normalizeBgPreset(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (!val || val === 'minimalista') return 'minimalista';
  if (val === 'rocas grises' || val === 'rocas') return 'rocas';
  if (val === 'aurora tech' || val === 'aurora') return 'aurora';
  if (val === 'custom') return 'custom';
  return 'minimalista';
}

function normalizeUiPrefs(rawPrefs) {
  const p = rawPrefs && typeof rawPrefs === 'object' ? rawPrefs : {};
  const customBg = typeof p.customBg === 'string' ? p.customBg : '';
  let bgPreset = normalizeBgPreset(p.bgPreset);
  if (bgPreset === 'custom' && !customBg) bgPreset = 'minimalista';
  const avatarObj = p.avatar && typeof p.avatar === 'object' ? p.avatar : {};
  return {
    theme: p.theme === 'dark' ? 'dark' : 'light',
    bgPreset,
    customBg,
    avatar: {
      type: avatarObj.type === 'image' && avatarObj.imageData ? 'image' : 'color',
      color: avatarObj.color || '#06B6D4',
      imageData: avatarObj.imageData || '',
    },
  };
}

export default function App() {
  const [theme, setTheme] = useState('light');
  const [bgMode, setBgMode] = useState('minimalista');
  const [customBgData, setCustomBgData] = useState('');
  const [userAvatar, setUserAvatar] = useState(DEFAULT_AVATAR);
  const [showBgMenu, setShowBgMenu] = useState(false);
  const customBgInputRef = useRef(null);
  const bgMenuRef = useRef(null);

  // Accesos globales: Formularios + Herramientas
  const [appResources, setAppResources] = useState(DEFAULT_APP_RESOURCES);
  const [showFormsMenu, setShowFormsMenu] = useState(false);
  const [showToolsDrawer, setShowToolsDrawer] = useState(false);
  const formsMenuRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (bgMenuRef.current && !bgMenuRef.current.contains(e.target)) {
        setShowBgMenu(false);
      }
      if (formsMenuRef.current && !formsMenuRef.current.contains(e.target)) {
        setShowFormsMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let cancelled = false;
    supabase
      .from('app_resources')
      .select('*')
      .eq('id', 'global')
      .single()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error && data) {
          setAppResources(normalizeAppResources(data));
        }
      })
      .catch(() => {
        // Fallback silencioso a datos precargados
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Autenticación y Perfil Supabase
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [userProfile, setUserProfile] = useState(null);
  const [profileError, setProfileError] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [tlOverrides, setTlOverrides] = useState([]);
  const [monthlyBi4Summary, setMonthlyBi4Summary] = useState([]);

  const applyUiPrefsToState = (rawPrefs) => {
    const normalized = normalizeUiPrefs(rawPrefs);
    setTheme(normalized.theme);
    setBgMode(normalized.bgPreset);
    setCustomBgData(normalized.customBg);
    setUserAvatar(normalized.avatar);
    return normalized;
  };

  const resetVisualDefaults = () => {
    applyUiPrefsToState(DEFAULT_UI_PREFS);
  };

  const saveUserPreferences = async (partialPrefs) => {
    const currentPrefs = {
      theme,
      bgPreset: bgMode,
      customBg: customBgData,
      avatar: userAvatar,
    };
    const nextPrefs = applyUiPrefsToState({ ...currentPrefs, ...partialPrefs });
    setUserProfile((prev) =>
      prev ? { ...prev, ui_preferences: nextPrefs } : prev
    );

    if (supabase && session?.user?.id) {
      const { error } = await supabase
        .from('profiles')
        .update({ ui_preferences: nextPrefs })
        .eq('id', session.user.id);
      if (error) {
        console.error('Error guardando ui_preferences en Supabase:', error);
      }
    }
  };

  const handleCustomBgUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      try {
        const maxWidth = 1280;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetWidth = Math.round(img.width * scale);
        const targetHeight = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.72);
        saveUserPreferences({ bgPreset: 'custom', customBg: compressedDataUrl });
        setShowBgMenu(false);
      } catch (err) {
        console.error('Error al comprimir/guardar imagen de fondo:', err);
      } finally {
        URL.revokeObjectURL(objectUrl);
        e.target.value = '';
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      e.target.value = '';
    };
    img.src = objectUrl;
  };

  const handleRemoveCustomBg = (e) => {
    e.stopPropagation();
    saveUserPreferences({ bgPreset: 'minimalista', customBg: '' });
  };

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data?.session ?? null);
      if (!data?.session) {
        setAuthLoading(false);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession ?? null);
        if (!nextSession) {
          setUserProfile(null);
          setProfileError('');
          resetVisualDefaults();
          setAuthLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const loadUserProfile = async (user) => {
    if (!user?.id || !supabase) return;
    setAuthLoading(true);
    setProfileError('');

    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, role, operator_code, team_leader_name, display_name, avatar_url, deleted_at, ui_preferences')
      .eq('id', user.id)
      .maybeSingle();

    if (error || !data) {
      console.error('Error cargando perfil:', error || 'Perfil no encontrado (data = null)');
      const detail = error
        ? `${error.message || 'Error desconocido'}${error.code ? ` (Código: ${error.code})` : ''}`
        : `No se encontró registro en public.profiles para id=${user.id} (verifica políticas RLS o existencia de la fila).`;
      setProfileError(detail);
      resetVisualDefaults();
      setUserProfile({
        username: user.email?.split('@')[0] || 'Usuario',
        role: 'operador',
        operator_code: '',
        team_leader_name: '',
        display_name: '',
        avatar_url: '',
        ui_preferences: DEFAULT_UI_PREFS,
      });
    } else if (data.deleted_at) {
      setLoginNotice('Esta cuenta ha sido desactivada por el administrador.');
      await supabase.auth.signOut();
      setSession(null);
      setUserProfile(null);
      resetVisualDefaults();
      setAuthLoading(false);
      return;
    } else {
      setLoginNotice('');
      const appliedPrefs = applyUiPrefsToState(data.ui_preferences);
      setUserProfile({
        username:
          String(data.username || '').trim() ||
          user.email?.split('@')[0] ||
          'Usuario',
        role: String(data.role || 'operador').trim().toLowerCase(),
        operator_code: cleanOperatorCode(data.operator_code),
        team_leader_name: String(data.team_leader_name || '').trim(),
        display_name: String(data.display_name || '').trim(),
        avatar_url: String(data.avatar_url || '').trim(),
        ui_preferences: appliedPrefs,
      });
    }
    setAuthLoading(false);
  };

  const loadTlOverrides = async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('username, operator_code, team_leader_name')
      .is('deleted_at', null)
      .not('team_leader_name', 'is', null);

    if (!error && Array.isArray(data)) {
      setTlOverrides(data);
    }
  };

  const loadCurrentMonthBi4 = async () => {
    if (!supabase) return;
    const now = new Date();
    const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const { data, error } = await supabase
      .from('monthly_bi4_summary')
      .select('*')
      .eq('period_key', periodKey);
    if (!error && Array.isArray(data)) {
      setMonthlyBi4Summary(data);
    }
  };

  useEffect(() => {
    if (!session?.user?.id || !supabase) return;
    loadUserProfile(session.user);
    loadTlOverrides();
    loadCurrentMonthBi4();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  const userRole = String(userProfile?.role || 'operador').trim().toLowerCase();
  const accentUserKey = session?.user?.id || userProfile?.username || 'default';

  useEffect(() => {
    const savedAccent = loadAccentTheme(accentUserKey);
    applyGlobalAccentTheme(savedAccent);
  }, [accentUserKey]);

  // Navegación del Sidebar y Vistas (persistida en localStorage para sobrevivir a F5)
  const [activeView, setActiveView] = useState(() => {
    try {
      const saved = localStorage.getItem('gtl_active_view');
      const normalized = saved === 'tablaResultados' ? 'resultados' : saved;
      const validViews = [
        'resultados',
        'ventasMes',
        'planilla',
        'ordenesCampanas',
        'reporteCampanas',
        'errores',
        'reportes',
        'usuarios',
        'perfil',
      ];
      return validViews.includes(normalized) ? normalized : 'resultados';
    } catch {
      return 'resultados';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('gtl_active_view', activeView);
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, [activeView]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 1150
  );
  const manualSidebarCollapsedRef = useRef(false);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth <= 1150) {
        setSidebarCollapsed(true);
      } else {
        setSidebarCollapsed(manualSidebarCollapsedRef.current);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [selectedOperatorCode, setSelectedOperatorCode] = useState(null);
  const [selectedProfileCode, setSelectedProfileCode] = useState('');
  const [resultsResetTrigger, setResultsResetTrigger] = useState(0);

  // Sistema interno de Reportes de Órdenes + Realtime
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportModalInitial, setReportModalInitial] = useState({
    orderId: '',
    campaign: '',
  });
  const [unreadReportsCount, setUnreadReportsCount] = useState(0);
  const [reportsRealtimeKey, setReportsRealtimeKey] = useState(0);
  const [realtimeToast, setRealtimeToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showRealtimeToast = (title, message) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setRealtimeToast({ id: Date.now(), title, message });
    toastTimerRef.current = setTimeout(() => {
      setRealtimeToast(null);
    }, 6000);
  };

  const openReportOrderModal = ({ orderId = '', campaign = '' } = {}) => {
    setReportModalInitial({ orderId, campaign });
    setShowReportModal(true);
  };

  // Asegurar vista permitida según rol (y bloquear Operadores / Team Leaders para todos)
  useEffect(() => {
    if (activeView === 'operadores' || activeView === 'teamLeaders') {
      setActiveView('resultados');
      setSelectedOperatorCode(null);
      return;
    }
    if (!userProfile) return;
    const publicViews = ['resultados', 'ventasMes', 'errores', 'reportes', 'perfil'];
    if (userRole === 'operador') {
      if (!publicViews.includes(activeView)) {
        setActiveView('resultados');
      }
      setShowConfigModal(false);
      setSelectedOperatorCode(null);
    } else if (userRole === 'tl') {
      setShowConfigModal(false);
      if (activeView === 'usuarios') {
        setActiveView('resultados');
      }
    }
  }, [userProfile, userRole, activeView]);

  // Bases de datos
  const [bd1Data, setBd1Data] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gestiontl_cache_bd1') || '[]');
    } catch {
      return [];
    }
  });
  const [bd2Data, setBd2Data] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gestiontl_cache_bd2') || '[]');
    } catch {
      return [];
    }
  });
  const [bd3Data, setBd3Data] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gestiontl_cache_bd3') || '[]');
    } catch {
      return [];
    }
  });
  const [prevBd3Map, setPrevBd3Map] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gestiontl_prev_bd3') || '{}');
    } catch {
      return {};
    }
  });
  const [fallosData, setFallosData] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gestiontl_cache_fallos') || '[]');
    } catch {
      return [];
    }
  });
  const [parametrosAuditoria, setParametrosAuditoria] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gestiontl_cache_parametros') || '[]');
    } catch {
      return [];
    }
  });
  const [planillaSheetData, setPlanillaSheetData] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gestiontl_cache_planilla') || '[]');
    } catch {
      return [];
    }
  });

  const [sheetUrl, setSheetUrl] = useState(() => {
    const saved = localStorage.getItem('gestiontl_sheet_url');
    if (!saved || saved.includes('1RLIyRwIuMcqxDhictdn4U30bYNNaLa1LdszB4PILV-U')) {
      return DEFAULT_SHEET_URL;
    }
    return saved;
  });
  const [errorsSheetUrl, setErrorsSheetUrl] = useState(() => {
    const saved = localStorage.getItem('gestiontl_errors_sheet_url');
    return saved && saved.trim() ? saved.trim() : DEFAULT_ERRORS_SHEET_URL;
  });
  const [bd1SheetName, setBd1SheetName] = useState(
    () => localStorage.getItem('gestiontl_bd1_tab') || 'BD1'
  );
  const [bd2SheetName, setBd2SheetName] = useState(
    () => localStorage.getItem('gestiontl_bd2_tab') || 'BD2'
  );
  const [bd3SheetName, setBd3SheetName] = useState(
    () => localStorage.getItem('gestiontl_bd3_tab') || 'BD3_Resultados'
  );
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [sheetsSyncError, setSheetsSyncError] = useState('');
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });
  const [lastSyncTime, setLastSyncTime] = useState(
    () => localStorage.getItem('gestiontl_last_sync_time') || ''
  );
  const lastSyncTimeRef = useRef(lastSyncTime);
  lastSyncTimeRef.current = lastSyncTime;
  const bd3DataRef = useRef(bd3Data);
  bd3DataRef.current = bd3Data;

  const [countryRates, setCountryRates] = useState(() => {
    const saved = localStorage.getItem('gestiontl_rates');
    if (saved) {
      try {
        return { ...DEFAULT_RATES, ...JSON.parse(saved) };
      } catch {
        return DEFAULT_RATES;
      }
    }
    return DEFAULT_RATES;
  });

  useEffect(() => {
    localStorage.setItem('gestiontl_rates', JSON.stringify(countryRates));
  }, [countryRates]);

  useEffect(() => {
    localStorage.setItem('gestiontl_sheet_url', sheetUrl);
    localStorage.setItem(
      'gestiontl_errors_sheet_url',
      errorsSheetUrl.trim() || DEFAULT_ERRORS_SHEET_URL
    );
    localStorage.setItem('gestiontl_bd1_tab', bd1SheetName);
    localStorage.setItem('gestiontl_bd2_tab', bd2SheetName);
    localStorage.setItem('gestiontl_bd3_tab', bd3SheetName);
  }, [sheetUrl, errorsSheetUrl, bd1SheetName, bd2SheetName, bd3SheetName]);

  const getRateForCountry = (countryName) => {
    const key = String(countryName || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
    const rate = Number(countryRates[key]);
    if (rate > 0) return rate;
    return Number(countryRates.DEFAULT) > 0 ? Number(countryRates.DEFAULT) : 980.39;
  };

  const handleSyncGoogleSheets = async (silent = false) => {
    const targetSheetUrl = sheetUrl.trim() || DEFAULT_SHEET_URL;
    const targetErrorsUrl = errorsSheetUrl.trim() || DEFAULT_ERRORS_SHEET_URL;

    try {
      setLoadingSheets(true);
      setSheetsSyncError('');
      if (!silent) setStatusMessage({ type: '', text: '' });

      const fetchBd1Task = async () => {
        try {
          return await fetchGoogleSheet(targetSheetUrl, bd1SheetName);
        } catch {
          const altTab = bd1SheetName === 'BD1' ? 'BD' : 'BD1';
          return await fetchGoogleSheet(targetSheetUrl, altTab);
        }
      };

      const fetchMetaTask = async () => {
        try {
          return await fetchGoogleSheetRawMatrix(targetSheetUrl, 'Meta');
        } catch {
          return [];
        }
      };

      const [bd1Res, bd2Res, bd3Res, fallosRes, paramsRes, planillaRes, metaRes] = await Promise.allSettled([
        fetchBd1Task(),
        fetchGoogleSheet(targetSheetUrl, bd2SheetName),
        fetchGoogleSheetRawMatrix(targetSheetUrl, bd3SheetName).then((raw) =>
          parseBd3ResultsMatrix(raw)
        ),
        fetchGoogleSheetRawMatrix(targetErrorsUrl, DEFAULT_ERRORS_TAB).then((raw) =>
          parseDataFallosMatrix(raw)
        ),
        fetchGoogleSheetRawMatrix(targetErrorsUrl, DEFAULT_PARAMS_TAB).then((raw) =>
          parseParametrosAuditoriaMatrix(raw)
        ),
        fetchGoogleSheetRawMatrix(targetSheetUrl, 'Planilla').then((raw) =>
          parsePlanillaSheetMatrix(raw)
        ),
        fetchMetaTask(),
      ]);

      const rowsBd1 = bd1Res.status === 'fulfilled' ? bd1Res.value : [];
      const rowsBd2 = bd2Res.status === 'fulfilled' ? bd2Res.value : [];
      const rowsBd3 = bd3Res.status === 'fulfilled' ? bd3Res.value : [];
      const rowsFallos = fallosRes.status === 'fulfilled' ? fallosRes.value : [];
      const rowsParams = paramsRes.status === 'fulfilled' ? paramsRes.value : [];
      const rowsPlanilla = planillaRes.status === 'fulfilled' ? planillaRes.value : [];
      const metaRows = metaRes.status === 'fulfilled' ? metaRes.value : [];

      const syncErrors = [];
      if (bd1Res.status === 'rejected') {
        syncErrors.push(`BD1: ${bd1Res.reason?.message || 'Error de conexión'}`);
      }
      if (bd2Res.status === 'rejected') {
        syncErrors.push(`BD2: ${bd2Res.reason?.message || 'Error de conexión'}`);
      }
      if (fallosRes.status === 'rejected') {
        console.error('Error sincronizando ErroresOperadores (DataFallos):', fallosRes.reason);
        syncErrors.push(
          `ErroresOperadores (${DEFAULT_ERRORS_TAB}): ${fallosRes.reason?.message || 'Conexión rechazada (verifica permisos de lectura del Google Sheet)'
          }`
        );
      }
      if (paramsRes.status === 'rejected') {
        console.error('Error sincronizando ParametrosAuditoria:', paramsRes.reason);
        syncErrors.push(
          `ErroresOperadores (${DEFAULT_PARAMS_TAB}): ${paramsRes.reason?.message || 'Conexión rechazada'
          }`
        );
      }

      if (rowsBd1.length > 0) {
        setBd1Data(rowsBd1);
        localStorage.setItem('gestiontl_cache_bd1', JSON.stringify(rowsBd1));
      }
      if (rowsBd2.length > 0) {
        setBd2Data(rowsBd2);
        localStorage.setItem('gestiontl_cache_bd2', JSON.stringify(rowsBd2));
      }
      if (rowsBd3.length > 0) {
        if (bd3Data.length > 0) {
          const prevSnap = buildBd3Snapshot(bd3Data);
          const nextSnap = buildBd3Snapshot(rowsBd3);
          if (JSON.stringify(prevSnap) !== JSON.stringify(nextSnap)) {
            setPrevBd3Map(prevSnap);
            localStorage.setItem('gestiontl_prev_bd3', JSON.stringify(prevSnap));
          }
        }
        setBd3Data(rowsBd3);
        localStorage.setItem('gestiontl_cache_bd3', JSON.stringify(rowsBd3));
      }
      if (rowsFallos.length > 0) {
        setFallosData(rowsFallos);
        localStorage.setItem('gestiontl_cache_fallos', JSON.stringify(rowsFallos));
      }
      if (rowsParams.length > 0) {
        setParametrosAuditoria(rowsParams);
        localStorage.setItem('gestiontl_cache_parametros', JSON.stringify(rowsParams));
      }
      if (rowsPlanilla.length > 0) {
        setPlanillaSheetData(rowsPlanilla);
        localStorage.setItem('gestiontl_cache_planilla', JSON.stringify(rowsPlanilla));
      }

      if (syncErrors.length > 0) {
        const errMsg = syncErrors.join(' | ');
        setSheetsSyncError(errMsg);
        if (!silent) {
          setStatusMessage({ type: 'error', text: errMsg });
        }
      } else {
        const metaTime = String(metaRows?.[0]?.[0] ?? '').trim();
        const fallbackLocalTime = new Intl.DateTimeFormat('es-PE', {
          timeZone: 'America/Lima',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date());
        const resolvedTime = metaTime || fallbackLocalTime;
        setLastSyncTime(resolvedTime);
        localStorage.setItem('gestiontl_last_sync_time', resolvedTime);

        if (!silent) {
          setStatusMessage({
            type: 'success',
            text: `Sincronización exitosa: ${rowsBd1.length} BD1, ${rowsBd2.length} BD2, ${rowsBd3.length} BD3, ${rowsFallos.length} fallos y ${rowsParams.length} parámetros.`,
          });
        }
      }
    } catch (error) {
      const msg = error?.message || 'Error al conectar con Google Sheets.';
      setSheetsSyncError(msg);
      if (!silent) {
        setStatusMessage({
          type: 'error',
          text: msg,
        });
      }
    } finally {
      setLoadingSheets(false);
    }
  };

  useEffect(() => {
    if (session) {
      handleSyncGoogleSheets(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // Auto-detección cada 60s de cambios en Meta!A1 para actualizar BD3_Resultados en tiempo real
  useEffect(() => {
    if (!session) return;

    const intervalId = setInterval(async () => {
      try {
        const targetSheetUrl = sheetUrl.trim() || DEFAULT_SHEET_URL;
        const metaRows = await fetchGoogleSheetRawMatrix(targetSheetUrl, 'Meta');
        const metaTime = String(metaRows?.[0]?.[0] ?? '').trim();
        if (!metaTime || metaTime === lastSyncTimeRef.current) return;

        setLastSyncTime(metaTime);
        localStorage.setItem('gestiontl_last_sync_time', metaTime);

        const rawBd3 = await fetchGoogleSheetRawMatrix(targetSheetUrl, bd3SheetName);
        const rowsBd3 = parseBd3ResultsMatrix(rawBd3);
        if (rowsBd3.length > 0) {
          const currentBd3 = bd3DataRef.current || [];
          if (currentBd3.length > 0) {
            const prevSnap = buildBd3Snapshot(currentBd3);
            const nextSnap = buildBd3Snapshot(rowsBd3);
            if (JSON.stringify(prevSnap) !== JSON.stringify(nextSnap)) {
              setPrevBd3Map(prevSnap);
              localStorage.setItem('gestiontl_prev_bd3', JSON.stringify(prevSnap));
            }
          }
          setBd3Data(rowsBd3);
          localStorage.setItem('gestiontl_cache_bd3', JSON.stringify(rowsBd3));
        }
      } catch {
        // Polling silencioso: ignorar fallos temporales
      }
    }, 60000);

    return () => clearInterval(intervalId);
  }, [session, sheetUrl, bd3SheetName]);

  const handleFileUpload = async (e, type) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (type === 'bd1') {
        const rows = await readExcel(file);
        setBd1Data(rows);
        localStorage.setItem('gestiontl_cache_bd1', JSON.stringify(rows));
        setStatusMessage({
          type: 'success',
          text: `Archivo ${file.name} cargado correctamente (${rows.length} filas).`,
        });
      } else if (type === 'bd2') {
        const rows = await readExcel(file);
        setBd2Data(rows);
        localStorage.setItem('gestiontl_cache_bd2', JSON.stringify(rows));
        setStatusMessage({
          type: 'success',
          text: `Archivo ${file.name} cargado correctamente (${rows.length} filas).`,
        });
      } else {
        const rawMatrix = await readExcelRawMatrix(file);
        const rows = parseBd3ResultsMatrix(rawMatrix);
        if (rows.length > 0 && bd3Data.length > 0) {
          const prevSnap = buildBd3Snapshot(bd3Data);
          const nextSnap = buildBd3Snapshot(rows);
          if (JSON.stringify(prevSnap) !== JSON.stringify(nextSnap)) {
            setPrevBd3Map(prevSnap);
            localStorage.setItem('gestiontl_prev_bd3', JSON.stringify(prevSnap));
          }
        }
        setBd3Data(rows);
        localStorage.setItem('gestiontl_cache_bd3', JSON.stringify(rows));
        setStatusMessage({
          type: 'success',
          text: `Archivo ${file.name} cargado correctamente (${rows.length} operadores).`,
        });
      }
    } catch (error) {
      setStatusMessage({
        type: 'error',
        text: `Error al leer ${file.name}: ${error.message}`,
      });
    }
  };

  const handleLogout = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUserProfile(null);
    resetVisualDefaults();
  };

  // Mapa de overrides de Team Leader desde Supabase (prioridad sobre BD2)
  const tlOverridesMap = useMemo(() => {
    const map = new Map();
    tlOverrides.forEach((p) => {
      const tlName = String(p.team_leader_name || '').trim();
      if (!tlName) return;
      const code = cleanOperatorCode(p.operator_code || p.username);
      if (code) map.set(code, tlName);
      const userCode = cleanOperatorCode(p.username);
      if (userCode) map.set(userCode, tlName);
    });
    return map;
  }, [tlOverrides]);

  // 1. Directorio de BD2 (aplicando prioridad de TL override desde profiles)
  const operatorDirectory = useMemo(() => {
    const map = new Map();
    bd2Data.forEach((row) => {
      const code = findOperatorCodeInRow(row, [
        'PEROP1AM',
        'USUARIO',
        'CODIGO',
        'CÓDIGO',
        'OPERATOR',
      ]);
      if (!code) return;

      const operatorName = String(
        getRowValue(row, ['ASESORES', 'ASESOR', 'OPERADOR', 'NOMBRE']) || code
      )
        .replace(/\s+/g, ' ')
        .trim();

      const bd2TeamLeader = String(
        getRowValue(row, ['TEAMLEADER', 'TEAM LEADER', 'TL', 'SUPERVISOR']) ||
        'Sin asignar'
      )
        .replace(/\s+/g, ' ')
        .trim();

      const overrideTl = tlOverridesMap.get(code);
      const teamLeader = overrideTl || bd2TeamLeader || 'Sin asignar';

      const rawCampaign =
        getRowValue(row, [
          'CAMPAÑA',
          'CAMPANA',
          'CAMPAIGN',
          'PAIS',
          'PAÍS',
          'COUNTRY',
        ]) ||
        (() => {
          const fuzzyKey = Object.keys(row).find((k) =>
            /campan|pais|country/i.test(normalizeText(k))
          );
          return fuzzyKey ? row[fuzzyKey] : '';
        })();

      const campaign = String(rawCampaign || '')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();

      const horario = String(
        getRowValue(row, ['HORARIO', 'TURNO', 'SHIFT']) || ''
      ).trim();

      const descanso = String(
        getRowValue(row, ['DESCANSO', 'DIA DE DESCANSO', 'DÍA DE DESCANSO', 'DAY OFF', 'OFF']) || ''
      )
        .trim()
        .toUpperCase();

      map.set(code, {
        usuario: code,
        operador: operatorName,
        teamLeader,
        campaign,
        turno: horario || '-',
        horario,
        descanso,
      });
    });
    return map;
  }, [bd2Data, tlOverridesMap]);

  // 2. Registros enriquecidos de BD1
  const enrichedRecords = useMemo(() => {
    return bd1Data.map((row) => {
      const usuario =
        findOperatorCodeInRow(row, [
          'Final status assigned by (operator)',
          'Operator',
          'Operador',
          'Usuario',
          'PEROP1AM',
        ]) || 'SIN_USUARIO';

      const info = operatorDirectory.get(usuario);

      const rawCountry = getRowValue(row, ['Country', 'Pais', 'País', 'Campaña']);
      const country = String(rawCountry || info?.campaign || 'Chile').trim();

      const rawStatus = String(getRowValue(row, ['Status', 'Estado']) || 'Approved').trim();
      const rawSubStatus = String(getRowValue(row, ['Sub Status', 'SubStatus', 'Sub Estado']) || '').trim();
      const category = classifyStatus(rawStatus, rawSubStatus);

      const finalPriceLocal = parsePrice(
        getRowValue(row, ['Final price', 'Price', 'Precio final', 'Importe'])
      );
      const rate = getRateForCountry(country);
      const priceUsd = finalPriceLocal > 0 ? finalPriceLocal / rate : 0;

      const orderNumber = getRowValue(row, ['Number', 'Index by partner', 'Orden', 'ID']);
      const indexByPartner = String(
        getRowValue(row, ['Index by partner', 'INDEX', 'Index']) || ''
      ).trim();
      const dateCrm = getRowValue(row, ['Date of creation in CRM', 'Date', 'Fecha']);
      const products = getRowValue(row, ['Products', 'Product lead', 'Producto']);
      const comment = String(getRowValue(row, ['Comment', 'Comentario', 'Comentarios', 'Observacion']) || '').trim();

      const to = getRowValue(row, ['to', 'To', 'TO']);
      const from = getRowValue(row, ['from', 'From', 'FROM']);

      const overrideTl = tlOverridesMap.get(usuario);
      return {
        usuario,
        operador: info ? info.operador : usuario,
        teamLeader: overrideTl || (info ? info.teamLeader : 'Sin asignar'),
        country,
        rawStatus,
        rawSubStatus,
        category,
        finalPriceLocal,
        priceUsd,
        orderNumber,
        indexByPartner,
        dateCrm,
        products,
        comment,
        to,
        from,
      };
    });
  }, [bd1Data, operatorDirectory, countryRates, tlOverridesMap]);

  // 3. Registros normalizados de BD3_Resultados (3 bloques BI cruzados con BD2 + overrides)
  const resultsTableData = useMemo(() => {
    const bd1CountryByUser = new Map();
    enrichedRecords.forEach((r) => {
      if (r.usuario && r.country && !bd1CountryByUser.has(r.usuario)) {
        bd1CountryByUser.set(r.usuario, String(r.country).trim().toUpperCase());
      }
    });

    return bd3Data.map((row) => {
      const usuario = cleanOperatorCode(row.usuario);
      const info = operatorDirectory.get(usuario);
      const overrideTl = tlOverridesMap.get(usuario);

      const ventas = Number(row.ventas) || 0;
      const meta = Number(row.meta) > 0 ? Number(row.meta) : 16;
      const faltante = Math.max(meta - ventas, 0);
      const apvDif = ventas - meta;

      const resolvedCampaign = String(
        info?.campaign || info?.campana || bd1CountryByUser.get(usuario) || ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();

      return {
        usuario,
        operador: info ? info.operador : usuario || '-',
        teamLeader: overrideTl || (info ? info.teamLeader : 'Sin asignar'),
        campana: resolvedCampaign,
        ventas,
        meta,
        faltante,
        time: row.time || '00:00:00',
        save: row.save || '00:00:00',
        marcaciones: row.marcaciones || '',
        apvDif,
        reject: Number(row.reject) || 0,
        trash: Number(row.trash) || 0,
        check: Number(row.check) || 0,
        tiempoRestante: row.tiempoRestante || '08:00:00',
      };
    });
  }, [bd3Data, operatorDirectory, tlOverridesMap, enrichedRecords]);

  // Lista completa de todos los operadores de BD2 (con overrides)
  const allOperatorsDirectoryList = useMemo(() => {
    return Array.from(operatorDirectory.values()).sort((a, b) =>
      a.operador.localeCompare(b.operador, 'es')
    );
  }, [operatorDirectory]);

  // Lista de todos los Team Leaders (BD2 + overrides) para el selector de TablaResultados y Errores
  const allTeamLeadersList = useMemo(() => {
    const set = new Set();
    operatorDirectory.forEach((info) => {
      if (info.teamLeader && info.teamLeader !== 'Sin asignar') {
        set.add(info.teamLeader);
      }
    });
    tlOverridesMap.forEach((tlName) => {
      if (tlName && tlName !== 'Sin asignar') {
        set.add(tlName);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [operatorDirectory, tlOverridesMap]);

  // 4. Fallos enriquecidos con BD2 (código PEROP1AM), overrides de profiles y fallback por nombre de TL
  const enrichedFallos = useMemo(() => {
    return fallosData.map((f) => {
      const code = cleanOperatorCode(f.usuario);
      let info = operatorDirectory.get(code);

      // Si no coincide exacto, buscar quitando prefijo CO-OPERATOR- o comparando sufijo numérico
      if (!info && code) {
        const stripped = code.replace(/^CO-OPERATOR-/i, '');
        info = operatorDirectory.get(stripped);
      }

      const resolvedCode = info?.usuario || code || f.usuario;
      const overrideTl =
        tlOverridesMap.get(resolvedCode) || tlOverridesMap.get(code);

      const fallbackTl = resolveTeamLeaderByName(
        f.teamLeader,
        allTeamLeadersList
      );

      const parsed = parseErrorDate(f.rawFecha || f.fecha);

      return {
        ...f,
        usuario: resolvedCode,
        asesor: info?.operador || f.asesor || resolvedCode || '-',
        teamLeader:
          overrideTl ||
          (info?.teamLeader && info.teamLeader !== 'Sin asignar'
            ? info.teamLeader
            : '') ||
          fallbackTl ||
          'Sin asignar',
        parsedDate: parsed,
        month: parsed ? parsed.month : null,
        year: parsed ? parsed.year : null,
        timestamp: parsed ? parsed.timestamp : 0,
        formattedDate: parsed ? parsed.formatted : '-',
        fecha: parsed ? parsed.formatted : '-',
      };
    });
  }, [fallosData, operatorDirectory, tlOverridesMap, allTeamLeadersList]);

  const operatorDirectoryList = useMemo(() => {
    if (userRole === 'tl' && userProfile?.team_leader_name) {
      const tlKey = normalizeText(userProfile.team_leader_name);
      return allOperatorsDirectoryList.filter(
        (o) => normalizeText(o.teamLeader) === tlKey
      );
    }
    return allOperatorsDirectoryList;
  }, [allOperatorsDirectoryList, userRole, userProfile]);

  const currentOperatorCode = useMemo(() => {
    return cleanOperatorCode(
      userProfile?.operator_code || userProfile?.username || ''
    );
  }, [userProfile]);

  const defaultTeamLeaderForResults = useMemo(() => {
    if (userRole === 'admin') return 'Todos';
    if (userRole === 'tl') {
      return userProfile?.team_leader_name || allTeamLeadersList[0] || 'Todos';
    }
    if (userRole === 'operador') {
      if (userProfile?.team_leader_name) return userProfile.team_leader_name;
      const info = operatorDirectory.get(currentOperatorCode);
      if (info?.teamLeader && info.teamLeader !== 'Sin asignar') {
        return info.teamLeader;
      }
      return allTeamLeadersList[0] || 'Todos';
    }
    return 'Todos';
  }, [userRole, userProfile, operatorDirectory, currentOperatorCode, allTeamLeadersList]);

  const displayUserName = useMemo(() => {
    const customName = String(userProfile?.display_name || '').trim();
    if (customName) return customName;
    if (userRole === 'tl') {
      const tlName = String(userProfile?.team_leader_name || '').trim();
      if (tlName) return tlName;
    }
    const info = operatorDirectory.get(currentOperatorCode);
    if (info?.operador) return String(info.operador).trim();
    return (
      String(userProfile?.username || userProfile?.operator_code || '').trim() ||
      session?.user?.email?.split('@')[0] ||
      'Usuario'
    );
  }, [userProfile, userRole, operatorDirectory, currentOperatorCode, session?.user?.email]);

  const currentOperatorMeta = useMemo(() => {
    const info = operatorDirectory.get(currentOperatorCode);
    const code = currentOperatorCode || userProfile?.username || '';
    let teamLeader = 'Sin asignar';
    if (userRole === 'admin') {
      teamLeader = 'ADMINISTRADOR';
    } else if (userRole === 'tl') {
      teamLeader = userProfile?.team_leader_name || displayUserName || code || 'TEAM LEADER';
    } else {
      teamLeader = userProfile?.team_leader_name || info?.teamLeader || 'Sin asignar';
    }
    return {
      code,
      name: displayUserName,
      teamLeader,
      campaign: info?.campaign || 'PERU',
    };
  }, [operatorDirectory, currentOperatorCode, userProfile, userRole, displayUserName]);

  const loadReportsBadgeCount = async () => {
    if (!supabase || !session?.user?.id) {
      setUnreadReportsCount(0);
      return;
    }

    try {
      if (userRole === 'operador') {
        if (!currentOperatorCode) {
          setUnreadReportsCount(0);
          return;
        }
        const { count, error } = await supabase
          .from('order_reports')
          .select('id', { count: 'exact', head: true })
          .eq('operator_code', currentOperatorCode)
          .eq('is_read_by_operator', false)
          .neq('status', 'PENDIENTE');
        if (!error) setUnreadReportsCount(count || 0);
      } else if (userRole === 'tl') {
        const { data, error } = await supabase
          .from('order_reports')
          .select('team_leader')
          .eq('status', 'PENDIENTE');
        if (!error && Array.isArray(data)) {
          const tlKey = normalizeText(
            userProfile?.team_leader_name || defaultTeamLeaderForResults
          );
          const count =
            tlKey && tlKey !== 'todos'
              ? data.filter((r) => normalizeText(r.team_leader) === tlKey).length
              : data.length;
          setUnreadReportsCount(count);
        }
      } else {
        const { count, error } = await supabase
          .from('order_reports')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'PENDIENTE');
        if (!error) setUnreadReportsCount(count || 0);
      }
    } catch (err) {
      console.error('Error contando reportes:', err);
    }
  };

  useEffect(() => {
    if (!session?.user?.id || !supabase) return;
    loadReportsBadgeCount();

    const channel = supabase
      .channel(`order_reports_realtime_${session.user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'order_reports' },
        (payload) => {
          const row = payload.new || {};
          if (payload.eventType === 'UPDATE' && userRole === 'operador') {
            if (
              cleanOperatorCode(row.operator_code) === currentOperatorCode &&
              row.status &&
              row.status !== 'PENDIENTE'
            ) {
              showRealtimeToast(
                'Reporte Respondido',
                `Tu reporte de la orden ${row.order_id} fue marcado como ${row.status}${row.tl_response ? `: ${row.tl_response}` : ''
                }`
              );
            }
          } else if (
            payload.eventType === 'INSERT' &&
            (userRole === 'admin' || userRole === 'tl')
          ) {
            const tlKey = normalizeText(
              userProfile?.team_leader_name || defaultTeamLeaderForResults
            );
            const matchesTl =
              userRole === 'admin' ||
              !tlKey ||
              tlKey === 'todos' ||
              normalizeText(row.team_leader) === tlKey;
            if (matchesTl) {
              showRealtimeToast(
                'Nuevo Reporte de Orden',
                `Nuevo reporte de ${row.operator_name} — Orden ${row.order_id} (${row.report_type})`
              );
            }
          }

          loadReportsBadgeCount();
          setReportsRealtimeKey((k) => k + 1);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id, userRole, currentOperatorCode, userProfile?.team_leader_name, defaultTeamLeaderForResults]);

  // Filtrado por rol para vistas operativas (Operadores y Team Leaders)
  const roleFilteredRecords = useMemo(() => {
    if (userRole === 'tl' && userProfile?.team_leader_name) {
      const tlKey = normalizeText(userProfile.team_leader_name);
      return enrichedRecords.filter((r) => normalizeText(r.teamLeader) === tlKey);
    }
    if (userRole === 'operador' && userProfile?.operator_code) {
      return enrichedRecords.filter(
        (r) => cleanOperatorCode(r.usuario) === userProfile.operator_code
      );
    }
    return enrichedRecords;
  }, [enrichedRecords, userRole, userProfile]);

  // Resumen para el Header superior
  const headerSummary = useMemo(() => {
    let ventas = 0;
    let sumApprovedUsd = 0;
    const opsSet = new Set();

    roleFilteredRecords.forEach((r) => {
      opsSet.add(r.usuario);
      if (r.category === 'approve') {
        ventas += 1;
        sumApprovedUsd += r.priceUsd;
      }
    });

    return {
      leads: roleFilteredRecords.length,
      operadoresCount: opsSet.size,
      checkUsd: ventas > 0 ? sumApprovedUsd / ventas : 0,
    };
  }, [roleFilteredRecords]);

  if (authLoading) {
    return <ReindeerLoader subtitle="Verificando sesión y permisos..." />;
  }

  if (!session) {
    return (
      <Login
        externalError={loginNotice}
        onClearExternalError={() => setLoginNotice('')}
        onLoginSuccess={(nextSession) => {
          setLoginNotice('');
          setSession(nextSession);
        }}
      />
    );
  }

  if (loadingSheets && bd1Data.length === 0 && bd3Data.length === 0) {
    return <ReindeerLoader subtitle="Sincronizando datos iniciales..." />;
  }

  const roleLabelMap = {
    admin: 'Admin',
    tl: 'Team Leader',
    operador: 'Operador',
  };

  return (
    <div className="gtl-layout">
      {/* Overlay móvil */}
      <div
        className={`gtl-sidebar-overlay ${mobileMenuOpen ? 'active' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
      />

      {/* SIDEBAR RETRÁCTIL */}
      <aside
        className={`gtl-sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileMenuOpen ? 'mobile-open' : ''
          }`}
      >
        <div className="gtl-sidebar-top">
          <div className="gtl-sidebar-brand">
            <span className="gtl-sidebar-badge">GTL</span>
            <span className="gtl-sidebar-title">GESTION TL</span>
          </div>
          <button
            className="gtl-collapse-btn"
            onClick={() => {
              setSidebarCollapsed((prev) => {
                const next = !prev;
                if (typeof window !== 'undefined' && window.innerWidth > 1150) {
                  manualSidebarCollapsedRef.current = next;
                }
                return next;
              });
            }}
            title={sidebarCollapsed ? 'Expandir Sidebar' : 'Contraer Sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        </div>

        <nav className="gtl-sidebar-nav">
          <div
            className={`gtl-nav-item ${activeView === 'resultados' && !showConfigModal ? 'active' : ''
              }`}
            onClick={() => {
              setActiveView('resultados');
              setSelectedOperatorCode(null);
              setResultsResetTrigger((n) => n + 1);
              setShowConfigModal(false);
              setMobileMenuOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            title="Tabla de Resultados"
          >
            <div className="gtl-nav-item-left">
              <TableProperties size={17} />
              <span className="gtl-nav-text">Tabla de Resultados</span>
            </div>
            <span className="gtl-nav-count">{resultsTableData.length}</span>
          </div>

          <div
            className={`gtl-nav-item ${activeView === 'ventasMes' && !showConfigModal ? 'active' : ''
              }`}
            onClick={() => {
              setActiveView('ventasMes');
              setSelectedOperatorCode(null);
              setShowConfigModal(false);
              setMobileMenuOpen(false);
            }}
            title="Ventas Mensuales"
          >
            <div className="gtl-nav-item-left">
              <CalendarDays size={17} />
              <span className="gtl-nav-text">Ventas Mensuales</span>
            </div>
          </div>

          {(userRole === 'admin' || userRole === 'tl') && (
            <div
              className={`gtl-nav-item ${activeView === 'planilla' && !showConfigModal ? 'active' : ''
                }`}
              onClick={() => {
                setActiveView('planilla');
                setSelectedOperatorCode(null);
                setShowConfigModal(false);
                setMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              title="Planilla"
            >
              <div className="gtl-nav-item-left">
                <Clock size={17} />
                <span className="gtl-nav-text">Planilla</span>
              </div>
            </div>
          )}

          {(userRole === 'admin' || userRole === 'tl') && (
            <div
              className={`gtl-nav-item ${activeView === 'ordenesCampanas' && !showConfigModal ? 'active' : ''
                }`}
              onClick={() => {
                setActiveView('ordenesCampanas');
                setSelectedOperatorCode(null);
                setShowConfigModal(false);
                setMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              title="Órdenes Campañas"
            >
              <div className="gtl-nav-item-left">
                <Layers size={17} />
                <span className="gtl-nav-text">Órdenes Campañas</span>
              </div>
            </div>
          )}

          {(userRole === 'admin' || userRole === 'tl') && (
            <div
              className={`gtl-nav-item ${activeView === 'reporteCampanas' && !showConfigModal ? 'active' : ''
                }`}
              onClick={() => {
                setActiveView('reporteCampanas');
                setSelectedOperatorCode(null);
                setShowConfigModal(false);
                setMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              title="Reporte Campañas"
            >
              <div className="gtl-nav-item-left">
                <BarChart3 size={17} />
                <span className="gtl-nav-text">Reporte Campañas</span>
              </div>
            </div>
          )}

          <div
            className={`gtl-nav-item ${activeView === 'errores' && !showConfigModal ? 'active' : ''
              }`}
            onClick={() => {
              setActiveView('errores');
              setSelectedOperatorCode(null);
              setShowConfigModal(false);
              setMobileMenuOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            title="Errores"
          >
            <div className="gtl-nav-item-left">
              <AlertTriangle size={17} />
              <span className="gtl-nav-text">Errores</span>
            </div>
            <span className="gtl-nav-count">{enrichedFallos.filter((f) => f.isError).length}</span>
          </div>

          <div
            className={`gtl-nav-item ${activeView === 'reportes' && !showConfigModal ? 'active' : ''
              }`}
            onClick={() => {
              setActiveView('reportes');
              setSelectedOperatorCode(null);
              setShowConfigModal(false);
              setMobileMenuOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            title="Reportes"
          >
            <div className="gtl-nav-item-left">
              <Flag size={17} />
              <span className="gtl-nav-text">Reportes</span>
            </div>
            {unreadReportsCount > 0 && (
              <span
                className="gtl-nav-count"
                style={{
                  background: '#F43F5E',
                  color: '#FFFFFF',
                  fontWeight: 800,
                }}
              >
                {unreadReportsCount}
              </span>
            )}
          </div>

          {userRole === 'admin' && (
            <div
              className={`gtl-nav-item ${activeView === 'usuarios' && !showConfigModal ? 'active' : ''
                }`}
              onClick={() => {
                setActiveView('usuarios');
                setSelectedOperatorCode(null);
                setShowConfigModal(false);
                setMobileMenuOpen(false);
              }}
              title="Usuarios"
            >
              <div className="gtl-nav-item-left">
                <Users size={17} />
                <span className="gtl-nav-text">Usuarios</span>
              </div>
            </div>
          )}
        </nav>

        <div className="gtl-sidebar-footer">
          <div
            className={`gtl-user-card ${activeView === 'perfil' && !showConfigModal ? 'active' : ''
              }`}
            onClick={() => {
              setActiveView('perfil');
              setSelectedOperatorCode(null);
              setShowConfigModal(false);
              setMobileMenuOpen(false);
            }}
            title="Ver mi perfil"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveView('perfil');
                setSelectedOperatorCode(null);
                setShowConfigModal(false);
                setMobileMenuOpen(false);
              }
            }}
          >
            <div
              className="gtl-user-avatar"
              style={
                userProfile?.avatar_url || (userAvatar.type === 'image' && userAvatar.imageData)
                  ? { background: 'transparent', borderColor: 'rgba(255,255,255,0.25)' }
                  : {
                    background: 'var(--gtl-accent-gradient)',
                    color: 'var(--gtl-accent-text, #FFFFFF)',
                    borderColor: 'var(--gtl-accent-border)',
                  }
              }
            >
              {userProfile?.avatar_url ? (
                <img
                  src={userProfile.avatar_url}
                  alt="Avatar"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                />
              ) : userAvatar.type === 'image' && userAvatar.imageData ? (
                <img
                  src={userAvatar.imageData}
                  alt="Avatar"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                />
              ) : (
                <span>
                  {(() => {
                    const parts = String(displayUserName || 'US').trim().split(/\s+/).filter(Boolean);
                    if (parts.length >= 2) {
                      return (parts[0][0] + parts[1][0]).toUpperCase();
                    }
                    return (parts[0] || 'US').slice(0, 2).toUpperCase();
                  })()}
                </span>
              )}
            </div>
            <div className="gtl-user-meta">
              <div
                className="gtl-user-email"
                title={displayUserName}
              >
                {displayUserName}
              </div>
              <span className="gtl-role-pill">
                {roleLabelMap[userRole] || userRole}
              </span>
            </div>
            <ChevronRight
              size={14}
              className="gtl-nav-text"
              style={{ color: 'var(--text-muted)', flexShrink: 0 }}
            />
          </div>

          {(userRole === 'tl' || userRole === 'admin') && (
            <button
              type="button"
              className="gtl-sidebar-profile-btn"
              onClick={() => {
                setShowProfileModal(true);
                setMobileMenuOpen(false);
              }}
              title="Configura tu perfil personal"
            >
              <UserCog size={14} />
              {!sidebarCollapsed && (
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  Configura tu perfil personal
                </span>
              )}
            </button>
          )}

          <div className="gtl-sync-status">
            <Activity
              size={13}
              color={loadingSheets ? 'var(--badge-amber-text)' : 'var(--badge-green-text)'}
            />
            <span>
              {loadingSheets
                ? 'Actualizando datos...'
                : `${bd1Data.length} BD1 • ${bd3Data.length} BD3`}
            </span>
          </div>

          <div
            className="gtl-nav-item"
            onClick={() => {
              handleSyncGoogleSheets(false);
              setMobileMenuOpen(false);
            }}
            title="Refrescar datos de Google Sheets ahora"
          >
            <div className="gtl-nav-item-left">
              <RefreshCw size={16} />
              <span className="gtl-nav-text">Actualizar Datos</span>
            </div>
          </div>

          {userRole === 'admin' && (
            <div
              className={`gtl-nav-item ${showConfigModal ? 'active' : ''}`}
              onClick={() => {
                setShowConfigModal((v) => !v);
                setMobileMenuOpen(false);
              }}
              title="Configuración y Tipos de Cambio"
            >
              <div className="gtl-nav-item-left">
                <Settings size={16} />
                <span className="gtl-nav-text">Configuración</span>
              </div>
            </div>
          )}

          <div
            className="gtl-nav-item gtl-nav-logout"
            onClick={handleLogout}
            title="Cerrar sesión"
          >
            <div className="gtl-nav-item-left">
              <LogOut size={16} />
              <span className="gtl-nav-text">Cerrar sesión</span>
            </div>
          </div>
        </div>
      </aside>

      {/* CONTENIDO PRINCIPAL */}
      <main
        className={`gtl-main bg-${bgMode}`}
        style={
          bgMode === 'custom' && customBgData
            ? {
              backgroundImage: `url(${customBgData})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundAttachment: 'fixed',
            }
            : undefined
        }
      >
        <header className="gtl-header">
          <div className="gtl-brand">
            <button
              className="gtl-mobile-btn"
              onClick={() => setMobileMenuOpen(true)}
              title="Abrir menú"
            >
              <Menu size={18} />
            </button>
            <span className="gtl-brand-badge">GESTION TL</span>
            <div>
              <h1 className="gtl-title">Panel Operativo</h1>
              <p className="gtl-subtitle">
                Control de Ventas (Approve), Rechazos, Trash, Metas y Check Promedio (USD)
              </p>
            </div>
          </div>

          <div className="gtl-header-actions">
            <button
              type="button"
              className="gtl-btn-primary"
              onClick={() => openReportOrderModal()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 13px',
                fontSize: '12px',
              }}
            >
              <Flag size={14} />
              <span>Reportar Orden</span>
            </button>

            <div ref={formsMenuRef} style={{ position: 'relative', zIndex: 1001 }}>
              <button
                type="button"
                className="gtl-theme-btn"
                onClick={() => setShowFormsMenu((v) => !v)}
                title="Abrir formularios de ventas"
                style={{ padding: '7px 12px', fontSize: '12px', gap: '6px' }}
              >
                <span>📝 Formularios</span>
                <ChevronDown size={13} style={{ opacity: 0.75 }} />
              </button>

              {showFormsMenu && (
                <div
                  className="gtl-solid-dropdown"
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 'calc(100% + 8px)',
                    zIndex: 1001,
                    minWidth: '220px',
                    borderRadius: '10px',
                    padding: '6px',
                  }}
                >
                  {(appResources.forms || []).map((formItem) => {
                    const url = String(formItem.url || '').trim();
                    const hasUrl = /^https?:\/\/.+/i.test(url);
                    return (
                      <button
                        key={formItem.id || formItem.label}
                        type="button"
                        className="gtl-forms-dropdown-item"
                        disabled={!hasUrl}
                        onClick={() => {
                          if (!hasUrl) return;
                          window.open(url, '_blank', 'noopener,noreferrer');
                          setShowFormsMenu(false);
                        }}
                      >
                        <span>
                          {formItem.flag ? `${formItem.flag} ` : ''}
                          {formItem.label}
                        </span>
                        {hasUrl ? (
                          <ExternalLink size={13} style={{ flexShrink: 0, opacity: 0.7 }} />
                        ) : (
                          <span className="gtl-tools-pending-badge">Pendiente</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              className="gtl-theme-btn"
              onClick={() => setShowToolsDrawer(true)}
              title="Abrir panel de herramientas, objeciones y protocolos"
              style={{ padding: '7px 12px', fontSize: '12px', gap: '6px' }}
            >
              <span>🧰 Herramientas</span>
            </button>

            {userRole !== 'operador' && (
              <span className="gtl-pill">
                {headerSummary.leads} Leads | Check Global: ${headerSummary.checkUsd.toFixed(2)} USD
              </span>
            )}

            <span className="gtl-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <User size={13} color="var(--accent-Warm)" />
              <span>{roleLabelMap[userRole] || userRole}</span>
            </span>

            <div ref={bgMenuRef} style={{ position: 'relative', zIndex: 1000 }}>
              <input
                ref={customBgInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleCustomBgUpload}
              />

              <button
                type="button"
                className="gtl-theme-btn"
                onClick={() => setShowBgMenu((v) => !v)}
                title="Cambiar fondo visual de la aplicación"
              >
                <ImageIcon size={15} color="var(--accent-Warm)" />
                <span>Fondo</span>
              </button>

              {showBgMenu && (
                <div
                  className="gtl-solid-dropdown"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 8px)',
                    zIndex: 1000,
                    minWidth: '225px',
                    borderRadius: '10px',
                    padding: '6px',
                  }}
                >
                  {GLOBAL_BG_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        saveUserPreferences({ bgPreset: opt.id });
                        setShowBgMenu(false);
                      }}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '9px 12px',
                        borderRadius: '7px',
                        border: 'none',
                        background: bgMode === opt.id ? 'var(--accent-Warm-soft)' : 'transparent',
                        color: bgMode === opt.id ? 'var(--accent-Warm)' : 'var(--text-primary)',
                        fontWeight: bgMode === opt.id ? 800 : 600,
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}

                  {customBgData && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        borderRadius: '7px',
                        background: bgMode === 'custom' ? 'var(--accent-Warm-soft)' : 'transparent',
                        paddingRight: '6px',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          saveUserPreferences({ bgPreset: 'custom' });
                          setShowBgMenu(false);
                        }}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          padding: '9px 12px',
                          border: 'none',
                          background: 'transparent',
                          color: bgMode === 'custom' ? 'var(--accent-Warm)' : 'var(--text-primary)',
                          fontWeight: bgMode === 'custom' ? 800 : 600,
                          fontSize: '13px',
                          cursor: 'pointer',
                        }}
                      >
                        Mi fondo personalizado
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveCustomBg}
                        title="Eliminar fondo personalizado"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: '4px',
                          display: 'inline-flex',
                          color: 'var(--badge-red-text)',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: '4px',
                      paddingTop: '4px',
                      borderTop: '1px solid var(--border-color)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => customBgInputRef.current?.click()}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '9px 12px',
                        borderRadius: '7px',
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--accent-Warm)',
                        fontWeight: 700,
                        fontSize: '13px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <Upload size={14} />
                      <span>Subir imagen propia...</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              className="gtl-theme-btn"
              onClick={() =>
                saveUserPreferences({
                  theme: theme === 'dark' ? 'light' : 'dark',
                })
              }
            >
              {theme === 'dark' ? (
                <>
                  <Sun size={15} color="var(--accent-Warm)" />
                  <span>Modo Claro</span>
                </>
              ) : (
                <>
                  <Moon size={15} color="var(--accent-Warm)" />
                  <span>Modo Oscuro</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* AVISO VISIBLE SI FALLA LA CONEXIÓN CON GOOGLE SHEETS */}
        {sheetsSyncError && (
          <div
            className="gtl-card"
            style={{
              background: 'var(--badge-red-bg)',
              borderColor: 'var(--badge-red-text)',
              color: 'var(--badge-red-text)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 700 }}>
              <strong>Error de sincronización Google Sheets:</strong> {sheetsSyncError}
            </div>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={() => handleSyncGoogleSheets(false)}
            >
              Reintentar
            </button>
          </div>
        )}

        {/* AVISO VISIBLE SI FALLA LA CARGA DEL PERFIL */}
        {profileError && (
          <div
            className="gtl-card"
            style={{
              background: 'var(--badge-red-bg)',
              borderColor: 'var(--badge-red-text)',
              color: 'var(--badge-red-text)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 700 }}>
              ⚠️ Error cargando perfil desde Supabase: {profileError}
            </div>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={() => session?.user && loadUserProfile(session.user)}
            >
              Reintentar
            </button>
          </div>
        )}

        {/* MODAL DE CONFIGURACIÓN (SOLO ADMIN) */}
        {showConfigModal && userRole === 'admin' && (
          <div className="gtl-card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '14px',
              }}
            >
              <strong
                style={{
                  fontSize: '14px',
                  textTransform: 'uppercase',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <Database size={16} color="var(--accent-Warm)" />
                <span>Configuración de Conexión Automática y Tipos de Cambio</span>
              </strong>
              <button
                className="gtl-btn-secondary"
                onClick={() => setShowConfigModal(false)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <X size={14} />
                <span>Cerrar</span>
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '10px',
                alignItems: 'end',
                marginBottom: '16px',
              }}
            >
              <div style={{ gridColumn: '1 / -1' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    marginBottom: '4px',
                    fontWeight: 700,
                  }}
                >
                  ENLACE DE GOOGLE SHEETS (SE CONSULTA AUTOMÁTICAMENTE AL ABRIR LA WEB)
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    marginBottom: '4px',
                    fontWeight: 700,
                  }}
                >
                  ENLACE GOOGLE SHEETS — ERRORES DE OPERADORES (DataFallos / ParametrosAuditoria)
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  value={errorsSheetUrl}
                  onChange={(e) => setErrorsSheetUrl(e.target.value)}
                />
              </div>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    marginBottom: '4px',
                    fontWeight: 700,
                  }}
                >
                  PESTAÑA VENTAS (BD1)
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  value={bd1SheetName}
                  onChange={(e) => setBd1SheetName(e.target.value)}
                />
              </div>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    marginBottom: '4px',
                    fontWeight: 700,
                  }}
                >
                  PESTAÑA EQUIPO (BD2)
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  value={bd2SheetName}
                  onChange={(e) => setBd2SheetName(e.target.value)}
                />
              </div>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    marginBottom: '4px',
                    fontWeight: 700,
                  }}
                >
                  PESTAÑA RESULTADOS (BD3)
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  value={bd3SheetName}
                  onChange={(e) => setBd3SheetName(e.target.value)}
                />
              </div>
              <button
                className="gtl-btn-primary"
                onClick={() => handleSyncGoogleSheets(false)}
                disabled={loadingSheets}
              >
                {loadingSheets ? 'Sincronizando...' : 'Guardar y Sincronizar'}
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '12px',
                padding: '12px 0',
                borderTop: '1px solid var(--border-color)',
                borderBottom: '1px solid var(--border-color)',
                marginBottom: '14px',
              }}
            >
              <div>
                <span style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Subir BD1 Local (Opcional):{' '}
                  <strong style={{ color: 'var(--accent-Warm)' }}>{bd1Data.length} filas</strong>
                </span>
                <input
                  type="file"
                  accept=".xls,.xlsx,.csv"
                  onChange={(e) => handleFileUpload(e, 'bd1')}
                  style={{ fontSize: '12px' }}
                />
              </div>
              <div>
                <span style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Subir BD2 Local (Opcional):{' '}
                  <strong style={{ color: 'var(--accent-Warm)' }}>
                    {operatorDirectory.size} operadores
                  </strong>
                </span>
                <input
                  type="file"
                  accept=".xls,.xlsx,.csv"
                  onChange={(e) => handleFileUpload(e, 'bd2')}
                  style={{ fontSize: '12px' }}
                />
              </div>
              <div>
                <span style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Subir BD3 Local (Opcional):{' '}
                  <strong style={{ color: 'var(--accent-Warm)' }}>{bd3Data.length} filas</strong>
                </span>
                <input
                  type="file"
                  accept=".xls,.xlsx,.csv"
                  onChange={(e) => handleFileUpload(e, 'bd3')}
                  style={{ fontSize: '12px' }}
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '10px',
              }}
            >
              <strong style={{ fontSize: '13px' }}>
                Tipos de Cambio por País (Moneda Local / 1 USD)
              </strong>
              <button
                className="gtl-btn-secondary"
                onClick={() => setCountryRates(DEFAULT_RATES)}
              >
                Restaurar por defecto
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                gap: '10px',
              }}
            >
              {Object.keys(DEFAULT_RATES)
                .filter((k) => k !== 'DEFAULT')
                .map((countryKey) => (
                  <div key={countryKey}>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '11px',
                        color: 'var(--text-secondary)',
                        marginBottom: '4px',
                        fontWeight: 700,
                      }}
                    >
                      {getFlag(countryKey)} {countryKey}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      className="gtl-input"
                      value={countryRates[countryKey] ?? ''}
                      onChange={(e) =>
                        setCountryRates((prev) => ({
                          ...prev,
                          [countryKey]: e.target.value,
                        }))
                      }
                    />
                  </div>
                ))}
            </div>

            {statusMessage.text && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  background:
                    statusMessage.type === 'error'
                      ? 'var(--badge-red-bg)'
                      : 'var(--badge-green-bg)',
                  color:
                    statusMessage.type === 'error'
                      ? 'var(--badge-red-text)'
                      : 'var(--badge-green-text)',
                }}
              >
                {statusMessage.text}
              </div>
            )}

            <ImportHoursCard />
          </div>
        )}

        {/* RENDERIZADO MODULAR DE VISTAS */}
        {activeView === 'resultados' && (
          <TablaResultados
            resultsTableData={resultsTableData}
            enrichedRecords={enrichedRecords}
            prevBd3Map={prevBd3Map}
            teamLeadersList={allTeamLeadersList}
            defaultTeamLeader={defaultTeamLeaderForResults}
            currentOperatorCode={currentOperatorCode}
            userRole={userRole}
            resetTrigger={resultsResetTrigger}
            lastSyncTime={lastSyncTime}
            onReportOrder={openReportOrderModal}
          />
        )}

        {activeView === 'ventasMes' && (
          <VentasMes
            userRole={userRole}
            currentOperatorCode={currentOperatorCode}
            defaultTeamLeader={defaultTeamLeaderForResults}
            operatorDirectoryList={allOperatorsDirectoryList}
            teamLeadersList={allTeamLeadersList}
            onMonthlySummaryUpdated={loadCurrentMonthBi4}
          />
        )}

        {activeView === 'planilla' && (userRole === 'admin' || userRole === 'tl') && (
          <Planilla
            userRole={userRole}
            userOperatorCode={currentOperatorCode}
            defaultTeamLeader={defaultTeamLeaderForResults}
            operatorDirectoryList={allOperatorsDirectoryList}
            teamLeadersList={allTeamLeadersList}
            planillaSheetData={planillaSheetData}
            bd3Data={resultsTableData}
          />
        )}

        {activeView === 'ordenesCampanas' && (userRole === 'admin' || userRole === 'tl') && (
          <OrdenesCampanas
            operatorDirectoryList={allOperatorsDirectoryList}
            bd3Results={resultsTableData}
            userRole={userRole}
            profile={userProfile}
            currentOperatorCode={currentOperatorCode}
            displayUserName={displayUserName}
          />
        )}

        {activeView === 'reporteCampanas' && (userRole === 'admin' || userRole === 'tl') && (
          <ReporteCampanas
            bd3Results={resultsTableData}
            operatorDirectoryList={allOperatorsDirectoryList}
            currentOperatorCode={currentOperatorCode}
            userRole={userRole}
            displayUserName={displayUserName}
          />
        )}

        {activeView === 'reportes' && (
          <Reportes
            userRole={userRole}
            currentOperatorCode={currentOperatorMeta.code}
            currentOperatorName={currentOperatorMeta.name}
            defaultTeamLeader={defaultTeamLeaderForResults}
            teamLeadersList={allTeamLeadersList}
            operatorDirectoryList={allOperatorsDirectoryList}
            onOpenReportModal={() => openReportOrderModal()}
            onReportsChanged={loadReportsBadgeCount}
            realtimeRefreshKey={reportsRealtimeKey}
          />
        )}

        {activeView === 'errores' && (
          <Errores
            fallosRecords={enrichedFallos}
            parametrosAuditoria={parametrosAuditoria}
            operatorDirectoryList={allOperatorsDirectoryList}
            teamLeadersList={allTeamLeadersList}
            userRole={userRole}
            currentOperatorCode={currentOperatorCode}
            theme={theme}
            onOpenOperatorProfile={(opCode) => {
              setSelectedProfileCode(opCode);
              setActiveView('perfil');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeView === 'perfil' && (
          <PerfilOperador
            userRole={userRole}
            currentOperatorCode={currentOperatorCode}
            selectedProfileCode={selectedProfileCode}
            setSelectedProfileCode={setSelectedProfileCode}
            operatorDirectoryList={operatorDirectoryList}
            enrichedRecords={enrichedRecords}
            resultsTableData={resultsTableData}
            fallosRecords={enrichedFallos}
            monthlyBi4Summary={monthlyBi4Summary}
            planillaSheetData={planillaSheetData}
            userAvatar={userAvatar}
            saveUserPreferences={saveUserPreferences}
            onOpenPersonalProfile={() => setShowProfileModal(true)}
            accentUserKey={accentUserKey}
          />
        )}

        {activeView === 'usuarios' && userRole === 'admin' && (
          <Usuarios
            currentUserId={session?.user?.id}
            onProfilesChanged={loadTlOverrides}
          />
        )}
      </main>

      {showProfileModal && (userRole === 'tl' || userRole === 'admin') && (
        <ProfileModal
          profile={userProfile}
          displayUserName={displayUserName}
          accentUserKey={accentUserKey}
          onClose={() => setShowProfileModal(false)}
          onProfileUpdated={({ display_name, avatar_url }) => {
            setUserProfile((prev) =>
              prev ? { ...prev, display_name, avatar_url } : prev
            );
          }}
        />
      )}

      {showReportModal && (
        <ReportOrderModal
          onClose={() => setShowReportModal(false)}
          userRole={userRole}
          operatorCode={currentOperatorMeta.code}
          operatorName={currentOperatorMeta.name}
          teamLeader={currentOperatorMeta.teamLeader}
          defaultCampaign={currentOperatorMeta.campaign}
          initialOrderId={reportModalInitial.orderId}
          initialCampaign={reportModalInitial.campaign}
          onSubmitted={(row) => {
            showRealtimeToast(
              'Reporte Enviado',
              `Orden ${row.order_id} (${row.report_type}) registrada correctamente.`
            );
            loadReportsBadgeCount();
            setReportsRealtimeKey((k) => k + 1);
          }}
        />
      )}

      <ToolsDrawer
        open={showToolsDrawer}
        onClose={() => setShowToolsDrawer(false)}
        resources={appResources}
        onResourcesSaved={(nextResources) => setAppResources(normalizeAppResources(nextResources))}
        canEdit={userRole === 'admin' || userRole === 'tl'}
      />

      {realtimeToast && (
        <div
          className="gtl-card"
          style={{
            position: 'fixed',
            top: '18px',
            right: '18px',
            zIndex: 2200,
            maxWidth: '380px',
            marginBottom: 0,
            borderColor: 'var(--accent-Warm)',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.35)',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            padding: '12px 14px',
          }}
        >
          <Bell size={18} color="var(--accent-Warm)" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--accent-Warm)', textTransform: 'uppercase' }}>
              {realtimeToast.title}
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px', lineHeight: 1.4 }}>
              {realtimeToast.message}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRealtimeToast(null)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '2px',
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
