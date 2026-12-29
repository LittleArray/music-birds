import type { ComputedRef, Ref } from 'vue';
import type { SoundEngine } from '../../game/audio';
import { HIT_WINDOW } from '../../game/constants';
import { recordJudgment } from '../../game/judgement';
import type { OverlayState, SimulationState } from '../../game/types';

export interface PendingPreInput {
  origin: { x: number; y: number } | null;
  beatIdx: number;
  expiresAtMs: number;
}

export interface GameRuntime {
  width: number;
  height: number;
  reducedMotion: boolean;
  resumeBgmStarted: boolean;
  nextAutoAudioBeat: number;
  pendingPreInput: PendingPreInput | null;
  beatScoreSum: number;
  clearedPipeCount: number;
  introFreeControl: boolean;
}

const IGNORED_PLAY_KEYS = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Tab',
  'ContextMenu',
  'PrintScreen',
  'Pause',
]);

export interface GameInputDeps {
  stageRef: Ref<HTMLElement | null>;
  sim: SimulationState;
  runtime: GameRuntime;
  sound: SoundEngine;
  settingsOpen: Ref<boolean>;
  overlay: OverlayState;
  overlayLockSec: Ref<number>;
  combo: Ref<number>;
  checkpointLabel: ComputedRef<string | null>;
  getJudgeSongTime: () => number;
  skipMissedBeats: (judgeT: number) => boolean;
  addClick: (origin: { x: number; y: number } | null) => void;
  beginFlap: () => void;
  setBeatScore: (idx: number, val: number) => void;
  hitBeat: (i: number, deltaSec?: number, isAuto?: boolean, breakCombo?: boolean) => void;
  registerTooEarly: () => void;
  startGame: () => void;
  resumeGame: () => void;
  togglePause: () => void;
  continueFromCheckpoint: () => void;
  closeSettings: () => void;
}

export function createGameInputHandlers(deps: GameInputDeps) {
  const {
    stageRef,
    sim,
    runtime,
    sound,
    settingsOpen,
    overlay,
    overlayLockSec,
    combo,
    checkpointLabel,
    getJudgeSongTime,
    skipMissedBeats,
    addClick,
    beginFlap,
    setBeatScore,
    hitBeat,
    registerTooEarly,
    startGame,
    resumeGame,
    togglePause,
    continueFromCheckpoint,
    closeSettings,
  } = deps;

  function judgeTap(origin: { x: number; y: number } | null): void {
    if (sim.mode !== 'play' || sim.assist || !sim.level) return;
    runtime.introFreeControl = true;
    const lv = sim.level;
    const judgeT = getJudgeSongTime();

    // Advance past any missed beats without failing
    if (skipMissedBeats(judgeT)) return;

    const nb = lv.beats[sim.nextBeat];
    if (!nb) {
      addClick(origin);
      beginFlap();
      sim.snapOffset = 0;
      sound.play('flap');
      return;
    }

    const d = judgeT - nb.t;
    const absD = Math.abs(d);

    // 1. Standard hit window (±95ms, calibrated by inputOffsetMs)
    if (absD <= HIT_WINDOW) {
      // In dense sections, if we are already past nb and clearly closer to nextBeat+1,
      // don't stay permanently shifted by 1 beat behind.
      const nextAfter = lv.beats[sim.nextBeat + 1];
      if (
        sim.judgeMode === 'lenient' &&
        d > 0 &&
        nextAfter &&
        Math.abs(judgeT - nextAfter.t) < absD
      ) {
        recordJudgment(sim.stats, 'MISS');
        setBeatScore(sim.nextBeat, 0);
        sim.fx.combo = 0;
        combo.value = 0;
        sim.nextBeat += 1;
        addClick(origin);
        hitBeat(sim.nextBeat, judgeT - nextAfter.t, false, true);
        return;
      }
      addClick(origin);
      hitBeat(sim.nextBeat, d);
      return;
    }

    // 2. Off-beat tap: always flap immediately with zero input swallowing so the player
    // has full, responsive flight control at all times.
    addClick(origin);
    beginFlap();
    sim.snapOffset = 0;
    runtime.pendingPreInput = null;
    registerTooEarly();
  }

  function doFlap(origin: { x: number; y: number } | null): void {
    if (sim.mode === 'resume' && sim.prepLeft <= 0.18 && !sim.autoPlay) {
      runtime.pendingPreInput = {
        origin,
        beatIdx: -1,
        expiresAtMs: performance.now() + 240,
      };
      return;
    }
    if (sim.mode !== 'play' || !sim.level) return;
    if (sim.autoPlay) return;
    if (sim.assist) {
      // TAS 纠错：与无 TAS 共享同一 ±HIT_WINDOW 校准判定轴 + 预输入缓冲，
      // 仅忽略明显远离拍点的空挥。
      const lv = sim.level;
      const nb = lv.beats[sim.nextBeat];
      if (!nb) return;
      const judgeT = getJudgeSongTime();
      const d = judgeT - nb.t;
      const absD = Math.abs(d);
      if (absD <= HIT_WINDOW) {
        const nextAfter = lv.beats[sim.nextBeat + 1];
        if (d > 0 && nextAfter && Math.abs(judgeT - nextAfter.t) < absD) {
          setBeatScore(sim.nextBeat, 0);
          sim.nextBeat += 1;
          addClick(origin);
          hitBeat(sim.nextBeat, judgeT - nextAfter.t, false, true);
          return;
        }
        addClick(origin);
        hitBeat(sim.nextBeat, d);
        return;
      }
      if (d < 0) {
        const prevBeat = sim.nextBeat > 0 ? lv.beats[sim.nextBeat - 1] : null;
        const halfSpan = prevBeat ? (nb.t - prevBeat.t) * 0.5 : 0.165;
        const preInputWindow = Math.min(0.165, Math.max(HIT_WINDOW, halfSpan));
        if (absD <= preInputWindow) {
          const waitMs = Math.max(
            40,
            Math.ceil(((absD - HIT_WINDOW) / Math.max(0.5, sim.speed) + 0.05) * 1000),
          );
          runtime.pendingPreInput = {
            origin,
            beatIdx: sim.nextBeat,
            expiresAtMs: performance.now() + waitMs,
          };
        }
      }
      return;
    }
    judgeTap(origin);
  }

  function handleStagePointerDown(e: PointerEvent): void {
    if (settingsOpen.value) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button') || target?.closest('[data-settings-panel]')) return;
    e.preventDefault();
    if (sim.mode === 'ready') {
      startGame();
    } else if (sim.mode === 'play' || (sim.mode === 'resume' && sim.prepLeft <= 0.18)) {
      const stageEl = stageRef.value;
      if (!stageEl) return;
      const rect = stageEl.getBoundingClientRect();
      doFlap({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
  }

  function handleStartButtonClick(): void {
    if (overlay.visible && overlayLockSec.value > 0) return;
    if (sim.mode === 'ready') startGame();
    else if (sim.mode === 'over') {
      if (checkpointLabel.value) continueFromCheckpoint();
      else startGame();
    } else if (sim.mode === 'paused') resumeGame();
  }

  function handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Escape') {
      if (settingsOpen.value) {
        e.preventDefault();
        closeSettings();
        return;
      }
      if (sim.mode === 'paused' && overlayLockSec.value > 0) {
        e.preventDefault();
        return;
      }
      if (sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume') {
        e.preventDefault();
        if (!e.repeat) togglePause();
        return;
      }
    }
    if (settingsOpen.value) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;

    if (e.code === 'KeyP' && (sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume')) {
      e.preventDefault();
      if (!e.repeat) togglePause();
      return;
    }
    if (
      e.code === 'KeyR' &&
      (sim.mode === 'play' ||
        sim.mode === 'resume' ||
        sim.mode === 'ready' ||
        sim.mode === 'over' ||
        sim.mode === 'paused')
    ) {
      e.preventDefault();
      if (!e.repeat) startGame();
      return;
    }

    // 游玩中（含恢复倒计时最后 180ms 预输入）除暂停键（Esc / P）与重开键（R）外，全键盘任意键均可触发拍点输入
    if (sim.mode === 'play' || (sim.mode === 'resume' && sim.prepLeft <= 0.18)) {
      if (IGNORED_PLAY_KEYS.has(e.code) || /^F\d{1,2}$/.test(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      doFlap(null);
      return;
    }

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      if (e.repeat) return;
      if (overlay.visible && overlayLockSec.value > 0) return;
      if (sim.mode === 'ready') startGame();
      else if (sim.mode === 'paused') resumeGame();
      else if (sim.mode === 'over') {
        if (checkpointLabel.value) continueFromCheckpoint();
        else startGame();
      }
    }
  }

  return {
    doFlap,
    handleStagePointerDown,
    handleStartButtonClick,
    handleKeyDown,
  };
}
