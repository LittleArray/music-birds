import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import { createSoundEngine } from '../game/audio';
import {
  addTrauma,
  createCameraState,
  punchKick,
  punchTilt,
  punchZoom,
  resetCamera,
  triggerChroma,
  triggerFlash,
} from '../game/camera';
import {
  BIRD_X_W,
  GOLDEN_SCORE_THRESHOLD,
  HIT_WINDOW,
  MAXFALL,
  PREP_SECONDS,
  R_H,
  STEP,
} from '../game/constants';
import {
  createEffectsState,
  resetEffects,
  scaleEffectsOnResize,
  spawnCelebrationBurst,
  spawnCheckpointBurst,
  spawnCrashBurst,
  spawnFlapBurst,
  spawnFloatingText,
  triggerBirdSquash,
} from '../game/effects';
import {
  ACC_WEIGHTS,
  accuracyPercent,
  averageOffsetMs,
  classifyHit,
  createJudgeStats,
  judgmentColor,
  judgmentLabel,
  rankFor,
  recordHitDelta,
  recordJudgment,
} from '../game/judgement';
import { buildLevel, pathYAt } from '../game/level';
import { createGameRenderer, type GameRenderer } from '../game/renderBackend';
import { clamp } from '../game/storage';
import { observeHostTheme, readThemeColors } from '../game/theme';
import {
  applyThemeCssVars,
  evaluateScriptedTheme,
  getThemeColorsById,
} from '../game/themes';
import type {
  DeathReason,
  GameMode,
  HitJudgment,
  HitSoundId,
  ResultSummary,
  SimulationState,
  ThemeColors,
} from '../game/types';
import {
  applyBeatHitCompensation,
  computeLevelScore,
  createClouds,
  syncSceneEffects,
  updateAltitude,
} from './flyingBirds/physics';
import { createGameInputHandlers, type GameRuntime } from './flyingBirds/useGameInput';
import { createGameLoop } from './flyingBirds/useGameLoop';
import { useGameOverlay } from './flyingBirds/useGameOverlay';
import {
  createGameSettingsActions,
  createInitialSettingsRefs,
} from './flyingBirds/useGameSettings';
import { useTrackLibrary } from './flyingBirds/useTrackLibrary';
import { t, useI18n } from '../i18n';

export function useFlyingBirds(
  stageRef: Ref<HTMLElement | null>,
  canvasRef: Ref<HTMLCanvasElement | null>,
) {
  // ---------- reactive UI state ----------
  const mode = ref<GameMode>('ready');
  const score = ref(0);
  const combo = ref(0);
  const settings = createInitialSettingsRefs();
  const {
    muted,
    bgmVolume,
    sfxVolume,
    hitSound,
    assist,
    autoPlay,
    offsetMs,
    inputOffsetMs,
    defaultFov,
    judgeMode,
    speed,
    selectedTheme,
    sceneFxEnabled,
    smartLoudness,
    driftCompensation,
  } = settings;

  const accuracy = ref(100);
  const progress = ref(0);
  const songSec = ref(0);
  const totalSec = ref(0);
  const recentHitDeltas = ref<number[]>([]);
  const won = ref(false);
  const lastCheckpointRef = ref(-1);
  const results = ref<ResultSummary | null>(null);
  const settingsOpen = ref(false);

  const {
    countdownNum,
    countdownVisible,
    toastText,
    toastVisible,
    bloomActive,
    bloomKey,
    overlay,
    overlayLockSec,
    showOverlay,
    hideOverlay,
    showToast,
    pulseBloom,
    disposeOverlayTimers,
  } = useGameOverlay();

  // ---------- non-reactive simulation & runtime state ----------
  const sound = createSoundEngine(
    muted.value,
    bgmVolume.value / 100,
    sfxVolume.value / 100,
    smartLoudness.value,
  );
  sound.setPlaybackRate(speed.value);

  const runtime: GameRuntime = {
    width: 0,
    height: 0,
    reducedMotion: false,
    resumeBgmStarted: false,
    nextAutoAudioBeat: 0,
    pendingPreInput: null,
    beatScoreSum: 0,
    clearedPipeCount: 0,
    introFreeControl: false,
  };

  let renderer: GameRenderer | null = null;
  let unmounted = false;
  let hostColors: ThemeColors = readThemeColors();
  let colors: ThemeColors = hostColors;
  let lastAppliedCssKey = '';
  let lastCssApplyTime = 0;

  const sim: SimulationState = {
    mode: 'ready',
    won: false,
    score: 0,
    golden: false,
    assist: assist.value,
    autoPlay: autoPlay.value,
    driftCompensation: driftCompensation.value,
    offsetMs: offsetMs.value,
    inputOffsetMs: inputOffsetMs.value,
    song: 0,
    acc: 0,
    prepLeft: 0,
    time: 0,
    ground: 0,
    shake: 0,
    eggSpawn: 0,
    nextBeat: 0,
    nextEvent: 0,
    clicks: [],
    parts: [],
    clouds: [],
    bird: { x: 0, y: 0.45, vy: 0, rot: 0, wing: 0 },
    camY: 0,
    altitudeM: 0,
    altitudeRatio: 0.5,
    level: null,
    camera: createCameraState(),
    fx: createEffectsState(),
    sceneEffects: [],
    judgeMode: judgeMode.value,
    speed: speed.value,
    beatResults: [],
    beatScores: [],
    stats: createJudgeStats(),
    snapOffset: 0,
    lastCheckpoint: -1,
    checkpointUses: 0,
    usedAssist: assist.value,
    usedAuto: autoPlay.value,
    autoHits: 0,
    orbiterVisible: false,
  };
  sim.camera.baseFov = defaultFov.value;

  const trackLib = useTrackLibrary({
    sim,
    sound,
    muted,
    bgmVolume,
    showToast,
    refreshReadyState: () => refreshReadyState(),
  });
  const {
    best,
    trackRecord,
    activePresetId,
    customBeatmap,
    customAudioName,
    activeBeatmap,
    trackList,
    activeTrackInfo,
    previewingTrackId,
    loadTrackBest,
    loadTrackRecord,
    saveTrackRecord,
    updateBestRecord,
    stopPreviewAudio,
    syncPreviewAudioState,
    togglePreviewTrack,
    selectPreset,
    importBeatmapText,
    replaceTrackBeatmap,
    replaceTrackAudio,
    resetTrackCustomization,
    importAudioFile,
    clearCustomAudio,
    restorePersistedTracks,
    disposeTrackAudioUrls,
  } = trackLib;

  const bestHud = computed(() =>
    autoPlay.value ? best.value : Math.max(best.value, score.value),
  );
  const hudVisible = computed(
    () => mode.value === 'play' || mode.value === 'paused' || mode.value === 'resume',
  );
  const offsetsVisible = computed(() => mode.value !== 'paused');
  const checkpointLabel = computed(() =>
    mode.value === 'over' && !won.value && lastCheckpointRef.value >= 0 && sim.level
      ? t('overlay.continueCheckpoint', {
          pct: Math.round((lastCheckpointRef.value / sim.level.N) * 100),
        })
      : null,
  );

  function setMode(next: GameMode): void {
    sim.mode = next;
    mode.value = next;
  }

  function readyTip(): string {
    const modeLabel =
      judgeMode.value === 'strict' ? t('overlay.judgeStrict') : t('overlay.judgeLenient');
    return t('overlay.readyTip', { mode: modeLabel });
  }

  const { locale } = useI18n();
  watch(locale, () => {
    if (sim.mode === 'ready') {
      overlay.tip = readyTip();
      overlay.buttonText = t('common.start');
    } else if (sim.mode === 'paused') {
      overlay.title = t('overlay.pausedTitle');
      overlay.tip = t('overlay.pausedTip');
      overlay.buttonText = t('overlay.resumeBtn');
    }
  });

  function getExactSongTime(): number {
    const bgmT = sound.getBgmTime();
    if (bgmT !== null) {
      const expectedSong = bgmT - sim.offsetMs / 1000;
      if (Math.abs(expectedSong - sim.song) < 0.25) {
        return expectedSong;
      }
    }
    return sim.song + sim.acc;
  }

  function getJudgeSongTime(rawSongSec = getExactSongTime()): number {
    return rawSongSec - sim.inputOffsetMs / 1000;
  }

  // ---------- theme & canvas ----------
  function getBaseThemeColors(): ThemeColors {
    if (selectedTheme.value !== 'auto') {
      return getThemeColorsById(selectedTheme.value, hostColors);
    }
    return getThemeColorsById(sim.level?.theme, hostColors);
  }

  function syncThemeColors(songTime: number, applyScripted: boolean): void {
    const base = getBaseThemeColors();
    const allowScriptedTheme = selectedTheme.value === 'auto';
    const next =
      allowScriptedTheme && applyScripted && sim.level && sim.level.events.length
        ? evaluateScriptedTheme(base, sim.level.events, songTime, runtime.reducedMotion)
        : base;
    colors = next;

    const cssKey = `${next.sky}|${next.accent}|${next.text}|${next.success}`;
    if (cssKey !== lastAppliedCssKey) {
      const isInterpolating = next.sky.startsWith('rgb');
      const now = performance.now();
      // Throttle whole-DOM CSS custom property mutations to ~9Hz during smooth color lerps
      // so Recalculate Style + backdrop-filter repaints never stall the 120Hz WebGL canvas.
      // Hard cuts and settled end-states always apply immediately.
      if (!isInterpolating || now - lastCssApplyTime >= 110) {
        lastAppliedCssKey = cssKey;
        lastCssApplyTime = now;
        applyThemeCssVars(stageRef.value, next);
        document.documentElement.style.setProperty('--dsh-accent', next.accent);
      }
    }
  }

  function draw(): void {
    if (!renderer || !runtime.width || !runtime.height) return;
    renderer.render(runtime.width, runtime.height, sim, colors);
  }

  function fitCanvas(): void {
    const stageEl = stageRef.value;
    const canvasEl = canvasRef.value;
    if (!stageEl || !canvasEl) return;

    const rect = stageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    renderer?.resize(rect.width, rect.height, dpr);

    const oldW = runtime.width;
    const oldH = runtime.height;
    runtime.width = rect.width;
    runtime.height = rect.height;

    if (oldW && oldH) {
      const sx = runtime.width / oldW;
      const sy = runtime.height / oldH;
      for (const p of sim.parts) {
        p.x *= sx;
        p.y *= sy;
      }
      for (const cl of sim.clouds) {
        cl.x *= sx;
        cl.r *= sy;
        cl.v *= sy;
      }
      for (const ck of sim.clicks) {
        ck.x *= sx;
        ck.y *= sy;
      }
      scaleEffectsOnResize(sim.fx, sx, sy);
    } else {
      sim.clouds = createClouds(runtime.width, runtime.height);
    }

    sim.bird.x = runtime.width * BIRD_X_W;
    if (sim.mode === 'ready') sim.bird.y = 0.45;
    draw();
  }

  const settingsActions = createGameSettingsActions({
    refs: settings,
    sim,
    sound,
    settingsOpen,
    overlay,
    readyTip,
    showToast,
    syncPreviewAudioState,
    onVisualSettingChanged: () => {
      const hasTimeline =
        sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume' || sim.mode === 'over';
      syncThemeColors(sim.song, hasTimeline);
      syncSceneEffects(sim, sim.song, hasTimeline, sceneFxEnabled.value, runtime.reducedMotion);
      draw();
    },
  });

  // ---------- scoring & juice ----------
  function addClick(origin: { x: number; y: number } | null): void {
    const b = sim.bird;
    const isScreen = Boolean(origin && Number.isFinite(origin.x) && Number.isFinite(origin.y));
    const x = isScreen ? origin!.x : b.x;
    const y = isScreen ? origin!.y : (b.y - sim.camY) * runtime.height;
    sim.clicks.push({
      x: isScreen ? clamp(x, 0, runtime.width) : x,
      y: isScreen ? clamp(y, 0, runtime.height) : y,
      life: 0.34,
      max: 0.34,
      screenSpace: isScreen,
    });
    if (sim.clicks.length > 10) sim.clicks.shift();
    pulseBloom();
  }

  function setBeatScore(idx: number, val: number): void {
    const prev = sim.beatScores[idx] ?? 0;
    sim.beatScores[idx] = val;
    runtime.beatScoreSum += val - prev;
  }

  function refreshScoreAndGolden(): void {
    const next = computeLevelScore(
      sim.level,
      runtime.beatScoreSum,
      sim.stats.tooEarly,
      runtime.clearedPipeCount,
    );
    sim.score = next;
    score.value = next;
    if (!sim.golden && sim.score >= GOLDEN_SCORE_THRESHOLD) {
      sim.golden = true;
      showToast(t('toast.goldenUnlocked'));
      sim.fx.birdFreezeTimer = 0.055;
      sim.fx.impactFlashTimer = 0.12;
      const birdXPx = runtime.width * BIRD_X_W;
      const birdScreenY = (sim.bird.y - sim.camY) * runtime.height;
      spawnCelebrationBurst(sim.fx, birdXPx, birdScreenY, runtime.height * R_H);
      punchZoom(sim.camera, 0.55);
      addTrauma(sim.camera, 0.36);
      triggerChroma(sim.camera, 0.72);
      triggerFlash(sim.camera, 0.5, 'warning');
      spawnFloatingText(
        sim.fx,
        'GOLDEN!',
        birdXPx,
        birdScreenY - runtime.height * R_H * 2.5,
        'warning',
        1.3,
      );
    }
  }

  function beginFlap(): void {
    if (!sim.level) return;
    const b = sim.bird;
    b.vy = sim.level.flap;
    b.wing = 0;
    b.rot = Math.min(b.rot, -0.25);
    triggerBirdSquash(sim.fx, 0.78, 1.28);
  }

  function triggerBeatJuice(judgment: HitJudgment, beatIndex: number, isAuto = false): void {
    const bx = runtime.width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * runtime.height;
    const birdR = runtime.height * R_H;
    const beat = sim.level?.beats[beatIndex];
    const element = beat ? (beat.fire ? 'fire' : 'ice') : undefined;
    const label = isAuto ? 'AUTO' : judgmentLabel(judgment);
    const color = isAuto ? 'accent' : judgmentColor(judgment);
    const subText = beat?.text;
    const subColor = beat?.textColor ?? 'text';
    const subScale = (beat?.textScale ?? 1) * 0.95;
    const extraLift = subText ? birdR * 0.45 : 0;

    sim.fx.beatPulse = 1;
    sim.fx.combo += 1;
    if (sim.fx.combo > sim.fx.maxCombo) sim.fx.maxCombo = sim.fx.combo;
    combo.value = sim.fx.combo;

    const tiltDir = sim.fx.combo % 2 === 0 ? 1 : -1;
    if (judgment === 'PERFECT') {
      punchZoom(sim.camera, 0.38);
      punchTilt(sim.camera, tiltDir * 0.14);
      punchKick(sim.camera, -2.5, -4.5);
      addTrauma(sim.camera, 0.12);
      sim.fx.birdFreezeTimer = 0.028;
      sim.fx.impactFlashTimer = 0.048;
      spawnFloatingText(
        sim.fx,
        label,
        bx,
        by - birdR * 2.1 - extraLift,
        color,
        1.05,
        subText,
        subColor,
        subScale,
      );
    } else if (judgment === 'EPERFECT' || judgment === 'LPERFECT') {
      punchZoom(sim.camera, 0.25);
      punchTilt(sim.camera, tiltDir * 0.09);
      punchKick(sim.camera, -1.5, -3);
      spawnFloatingText(
        sim.fx,
        label,
        bx,
        by - birdR * 2.0 - extraLift,
        color,
        0.94,
        subText,
        subColor,
        subScale,
      );
    } else {
      punchZoom(sim.camera, 0.18);
      punchKick(sim.camera, -1, -2);
      spawnFloatingText(
        sim.fx,
        label,
        bx,
        by - birdR * 1.9 - extraLift,
        color,
        0.88,
        subText,
        subColor,
        subScale,
      );
    }

    spawnFlapBurst(sim.fx, bx, by, birdR, sim.golden, judgment, element);

    if (sim.fx.combo > 0 && sim.fx.combo % 20 === 0) {
      punchZoom(sim.camera, 0.42);
      triggerChroma(sim.camera, 0.55);
      triggerFlash(sim.camera, 0.28, 'accent');
      spawnFloatingText(sim.fx, `${sim.fx.combo} COMBO!`, bx, by - birdR * 3.4, 'warning', 1.2);
    }
  }

  // ---------- level & gameplay state transitions ----------
  function buildAndUseLevel(): void {
    sim.level = buildLevel(sim.offsetMs, activeBeatmap.value);
    sim.nextBeat = 0;
    sim.nextEvent = 0;
    sim.score = 0;
    sim.beatResults = sim.level ? Array(sim.level.N).fill(null) : [];
    sim.beatScores = sim.level ? Array(sim.level.N).fill(0) : [];
    runtime.beatScoreSum = 0;
    runtime.clearedPipeCount = 0;
    sim.stats = createJudgeStats();
    sim.snapOffset = 0;
    sim.orbiterVisible = false;
    runtime.pendingPreInput = null;
    sim.lastCheckpoint = -1;
    sim.checkpointUses = 0;
    lastCheckpointRef.value = -1;
    score.value = 0;
    combo.value = 0;
    accuracy.value = 100;
    progress.value = 0;
    songSec.value = 0;
    recentHitDeltas.value = [];
    totalSec.value = sim.level ? Math.max(0, Math.round(sim.level.endT)) : 0;
    results.value = null;
    loadTrackBest();
    loadTrackRecord();
    syncThemeColors(0, false);
  }

  function refreshReadyState(): void {
    sound.stopBgm();
    buildAndUseLevel();
    setMode('ready');
    sim.won = false;
    won.value = false;
    sim.golden = false;
    sim.song = 0;
    sim.acc = 0;
    sim.parts = [];
    sim.clicks = [];
    resetEffects(sim.fx);
    resetCamera(sim.camera, 1);
    sim.bird.x = runtime.width * BIRD_X_W;
    sim.bird.y = 0.45;
    sim.bird.vy = 0;
    sim.bird.rot = 0;
    sim.camY = 0;
    updateAltitude(sim, 1);
    showOverlay('Music Birds', readyTip(), t('common.start'));
    draw();
  }

  function finalizeSummary(didWin: boolean): ResultSummary {
    const lv = sim.level;
    const total = lv ? lv.N : 1;
    const prog = didWin ? 100 : Math.round((sim.nextBeat / Math.max(1, total)) * 100);
    const acc = accuracyPercent(sim.stats);
    const assisted = sim.usedAssist || sim.assist;
    const isAutoRun = sim.usedAuto || sim.autoPlay;
    const newRecord = assisted || isAutoRun ? false : saveTrackRecord(prog, acc, didWin);
    const avgOffsetMs =
      !isAutoRun && sim.stats.deltaCount >= 8 ? averageOffsetMs(sim.stats) : null;
    const summary: ResultSummary = {
      won: didWin,
      score: sim.score,
      progress: prog,
      accuracy: acc,
      rank: isAutoRun ? 'AUTO' : assisted ? 'TAS' : rankFor(sim.score),
      stats: { ...sim.stats },
      maxCombo: sim.fx.maxCombo,
      checkpointUses: sim.checkpointUses,
      speed: sim.speed,
      assisted,
      autoPlay: isAutoRun,
      autoHits: sim.autoHits,
      newRecord,
      avgOffsetMs,
    };
    results.value = summary;
    progress.value = prog;
    accuracy.value = acc;
    return summary;
  }

  function win(): void {
    if (sim.mode !== 'play' || !sim.level) return;
    sim.won = true;
    won.value = true;
    setMode('over');
    sim.acc = 0;
    sound.stopBgm();
    const isAutoRun = sim.usedAuto || sim.autoPlay;
    if (!isAutoRun) updateBestRecord();
    const summary = finalizeSummary(true);
    sound.play('egg');

    const bx = runtime.width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * runtime.height;
    spawnCelebrationBurst(sim.fx, bx, by, runtime.height * R_H);
    punchZoom(sim.camera, 0.6);
    triggerFlash(sim.camera, 0.5, 'warning');
    triggerChroma(sim.camera, 0.6);
    addTrauma(sim.camera, 0.35);

    showOverlay(
      summary.autoPlay
        ? t('overlay.clearAuto')
        : summary.assisted
          ? t('overlay.clearTas')
          : t('overlay.clearWin'),
      '',
      t('overlay.playAgain'),
      3,
    );
  }

  function die(reason: DeathReason = 'pipe'): void {
    if (sim.mode !== 'play') return;
    sim.won = false;
    won.value = false;
    setMode('over');
    sim.shake = 1;
    sound.stopBgm();
    updateBestRecord();
    finalizeSummary(false);
    sound.play('hit');

    const bx = runtime.width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * runtime.height;
    sim.fx.hitstopTimer = runtime.reducedMotion ? 0 : 0.085;
    sim.fx.impactFlashTimer = 0.12;
    triggerBirdSquash(sim.fx, 1.38, 0.68);
    spawnCrashBurst(sim.fx, bx, by, runtime.height * R_H, sim.golden);
    addTrauma(sim.camera, 0.95);
    punchZoom(sim.camera, 0.78);
    punchTilt(sim.camera, (Math.random() > 0.5 ? 1 : -1) * 0.55);
    punchKick(sim.camera, -12, reason === 'ground' ? -10 : 8);
    triggerChroma(sim.camera, 1.0);
    triggerFlash(sim.camera, 0.65, 'danger');

    showOverlay(
      t('overlay.failedTitle'),
      reason === 'ground' ? t('overlay.failedGround') : t('overlay.failedPipe'),
      checkpointLabel.value ?? t('overlay.playAgain'),
      3,
    );
  }

  function hitBeat(i: number, deltaSec = 0, isAuto = false, breakCombo = false): void {
    if (sim.mode !== 'play' || !sim.level) return;
    const lv = sim.level;
    if (i !== sim.nextBeat || i >= lv.beats.length) return;
    const beat = lv.beats[i];
    beginFlap();
    const judgment = classifyHit(deltaSec);
    if (isAuto) {
      sim.autoHits += 1;
      if (sim.autoPlay) {
        recordJudgment(sim.stats, judgment);
        setBeatScore(i, ACC_WEIGHTS[judgment]);
      } else {
        setBeatScore(i, 0);
      }
    } else {
      recordJudgment(sim.stats, judgment);
      setBeatScore(i, ACC_WEIGHTS[judgment]);
      recordHitDelta(sim.stats, deltaSec);
      const deltaMs = Math.round(deltaSec * 1000);
      recentHitDeltas.value = [...recentHitDeltas.value.slice(-15), deltaMs];
    }
    refreshScoreAndGolden();
    sim.beatResults[i] = judgment;
    sim.orbiterVisible = true;
    if (breakCombo) {
      sim.fx.combo = 0;
      combo.value = 0;
    }

    if (isAuto) {
      const dtb = Math.max(0, sim.song - beat.t);
      const idealY =
        sim.song >= beat.t
          ? beat.y + lv.flap * dtb + 0.5 * lv.gravity * dtb * dtb
          : pathYAt(lv.path, sim.song);
      sim.bird.vy = Math.min(lv.flap + lv.gravity * dtb, MAXFALL);
      sim.snapOffset = sim.bird.y - idealY;
    } else {
      applyBeatHitCompensation(sim, beat);
    }
    runtime.pendingPreInput = null;

    if (!(isAuto && sim.autoPlay)) {
      const activeHitSound: HitSoundId =
        hitSound.value === 'auto' ? (beat.sound ?? 'kick') : hitSound.value;
      sound.playHit(activeHitSound, judgment === 'PERFECT');
    }
    triggerBeatJuice(judgment, i, isAuto);
    if (breakCombo) {
      sim.fx.combo = 0;
      combo.value = 0;
    }

    if (beat.checkpoint) {
      sim.lastCheckpoint = i;
      lastCheckpointRef.value = i;
      const bx = runtime.width * BIRD_X_W;
      const by = (sim.bird.y - sim.camY) * runtime.height;
      const birdR = runtime.height * R_H;
      spawnCheckpointBurst(sim.fx, bx, by, birdR);
      spawnFloatingText(sim.fx, 'CHECKPOINT', bx, by - birdR * 3.2, 'success', 1.15);
    }

    sim.nextBeat = i + 1;
    progress.value = Math.round((sim.nextBeat / lv.N) * 100);
    accuracy.value = accuracyPercent(sim.stats);
    if (sim.nextBeat >= lv.beats.length) win();
  }

  function registerTooEarly(): void {
    recordJudgment(sim.stats, 'TOO_EARLY');
    accuracy.value = accuracyPercent(sim.stats);
    refreshScoreAndGolden();
    sim.fx.combo = 0;
    combo.value = 0;
    sim.orbiterVisible = false;
    sound.play('flap');
    const bx = runtime.width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * runtime.height;
    const birdR = runtime.height * R_H;
    spawnFloatingText(sim.fx, judgmentLabel('TOO_EARLY'), bx, by - birdR * 2.0, 'danger', 0.92);
    addTrauma(sim.camera, 0.05);
  }

  function skipMissedBeats(judgeT: number): boolean {
    const lv = sim.level;
    if (!lv) return false;
    while (
      sim.nextBeat < lv.beats.length &&
      judgeT > lv.beats[sim.nextBeat].t + HIT_WINDOW
    ) {
      const missedBeat = lv.beats[sim.nextBeat];
      runtime.pendingPreInput = null;
      recordJudgment(sim.stats, 'MISS');
      setBeatScore(sim.nextBeat, 0);
      sim.fx.combo = 0;
      combo.value = 0;
      sim.orbiterVisible = false;
      const bx = runtime.width * BIRD_X_W;
      const by = (sim.bird.y - sim.camY) * runtime.height;
      const birdR = runtime.height * R_H;
      spawnFloatingText(sim.fx, judgmentLabel('MISS'), bx, by - birdR * 2.0, 'danger', 0.92);
      if (missedBeat.checkpoint) {
        sim.lastCheckpoint = sim.nextBeat;
        lastCheckpointRef.value = sim.nextBeat;
      }
      sim.nextBeat += 1;
      progress.value = Math.round((sim.nextBeat / lv.N) * 100);
      accuracy.value = accuracyPercent(sim.stats);
      refreshScoreAndGolden();
      if (sim.nextBeat >= lv.beats.length) {
        win();
        return true;
      }
    }
    return false;
  }

  function beginPlayPhase(): void {
    if (!sim.level) return;
    setMode('play');
    sim.prepLeft = 0;
    countdownVisible.value = false;
    sim.song = -sim.offsetMs / 1000;
    sim.acc = 0;
    sim.nextBeat = 0;
    sim.nextEvent = 0;
    runtime.nextAutoAudioBeat = 0;
    runtime.pendingPreInput = null;
    runtime.introFreeControl = false;
    sim.bird.x = runtime.width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = sim.level.vyStart;
    sim.bird.rot = 0;
    sim.bird.wing = 0;
    sim.camY = sim.level.yStart - 0.44;
    updateAltitude(sim, 1);
    punchZoom(sim.camera, 0.28);
    triggerFlash(sim.camera, 0.22, 'white');
    sound.startBgm(0);
  }

  function finishResumePhase(overshootSec = 0): void {
    if (sim.mode !== 'resume') return;
    setMode('play');
    sim.prepLeft = 0;
    sim.acc = clamp(overshootSec, 0, 0.05 * sim.speed);
    countdownVisible.value = false;
    if (!runtime.resumeBgmStarted) {
      sound.resumeBgm(Math.max(0, sim.song + sim.offsetMs / 1000));
      runtime.resumeBgmStarted = true;
    }
    punchZoom(sim.camera, 0.24);
    triggerFlash(sim.camera, 0.18, 'white');
  }

  const { startLoop, stopLoop } = createGameLoop({
    sim,
    runtime,
    sound,
    hitSound,
    sceneFxEnabled,
    countdownNum,
    songSec,
    addClick,
    hitBeat,
    skipMissedBeats,
    refreshScoreAndGolden,
    die,
    beginPlayPhase,
    finishResumePhase,
    syncThemeColors,
    draw,
  });

  function startGame(): void {
    stopPreviewAudio();
    buildAndUseLevel();
    if (!sim.level) return;
    setMode('prep');
    sim.prepLeft = PREP_SECONDS;
    sim.score = 0;
    score.value = 0;
    combo.value = 0;
    accuracy.value = 100;
    progress.value = 0;
    songSec.value = 0;
    recentHitDeltas.value = [];
    totalSec.value = sim.level ? Math.max(0, Math.round(sim.level.endT)) : 0;
    results.value = null;
    sim.golden = false;
    sim.won = false;
    won.value = false;
    sim.shake = 0;
    sim.song = 0;
    sim.acc = 0;
    sim.nextBeat = 0;
    sim.nextEvent = 0;
    sim.stats = createJudgeStats();
    sim.beatResults = Array(sim.level.N).fill(null);
    sim.beatScores = Array(sim.level.N).fill(0);
    runtime.beatScoreSum = 0;
    runtime.clearedPipeCount = 0;
    sim.snapOffset = 0;
    runtime.pendingPreInput = null;
    sim.lastCheckpoint = -1;
    lastCheckpointRef.value = -1;
    sim.checkpointUses = 0;
    sim.usedAssist = sim.assist;
    sim.usedAuto = sim.autoPlay;
    sim.autoHits = 0;
    sim.orbiterVisible = false;
    sim.bird.x = runtime.width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = sim.level.vyStart;
    sim.bird.rot = 0;
    sim.bird.wing = 0;
    sim.camY = sim.level.yStart - 0.44;
    sim.parts = [];
    sim.clicks = [];
    resetEffects(sim.fx);
    resetCamera(sim.camera, runtime.reducedMotion ? 1 : 1.08);
    hideOverlay();
    toastVisible.value = false;
    sound.unlock();
    sound.setPlaybackRate(sim.speed);
    sound.prepareBgm(sim.level.audioUrl);
    countdownNum.value = PREP_SECONDS;
    countdownVisible.value = true;
    startLoop();
  }

  function enterResumeCountdown(): void {
    setMode('resume');
    runtime.pendingPreInput = null;
    sim.prepLeft = PREP_SECONDS;
    sim.acc = 0;
    hideOverlay();
    countdownNum.value = PREP_SECONDS;
    countdownVisible.value = true;
    punchZoom(sim.camera, 0.16);
    sound.setPlaybackRate(sim.speed);

    const targetBgm = Math.max(0, sim.song + sim.offsetMs / 1000);
    const leadTime = targetBgm - PREP_SECONDS * sim.speed;
    if (sim.level) {
      let ab = 0;
      while (ab < sim.level.beats.length && sim.level.beats[ab].t < targetBgm - 0.01) {
        ab += 1;
      }
      runtime.nextAutoAudioBeat = ab;
    }
    if (leadTime >= 0) {
      sound.resumeBgm(leadTime);
      runtime.resumeBgmStarted = true;
    } else {
      sound.pauseBgm();
      runtime.resumeBgmStarted = false;
    }
  }

  function pauseGame(): void {
    if (sim.mode !== 'play' && sim.mode !== 'resume') return;
    setMode('paused');
    sim.prepLeft = 0;
    runtime.resumeBgmStarted = false;
    countdownVisible.value = false;
    sound.pauseBgm();
    showOverlay(t('overlay.pausedTitle'), t('overlay.pausedTip'), t('overlay.resumeBtn'), 3);
  }

  function resumeGame(): void {
    if (sim.mode !== 'paused') return;
    enterResumeCountdown();
    startLoop();
  }

  function continueFromCheckpoint(): void {
    const lv = sim.level;
    if (sim.mode !== 'over' || sim.won || sim.lastCheckpoint < 0 || !lv) return;
    const k = sim.lastCheckpoint;
    const ts = lv.beats[k].t + STEP;
    sim.song = ts;
    sim.nextBeat = k + 1;
    sim.bird.x = runtime.width * BIRD_X_W;
    sim.bird.y = pathYAt(lv.path, ts);
    sim.bird.vy = (pathYAt(lv.path, ts + STEP) - sim.bird.y) / STEP;
    sim.bird.rot = 0;
    sim.camY = sim.bird.y - 0.44;
    sim.snapOffset = 0;
    sim.orbiterVisible = false;

    runtime.clearedPipeCount = 0;
    for (const pipe of lv.pipes) {
      pipe.cleared = pipe.t < ts - lv.gateHalf;
      if (pipe.cleared) runtime.clearedPipeCount += 1;
      pipe.clearFlash = 0;
    }
    for (let i = k + 1; i < sim.beatResults.length; i++) {
      sim.beatResults[i] = null;
      setBeatScore(i, 0);
    }
    sim.score = computeLevelScore(
      sim.level,
      runtime.beatScoreSum,
      sim.stats.tooEarly,
      runtime.clearedPipeCount,
    );
    score.value = sim.score;
    sim.golden = sim.score >= GOLDEN_SCORE_THRESHOLD;

    let nextEv = lv.events.length;
    for (let idx = 0; idx < lv.events.length; idx++) {
      if (lv.events[idx].t > ts) {
        nextEv = idx;
        break;
      }
    }
    sim.nextEvent = nextEv;

    const savedMaxCombo = sim.fx.maxCombo;
    resetEffects(sim.fx);
    sim.fx.maxCombo = savedMaxCombo;
    combo.value = 0;
    resetCamera(sim.camera, 1);
    sim.parts = [];
    sim.clicks = [];
    sim.checkpointUses += 1;
    results.value = null;
    songSec.value = Math.max(0, Math.floor(sim.song));
    recentHitDeltas.value = [];
    progress.value = Math.round((sim.nextBeat / lv.N) * 100);
    hideOverlay();
    enterResumeCountdown();
    startLoop();
  }

  function togglePause(): void {
    if (sim.mode === 'play' || sim.mode === 'resume') pauseGame();
    else if (sim.mode === 'paused') resumeGame();
  }

  function restartGame(): void {
    startGame();
  }

  function openSettings(): void {
    if (sim.mode === 'play' || sim.mode === 'resume') {
      pauseGame();
    }
    settingsOpen.value = true;
  }

  function closeSettings(): void {
    stopPreviewAudio();
    settingsOpen.value = false;
  }

  const { handleStagePointerDown, handleStartButtonClick, handleKeyDown } =
    createGameInputHandlers({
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
    });

  function handleVisibilityChange(): void {
    if (document.hidden) {
      if (sim.mode === 'play' || sim.mode === 'resume') pauseGame();
      stopLoop();
    } else if (sim.mode !== 'paused') {
      startLoop();
    }
  }

  // ---------- lifecycle ----------
  let resizeObserver: ResizeObserver | null = null;
  let stopThemeObserver: (() => void) | null = null;
  let motionMedia: MediaQueryList | null = null;
  const handleMotionChange = (e: MediaQueryListEvent) => {
    runtime.reducedMotion = e.matches;
  };

  onMounted(() => {
    const canvasEl = canvasRef.value;
    const stageEl = stageRef.value;
    if (!canvasEl || !stageEl) return;

    motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
    runtime.reducedMotion = motionMedia.matches;
    motionMedia.addEventListener?.('change', handleMotionChange);

    hostColors = readThemeColors();

    const initRect = stageEl.getBoundingClientRect();
    const initW = Math.max(1, initRect.width || window.innerWidth || 800);
    const initH = Math.max(1, initRect.height || window.innerHeight || 600);
    const initDpr = Math.min(window.devicePixelRatio || 1, 2.5);

    void createGameRenderer(canvasEl, initW, initH, initDpr).then((created) => {
      if (!created) return;
      if (unmounted) {
        created.destroy();
        return;
      }
      renderer = created;
      fitCanvas();
      draw();
    });

    stopThemeObserver = observeHostTheme(() => {
      hostColors = readThemeColors();
      syncThemeColors(
        sim.song,
        sim.mode === 'play' ||
          sim.mode === 'paused' ||
          sim.mode === 'resume' ||
          sim.mode === 'over',
      );
      draw();
    });

    restorePersistedTracks();
    buildAndUseLevel();
    showOverlay('Music Birds', readyTip(), t('common.start'));

    fitCanvas();
    resizeObserver = new ResizeObserver(fitCanvas);
    resizeObserver.observe(stageEl);

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!document.hidden) startLoop();
  });

  onUnmounted(() => {
    unmounted = true;
    stopLoop();
    renderer?.destroy();
    renderer = null;
    sound.stopBgm();
    disposeTrackAudioUrls();
    disposeOverlayTimers();
    resizeObserver?.disconnect();
    stopThemeObserver?.();
    motionMedia?.removeEventListener?.('change', handleMotionChange);
    window.removeEventListener('keydown', handleKeyDown);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  });

  return {
    mode,
    score,
    combo,
    best,
    bestHud,
    muted,
    bgmVolume,
    sfxVolume,
    defaultFov,
    hitSound,
    assist,
    autoPlay,
    offsetMs,
    inputOffsetMs,
    judgeMode,
    speed,
    accuracy,
    progress,
    songSec,
    totalSec,
    recentHitDeltas,
    results,
    trackRecord,
    checkpointLabel,
    hudVisible,
    offsetsVisible,
    countdownNum,
    countdownVisible,
    toastText,
    toastVisible,
    bloomActive,
    bloomKey,
    overlay,
    overlayLockSec,
    settingsOpen,
    selectedTheme,
    sceneFxEnabled,
    smartLoudness,
    driftCompensation,
    activePresetId,
    customBeatmap,
    customAudioName,
    activeTrackInfo,
    trackList,
    previewingTrackId,
    handleStagePointerDown,
    handleStartButtonClick,
    continueFromCheckpoint,
    ...settingsActions,
    togglePause,
    restartGame,
    openSettings,
    closeSettings,
    selectPreset,
    importBeatmapText,
    importAudioFile,
    clearCustomAudio,
    replaceTrackBeatmap,
    replaceTrackAudio,
    resetTrackCustomization,
    togglePreviewTrack,
  };
}
