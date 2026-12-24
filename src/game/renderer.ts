import {
  BIRD_X_W,
  GROUND_H,
  HIT_WINDOW,
  PIPE_W_W,
  R_H,
  SPEED_W,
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

function drawSky(g: CanvasRenderingContext2D, W: number, H: number, C: ThemeColors): void {
  g.fillStyle = C.sky;
  g.fillRect(0, 0, W, H);
  g.save();
  g.globalAlpha = 0.12;
  g.fillStyle = C.warning;
  g.beginPath();
  g.arc(W * 0.82, H * 0.16, Math.min(W, H) * 0.095, 0, Math.PI * 2);
  g.fill();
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
  for (let layer = 0; layer < 2; layer++) {
    const base = H - gh - (layer === 0 ? H * 0.075 : H * 0.02);
    const amp = H * (layer === 0 ? 0.04 : 0.028);
    const off = S.time * W * (layer === 0 ? 0.025 : 0.055) + layer * 130;
    g.save();
    g.globalAlpha = layer === 0 ? 0.1 : 0.16;
    g.fillStyle = C.success;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) {
      g.lineTo(x, base + Math.sin((x + off) / (W * 0.26) + layer * 1.9) * amp);
    }
    g.lineTo(W, H);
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
  const pw = W * PIPE_W_W;
  const capH = Math.max(6, H * 0.032);
  const over = pw * 0.08;
  const gh = H * GROUND_H;

  for (const pipe of lv.pipes) {
    const cx = (BIRD_X_W + SPEED_W * (pipe.t - S.song)) * W;
    const x = cx - pw / 2;
    if (x > W + over || x + pw + over < -over) continue;
    const top = pipe.gapTop * H;
    const bottom = pipe.gapBottom * H;

    g.save();
    g.fillStyle = C.success;
    g.fillRect(x, 0, pw, Math.max(0, top));
    g.fillRect(x, bottom, pw, Math.max(0, H - gh - bottom));

    g.globalAlpha = 0.22;
    g.fillStyle = C.onAccent;
    g.fillRect(x + pw * 0.14, 0, pw * 0.12, Math.max(0, top));
    g.fillRect(x + pw * 0.14, bottom, pw * 0.12, Math.max(0, H - gh - bottom));

    g.globalAlpha = 1;
    g.fillStyle = C.success;
    roundRect(g, x - over, top - capH, pw + over * 2, capH, capH * 0.35);
    g.fill();
    roundRect(g, x - over, bottom, pw + over * 2, capH, capH * 0.35);
    g.fill();

    g.globalAlpha = 0.22;
    g.fillStyle = C.onAccent;
    g.fillRect(x - over + pw * 0.14, top - capH, pw * 0.12, capH);
    g.fillRect(x - over + pw * 0.14, bottom, pw * 0.12, capH);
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
  g.save();
  g.fillStyle = C.border;
  g.globalAlpha = 0.85;
  g.fillRect(0, H - gh, W, gh);

  g.globalAlpha = 1;
  g.fillStyle = C.success;
  g.fillRect(0, H - gh, W, Math.max(3, H * 0.009));

  g.globalAlpha = 0.12;
  g.strokeStyle = C.text;
  g.lineWidth = Math.max(1, H * 0.0035);
  const step = W * 0.14;
  const off = S.ground % step;
  for (let x = -gh - step; x < W + gh; x += step) {
    g.beginPath();
    g.moveTo(x - off, H - gh + 5);
    g.lineTo(x - off + gh * 0.75, H);
    g.stroke();
  }
  g.restore();
}

function drawParts(
  g: CanvasRenderingContext2D,
  S: SimulationState,
  C: ThemeColors,
): void {
  for (const p of S.parts) {
    g.save();
    g.globalAlpha = Math.max(0, p.life / p.max) * 0.8;
    g.fillStyle = C.warning;
    g.beginPath();
    g.arc(p.x, p.y, p.s, 0, Math.PI * 2);
    g.fill();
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

function drawBird(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const b = S.bird;
  const r = H * R_H;
  const bx = W * BIRD_X_W;
  const by = b.y * H;

  g.save();
  g.translate(bx, by);
  g.rotate(b.rot);

  const body = S.golden ? C.warning : C.accent;
  const wing = S.golden ? C.accent : C.onAccent;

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

  g.save();
  g.globalAlpha = 0.28;
  g.fillStyle = C.onAccent;
  g.beginPath();
  g.ellipse(r * 0.18, r * 0.38, r * 0.78, r * 0.48, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  g.save();
  g.translate(-r * 0.12, r * 0.06);
  g.rotate(Math.sin(b.wing) * 0.55 + 0.15);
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

  g.fillStyle = S.golden ? C.danger : C.warning;
  g.beginPath();
  g.moveTo(r * 1.02, -r * 0.08);
  g.lineTo(r * 1.62, r * 0.1);
  g.lineTo(r * 0.98, r * 0.3);
  g.closePath();
  g.fill();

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

  g.save();
  // 整条未来飞行轨迹
  g.strokeStyle = C.accent;
  g.lineWidth = Math.max(1, baseR * 0.08);
  g.globalAlpha = 0.32;
  g.setLineDash([baseR * 0.18, baseR * 0.22]);
  g.beginPath();
  let started = false;
  for (let t = Math.max(0, song); t <= lastT + 1e-9; t += 0.02) {
    const xf = BIRD_X_W + SPEED_W * (t - song);
    if (xf > 1.08) break;
    const xx = xf * W;
    const yy = pathYAt(lv.path, t) * H;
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
    const xf = BIRD_X_W + SPEED_W * (beat.t - song);
    if (xf < -0.05 || xf > 1.05) continue;
    const xx = xf * W;
    const yy = beat.y * H;
    const isNext = i === S.nextBeat;
    const active = isNext && Math.abs(song - beat.t) <= HIT_WINDOW;

    g.save();
    g.strokeStyle = C.accent;
    g.lineWidth = Math.max(1.2, baseR * (active ? 0.14 : isNext ? 0.11 : 0.085));
    g.globalAlpha = active ? 1 : isNext ? 0.85 : 0.4;
    if (!active) g.setLineDash([baseR * 0.32, baseR * 0.3]);
    g.beginPath();
    g.arc(xx, yy, baseR * 1.6, 0, Math.PI * 2);
    g.stroke();

    if (active) {
      g.setLineDash([]);
      g.globalAlpha = 0.16;
      g.fillStyle = C.accent;
      g.beginPath();
      g.arc(xx, yy, baseR * 1.6, 0, Math.PI * 2);
      g.fill();

      g.globalAlpha = 0.95;
      g.lineWidth = Math.max(1.5, baseR * 0.13);
      g.beginPath();
      g.arc(xx, yy, baseR * 1.25, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }
  g.restore();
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
  g.save();
  if (S.shake > 0) {
    const s = S.shake * 5;
    g.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawSky(g, W, H, C);
  drawClouds(g, H, S, C);
  drawHills(g, W, H, S, C);
  if (S.mode !== 'ready' && S.level) {
    drawPipes(g, W, H, S, C);
    drawGround(g, W, H, S, C);
    drawParts(g, S, C);
    drawClicks(g, H, S, C);
    drawBird(g, W, H, S, C);
    drawPathGuide(g, W, H, S, C);
  } else {
    drawGround(g, W, H, S, C);
    drawParts(g, S, C);
    drawClicks(g, H, S, C);
    drawBird(g, W, H, S, C);
  }
  g.restore();
}
