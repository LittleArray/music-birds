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
  AUDIO_LAG_MAX,
  AUDIO_LAG_MIN,
  BIRD_X_W,
  GOLDEN_SCORE_THRESHOLD,
  GREAT_WINDOW,
  GROUND_TILE_H,
  GROUND_TOP,
  HIT_WINDOW,
  HR_H,
  INPUT_LAG_MAX,
  INPUT_LAG_MIN,
  MAXFALL,
  PERFECT_WINDOW,
  PIPE_W_H,
  PREP_SECONDS,
  R_H,
  SPEED_H,
  STEP,
} from '../game/constants';
import {
  createEffectsState,
  resetEffects,
  scaleEffectsOnResize,
  spawnCelebrationBurst,
  spawnCrashBurst,
  spawnFlapBurst,
  spawnFloatingText,
  spawnPipeClearBurst,
  triggerBirdSquash,
  updateEffects,
  type JudgmentKind,
} from '../game/effects';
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
import { drawGameFrame } from '../game/renderer';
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
  OverlayState,
  Pipe,
  SimulationState,
  ThemeColors,
  ThemeId,
} from '../game/types';

export function useFlyingBirds(
  stageRef: Ref<HTMLElement | null>,
  canvasRef: Ref<HTMLCanvasElement | null>,
) {
  // ---------- reactive UI state ----------
  const mode = ref<GameMode>('ready');
  const score = ref(0);
  const combo = ref(0);
  const best = ref(Math.max(0, parseInt(storage.get('bestPipes', '0'), 10) || 0));
  const muted = ref(storage.get('mute', '0') === '1');
  const assist = ref(storage.get('tas', '0') === '1');
  const inputLagMs = ref(
    clamp(parseInt(storage.get('inputLagMs', '0'), 10) || 0, INPUT_LAG_MIN, INPUT_LAG_MAX),
  );
  const audioLagMs = ref(
    clamp(parseInt(storage.get('audioLagMs', '0'), 10) || 0, AUDIO_LAG_MIN, AUDIO_LAG_MAX),
  );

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
  const activePresetId = ref<string>('nanatsukaze');
  const customBeatmap = ref<Beatmap | null>(null);
  const customAudioName = ref<string>('');
  let customAudioObjectUrl: string | null = null;

  const activeBeatmap = computed<Beatmap>(() => {
    let base: Beatmap;
    if (activePresetId.value === 'custom' && customBeatmap.value) {
      base = customBeatmap.value;
    } else {
      const found = PRESET_BEATMAPS.find((p) => p.id === activePresetId.value);
      base = found ? found.beatmap : getActiveBeatmap();
    }
    if (customAudioObjectUrl) {
      return { ...base, audioUrl: customAudioObjectUrl };
    }
    return base;
  });

  const activeTrackInfo = computed(() => {
    const bm = activeBeatmap.value;
    return {
      title: bm.title || '未命名乐谱',
      bpm: bm.bpm,
      beatCount: countBeatmapTaps(bm),
      hasAudio: Boolean(bm.audioUrl),
      audioLabel: customAudioObjectUrl
        ? `本地音频：${customAudioName.value || '已导入'}`
        : bm.audioUrl
          ? '内置音频'
          : '无音频（仅音效）',
    };
  });

  const overlay = reactive<OverlayState>({
    visible: true,
    title: 'Flying Birds',
    tip: '',
    buttonText: '开始游戏',
  });

  const bestHud = computed(() => Math.max(best.value, score.value));
  const hudVisible = computed(
    () => mode.value === 'play' || mode.value === 'paused' || mode.value === 'resume',
  );
  const offsetsVisible = computed(() => mode.value !== 'paused');

  // ---------- non-reactive simulation state ----------
  const sound = createSoundEngine(muted.value);
  let ctx: CanvasRenderingContext2D | null = null;
  let hostColors: ThemeColors = readThemeColors();
  let colors: ThemeColors = hostColors;
  let lastAppliedCssKey = '';
  let width = 0;
  let height = 0;
  let rafId = 0;
  let lastFrameTime = 0;
  let toastTimer = 0;
  let bloomTimer = 0;
  let reducedMotion = false;
  let resumeBgmStarted = false;

  const sim: SimulationState = {
    mode: 'ready',
    won: false,
    score: 0,
    golden: false,
    assist: assist.value,
    inputLagMs: inputLagMs.value,
    audioLagMs: audioLagMs.value,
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
    level: null,
    camera: createCameraState(),
    fx: createEffectsState(),
  };

  function setMode(next: GameMode): void {
    sim.mode = next;
    mode.value = next;
  }

  function showOverlay(title: string, tip: string, buttonText: string): void {
    overlay.title = title;
    overlay.tip = tip;
    overlay.buttonText = buttonText;
    overlay.visible = true;
    countdownVisible.value = false;
  }

  function hideOverlay(): void {
    overlay.visible = false;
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

  function readyTip(): string {
    const n = sim.level ? sim.level.N : 0;
    const songPrefix = sim.level?.title ? `曲目：${sim.level.title} · ` : '';
    return `${songPrefix}点按即刻扇翅；每拍必须点一次。辅助圈是整曲 ${n} 拍的路径；TAS 开启时自动补漏拍；通过 10 管有彩蛋。`;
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
      lastAppliedCssKey = cssKey;
      applyThemeCssVars(stageRef.value, next);
      document.documentElement.style.setProperty('--dsh-accent', next.accent);
    }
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
    sim.level = buildLevel(sim.inputLagMs, sim.audioLagMs, activeBeatmap.value);
    sim.nextBeat = 0;
    sim.nextEvent = 0;
    sim.score = 0;
    score.value = 0;
    combo.value = 0;
    syncThemeColors(0, false);
  }

  function refreshReadyState(): void {
    sound.stopBgm();
    buildAndUseLevel();
    setMode('ready');
    sim.won = false;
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
    showOverlay('Flying Birds', readyTip(), '开始游戏');
    draw();
  }

  function openSettings(): void {
    if (sim.mode === 'play' || sim.mode === 'resume') {
      pauseGame();
    }
    settingsOpen.value = true;
  }

  function closeSettings(): void {
    settingsOpen.value = false;
  }

  function selectPreset(presetId: string): void {
    if (presetId === 'custom' && !customBeatmap.value) return;
    activePresetId.value = presetId;
    storage.set('presetId', presetId);
    refreshReadyState();
    showToast(`已切换：${activeTrackInfo.value.title}`);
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
    showToast(`已导入乐谱：${parsed.beatmap.title || '自定义乐谱'}（${parsed.beatCount} 拍）`);
    return { ok: true };
  }

  function importAudioFile(file: File): void {
    if (customAudioObjectUrl) {
      URL.revokeObjectURL(customAudioObjectUrl);
    }
    customAudioObjectUrl = URL.createObjectURL(file);
    customAudioName.value = file.name;
    sound.prepareBgm(customAudioObjectUrl);
    if (sim.mode === 'ready' || sim.mode === 'over') {
      refreshReadyState();
    }
    showToast(`已导入音频：${file.name}`);
  }

  function clearCustomAudio(): void {
    if (customAudioObjectUrl) {
      URL.revokeObjectURL(customAudioObjectUrl);
      customAudioObjectUrl = null;
    }
    customAudioName.value = '';
    sound.stopBgm();
    if (sim.mode === 'ready' || sim.mode === 'over') {
      refreshReadyState();
    }
    showToast('已清除自定义音频');
  }

  function resetLags(): void {
    inputLagMs.value = 0;
    audioLagMs.value = 0;
    sim.inputLagMs = 0;
    sim.audioLagMs = 0;
    storage.set('inputLagMs', 0);
    storage.set('audioLagMs', 0);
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
    if (!ctx || !width || !height) return;
    drawGameFrame(ctx, width, height, sim, colors);
  }

  function fitCanvas(): void {
    const stageEl = stageRef.value;
    const canvasEl = canvasRef.value;
    if (!stageEl || !canvasEl || !ctx) return;

    const rect = stageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvasEl.width = Math.round(rect.width * dpr);
    canvasEl.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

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

  function pipeOverlap(pipe: Pipe, song: number): boolean {
    return Math.abs(SPEED_H * (pipe.t - song)) < PIPE_W_H / 2 + HR_H;
  }

  function addClick(origin: { x: number; y: number } | null): void {
    const b = sim.bird;
    const x = origin && Number.isFinite(origin.x) ? origin.x : b.x;
    const y = origin && Number.isFinite(origin.y) ? origin.y : (b.y - sim.camY) * height;
    sim.clicks.push({
      x: clamp(x, 0, width),
      y: clamp(y, 0, height),
      life: 0.34,
      max: 0.34,
    });
    if (sim.clicks.length > 10) sim.clicks.shift();
    pulseBloom();
  }

  function updateBestRecord(): boolean {
    if (sim.score > best.value) {
      best.value = sim.score;
      storage.set('bestPipes', best.value);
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

  function triggerBeatJuice(judgment: JudgmentKind): void {
    const bx = width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * height;
    const birdR = height * R_H;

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
      spawnFloatingText(sim.fx, 'PERFECT', bx, by - birdR * 2.1, 'warning', 1.05);
    } else if (judgment === 'GREAT') {
      punchZoom(sim.camera, 0.25);
      punchTilt(sim.camera, tiltDir * 0.09);
      punchKick(sim.camera, -1.5, -3);
      spawnFloatingText(sim.fx, 'GREAT', bx, by - birdR * 2.0, 'accent', 0.94);
    } else {
      punchZoom(sim.camera, 0.18);
      punchKick(sim.camera, -1, -2);
      spawnFloatingText(sim.fx, 'GOOD', bx, by - birdR * 1.9, 'success', 0.88);
    }

    spawnFlapBurst(sim.fx, bx, by, birdR, sim.golden, judgment);

    // Every 20 combo milestone: extra chromatic shimmer + zoom pulse
    if (sim.fx.combo > 0 && sim.fx.combo % 20 === 0) {
      punchZoom(sim.camera, 0.42);
      triggerChroma(sim.camera, 0.55);
      triggerFlash(sim.camera, 0.28, 'accent');
      spawnFloatingText(sim.fx, `${sim.fx.combo} COMBO!`, bx, by - birdR * 3.4, 'warning', 1.2);
    }
  }

  function win(): void {
    if (sim.mode !== 'play' || !sim.level) return;
    setMode('over');
    sim.won = true;
    sim.acc = 0;
    sound.stopBgm();
    const record = updateBestRecord();
    sound.play('egg');

    const bx = width * BIRD_X_W;
    const by = (sim.bird.y - sim.camY) * height;
    spawnCelebrationBurst(sim.fx, bx, by, height * R_H);
    punchZoom(sim.camera, 0.6);
    triggerFlash(sim.camera, 0.5, 'warning');
    triggerChroma(sim.camera, 0.6);
    addTrauma(sim.camera, 0.35);

    showOverlay(
      '全曲通过',
      `整首 ${sim.level.N} 拍全部对上 · 本局 ${sim.score} 管 · 最高连击 ${sim.fx.maxCombo}${record ? ' · 新纪录' : ''}`,
      '再来一局',
    );
  }

  function die(reason: DeathReason): void {
    if (sim.mode !== 'play') return;
    setMode('over');
    sim.won = false;
    sim.shake = 1;
    sound.stopBgm();
    const record = updateBestRecord();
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

    let why = '失误';
    if (reason === 'miss') why = `第 ${sim.nextBeat + 1} 拍漏掉了`;
    else if (reason === 'extra') why = '拍外多点了一次';
    else if (reason === 'pipe') why = '撞到管道';
    else if (reason === 'ground') why = '落地了';

    showOverlay(
      '游戏结束',
      `本局 ${sim.score} 管 · ${why}${record ? ' · 新纪录' : ''}`,
      '再来一局',
    );
  }

  function hitBeat(i: number, absDeltaSec = 0): void {
    if (sim.mode !== 'play' || !sim.level) return;
    if (i !== sim.nextBeat || i >= sim.level.beats.length) return;
    const judgment: JudgmentKind =
      absDeltaSec <= PERFECT_WINDOW
        ? 'PERFECT'
        : absDeltaSec <= GREAT_WINDOW
          ? 'GREAT'
          : 'GOOD';
    triggerBeatJuice(judgment);
    sim.nextBeat = i + 1;
    if (sim.nextBeat >= sim.level.beats.length) win();
  }

  function judgeTap(): void {
    if (sim.mode !== 'play' || sim.assist || !sim.level) return;
    const nb = sim.level.beats[sim.nextBeat];
    if (!nb) {
      die('extra');
      return;
    }
    const d = sim.song - nb.t;
    const absD = Math.abs(d);
    if (absD <= HIT_WINDOW) {
      hitBeat(sim.nextBeat, absD);
    } else if (d < 0) {
      die('extra');
    } else {
      die('miss');
    }
  }

  function beginPlayPhase(): void {
    if (!sim.level) return;
    setMode('play');
    sim.prepLeft = 0;
    countdownVisible.value = false;
    sim.song = 0;
    sim.acc = 0;
    sim.nextBeat = 0;
    sim.nextEvent = 0;
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = sim.level.vyStart;
    sim.bird.rot = 0;
    sim.bird.wing = 0;
    sim.camY = sim.level.yStart - 0.44;
    punchZoom(sim.camera, 0.28);
    triggerFlash(sim.camera, 0.22, 'white');
    sound.startBgm(0);
  }

  function startGame(): void {
    buildAndUseLevel();
    if (!sim.level) return;
    setMode('prep');
    sim.prepLeft = PREP_SECONDS;
    sim.score = 0;
    score.value = 0;
    combo.value = 0;
    sim.golden = false;
    sim.won = false;
    sim.shake = 0;
    sim.song = 0;
    sim.acc = 0;
    sim.nextBeat = 0;
    sim.nextEvent = 0;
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
    sound.prepareBgm(sim.level.audioUrl);
    countdownNum.value = PREP_SECONDS;
    countdownVisible.value = true;
    startLoop();
  }

  function pauseGame(): void {
    if (sim.mode !== 'play' && sim.mode !== 'resume') return;
    setMode('paused');
    sim.prepLeft = 0;
    resumeBgmStarted = false;
    countdownVisible.value = false;
    sound.pauseBgm();
    showOverlay('已暂停', '点按画面或按钮，继续飞', '继续');
  }

  function resumeGame(): void {
    if (sim.mode !== 'paused') return;
    setMode('resume');
    sim.prepLeft = PREP_SECONDS;
    sim.acc = 0;
    hideOverlay();
    countdownNum.value = PREP_SECONDS;
    countdownVisible.value = true;
    punchZoom(sim.camera, 0.16);

    // 播放 3 秒前的音乐对拍（若暂停点不足 3 秒，则在倒计时剩余等于 sim.song 时从 0s 切入）
    const leadTime = sim.song - PREP_SECONDS;
    if (leadTime >= 0) {
      sound.resumeBgm(leadTime);
      resumeBgmStarted = true;
    } else {
      sound.pauseBgm();
      resumeBgmStarted = false;
    }
    startLoop();
  }

  function finishResumePhase(): void {
    if (sim.mode !== 'resume') return;
    setMode('play');
    sim.prepLeft = 0;
    sim.acc = 0;
    countdownVisible.value = false;
    if (!resumeBgmStarted) {
      sound.resumeBgm(sim.song);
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
    sim.prepLeft -= dt;
    sim.bird.wing += dt * 9;
    updateClouds(dt, 0.5);

    // 若暂停点在歌曲前 3 秒内，等到剩余倒计时与当前歌曲进度对齐时再从 0s 切入 BGM
    if (!resumeBgmStarted && sim.prepLeft <= sim.song) {
      sound.resumeBgm(Math.max(0, sim.song - sim.prepLeft));
      resumeBgmStarted = true;
    }

    const nextNum = Math.max(1, Math.ceil(sim.prepLeft));
    if (countdownNum.value !== nextNum) {
      countdownNum.value = nextNum;
      punchZoom(sim.camera, 0.22);
      sim.fx.beatPulse = 0.55;
    }
    if (sim.prepLeft <= 0) finishResumePhase();
  }

  function updatePlayStep(): void {
    const lv = sim.level;
    if (!lv) return;
    const dt = STEP;
    const b = sim.bird;
    sim.time += dt;

    // TAS 纠错：每到拍点替玩家补漏一次，不改变无 TAS 时的立即扇翅逻辑。
    if (sim.assist) {
      let guard = 0;
      while (
        sim.nextBeat < lv.beats.length &&
        lv.beats[sim.nextBeat].t <= sim.song + 1e-9 &&
        guard++ < 4
      ) {
        beginFlap();
        hitBeat(sim.nextBeat, 0);
        if (sim.mode !== 'play') return;
      }
    }

    b.vy = Math.min(b.vy + lv.gravity * dt, MAXFALL);
    b.y += b.vy * dt;
    sim.song += dt;
    const song = sim.song;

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

    if (b.y + R_H >= sim.camY + GROUND_TOP) {
      die('ground');
      return;
    }

    for (const pipe of lv.pipes) {
      if (pipe.clearFlash && pipe.clearFlash > 0) {
        pipe.clearFlash = Math.max(0, pipe.clearFlash - dt * 2.8);
      }
      if (!pipeOverlap(pipe, song)) continue;
      if (b.y - HR_H < pipe.gapTop || b.y + HR_H > pipe.gapBottom) {
        die('pipe');
        return;
      }
    }

    // 计分按通过的管数，和拍点分开。
    const birdXPx = width * BIRD_X_W;
    const pipeHalfPx = (height * PIPE_W_H) / 2;
    const birdRadPx = height * HR_H;
    for (const pipe of lv.pipes) {
      if (pipe.cleared) continue;
      const cx = birdXPx + SPEED_H * (pipe.t - song) * height;
      if (cx + pipeHalfPx < birdXPx - birdRadPx) {
        pipe.cleared = true;
        pipe.clearFlash = 1;
        sim.score += 1;
        score.value = sim.score;
        sound.play('score');

        // Pipe-clear camera & particle feedback
        const gapMidY = ((pipe.gapTop + pipe.gapBottom) * 0.5 - sim.camY) * height;
        spawnPipeClearBurst(sim.fx, birdXPx, gapMidY, height * R_H);
        punchZoom(sim.camera, 0.2);
        addTrauma(sim.camera, 0.14);

        if (!sim.golden && sim.score >= GOLDEN_SCORE_THRESHOLD) {
          sim.golden = true;
          showToast('彩蛋解锁 · 黄金小鸟');
          sound.play('egg');
          // Golden awakening epic visual beat!
          sim.fx.birdFreezeTimer = 0.055;
          sim.fx.impactFlashTimer = 0.12;
          const birdScreenY = (b.y - sim.camY) * height;
          spawnCelebrationBurst(sim.fx, birdXPx, birdScreenY, height * R_H);
          punchZoom(sim.camera, 0.55);
          addTrauma(sim.camera, 0.36);
          triggerChroma(sim.camera, 0.72);
          triggerFlash(sim.camera, 0.5, 'warning');
          spawnFloatingText(sim.fx, 'GOLDEN!', birdXPx, birdScreenY - height * R_H * 2.5, 'warning', 1.3);
        }
      }
    }

    if (!sim.assist) {
      const nb = lv.beats[sim.nextBeat];
      if (nb && song > nb.t + HIT_WINDOW) {
        die('miss');
        return;
      }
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
      sim.acc = Math.min(sim.acc + frameDt, 0.1);
      let guard = 0;
      while (sim.acc >= STEP && sim.mode === 'play' && guard++ < 24) {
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

    updateCamera(
      sim.camera,
      frameDt,
      birdScreenYNorm,
      sim.bird.vy,
      sim.fx.combo,
      isPlaying,
      reducedMotion,
    );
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
    );

    draw();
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
    if (sim.mode !== 'play' || !sim.level) return;
    if (sim.assist) {
      // TAS 纠错：手动只接受落在下一拍判定窗里的点击，拍外点击被忽略。
      const nb = sim.level.beats[sim.nextBeat];
      const absD = nb ? Math.abs(sim.song - nb.t) : Infinity;
      if (!nb || absD > HIT_WINDOW) return;
      beginFlap();
      addClick(origin);
      sound.play('flap');
      hitBeat(sim.nextBeat, absD);
      return;
    }
    beginFlap();
    addClick(origin);
    sound.play('flap');
    judgeTap();
  }

  function handleStagePointerDown(e: PointerEvent): void {
    if (settingsOpen.value) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button') || target?.closest('[data-settings-panel]')) return;
    e.preventDefault();
    if (sim.mode === 'ready') {
      startGame();
    } else if (sim.mode === 'play') {
      const stageEl = stageRef.value;
      if (!stageEl) return;
      const rect = stageEl.getBoundingClientRect();
      doFlap({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    } else if (sim.mode === 'paused') {
      resumeGame();
    }
  }

  function handleStartButtonClick(): void {
    if (sim.mode === 'ready' || sim.mode === 'over') startGame();
    else if (sim.mode === 'paused') resumeGame();
  }

  function toggleTas(): void {
    assist.value = !assist.value;
    sim.assist = assist.value;
    storage.set('tas', assist.value ? '1' : '0');
    if (sim.mode === 'play') {
      showToast(assist.value ? 'TAS 纠错已开启' : 'TAS 纠错已关闭');
    }
  }

  function toggleSound(): void {
    muted.value = !muted.value;
    sound.setMuted(muted.value);
    storage.set('mute', muted.value ? '1' : '0');
    if (!muted.value) sound.play('flap');
  }

  function adjustLag(kind: 'input' | 'audio', delta: number): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    if (kind === 'input') {
      inputLagMs.value = clamp(inputLagMs.value + delta, INPUT_LAG_MIN, INPUT_LAG_MAX);
      sim.inputLagMs = inputLagMs.value;
      storage.set('inputLagMs', inputLagMs.value);
    } else {
      audioLagMs.value = clamp(audioLagMs.value + delta, AUDIO_LAG_MIN, AUDIO_LAG_MAX);
      sim.audioLagMs = audioLagMs.value;
      storage.set('audioLagMs', audioLagMs.value);
    }
  }

  function handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Escape') {
      if (settingsOpen.value) {
        e.preventDefault();
        closeSettings();
        return;
      }
      if (sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume') {
        e.preventDefault();
        if (!e.repeat) togglePause();
        return;
      }
    }
    if (settingsOpen.value) return;
    if (e.code === 'KeyP' && (sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume')) {
      e.preventDefault();
      if (!e.repeat) togglePause();
      return;
    }
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      if (e.repeat) return;
      if (sim.mode === 'ready') startGame();
      else if (sim.mode === 'play') doFlap(null);
      else if (sim.mode === 'paused') resumeGame();
      else if (sim.mode === 'over') startGame();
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

    ctx = canvasEl.getContext('2d');
    hostColors = readThemeColors();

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

    // Restore persisted custom beatmap & preset selection if available
    const savedCustom = storage.get('customBeatmap', '');
    if (savedCustom) {
      const parsed = parseBeatmapJson(savedCustom);
      if (parsed.ok) {
        customBeatmap.value = parsed.beatmap;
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

    sim.level = buildLevel(sim.inputLagMs, sim.audioLagMs, activeBeatmap.value);
    sim.score = 0;
    score.value = 0;
    syncThemeColors(0, false);
    showOverlay('Flying Birds', readyTip(), '开始游戏');

    fitCanvas();
    resizeObserver = new ResizeObserver(fitCanvas);
    resizeObserver.observe(stageEl);

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!document.hidden) startLoop();
  });

  onUnmounted(() => {
    stopLoop();
    sound.stopBgm();
    if (customAudioObjectUrl) {
      URL.revokeObjectURL(customAudioObjectUrl);
      customAudioObjectUrl = null;
    }
    window.clearTimeout(toastTimer);
    window.clearTimeout(bloomTimer);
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
    assist,
    inputLagMs,
    audioLagMs,
    hudVisible,
    offsetsVisible,
    countdownNum,
    countdownVisible,
    toastText,
    toastVisible,
    bloomActive,
    bloomKey,
    overlay,
    settingsOpen,
    selectedTheme,
    activePresetId,
    customBeatmap,
    customAudioName,
    activeTrackInfo,
    handleStagePointerDown,
    handleStartButtonClick,
    toggleTas,
    toggleSound,
    togglePause,
    restartGame,
    adjustLag,
    resetLags,
    openSettings,
    closeSettings,
    selectTheme,
    selectPreset,
    importBeatmapText,
    importAudioFile,
    clearCustomAudio,
  };
}
