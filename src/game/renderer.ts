import { getCameraTransform } from './camera';
import {
  BIRD_X_W,
  FIRE_COLOR,
  GROUND_H,
  GROUND_TILE_H,
  HIT_WINDOW,
  ICE_COLOR,
  PIPE_W_H,
  R_H,
  SPEED_H,
} from './constants';
import { judgmentColor } from './judgement';
import { pathYAt } from './level';
import type { ActiveSceneEffect, SceneEffectId, SimulationState, ThemeColors } from './types';

function roundRect(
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

function drawRadialGlow(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.005 || radius <= 0.5) return;
  // Cheap zero-allocation soft glow (avoids per-prop createRadialGradient overhead every frame)
  g.save();
  g.fillStyle = color;
  g.globalAlpha = alpha * 0.36;
  g.beginPath();
  g.arc(x, y, radius, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = alpha * 0.58;
  g.beginPath();
  g.arc(x, y, radius * 0.48, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawNightStars(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  night: number,
  bounds: CameraWorldBounds,
): void {
  if (night <= 0.02) return;

  const spanX = Math.max(W * 1.9, bounds.maxX - bounds.minX + W * 0.2);
  const offX = Math.min(-W * 0.45, bounds.minX);
  const topY = Math.min(-H * 0.32, bounds.minY);
  const spanY = Math.max(H * 1.08, H * 0.82 - topY);
  const pulse = S.fx.beatPulse;
  const drift = S.time * W * 0.004;
  const palette = [C.text, C.warning, C.accent];

  g.save();
  g.lineCap = 'round';
  for (let i = 0; i < STAR_FIELD.length; i++) {
    const st = STAR_FIELD[i];
    const rawX = (st.h1 * spanX - drift * st.parallax) % spanX;
    const x = (rawX < 0 ? rawX + spanX : rawX) + offX;
    const y = topY + st.h2 * spanY;

    // Fade stars gently near the horizon
    const horizonFade = Math.max(0, Math.min(1, (H * 0.86 - y) / (H * 0.26)));
    if (horizonFade <= 0.02) continue;

    const twinkle = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(S.time * st.twinkleSpeed + st.phase));
    const r = st.baseR * (1 + pulse * (st.isBright ? 0.32 : 0.12));
    const color = palette[st.colorIdx];
    const alpha = Math.min(1, night * horizonFade * twinkle * (st.isBright ? 1.0 : 0.85));

    // Soft halo behind bright stars
    if (st.isBright) {
      drawRadialGlow(g, x, y, r * (3.6 + pulse * 1.6), color, alpha * 0.48);
    }

    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();

    // 4-point sparkle glint on bright stars
    if (st.isBright) {
      const arm = r * (3.2 + pulse * 1.8);
      g.globalAlpha = alpha * 0.72;
      g.strokeStyle = color;
      g.lineWidth = Math.max(0.9, r * 0.44);
      g.beginPath();
      g.moveTo(x - arm, y);
      g.lineTo(x + arm, y);
      g.moveTo(x, y - arm);
      g.lineTo(x, y + arm);
      g.stroke();
    }
  }

  // Subtle occasional shooting star gliding across the night sky
  const cycle = 5.2;
  const phase = (S.time + 2.1) % cycle;
  if (phase < 0.85) {
    const idx = Math.floor((S.time + 2.1) / cycle);
    const u = phase / 0.85;
    const sx0 = W * (0.25 + ((Math.abs(Math.sin(idx * 91.7) * 43758.5) % 1) * 0.55));
    const sy0 = H * (0.06 + ((Math.abs(Math.sin(idx * 53.3) * 19341.1) % 1) * 0.22));
    const travelX = -W * 0.22;
    const travelY = H * 0.14;
    const headX = sx0 + travelX * u;
    const headY = sy0 + travelY * u;
    const tailLen = 0.24;
    const tailU = Math.max(0, u - tailLen);
    const tailX = sx0 + travelX * tailU;
    const tailY = sy0 + travelY * tailU;
    const fade = Math.sin(u * Math.PI);

    const grad = g.createLinearGradient(headX, headY, tailX, tailY);
    grad.addColorStop(0, C.text);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = night * fade * 0.82;
    g.strokeStyle = grad;
    g.lineWidth = 2.0;
    g.beginPath();
    g.moveTo(headX, headY);
    g.lineTo(tailX, tailY);
    g.stroke();

    drawRadialGlow(g, headX, headY, 8, C.text, night * fade * 0.55);
    g.globalAlpha = night * fade;
    g.fillStyle = C.text;
    g.beginPath();
    g.arc(headX, headY, 2.2, 0, Math.PI * 2);
    g.fill();
  }

  g.restore();
}

function drawBackgroundFireworkSlots(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  strength: number,
  slots: readonly FestiveFireworkSlot[],
  seedSalt: number,
): void {
  if (strength <= 0.01) return;
  const pulse = S.fx.beatPulse;
  const minDim = Math.min(W, H);
  const fwPalette = [C.success, C.accent, C.warning];

  g.save();
  g.lineCap = 'round';
  for (let sIdx = 0; sIdx < slots.length; sIdx++) {
    const slot = slots[sIdx];
    const phase = (S.time + slot.offset) % slot.cycle;
    if (phase > 2.0) continue;

    const idx = Math.floor((S.time + slot.offset) / slot.cycle) + seedSalt;
    const hx = Math.abs(Math.sin(idx * 127.7 + (sIdx + seedSalt) * 31.3) * 43758.5) % 1;
    const hy = Math.abs(Math.sin(idx * 269.3 + (sIdx + seedSalt) * 71.9) * 19341.1) % 1;
    const hr = Math.abs(Math.sin(idx * 419.1 + (sIdx + seedSalt) * 17.7) * 28411.7) % 1;

    const bx = W * (0.12 + hx * 0.76);
    const by = H * (0.1 + hy * 0.34);
    const radius = minDim * (0.068 + hr * 0.048);
    const mainCol = fwPalette[slot.colorIdx];
    const altCol = slot.colorIdx === 0 ? C.text : C.success;

    if (phase < 0.42) {
      const u = phase / 0.42;
      const ease = 1 - (1 - u) * (1 - u);
      const startY = by + H * 0.24;
      const curY = startY + (by - startY) * ease;
      const tailY = startY + (by - startY) * Math.max(0, ease - 0.16);
      const alpha = Math.min(1, strength * Math.sin(u * Math.PI) * 0.72);

      g.globalAlpha = alpha;
      g.strokeStyle = C.success;
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(bx, tailY);
      g.lineTo(bx, curY);
      g.stroke();

      drawRadialGlow(g, bx, curY, 6, C.warning, alpha * 0.75);
      continue;
    }

    const u = (phase - 0.42) / 1.58;
    const expand = 1 - (1 - u) * (1 - u) * (1 - u);
    const dist = radius * expand;
    const tailDist = dist * Math.max(0.18, 0.72 - u * 0.18);
    const droop = u * u * radius * 0.44;
    const fade = u < 0.12 ? u / 0.12 : Math.pow(Math.max(0, 1 - (u - 0.12) / 0.88), 1.45);
    const alpha = Math.min(1, strength * fade * (0.72 + pulse * 0.26));
    if (alpha <= 0.01) continue;

    if (u < 0.45) {
      const flashA = (1 - u / 0.45) * alpha * 0.55;
      drawRadialGlow(g, bx, by, radius * (0.45 + u * 0.55), mainCol, flashA);
    }

    const rays = 14;
    const angleOff = (idx * 0.73 + sIdx * 1.1) % (Math.PI * 2);
    g.lineWidth = Math.max(1.1, minDim * 0.0024 * (1 - u * 0.45));
    for (let k = 0; k < rays; k++) {
      const a = angleOff + (k / rays) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const x1 = bx + cosA * tailDist;
      const y1 = by + sinA * tailDist + droop * 0.65;
      const x2 = bx + cosA * dist;
      const y2 = by + sinA * dist + droop;
      const twinkle = 0.72 + 0.28 * Math.sin(S.time * 18 + k * 2.4 + idx);
      const col = k % 2 === 0 ? mainCol : altCol;

      g.globalAlpha = alpha * 0.76 * twinkle;
      g.strokeStyle = col;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();

      g.globalAlpha = alpha * twinkle;
      g.fillStyle = col;
      g.beginPath();
      g.arc(x2, y2, Math.max(1.2, minDim * 0.003 * (1 - u * 0.35)), 0, Math.PI * 2);
      g.fill();
    }

    const innerDist = dist * 0.52;
    const innerR = Math.max(1.0, minDim * 0.0023 * (1 - u * 0.35));
    g.fillStyle = altCol;
    for (let k = 0; k < 7; k++) {
      const a = angleOff + ((k + 0.5) / 7) * Math.PI * 2;
      const ix = bx + Math.cos(a) * innerDist;
      const iy = by + Math.sin(a) * innerDist + droop * 0.85;
      g.globalAlpha = alpha * 0.82;
      g.beginPath();
      g.arc(ix, iy, innerR, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

function drawGrandFireworksEffect(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  ef: ActiveSceneEffect,
): void {
  const strength = Math.min(1.5, ef.strength);
  if (strength <= 0.01) return;

  // 1. Boosted rapid-fire background small fireworks across the entire sky
  drawBackgroundFireworkSlots(g, W, H, S, C, Math.min(1, strength), BOOSTED_FIREWORK_SLOTS, 41);

  // 2. Majestic full-screen grand chrysanthemum & willow fireworks (全屏大烟花)
  const pulse = S.fx.beatPulse;
  const maxDim = Math.max(W, H);
  const minDim = Math.min(W, H);
  const loopCycle = 5.6;
  const loopIdx = ef.duration > 6.5 ? Math.floor(ef.elapsed / loopCycle) : 0;
  const loopElapsed = ef.duration > 6.5 ? ef.elapsed % loopCycle : ef.elapsed;

  g.save();
  g.lineCap = 'round';
  for (let sIdx = 0; sIdx < GRAND_FIREWORK_SHELLS.length; sIdx++) {
    const sh = GRAND_FIREWORK_SHELLS[sIdx];
    const tLocal = loopElapsed - sh.launchAt;
    if (tLocal < 0 || tLocal > sh.launchDur + sh.bloomDur) continue;

    // Subtle deterministic position/palette variety across loops during long finales
    const hShiftX = loopIdx === 0 ? 0 : ((Math.abs(Math.sin((loopIdx * 37 + sIdx * 13) * 19.7) * 43758.5) % 1) - 0.5) * 0.34;
    const hShiftY = loopIdx === 0 ? 0 : ((Math.abs(Math.sin((loopIdx * 53 + sIdx * 29) * 31.3) * 19341.1) % 1) - 0.5) * 0.14;
    const bx = W * Math.max(0.24, Math.min(0.76, sh.bxFrac + hShiftX));
    const by = H * Math.max(0.2, Math.min(0.42, sh.byFrac + hShiftY));
    const radius = maxDim * sh.radFrac;
    const cIdx = (sh.colorIdx + loopIdx) % 2;
    const primaryCol = cIdx === 0 ? C.success : C.accent;
    const secondaryCol = cIdx === 0 ? C.accent : C.success;
    const accentCol = C.warning;

    if (tLocal < sh.launchDur) {
      const u = tLocal / sh.launchDur;
      const ease = 1 - (1 - u) * (1 - u);
      const startX = bx + (sIdx === 0 ? W * 0.03 : -W * 0.04);
      const startY = H * 0.96;
      const curX = startX + (bx - startX) * ease;
      const curY = startY + (by - startY) * ease;
      const tailU = Math.max(0, ease - 0.22);
      const tailX = startX + (bx - startX) * tailU;
      const tailY = startY + (by - startY) * tailU;
      const alpha = Math.min(1, strength * Math.sin(u * Math.PI) * 0.9);

      g.globalAlpha = alpha;
      g.strokeStyle = C.success;
      g.lineWidth = Math.max(2.4, minDim * 0.005);
      g.beginPath();
      g.moveTo(tailX, tailY);
      g.lineTo(curX, curY);
      g.stroke();

      drawRadialGlow(g, curX, curY, Math.max(12, minDim * 0.028), C.warning, alpha * 0.85);
      continue;
    }

    const u = (tLocal - sh.launchDur) / sh.bloomDur;
    const expand = 1 - Math.pow(1 - u, 3.2);
    const dist = radius * expand;
    const tailDist = dist * Math.max(0.14, 0.72 - u * 0.24);
    const droop = u * u * radius * 0.34;
    const fade = u < 0.09 ? u / 0.09 : Math.pow(Math.max(0, 1 - (u - 0.09) / 0.91), 1.35);
    const alpha = Math.min(0.92, strength * fade * (0.78 + pulse * 0.2));
    if (alpha <= 0.01) continue;

    // Grand central bloom flash halo
    if (u < 0.52) {
      const flashA = (1 - u / 0.52) * alpha * 0.62;
      drawRadialGlow(g, bx, by, radius * (0.36 + u * 0.58), primaryCol, flashA);
      drawRadialGlow(g, bx, by, radius * (0.18 + u * 0.32), C.text, flashA * 0.7);
    }

    // Outer chrysanthemum crown (36 sweeping rays)
    const outerRays = 36;
    const angleOff = sIdx * 0.29;
    const outerLw = Math.max(1.5, minDim * 0.0038 * (1 - u * 0.45));
    const tipR = Math.max(1.8, minDim * 0.0052 * (1 - u * 0.32));
    g.lineWidth = outerLw;
    for (let k = 0; k < outerRays; k++) {
      const a = angleOff + (k / outerRays) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const radialJitter = 0.92 + 0.14 * Math.sin(k * 7.3 + sIdx * 3.1);
      const d1 = tailDist * radialJitter;
      const d2 = dist * radialJitter;
      const x1 = bx + cosA * d1;
      const y1 = by + sinA * d1 + droop * 0.62;
      const x2 = bx + cosA * d2;
      const y2 = by + sinA * d2 + droop;
      const twinkle = 0.72 + 0.28 * Math.sin(S.time * 16 + k * 1.9 + sIdx);
      const col = k % 3 === 0 ? primaryCol : k % 3 === 1 ? secondaryCol : accentCol;

      g.globalAlpha = alpha * 0.74 * twinkle;
      g.strokeStyle = col;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();

      g.globalAlpha = alpha * twinkle;
      g.fillStyle = k % 4 === 0 ? C.text : col;
      g.beginPath();
      g.arc(x2, y2, tipR, 0, Math.PI * 2);
      g.fill();

      if (k % 4 === 0) {
        drawRadialGlow(g, x2, y2, tipR * 3.4, col, alpha * 0.42 * twinkle);
      }
    }

    // Middle ring (24 shimmering sparks)
    const midDist = dist * 0.64;
    const midTail = midDist * 0.72;
    const midR = Math.max(1.4, minDim * 0.0038 * (1 - u * 0.3));
    g.lineWidth = Math.max(1.1, outerLw * 0.7);
    for (let k = 0; k < 24; k++) {
      const a = angleOff + ((k + 0.5) / 24) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const x1 = bx + cosA * midTail;
      const y1 = by + sinA * midTail + droop * 0.55;
      const x2 = bx + cosA * midDist;
      const y2 = by + sinA * midDist + droop * 0.78;
      const twinkle = 0.68 + 0.32 * Math.sin(S.time * 22 + k * 3.1);
      const col = k % 2 === 0 ? C.text : secondaryCol;

      g.globalAlpha = alpha * 0.65 * twinkle;
      g.strokeStyle = col;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();

      g.globalAlpha = alpha * 0.9 * twinkle;
      g.fillStyle = col;
      g.beginPath();
      g.arc(x2, y2, midR, 0, Math.PI * 2);
      g.fill();
    }

    // Inner core stardust ring (16 bright sparks)
    const innerDist = dist * 0.34;
    const innerR = Math.max(1.2, minDim * 0.0032 * (1 - u * 0.25));
    g.fillStyle = C.text;
    for (let k = 0; k < 16; k++) {
      const a = angleOff + (k / 16) * Math.PI * 2 + u * 0.15;
      const ix = bx + Math.cos(a) * innerDist;
      const iy = by + Math.sin(a) * innerDist + droop * 0.5;
      g.globalAlpha = alpha * 0.85;
      g.beginPath();
      g.arc(ix, iy, innerR, 0, Math.PI * 2);
      g.fill();
    }

    // Secondary crackle starbursts along outer crown (子母烟花二次绽放)
    if (u > 0.38 && u < 0.96) {
      const cu = (u - 0.38) / 0.58;
      const cExpand = 1 - (1 - cu) * (1 - cu);
      const cFade = cu < 0.18 ? cu / 0.18 : 1 - (cu - 0.18) / 0.82;
      const cAlpha = alpha * cFade * 0.85;
      const cRadius = minDim * 0.055 * cExpand;
      const cCount = 8;
      for (let c = 0; c < cCount; c++) {
        const ca = angleOff + (c / cCount) * Math.PI * 2 + 0.2;
        const cx = bx + Math.cos(ca) * dist * 0.92;
        const cy = by + Math.sin(ca) * dist * 0.92 + droop;
        const cCol = c % 2 === 0 ? C.success : C.warning;
        drawRadialGlow(g, cx, cy, cRadius * 0.7, cCol, cAlpha * 0.45);
        g.fillStyle = cCol;
        g.globalAlpha = cAlpha;
        for (let m = 0; m < 6; m++) {
          const ma = (m / 6) * Math.PI * 2 + c;
          const mx = cx + Math.cos(ma) * cRadius;
          const my = cy + Math.sin(ma) * cRadius + cu * cu * 8;
          g.beginPath();
          g.arc(mx, my, Math.max(1.1, minDim * 0.0028 * (1 - cu * 0.4)), 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
  g.restore();
}

function drawFestiveSky(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  festive: number,
  bounds: CameraWorldBounds,
): void {
  if (festive <= 0.01) return;

  const pulse = S.fx.beatPulse;
  const minDim = Math.min(W, H);

  // 1. Floating Kongming sky lanterns (孔明灯) drifting gently upward
  const spanX = Math.max(W * 1.45, bounds.maxX - bounds.minX + W * 0.16);
  const offX = Math.min(-W * 0.22, bounds.minX);
  const topY = Math.min(-H * 0.14, bounds.minY);
  const spanY = Math.max(H * 0.98, H * 0.88 - topY);

  g.save();
  for (let i = 0; i < FESTIVE_LANTERNS.length; i++) {
    const lt = FESTIVE_LANTERNS[i];
    const rawX = (lt.h1 * spanX - S.time * W * lt.driftSpeed) % spanX;
    const baseX = (rawX < 0 ? rawX + spanX : rawX) + offX;
    const x = baseX + Math.sin(S.time * lt.swayFreq + lt.phase) * lt.swayAmp;

    const rawY = (lt.h2 - S.time * lt.riseSpeed) % 1;
    const normY = rawY < 0 ? rawY + 1 : rawY;
    const y = topY + normY * spanY;

    // Fade in smoothly from bottom horizon & out softly near top edge
    const edgeFade = Math.min(1, normY / 0.14, (1 - normY) / 0.16);
    if (edgeFade <= 0.02) continue;

    const flicker = 0.88 + 0.12 * Math.sin(S.time * 4.3 + lt.phase * 2.1);
    const alpha = festive * edgeFade * (0.62 + 0.26 * lt.scale);
    const s = Math.max(4.5, minDim * 0.0145 * lt.scale);

    // Warm outer lantern halo
    drawRadialGlow(g, x, y + s * 0.15, s * (2.5 + pulse * 0.45), C.warning, alpha * 0.42 * flicker);

    // Tapered lantern body (vermilion red paper)
    g.globalAlpha = alpha * 0.92;
    g.fillStyle = C.accent;
    g.beginPath();
    g.moveTo(x - s * 0.56, y - s * 0.62);
    g.quadraticCurveTo(x, y - s * 0.92, x + s * 0.56, y - s * 0.62);
    g.lineTo(x + s * 0.42, y + s * 0.62);
    g.lineTo(x - s * 0.42, y + s * 0.62);
    g.closePath();
    g.fill();

    // Inner warm candle glow
    g.globalAlpha = alpha * 0.78 * flicker;
    g.fillStyle = C.success;
    g.beginPath();
    g.ellipse(x, y + s * 0.18, s * 0.3, s * 0.38, 0, 0, Math.PI * 2);
    g.fill();

    // Golden base rim + tiny warm flame dot
    g.globalAlpha = alpha * 0.9;
    g.strokeStyle = C.success;
    g.lineWidth = Math.max(1, s * 0.12);
    g.beginPath();
    g.moveTo(x - s * 0.44, y + s * 0.62);
    g.lineTo(x + s * 0.44, y + s * 0.62);
    g.stroke();

    g.fillStyle = C.text;
    g.beginPath();
    g.arc(x, y + s * 0.48, Math.max(1.1, s * 0.13), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // 2. Staggered Chinese New Year fireworks (除夕礼花烟花)
  drawBackgroundFireworkSlots(g, W, H, S, C, festive, FESTIVE_FIREWORK_SLOTS, 0);
}

function drawSkyBackdrop(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  // Screen-space sky fill covers 100% of viewport at any camera zoom/rotation with zero overdraw
  g.fillStyle = C.sky;
  g.fillRect(-2, -2, W + 4, H + 4);

  const festive = C.festive ?? 0;
  if (festive > 0.01) {
    // Warm crimson-gold lantern glow rising from the horizon (万家灯火映红夜空)
    const hGrad = g.createLinearGradient(0, H * 0.42, 0, H);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(0.68, C.accent);
    hGrad.addColorStop(1, C.warning);
    g.save();
    g.globalAlpha = festive * 0.16;
    g.fillStyle = hGrad;
    g.fillRect(-2, H * 0.42, W + 4, H * 0.58 + 4);
    g.restore();
  }

  if (S.altitudeRatio > 0.05) {
    const grad = g.createLinearGradient(0, 0, 0, H * 0.78);
    grad.addColorStop(0, C.accent);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.save();
    g.globalAlpha = S.altitudeRatio * 0.16;
    g.fillStyle = grad;
    g.fillRect(-2, -2, W + 4, H + 4);
    g.restore();
  }
}

function drawSky(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  bounds: CameraWorldBounds,
): void {
  const night = skyNightFactor(C.sky);
  if (night > 0.02) {
    drawNightStars(g, W, H, S, C, night, bounds);
  }

  const festive = C.festive ?? 0;
  if (festive > 0.01) {
    drawFestiveSky(g, W, H, S, C, festive, bounds);
  }

  const grandFw = getActiveSceneEffect(S, 'grandFireworks');
  if (grandFw) {
    drawGrandFireworksEffect(g, W, H, S, C, grandFw);
  }

  // Beat-reactive sun / moon + soft outer halo
  const pulse = S.fx.beatPulse;
  const sunX = W * 0.82;
  const sunY = H * 0.16;
  const baseR = Math.min(W, H) * 0.095;

  g.save();
  g.fillStyle = C.warning;
  g.globalAlpha = 0.05 + pulse * 0.09;
  g.beginPath();
  g.arc(sunX, sunY, baseR * (1.35 + pulse * 0.42), 0, Math.PI * 2);
  g.fill();

  g.globalAlpha = 0.12 + pulse * 0.08;
  g.beginPath();
  g.arc(sunX, sunY, baseR * (1 + pulse * 0.12), 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawSpeedLines(
  g: CanvasRenderingContext2D,
  S: SimulationState,
  C: ThemeColors,
): void {
  if (!S.fx.speedLines.length) return;
  g.save();
  g.strokeStyle = S.golden ? C.warning : C.accent;
  g.lineCap = 'round';
  for (const sl of S.fx.speedLines) {
    g.globalAlpha = sl.alpha;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(sl.x, sl.y);
    g.lineTo(sl.x + sl.len, sl.y);
    g.stroke();
  }
  g.restore();
}

function drawClouds(
  g: CanvasRenderingContext2D,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  g.save();
  g.fillStyle = C.text;
  for (const cl of S.clouds) {
    g.globalAlpha = cl.a;
    const x = cl.x;
    const y = cl.y * H;
    const r = cl.r;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.arc(x + r * 0.95, y + r * 0.18, r * 0.72, 0, Math.PI * 2);
    g.arc(x - r * 0.9, y + r * 0.22, r * 0.62, 0, Math.PI * 2);
    g.arc(x + r * 0.1, y - r * 0.35, r * 0.58, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function drawHills(
  g: CanvasRenderingContext2D,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  bounds: CameraWorldBounds,
): void {
  const gh = H * GROUND_H;
  const beatLift = S.fx.beatPulse * H * 0.008;
  // Plains & distant hills gently sink downward as altitude rises
  const sinkY = S.altitudeRatio * H * 0.36;
  const hillFade = Math.max(0.25, 1 - S.altitudeRatio * 0.75);

  for (let layer = 0; layer < 2; layer++) {
    const base =
      H - gh - (layer === 0 ? H * 0.075 : H * 0.02) - beatLift * (layer + 1) * 0.5 + sinkY * (layer === 0 ? 0.65 : 1.0);
    const amp = H * (layer === 0 ? 0.04 : 0.028);
    const off = S.time * H * (layer === 0 ? 0.02 : 0.045) + layer * 130;
    const waveLen = H * 0.2;
    g.save();
    g.globalAlpha = (layer === 0 ? 0.1 : 0.16) * hillFade;
    g.fillStyle = C.success;
    g.beginPath();
    g.moveTo(bounds.minX, bounds.maxY);
    for (let x = bounds.minX; x <= bounds.maxX; x += 24) {
      g.lineTo(x, base + Math.sin((x + off) / waveLen + layer * 1.9) * amp);
    }
    g.lineTo(bounds.maxX, base + Math.sin((bounds.maxX + off) / waveLen + layer * 1.9) * amp);
    g.lineTo(bounds.maxX, bounds.maxY);
    g.closePath();
    g.fill();
    g.restore();
  }
}

/**
 * Nighttime Easter-egg couple stargazing on the foreground meadow (4 distinct poses).
 */
function drawNightStargazers(
  g: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  alpha: number,
  variant: number,
  seed: number,
): void {
  const pH = H * 0.038;
  const headR = pH * 0.21;
  const limbW = Math.max(1.5, pH * 0.13);
  const bodyW = Math.max(2.2, pH * 0.24);
  const bob = Math.sin(S.time * 1.9 + seed * 3.1) * pH * 0.035;
  const flicker = 0.86 + Math.sin(S.time * 4.7 + seed * 5.3) * 0.14;

  const drawLantern = (lx: number): void => {
    const ly = baseY - pH * 0.12;
    drawRadialGlow(g, lx, ly, pH * 1.45, C.warning, alpha * 0.42 * flicker);
    g.globalAlpha = alpha * 0.95;
    g.fillStyle = C.warning;
    g.fillRect(lx - pH * 0.08, ly - pH * 0.11, pH * 0.16, pH * 0.22);
    g.globalAlpha = alpha * 0.7;
    g.fillStyle = C.text;
    g.beginPath();
    g.arc(lx, ly - pH * 0.12, pH * 0.05, 0, Math.PI * 2);
    g.fill();
  };

  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  if (variant === 0) {
    drawLantern(x - pH * 0.95);
    g.globalAlpha = alpha * 0.5;
    g.fillStyle = C.accent;
    roundRect(g, x - pH * 0.72, baseY - pH * 0.09, pH * 1.5, pH * 0.11, pH * 0.05);
    g.fill();

    const p1x = x - pH * 0.34;
    const p1HipY = baseY - pH * 0.1;
    const p1ShX = p1x - pH * 0.12;
    const p1ShY = p1HipY - pH * 0.46 + bob * 0.5;
    g.globalAlpha = alpha * 0.92;
    g.strokeStyle = C.text;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(p1x, p1HipY);
    g.lineTo(p1x + pH * 0.3, baseY - pH * 0.04);
    g.moveTo(p1ShX, p1ShY);
    g.lineTo(p1x - pH * 0.26, baseY - pH * 0.06);
    g.stroke();
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(p1x, p1HipY);
    g.lineTo(p1ShX, p1ShY);
    g.stroke();
    g.fillStyle = C.text;
    g.globalAlpha = alpha * 0.96;
    g.beginPath();
    g.arc(p1ShX - pH * 0.04, p1ShY - headR * 1.15, headR, 0, Math.PI * 2);
    g.fill();

    const p2x = x + pH * 0.28;
    const p2HipY = baseY - pH * 0.1;
    const p2ShX = p2x + pH * 0.04;
    const p2ShY = p2HipY - pH * 0.48 - bob * 0.4;
    const armSway = Math.sin(S.time * 2.2 + seed) * pH * 0.06;
    g.globalAlpha = alpha * 0.92;
    g.strokeStyle = C.text;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(p2x, p2HipY);
    g.lineTo(p2x + pH * 0.32, baseY - pH * 0.04);
    g.moveTo(p2ShX, p2ShY);
    g.lineTo(p2ShX + pH * 0.44, p2ShY - pH * 0.48 + armSway);
    g.stroke();
    g.strokeStyle = C.accent;
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(p2x, p2HipY);
    g.lineTo(p2ShX, p2ShY);
    g.stroke();
    g.fillStyle = C.text;
    g.globalAlpha = alpha * 0.96;
    g.beginPath();
    g.arc(p2ShX + pH * 0.05, p2ShY - headR * 1.15, headR, 0, Math.PI * 2);
    g.fill();
  } else if (variant === 1) {
    const scopeX = x + pH * 0.32;
    const scopeY = baseY - pH * 0.62;
    drawLantern(x + pH * 0.92);

    g.globalAlpha = alpha * 0.8;
    g.strokeStyle = C.text;
    g.lineWidth = Math.max(1.1, limbW * 0.7);
    g.beginPath();
    g.moveTo(scopeX, scopeY);
    g.lineTo(scopeX - pH * 0.26, baseY);
    g.moveTo(scopeX, scopeY);
    g.lineTo(scopeX + pH * 0.26, baseY);
    g.moveTo(scopeX, scopeY);
    g.lineTo(scopeX, baseY - pH * 0.04);
    g.stroke();

    g.globalAlpha = alpha * 0.95;
    g.strokeStyle = C.accent;
    g.lineWidth = Math.max(2.2, bodyW * 0.9);
    g.beginPath();
    g.moveTo(scopeX - pH * 0.24, scopeY + pH * 0.14);
    g.lineTo(scopeX + pH * 0.34, scopeY - pH * 0.22);
    g.stroke();
    drawRadialGlow(g, scopeX + pH * 0.36, scopeY - pH * 0.24, pH * 0.35, C.accent, alpha * 0.45);

    const p1x = scopeX - pH * 0.44;
    const p1HipY = baseY - pH * 0.42;
    const p1ShX = p1x + pH * 0.14;
    const p1ShY = baseY - pH * 0.78 + bob * 0.4;
    g.globalAlpha = alpha * 0.92;
    g.strokeStyle = C.text;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(p1x - pH * 0.1, baseY);
    g.lineTo(p1x, p1HipY);
    g.lineTo(p1x + pH * 0.14, baseY);
    g.moveTo(p1ShX, p1ShY);
    g.lineTo(scopeX - pH * 0.18, scopeY + pH * 0.1);
    g.stroke();
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(p1x, p1HipY);
    g.lineTo(p1ShX, p1ShY);
    g.stroke();
    g.fillStyle = C.text;
    g.globalAlpha = alpha * 0.96;
    g.beginPath();
    g.arc(p1ShX + pH * 0.08, p1ShY - headR * 0.95, headR, 0, Math.PI * 2);
    g.fill();

    const p2x = p1x - pH * 0.48;
    const p2HipY = baseY - pH * 0.44;
    const p2ShY = baseY - pH * 0.86 - bob * 0.35;
    g.globalAlpha = alpha * 0.9;
    g.strokeStyle = C.text;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(p2x - pH * 0.08, baseY);
    g.lineTo(p2x, p2HipY);
    g.lineTo(p2x + pH * 0.1, baseY);
    g.stroke();
    g.strokeStyle = C.accent;
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(p2x, p2HipY);
    g.lineTo(p2x, p2ShY);
    g.stroke();
    g.fillStyle = C.text;
    g.globalAlpha = alpha * 0.96;
    g.beginPath();
    g.arc(p2x + pH * 0.03, p2ShY - headR * 1.15, headR, 0, Math.PI * 2);
    g.fill();
  } else if (variant === 2) {
    drawLantern(x + pH * 0.82);
    g.globalAlpha = alpha * 0.5;
    g.fillStyle = C.accent;
    roundRect(g, x - pH * 0.62, baseY - pH * 0.09, pH * 1.24, pH * 0.11, pH * 0.05);
    g.fill();

    const p1x = x - pH * 0.18;
    const p2x = x + pH * 0.18;
    const hipY = baseY - pH * 0.1;
    const p1ShY = hipY - pH * 0.5 + bob * 0.35;
    const p2ShX = p2x - pH * 0.1;
    const p2ShY = hipY - pH * 0.44 + bob * 0.35;

    g.globalAlpha = alpha * 0.9;
    g.strokeStyle = C.text;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(p1x, hipY);
    g.lineTo(p1x - pH * 0.24, baseY - pH * 0.04);
    g.moveTo(p2x, hipY);
    g.lineTo(p2x + pH * 0.28, baseY - pH * 0.04);
    g.stroke();
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(p1x, hipY);
    g.lineTo(p1x, p1ShY);
    g.stroke();
    g.strokeStyle = C.accent;
    g.beginPath();
    g.moveTo(p2x, hipY);
    g.lineTo(p2ShX, p2ShY);
    g.stroke();

    g.fillStyle = C.text;
    g.globalAlpha = alpha * 0.96;
    g.beginPath();
    g.arc(p1x + pH * 0.02, p1ShY - headR * 1.1, headR, 0, Math.PI * 2);
    g.arc(p2ShX - pH * 0.06, p2ShY - headR * 0.95, headR * 0.95, 0, Math.PI * 2);
    g.fill();

    const floatPhase = (S.time * 0.55 + seed) % 1;
    const sx = x + Math.sin(floatPhase * Math.PI * 2) * pH * 0.1;
    const sy = p1ShY - headR * 2.2 - floatPhase * pH * 0.65;
    const sr = pH * 0.12 * (1 - floatPhase * 0.4);
    const sa = alpha * Math.sin(floatPhase * Math.PI) * 0.9;
    if (sa > 0.04) {
      drawRadialGlow(g, sx, sy, sr * 2.6, C.warning, sa * 0.55);
      g.globalAlpha = sa;
      g.fillStyle = C.warning;
      g.beginPath();
      g.moveTo(sx, sy - sr);
      g.lineTo(sx + sr * 0.5, sy);
      g.lineTo(sx, sy + sr);
      g.lineTo(sx - sr * 0.5, sy);
      g.closePath();
      g.fill();
    }
  } else {
    drawLantern(x - pH * 1.15);
    g.globalAlpha = alpha * 0.5;
    g.fillStyle = C.accent;
    roundRect(g, x - pH * 0.92, baseY - pH * 0.08, pH * 1.9, pH * 0.1, pH * 0.05);
    g.fill();

    const lHeadX = x - pH * 0.64;
    const lHeadY = baseY - pH * 0.22 + bob * 0.3;
    g.globalAlpha = alpha * 0.94;
    g.strokeStyle = C.text;
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(lHeadX + headR, baseY - pH * 0.16);
    g.lineTo(x - pH * 0.12, baseY - pH * 0.14);
    g.stroke();
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(x - pH * 0.12, baseY - pH * 0.14);
    g.lineTo(x + pH * 0.04, baseY - pH * 0.32);
    g.lineTo(x + pH * 0.16, baseY - pH * 0.06);
    g.stroke();
    g.fillStyle = C.text;
    g.globalAlpha = alpha * 0.96;
    g.beginPath();
    g.arc(lHeadX, lHeadY, headR, 0, Math.PI * 2);
    g.fill();

    const rHeadX = x + pH * 0.68;
    const rHeadY = baseY - pH * 0.34 - bob * 0.3;
    g.globalAlpha = alpha * 0.92;
    g.strokeStyle = C.accent;
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(x + pH * 0.3, baseY - pH * 0.12);
    g.lineTo(rHeadX - pH * 0.08, rHeadY + headR * 0.9);
    g.stroke();
    g.strokeStyle = C.text;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(x + pH * 0.3, baseY - pH * 0.12);
    g.lineTo(x + pH * 0.02, baseY - pH * 0.06);
    g.moveTo(rHeadX - pH * 0.08, rHeadY + headR * 0.9);
    g.lineTo(rHeadX + pH * 0.12, baseY - pH * 0.06);
    g.stroke();
    g.fillStyle = C.text;
    g.globalAlpha = alpha * 0.96;
    g.beginPath();
    g.arc(rHeadX, rHeadY, headR, 0, Math.PI * 2);
    g.fill();
  }

  g.restore();
}

/**
 * Low-altitude plains scenery: swaying grass meadow, spinning windmills,
 * cozy cottages with rising chimney smoke, trees, and wooden fences.
 * Smoothly sinks and fades out as the bird climbs into high altitude.
 */
function drawPlainsScenery(
  g: CanvasRenderingContext2D,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  bounds: CameraWorldBounds,
): void {
  const plainVis = Math.max(0, Math.min(1, 1 - (S.altitudeRatio - 0.15) / 0.65));
  if (plainVis <= 0.01) return;

  const gh = H * GROUND_H;
  // Keep plains anchored cleanly above the foreground floor across low & mid altitudes;
  // only sink smoothly below the floor as the bird climbs into the upper cloud layer.
  const sinkY = Math.max(0, S.altitudeRatio - 0.4) * H * 0.28;
  const groundY = H - gh + sinkY;
  const unit = Math.max(44, H * 0.22);
  const night = skyNightFactor(C.sky);
  // Smooth continuous scroll synced with simulation time
  const scrollPx = S.time * H * (S.mode === 'play' ? 0.14 : 0.055);
  const firstIdx = Math.floor((scrollPx + bounds.minX) / unit) - 1;
  const lastIdx = Math.ceil((scrollPx + bounds.maxX) / unit) + 1;

  g.save();
  g.globalAlpha = plainVis;

  // Soft meadow strip right above ground line
  const meadowH = H * 0.036;
  const meadowBottom = Math.max(groundY + meadowH, bounds.maxY);
  g.save();
  g.globalAlpha = plainVis * 0.26;
  g.fillStyle = C.success;
  g.beginPath();
  g.moveTo(bounds.minX, meadowBottom);
  for (let x = bounds.minX; x <= bounds.maxX; x += 32) {
    const wave = Math.sin((x + scrollPx) * 0.018) * H * 0.008;
    g.lineTo(x, groundY - meadowH * 0.55 + wave);
  }
  g.lineTo(
    bounds.maxX,
    groundY - meadowH * 0.55 + Math.sin((bounds.maxX + scrollPx) * 0.018) * H * 0.008,
  );
  g.lineTo(bounds.maxX, meadowBottom);
  g.closePath();
  g.fill();
  g.restore();

  // Procedural plains props per scrolling tile
  for (let idx = firstIdx; idx <= lastIdx; idx++) {
    const x = idx * unit - scrollPx;
    // Deterministic pseudo-hash per tile
    const h = Math.abs(Math.sin(idx * 127.1 + 311.7) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(idx * 269.5 + 183.3) * 19341.123) % 1;
    const baseY = groundY + Math.sin((x + scrollPx) * 0.018) * H * 0.005;

    if (h < 0.27) {
      // --- Animated Windmill (风车) ---
      const towerH = H * (0.115 + h2 * 0.032);
      const baseW = towerH * 0.38;
      const topW = towerH * 0.2;
      const hubY = baseY - towerH * 0.86;
      const bladeLen = towerH * 0.62;
      const rot = S.time * (1.7 + h2 * 0.8) + idx * 1.3;

      g.save();
      // Warm night glow behind windmill hub & doorway on dark themes
      if (night > 0.05) {
        const pulse = 0.88 + Math.sin(S.time * 3.1 + idx) * 0.12;
        drawRadialGlow(g, x, hubY, bladeLen * 1.15, C.warning, plainVis * night * 0.42 * pulse);
        drawRadialGlow(g, x, baseY - baseW * 0.22, towerH * 0.55, C.warning, plainVis * night * 0.28);
      }

      g.globalAlpha = plainVis * (0.42 + night * 0.16);
      // Tower body
      g.fillStyle = C.text;
      g.beginPath();
      g.moveTo(x - baseW / 2, baseY);
      g.lineTo(x - topW / 2, baseY - towerH);
      g.lineTo(x + topW / 2, baseY - towerH);
      g.lineTo(x + baseW / 2, baseY);
      g.closePath();
      g.fill();

      // Conical roof cap
      g.fillStyle = C.accent;
      g.beginPath();
      g.moveTo(x - topW * 0.72, baseY - towerH);
      g.lineTo(x, baseY - towerH * 1.18);
      g.lineTo(x + topW * 0.72, baseY - towerH);
      g.closePath();
      g.fill();

      // Arched doorway & tower window (glow warm yellow in dark scenes!)
      g.fillStyle = night > 0.25 ? C.warning : C.sky;
      g.globalAlpha = plainVis * (night > 0.25 ? 0.85 : 0.5);
      g.beginPath();
      g.arc(x, baseY - baseW * 0.28, baseW * 0.16, Math.PI, 0);
      g.lineTo(x + baseW * 0.16, baseY);
      g.lineTo(x - baseW * 0.16, baseY);
      g.closePath();
      g.fill();
      if (night > 0.15) {
        const tw = topW * 0.34;
        g.fillRect(x - tw / 2, baseY - towerH * 0.62, tw, tw * 1.2);
      }

      // Rotating 4-blade sails
      g.globalAlpha = plainVis * (0.48 + night * 0.24);
      g.translate(x, hubY);
      g.rotate(rot);
      g.strokeStyle = night > 0.25 ? C.accent : C.text;
      g.lineWidth = Math.max(1.3, H * 0.0028);
      g.fillStyle = C.accent;
      for (let b = 0; b < 4; b++) {
        g.save();
        g.rotate((b * Math.PI) / 2);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -bladeLen);
        g.stroke();
        // Sail cloth
        g.globalAlpha = plainVis * (0.28 + night * 0.22);
        g.fillRect(1.5, -bladeLen * 0.92, bladeLen * 0.2, bladeLen * 0.66);
        // Tiny glowing lantern tip on each blade at night
        if (night > 0.2) {
          g.globalAlpha = plainVis * night * 0.85;
          g.fillStyle = C.warning;
          g.beginPath();
          g.arc(0, -bladeLen, Math.max(1.5, H * 0.0032), 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
      g.globalAlpha = plainVis * (0.65 + night * 0.35);
      g.fillStyle = C.warning;
      g.beginPath();
      g.arc(0, 0, Math.max(2.2, H * 0.006), 0, Math.PI * 2);
      g.fill();
      g.restore();
    } else if (h < 0.56) {
      // --- Cozy House / Cottage (房子 + 烟囱飘烟) ---
      const houseW = H * (0.074 + h2 * 0.024);
      const houseH = houseW * 0.66;
      const roofH = houseW * 0.42;

      g.save();
      const winS = houseW * 0.22;
      const winCx = x - houseW * 0.21;
      const winCy = baseY - houseH * 0.56;
      if (night > 0.05) {
        const flicker = 0.88 + Math.sin(S.time * 5.2 + idx * 2.3) * 0.12;
        drawRadialGlow(g, winCx, winCy, houseW * 1.05, C.warning, plainVis * night * 0.42 * flicker);
        drawRadialGlow(g, x + houseW * 0.18, baseY - houseH * 0.26, houseW * 0.65, C.warning, plainVis * night * 0.25);
      }

      g.globalAlpha = plainVis * (0.38 + night * 0.16);
      // Chimney + animated rising smoke puffs
      const chimX = x + houseW * 0.22;
      const chimTop = baseY - houseH - roofH * 0.72;
      g.fillStyle = C.text;
      g.fillRect(chimX - houseW * 0.07, chimTop, houseW * 0.14, roofH * 0.55);

      for (let sp = 0; sp < 3; sp++) {
        const phase = (S.time * 0.45 + sp / 3 + h2) % 1;
        const sx = chimX + Math.sin(phase * Math.PI * 2 + idx) * houseW * 0.12 - phase * houseW * 0.18;
        const sy = chimTop - phase * houseH * 0.95;
        const sr = houseW * (0.06 + phase * 0.1);
        g.globalAlpha = plainVis * (1 - phase) * (0.22 + night * 0.1);
        g.fillStyle = C.text;
        g.beginPath();
        g.arc(sx, sy, sr, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = plainVis * (0.38 + night * 0.16);

      // House wall
      g.fillStyle = C.text;
      g.fillRect(x - houseW / 2, baseY - houseH, houseW, houseH);

      // Pitched roof
      g.fillStyle = C.warning;
      g.globalAlpha = plainVis * (0.45 + night * 0.22);
      g.beginPath();
      g.moveTo(x - houseW * 0.62, baseY - houseH);
      g.lineTo(x, baseY - houseH - roofH);
      g.lineTo(x + houseW * 0.62, baseY - houseH);
      g.closePath();
      g.fill();

      // Warm lit window + door (bright warm lantern glow at night!)
      g.fillStyle = night > 0.25 ? C.warning : C.sky;
      g.globalAlpha = plainVis * (night > 0.25 ? 0.92 : 0.55);
      g.fillRect(x - houseW * 0.32, baseY - houseH * 0.68, winS, winS);
      g.fillRect(x + houseW * 0.08, baseY - houseH * 0.52, houseW * 0.2, houseH * 0.52);
      g.restore();
    } else if (night > 0.22 && h >= 0.72 && h < 0.9) {
      // --- Nighttime Stargazing Couple (4 distinct poses) ---
      const h3 = Math.abs(Math.sin(idx * 419.2 + 97.1) * 28411.719) % 1;
      const variant = Math.floor(h3 * 4) % 4;
      const starVis = Math.min(1, (night - 0.22) / 0.35);
      drawNightStargazers(g, x, baseY, H, S, C, plainVis * starVis, variant, idx + h3);
    } else if (h < 0.84) {
      // --- Swaying Plains Trees (摇曳树木) ---
      const treeCount = h2 > 0.5 ? 2 : 1;
      g.globalAlpha = plainVis * 0.36;
      for (let ti = 0; ti < treeCount; ti++) {
        const tx = x + (ti === 0 ? 0 : unit * 0.22);
        const th = H * (0.048 + ((h2 + ti * 0.27) % 0.4) * 0.05);
        const sway = Math.sin(S.time * 2.2 + idx * 1.7 + ti) * H * 0.004;
        // Trunk
        g.fillStyle = C.text;
        g.fillRect(tx - th * 0.08, baseY - th * 0.52, th * 0.16, th * 0.52);
        // Fluffy canopy
        g.fillStyle = C.success;
        g.beginPath();
        g.arc(tx + sway, baseY - th * 0.72, th * 0.42, 0, Math.PI * 2);
        g.arc(tx - th * 0.25 + sway * 0.8, baseY - th * 0.56, th * 0.3, 0, Math.PI * 2);
        g.arc(tx + th * 0.25 + sway * 0.8, baseY - th * 0.56, th * 0.3, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      // --- Wooden Meadow Fence + Night Lantern Post (木栅栏与夜灯) ---
      const fw = unit * 0.42;
      const fh = H * 0.022;
      g.globalAlpha = plainVis * (0.3 + night * 0.18);
      g.strokeStyle = C.text;
      g.lineWidth = Math.max(1.2, H * 0.0028);
      g.beginPath();
      for (let p = 0; p < 4; p++) {
        const px = x - fw / 2 + (fw / 3) * p;
        g.moveTo(px, baseY);
        g.lineTo(px, baseY - fh);
      }
      g.moveTo(x - fw / 2, baseY - fh * 0.72);
      g.lineTo(x + fw / 2, baseY - fh * 0.72);
      g.moveTo(x - fw / 2, baseY - fh * 0.35);
      g.lineTo(x + fw / 2, baseY - fh * 0.35);

      // Glowing roadside lantern post on dark scenes
      if (night > 0.1) {
        const lampX = x + fw * 0.56;
        const lampTop = baseY - fh * 2.1;
        g.moveTo(lampX, baseY);
        g.lineTo(lampX, lampTop);
        g.stroke();
        const pulse = 0.85 + Math.sin(S.time * 4.0 + idx) * 0.15;
        drawRadialGlow(g, lampX, lampTop, fh * 2.4, C.warning, plainVis * night * 0.45 * pulse);
        g.globalAlpha = plainVis * night * 0.95;
        g.fillStyle = C.warning;
        g.beginPath();
        g.arc(lampX, lampTop, Math.max(2, H * 0.0042), 0, Math.PI * 2);
        g.fill();
      } else {
        g.stroke();
      }
    }

    // Floating warm fireflies above the meadow at night
    if (night > 0.2) {
      const fx = x + (h2 - 0.5) * unit * 0.7;
      const fy = baseY - H * (0.025 + h * 0.065) + Math.sin(S.time * 2.6 + idx * 1.9) * H * 0.012;
      const glow = 0.45 + 0.55 * Math.sin(S.time * 4.5 + idx * 3.1);
      drawRadialGlow(g, fx, fy, H * 0.022, C.warning, plainVis * night * 0.35 * glow);
      g.globalAlpha = plainVis * night * 0.85 * glow;
      g.fillStyle = C.warning;
      g.beginPath();
      g.arc(fx, fy, Math.max(1.3, H * 0.0026), 0, Math.PI * 2);
      g.fill();
    }

    // Swaying grass tufts along every tile (batched into 1 stroke per tile)
    g.globalAlpha = plainVis * 0.42;
    g.strokeStyle = C.success;
    g.lineWidth = Math.max(1.2, H * 0.0024);
    g.lineCap = 'round';
    g.beginPath();
    for (let gi = 0; gi < 3; gi++) {
      const gx = x + (gi - 1) * (unit * 0.31) + h2 * unit * 0.1;
      const ghBlade = H * (0.012 + ((gi + h) % 0.5) * 0.012);
      const bend = Math.sin(S.time * 3.4 + idx * 2.1 + gi * 1.4) * ghBlade * 0.45;
      g.moveTo(gx, baseY);
      g.quadraticCurveTo(gx + bend * 0.5, baseY - ghBlade * 0.6, gx + bend, baseY - ghBlade);
      g.moveTo(gx + 3, baseY);
      g.quadraticCurveTo(
        gx + 3 + bend * 0.6,
        baseY - ghBlade * 0.5,
        gx + 4 + bend * 1.1,
        baseY - ghBlade * 0.8,
      );
    }
    g.stroke();
  }

  g.restore();
}

/**
 * High-altitude animated foreground clouds & wind wisps that drift in front
 * of the bird with fast parallax when flying high. Kept translucent and
 * edge-biased so gameplay readability stays crystal clear.
 */
function drawForegroundClouds(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const cloudVis = Math.max(0, Math.min(1, (S.altitudeRatio - 0.35) / 0.55));
  if (cloudVis <= 0.01) return;

  const spanW = W + H * 1.2;
  const padX = H * 0.6;
  const speedScale = S.mode === 'play' ? 1.0 : 0.35;
  const night = skyNightFactor(C.sky);
  // On dark themes (midnight/cyber), C.sky is dark; use luminous cloud fill + accent rim instead!
  const cloudFill = night > 0.35 ? C.text : C.sky;
  const cloudRim = night > 0.35 ? C.accent : C.onAccent;

  g.save();
  // 8 animated foreground cloud clusters at varying parallax depths
  for (let i = 0; i < 8; i++) {
    const seed = i * 1.6180339;
    const isTop = i % 2 === 0;
    const layerSpeed = H * (0.24 + (i % 3) * 0.09) * speedScale;
    const rawX = (i * 0.145 * spanW - S.time * layerSpeed) % spanW;
    const x = (rawX < 0 ? rawX + spanW : rawX) - padX;
    // Keep foreground clouds mostly along upper/lower thirds so center sightline stays clear
    const baseBandY = isTop
      ? H * (0.06 + ((seed * 3.7) % 0.18))
      : H * (0.76 + ((seed * 2.9) % 0.15));
    const bob = Math.sin(S.time * (1.2 + (i % 3) * 0.35) + seed * 5) * H * 0.016;
    const y = baseBandY + bob;
    const pulse = 1 + Math.sin(S.time * 1.9 + seed * 4) * 0.045;
    const r = H * (0.055 + (i % 3) * 0.024) * pulse;

    g.save();
    g.globalAlpha = cloudVis * (night > 0.35 ? 0.14 + (i % 3) * 0.04 : 0.24 + (i % 3) * 0.06);
    g.fillStyle = cloudFill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.arc(x + r * 0.95, y + r * 0.14, r * 0.78, 0, Math.PI * 2);
    g.arc(x - r * 0.92, y + r * 0.18, r * 0.72, 0, Math.PI * 2);
    g.arc(x + r * 0.22, y - r * 0.38, r * 0.66, 0, Math.PI * 2);
    g.fill();

    // Subtle rim highlight (moonlit/neon edge at night)
    g.globalAlpha = cloudVis * (night > 0.35 ? 0.24 : 0.14);
    g.strokeStyle = cloudRim;
    g.lineWidth = Math.max(1.5, r * 0.06);
    g.stroke();
    g.restore();
  }

  // Delicate mid-air wispy cloud ribbons streaking across at high altitude
  if (cloudVis > 0.35) {
    const wispVis = (cloudVis - 0.35) / 0.65;
    g.strokeStyle = night > 0.35 ? C.accent : C.sky;
    g.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const wSpeed = H * (0.42 + i * 0.08) * speedScale;
      const rawX = (i * 0.23 * spanW - S.time * wSpeed) % spanW;
      const x = (rawX < 0 ? rawX + spanW : rawX) - padX;
      const y = H * (0.22 + i * 0.14) + Math.sin(S.time * 2.4 + i * 2.1) * H * 0.012;
      const len = H * (0.14 + (i % 3) * 0.06);
      g.globalAlpha = wispVis * (night > 0.35 ? 0.26 : 0.22);
      g.lineWidth = Math.max(2, H * 0.008);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + len * 0.5, y - H * 0.012, x + len, y);
      g.stroke();
    }
  }
  g.restore();
}

function drawPipes(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  bounds: CameraWorldBounds,
): void {
  const lv = S.level;
  if (!lv) return;
  const pw = H * PIPE_W_H;
  const capH = Math.max(6, H * 0.032);
  const over = pw * 0.08;
  const gh = H * GROUND_H;
  const topBleed = Math.max(H * 1.5, -bounds.minY + H * 0.5);
  const birdXPx = W * BIRD_X_W;

  const speedPx = SPEED_H * H;
  const maxX = bounds.maxX + pw + over;
  const minRightX = bounds.minX - pw - over;

  g.save();
  for (let i = 0; i < lv.pipes.length; i++) {
    const pipe = lv.pipes[i];
    const cx = birdXPx + speedPx * (pipe.t - S.song);
    const x = cx - pw / 2;
    if (x > maxX) break;
    if (x + pw + over < minRightX) continue;
    const top = (pipe.gapTop - S.camY) * H;
    const bottom = (pipe.gapBottom - S.camY) * H;
    const flash = pipe.clearFlash || 0;

    g.globalAlpha = 1;
    g.fillStyle = C.success;
    g.fillRect(x, -topBleed, pw, Math.max(0, top + topBleed));
    g.fillRect(x, bottom, pw, Math.max(0, H - gh - bottom));

    g.globalAlpha = 0.22 + flash * 0.35;
    g.fillStyle = C.onAccent;
    g.fillRect(x + pw * 0.14, -topBleed, pw * 0.12, Math.max(0, top + topBleed));
    g.fillRect(x + pw * 0.14, bottom, pw * 0.12, Math.max(0, H - gh - bottom));

    g.globalAlpha = 1;
    g.fillStyle = C.success;
    roundRect(g, x - over, top - capH, pw + over * 2, capH, capH * 0.35);
    g.fill();
    roundRect(g, x - over, bottom, pw + over * 2, capH, capH * 0.35);
    g.fill();

    g.globalAlpha = 0.22 + flash * 0.4;
    g.fillStyle = C.onAccent;
    g.fillRect(x - over + pw * 0.14, top - capH, pw * 0.12, capH);
    g.fillRect(x - over + pw * 0.14, bottom, pw * 0.12, capH);

    // Subtle flash highlight when pipe is cleared
    if (flash > 0.01) {
      g.globalAlpha = flash * 0.45;
      g.fillStyle = C.warning;
      roundRect(g, x - over, top - capH, pw + over * 2, capH, capH * 0.35);
      g.fill();
      roundRect(g, x - over, bottom, pw + over * 2, capH, capH * 0.35);
      g.fill();
    }
  }
  g.restore();
}

function drawGround(
  g: CanvasRenderingContext2D,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  bounds: CameraWorldBounds,
): void {
  const gh = H * GROUND_H;
  const groundTop = H - gh;
  const groundW = bounds.maxX - bounds.minX;
  const groundFillH = Math.max(gh, bounds.maxY - groundTop);

  g.save();
  g.fillStyle = C.border;
  g.globalAlpha = 0.85;
  g.fillRect(bounds.minX, groundTop, groundW, groundFillH);

  g.globalAlpha = 1;
  g.fillStyle = C.success;
  g.fillRect(bounds.minX, groundTop, groundW, Math.max(3, H * 0.009));

  g.globalAlpha = 0.12;
  g.strokeStyle = C.text;
  g.lineWidth = Math.max(1, H * 0.0035);
  const step = H * GROUND_TILE_H;
  const off = S.ground % step;
  const startX = Math.floor((bounds.minX - gh - step) / step) * step;
  g.beginPath();
  for (let x = startX; x < bounds.maxX + gh + step; x += step) {
    g.moveTo(x - off, groundTop + 5);
    g.lineTo(x - off + gh * 0.75, H);
  }
  g.stroke();
  g.restore();
}

function drawTrail(
  g: CanvasRenderingContext2D,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const trail = S.fx.trail;
  if (trail.length < 2) return;
  const r = H * R_H;
  const prevBeat = S.level && S.nextBeat > 0 ? S.level.beats[S.nextBeat - 1] : null;
  const color = S.golden
    ? C.warning
    : prevBeat
      ? prevBeat.fire
        ? FIRE_COLOR
        : ICE_COLOR
      : C.accent;

  // Tapered ribbon connecting recent positions
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 1; i < trail.length; i++) {
    const prev = trail[i - 1];
    const curr = trail[i];
    const ratio = curr.life / curr.max;
    g.globalAlpha = ratio * (S.golden ? 0.34 : 0.22);
    g.strokeStyle = color;
    g.lineWidth = Math.max(1.5, r * 1.15 * ratio);
    g.beginPath();
    g.moveTo(prev.x, prev.y);
    g.lineTo(curr.x, curr.y);
    g.stroke();
  }
  g.restore();

  // Subtle afterimage silhouettes when combo is high or golden
  if (S.golden || S.fx.combo >= 8) {
    g.save();
    for (let i = 0; i < trail.length; i += 4) {
      const tp = trail[i];
      const ratio = tp.life / tp.max;
      g.save();
      g.translate(tp.x, tp.y);
      g.rotate(tp.rot);
      g.globalAlpha = ratio * 0.16;
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(0, 0, r * 1.15 * (0.7 + 0.3 * ratio), r * 0.9 * (0.7 + 0.3 * ratio), 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.restore();
  }
}

function drawParts(
  g: CanvasRenderingContext2D,
  S: SimulationState,
  C: ThemeColors,
): void {
  // Legacy golden trail dots
  if (S.parts.length) {
    g.save();
    g.fillStyle = C.warning;
    for (const p of S.parts) {
      g.globalAlpha = Math.max(0, p.life / p.max) * 0.8;
      g.beginPath();
      g.arc(p.x, p.y, p.s, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  // Rich particles (feathers, sparks, confetti)
  if (!S.fx.particles.length) return;
  g.save();
  g.lineCap = 'round';
  for (const p of S.fx.particles) {
    const ratio = Math.max(0, p.life / p.max);
    g.globalAlpha = Math.min(1, ratio * 1.25);
    const fill = resolveColor(p.color, C);

    if (p.kind === 'spark') {
      const speed = Math.hypot(p.vx, p.vy);
      const nx = speed > 1 ? p.vx / speed : 1;
      const ny = speed > 1 ? p.vy / speed : 0;
      const len = Math.max(p.size * 1.6, Math.min(p.size * 6, speed * 0.032));
      g.strokeStyle = fill;
      g.lineWidth = Math.max(1.4, p.size * 0.75 * ratio);
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - nx * len, p.y - ny * len);
      g.stroke();
    } else if (p.kind === 'feather') {
      g.save();
      g.fillStyle = fill;
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.beginPath();
      g.ellipse(0, 0, p.size * 1.35, p.size * 0.48, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    } else if (p.kind === 'confetti') {
      g.save();
      g.fillStyle = fill;
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      const flip = Math.cos(p.rot * 2.2);
      g.fillRect(-p.size * 0.6, -p.size * 0.35 * flip, p.size * 1.2, p.size * 0.7 * Math.abs(flip) + 1);
      g.restore();
    } else {
      g.fillStyle = fill;
      g.beginPath();
      g.arc(p.x, p.y, p.size * ratio, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

function drawShockwaves(
  g: CanvasRenderingContext2D,
  S: SimulationState,
  C: ThemeColors,
): void {
  if (!S.fx.rings.length) return;
  g.save();
  for (const ring of S.fx.rings) {
    const k = 1 - Math.max(0, ring.life / ring.max);
    const ease = 1 - (1 - k) * (1 - k);
    const radius = ring.r0 + (ring.r1 - ring.r0) * ease;
    g.globalAlpha = (1 - k) * 0.82;
    g.strokeStyle = resolveColor(ring.color, C);
    g.lineWidth = Math.max(1, ring.lineWidth * (1 - k * 0.65));
    g.beginPath();
    g.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

function drawClicks(
  g: CanvasRenderingContext2D,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  screenSpace: boolean,
): void {
  if (!S.clicks.length) return;
  const base = H * R_H;
  g.save();
  g.strokeStyle = C.accent;
  g.fillStyle = C.accent;
  g.lineWidth = Math.max(1.5, base * 0.18);
  for (const ck of S.clicks) {
    if (Boolean(ck.screenSpace) !== screenSpace) continue;
    const k = 1 - ck.life / ck.max;
    g.globalAlpha = (1 - k) * 0.85;
    g.beginPath();
    g.arc(ck.x, ck.y, base * 0.45 + k * base * 1.7, 0, Math.PI * 2);
    g.stroke();

    g.globalAlpha = (1 - k) * 0.35;
    g.beginPath();
    g.arc(ck.x, ck.y, Math.max(1, base * 0.3 * (1 - k)), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function drawBirdBody(
  g: CanvasRenderingContext2D,
  r: number,
  wingAngle: number,
  golden: boolean,
  C: ThemeColors,
  overrideFill?: string,
): void {
  const body = overrideFill || (golden ? C.warning : C.accent);
  const wing = overrideFill || (golden ? C.accent : C.onAccent);

  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-r * 1.05, 0);
  g.lineTo(-r * 1.65, -r * 0.35);
  g.lineTo(-r * 1.55, r * 0.3);
  g.closePath();
  g.fill();

  g.beginPath();
  g.ellipse(0, 0, r * 1.22, r, 0, 0, Math.PI * 2);
  g.fill();

  if (overrideFill) return;

  g.save();
  g.globalAlpha = 0.28;
  g.fillStyle = C.onAccent;
  g.beginPath();
  g.ellipse(r * 0.18, r * 0.38, r * 0.78, r * 0.48, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  g.save();
  g.translate(-r * 0.12, r * 0.06);
  g.rotate(Math.sin(wingAngle) * 0.55 + 0.15);
  g.fillStyle = wing;
  g.beginPath();
  g.ellipse(0, 0, r * 0.72, r * 0.4, -0.35, 0, Math.PI * 2);
  g.fill();
  g.restore();

  g.fillStyle = C.sky;
  g.beginPath();
  g.arc(r * 0.5, -r * 0.36, r * 0.3, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = C.text;
  g.beginPath();
  g.arc(r * 0.57, -r * 0.36, r * 0.14, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = golden ? C.danger : C.warning;
  g.beginPath();
  g.moveTo(r * 1.02, -r * 0.08);
  g.lineTo(r * 1.62, r * 0.1);
  g.lineTo(r * 0.98, r * 0.3);
  g.closePath();
  g.fill();
}

function drawBird(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  chromaPx: number,
): void {
  const b = S.bird;
  const r = H * R_H;
  const bx = W * BIRD_X_W;
  const by = (b.y - S.camY) * H;

  // Chromatic aberration RGB ghost split during impact / hitstop
  if (chromaPx > 0.4) {
    g.save();
    g.translate(bx - chromaPx, by);
    g.rotate(b.rot);
    g.scale(S.fx.squashX, S.fx.squashY);
    g.globalAlpha = 0.42;
    drawBirdBody(g, r, b.wing, S.golden, C, C.danger);
    g.restore();

    g.save();
    g.translate(bx + chromaPx, by);
    g.rotate(b.rot);
    g.scale(S.fx.squashX, S.fx.squashY);
    g.globalAlpha = 0.42;
    drawBirdBody(g, r, b.wing, S.golden, C, C.accent);
    g.restore();
  }

  g.save();
  g.translate(bx, by);
  g.rotate(b.rot);
  g.scale(S.fx.squashX, S.fx.squashY);
  drawBirdBody(g, r, b.wing, S.golden, C);

  // Impact-frame bright silhouette flash (hitstop / perfect strike feel)
  if (S.fx.impactFlashTimer > 0) {
    g.globalAlpha = Math.min(0.85, S.fx.impactFlashTimer * 18);
    drawBirdBody(g, r, b.wing, S.golden, C, C.onAccent);
  }
  g.restore();
}

function drawOrbiter(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const lv = S.level;
  if (
    !lv ||
    !S.orbiterVisible ||
    S.mode === 'ready' ||
    (S.mode === 'over' && !S.won) ||
    S.nextBeat >= lv.N
  ) {
    return;
  }

  const i = S.nextBeat;
  const beat = lv.beats[i];
  const prevT = i > 0 ? lv.beats[i - 1].t : lv.beats[0].t - 0.5;
  const span = Math.max(0.05, beat.t - prevT);
  const u = Math.max(0, Math.min(1.25, (S.song - prevT) / span));
  const angle = Math.PI + Math.PI * u;

  const r = H * R_H;
  const bx = W * BIRD_X_W;
  const by = (S.bird.y - S.camY) * H;
  const orbitR = r * 2.15;
  const orbR = r * 0.56;
  const orbColor = beat.fire ? FIRE_COLOR : ICE_COLOR;
  const birdRingColor = beat.fire ? ICE_COLOR : FIRE_COLOR;
  const inWindow = Math.abs(S.song - beat.t) <= HIT_WINDOW;

  g.save();
  // Subtle opposite-element ring around the main bird
  g.strokeStyle = birdRingColor;
  g.globalAlpha = 0.32;
  g.lineWidth = Math.max(1.5, r * 0.13);
  g.beginPath();
  g.arc(bx, by, r * 1.38, 0, Math.PI * 2);
  g.stroke();

  // Dynamic world-space motion trail generated as the orbiter moves
  const oTrail = S.fx.orbiterTrail;
  const maxJump = r * 3.5;
  g.lineCap = 'round';
  for (let tIdx = 1; tIdx < oTrail.length; tIdx++) {
    const prev = oTrail[tIdx - 1];
    const curr = oTrail[tIdx];
    if (prev.fire !== curr.fire) continue;
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > maxJump) continue;
    const ratio = Math.max(0, curr.life / curr.max);
    g.strokeStyle = curr.fire ? FIRE_COLOR : ICE_COLOR;
    g.globalAlpha = ratio * 0.5;
    g.lineWidth = Math.max(1.4, orbR * 0.9 * ratio);
    g.beginPath();
    g.moveTo(prev.x, prev.y);
    g.lineTo(curr.x, curr.y);
    g.stroke();
  }

  // Orbiting mini companion bird (fire-red / ice-blue)
  const ox = bx + Math.cos(angle) * orbitR;
  const oy = by + Math.sin(angle) * orbitR;
  const drawR = inWindow ? orbR * 1.28 : orbR;
  const pitch = Math.cos(angle) * 0.42;
  const wingFlap = Math.sin(S.time * (inWindow ? 36 : 22)) * 0.65;

  if (inWindow) {
    g.globalAlpha = 0.26;
    g.fillStyle = orbColor;
    g.beginPath();
    g.arc(ox, oy, drawR * 2.05, 0, Math.PI * 2);
    g.fill();
  }

  g.save();
  g.translate(ox, oy);
  g.rotate(pitch);

  // Tail
  g.globalAlpha = 1;
  g.fillStyle = orbColor;
  g.beginPath();
  g.moveTo(-drawR * 0.9, 0);
  g.lineTo(-drawR * 1.55, -drawR * 0.38);
  g.lineTo(-drawR * 1.45, drawR * 0.34);
  g.closePath();
  g.fill();

  // Round body
  g.beginPath();
  g.ellipse(0, 0, drawR * 1.12, drawR * 0.92, 0, 0, Math.PI * 2);
  g.fill();

  // Flapping mini wing
  g.save();
  g.translate(-drawR * 0.14, drawR * 0.05);
  g.rotate(wingFlap);
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.88;
  g.beginPath();
  g.ellipse(0, 0, drawR * 0.62, drawR * 0.32, -0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Eye
  g.globalAlpha = 1;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(drawR * 0.44, -drawR * 0.28, drawR * 0.28, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = C.text;
  g.beginPath();
  g.arc(drawR * 0.51, -drawR * 0.28, drawR * 0.13, 0, Math.PI * 2);
  g.fill();

  // Tiny beak
  g.fillStyle = C.warning;
  g.beginPath();
  g.moveTo(drawR * 0.92, -drawR * 0.08);
  g.lineTo(drawR * 1.45, drawR * 0.08);
  g.lineTo(drawR * 0.9, drawR * 0.24);
  g.closePath();
  g.fill();

  g.restore();
  g.restore();
}

function drawCheckpointCloud(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  baseR: number,
  claimed: boolean,
  time: number,
  C: ThemeColors,
): void {
  const bob = Math.sin(time * 3.2 + x * 0.02) * baseR * 0.14;
  const cx = x;
  const cy = y + bob;
  const cr = baseR * 0.72;
  const rimColor = claimed ? C.success : C.warning;

  g.save();
  g.globalAlpha = claimed ? 0.55 : 0.95;

  // Soft outer aura
  g.save();
  g.globalAlpha = claimed ? 0.14 : 0.22 + Math.sin(time * 5) * 0.06;
  g.fillStyle = rimColor;
  g.beginPath();
  g.ellipse(cx, cy, cr * 2.15, cr * 1.28, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Fluffy cloud silhouette
  g.fillStyle = C.sky;
  g.strokeStyle = rimColor;
  g.lineWidth = Math.max(1.6, baseR * 0.12);
  g.beginPath();
  g.arc(cx - cr * 0.85, cy + cr * 0.15, cr * 0.62, Math.PI * 0.5, Math.PI * 1.5);
  g.arc(cx - cr * 0.25, cy - cr * 0.38, cr * 0.68, Math.PI * 1.0, Math.PI * 1.85);
  g.arc(cx + cr * 0.45, cy - cr * 0.22, cr * 0.58, Math.PI * 1.25, Math.PI * 0.05);
  g.arc(cx + cr * 0.92, cy + cr * 0.18, cr * 0.56, Math.PI * 1.5, Math.PI * 0.5);
  g.closePath();
  g.fill();
  g.stroke();

  // Center emblem: checkmark when claimed, 4-point sparkle when unclaimed
  if (claimed) {
    g.strokeStyle = C.success;
    g.lineWidth = Math.max(1.8, baseR * 0.14);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - cr * 0.35, cy + cr * 0.08);
    g.lineTo(cx - cr * 0.08, cy + cr * 0.34);
    g.lineTo(cx + cr * 0.42, cy - cr * 0.2);
    g.stroke();
  } else {
    const s = cr * (0.42 + Math.sin(time * 6) * 0.06);
    g.fillStyle = C.warning;
    g.beginPath();
    g.moveTo(cx, cy - s);
    g.quadraticCurveTo(cx, cy, cx + s, cy);
    g.quadraticCurveTo(cx, cy, cx, cy + s);
    g.quadraticCurveTo(cx, cy, cx - s, cy);
    g.quadraticCurveTo(cx, cy, cx, cy - s);
    g.closePath();
    g.fill();
  }
  g.restore();
}

function drawPathGuide(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  bounds: CameraWorldBounds,
): void {
  const lv = S.level;
  if (!lv || !lv.beats.length) return;
  const song = S.song;
  const baseR = H * R_H;
  const birdXPx = W * BIRD_X_W;
  const maxVisibleX = bounds.maxX + baseR * 4;
  const minVisibleX = bounds.minX - baseR * 4;

  const lastT = lv.beats[lv.N - 1].t;
  const minVisibleT = Math.max(0, song + (minVisibleX - birdXPx) / (SPEED_H * H));
  const maxVisibleT = Math.min(lastT, song + (maxVisibleX - birdXPx) / (SPEED_H * H));

  g.save();

  // Locate visible beat index window around S.nextBeat to avoid scanning entire song every frame
  const speedPx = SPEED_H * H;
  let startIdx = Math.min(lv.beats.length - 1, Math.max(0, S.nextBeat));
  while (startIdx > 0 && birdXPx + speedPx * (lv.beats[startIdx - 1].t - song) >= minVisibleX) {
    startIdx -= 1;
  }
  let endIdx = Math.min(lv.beats.length - 1, Math.max(startIdx, S.nextBeat));
  while (endIdx + 1 < lv.beats.length && birdXPx + speedPx * (lv.beats[endIdx].t - song) <= maxVisibleX) {
    endIdx += 1;
  }

  // 1. ADOFAI brick-style path bands between consecutive beats (batched into 2 strokes: past & future)
  g.lineWidth = Math.max(4, baseR * 0.9);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = C.accent;

  for (let pass = 0; pass < 2; pass++) {
    const isPastPass = pass === 0;
    g.globalAlpha = isPastPass ? 0.28 : 0.14;
    g.beginPath();
    let hasSeg = false;
    const jStart = Math.max(1, startIdx);
    for (let j = jStart; j <= endIdx; j++) {
      const b0 = lv.beats[j - 1];
      const b1 = lv.beats[j];
      if ((b1.t <= song) !== isPastPass) continue;
      const x0 = birdXPx + speedPx * (b0.t - song);
      const x1 = birdXPx + speedPx * (b1.t - song);
      if (x1 < minVisibleX || x0 > maxVisibleX) continue;

      hasSeg = true;
      g.moveTo(x0, (pathYAt(lv.path, b0.t) - S.camY) * H);
      for (let t = b0.t + 0.04; t < b1.t; t += 0.04) {
        g.lineTo(birdXPx + speedPx * (t - song), (pathYAt(lv.path, t) - S.camY) * H);
      }
      g.lineTo(x1, (pathYAt(lv.path, b1.t) - S.camY) * H);
    }
    if (hasSeg) g.stroke();
  }

  // 2. Thin solid centerline across visible portion of the path (beat-locked so vertices
  // always land exactly on every beat cusp and introLaunchT without frame-to-frame jitter)
  if (maxVisibleT > minVisibleT) {
    g.strokeStyle = C.accent;
    g.lineWidth = Math.max(1, baseR * 0.08);
    g.globalAlpha = 0.3;
    g.beginPath();
    let started = false;
    const appendSpan = (tA: number, tB: number): void => {
      if (tB <= tA) return;
      if (!started) {
        g.moveTo(birdXPx + speedPx * (tA - song), (pathYAt(lv.path, tA) - S.camY) * H);
        started = true;
      }
      for (let t = tA + 0.03; t < tB - 1e-6; t += 0.03) {
        g.lineTo(birdXPx + speedPx * (t - song), (pathYAt(lv.path, t) - S.camY) * H);
      }
      g.lineTo(birdXPx + speedPx * (tB - song), (pathYAt(lv.path, tB) - S.camY) * H);
    };

    if (startIdx === 0) {
      const b0T = lv.beats[0].t;
      if (lv.introLaunchT > 1e-6 && lv.introLaunchT < b0T) {
        appendSpan(0, lv.introLaunchT);
        appendSpan(lv.introLaunchT, b0T);
      } else {
        appendSpan(0, b0T);
      }
    }

    const jStart = Math.max(1, startIdx);
    for (let j = jStart; j <= endIdx; j++) {
      appendSpan(lv.beats[j - 1].t, lv.beats[j].t);
    }

    if (started) g.stroke();
  }

  // 3. Past beat judgment dots, future beat rings, and checkpoint flags (visible window only)
  for (let i = startIdx; i <= endIdx; i++) {
    const beat = lv.beats[i];
    const xx = birdXPx + speedPx * (beat.t - song);
    if (xx < minVisibleX || xx > maxVisibleX) continue;
    const yy = (beat.y - S.camY) * H;

    if (i < S.nextBeat) {
      const res = S.beatResults[i];
      if (res) {
        g.save();
        g.fillStyle = resolveColor(judgmentColor(res), C);
        g.globalAlpha = 0.92;
        g.beginPath();
        g.arc(xx, yy, baseR * 0.35, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    } else {
      const isNext = i === S.nextBeat;
      const active = isNext && Math.abs(song - beat.t) <= HIT_WINDOW;

      g.save();
      g.strokeStyle = C.accent;
      g.lineWidth = Math.max(1.5, baseR * (active ? 0.18 : isNext ? 0.13 : 0.1));
      g.globalAlpha = active ? 1 : isNext ? 0.88 : 0.45;
      if (!active) g.setLineDash([baseR * 0.4, baseR * 0.34]);

      const ringScale = active ? 2.25 + Math.sin(S.time * 28) * 0.11 : 2.25;
      g.beginPath();
      g.arc(xx, yy, baseR * ringScale, 0, Math.PI * 2);
      g.stroke();

      if (active) {
        g.setLineDash([]);
        g.globalAlpha = 0.2;
        g.fillStyle = C.accent;
        g.beginPath();
        g.arc(xx, yy, baseR * ringScale, 0, Math.PI * 2);
        g.fill();

        g.globalAlpha = 0.95;
        g.lineWidth = Math.max(1.8, baseR * 0.15);
        g.beginPath();
        g.arc(xx, yy, baseR * 1.72, 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
    }

    // Special checkpoint cloud below beat
    if (beat.checkpoint) {
      drawCheckpointCloud(
        g,
        xx,
        yy + baseR * 2.95,
        baseR,
        i <= S.lastCheckpoint,
        S.time,
        C,
      );
    }
  }

  g.restore();
}

export interface TextSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

const textSpriteCache = new Map<string, TextSprite>();
const vignetteCache = new WeakMap<
  CanvasRenderingContext2D,
  { key: string; grad: CanvasGradient }
>();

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

function drawFloatingTexts(
  g: CanvasRenderingContext2D,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  if (!S.fx.texts.length) return;
  const baseFont = Math.max(12, Math.round(H * 0.028));

  for (const tx of S.fx.texts) {
    const progress = 1 - Math.max(0, tx.life / tx.max);
    // Snappy overshoot pop in the first 18% of lifetime
    const pop =
      progress < 0.18
        ? 0.7 + (progress / 0.18) * 0.52
        : 1.22 - Math.min(1, (progress - 0.18) / 0.22) * 0.22;
    const alpha = progress > 0.65 ? Math.max(0, (1 - progress) / 0.35) : 1;
    const fillColor = resolveColor(tx.color, C);
    const sprite = getFloatingTextSprite(tx.text, fillColor, C.sky, baseFont);
    if (!sprite) continue;

    const scale = pop * tx.scale;
    const dw = sprite.w * scale;
    const dh = sprite.h * scale;
    g.save();
    g.globalAlpha = alpha;
    g.drawImage(sprite.canvas, tx.x - dw * 0.5, tx.y - dh * 0.5, dw, dh);
    if (tx.subText) {
      const subFill = resolveColor(tx.subColor ?? 'text', C);
      const subSprite = getFloatingTextSprite(tx.subText, subFill, C.sky, baseFont);
      if (subSprite) {
        const subScale = pop * (tx.subScale ?? 0.95);
        const subDw = subSprite.w * subScale;
        const subDh = subSprite.h * subScale;
        const subY = tx.y + (dh + subDh) * 0.34;
        g.drawImage(subSprite.canvas, tx.x - subDw * 0.5, subY - subDh * 0.5, subDw, subDh);
      }
    }
    g.restore();
  }
}

function drawScreenOverlayFX(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  // Impact / milestone flash
  if (S.camera.flash > 0.01) {
    g.save();
    g.globalAlpha = Math.min(0.45, S.camera.flash * 0.42);
    g.fillStyle = resolveColor(S.camera.flashColor, C);
    g.fillRect(0, 0, W, H);
    g.restore();
  }

  // Subtle rhythmic vignette during active play
  if (S.mode === 'play' && (S.fx.beatPulse > 0.02 || S.golden)) {
    const intensity = S.fx.beatPulse * 0.14 + (S.golden ? 0.08 : 0);
    const vigColor = S.golden ? C.warning : C.accent;
    const key = `${W}|${H}|${vigColor}`;
    let cached = vignetteCache.get(g);
    if (!cached || cached.key !== key) {
      const grad = g.createRadialGradient(
        W * 0.5,
        H * 0.5,
        Math.min(W, H) * 0.34,
        W * 0.5,
        H * 0.5,
        Math.max(W, H) * 0.72,
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, vigColor);
      cached = { key, grad };
      vignetteCache.set(g, cached);
    }
    g.save();
    g.globalAlpha = intensity;
    g.fillStyle = cached.grad;
    g.fillRect(0, 0, W, H);
    g.restore();
  }
}

export function drawGameFrame(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  if (!W || !H) return;

  drawSkyBackdrop(g, W, H, S, C);

  const cam = getCameraTransform(S.camera, W, H);
  const bounds = getCameraWorldBounds(W, H, cam.zoom, cam.tilt, cam.tx, cam.ty);

  g.save();
  // Apply dynamic camera transform around canvas center
  g.translate(W * 0.5 + cam.tx, H * 0.5 + cam.ty);
  g.rotate(cam.tilt);
  g.scale(cam.zoom, cam.zoom);
  g.translate(-W * 0.5, -H * 0.5);

  drawSky(g, W, H, S, C, bounds);
  drawSpeedLines(g, S, C);
  drawClouds(g, H, S, C);
  drawHills(g, H, S, C, bounds);
  drawPlainsScenery(g, H, S, C, bounds);

  if (S.mode !== 'ready' && S.level) {
    drawPipes(g, W, H, S, C, bounds);
    drawGround(g, H, S, C, bounds);
    drawTrail(g, H, S, C);
    drawParts(g, S, C);
    drawShockwaves(g, S, C);
    drawClicks(g, H, S, C, false);
    drawBird(g, W, H, S, C, cam.chromaPx);
    drawOrbiter(g, W, H, S, C);
    drawPathGuide(g, W, H, S, C, bounds);
    drawFloatingTexts(g, H, S, C);
  } else {
    drawGround(g, H, S, C, bounds);
    drawTrail(g, H, S, C);
    drawParts(g, S, C);
    drawShockwaves(g, S, C);
    drawClicks(g, H, S, C, false);
    drawBird(g, W, H, S, C, cam.chromaPx);
  }
  g.restore();

  // High-altitude animated foreground clouds (screen-space depth layer in front of bird)
  drawForegroundClouds(g, W, H, S, C);

  // Screen-space pointer/touch click ripples (exact tap pixel regardless of camera zoom/tilt)
  drawClicks(g, H, S, C, true);

  // Screen-space flash & rhythmic vignette
  drawScreenOverlayFX(g, W, H, S, C);
}
