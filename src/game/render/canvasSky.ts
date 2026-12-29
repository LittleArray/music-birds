import type { ActiveSceneEffect, SimulationState, ThemeColors } from "../types";
import {
  BOOSTED_FIREWORK_SLOTS,
  FESTIVE_FIREWORK_SLOTS,
  FESTIVE_LANTERNS,
  getActiveSceneEffect,
  GRAND_FIREWORK_SHELLS,
  skyNightFactor,
  STAR_FIELD,
  type CameraWorldBounds,
  type FestiveFireworkSlot,
} from "./shared";

export function drawRadialGlow(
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

export function drawSkyBackdrop(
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

export function drawSky(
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
