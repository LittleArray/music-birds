import { NANATSUKAZE_BEATMAP } from './beatmaps/nanatsukaze';
import {
  BASE_GRAVITY,
  DEFAULT_BEATMAP,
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

  function tryBuildWithGravity(gravity: number): Omit<LevelData, 'pipes'> | null {
    // 为每一拍规划安全且富有律动起伏的目标高度，保证高重力下既利落又不撞顶/落地
    const targets: number[] = [];
    for (let i = 0; i < N; i++) {
      const dtNext = i + 1 < N ? Math.max(0.08, taps[i + 1] - taps[i]) : 0.42;
      const apexRise = (gravity * dtNext * dtNext) / 8;
      const minSafeY = R_H + MIN_PIPE + PIPE_MARGIN + apexRise;
      const wave = 0.46 + 0.11 * Math.sin(i * 0.55);
      targets.push(Math.max(Math.min(wave, 0.68), Math.min(0.68, minSafeY)));
    }

    const yStart = 0.52;
    const dt0 = Math.max(0.12, taps[0]);
    const vyStart = Math.min(
      -0.12,
      Math.max(-1.6, (targets[0] - yStart) / dt0 - 0.5 * gravity * dt0),
    );

    const path: PathPoint[] = [{ t: 0, y: yStart }];
    const flaps: number[] = new Array(N);
    let y = yStart;
    let vy = vyStart;
    let t = 0;
    let ti = 0;

    while (t < endT - 1e-12) {
      while (ti < N && taps[ti] <= t + 1e-12) {
        const dtNext = ti + 1 < N ? Math.max(0.08, taps[ti + 1] - taps[ti]) : 0.42;
        const yNext = ti + 1 < N ? targets[ti + 1] : 0.48;
        const vReq = (yNext - y) / dtNext - 0.5 * gravity * dtNext;
        const clampedFlap = Math.min(-0.22, Math.max(-1.65, vReq));
        flaps[ti] = clampedFlap;
        vy = clampedFlap;
        ti++;
      }
      vy = Math.min(vy + gravity * STEP, MAXFALL);
      y += vy * STEP;
      t += STEP;
      path.push({ t, y });
    }

    let pMin = Infinity;
    let pMax = -Infinity;
    for (const p of path) {
      if (p.y < pMin) pMin = p.y;
      if (p.y > pMax) pMax = p.y;
    }

    if (pMin < R_H + MIN_CLEAR - 1e-9 || pMax > GROUND_TOP - R_H - MIN_CLEAR + 1e-9) {
      return null;
    }

    const beats = taps.map((tapT, idx) => ({
      t: tapT,
      y: pathYAt(path, tapT),
      flap: flaps[idx] ?? -0.5 * gravity * ratio,
    }));

    return {
      title: beatmap.title,
      audioUrl: beatmap.audioUrl,
      gravity,
      flap: -0.5 * gravity * ratio,
      path,
      beats,
      yStart,
      vyStart,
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

  let gravity = BASE_GRAVITY;
  let built: Omit<LevelData, 'pipes'> | null = null;
  for (let k = 0; k < 10 && !built; k++) {
    built = tryBuildWithGravity(gravity);
    if (!built) gravity *= 0.88;
  }
  if (!built) return null;

  return {
    ...built,
    pipes: makePipes(built.path, taps, N),
  };
}
