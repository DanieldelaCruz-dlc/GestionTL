export const ACCENT_PRESETS = [
  { id: 'cian', primary: '#06b6d4', secondary: '#0891b2', name: 'Cian' },
  { id: 'azul', primary: '#3b82f6', secondary: '#1d4ed8', name: 'Azul' },
  { id: 'rojo', primary: '#ef4444', secondary: '#b91c1c', name: 'Rojo' },
  { id: 'verde', primary: '#10b981', secondary: '#047857', name: 'Verde' },
  { id: 'naranja', primary: '#f59e0b', secondary: '#d97706', name: 'Ámbar' },
  { id: 'rosa', primary: '#ec4899', secondary: '#be185d', name: 'Rosa' },
  { id: 'morado', primary: '#8b5cf6', secondary: '#6d28d9', name: 'Morado' },
  { id: 'pizarra', primary: '#64748b', secondary: '#334155', name: 'Pizarra' },
];

export const DEFAULT_ACCENT_THEME = {
  presetId: 'cian',
  primary: '#06b6d4',
  secondary: '#0891b2',
  angle: 135,
};

function normalizeHex(hex, fallback) {
  const s = String(hex || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  return fallback;
}

export function hexToRgb(hex) {
  const clean = normalizeHex(hex, '#06b6d4').slice(1);
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function getContrastText(hex) {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#06121F' : '#FFFFFF';
}

export function getAccentStorageKey(userKey) {
  const clean = String(userKey || 'default').trim().toLowerCase() || 'default';
  return `gtl_accent_theme_${clean}`;
}

export function loadAccentTheme(userKey) {
  try {
    const raw = localStorage.getItem(getAccentStorageKey(userKey));
    if (!raw) return { ...DEFAULT_ACCENT_THEME };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_ACCENT_THEME };
    const primary = normalizeHex(parsed.primary, DEFAULT_ACCENT_THEME.primary);
    const secondary = normalizeHex(parsed.secondary, DEFAULT_ACCENT_THEME.secondary);
    const angleNum = Number(parsed.angle);
    const angle = Number.isFinite(angleNum) ? Math.max(0, Math.min(360, angleNum)) : 135;
    return {
      presetId: parsed.presetId || '',
      primary,
      secondary,
      angle,
    };
  } catch {
    return { ...DEFAULT_ACCENT_THEME };
  }
}

export function saveAccentTheme(userKey, theme) {
  try {
    localStorage.setItem(getAccentStorageKey(userKey), JSON.stringify(theme));
  } catch {
    // Ignorar errores de cuota
  }
}

export function applyGlobalAccentTheme({
  primary = DEFAULT_ACCENT_THEME.primary,
  secondary = DEFAULT_ACCENT_THEME.secondary,
  angle = DEFAULT_ACCENT_THEME.angle,
} = {}) {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const p = normalizeHex(primary, DEFAULT_ACCENT_THEME.primary);
  const s = normalizeHex(secondary, DEFAULT_ACCENT_THEME.secondary);
  const a = Number.isFinite(Number(angle)) ? Math.max(0, Math.min(360, Number(angle))) : 135;
  const { r, g, b } = hexToRgb(p);
  const { r: r2, g: g2, b: b2 } = hexToRgb(s);
  const gradient = `linear-gradient(${a}deg, ${p}, ${s})`;
  const soft = `rgba(${r}, ${g}, ${b}, 0.14)`;
  const border = `rgba(${r}, ${g}, ${b}, 0.45)`;
  const glow = `rgba(${r}, ${g}, ${b}, 0.28)`;
  const contrastText = getContrastText(p);

  const root = document.documentElement.style;
  root.setProperty('--gtl-accent', p);
  root.setProperty('--gtl-accent-2', s);
  root.setProperty('--gtl-accent-gradient', gradient);
  root.setProperty('--gtl-accent-soft', soft);
  root.setProperty('--gtl-accent-soft-2', `rgba(${r2}, ${g2}, ${b2}, 0.16)`);
  root.setProperty('--gtl-accent-border', border);
  root.setProperty('--gtl-accent-glow', glow);
  root.setProperty('--gtl-accent-text', contrastText);

  // Compatibilidad con variables de acento existentes en la app
  root.setProperty('--accent-primary', p);
  root.setProperty('--accent-primary-text', contrastText);
  root.setProperty('--accent-Warm', p);
  root.setProperty('--accent-Warm-soft', soft);
  root.setProperty('--accent-cyan', p);
  root.setProperty('--primary', p);
  root.setProperty('--brand-color', p);
}
