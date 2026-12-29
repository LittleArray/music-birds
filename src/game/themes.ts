import type { CameraEasing, CameraEvent, ThemeColors, ThemeId } from './types';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  colors: ThemeColors;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'daylight',
    name: '晴空',
    colors: {
      sky: '#ffffff',
      bg: '#f5f6f8',
      accent: '#2f6fed',
      onAccent: '#ffffff',
      text: '#111111',
      text2: '#555555',
      border: '#e2e2e6',
      success: '#2f9e5f',
      warning: '#e59a1a',
      danger: '#d64545',
      grad1: '#1e3a8a',
      grad2: '#2f6fed',
      grad3: '#0ea5e9',
    },
  },
  {
    id: 'sunset',
    name: '落日',
    colors: {
      sky: '#fff3e4',
      bg: '#f7e5d2',
      accent: '#eb5a28',
      onAccent: '#ffffff',
      text: '#2c1810',
      text2: '#7a4f3b',
      border: '#ebd0b7',
      success: '#2b8a78',
      warning: '#f5a623',
      danger: '#d93848',
      grad1: '#f59e0b',
      grad2: '#eb5a28',
      grad3: '#c81e4b',
    },
  },
  {
    id: 'midnight',
    name: '午夜',
    colors: {
      sky: '#0d1326',
      bg: '#080c19',
      accent: '#38bdf8',
      onAccent: '#071324',
      text: '#f1f5f9',
      text2: '#94a3b8',
      border: '#23304d',
      success: '#22d3a6',
      warning: '#fbbf24',
      danger: '#fb7185',
      grad1: '#f8fafc',
      grad2: '#38bdf8',
      grad3: '#22d3a6',
    },
  },
  {
    id: 'sakura',
    name: '樱雪',
    colors: {
      sky: '#fff5f8',
      bg: '#fae8ef',
      accent: '#e14b86',
      onAccent: '#ffffff',
      text: '#2d1422',
      text2: '#7d4d63',
      border: '#f0cedb',
      success: '#4ea87a',
      warning: '#f59e42',
      danger: '#d93654',
      grad1: '#9d174d',
      grad2: '#e14b86',
      grad3: '#f472b6',
    },
  },
  {
    id: 'cyber',
    name: '赛博',
    colors: {
      sky: '#12091f',
      bg: '#0a0512',
      accent: '#ff2e97',
      onAccent: '#ffffff',
      text: '#f8f7ff',
      text2: '#b8a9d9',
      border: '#321c52',
      success: '#00e5ff',
      warning: '#ffe600',
      danger: '#ff3b5c',
      grad1: '#00e5ff',
      grad2: '#c084fc',
      grad3: '#ff2e97',
    },
  },
  {
    id: 'forest',
    name: '森屿',
    colors: {
      sky: '#eef6f0',
      bg: '#dfece3',
      accent: '#1f8a5b',
      onAccent: '#ffffff',
      text: '#12291e',
      text2: '#4b6e5d',
      border: '#c7dfd0',
      success: '#2b6e63',
      warning: '#d9921c',
      danger: '#c94a3c',
      grad1: '#14532d',
      grad2: '#1f8a5b',
      grad3: '#0d9488',
    },
  },
  {
    id: 'newyear',
    name: '新春',
    colors: {
      sky: '#21090d',
      bg: '#140407',
      accent: '#e53935',
      onAccent: '#fff8e7',
      text: '#fff3d6',
      text2: '#d4a68e',
      border: '#4a1820',
      success: '#f5c542',
      warning: '#ff9e3d',
      danger: '#ff4d6d',
      grad1: '#fff5d6',
      grad2: '#f5c542',
      grad3: '#e53935',
      festive: 1,
    },
  },
  {
    id: 'spring',
    name: '芳春',
    colors: {
      sky: '#f7fcf6',
      bg: '#eaf5e9',
      accent: '#e85d8e',
      onAccent: '#ffffff',
      text: '#1f2e22',
      text2: '#55705b',
      border: '#d2e8d4',
      success: '#34a853',
      warning: '#f5b041',
      danger: '#e04860',
      grad1: '#2e8b57',
      grad2: '#e85d8e',
      grad3: '#f7a1c4',
      season: 'spring',
    },
  },
  {
    id: 'summer',
    name: '盛夏',
    colors: {
      sky: '#eaf8ff',
      bg: '#d9f0fc',
      accent: '#0284c7',
      onAccent: '#ffffff',
      text: '#0f2940',
      text2: '#3f6a8a',
      border: '#bfe3f7',
      success: '#16a34a',
      warning: '#f59e0b',
      danger: '#ef4444',
      grad1: '#0369a1',
      grad2: '#0ea5e9',
      grad3: '#f59e0b',
      season: 'summer',
    },
  },
  {
    id: 'autumn',
    name: '金秋',
    colors: {
      sky: '#fff5e6',
      bg: '#f8e6ce',
      accent: '#d9532f',
      onAccent: '#ffffff',
      text: '#331c10',
      text2: '#80533b',
      border: '#e8c9a8',
      success: '#c2781a',
      warning: '#e69d24',
      danger: '#c9342b',
      grad1: '#b45309',
      grad2: '#d9532f',
      grad3: '#f59e0b',
      season: 'autumn',
    },
  },
  {
    id: 'winter',
    name: '凛冬',
    colors: {
      sky: '#edf4fc',
      bg: '#dde9f7',
      accent: '#3b82f6',
      onAccent: '#ffffff',
      text: '#14243b',
      text2: '#4e6a8c',
      border: '#c3d7ee',
      success: '#2c82b8',
      warning: '#60a5fa',
      danger: '#e14d66',
      grad1: '#1d4ed8',
      grad2: '#38bdf8',
      grad3: '#93c5fd',
      season: 'winter',
    },
  },
];

const PRESET_MAP = new Map<ThemeId, ThemeColors>(THEME_PRESETS.map((p) => [p.id, p.colors]));

export const VALID_THEME_IDS: ReadonlySet<string> = new Set(THEME_PRESETS.map((p) => p.id));

export function getThemeColorsById(id: ThemeId | undefined, fallback: ThemeColors): ThemeColors {
  if (!id) return fallback;
  return PRESET_MAP.get(id) ?? fallback;
}

type RGB = [number, number, number];

const rgbCache = new Map<string, RGB>();

function parseColorToRgb(color: string): RGB {
  const cached = rgbCache.get(color);
  if (cached) return cached;

  const trimmed = color.trim();
  let rgb: RGB = [128, 128, 128];

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      rgb = [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    } else if (hex.length >= 6) {
      rgb = [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
  } else {
    const m = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (m) {
      rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
    }
  }

  if (rgbCache.size >= 256) rgbCache.clear();
  rgbCache.set(color, rgb);
  return rgb;
}

function lerpColor(a: string, b: string, k: number): string {
  if (k <= 0.001) return a;
  if (k >= 0.999) return b;
  const ca = parseColorToRgb(a);
  const cb = parseColorToRgb(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * k);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * k);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * k);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function lerpThemeColors(a: ThemeColors, b: ThemeColors, k: number): ThemeColors {
  if (k <= 0.001) return a;
  if (k >= 0.999) return b;
  const fa = a.festive ?? 0;
  const fb = b.festive ?? 0;
  const festive = fa + (fb - fa) * k;
  const season = k < 0.5 ? a.season : b.season;
  return {
    sky: lerpColor(a.sky, b.sky, k),
    bg: lerpColor(a.bg, b.bg, k),
    accent: lerpColor(a.accent, b.accent, k),
    onAccent: lerpColor(a.onAccent, b.onAccent, k),
    text: lerpColor(a.text, b.text, k),
    text2: lerpColor(a.text2, b.text2, k),
    border: lerpColor(a.border, b.border, k),
    success: lerpColor(a.success, b.success, k),
    warning: lerpColor(a.warning, b.warning, k),
    danger: lerpColor(a.danger, b.danger, k),
    grad1: lerpColor(a.grad1 ?? a.text, b.grad1 ?? b.text, k),
    grad2: lerpColor(a.grad2 ?? a.accent, b.grad2 ?? b.accent, k),
    grad3: lerpColor(a.grad3 ?? a.success, b.grad3 ?? b.success, k),
    ...(festive > 0.001 ? { festive } : {}),
    ...(season ? { season } : {}),
  };
}

function evalThemeEasing(u: number, easing: CameraEasing = 'easeInOut'): number {
  const x = Math.max(0, Math.min(1, u));
  if (easing === 'linear') return x;
  if (easing === 'easeIn') return x * x * x;
  if (easing === 'easeOut') return 1 - (1 - x) ** 3;
  // easeInOut (cubic) — smooth color fades shouldn't overshoot out of gamut
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/**
 * Evaluates the active theme palette at `songTime`, supporting both instant hard cuts
 * (`duration: 0`) and smooth cross-fades (`duration > 0`).
 */
export function evaluateScriptedTheme(
  baseColors: ThemeColors,
  events: CameraEvent[],
  songTime: number,
  reducedMotion: boolean,
): ThemeColors {
  let current = baseColors;

  for (const ev of events) {
    if (!ev.theme) continue;
    if (songTime < ev.t) break;
    const target = getThemeColorsById(ev.theme, current);
    const dur = reducedMotion ? 0 : Math.max(0, ev.duration ?? 0.6);
    if (dur <= 1e-6 || songTime >= ev.t + dur) {
      current = target;
    } else {
      const k = evalThemeEasing((songTime - ev.t) / dur, ev.easing);
      current = lerpThemeColors(current, target, k);
    }
  }

  return current;
}

/**
 * Applies a ThemeColors palette onto an element's inline `--dsh-*` CSS variables
 * so HUD, icon buttons, and bloom pulse stay in sync with canvas theme switches.
 */
export function applyThemeCssVars(el: HTMLElement | null, c: ThemeColors): void {
  if (!el) return;
  const s = el.style;
  s.setProperty('--dsh-surface', c.sky);
  s.setProperty('--dsh-bg', c.bg);
  s.setProperty('--dsh-accent', c.accent);
  s.setProperty('--dsh-on-accent', c.onAccent);
  s.setProperty('--dsh-text', c.text);
  s.setProperty('--dsh-text-2', c.text2);
  s.setProperty('--dsh-border', c.border);
  s.setProperty('--dsh-success', c.success);
  s.setProperty('--dsh-warning', c.warning);
  s.setProperty('--dsh-danger', c.danger);
  s.setProperty('--dsh-grad-1', c.grad1 ?? c.text);
  s.setProperty('--dsh-grad-2', c.grad2 ?? c.accent);
  s.setProperty('--dsh-grad-3', c.grad3 ?? c.success);
}
