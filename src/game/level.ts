import { NANATSUKAZE_BEATMAP } from './beatmaps/nanatsukaze';
import {
  DEFAULT_BEATMAP,
  FIT,
  GATE_HALF,
  GROUND_TOP,
  HIT_WINDOW,
  HR_H,
  MAXFALL,
  MIN_CLEAR,
  MIN_LEAD,
  MIN_PIPE,
  PIPE_EXTRA_GAP,
  PIPE_MARGIN,
  PIPE_MAX_SPACING_W,
  PIPE_MIN_SPACING_W,
  R_H,
  SPEED_W,
  STEP,
} from './constants';
import type { Beatmap, LevelData, PathPoint, Pipe } from './types';

function hasBeatmapData(bm: Beatmap | undefined): bm is Beatmap {
  if (!bm) return false;
  return (
    (Array.isArray(bm.taps) && bm.taps.length > 0) ||
    (Array.isArray(bm.sections) && bm.sections.length > 0)
  );
}

export function getActiveBeatmap(): Beatmap {
  const custom = window.FLYING_BIRDS_BEATMAP;
  if (hasBeatmapData(custom)) {
    return custom;
  }
  return hasBeatmapData(NANATSUKAZE_BEATMAP) ? NANATSUKAZE_BEATMAP : DEFAULT_BEATMAP;
}

export function pathYAt(path: PathPoint[] | null | undefined, t: number): number {
  if (!path || !path.length) return 0.45;
  if (t <= 0) return path[0].y;
  const lastP = path[path.length - 1];
  if (t >= lastP.t) return lastP.y;
  const f = t / STEP;
  const i = Math.max(0, Math.min(path.length - 2, Math.floor(f)));
  const a = path[i];
  const b = path[i + 1];
  const u = (t - a.t) / Math.max(1e-9, b.t - a.t);
  return a.y + (b.y - a.y) * u;
}

/**
 * 关卡生成器：拍点轨迹来自「每一拍立刻扇一次」；管道随机，但只保留
 * 能让这条拍点轨迹通过的位置和高度。拍点判定负责保证唯一解。
 */
export function makePipes(path: PathPoint[], taps: number[], count: number): Pipe[] {
  const pipes: Pipe[] = [];
  const lastT = taps[count - 1];
  const stopBefore = lastT - GATE_HALF - 0.2;
  const maxGap = GROUND_TOP - 2 * MIN_PIPE;
  let cross = taps[0] + 0.3 + Math.random() * 0.5;

  while (cross < stopBefore) {
    let ymin = Infinity;
    let ymax = -Infinity;
    for (let tt = cross - GATE_HALF; tt <= cross + GATE_HALF + 1e-12; tt += STEP) {
      const y = pathYAt(path, tt);
      if (y < ymin) ymin = y;
      if (y > ymax) ymax = y;
    }

    const req = ymax - ymin + 2 * HR_H + 2 * PIPE_MARGIN;
    const extra = Math.min(PIPE_EXTRA_GAP, maxGap - req);
    if (extra >= 0) {
      const gap = req + Math.random() * extra;
      let lo = ymax + HR_H + PIPE_MARGIN - gap / 2;
      let hi = ymin - HR_H - PIPE_MARGIN + gap / 2;
      lo = Math.max(lo, gap / 2 + MIN_PIPE);
      hi = Math.min(hi, GROUND_TOP - MIN_PIPE - gap / 2);
      if (lo <= hi) {
        const cy = lo + (hi - lo) * Math.random();
        pipes.push({
          t: cross,
          gapTop: cy - gap / 2,
          gapBottom: cy + gap / 2,
          cleared: false,
        });
      }
    }

    cross +=
      (PIPE_MIN_SPACING_W + Math.random() * (PIPE_MAX_SPACING_W - PIPE_MIN_SPACING_W)) / SPEED_W;
  }

  return pipes;
}

export function buildLevel(
  inputLagMs: number,
  audioLagMs: number,
  beatmap: Beatmap = getActiveBeatmap(),
): LevelData | null {
  const raw: number[] = [];
  const offset = Number(beatmap.offset) || 0;

  if (Array.isArray(beatmap.taps) && beatmap.taps.length > 0) {
    for (const tap of beatmap.taps) {
      const val = Number(tap);
      if (Number.isFinite(val)) raw.push(offset + val);
    }
    raw.sort((a, b) => a - b);
  } else {
    let cur = 0;
    for (const sec of beatmap.sections || []) {
      const bpm = Math.min(600, Math.max(20, Number(sec.bpm) || 120));
      const count = Math.min(1024, Math.max(1, Math.floor(Number(sec.beats) || 1)));
      const iv = 60 / bpm;
      for (let i = 0; i < count; i++) {
        raw.push(offset + cur + i * iv);
      }
      cur += count * iv;
    }
  }

  let taps = raw.map((t) => t + audioLagMs / 1000 - inputLagMs / 1000);
  if (taps.length && taps[0] < MIN_LEAD) {
    const add = MIN_LEAD - taps[0];
    taps = taps.map((t) => t + add);
  }

  const N = taps.length;
  if (!N) return null;

  const endT = taps[N - 1] + GATE_HALF + 0.12;
  const intervals: number[] = [];
  for (let i = 1; i < N; i++) {
    intervals.push(taps[i] - taps[i - 1]);
  }
  const sumT = intervals.reduce((a, t) => a + t, 0);
  const ratio = sumT > 1e-9 ? intervals.reduce((a, t) => a + t * t, 0) / sumT : 0.5;
  const span = GROUND_TOP - 2 * R_H;

  function simulate(grav: number, flap: number, y0: number): PathPoint[] {
    let y = y0;
    let vy = 0;
    let t = 0;
    let ti = 0;
    const out: PathPoint[] = [{ t: 0, y }];
    while (t < endT - 1e-12) {
      while (ti < N && taps[ti] <= t + 1e-12) {
        vy = flap;
        ti++;
      }
      vy = Math.min(vy + grav * STEP, MAXFALL);
      y += vy * STEP;
      t += STEP;
      out.push({ t, y });
    }
    return out;
  }

  const shape = simulate(1, -0.5 * ratio, 0.5);
  let shapeMin = Infinity;
  let shapeMax = -Infinity;
  for (const p of shape) {
    if (p.y < shapeMin) shapeMin = p.y;
    if (p.y > shapeMax) shapeMax = p.y;
  }
  const shapeSpan = shapeMax - shapeMin;

  function tryBuild(fit: number): Omit<LevelData, 'pipes'> | null {
    const gravity = shapeSpan > 1e-9 ? (span * fit) / shapeSpan : 1;
    const flap = -0.5 * gravity * ratio;
    const path = simulate(gravity, flap, 0.5);

    let pMin = Infinity;
    let pMax = -Infinity;
    for (const p of path) {
      if (p.y < pMin) pMin = p.y;
      if (p.y > pMax) pMax = p.y;
    }

    const maxShift = pMin - (R_H + MIN_CLEAR);
    if (maxShift < 0) return null;

    // 给管道上下留空间：最低的轨迹点下方仍能放下最矮的底管。
    const targetMax = GROUND_TOP - MIN_PIPE - HR_H - PIPE_MARGIN;
    let shiftUp = Math.max(0, pMax - targetMax);
    if (shiftUp > maxShift) shiftUp = maxShift;

    const finalPath = path.map((p) => ({ t: p.t, y: p.y - shiftUp }));
    let fMin = Infinity;
    let fMax = -Infinity;
    for (const p of finalPath) {
      if (p.y < fMin) fMin = p.y;
      if (p.y > fMax) fMax = p.y;
    }

    if (fMin < R_H - 1e-9 || fMax > GROUND_TOP - R_H - MIN_CLEAR + 1e-9) {
      return null;
    }

    const beats = taps.map((t) => ({ t, y: pathYAt(finalPath, t) }));
    return {
      title: beatmap.title,
      audioUrl: beatmap.audioUrl,
      gravity,
      flap,
      path: finalPath,
      beats,
      yStart: finalPath[0].y,
      endT,
      N,
      ratio,
      hitWindow: HIT_WINDOW,
      gateHalf: GATE_HALF,
      margin: PIPE_MARGIN,
      inputLagMs,
      audioLagMs,
    };
  }

  let fit = FIT;
  let built: Omit<LevelData, 'pipes'> | null = null;
  for (let k = 0; k < 10 && !built; k++) {
    built = tryBuild(fit);
    if (!built) fit *= 0.9;
  }
  if (!built) return null;

  return {
    ...built,
    pipes: makePipes(built.path, taps, N),
  };
}
