import type { CameraState } from './camera';
import type { EffectsState } from './effects';

export type GameMode = 'ready' | 'prep' | 'play' | 'paused' | 'over';

export type DeathReason = 'miss' | 'extra' | 'pipe' | 'ground';

export type SfxKind = 'flap' | 'score' | 'hit' | 'egg';

export interface BeatmapSection {
  bpm: number;
  beats: number;
}

export interface Beatmap {
  title?: string;
  bpm?: number;
  audioUrl?: string;
  offset?: number;
  sections?: BeatmapSection[];
  taps?: number[];
}

export interface PathPoint {
  t: number;
  y: number;
}

export interface BeatPoint {
  t: number;
  y: number;
  flap: number;
}

export interface Pipe {
  t: number;
  gapTop: number;
  gapBottom: number;
  cleared: boolean;
  clearFlash?: number;
}

export interface LevelData {
  title?: string;
  audioUrl?: string;
  gravity: number;
  flap: number;
  path: PathPoint[];
  beats: BeatPoint[];
  pipes: Pipe[];
  yStart: number;
  vyStart: number;
  endT: number;
  N: number;
  ratio: number;
  hitWindow: number;
  gateHalf: number;
  margin: number;
  inputLagMs: number;
  audioLagMs: number;
}

export interface BirdState {
  x: number;
  y: number;
  vy: number;
  rot: number;
  wing: number;
}

export interface Cloud {
  x: number;
  y: number;
  r: number;
  v: number;
  a: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  s: number;
}

export interface ClickRipple {
  x: number;
  y: number;
  life: number;
  max: number;
}

export interface ThemeColors {
  sky: string;
  bg: string;
  accent: string;
  onAccent: string;
  text: string;
  text2: string;
  border: string;
  success: string;
  warning: string;
  danger: string;
}

export interface OverlayState {
  visible: boolean;
  title: string;
  tip: string;
  buttonText: string;
}

/**
 * Mutable per-frame simulation state (kept outside Vue reactivity for 120Hz performance).
 */
export interface SimulationState {
  mode: GameMode;
  won: boolean;
  score: number;
  golden: boolean;
  assist: boolean;
  inputLagMs: number;
  audioLagMs: number;
  song: number;
  acc: number;
  prepLeft: number;
  time: number;
  ground: number;
  shake: number;
  eggSpawn: number;
  nextBeat: number;
  clicks: ClickRipple[];
  parts: Particle[];
  clouds: Cloud[];
  bird: BirdState;
  level: LevelData | null;
  camera: CameraState;
  fx: EffectsState;
}
