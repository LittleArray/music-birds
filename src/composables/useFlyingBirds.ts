import { computed, onMounted, onUnmounted, reactive, ref, type Ref } from 'vue';
import { createSoundEngine } from '../game/audio';
import {
  addTrauma,
  createCameraState,
  evaluateScriptedCamera,
  punchKick,
  punchTilt,
  punchZoom,
  resetCamera,
  triggerChroma,
  triggerFlash,
  updateCamera,
} from '../game/camera';
import {
  BEAT_SCORE_WEIGHT,
  BIRD_X_W,
  GOLDEN_SCORE_THRESHOLD,
  GROUND_TILE_H,
  GROUND_TOP,
  HIT_WINDOW,
  HR_H,
  INPUT_OFFSET_MAX_MS,
  INPUT_OFFSET_MIN_MS,
  MAXFALL,
  MAX_SCORE,
  OFFSET_MAX_MS,
  OFFSET_MIN_MS,
  PIPE_SCORE_WEIGHT,
  PIPE_W_H,
  PREP_SECONDS,
  R_H,
  SNAP_TAU,
  SPEED_H,
  SPEED_OPTIONS,
  STEP,
  VALID_HIT_SOUND_IDS,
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
  spawnPipeClearBurst,
  triggerBirdSquash,
  updateEffects,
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
import {
  countBeatmapTaps,
  parseBeatmapJson,
  PRESET_BEATMAPS,
} from '../game/beatmapLoader';
import {
  buildLevel,
  getActiveBeatmap,
  pathYAt,
} from '../game/level';
import { createGameRenderer, type GameRenderer } from '../game/renderBackend';
import { clamp, storage } from '../game/storage';
import { observeHostTheme, readThemeColors } from '../game/theme';
import {
  applyThemeCssVars,
  evaluateScriptedTheme,
  getThemeColorsById,
  VALID_THEME_IDS,
} from '../game/themes';
import type {
  Beatmap,
  DeathReason,
  GameMode,
  HitJudgment,
  HitSoundId,
  HitSoundPreference,
  JudgeMode,
  OverlayState,
  ResultSummary,
  SimulationState,
  ThemeColors,
  ThemeId,
  TrackListItem,
  TrackRecord,
} from '../game/types';

export function useFlyingBirds(
  stageRef: Ref<HTMLElement | null>,
  canvasRef: Ref<HTMLCanvasElement | null>,
) {
  // ---------- reactive UI state ----------
  const mode = ref<GameMode>('ready');
  const score = ref(0);
  const combo = ref(0);
  const best = ref(0);
  const bestScoreVersion = ref(0);
  const muted = ref(storage.get('mute', '0') === '1');
  const readStoredVolume = (key: string, fallback: number): number => {
    const raw = storage.get(key, '');
    if (raw === '') return fallback;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) ? clamp(n, 0, 100) : fallback;
  };
  const bgmVolume = ref(readStoredVolume('bgmVolume', 100));
  const sfxVolume = ref(readStoredVolume('sfxVolume', 100));
  const savedHitSound = storage.get('hitSound', 'auto');
  const hitSound = ref<HitSoundPreference>(
    savedHitSound === 'auto' || VALID_HIT_SOUND_IDS.has(savedHitSound)
      ? (savedHitSound as HitSoundPreference)
      : 'auto',
  );
  const assist = ref(storage.get('tas', '0') === '1');
  const autoPlay = ref(!assist.value && storage.get('autoPlay', '0') === '1');
  const readInitialAudioOffset = (): number => {
    const saved = storage.get('offsetMs', '');
    if (saved !== '') {
      const n = parseInt(saved, 10);
      if (Number.isFinite(n)) return clamp(n, OFFSET_MIN_MS, OFFSET_MAX_MS);
    }
    const oldAu = parseInt(storage.get('audioLagMs', '0'), 10) || 0;
    return clamp(oldAu, OFFSET_MIN_MS, OFFSET_MAX_MS);
  };
  const readInitialInputOffset = (): number => {
    const saved = storage.get('inputOffsetMs', '');
    if (saved !== '') {
      const n = parseInt(saved, 10);
      if (Number.isFinite(n)) return clamp(n, INPUT_OFFSET_MIN_MS, INPUT_OFFSET_MAX_MS);
    }
    const oldIn = parseInt(storage.get('inputLagMs', '0'), 10) || 0;
    return clamp(oldIn, INPUT_OFFSET_MIN_MS, INPUT_OFFSET_MAX_MS);
  };
  const offsetMs = ref(readInitialAudioOffset());
  const inputOffsetMs = ref(readInitialInputOffset());
  const savedDefaultFov = parseInt(storage.get('defaultFov', ''), 10);
  const defaultFov = ref<number>(
    Number.isFinite(savedDefaultFov) ? clamp(Math.round(savedDefaultFov), 70, 160) : 100,
  );

  const savedJudgeMode = storage.get('judgeMode', 'lenient');
  const judgeMode = ref<JudgeMode>(savedJudgeMode === 'strict' ? 'strict' : 'lenient');
  const savedSpeedNum = Number(storage.get('speed', '1'));
  const speed = ref<number>(
    (SPEED_OPTIONS as readonly number[]).includes(savedSpeedNum) ? savedSpeedNum : 1,
  );
  const accuracy = ref(100);
  const progress = ref(0);
  const songSec = ref(0);
  const totalSec = ref(0);
  const recentHitDeltas = ref<number[]>([]);
  const won = ref(false);
  const lastCheckpointRef = ref(-1);
  const results = ref<ResultSummary | null>(null);
  const trackRecord = ref<TrackRecord | null>(null);

  const countdownNum = ref(PREP_SECONDS);
  const countdownVisible = ref(false);

  const toastText = ref('');
  const toastVisible = ref(false);

  const bloomActive = ref(false);
  const bloomKey = ref(0);

  const settingsOpen = ref(false);
  const savedTheme = storage.get('theme', 'auto');
  const selectedTheme = ref<'auto' | ThemeId>(
    savedTheme === 'auto' || VALID_THEME_IDS.has(savedTheme)
      ? (savedTheme as 'auto' | ThemeId)
      : 'auto',
  );
  const sceneFxEnabled = ref<boolean>(storage.get('sceneFx', '1') !== '0');
  const smartLoudness = ref<boolean>(storage.get('smartLoudness', '1') !== '0');
  const activePresetId = ref<string>('nanatsukaze');
  const customBeatmap = ref<Beatmap | null>(null);
  const presetBeatmapOverrides = ref<Record<string, Beatmap>>({});
  const presetAudioOverrides = ref<Record<string, { url: string; name: string }>>({});
  const previewingTrackId = ref<string | null>(null);
  let previewAudio: HTMLAudioElement | null = null;

  const customAudioName = computed(
    () => presetAudioOverrides.value[activePresetId.value]?.name ?? '',
  );

  function resolveBeatmapForId(trackId: string): Beatmap {
    let base: Beatmap;
    if (trackId === 'custom' && customBeatmap.value) {
      base = customBeatmap.value;
    } else {
      const found = PRESET_BEATMAPS.find((p) => p.id === trackId);
      const original = found ? found.beatmap : getActiveBeatmap();
      const override = presetBeatmapOverrides.value[trackId];
      if (override) {
        base = override.audioUrl ? override : { ...override, audioUrl: original.audioUrl };
      } else {
        base = original;
      }
    }
    const audioOverride = presetAudioOverrides.value[trackId];
    if (audioOverride) {
      return { ...base, audioUrl: audioOverride.url };
    }
    return base;
  }

  function bestScoreStorageKey(trackId = activePresetId.value, title?: string): string {
    if (trackId === 'custom') {
      const t = title ?? customBeatmap.value?.title ?? activeBeatmap.value.title ?? '自定义乐谱';
      return `bestScore:custom:${t}`;
    }
    return `bestScore:${trackId}`;
  }

  function readTrackBestScore(trackId: string, title?: string): number {
    const raw = storage.get(bestScoreStorageKey(trackId, title), '0');
    return Math.max(0, parseInt(raw, 10) || 0);
  }

  const activeBeatmap = computed<Beatmap>(() => resolveBeatmapForId(activePresetId.value));

  const trackList = computed<TrackListItem[]>(() => {
    void bestScoreVersion.value;
    const items: TrackListItem[] = PRESET_BEATMAPS.map((preset) => {
      const resolved = resolveBeatmapForId(preset.id);
      const beatmapOverride = presetBeatmapOverrides.value[preset.id];
      const audioOverride = presetAudioOverrides.value[preset.id];
      const label = beatmapOverride?.title?.trim() || preset.label;
      return {
        id: preset.id,
        label,
        beatCount: countBeatmapTaps(resolved),
        bpm: resolved.bpm,
        hasAudio: Boolean(resolved.audioUrl),
        audioName: audioOverride?.name ?? '',
        hasCustomBeatmap: Boolean(beatmapOverride),
        hasCustomAudio: Boolean(audioOverride),
        bestScore: readTrackBestScore(preset.id),
      };
    });

    if (customBeatmap.value) {
      const resolved = resolveBeatmapForId('custom');
      const audioOverride = presetAudioOverrides.value.custom;
      const customTitle = customBeatmap.value.title?.trim() || '自定义乐谱';
      items.push({
        id: 'custom',
        label: customTitle,
        beatCount: countBeatmapTaps(resolved),
        bpm: resolved.bpm,
        hasAudio: Boolean(resolved.audioUrl),
        audioName: audioOverride?.name ?? '',
        hasCustomBeatmap: false,
        hasCustomAudio: Boolean(audioOverride),
        bestScore: readTrackBestScore('custom', customTitle),
      });
    }

    return items;
  });

  const activeTrackInfo = computed(() => {
    const bm = activeBeatmap.value;
    const rawTitle = bm.title?.trim() || '';
    const audioOverride = presetAudioOverrides.value[activePresetId.value];
    return {
      title: rawTitle || '未命名乐谱',
      rawTitle,
      bpm: bm.bpm,
      beatCount: countBeatmapTaps(bm),
      hasAudio: Boolean(bm.audioUrl),
      audioLabel: audioOverride
        ? audioOverride.name || '本地音频'
        : bm.audioUrl
          ? '内置音频'
          : '无音频',
    };
  });

  const overlay = reactive<OverlayState>({
    visible: true,
    title: 'Music Birds',
    tip: '',
    buttonText: '开始',
  });
  const overlayLockSec = ref(0);
  let overlayLockTimer = 0;

  const bestHud = computed(() =>
    autoPlay.value ? best.value : Math.max(best.value, score.value),
  );
  const hudVisible = computed(
    () => mode.value === 'play' || mode.value === 'paused' || mode.value === 'resume',
  );
  const offsetsVisible = computed(() => mode.value !== 'paused');
  const checkpointLabel = computed(() =>
    mode.value === 'over' && !won.value && lastCheckpointRef.value >= 0 && sim.level
      ? `续关 (${Math.round((lastCheckpointRef.value / sim.level.N) * 100)}%)`
      : null,
  );

  // ---------- non-reactive simulation state ----------
  const sound = createSoundEngine(
    muted.value,
    bgmVolume.value / 100,
    sfxVolume.value / 100,
    smartLoudness.value,
  );
  sound.setPlaybackRate(speed.value);
  let renderer: GameRenderer | null = null;
  let unmounted = false;
  let hostColors: ThemeColors = readThemeColors();
  let colors: ThemeColors = hostColors;
  let lastAppliedCssKey = '';
  let lastCssApplyTime = 0;
  let width = 0;
  let height = 0;
  let rafId = 0;
  let lastFrameTime = 0;
  let toastTimer = 0;
  let bloomTimer = 0;
  let reducedMotion = false;
  let resumeBgmStarted = false;
  let nextAutoAudioBeat = 0;
  interface PendingPreInput {
    origin: { x: number; y: number } | null;
    beatIdx: number;
    expiresAtMs: number;
  }
  let pendingPreInput: PendingPreInput | null = null;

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
  let beatScoreSum = 0;
  let clearedPipeCount = 0;
  let introFreeControl = false;

  const sim: SimulationState = {
    mode: 'ready',
    won: false,
    score: 0,
    golden: false,
    assist: assist.value,
    autoPlay: autoPlay.value,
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

  function setMode(next: GameMode): void {
    sim.mode = next;
    mode.value = next;
  }

  function clearOverlayLock(): void {
    window.clearInterval(overlayLockTimer);
    overlayLockTimer = 0;
    overlayLockSec.value = 0;
  }

  function startOverlayLock(seconds = 3): void {
    clearOverlayLock();
    overlayLockSec.value = seconds;
    overlayLockTimer = window.setInterval(() => {
      if (overlayLockSec.value <= 1) {
        clearOverlayLock();
      } else {
        overlayLockSec.value -= 1;
      }
    }, 1000);
  }

  function showOverlay(title: string, tip: string, buttonText: string, lockSeconds = 0): void {
    overlay.title = title;
    overlay.tip = tip;
    overlay.buttonText = buttonText;
    overlay.visible = true;
    countdownVisible.value = false;
    if (lockSeconds > 0) {
      startOverlayLock(lockSeconds);
    } else {
      clearOverlayLock();
    }
  }

  function hideOverlay(): void {
    overlay.visible = false;
    clearOverlayLock();
  }

  function showToast(text: string): void {
    toastText.value = text;
    toastVisible.value = true;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastVisible.value = false;
    }, 2200);
  }

  function pulseBloom(): void {
    bloomKey.value += 1;
    bloomActive.value = true;
    window.clearTimeout(bloomTimer);
    bloomTimer = window.setTimeout(() => {
      bloomActive.value = false;
    }, 520);
  }

  function recordStorageKey(): string {
    if (activePresetId.value === 'custom') {
      return `record:custom:${activeBeatmap.value.title || '自定义乐谱'}`;
    }
    return `record:${activePresetId.value}`;
  }

  function loadTrackBest(): void {
    best.value = readTrackBestScore(activePresetId.value, activeBeatmap.value.title);
  }

  function loadTrackRecord(): void {
    const raw = storage.get(recordStorageKey(), '');
    if (!raw) {
      trackRecord.value = null;
      return;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<TrackRecord>;
      if (
        typeof parsed.progress === 'number' &&
        typeof parsed.accuracy === 'number' &&
        typeof parsed.cleared === 'boolean'
      ) {
        trackRecord.value = {
          progress: parsed.progress,
          accuracy: parsed.accuracy,
          cleared: parsed.cleared,
        };
        return;
      }
    } catch {
      // Ignore malformed stored record
    }
    trackRecord.value = null;
  }

  function saveTrackRecord(prog: number, acc: number, didWin: boolean): boolean {
    if (sim.usedAuto || sim.autoPlay || sim.usedAssist || sim.assist) return false;
    const old = trackRecord.value;
    const nextRec: TrackRecord = {
      progress: Math.max(old?.progress ?? 0, prog),
      accuracy: didWin ? Math.max(old?.accuracy ?? 0, acc) : (old?.accuracy ?? 0),
      cleared: Boolean(old?.cleared || didWin),
    };
    const isNew =
      !old ||
      nextRec.progress > old.progress ||
      (didWin && nextRec.accuracy > old.accuracy) ||
      (didWin && !old.cleared);
    trackRecord.value = nextRec;
    storage.set(recordStorageKey(), JSON.stringify(nextRec));
    return isNew;
  }

  function readyTip(): string {
    const modeLabel = judgeMode.value === 'strict' ? '严格' : '宽松';
    return `伴飞鸟转到正前方时按键或点击 · ${modeLabel}判定`;
  }

  function getBaseThemeColors(): ThemeColors {
    if (selectedTheme.value !== 'auto') {
      return getThemeColorsById(selectedTheme.value, hostColors);
    }
    return getThemeColorsById(sim.level?.theme, hostColors);
  }

  function syncThemeColors(songTime: number, applyScripted: boolean): void {
    const base = getBaseThemeColors();
    const next =
      applyScripted && sim.level && sim.level.events.length
        ? evaluateScriptedTheme(base, sim.level.events, songTime, reducedMotion)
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

  function syncSceneEffects(songTime: number, applyScripted: boolean): void {
    sim.sceneEffects.length = 0;
    if (!applyScripted || !sceneFxEnabled.value || reducedMotion || !sim.level?.effects?.length) {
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

  function toggleSceneFx(): void {
    sceneFxEnabled.value = !sceneFxEnabled.value;
    storage.set('sceneFx', sceneFxEnabled.value ? '1' : '0');
    const hasTimeline =
      sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume' || sim.mode === 'over';
    syncSceneEffects(sim.song, hasTimeline);
    draw();
  }

  function toggleSmartLoudness(): void {
    smartLoudness.value = !smartLoudness.value;
    storage.set('smartLoudness', smartLoudness.value ? '1' : '0');
    sound.setSmartLoudness(smartLoudness.value);
  }

  function setDefaultFov(fov: number): void {
    const v = clamp(Math.round(fov), 70, 160);
    defaultFov.value = v;
    storage.set('defaultFov', v);
    sim.camera.baseFov = v;
  }

  function selectTheme(id: 'auto' | ThemeId): void {
    selectedTheme.value = id;
    storage.set('theme', id);
    syncThemeColors(
      sim.song,
      sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume' || sim.mode === 'over',
    );
    draw();
  }

  function buildAndUseLevel(): void {
    sim.level = buildLevel(sim.offsetMs, activeBeatmap.value);
    sim.nextBeat = 0;
    sim.nextEvent = 0;
    sim.score = 0;
    sim.beatResults = sim.level ? Array(sim.level.N).fill(null) : [];
    sim.beatScores = sim.level ? Array(sim.level.N).fill(0) : [];
    beatScoreSum = 0;
    clearedPipeCount = 0;
    sim.stats = createJudgeStats();
    sim.snapOffset = 0;
    sim.orbiterVisible = false;
    pendingPreInput = null;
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
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = 0.45;
    sim.bird.vy = 0;
    sim.bird.rot = 0;
    sim.camY = 0;
    updateAltitude(1);
    showOverlay('Music Birds', readyTip(), '开始');
    draw();
  }

  function stopPreviewAudio(): void {
    if (previewAudio) {
      previewAudio.pause();
      previewAudio.onended = null;
      previewAudio.onerror = null;
      previewAudio.src = '';
      previewAudio = null;
    }
    previewingTrackId.value = null;
  }

  function togglePreviewTrack(trackId: string): void {
    if (previewingTrackId.value === trackId) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const bm = resolveBeatmapForId(trackId);
    if (!bm.audioUrl) {
      showToast('暂无音频，可点击「换音频」导入');
      return;
    }
    sound.unlock();
    const audio = new Audio(bm.audioUrl);
    audio.muted = muted.value;
    audio.volume = clamp(bgmVolume.value / 100, 0, 1);
    audio.onended = () => {
      if (previewAudio === audio) {
        previewingTrackId.value = null;
        previewAudio = null;
      }
    };
    audio.onerror = () => {
      if (previewAudio === audio) {
        stopPreviewAudio();
        showToast('音频加载失败，无法试听');
      }
    };
    previewAudio = audio;
    previewingTrackId.value = trackId;
    void audio.play().catch(() => {
      if (previewAudio === audio) {
        stopPreviewAudio();
        showToast('试听播放被浏览器阻止，请重试');
      }
    });
  }

  function persistPresetBeatmapOverrides(): void {
    storage.set('presetBeatmapOverrides', JSON.stringify(presetBeatmapOverrides.value));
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

  function selectPreset(presetId: string): void {
    if (presetId === 'custom' && !customBeatmap.value) return;
    activePresetId.value = presetId;
    storage.set('presetId', presetId);
    refreshReadyState();
    showToast(`已切换 · ${activeTrackInfo.value.title}`);
  }

  function importBeatmapText(rawText: string, fallbackTitle?: string): { ok: boolean; error?: string } {
    const parsed = parseBeatmapJson(rawText, fallbackTitle);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    customBeatmap.value = parsed.beatmap;
    activePresetId.value = 'custom';
    storage.set('presetId', 'custom');
    storage.set('customBeatmap', JSON.stringify(parsed.beatmap));
    refreshReadyState();
    showToast(`已导入 · ${parsed.beatmap.title || '自定义乐谱'}`);
    return { ok: true };
  }

  function replaceTrackBeatmap(
    trackId: string,
    rawText: string,
    fallbackTitle?: string,
  ): { ok: boolean; error?: string } {
    if (trackId === 'custom') {
      return importBeatmapText(rawText, fallbackTitle);
    }
    const preset = PRESET_BEATMAPS.find((p) => p.id === trackId);
    if (!preset) {
      return { ok: false, error: '未找到目标曲目' };
    }
    const parsed = parseBeatmapJson(rawText, fallbackTitle || preset.beatmap.title || preset.label);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    const nextBeatmap: Beatmap = parsed.beatmap.audioUrl
      ? parsed.beatmap
      : { ...parsed.beatmap, audioUrl: preset.beatmap.audioUrl };
    presetBeatmapOverrides.value = {
      ...presetBeatmapOverrides.value,
      [trackId]: nextBeatmap,
    };
    persistPresetBeatmapOverrides();
    if (activePresetId.value === trackId) {
      refreshReadyState();
    }
    showToast(`已换谱 · ${nextBeatmap.title || preset.label}`);
    return { ok: true };
  }

  function replaceTrackAudio(trackId: string, file: File): void {
    const prev = presetAudioOverrides.value[trackId];
    if (prev) {
      URL.revokeObjectURL(prev.url);
    }
    const url = URL.createObjectURL(file);
    presetAudioOverrides.value = {
      ...presetAudioOverrides.value,
      [trackId]: { url, name: file.name },
    };
    if (previewingTrackId.value === trackId) {
      stopPreviewAudio();
    }
    if (activePresetId.value === trackId) {
      sound.prepareBgm(url);
      if (sim.mode === 'ready' || sim.mode === 'over') {
        refreshReadyState();
      }
    }
    showToast(`已换音频 · ${file.name}`);
  }

  function clearTrackAudio(trackId: string): void {
    const prev = presetAudioOverrides.value[trackId];
    if (!prev) return;
    URL.revokeObjectURL(prev.url);
    const next = { ...presetAudioOverrides.value };
    delete next[trackId];
    presetAudioOverrides.value = next;
    if (previewingTrackId.value === trackId) {
      stopPreviewAudio();
    }
    if (activePresetId.value === trackId) {
      sound.stopBgm();
      if (sim.mode === 'ready' || sim.mode === 'over') {
        refreshReadyState();
      }
    }
    showToast('已清除自定义音频');
  }

  function resetTrackCustomization(trackId: string): void {
    let changed = false;
    if (presetBeatmapOverrides.value[trackId]) {
      const nextBm = { ...presetBeatmapOverrides.value };
      delete nextBm[trackId];
      presetBeatmapOverrides.value = nextBm;
      persistPresetBeatmapOverrides();
      changed = true;
    }
    const prevAudio = presetAudioOverrides.value[trackId];
    if (prevAudio) {
      URL.revokeObjectURL(prevAudio.url);
      const nextAudio = { ...presetAudioOverrides.value };
      delete nextAudio[trackId];
      presetAudioOverrides.value = nextAudio;
      changed = true;
    }
    if (!changed) return;
    if (previewingTrackId.value === trackId) {
      stopPreviewAudio();
    }
    if (activePresetId.value === trackId) {
      sound.stopBgm();
      refreshReadyState();
    }
    showToast('已还原默认');
  }

  function importAudioFile(file: File): void {
    replaceTrackAudio(activePresetId.value, file);
  }

  function clearCustomAudio(): void {
    clearTrackAudio(activePresetId.value);
  }

  function resetOffset(): void {
    setOffsetMs(0);
    setInputOffsetMs(0);
  }

  // ---------- clouds & sizing ----------
  function makeClouds(): void {
    sim.clouds = [];
    const count = Math.max(6, Math.min(14, Math.round((width / Math.max(1, height)) * 6)));
    for (let i = 0; i < count; i++) {
      sim.clouds.push({
        x: Math.random() * width,
        y: 0.08 + Math.random() * 0.36,
        r: height * (0.034 + Math.random() * 0.038),
        v: height * (0.01 + Math.random() * 0.016),
        a: 0.05 + Math.random() * 0.06,
      });
    }
  }

  function draw(): void {
    if (!renderer || !width || !height) return;
    renderer.render(width, height, sim, colors);
  }

  function fitCanvas(): void {
    const stageEl = stageRef.value;
    const canvasEl = canvasRef.value;
    if (!stageEl || !canvasEl) return;

    const rect = stageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    renderer?.resize(rect.width, rect.height, dpr);

    const oldW = width;
    const oldH = height;
    width = rect.width;
    height = rect.height;

    if (oldW && oldH) {
      const sx = width / oldW;
      const sy = height / oldH;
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
      makeClouds();
    }

    sim.bird.x = width * BIRD_X_W;
    if (sim.mode === 'ready') sim.bird.y = 0.45;
    draw();
  }

  // ---------- simulation helpers ----------
  function updateAltitude(dt: number): void {
    const lv = sim.level;
    let targetRatio: number;
    let targetM: number;
    if (lv) {
      const span = Math.max(0.2, lv.baseY - lv.peakY);
      // 准备界面处于乐谱上下限正中（0.5）；游玩中按小鸟高度映射，下限 baseY 对应海拔 0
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

  function updateClouds(dt: number, factor: number): void {
    for (const cl of sim.clouds) {
      cl.x -= cl.v * dt * factor;
      if (cl.x < -cl.r * 2) {
        cl.x = width + cl.r * 2;
        cl.y = 0.08 + Math.random() * 0.36;
      }
    }
  }

  function updateClicks(dt: number): void {
    for (let i = sim.clicks.length - 1; i >= 0; i--) {
      sim.clicks[i].life -= dt;
      if (sim.clicks[i].life <= 0) sim.clicks.splice(i, 1);
    }
  }

  function updateParts(dt: number): void {
    for (let i = sim.parts.length - 1; i >= 0; i--) {
      const p = sim.parts[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) sim.parts.splice(i, 1);
    }
  }

  function addClick(origin: { x: number; y: number } | null): void {
    const b = sim.bird;
    const isScreen = Boolean(origin && Number.isFinite(origin.x) && Number.isFinite(origin.y));
    const x = isScreen ? origin!.x : b.x;
    const y = isScreen ? origin!.y : (b.y - sim.camY) * height;
    sim.clicks.push({
      x: isScreen ? clamp(x, 0, width) : x,
      y: isScreen ? clamp(y, 0, height) : y,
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
    beatScoreSum += val - prev;
  }

  function computeCurrentScore(): number {
    const lv = sim.level;
    if (!lv || lv.N <= 0) return 0;
    const effectiveBeats = Math.max(0, beatScoreSum - sim.stats.tooEarly * 0.25);
    const beatRatio = Math.min(1, effectiveBeats / lv.N);
    const totalPipes = lv.pipes.length;
    if (totalPipes <= 0) {
      return Math.min(MAX_SCORE, Math.round(beatRatio * MAX_SCORE));
    }
    const pipeRatio = Math.min(1, clearedPipeCount / totalPipes);
    const combined = beatRatio * BEAT_SCORE_WEIGHT + pipeRatio * PIPE_SCORE_WEIGHT;
    return Math.min(MAX_SCORE, Math.round(combined * MAX_SCORE));
  }

  function refreshScoreAndGolden(): void {
    const next = computeCurrentScore();
    sim.score = next;
    score.value = next;
    if (!sim.golden && sim.score >= GOLDEN_SCORE_THRESHOLD) {
      sim.golden = true;
      showToast('解锁黄金小鸟');
      sim.fx.birdFreezeTimer = 0.055;
      sim.fx.impactFlashTimer = 0.12;
      const birdXPx = width * BIRD_X_W;
      const birdScreenY = (sim.bird.y - sim.camY) * height;
      spawnCelebrationBurst(sim.fx, birdXPx, birdScreenY, height * R_H);
      punchZoom(sim.camera, 0.55);
      addTrauma(sim.camera, 0.36);
      triggerChroma(sim.camera, 0.72);
      triggerFlash(sim.camera, 0.5, 'warning');
      spawnFloatingText(sim.fx, 'GOLDEN!', birdXPx, birdScreenY - height * R_H * 2.5, 'warning', 1.3);
    }
  }

  function updateBestRecord(): boolean {
    if (sim.score > best.value) {
      best.value = sim.score;
      storage.set(bestScoreStorageKey(), best.value);
      bestScoreVersion.value += 1;
      return true;
    }
    return false;
  }

  // ---------- gameplay state transitions ----------
  function beginFlap(): void {
    if (!sim.level) return;
    const b = sim.bird;
    b.vy = sim.level.flap;
    b.wing = 0;
    b.rot = Math.min(b.rot, -0.25);
    // Crisp squash & stretch on every flap
    triggerBirdSquash(sim.fx, 0.78, 1.28);
  }

  function triggerBeatJuice(judgment: HitJudgment, beatIndex: number, isAuto = false): void {
    const bx = width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * height;
    const birdR = height * R_H;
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

    // Alternating subtle Dutch-angle tilt + rhythmic zoom punch
    const tiltDir = sim.fx.combo % 2 === 0 ? 1 : -1;
    if (judgment === 'PERFECT') {
      punchZoom(sim.camera, 0.38);
      punchTilt(sim.camera, tiltDir * 0.14);
      punchKick(sim.camera, -2.5, -4.5);
      addTrauma(sim.camera, 0.12);
      // Visual-only micro-hitstop (zero song/BGM desync!)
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

    // Every 20 combo milestone: extra chromatic shimmer + zoom pulse
    if (sim.fx.combo > 0 && sim.fx.combo % 20 === 0) {
      punchZoom(sim.camera, 0.42);
      triggerChroma(sim.camera, 0.55);
      triggerFlash(sim.camera, 0.28, 'accent');
      spawnFloatingText(sim.fx, `${sim.fx.combo} COMBO!`, bx, by - birdR * 3.4, 'warning', 1.2);
    }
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

    const bx = width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * height;
    spawnCelebrationBurst(sim.fx, bx, by, height * R_H);
    punchZoom(sim.camera, 0.6);
    triggerFlash(sim.camera, 0.5, 'warning');
    triggerChroma(sim.camera, 0.6);
    addTrauma(sim.camera, 0.35);

    showOverlay(
      summary.autoPlay ? '演示完成' : summary.assisted ? '演练完成' : '全曲通关',
      '',
      '再来一局',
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

    // Dramatic crash hitstop (freeze-frame ~85ms) + RGB chroma split + trauma shake + feather burst
    const bx = width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * height;
    sim.fx.hitstopTimer = reducedMotion ? 0 : 0.085;
    sim.fx.impactFlashTimer = 0.12;
    triggerBirdSquash(sim.fx, 1.38, 0.68);
    spawnCrashBurst(sim.fx, bx, by, height * R_H, sim.golden);
    addTrauma(sim.camera, 0.95);
    punchZoom(sim.camera, 0.78);
    punchTilt(sim.camera, (Math.random() > 0.5 ? 1 : -1) * 0.55);
    punchKick(sim.camera, -12, reason === 'ground' ? -10 : 8);
    triggerChroma(sim.camera, 1.0);
    triggerFlash(sim.camera, 0.65, 'danger');

    showOverlay(
      '未通过',
      reason === 'ground' ? '砸到地板' : '撞到管道',
      checkpointLabel.value ?? '再来一局',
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
        // AUTO 自动演示模式实时计分并统计判定
        recordJudgment(sim.stats, judgment);
        setBeatScore(i, ACC_WEIGHTS[judgment]);
      } else {
        // TAS 自动补拍不计分，保证开启与关闭 TAS 的得分完全可比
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

    // Only snap trajectory in AUTO/TAS auto-hits; in manual play keep 100% pure player physics
    // so the engine never fights or pulls the bird down when the player flies upward.
    if (isAuto) {
      const dtb = Math.max(0, sim.song - beat.t);
      const idealY =
        sim.song >= beat.t
          ? beat.y + lv.flap * dtb + 0.5 * lv.gravity * dtb * dtb
          : pathYAt(lv.path, sim.song);
      sim.bird.vy = Math.min(lv.flap + lv.gravity * dtb, MAXFALL);
      sim.snapOffset = sim.bird.y - idealY;
    } else {
      sim.snapOffset = 0;
    }
    pendingPreInput = null;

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
      const bx = width * BIRD_X_W;
      const by = (sim.bird.y - sim.camY) * height;
      const birdR = height * R_H;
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
    const bx = width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * height;
    const birdR = height * R_H;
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
      pendingPreInput = null;
      recordJudgment(sim.stats, 'MISS');
      setBeatScore(sim.nextBeat, 0);
      sim.fx.combo = 0;
      combo.value = 0;
      sim.orbiterVisible = false;
      const bx = width * BIRD_X_W;
      const by = (sim.bird.y - sim.camY) * height;
      const birdR = height * R_H;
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

  function judgeTap(origin: { x: number; y: number } | null): void {
    if (sim.mode !== 'play' || sim.assist || !sim.level) return;
    introFreeControl = true;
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
    pendingPreInput = null;
    registerTooEarly();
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
    nextAutoAudioBeat = 0;
    pendingPreInput = null;
    introFreeControl = false;
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = sim.level.vyStart;
    sim.bird.rot = 0;
    sim.bird.wing = 0;
    sim.camY = sim.level.yStart - 0.44;
    updateAltitude(1);
    punchZoom(sim.camera, 0.28);
    triggerFlash(sim.camera, 0.22, 'white');
    sound.startBgm(0);
  }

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
    beatScoreSum = 0;
    clearedPipeCount = 0;
    sim.snapOffset = 0;
    pendingPreInput = null;
    sim.lastCheckpoint = -1;
    lastCheckpointRef.value = -1;
    sim.checkpointUses = 0;
    sim.usedAssist = sim.assist;
    sim.usedAuto = sim.autoPlay;
    sim.autoHits = 0;
    sim.orbiterVisible = false;
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = sim.level.vyStart;
    sim.bird.rot = 0;
    sim.bird.wing = 0;
    sim.camY = sim.level.yStart - 0.44;
    sim.parts = [];
    sim.clicks = [];
    resetEffects(sim.fx);
    resetCamera(sim.camera, reducedMotion ? 1 : 1.08);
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
    pendingPreInput = null;
    sim.prepLeft = PREP_SECONDS;
    sim.acc = 0;
    hideOverlay();
    countdownNum.value = PREP_SECONDS;
    countdownVisible.value = true;
    punchZoom(sim.camera, 0.16);
    sound.setPlaybackRate(sim.speed);

    // 播放 3 秒前的音乐对拍（考虑倍速与音频响应延迟；若不足则等到倒计时剩余与当前歌曲进度对齐时切入）
    const targetBgm = Math.max(0, sim.song + sim.offsetMs / 1000);
    const leadTime = targetBgm - PREP_SECONDS * sim.speed;
    if (sim.level) {
      let ab = 0;
      while (ab < sim.level.beats.length && sim.level.beats[ab].t < targetBgm - 0.01) {
        ab += 1;
      }
      nextAutoAudioBeat = ab;
    }
    if (leadTime >= 0) {
      sound.resumeBgm(leadTime);
      resumeBgmStarted = true;
    } else {
      sound.pauseBgm();
      resumeBgmStarted = false;
    }
  }

  function pauseGame(): void {
    if (sim.mode !== 'play' && sim.mode !== 'resume') return;
    setMode('paused');
    sim.prepLeft = 0;
    resumeBgmStarted = false;
    countdownVisible.value = false;
    sound.pauseBgm();
    showOverlay('已暂停', '按 Esc / 空格继续', '继续', 3);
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
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = pathYAt(lv.path, ts);
    sim.bird.vy = (pathYAt(lv.path, ts + STEP) - sim.bird.y) / STEP;
    sim.bird.rot = 0;
    sim.camY = sim.bird.y - 0.44;
    sim.snapOffset = 0;
    sim.orbiterVisible = false;

    clearedPipeCount = 0;
    for (const pipe of lv.pipes) {
      pipe.cleared = pipe.t < ts - lv.gateHalf;
      if (pipe.cleared) clearedPipeCount += 1;
      pipe.clearFlash = 0;
    }
    for (let i = k + 1; i < sim.beatResults.length; i++) {
      sim.beatResults[i] = null;
      setBeatScore(i, 0);
    }
    sim.score = computeCurrentScore();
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

  function finishResumePhase(overshootSec = 0): void {
    if (sim.mode !== 'resume') return;
    setMode('play');
    sim.prepLeft = 0;
    sim.acc = clamp(overshootSec, 0, 0.05 * sim.speed);
    countdownVisible.value = false;
    if (!resumeBgmStarted) {
      sound.resumeBgm(Math.max(0, sim.song + sim.offsetMs / 1000));
      resumeBgmStarted = true;
    }
    punchZoom(sim.camera, 0.24);
    triggerFlash(sim.camera, 0.18, 'white');
  }

  function togglePause(): void {
    if (sim.mode === 'play' || sim.mode === 'resume') pauseGame();
    else if (sim.mode === 'paused') resumeGame();
  }

  function restartGame(): void {
    startGame();
  }

  // ---------- fixed-step & ambient updates ----------
  function updatePrep(dt: number): void {
    if (!sim.level) return;
    sim.time += dt;
    sim.prepLeft -= dt;
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = sim.level.vyStart;
    sim.bird.rot = 0;
    sim.bird.wing += dt * 9;
    updateClouds(dt, 1);
    sim.ground = (sim.ground + height * 0.09 * dt) % (height * GROUND_TILE_H);

    const nextNum = Math.max(1, Math.ceil(sim.prepLeft));
    if (countdownNum.value !== nextNum) {
      countdownNum.value = nextNum;
      // Subtle rhythmic camera zoom kick on each countdown tick
      punchZoom(sim.camera, 0.22);
      sim.fx.beatPulse = 0.55;
    }
    if (sim.prepLeft <= 0) beginPlayPhase();
  }

  function updateResume(dt: number): void {
    sim.time += dt;
    sim.bird.wing += dt * 9;
    updateClouds(dt, 0.5);

    const targetBgm = Math.max(0, sim.song + sim.offsetMs / 1000);
    const bgmT = resumeBgmStarted ? sound.getBgmTime() : null;
    if (bgmT !== null) {
      // 倒计时直接锁定权威音频时钟，消除暂停/继续时的帧抖动与累积偏移
      sim.prepLeft = (targetBgm - bgmT) / sim.speed;
    } else {
      sim.prepLeft -= dt;
    }

    // 若暂停点在歌曲前 3 秒内，等到剩余倒计时（按倍速换算）与当前歌曲进度对齐时再从 0s 切入 BGM
    if (!resumeBgmStarted && sim.prepLeft * sim.speed <= targetBgm) {
      sound.resumeBgm(Math.max(0, targetBgm - sim.prepLeft * sim.speed));
      resumeBgmStarted = true;
    }

    const nextNum = Math.max(1, Math.ceil(sim.prepLeft));
    if (countdownNum.value !== nextNum) {
      countdownNum.value = nextNum;
      punchZoom(sim.camera, 0.22);
      sim.fx.beatPulse = 0.55;
    }
    if (sim.prepLeft <= 0) {
      const overshoot = bgmT !== null ? Math.max(0, bgmT - sim.song) : 0;
      finishResumePhase(overshoot);
    }
  }

  function updatePlayStep(): void {
    const lv = sim.level;
    if (!lv) return;
    const dt = STEP;
    const b = sim.bird;
    sim.time += dt;

    const judgeSong = sim.song - sim.inputOffsetMs / 1000;

    // AUTO 演示模式打击音效独立对齐原曲 BGM 时钟（sim.song + audioOffset），
    // 确保无论音频/触控延迟设为多少，AUTO 音效永远与原曲 0ms 同拍！
    if (sim.autoPlay) {
      const audioBgmClock = sim.song + sim.offsetMs / 1000;
      let aGuard = 0;
      while (
        nextAutoAudioBeat < lv.beats.length &&
        lv.beats[nextAutoAudioBeat].t <= audioBgmClock + 1e-9 &&
        aGuard++ < 4
      ) {
        const ab = lv.beats[nextAutoAudioBeat];
        const activeHitSound: HitSoundId =
          hitSound.value === 'auto' ? (ab.sound ?? 'kick') : hitSound.value;
        sound.playHit(activeHitSound, true);
        nextAutoAudioBeat += 1;
      }
    }

    // 消费预输入缓冲：当校准后判定时钟进入目标拍的 [-HIT_WINDOW] 窗口时自动落拍并播放音效
    if (!sim.autoPlay && pendingPreInput) {
      const nowMs = performance.now();
      const nb = lv.beats[sim.nextBeat];
      if (
        !nb ||
        nowMs > pendingPreInput.expiresAtMs ||
        (pendingPreInput.beatIdx >= 0 && pendingPreInput.beatIdx !== sim.nextBeat)
      ) {
        pendingPreInput = null;
      } else if (judgeSong >= nb.t - HIT_WINDOW) {
        const buffered = pendingPreInput;
        pendingPreInput = null;
        addClick(buffered.origin);
        hitBeat(sim.nextBeat, Math.max(-HIT_WINDOW, judgeSong - nb.t));
        if (sim.mode !== 'play') return;
      }
    }

    // AUTO 演示模式：每到精确 BGM 拍点（0ms，不受 offsetMs 影响）自动完美敲击，确保音效与原曲严格同拍
    if (sim.autoPlay) {
      let guard = 0;
      while (
        sim.nextBeat < lv.beats.length &&
        lv.beats[sim.nextBeat].t <= sim.song + 1e-9 &&
        guard++ < 4
      ) {
        hitBeat(sim.nextBeat, 0, true);
        if (sim.mode !== 'play') return;
      }
    } else if (sim.assist) {
      // TAS 纠错：仅在玩家真正错过该拍（校准后判定时钟超过 +HIT_WINDOW）后才自动补漏，
      // 完整保留与无 TAS 完全一致的 ±HIT_WINDOW（-95ms ~ +95ms）手动判定轴！
      let guard = 0;
      while (
        sim.nextBeat < lv.beats.length &&
        judgeSong > lv.beats[sim.nextBeat].t + HIT_WINDOW &&
        guard++ < 4
      ) {
        hitBeat(sim.nextBeat, HIT_WINDOW, true);
        if (sim.mode !== 'play') return;
      }
    }

    if (!introFreeControl && sim.nextBeat === 0 && lv.introLaunchT > 1e-6 && sim.song < lv.introLaunchT - 1e-12) {
      // 长前奏阶段在玩家尚未操作前保持水平巡航；一旦玩家主动扇翅立即交还全部操控权
      b.vy = 0;
      b.y = lv.yStart;
    } else {
      if (
        !introFreeControl &&
        sim.nextBeat === 0 &&
        lv.introLaunchT > 1e-6 &&
        sim.song - dt < lv.introLaunchT - 1e-12 &&
        sim.song >= lv.introLaunchT - 1e-12
      ) {
        b.vy = lv.flap;
        b.wing = 0;
      }
      b.vy = Math.min(b.vy + lv.gravity * dt, MAXFALL);
      // 漂移补偿：仅在手动游玩且小鸟靠近辅助圈外围时，施加一个柔和指向辅助圈中心的拉力，
      // 既防止长期微小误差累积漂移，也不妨碍玩家主动大幅度上下飞行。
      if (!sim.autoPlay && !sim.assist) {
        const guideY = pathYAt(lv.path, sim.song);
        const dy = guideY - b.y;
        const dist = Math.abs(dy);
        const innerR = R_H * 0.5;
        const rimR = R_H * 2.25;
        const outerR = R_H * 3.4;
        if (dist > innerR && dist < outerR) {
          let strength: number;
          if (dist <= rimR) {
            const u = (dist - innerR) / (rimR - innerR);
            strength = u * u;
          } else {
            const u = (dist - rimR) / (outerR - rimR);
            strength = 1 - u * u;
          }
          const guideVy = (pathYAt(lv.path, sim.song + dt) - guideY) / dt;
          const pullAccel = Math.sign(dy) * strength * lv.gravity * 0.42;
          const dampAccel = clamp((guideVy - b.vy) * strength * 1.4, -0.8, 0.8);
          b.vy = clamp(b.vy + (pullAccel + dampAccel) * dt, lv.flap * 1.35, MAXFALL);
        }
      }
      b.y += b.vy * dt;
    }
    if (sim.snapOffset !== 0) {
      const keep = Math.exp(-dt / SNAP_TAU);
      const next = sim.snapOffset * keep;
      b.y -= sim.snapOffset - next;
      sim.snapOffset = Math.abs(next) < 1e-5 ? 0 : next;
    }
    sim.song += dt;
    const song = sim.song;
    const flooredSec = Math.max(0, Math.floor(song));
    if (flooredSec !== songSec.value) {
      songSec.value = flooredSec;
    }

    // Smooth vertical camera follow in world Y so constant flap & crisp gravity stay centered
    const targetCamY = pathYAt(lv.path, song) - 0.44;
    sim.camY += (targetCamY - sim.camY) * (1 - Math.exp(-dt / 0.18));

    if (b.y - sim.camY < R_H) {
      b.y = sim.camY + R_H;
      b.vy = Math.max(b.vy, 0);
    }

    // Trigger one-shot beatmap camera events (shake / chroma / flash)
    if (!reducedMotion && lv.events.length) {
      while (sim.nextEvent < lv.events.length && lv.events[sim.nextEvent].t <= song + 1e-9) {
        const ev = lv.events[sim.nextEvent];
        if (typeof ev.shake === 'number' && ev.shake > 0) addTrauma(sim.camera, ev.shake);
        if (typeof ev.chroma === 'number' && ev.chroma > 0) triggerChroma(sim.camera, ev.chroma);
        if (typeof ev.flash === 'number' && ev.flash > 0) {
          triggerFlash(sim.camera, ev.flash, ev.flashColor ?? 'white');
        }
        sim.nextEvent += 1;
      }
    }

    const invincible = sim.assist || sim.autoPlay;
    if (b.y + R_H >= sim.camY + GROUND_TOP) {
      if (invincible) {
        b.y = sim.camY + GROUND_TOP - R_H;
        b.vy = Math.min(b.vy, 0);
      } else {
        die('ground');
        return;
      }
    }

    // 管道碰撞（精确圆形小鸟 vs 上下管道矩形碰撞体）与通过检测合并为单次遍历，超出当前窗口提前终止
    const birdXPx = width * BIRD_X_W;
    const pipeHalfPx = (height * PIPE_W_H) / 2;
    const birdRadPx = height * HR_H;
    const speedPx = SPEED_H * height;
    const pipeHalfW = PIPE_W_H / 2;
    const hitR2 = HR_H * HR_H;
    const overlapHalfT = (pipeHalfW + HR_H) / SPEED_H;
    for (let i = 0; i < lv.pipes.length; i++) {
      const pipe = lv.pipes[i];
      const dtPipe = pipe.t - song;
      if (dtPipe > overlapHalfT + 0.25) break;
      if (pipe.clearFlash && pipe.clearFlash > 0) {
        pipe.clearFlash = Math.max(0, pipe.clearFlash - dt * 2.8);
      }
      if (!invincible && Math.abs(dtPipe) < overlapHalfT) {
        const dx = dtPipe * SPEED_H;
        const nearX = clamp(0, dx - pipeHalfW, dx + pipeHalfW);
        const dyTop = b.y - Math.min(b.y, pipe.gapTop);
        const dyBot = b.y - Math.max(b.y, pipe.gapBottom);
        if (nearX * nearX + dyTop * dyTop < hitR2 || nearX * nearX + dyBot * dyBot < hitR2) {
          die('pipe');
          return;
        }
      }
      if (!pipe.cleared && dtPipe < 0) {
        const cx = birdXPx + speedPx * dtPipe;
        if (cx + pipeHalfPx < birdXPx - birdRadPx) {
          pipe.cleared = true;
          pipe.clearFlash = 1;
          clearedPipeCount += 1;
          refreshScoreAndGolden();

          // Pipe-clear camera & particle feedback
          const gapMidY = ((pipe.gapTop + pipe.gapBottom) * 0.5 - sim.camY) * height;
          spawnPipeClearBurst(sim.fx, birdXPx, gapMidY, height * R_H);
          punchZoom(sim.camera, 0.2);
          addTrauma(sim.camera, 0.14);
        }
      }
    }

    if (!sim.assist && !sim.autoPlay) {
      if (skipMissedBeats(song - sim.inputOffsetMs / 1000)) return;
    }

    const target = clamp(b.vy / 1.7, -0.5, 1.05);
    if (sim.fx.birdFreezeTimer <= 0) {
      b.rot += (target - b.rot) * Math.min(1, dt * 12);
      b.wing += dt * 15;
    }
    sim.ground = (sim.ground + SPEED_H * height * dt) % (height * GROUND_TILE_H);
    updateClouds(dt, 1);
    updateClicks(dt);

    if (sim.golden) {
      sim.eggSpawn -= dt;
      if (sim.eggSpawn <= 0) {
        sim.eggSpawn = 0.05;
        const r = height * R_H;
        sim.parts.push({
          x: b.x - r * 1.1,
          y: (b.y - sim.camY) * height + (Math.random() - 0.5) * r * 1.4,
          vx: -SPEED_H * height * 0.25,
          vy: (Math.random() - 0.5) * height * 0.15,
          life: 0.55,
          max: 0.55,
          s: r * (0.12 + Math.random() * 0.1),
        });
        if (sim.parts.length > 80) sim.parts.shift();
      }
    }
    updateParts(dt);
  }

  function updateAmbient(dt: number): void {
    sim.time += dt;
    updateClicks(dt);
    sim.shake = Math.max(0, sim.shake - dt * 2.2);

    if (sim.mode === 'ready') {
      sim.ground = (sim.ground + height * 0.15 * dt) % (height * GROUND_TILE_H);
      updateClouds(dt, 1);
      const b = sim.bird;
      b.x = width * BIRD_X_W;
      b.y = 0.45 + Math.sin(sim.time * 2.4) * 0.025;
      b.rot = Math.sin(sim.time * 2.4) * 0.08;
      b.wing += dt * 9;
    } else if (sim.mode === 'over') {
      updateClouds(dt, 0.3);
      updateParts(dt);
      const b = sim.bird;
      const floorY = sim.camY + GROUND_TOP - R_H;
      if (!sim.won && b.y < floorY) {
        b.vy = Math.min(b.vy + (sim.level ? sim.level.gravity : 2) * dt, MAXFALL);
        b.y = Math.min(b.y + b.vy * dt, floorY);
        b.rot = Math.min(1.4, b.rot + dt * 3);
      } else if (sim.won) {
        b.wing += dt * 4;
      }
    }
  }

  // ---------- main loop ----------
  function frame(timestamp: number): void {
    rafId = 0;
    const frameDt = Math.min((timestamp - lastFrameTime) / 1000, 0.1);
    lastFrameTime = timestamp;

    // Hard crash hitstop (freeze-frame): hold simulation briefly while camera vibrates violently!
    if (sim.fx.hitstopTimer > 0) {
      sim.fx.hitstopTimer = Math.max(0, sim.fx.hitstopTimer - frameDt);
      sim.camera.shakeTime += frameDt * 1.4;
      draw();
      rafId = window.requestAnimationFrame(frame);
      return;
    }

    if (sim.mode === 'play') {
      let stepDelta = frameDt * sim.speed;
      // Smoothly lock simulation clock to authoritative BGM audio clock shifted by audioOffsetMs
      const bgmT = sound.getBgmTime();
      if (bgmT !== null) {
        const expectedSong = bgmT - sim.offsetMs / 1000;
        const drift = expectedSong - (sim.song + sim.acc);
        if (Math.abs(drift) > 0.002 && Math.abs(drift) < 0.8) {
          const correction = clamp(drift * 0.4, -stepDelta * 0.6, 0.05);
          stepDelta = Math.max(0, stepDelta + correction);
        }
      }
      sim.acc = Math.min(sim.acc + stepDelta, 0.12 * sim.speed);
      let guard = 0;
      while (sim.acc >= STEP && sim.mode === 'play' && guard++ < 40) {
        updatePlayStep();
        sim.acc -= STEP;
      }
    } else if (sim.mode === 'prep') {
      updatePrep(frameDt);
    } else if (sim.mode === 'resume') {
      updateResume(frameDt);
    } else {
      updateAmbient(frameDt);
    }

    updateAltitude(frameDt);

    const bx = width * BIRD_X_W;
    const birdScreenYNorm = sim.bird.y - sim.camY;
    const by = birdScreenYNorm * height;
    const isPlaying = sim.mode === 'play';

    const hasScriptedTimeline =
      Boolean(sim.level) &&
      (sim.mode === 'play' ||
        sim.mode === 'paused' ||
        sim.mode === 'resume' ||
        sim.mode === 'over');

    if (hasScriptedTimeline && sim.level) {
      evaluateScriptedCamera(sim.camera, sim.level.events, sim.song, reducedMotion);
    } else {
      sim.camera.scriptZoom = 1;
      sim.camera.scriptRotateDeg = 0;
      sim.camera.scriptPanX = 0;
      sim.camera.scriptPanY = 0;
    }
    syncThemeColors(sim.song, hasScriptedTimeline);
    syncSceneEffects(sim.song, hasScriptedTimeline);

    updateCamera(
      sim.camera,
      frameDt,
      birdScreenYNorm,
      sim.bird.vy,
      sim.fx.combo,
      isPlaying,
      reducedMotion,
    );
    let orbiterInfo: { x: number; y: number; fire: boolean } | null = null;
    if (isPlaying && sim.orbiterVisible && sim.level && sim.nextBeat < sim.level.N) {
      const bi = sim.nextBeat;
      const beat = sim.level.beats[bi];
      const prevT = bi > 0 ? sim.level.beats[bi - 1].t : sim.level.beats[0].t - 0.5;
      const span = Math.max(0.05, beat.t - prevT);
      const u = Math.max(0, Math.min(1.25, (sim.song - prevT) / span));
      const angle = Math.PI + Math.PI * u;
      const orbitR = height * R_H * 2.15;
      orbiterInfo = {
        x: bx + Math.cos(angle) * orbitR,
        y: by + Math.sin(angle) * orbitR,
        fire: beat.fire,
      };
    }

    updateEffects(
      sim.fx,
      frameDt,
      width,
      height,
      SPEED_H * height,
      bx,
      by,
      sim.bird.rot,
      isPlaying,
      reducedMotion,
      orbiterInfo,
    );

    try {
      draw();
    } catch (err) {
      console.error('[flying-birds] render frame error:', err);
    }
    rafId = window.requestAnimationFrame(frame);
  }

  function startLoop(): void {
    if (rafId || document.hidden) return;
    lastFrameTime = performance.now();
    rafId = window.requestAnimationFrame(frame);
  }

  function stopLoop(): void {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
  }

  // ---------- user actions ----------
  function doFlap(origin: { x: number; y: number } | null): void {
    if (sim.mode === 'resume' && sim.prepLeft <= 0.18 && !sim.autoPlay) {
      pendingPreInput = {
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
          const waitMs = Math.max(40, Math.ceil(((absD - HIT_WINDOW) / Math.max(0.5, sim.speed) + 0.05) * 1000));
          pendingPreInput = {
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

  function setJudgeMode(nextMode: JudgeMode): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    judgeMode.value = nextMode;
    sim.judgeMode = nextMode;
    storage.set('judgeMode', nextMode);
    if (sim.mode === 'ready') {
      overlay.tip = readyTip();
    }
  }

  function setSpeed(nextSpeed: number): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    if (!(SPEED_OPTIONS as readonly number[]).includes(nextSpeed)) return;
    speed.value = nextSpeed;
    sim.speed = nextSpeed;
    storage.set('speed', nextSpeed);
    sound.setPlaybackRate(nextSpeed);
  }

  function toggleTas(): void {
    assist.value = !assist.value;
    sim.assist = assist.value;
    if (assist.value && autoPlay.value) {
      autoPlay.value = false;
      sim.autoPlay = false;
      storage.set('autoPlay', '0');
    }
    if (
      assist.value &&
      (sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume')
    ) {
      sim.usedAssist = true;
    }
    storage.set('tas', assist.value ? '1' : '0');
    showToast(assist.value ? 'TAS 已开启' : 'TAS 已关闭');
  }

  function toggleAutoPlay(): void {
    autoPlay.value = !autoPlay.value;
    sim.autoPlay = autoPlay.value;
    if (autoPlay.value && assist.value) {
      assist.value = false;
      sim.assist = false;
      storage.set('tas', '0');
    }
    if (
      autoPlay.value &&
      (sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume')
    ) {
      sim.usedAuto = true;
    }
    storage.set('autoPlay', autoPlay.value ? '1' : '0');
    showToast(autoPlay.value ? 'AUTO 演示已开启' : 'AUTO 演示已关闭');
  }

  function toggleSound(): void {
    muted.value = !muted.value;
    sound.setMuted(muted.value);
    if (previewAudio) previewAudio.muted = muted.value;
    storage.set('mute', muted.value ? '1' : '0');
    if (!muted.value) previewHitSound();
  }

  function setBgmVolume(vol: number): void {
    const v = clamp(Math.round(vol), 0, 100);
    bgmVolume.value = v;
    storage.set('bgmVolume', v);
    sound.setBgmVolume(v / 100);
    if (previewAudio) previewAudio.volume = v / 100;
  }

  function setSfxVolume(vol: number): void {
    const v = clamp(Math.round(vol), 0, 100);
    sfxVolume.value = v;
    storage.set('sfxVolume', v);
    sound.setSfxVolume(v / 100);
  }

  function previewHitSound(id?: HitSoundId): void {
    sound.unlock();
    const target: HitSoundId = id ?? (hitSound.value === 'auto' ? 'kick' : hitSound.value);
    sound.playHit(target, false);
  }

  function setHitSound(pref: HitSoundPreference): void {
    hitSound.value = pref;
    storage.set('hitSound', pref);
    previewHitSound(pref === 'auto' ? 'kick' : pref);
  }

  function setOffsetMs(nextMs: number): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    const clamped = clamp(Math.round(nextMs), OFFSET_MIN_MS, OFFSET_MAX_MS);
    offsetMs.value = clamped;
    sim.offsetMs = clamped;
    storage.set('offsetMs', clamped);
  }

  function adjustOffset(delta: number): void {
    setOffsetMs(offsetMs.value + delta);
  }

  function setInputOffsetMs(nextMs: number): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    const clamped = clamp(Math.round(nextMs), INPUT_OFFSET_MIN_MS, INPUT_OFFSET_MAX_MS);
    inputOffsetMs.value = clamped;
    sim.inputOffsetMs = clamped;
    storage.set('inputOffsetMs', clamped);
  }

  function adjustInputOffset(delta: number): void {
    setInputOffsetMs(inputOffsetMs.value + delta);
  }

  function applySuggestedOffset(deltaMs: number): void {
    const rawNext = inputOffsetMs.value + deltaMs;
    const snapped = Math.round(rawNext / 5) * 5;
    const clamped = clamp(snapped, INPUT_OFFSET_MIN_MS, INPUT_OFFSET_MAX_MS);
    inputOffsetMs.value = clamped;
    sim.inputOffsetMs = clamped;
    storage.set('inputOffsetMs', clamped);
    const sign = clamped > 0 ? '+' : '';
    showToast(`触控延迟 ${sign}${clamped} ms`);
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
    reducedMotion = e.matches;
  };

  onMounted(() => {
    const canvasEl = canvasRef.value;
    const stageEl = stageRef.value;
    if (!canvasEl || !stageEl) return;

    motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = motionMedia.matches;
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

    // Restore persisted custom beatmap, per-song beatmap overrides & preset selection if available
    const savedCustom = storage.get('customBeatmap', '');
    if (savedCustom) {
      const parsed = parseBeatmapJson(savedCustom);
      if (parsed.ok) {
        customBeatmap.value = parsed.beatmap;
      }
    }
    const savedOverrides = storage.get('presetBeatmapOverrides', '');
    if (savedOverrides) {
      try {
        const rawMap = JSON.parse(savedOverrides) as Record<string, unknown>;
        if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
          const restored: Record<string, Beatmap> = {};
          for (const [id, val] of Object.entries(rawMap)) {
            if (!PRESET_BEATMAPS.some((p) => p.id === id)) continue;
            const parsed = parseBeatmapJson(JSON.stringify(val));
            if (parsed.ok) {
              restored[id] = parsed.beatmap;
            }
          }
          presetBeatmapOverrides.value = restored;
        }
      } catch {
        // Ignore malformed overrides
      }
    }
    const savedPreset = storage.get('presetId', 'nanatsukaze');
    if (
      savedPreset === 'custom'
        ? Boolean(customBeatmap.value)
        : PRESET_BEATMAPS.some((p) => p.id === savedPreset)
    ) {
      activePresetId.value = savedPreset;
    }

    buildAndUseLevel();
    showOverlay('Music Birds', readyTip(), '开始');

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
    stopPreviewAudio();
    for (const item of Object.values(presetAudioOverrides.value)) {
      URL.revokeObjectURL(item.url);
    }
    presetAudioOverrides.value = {};
    window.clearTimeout(toastTimer);
    window.clearTimeout(bloomTimer);
    clearOverlayLock();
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
    activePresetId,
    customBeatmap,
    customAudioName,
    activeTrackInfo,
    trackList,
    previewingTrackId,
    handleStagePointerDown,
    handleStartButtonClick,
    continueFromCheckpoint,
    toggleTas,
    toggleAutoPlay,
    toggleSound,
    setBgmVolume,
    setSfxVolume,
    setDefaultFov,
    setHitSound,
    previewHitSound,
    togglePause,
    restartGame,
    adjustOffset,
    setOffsetMs,
    adjustInputOffset,
    setInputOffsetMs,
    resetOffset,
    applySuggestedOffset,
    setJudgeMode,
    setSpeed,
    openSettings,
    closeSettings,
    selectTheme,
    toggleSceneFx,
    toggleSmartLoudness,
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
