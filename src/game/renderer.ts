import { getCameraTransform } from './camera';
import {
  BIRD_X_W,
  GROUND_H,
  GROUND_TILE_H,
  HIT_WINDOW,
  PIPE_W_H,
  R_H,
  SPEED_H,
} from './constants';
import { pathYAt } from './level';
import type { SimulationState, ThemeColors } from './types';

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

function resolveColor(
  key: 'accent' | 'warning' | 'success' | 'danger' | 'onAccent' | 'white',
  C: ThemeColors,
): string {
  if (key === 'white') return C.sky;
  return C[key];
}

function drawSky(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  // Generous oversized sky fill so large zoom-outs and 360° rotations never expose blank edges
  const pad = Math.max(W, H) * 2.5;
  g.fillStyle = C.sky;
  g.fillRect(-pad, -pad, W + pad * 2, H + pad * 2);

  // Beat-reactive sun + soft outer halo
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
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const gh = H * GROUND_H;
  const pad = Math.max(W, H) * 1.4;
  const beatLift = S.fx.beatPulse * H * 0.008;

  for (let layer = 0; layer < 2; layer++) {
    const base = H - gh - (layer === 0 ? H * 0.075 : H * 0.02) - beatLift * (layer + 1) * 0.5;
    const amp = H * (layer === 0 ? 0.04 : 0.028);
    const off = S.time * H * (layer === 0 ? 0.02 : 0.045) + layer * 130;
    const waveLen = H * 0.2;
    g.save();
    g.globalAlpha = layer === 0 ? 0.1 : 0.16;
    g.fillStyle = C.success;
    g.beginPath();
    g.moveTo(-pad, H + pad);
    for (let x = -pad; x <= W + pad; x += 8) {
      g.lineTo(x, base + Math.sin((x + off) / waveLen + layer * 1.9) * amp);
    }
    g.lineTo(W + pad, H + pad);
    g.closePath();
    g.fill();
    g.restore();
  }
}

function drawPipes(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const lv = S.level;
  if (!lv) return;
  const pw = H * PIPE_W_H;
  const capH = Math.max(6, H * 0.032);
  const over = pw * 0.08;
  const gh = H * GROUND_H;
  const topBleed = H * 1.5;
  const birdXPx = W * BIRD_X_W;
  const zoomScale = Math.max(0.35, S.camera.scriptZoom * S.camera.zoom);
  const cullMargin = Math.max(W, H) * (1 / zoomScale);

  for (const pipe of lv.pipes) {
    const cx = birdXPx + SPEED_H * (pipe.t - S.song) * H;
    const x = cx - pw / 2;
    if (x > W + cullMargin || x + pw + over < -cullMargin) continue;
    const top = (pipe.gapTop - S.camY) * H;
    const bottom = (pipe.gapBottom - S.camY) * H;
    const flash = pipe.clearFlash || 0;

    g.save();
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
    g.restore();
  }
}

function drawGround(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const gh = H * GROUND_H;
  const pad = Math.max(W, H) * 2.2;

  g.save();
  g.fillStyle = C.border;
  g.globalAlpha = 0.85;
  g.fillRect(-pad, H - gh, W + pad * 2, gh + pad);

  g.globalAlpha = 1;
  g.fillStyle = C.success;
  g.fillRect(-pad, H - gh, W + pad * 2, Math.max(3, H * 0.009));

  g.globalAlpha = 0.12;
  g.strokeStyle = C.text;
  g.lineWidth = Math.max(1, H * 0.0035);
  const step = H * GROUND_TILE_H;
  const off = S.ground % step;
  for (let x = -pad - gh - step; x < W + pad + gh; x += step) {
    g.beginPath();
    g.moveTo(x - off, H - gh + 5);
    g.lineTo(x - off + gh * 0.75, H);
    g.stroke();
  }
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
  const color = S.golden ? C.warning : C.accent;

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
  for (const p of S.parts) {
    g.save();
    g.globalAlpha = Math.max(0, p.life / p.max) * 0.8;
    g.fillStyle = C.warning;
    g.beginPath();
    g.arc(p.x, p.y, p.s, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // Rich particles (feathers, sparks, confetti)
  for (const p of S.fx.particles) {
    const ratio = Math.max(0, p.life / p.max);
    g.save();
    g.globalAlpha = Math.min(1, ratio * 1.25);
    const fill = resolveColor(p.color, C);
    g.fillStyle = fill;
    g.strokeStyle = fill;

    if (p.kind === 'spark') {
      const speed = Math.hypot(p.vx, p.vy);
      const nx = speed > 1 ? p.vx / speed : 1;
      const ny = speed > 1 ? p.vy / speed : 0;
      const len = Math.max(p.size * 1.6, Math.min(p.size * 6, speed * 0.032));
      g.lineWidth = Math.max(1.4, p.size * 0.75 * ratio);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - nx * len, p.y - ny * len);
      g.stroke();
    } else if (p.kind === 'feather') {
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.beginPath();
      g.ellipse(0, 0, p.size * 1.35, p.size * 0.48, 0, 0, Math.PI * 2);
      g.fill();
    } else if (p.kind === 'confetti') {
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      const flip = Math.cos(p.rot * 2.2);
      g.fillRect(-p.size * 0.6, -p.size * 0.35 * flip, p.size * 1.2, p.size * 0.7 * Math.abs(flip) + 1);
    } else {
      g.beginPath();
      g.arc(p.x, p.y, p.size * ratio, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
}

function drawShockwaves(
  g: CanvasRenderingContext2D,
  S: SimulationState,
  C: ThemeColors,
): void {
  for (const ring of S.fx.rings) {
    const k = 1 - Math.max(0, ring.life / ring.max);
    const ease = 1 - (1 - k) * (1 - k);
    const radius = ring.r0 + (ring.r1 - ring.r0) * ease;
    g.save();
    g.globalAlpha = (1 - k) * 0.82;
    g.strokeStyle = resolveColor(ring.color, C);
    g.lineWidth = Math.max(1, ring.lineWidth * (1 - k * 0.65));
    g.beginPath();
    g.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}

function drawClicks(
  g: CanvasRenderingContext2D,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const base = H * R_H;
  for (const ck of S.clicks) {
    const k = 1 - ck.life / ck.max;
    g.save();
    g.globalAlpha = (1 - k) * 0.85;
    g.strokeStyle = C.accent;
    g.lineWidth = Math.max(1.5, base * 0.18);
    g.beginPath();
    g.arc(ck.x, ck.y, base * 0.45 + k * base * 1.7, 0, Math.PI * 2);
    g.stroke();

    g.globalAlpha = (1 - k) * 0.35;
    g.fillStyle = C.accent;
    g.beginPath();
    g.arc(ck.x, ck.y, Math.max(1, base * 0.3 * (1 - k)), 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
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

function drawPathGuide(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const lv = S.level;
  if (!lv) return;
  const song = S.song;
  const baseR = H * R_H;
  const lastT = lv.beats[lv.N - 1].t;
  const birdXPx = W * BIRD_X_W;
  const zoomScale = Math.max(0.35, S.camera.scriptZoom * S.camera.zoom);
  const extraVis = Math.max(W, H) * Math.max(0, 1 / zoomScale - 0.8);
  const maxVisibleX = W + baseR * 4 + extraVis;
  const minVisibleX = -baseR * 3 - extraVis;

  g.save();
  // 整条未来飞行轨迹
  g.strokeStyle = C.accent;
  g.lineWidth = Math.max(1, baseR * 0.08);
  g.globalAlpha = 0.32;
  g.setLineDash([baseR * 0.18, baseR * 0.22]);
  g.beginPath();
  let started = false;
  for (let t = Math.max(0, song); t <= lastT + 1e-9; t += 0.02) {
    const xx = birdXPx + SPEED_H * (t - song) * H;
    if (xx > maxVisibleX) break;
    const yy = (pathYAt(lv.path, t) - S.camY) * H;
    if (!started) {
      g.moveTo(xx, yy);
      started = true;
    } else {
      g.lineTo(xx, yy);
    }
  }
  if (started) g.stroke();
  g.setLineDash([]);

  // 所有未来拍点的圈（不是只算下一拍）
  for (let i = S.nextBeat; i < lv.beats.length; i++) {
    const beat = lv.beats[i];
    const xx = birdXPx + SPEED_H * (beat.t - song) * H;
    if (xx < minVisibleX || xx > maxVisibleX) continue;
    const yy = (beat.y - S.camY) * H;
    const isNext = i === S.nextBeat;
    const active = isNext && Math.abs(song - beat.t) <= HIT_WINDOW;

    g.save();
    g.strokeStyle = C.accent;
    g.lineWidth = Math.max(1.5, baseR * (active ? 0.18 : isNext ? 0.13 : 0.1));
    g.globalAlpha = active ? 1 : isNext ? 0.88 : 0.45;
    if (!active) g.setLineDash([baseR * 0.4, baseR * 0.34]);

    // Approach-ring pulse on the active beat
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
  g.restore();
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

    g.save();
    g.translate(tx.x, tx.y);
    g.scale(pop * tx.scale, pop * tx.scale);
    g.globalAlpha = alpha;
    g.font = `800 ${baseFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 3.5;
    g.strokeStyle = C.sky;
    g.strokeText(tx.text, 0, 0);
    g.fillStyle = resolveColor(tx.color, C);
    g.fillText(tx.text, 0, 0);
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
    const grad = g.createRadialGradient(
      W * 0.5,
      H * 0.5,
      Math.min(W, H) * 0.34,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.72,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, S.golden ? C.warning : C.accent);
    g.save();
    g.globalAlpha = intensity;
    g.fillStyle = grad;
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
  g.clearRect(0, 0, W, H);

  const cam = getCameraTransform(S.camera, W, H);

  g.save();
  // Apply dynamic camera transform around canvas center
  g.translate(W * 0.5 + cam.tx, H * 0.5 + cam.ty);
  g.rotate(cam.tilt);
  g.scale(cam.zoom, cam.zoom);
  g.translate(-W * 0.5, -H * 0.5);

  drawSky(g, W, H, S, C);
  drawSpeedLines(g, S, C);
  drawClouds(g, H, S, C);
  drawHills(g, W, H, S, C);

  if (S.mode !== 'ready' && S.level) {
    drawPipes(g, W, H, S, C);
    drawGround(g, W, H, S, C);
    drawTrail(g, H, S, C);
    drawParts(g, S, C);
    drawShockwaves(g, S, C);
    drawClicks(g, H, S, C);
    drawBird(g, W, H, S, C, cam.chromaPx);
    drawPathGuide(g, W, H, S, C);
    drawFloatingTexts(g, H, S, C);
  } else {
    drawGround(g, W, H, S, C);
    drawTrail(g, H, S, C);
    drawParts(g, S, C);
    drawShockwaves(g, S, C);
    drawClicks(g, H, S, C);
    drawBird(g, W, H, S, C, cam.chromaPx);
  }
  g.restore();

  // Screen-space flash & rhythmic vignette
  drawScreenOverlayFX(g, W, H, S, C);
}
