import {
  BEAT_SCORE_WEIGHT,
  HR_H,
  MAX_SCORE,
  MAXFALL,
  PIPE_SCORE_WEIGHT,
  PIPE_W_H,
  R_H,
  SPEED_H,
} from '../../game/constants';
import { pathYAt } from '../../game/level';
import { clamp } from '../../game/storage';
import type { BeatPoint, Cloud, LevelData, Pipe, SimulationState } from '../../game/types';

export function createClouds(width: number, height: number): Cloud[] {
  const clouds: Cloud[] = [];
  const count = Math.max(6, Math.min(14, Math.round((width / Math.max(1, height)) * 6)));
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: Math.random() * width,
      y: 0.08 + Math.random() * 0.36,
      r: height * (0.034 + Math.random() * 0.038),
      v: height * (0.01 + Math.random() * 0.016),
      a: 0.05 + Math.random() * 0.06,
    });
  }
  return clouds;
}

export function updateAltitude(sim: SimulationState, dt: number): void {
  const lv = sim.level;
  let targetRatio: number;
  let targetM: number;
  if (lv) {
    const span = Math.max(0.2, lv.baseY - lv.peakY);
    const currentY = sim.mode === 'ready' ? (lv.baseY + lv.peakY) * 0.5 : sim.bird.y;
    targetRatio = clamp((lv.baseY - currentY) / span, 0, 1);
    targetM = Math.max(0, (lv.baseY - currentY) * 160);
  } else {
    targetRatio = 0.5;
    targetM = 0;
  }
  const smooth = dt >= 0.5 ? 1 : 1 - Math.exp(-Math.max(0.001, dt) * 6.0);
  sim.altitudeM += (targetM - sim.altitudeM) * smooth;
  sim.altitudeRatio += (targetRatio - sim.altitudeRatio) * smooth;
}

export function updateClouds(
  sim: SimulationState,
  width: number,
  dt: number,
  factor: number,
): void {
  for (const cl of sim.clouds) {
    cl.x -= cl.v * dt * factor;
    if (cl.x < -cl.r * 2) {
      cl.x = width + cl.r * 2;
      cl.y = 0.08 + Math.random() * 0.36;
    }
  }
}

export function updateClicks(sim: SimulationState, dt: number): void {
  for (let i = sim.clicks.length - 1; i >= 0; i--) {
    sim.clicks[i].life -= dt;
    if (sim.clicks[i].life <= 0) sim.clicks.splice(i, 1);
  }
}

export function updateParts(sim: SimulationState, dt: number): void {
  for (let i = sim.parts.length - 1; i >= 0; i--) {
    const p = sim.parts[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) sim.parts.splice(i, 1);
  }
}

export function syncSceneEffects(
  sim: SimulationState,
  songTime: number,
  applyScripted: boolean,
  sceneFxEnabled: boolean,
  reducedMotion: boolean,
): void {
  sim.sceneEffects.length = 0;
  if (!applyScripted || !sceneFxEnabled || reducedMotion || !sim.level?.effects?.length) {
    return;
  }
  for (const ef of sim.level.effects) {
    if (songTime < ef.t) break;
    if (songTime > ef.t + ef.duration) continue;
    const elapsed = songTime - ef.t;
    const progress = Math.max(0, Math.min(1, elapsed / ef.duration));
    const fadeIn = Math.min(1, elapsed / Math.min(0.45, ef.duration * 0.25));
    const fadeOut = Math.min(1, (ef.duration - elapsed) / Math.min(0.85, ef.duration * 0.3));
    const strength = Math.max(0, Math.min(2, fadeIn * fadeOut * (ef.intensity ?? 1)));
    if (strength > 0.005) {
      sim.sceneEffects.push({
        effect: ef.effect,
        progress,
        elapsed,
        duration: ef.duration,
        strength,
      });
    }
  }
}

/**
 * 踩拍漂移补偿：仅在手动踩中拍子的瞬间触发（非全程判定）。
 * 当小鸟与该拍辅助圈（半径 2.25 * R_H）相交/压圈时，定向平滑拉回辅助圈正中心轨迹；
 * 若小鸟完全不在辅助圈范围内，则不做任何补偿，保留纯手动飞行轨迹。
 */
export function applyBeatHitCompensation(sim: SimulationState, beat: BeatPoint): void {
  const lv = sim.level;
  if (!lv || !sim.driftCompensation) {
    sim.snapOffset = 0;
    return;
  }
  const dx = (beat.t - sim.song) * SPEED_H;
  const dy = beat.y - sim.bird.y;
  const ringR = R_H * 2.25;
  const touchR = ringR + R_H; // 小鸟半径 R_H 与辅助圈半径 2.25*R_H 相切/重叠即算压圈
  if (dx * dx + dy * dy > touchR * touchR) {
    sim.snapOffset = 0;
    return;
  }
  const dtb = Math.max(0, sim.song - beat.t);
  const idealY =
    sim.song >= beat.t
      ? beat.y + lv.flap * dtb + 0.5 * lv.gravity * dtb * dtb
      : pathYAt(lv.path, sim.song);
  sim.bird.vy = Math.min(lv.flap + lv.gravity * dtb, MAXFALL);
  sim.snapOffset = sim.bird.y - idealY;
}

/** Exact circle (bird HR_H) vs AABB (upper & lower pipe) collision check. */
export function checkPipeColliderHit(birdY: number, dtPipe: number, pipe: Pipe): boolean {
  const pipeHalfW = PIPE_W_H / 2;
  const hitR2 = HR_H * HR_H;
  const dx = dtPipe * SPEED_H;
  const nearX = clamp(0, dx - pipeHalfW, dx + pipeHalfW);
  const dyTop = birdY - Math.min(birdY, pipe.gapTop);
  const dyBot = birdY - Math.max(birdY, pipe.gapBottom);
  return nearX * nearX + dyTop * dyTop < hitR2 || nearX * nearX + dyBot * dyBot < hitR2;
}

export function computeLevelScore(
  lv: LevelData | null,
  beatScoreSum: number,
  tooEarlyCount: number,
  clearedPipeCount: number,
): number {
  if (!lv || lv.N <= 0) return 0;
  const effectiveBeats = Math.max(0, beatScoreSum - tooEarlyCount * 0.25);
  const beatRatio = Math.min(1, effectiveBeats / lv.N);
  const totalPipes = lv.pipes.length;
  if (totalPipes <= 0) {
    return Math.min(MAX_SCORE, Math.round(beatRatio * MAX_SCORE));
  }
  const pipeRatio = Math.min(1, clearedPipeCount / totalPipes);
  const combined = beatRatio * BEAT_SCORE_WEIGHT + pipeRatio * PIPE_SCORE_WEIGHT;
  return Math.min(MAX_SCORE, Math.round(combined * MAX_SCORE));
}
