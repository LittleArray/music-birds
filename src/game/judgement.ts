import { GREAT_WINDOW, PERFECT_WINDOW } from './constants';
import type { AnyJudgment, HitJudgment, JudgeStats, ResultSummary } from './types';

export const ACC_WEIGHTS: Record<AnyJudgment, number> = {
  PERFECT: 1,
  EPERFECT: 0.75,
  LPERFECT: 0.75,
  EARLY: 0.4,
  LATE: 0.4,
  TOO_EARLY: 0.2,
  MISS: 0,
};

export function classifyHit(deltaSec: number): HitJudgment {
  const abs = Math.abs(deltaSec);
  if (abs <= PERFECT_WINDOW) return 'PERFECT';
  if (abs <= GREAT_WINDOW) return deltaSec < 0 ? 'EPERFECT' : 'LPERFECT';
  return deltaSec < 0 ? 'EARLY' : 'LATE';
}

export function createJudgeStats(): JudgeStats {
  return {
    perfect: 0,
    ePerfect: 0,
    lPerfect: 0,
    early: 0,
    late: 0,
    tooEarly: 0,
    miss: 0,
    accSum: 0,
    accCount: 0,
    deltaSumMs: 0,
    deltaCount: 0,
  };
}

export function recordHitDelta(stats: JudgeStats, deltaSec: number): void {
  if (!Number.isFinite(deltaSec)) return;
  stats.deltaSumMs += deltaSec * 1000;
  stats.deltaCount += 1;
}

export function averageOffsetMs(stats: JudgeStats): number {
  if (stats.deltaCount <= 0) return 0;
  return Math.round(stats.deltaSumMs / stats.deltaCount);
}

export function recordJudgment(stats: JudgeStats, kind: AnyJudgment): void {
  switch (kind) {
    case 'PERFECT':
      stats.perfect += 1;
      break;
    case 'EPERFECT':
      stats.ePerfect += 1;
      break;
    case 'LPERFECT':
      stats.lPerfect += 1;
      break;
    case 'EARLY':
      stats.early += 1;
      break;
    case 'LATE':
      stats.late += 1;
      break;
    case 'TOO_EARLY':
      stats.tooEarly += 1;
      break;
    case 'MISS':
      stats.miss += 1;
      break;
  }
  stats.accSum += ACC_WEIGHTS[kind];
  stats.accCount += 1;
}

export function accuracyPercent(stats: JudgeStats): number {
  if (stats.accCount <= 0) return 100;
  return Math.round((stats.accSum / stats.accCount) * 10000) / 100;
}

export function rankFor(
  acc: number,
  won: boolean,
  allPerfect: boolean,
): ResultSummary['rank'] {
  if (won && allPerfect) return 'P';
  if (acc >= 98) return 'S';
  if (acc >= 94) return 'A';
  if (acc >= 85) return 'B';
  if (acc >= 70) return 'C';
  return 'D';
}

export function judgmentLabel(k: AnyJudgment): string {
  switch (k) {
    case 'PERFECT':
      return 'Perfect!';
    case 'EPERFECT':
      return 'EPerfect!';
    case 'LPERFECT':
      return 'LPerfect!';
    case 'EARLY':
      return 'Early!';
    case 'LATE':
      return 'Late!';
    case 'TOO_EARLY':
      return 'Too Early!';
    case 'MISS':
      return 'Miss';
  }
}

export function judgmentColor(k: AnyJudgment): 'success' | 'warning' | 'danger' {
  if (k === 'PERFECT') return 'success';
  if (k === 'EPERFECT' || k === 'LPERFECT') return 'warning';
  return 'danger';
}
