import type { CameraState } from './camera';
import type { EffectsState } from './effects';

export type GameMode = 'ready' | 'prep' | 'resume' | 'play' | 'paused' | 'over';

export type DeathReason = 'pipe' | 'ground';

export type SfxKind =
  | 'flap'
  | 'score'
  | 'hit'
  | 'egg'
  | 'tick'
  | 'tickPerfect'
  | 'tooEarly'
  | 'checkpoint';

export type HitSoundId = 'kick' | 'clap' | 'snare' | 'woodblock' | 'hat' | 'bell';

export type HitSoundPreference = 'auto' | HitSoundId;

export interface HitSoundSection {
  sound: HitSoundId;
  from?: number;
  to?: number;
  fromBeat?: number;
  toBeat?: number;
}

export type JudgeMode = 'lenient' | 'strict';

export type HitJudgment = 'PERFECT' | 'EPERFECT' | 'LPERFECT' | 'EARLY' | 'LATE';

export type AnyJudgment = HitJudgment | 'TOO_EARLY' | 'MISS';

export type Element = 'fire' | 'ice';

export interface BeatmapSection {
  bpm: number;
  beats: number;
}

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export type ThemeId =
  | 'daylight'
  | 'sunset'
  | 'midnight'
  | 'sakura'
  | 'cyber'
  | 'forest'
  | 'newyear'
  | SeasonId;

export type SceneEffectId = 'grandFireworks';

export interface SceneEffectEvent {
  t: number;
  duration: number;
  effect: SceneEffectId;
  intensity?: number;
}

export interface ActiveSceneEffect {
  effect: SceneEffectId;
  progress: number;
  elapsed: number;
  duration: number;
  strength: number;
}

export type BeatTextColor = 'accent' | 'warning' | 'success' | 'danger' | 'text';

export interface BeatText {
  beat?: number;
  t?: number;
  text: string;
  color?: BeatTextColor;
  scale?: number;
}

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
  /** Optional custom gravity (world heights / s², default 2.2). */
  gravity?: number;
  /** Optional custom flap strength (world heights / s, upward magnitude; positive or negative accepted). */
  flap?: number;
  hitSound?: HitSoundId;
  hitSounds?: HitSoundSection[];
  sections?: BeatmapSection[];
  taps?: number[];
  events?: CameraEvent[];
  effects?: SceneEffectEvent[];
  beatTexts?: BeatText[];
}

export interface PathPoint {
  t: number;
  y: number;
}

export interface BeatPoint {
  t: number;
  y: number;
  fire: boolean;
  checkpoint?: boolean;
  sound?: HitSoundId;
  text?: string;
  textColor?: BeatTextColor;
  textScale?: number;
}

export interface JudgeStats {
  perfect: number;
  ePerfect: number;
  lPerfect: number;
  early: number;
  late: number;
  tooEarly: number;
  miss: number;
  accSum: number;
  accCount: number;
  deltaSumMs: number;
  deltaCount: number;
}

export interface ResultSummary {
  won: boolean;
  score: number;
  progress: number;
  accuracy: number;
  rank: 'P' | 'S' | 'A' | 'B' | 'C' | 'D' | 'TAS' | 'AUTO';
  stats: JudgeStats;
  maxCombo: number;
  checkpointUses: number;
  speed: number;
  assisted: boolean;
  autoPlay: boolean;
  autoHits: number;
  newRecord: boolean;
  avgOffsetMs: number | null;
}

export interface TrackRecord {
  progress: number;
  accuracy: number;
  cleared: boolean;
}

export interface TrackListItem {
  id: string;
  label: string;
  beatCount: number;
  bpm?: number;
  hasAudio: boolean;
  audioName: string;
  hasCustomBeatmap: boolean;
  hasCustomAudio: boolean;
  bestScore: number;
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
  effects: SceneEffectEvent[];
  checkpoints: number[];
  yStart: number;
  vyStart: number;
  introLaunchT: number;
  baseY: number;
  peakY: number;
  endT: number;
  N: number;
  ratio: number;
  hitWindow: number;
  gateHalf: number;
  margin: number;
  offsetMs: number;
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
  screenSpace?: boolean;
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
  /** Optional 3-stop signature text gradient for HUD typography (per-theme). */
  grad1?: string;
  grad2?: string;
  grad3?: string;
  /** 0..1 continuous factor for Chinese New Year festive sky effects (lanterns, fireworks, warm horizon glow). */
  festive?: number;
  /** Optional seasonal visual identity driving ground details & screen-space post-processing. */
  season?: SeasonId;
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
  autoPlay: boolean;
  driftCompensation: boolean;
  /** Audio-visual sync offset (ms): shifts visual timeline relative to BGM clock. */
  offsetMs: number;
  /** Touch/keyboard input latency compensation (ms): shifts judgment relative to visual timeline. */
  inputOffsetMs: number;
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
  altitudeM: number;
  altitudeRatio: number;
  level: LevelData | null;
  camera: CameraState;
  fx: EffectsState;
  sceneEffects: ActiveSceneEffect[];
  judgeMode: JudgeMode;
  speed: number;
  beatResults: (HitJudgment | null)[];
  beatScores: number[];
  stats: JudgeStats;
  snapOffset: number;
  lastCheckpoint: number;
  checkpointUses: number;
  usedAssist: boolean;
  usedAuto: boolean;
  autoHits: number;
  orbiterVisible: boolean;
}
