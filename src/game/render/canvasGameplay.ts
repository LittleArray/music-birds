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
} from "../constants";
import { judgmentColor } from "../judgement";
import { findFirstPipeIndex, pathYAt } from "../level";
import type { SimulationState, ThemeColors } from "../types";
import {
  getFloatingTextSprite,
  resolveColor,
  roundRect,
  type CameraWorldBounds,
} from "./shared";

export function drawPipes(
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
  const minVisibleT = S.song + (minRightX - pw / 2 - over - birdXPx) / speedPx;
  const firstPipe = findFirstPipeIndex(lv.pipes, minVisibleT);

  g.save();
  for (let i = firstPipe; i < lv.pipes.length; i++) {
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

export function drawGround(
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
  const lipH = Math.max(3, H * 0.009);

  g.save();
  g.fillStyle = C.border;
  g.globalAlpha = 0.85;
  g.fillRect(bounds.minX, groundTop, groundW, groundFillH);

  g.globalAlpha = 1;
  g.fillStyle = C.success;
  g.fillRect(bounds.minX, groundTop, groundW, lipH);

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

  const season = C.season;
  if (season) {
    const firstTile = Math.floor((bounds.minX + S.ground) / step) - 1;
    const lastTile = Math.ceil((bounds.maxX + S.ground) / step) + 1;

    if (season === 'spring') {
      g.globalAlpha = 0.55;
      g.fillStyle = '#a7f3a0';
      g.fillRect(bounds.minX, groundTop, groundW, Math.max(1.5, lipH * 0.42));
      const flowerR = Math.max(2, H * 0.0046);
      for (let ti = firstTile; ti <= lastTile; ti++) {
        const tileX = ti * step - S.ground;
        const hash = Math.abs(Math.sin(ti * 73.13 + 11.7));
        const fx = tileX + (hash * 0.7 + 0.15) * step;
        const fy = groundTop - flowerR * 0.55;
        const mod = ((ti % 3) + 3) % 3;
        g.globalAlpha = 0.92;
        g.fillStyle = mod === 0 ? C.accent : mod === 1 ? C.warning : '#ffffff';
        g.beginPath();
        g.arc(fx, fy, flowerR, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 0.9;
        g.fillStyle = C.warning;
        g.beginPath();
        g.arc(fx, fy, flowerR * 0.42, 0, Math.PI * 2);
        g.fill();
      }
    } else if (season === 'summer') {
      g.globalAlpha = 0.45;
      g.fillStyle = '#fef08a';
      g.fillRect(bounds.minX, groundTop, groundW, Math.max(2, lipH * 0.55));
      g.globalAlpha = 0.18;
      g.fillStyle = C.success;
      g.fillRect(bounds.minX, groundTop + lipH, groundW, Math.max(2, gh * 0.22));
    } else if (season === 'autumn') {
      g.globalAlpha = 0.45;
      g.fillStyle = C.warning;
      g.fillRect(bounds.minX, groundTop, groundW, Math.max(2, lipH * 0.5));
      const lr = Math.max(2.6, H * 0.0062);
      for (let ti = firstTile; ti <= lastTile; ti++) {
        const tileX = ti * step - S.ground;
        const lx = tileX + (Math.abs(Math.sin(ti * 91.7)) * 0.72 + 0.14) * step;
        const ly = groundTop + lipH * 0.7 + Math.abs(Math.sin(ti * 41.3)) * gh * 0.32;
        const mod = ((ti % 3) + 3) % 3;
        g.globalAlpha = 0.85;
        g.fillStyle = mod === 0 ? C.accent : mod === 1 ? C.warning : C.danger;
        g.beginPath();
        g.moveTo(lx, ly - lr * 0.55);
        g.lineTo(lx + lr, ly);
        g.lineTo(lx, ly + lr * 0.55);
        g.lineTo(lx - lr, ly);
        g.closePath();
        g.fill();
      }
    } else if (season === 'winter') {
      const snowH = Math.max(4, lipH * 1.35);
      g.globalAlpha = 0.94;
      g.fillStyle = '#ffffff';
      g.fillRect(bounds.minX, groundTop - 1, groundW, snowH);
      const driftR = Math.max(5, step * 0.24);
      for (let ti = firstTile; ti <= lastTile; ti++) {
        const tileX = ti * step - S.ground;
        const sx = tileX + step * 0.35;
        g.globalAlpha = 0.92;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.ellipse(sx, groundTop + snowH * 0.55, driftR, snowH * 0.65, 0, 0, Math.PI * 2);
        g.fill();
        if ((((ti % 2) + 2) % 2) === 0) {
          const icX = tileX + step * 0.74;
          const icLen = Math.max(4, gh * (0.28 + Math.abs(Math.sin(ti * 37.9)) * 0.24));
          g.globalAlpha = 0.82;
          g.fillStyle = '#dbeafe';
          g.beginPath();
          g.moveTo(icX - 2.6, groundTop + snowH - 1);
          g.lineTo(icX + 2.6, groundTop + snowH - 1);
          g.lineTo(icX, groundTop + snowH + icLen);
          g.closePath();
          g.fill();
        }
        const glint = 0.35 + 0.65 * Math.max(0, Math.sin(S.time * 4.2 + ti * 2.7));
        if (glint > 0.72) {
          const gx = tileX + step * 0.52;
          g.globalAlpha = glint * 0.75;
          g.fillStyle = C.warning;
          g.beginPath();
          g.arc(gx, groundTop + snowH * 0.3, 1.8, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
  g.restore();
}

export function drawTrail(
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

export function drawParts(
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

export function drawShockwaves(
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

export function drawClicks(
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

export function drawBird(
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

export function drawOrbiter(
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

export function drawPathGuide(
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

const vignetteCache = new WeakMap<
  CanvasRenderingContext2D,
  { key: string; grad: CanvasGradient }
>();

export function drawFloatingTexts(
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

export function drawScreenOverlayFX(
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
