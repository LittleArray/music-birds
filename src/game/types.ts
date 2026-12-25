import type { CameraState } from './camera';
import type { EffectsState } from './effects';

export type GameMode = 'ready' | 'prep' | 'resume' | 'play' | 'paused' | 'over';

export type DeathReason = 'miss' | 'extra' | 'pipe' | 'ground';

export type SfxKind = 'flap' | 'score' | 'hit' | 'egg';

export interface BeatmapSection {
  bpm: number;
  beats: number;
}

export type ThemeId = 'daylight' | 'sunset' | 'midnight' | 'sakura' | 'cyber' | 'forest';

export type CameraEasing =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'elastic'
  | 'backOut';

export interface CameraEvent {
  t: number;
  duration?: number;
  easing?: CameraEasing;
  zoom?: number;
  rotate?: number;
  panX?: number;
  panY?: number;
  shake?: number;
  chroma?: number;
  flash?: number;
  flashColor?: 'accent' | 'warning' | 'danger' | 'white';
  theme?: ThemeId;
}

export interface Beatmap {
  title?: string;
  bpm?: number;
  audioUrl?: string;
  theme?: ThemeId;
  offset?: number;
  sections?: BeatmapSection[];
  taps?: number[];
  events?: CameraEvent[];
}

export interface PathPoint {
  t: number;
  y: number;
}

export interface BeatPoint {
  t: number;
  y: number;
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
  theme?: ThemeId;
  gravity: number;
  flap: number;
  path: PathPoint[];
  beats: BeatPoint[];
  pipes: Pipe[];
  events: CameraEvent[];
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
  nextEvent: number;
  clicks: ClickRipple[];
  parts: Particle[];
  clouds: Cloud[];
  bird: BirdState;
  camY: number;
  level: LevelData | null;
  camera: CameraState;
  fx: EffectsState;
}
