import { FIRE_COLOR, ICE_COLOR } from "../constants";
import type { ActiveSceneEffect, SceneEffectId, SimulationState, ThemeColors } from "../types";

export function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  g.beginPath();
  if (g.roundRect) {
    g.roundRect(x, y, w, h, r);
    return;
  }
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function resolveColor(
  key: 'accent' | 'warning' | 'success' | 'danger' | 'onAccent' | 'white' | 'fire' | 'ice' | 'text',
  C: ThemeColors,
): string {
  if (key === 'white') return C.sky;
  if (key === 'fire') return FIRE_COLOR;
  if (key === 'ice') return ICE_COLOR;
  return C[key];
}

/**
 * Returns 0 for bright daytime skies and smoothly approaches 1 for dark night/cyber skies,
 * so lanterns, lit windows, and moonlit clouds fade in seamlessly during theme transitions.
 */
export function skyNightFactor(skyColor: string): number {
  let r = 255;
  let g = 255;
  let b = 255;
  const s = skyColor.trim();
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else if (hex.length >= 6) {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
  } else {
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (m) {
      r = Number(m[1]);
      g = Number(m[2]);
      b = Number(m[3]);
    }
  }
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return Math.max(0, Math.min(1, (0.58 - lum) / 0.42));
}

export interface CameraWorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Computes the exact world-space axis-aligned bounding box visible inside the viewport
 * after applying the camera transform (translate + rotate + scale), including generous
 * safety margin so ground, hills, plains, pipes, and path never clip or expose sky edges
 * at any zoom, aspect ratio, pan, or rotation.
 */
export function getCameraWorldBounds(
  W: number,
  H: number,
  zoom: number,
  tilt: number,
  tx: number,
  ty: number,
): CameraWorldBounds {
  const z = Math.max(0.2, zoom);
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const cx = W * 0.5 + tx;
  const cy = H * 0.5 + ty;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const corners: readonly [number, number][] = [
    [0, 0],
    [W, 0],
    [0, H],
    [W, H],
  ];
  for (let i = 0; i < corners.length; i++) {
    const dx = corners[i][0] - cx;
    const dy = corners[i][1] - cy;
    const wx = W * 0.5 + (dx * cosT + dy * sinT) / z;
    const wy = H * 0.5 + (-dx * sinT + dy * cosT) / z;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wy < minY) minY = wy;
    if (wy > maxY) maxY = wy;
  }

  const margin = 96;
  return {
    minX: Math.min(0, minX) - margin,
    maxX: Math.max(W, maxX) + margin,
    minY: Math.min(0, minY) - margin,
    maxY: Math.max(H, maxY) + margin,
  };
}

export interface StarDef {
  h1: number;
  h2: number;
  h3: number;
  parallax: number;
  twinkleSpeed: number;
  phase: number;
  isBright: boolean;
  baseR: number;
  colorIdx: 0 | 1 | 2;
}

export const STAR_FIELD: readonly StarDef[] = Array.from({ length: 220 }, (_, i) => {
  const h1 = Math.abs(Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1;
  const h2 = Math.abs(Math.sin(i * 269.5 + 183.3) * 19341.123) % 1;
  const h3 = Math.abs(Math.sin(i * 419.2 + 97.1) * 28411.719) % 1;
  const isBright = i % 4 === 0;
  const colorIdx: 0 | 1 | 2 = i % 7 === 0 ? 1 : i % 5 === 0 ? 2 : 0;
  return {
    h1,
    h2,
    h3,
    parallax: 0.35 + h3 * 0.65,
    twinkleSpeed: 1.6 + h3 * 3.4,
    phase: i * 2.37,
    isBright,
    baseR: isBright ? 1.85 + h3 * 1.45 : 0.95 + h3 * 1.05,
    colorIdx,
  };
});

export interface FestiveLanternDef {
  h1: number;
  h2: number;
  riseSpeed: number;
  driftSpeed: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  scale: number;
}

export const FESTIVE_LANTERNS: readonly FestiveLanternDef[] = Array.from({ length: 12 }, (_, i) => {
  const h1 = Math.abs(Math.sin(i * 173.3 + 47.1) * 43758.5453) % 1;
  const h2 = Math.abs(Math.sin(i * 317.9 + 129.7) * 19341.123) % 1;
  const h3 = Math.abs(Math.sin(i * 521.1 + 73.9) * 28411.719) % 1;
  return {
    h1,
    h2,
    riseSpeed: 0.018 + h3 * 0.018,
    driftSpeed: 0.007 + h3 * 0.011,
    swayAmp: 5 + h3 * 9,
    swayFreq: 0.75 + h3 * 0.65,
    phase: i * 1.93,
    scale: 0.68 + h3 * 0.56,
  };
});

export interface FestiveFireworkSlot {
  cycle: number;
  offset: number;
  colorIdx: 0 | 1 | 2;
}

export const FESTIVE_FIREWORK_SLOTS: readonly FestiveFireworkSlot[] = [
  { cycle: 4.6, offset: 0.4, colorIdx: 0 },
  { cycle: 5.3, offset: 2.2, colorIdx: 1 },
  { cycle: 6.1, offset: 4.1, colorIdx: 2 },
];

export const BOOSTED_FIREWORK_SLOTS: readonly FestiveFireworkSlot[] = [
  { cycle: 1.65, offset: 0.12, colorIdx: 0 },
  { cycle: 1.85, offset: 0.68, colorIdx: 1 },
  { cycle: 2.05, offset: 1.24, colorIdx: 2 },
  { cycle: 1.75, offset: 0.95, colorIdx: 0 },
  { cycle: 2.25, offset: 1.62, colorIdx: 1 },
  { cycle: 1.95, offset: 0.42, colorIdx: 2 },
];

export interface GrandFireworkShellDef {
  launchAt: number;
  launchDur: number;
  bloomDur: number;
  bxFrac: number;
  byFrac: number;
  radFrac: number;
  colorIdx: 0 | 1;
}

export const GRAND_FIREWORK_SHELLS: readonly GrandFireworkShellDef[] = [
  {
    launchAt: 0.0,
    launchDur: 0.62,
    bloomDur: 3.1,
    bxFrac: 0.5,
    byFrac: 0.33,
    radFrac: 0.44,
    colorIdx: 0,
  },
  {
    launchAt: 2.2,
    launchDur: 0.58,
    bloomDur: 3.2,
    bxFrac: 0.44,
    byFrac: 0.3,
    radFrac: 0.48,
    colorIdx: 1,
  },
];

export function getActiveSceneEffect(
  S: SimulationState,
  id: SceneEffectId,
): ActiveSceneEffect | null {
  for (let i = 0; i < S.sceneEffects.length; i++) {
    if (S.sceneEffects[i].effect === id) return S.sceneEffects[i];
  }
  return null;
}

export interface TextSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

const textSpriteCache = new Map<string, TextSprite>();

export function quantizeColorKey(color: string): string {
  if (!color.startsWith('rgb')) return color;
  const m = color.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (!m) return color;
  const r = Number(m[1]) & ~31;
  const g = Number(m[2]) & ~31;
  const b = Number(m[3]) & ~31;
  return `rgb(${r},${g},${b})`;
}

export function getFloatingTextSprite(
  text: string,
  fillColor: string,
  strokeColor: string,
  baseFont: number,
): TextSprite | null {
  const qFill = quantizeColorKey(fillColor);
  const qStroke = quantizeColorKey(strokeColor);
  const key = `${baseFont}|${qFill}|${qStroke}|${text}`;
  const cached = textSpriteCache.get(key);
  if (cached) return cached;

  const off = document.createElement('canvas');
  const octx = off.getContext('2d');
  if (!octx) return null;

  const fontStr = `800 ${baseFont}px 'Cascadia Mono', Consolas, 'Segoe UI', 'Microsoft YaHei UI', sans-serif`;
  octx.font = fontStr;
  const metrics = octx.measureText(text);
  const pad = 10;
  const w = Math.max(8, Math.ceil(metrics.width) + pad * 2);
  const h = Math.max(8, Math.ceil(baseFont * 1.45) + pad * 2);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  off.width = Math.ceil(w * dpr);
  off.height = Math.ceil(h * dpr);
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.font = fontStr;
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.lineWidth = 3.5;
  octx.lineJoin = 'round';
  octx.strokeStyle = strokeColor;
  octx.strokeText(text, w * 0.5, h * 0.5);
  octx.fillStyle = fillColor;
  octx.fillText(text, w * 0.5, h * 0.5);

  if (textSpriteCache.size >= 128) {
    const firstKey = textSpriteCache.keys().next().value;
    if (firstKey !== undefined) textSpriteCache.delete(firstKey);
  }
  const sprite: TextSprite = { canvas: off, w, h };
  textSpriteCache.set(key, sprite);
  return sprite;
}
