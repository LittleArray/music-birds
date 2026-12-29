import { NANATSUKAZE_BEATMAP } from './beatmaps/nanatsukaze';
import {
  BASE_GRAVITY,
  CHECKPOINT_EVERY,
  DEFAULT_BEATMAP,
  GATE_HALF,
  GROUND_TOP,
  HIT_WINDOW,
  HR_H,
  MAXFALL,
  MIN_LEAD,
  MIN_PIPE,
  PIPE_EXTRA_GAP,
  PIPE_MARGIN,
  PIPE_MAX_SPACING_W,
  PIPE_MIN_SPACING_W,
  SPEED_W,
  STEP,
} from './constants';
import type {
  BeatPoint,
  Beatmap,
  CameraEvent,
  LevelData,
  PathPoint,
  Pipe,
  SceneEffectEvent,
} from './types';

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

/** Binary search lower-bound: returns first pipe index with `pipes[i].t >= minT`. */
export function findFirstPipeIndex(pipes: readonly Pipe[], minT: number): number {
  let lo = 0;
  let hi = pipes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (pipes[mid].t < minT) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * 关卡生成器：使用恒定重力 + 恒定扇翅力度在世界纵坐标中模拟整曲轨迹，
 * 管道直接围绕世界轨迹生成，配合垂直跟随镜头，既保证每次起跳手感完全一致，
 * 又能适配任意时长与变速的歌曲。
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
      const lo = ymax + HR_H + PIPE_MARGIN - gap / 2;
      const hi = ymin - HR_H - PIPE_MARGIN + gap / 2;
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
  offsetMs: number,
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

  // 关卡时间轴始终与原曲 BGM 严格对齐，不再把用户设备延迟校准 offsetMs 混入拍点/音效/运镜时间轴；
  // offsetMs 仅作用于玩家手动输入的判定时刻，确保 AUTO 与打击音效在任意校准值下都精准落拍。
  let taps = raw.slice();
  let leadShift = 0;
  if (taps.length && taps[0] < MIN_LEAD) {
    leadShift = MIN_LEAD - taps[0];
    taps = taps.map((t) => t + leadShift);
  }

  const events: CameraEvent[] = (beatmap.events || [])
    .filter((ev) => Number.isFinite(ev.t))
    .map((ev) => ({
      ...ev,
      t: Math.max(0, offset + ev.t + leadShift),
    }))
    .sort((a, b) => a.t - b.t);

  const effects: SceneEffectEvent[] = (beatmap.effects || [])
    .filter((ef) => Number.isFinite(ef.t) && Number.isFinite(ef.duration) && ef.duration > 0)
    .map((ef) => ({
      ...ef,
      t: Math.max(0, offset + ef.t + leadShift),
    }))
    .sort((a, b) => a.t - b.t);

  const N = taps.length;
  if (!N) return null;

  const endT = taps[N - 1] + GATE_HALF + 0.12;
  const intervals: number[] = [];
  for (let i = 1; i < N; i++) {
    intervals.push(taps[i] - taps[i - 1]);
  }
  const sumT = intervals.reduce((a, t) => a + t, 0);
  const ratio = sumT > 1e-9 ? intervals.reduce((a, t) => a + t * t, 0) / sumT : 0.45;

  // 恒定重力 + 恒定单次扇翅力度：支持乐谱自定义 gravity / flap，缺省时沿用引擎默认参数
  const customGravity =
    typeof beatmap.gravity === 'number' && Number.isFinite(beatmap.gravity) && beatmap.gravity > 0
      ? Math.max(0.4, Math.min(8.0, beatmap.gravity))
      : undefined;
  const gravity = customGravity ?? BASE_GRAVITY;
  const clampedRatio = Math.max(0.36, Math.min(0.52, ratio));
  const customFlap =
    typeof beatmap.flap === 'number' && Number.isFinite(beatmap.flap) && Math.abs(beatmap.flap) > 0
      ? -Math.max(0.15, Math.min(3.5, Math.abs(beatmap.flap)))
      : undefined;
  const flap = customFlap ?? -0.5 * gravity * clampedRatio;
  const introSpan = Math.max(0.2, Math.min(1.2, (-2 * flap) / gravity));
  const introLaunchT = Math.max(0, taps[0] - introSpan);
  const yStart = 0.45;
  const vyStart = introLaunchT > 1e-6 ? 0 : flap;

  const path: PathPoint[] = [{ t: 0, y: yStart }];
  let y = yStart;
  let vy = vyStart;
  let t = 0;
  let ti = 0;
  let introLaunched = introLaunchT <= 1e-6;

  let minPathY = yStart;
  let maxPathY = yStart;
  while (t < endT - 1e-12) {
    while (ti < N && taps[ti] <= t + 1e-12) {
      vy = flap;
      ti++;
    }
    if (!introLaunched) {
      if (t + 1e-12 >= introLaunchT) {
        introLaunched = true;
        vy = flap;
        vy = Math.min(vy + gravity * STEP, MAXFALL);
        y += vy * STEP;
      } else {
        vy = 0;
      }
    } else {
      vy = Math.min(vy + gravity * STEP, MAXFALL);
      y += vy * STEP;
    }
    t += STEP;
    if (y < minPathY) minPathY = y;
    if (y > maxPathY) maxPathY = y;
    path.push({ t, y });
  }
  // 下限海拔严格为 0（baseY = 轨迹最低点 maxPathY），上限为轨迹最高点 peakY = minPathY
  const baseY = maxPathY;
  const peakY = minPathY < maxPathY - 1e-4 ? minPathY : maxPathY - 0.5;

  const beats: BeatPoint[] = taps.map((tapT, i) => ({
    t: tapT,
    y: pathYAt(path, tapT),
    fire: i % 2 === 0,
    sound: beatmap.hitSound,
  }));

  if (Array.isArray(beatmap.hitSounds) && beatmap.hitSounds.length > 0) {
    const timeShift = offset + leadShift;
    for (const sec of beatmap.hitSounds) {
      if (!sec || !sec.sound) continue;
      if (typeof sec.fromBeat === 'number' || typeof sec.toBeat === 'number') {
        const startIdx = Math.max(0, Math.floor(sec.fromBeat ?? 0));
        const endIdx = Math.min(N - 1, Math.floor(sec.toBeat ?? N - 1));
        for (let i = startIdx; i <= endIdx; i++) {
          beats[i].sound = sec.sound;
        }
      } else {
        const fromT =
          typeof sec.from === 'number' && Number.isFinite(sec.from)
            ? sec.from + timeShift
            : -Infinity;
        const toT =
          typeof sec.to === 'number' && Number.isFinite(sec.to)
            ? sec.to + timeShift
            : Infinity;
        for (let i = 0; i < N; i++) {
          if (taps[i] >= fromT - 1e-6 && taps[i] <= toT + 1e-6) {
            beats[i].sound = sec.sound;
          }
        }
      }
    }
  }

  if (Array.isArray(beatmap.beatTexts) && beatmap.beatTexts.length > 0) {
    const timeShift = offset + leadShift;
    for (const bt of beatmap.beatTexts) {
      if (!bt || typeof bt.text !== 'string') continue;
      const trimmed = bt.text.trim();
      if (!trimmed) continue;

      let targetIdx = -1;
      if (typeof bt.beat === 'number' && Number.isFinite(bt.beat)) {
        const idx = Math.floor(bt.beat);
        if (idx >= 0 && idx < N) targetIdx = idx;
      } else if (typeof bt.t === 'number' && Number.isFinite(bt.t)) {
        const targetT = bt.t + timeShift;
        let bestDist = Infinity;
        for (let i = 0; i < N; i++) {
          const dist = Math.abs(taps[i] - targetT);
          if (dist < bestDist) {
            bestDist = dist;
            targetIdx = i;
          }
        }
      }

      if (targetIdx >= 0 && targetIdx < N) {
        beats[targetIdx].text = trimmed;
        beats[targetIdx].textColor = bt.color;
        beats[targetIdx].textScale =
          typeof bt.scale === 'number' && Number.isFinite(bt.scale)
            ? Math.max(0.5, Math.min(2.5, bt.scale))
            : undefined;
      }
    }
  }

  const checkpoints: number[] = [];
  for (let k = CHECKPOINT_EVERY; k < N - 8; k += CHECKPOINT_EVERY) {
    beats[k].checkpoint = true;
    checkpoints.push(k);
  }

  return {
    title: beatmap.title,
    audioUrl: beatmap.audioUrl,
    theme: beatmap.theme,
    gravity,
    flap,
    path,
    beats,
    events,
    effects,
    checkpoints,
    pipes: makePipes(path, taps, N),
    yStart,
    vyStart,
    introLaunchT,
    baseY,
    peakY,
    endT,
    N,
    ratio,
    hitWindow: HIT_WINDOW,
    gateHalf: GATE_HALF,
    margin: PIPE_MARGIN,
    offsetMs,
  };
}
