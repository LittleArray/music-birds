import type { Beatmap, HitSoundId } from './types';

export const STEP = 1 / 120;
export const PREP_SECONDS = 3;
export const WORLD_W = 0.75;
export const BIRD_X_W = 0.3;
export const GROUND_H = 0.05;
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

export const MAX_SCORE = 10000;
export const BEAT_SCORE_WEIGHT = 0.4;
export const PIPE_SCORE_WEIGHT = 0.6;
export const GOLDEN_SCORE_THRESHOLD = 2500;
export const OFFSET_STEP_MS = 5;
export const OFFSET_MIN_MS = -300;
export const OFFSET_MAX_MS = 300;
export const INPUT_OFFSET_MIN_MS = -200;
export const INPUT_OFFSET_MAX_MS = 200;

export const CHECKPOINT_EVERY = 32;
export const SNAP_TAU = 0.07;
export const SPEED_OPTIONS = [1, 1.1, 1.2, 1.3, 1.5] as const;
export const FIRE_COLOR = '#ff6a3d';
export const ICE_COLOR = '#3ab4ff';

export interface HitSoundPresetInfo {
  id: HitSoundId;
  label: string;
}

export const HIT_SOUND_PRESETS: readonly HitSoundPresetInfo[] = [
  { id: 'kick', label: '底鼓' },
  { id: 'clap', label: '拍手' },
  { id: 'snare', label: '军鼓' },
  { id: 'woodblock', label: '木鱼' },
  { id: 'hat', label: '踩镲' },
  { id: 'bell', label: '风铃' },
];

export const VALID_HIT_SOUND_IDS: ReadonlySet<string> = new Set(
  HIT_SOUND_PRESETS.map((p) => p.id),
);
