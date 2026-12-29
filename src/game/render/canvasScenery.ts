import { GROUND_H } from "../constants";
import type { SimulationState, ThemeColors } from "../types";
import { drawRadialGlow } from "./canvasSky";
import { drawSeasonVignette } from "./canvasSeasonVignettes";
import { roundRect, skyNightFactor, type CameraWorldBounds } from "./shared";

export function drawSpeedLines(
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

export function drawClouds(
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

export function drawHills(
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
export function drawPlainsScenery(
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
    } else if (C.season && h >= 0.72 && h < 0.9) {
      // --- Seasonal Character Vignettes (18% probability) ---
      drawSeasonVignette(g, x, baseY, H, S, C, plainVis, C.season, idx + h2);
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
export function drawForegroundClouds(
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
