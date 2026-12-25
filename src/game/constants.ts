import type { Beatmap } from './types';

export const STEP = 1 / 120;
export const PREP_SECONDS = 3;
export const WORLD_W = 0.75;
export const BIRD_X_W = 0.3;
export const GROUND_H = 0.08;
export const R_H = 0.034;
export const HR_H = R_H * 0.78;
export const SPEED_W = 0.62;
export const PIPE_W_W = 0.16;
export const PIPE_MIN_SPACING_W = 0.8;
export const PIPE_MAX_SPACING_W = 1.05;
// Height-normalized horizontal metrics so gameplay, pipe proportions, and collisions
// remain identical at any viewport aspect ratio (portrait, square, or ultrawide).
export const SPEED_H = SPEED_W * WORLD_W;
export const PIPE_W_H = PIPE_W_W * WORLD_W;
export const GROUND_TILE_H = 0.105;
export const PIPE_EXTRA_GAP = 0.08;
export const FIT = 0.82;
export const PIPE_MARGIN = 0.08;
export const HIT_WINDOW = 0.095;
export const PERFECT_WINDOW = 0.035;
export const GREAT_WINDOW = 0.065;
export const BASE_GRAVITY = 2.2;
export const MAXFALL = 1.85;
export const MIN_LEAD = 0.2;
export const MIN_PIPE = 0.05;
export const MIN_CLEAR = 0.01;
export const GROUND_TOP = 1 - GROUND_H;
export const GATE_HALF = ((PIPE_W_W * WORLD_W) / 2 + HR_H) / (SPEED_W * WORLD_W);

// 结构化拍谱：sections 里的每个主拍都必须点一次，不再细分成 20ms 控制拍。
export const DEFAULT_BEATMAP: Beatmap = {
  offset: 0.8,
  sections: [
    { bpm: 96, beats: 8 },
    { bpm: 120, beats: 8 },
    { bpm: 108, beats: 8 },
    { bpm: 132, beats: 8 },
  ],
};

export const GOLDEN_SCORE_THRESHOLD = 10;
export const LAG_STEP_MS = 5;
export const INPUT_LAG_MIN = 0;
export const INPUT_LAG_MAX = 300;
export const AUDIO_LAG_MIN = -300;
export const AUDIO_LAG_MAX = 300;
