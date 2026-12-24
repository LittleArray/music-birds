import { computed, onMounted, onUnmounted, reactive, ref, type Ref } from 'vue';
import { createSoundEngine } from '../game/audio';
import {
  AUDIO_LAG_MAX,
  AUDIO_LAG_MIN,
  BIRD_X_W,
  GOLDEN_SCORE_THRESHOLD,
  GROUND_TOP,
  HIT_WINDOW,
  HR_H,
  INPUT_LAG_MAX,
  INPUT_LAG_MIN,
  MAXFALL,
  PIPE_W_W,
  PREP_SECONDS,
  R_H,
  SPEED_W,
  STEP,
  WORLD_W,
} from '../game/constants';
import { buildLevel } from '../game/level';
import { drawGameFrame } from '../game/renderer';
import { clamp, storage } from '../game/storage';
import { observeHostTheme, readThemeColors } from '../game/theme';
import type {
  DeathReason,
  GameMode,
  OverlayState,
  Pipe,
  SimulationState,
  ThemeColors,
} from '../game/types';

export function useFlyingBirds(
  stageRef: Ref<HTMLElement | null>,
  canvasRef: Ref<HTMLCanvasElement | null>,
) {
  // ---------- reactive UI state ----------
  const mode = ref<GameMode>('ready');
  const score = ref(0);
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

  const overlay = reactive<OverlayState>({
    visible: true,
    title: 'Flying Birds',
    tip: '',
    buttonText: '开始游戏',
  });

  const bestHud = computed(() => Math.max(best.value, score.value));
  const hudVisible = computed(() => mode.value === 'play' || mode.value === 'paused');
  const offsetsVisible = computed(() => mode.value !== 'paused');

  // ---------- non-reactive simulation state ----------
  const sound = createSoundEngine(muted.value);
  let ctx: CanvasRenderingContext2D | null = null;
  let colors: ThemeColors = readThemeColors();
  let width = 0;
  let height = 0;
  let rafId = 0;
  let lastFrameTime = 0;
  let toastTimer = 0;
  let bloomTimer = 0;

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
    clicks: [],
    parts: [],
    clouds: [],
    bird: { x: 0, y: 0.45, vy: 0, rot: 0, wing: 0 },
    level: null,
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

  function buildAndUseLevel(): void {
    sim.level = buildLevel(sim.inputLagMs, sim.audioLagMs);
    sim.nextBeat = 0;
    sim.score = 0;
    score.value = 0;
  }

  // ---------- clouds & sizing ----------
  function makeClouds(): void {
    sim.clouds = [];
    for (let i = 0; i < 6; i++) {
      sim.clouds.push({
        x: Math.random() * width,
        y: 0.08 + Math.random() * 0.36,
        r: width * (0.045 + Math.random() * 0.05),
        v: width * (0.012 + Math.random() * 0.02),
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
        cl.r *= sx;
        cl.v *= sx;
      }
      for (const ck of sim.clicks) {
        ck.x *= sx;
        ck.y *= sy;
      }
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
    const cxw = BIRD_X_W + SPEED_W * (pipe.t - song);
    return Math.abs(BIRD_X_W - cxw) < PIPE_W_W / 2 + HR_H / WORLD_W;
  }

  function addClick(origin: { x: number; y: number } | null): void {
    const b = sim.bird;
    const x = origin && Number.isFinite(origin.x) ? origin.x : b.x;
    const y = origin && Number.isFinite(origin.y) ? origin.y : b.y * height;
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
  }

  function win(): void {
    if (sim.mode !== 'play' || !sim.level) return;
    setMode('over');
    sim.won = true;
    sim.acc = 0;
    sound.stopBgm();
    const record = updateBestRecord();
    sound.play('egg');
    showOverlay(
      '全曲通过',
      `整首 ${sim.level.N} 拍全部对上 · 本局 ${sim.score} 管${record ? ' · 新纪录' : ''}`,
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

  function hitBeat(i: number): void {
    if (sim.mode !== 'play' || !sim.level) return;
    if (i !== sim.nextBeat || i >= sim.level.beats.length) return;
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
    if (Math.abs(d) <= HIT_WINDOW) {
      hitBeat(sim.nextBeat);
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
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = 0;
    sim.bird.rot = 0;
    sim.bird.wing = 0;
    sound.startBgm(0);
  }

  function startGame(): void {
    buildAndUseLevel();
    if (!sim.level) return;
    setMode('prep');
    sim.prepLeft = PREP_SECONDS;
    sim.score = 0;
    score.value = 0;
    sim.golden = false;
    sim.won = false;
    sim.shake = 0;
    sim.song = 0;
    sim.acc = 0;
    sim.nextBeat = 0;
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = 0;
    sim.bird.rot = 0;
    sim.bird.wing = 0;
    sim.parts = [];
    sim.clicks = [];
    hideOverlay();
    toastVisible.value = false;
    sound.unlock();
    sound.prepareBgm(sim.level.audioUrl);
    countdownNum.value = PREP_SECONDS;
    countdownVisible.value = true;
    startLoop();
  }

  function pauseGame(): void {
    if (sim.mode !== 'play') return;
    setMode('paused');
    sound.pauseBgm();
    showOverlay('已暂停', '点按画面或按钮，继续飞', '继续');
  }

  function resumeGame(): void {
    if (sim.mode !== 'paused') return;
    setMode('play');
    hideOverlay();
    sound.resumeBgm(sim.song);
    startLoop();
  }

  // ---------- fixed-step & ambient updates ----------
  function updatePrep(dt: number): void {
    if (!sim.level) return;
    sim.time += dt;
    sim.prepLeft -= dt;
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = 0;
    sim.bird.rot = 0;
    sim.bird.wing += dt * 9;
    updateClouds(dt, 1);
    sim.ground = (sim.ground + width * 0.12 * dt) % (width * 0.14);

    const nextNum = Math.max(1, Math.ceil(sim.prepLeft));
    if (countdownNum.value !== nextNum) countdownNum.value = nextNum;
    if (sim.prepLeft <= 0) beginPlayPhase();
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
        hitBeat(sim.nextBeat);
        if (sim.mode !== 'play') return;
      }
    }

    b.vy = Math.min(b.vy + lv.gravity * dt, MAXFALL);
    b.y += b.vy * dt;
    if (b.y < R_H) {
      b.y = R_H;
      b.vy = Math.max(b.vy, 0);
    }
    sim.song += dt;
    const song = sim.song;

    if (b.y + R_H >= GROUND_TOP) {
      die('ground');
      return;
    }

    for (const pipe of lv.pipes) {
      if (!pipeOverlap(pipe, song)) continue;
      if (b.y - HR_H < pipe.gapTop || b.y + HR_H > pipe.gapBottom) {
        die('pipe');
        return;
      }
    }

    // 计分按通过的管数，和拍点分开。
    const birdXPx = width * BIRD_X_W;
    const pipeHalfPx = (width * PIPE_W_W) / 2;
    const birdRadPx = height * HR_H;
    for (const pipe of lv.pipes) {
      if (pipe.cleared) continue;
      const cx = (BIRD_X_W + SPEED_W * (pipe.t - song)) * width;
      if (cx + pipeHalfPx < birdXPx - birdRadPx) {
        pipe.cleared = true;
        sim.score += 1;
        score.value = sim.score;
        sound.play('score');
        if (!sim.golden && sim.score >= GOLDEN_SCORE_THRESHOLD) {
          sim.golden = true;
          showToast('彩蛋解锁 · 黄金小鸟');
          sound.play('egg');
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
    b.rot += (target - b.rot) * Math.min(1, dt * 12);
    b.wing += dt * 15;
    sim.ground = (sim.ground + SPEED_W * width * dt) % (width * 0.14);
    updateClouds(dt, 1);
    updateClicks(dt);

    if (sim.golden) {
      sim.eggSpawn -= dt;
      if (sim.eggSpawn <= 0) {
        sim.eggSpawn = 0.05;
        const r = height * R_H;
        sim.parts.push({
          x: b.x - r * 1.1,
          y: b.y * height + (Math.random() - 0.5) * r * 1.4,
          vx: -SPEED_W * width * 0.25,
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
      sim.ground = (sim.ground + width * 0.2 * dt) % (width * 0.14);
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
      if (!sim.won && b.y < GROUND_TOP - R_H) {
        b.vy = Math.min(b.vy + (sim.level ? sim.level.gravity : 2) * dt, MAXFALL);
        b.y = Math.min(b.y + b.vy * dt, GROUND_TOP - R_H);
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

    if (sim.mode === 'play') {
      sim.acc = Math.min(sim.acc + frameDt, 0.1);
      let guard = 0;
      while (sim.acc >= STEP && sim.mode === 'play' && guard++ < 24) {
        updatePlayStep();
        sim.acc -= STEP;
      }
    } else if (sim.mode === 'prep') {
      updatePrep(frameDt);
    } else {
      updateAmbient(frameDt);
    }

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
      if (!nb || Math.abs(sim.song - nb.t) > HIT_WINDOW) return;
      beginFlap();
      addClick(origin);
      sound.play('flap');
      hitBeat(sim.nextBeat);
      return;
    }
    beginFlap();
    addClick(origin);
    sound.play('flap');
    judgeTap();
  }

  function handleStagePointerDown(e: PointerEvent): void {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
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
    if (sim.mode !== 'ready' && sim.mode !== 'over') return;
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
      if (sim.mode === 'play') pauseGame();
      stopLoop();
    } else if (sim.mode !== 'paused') {
      startLoop();
    }
  }

  // ---------- lifecycle ----------
  let resizeObserver: ResizeObserver | null = null;
  let stopThemeObserver: (() => void) | null = null;

  onMounted(() => {
    const canvasEl = canvasRef.value;
    const stageEl = stageRef.value;
    if (!canvasEl || !stageEl) return;

    ctx = canvasEl.getContext('2d');
    colors = readThemeColors();

    stopThemeObserver = observeHostTheme(() => {
      colors = readThemeColors();
      draw();
    });

    sim.level = buildLevel(sim.inputLagMs, sim.audioLagMs);
    sim.score = 0;
    score.value = 0;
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
    window.clearTimeout(toastTimer);
    window.clearTimeout(bloomTimer);
    resizeObserver?.disconnect();
    stopThemeObserver?.();
    window.removeEventListener('keydown', handleKeyDown);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  });

  return {
    mode,
    score,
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
    handleStagePointerDown,
    handleStartButtonClick,
    toggleTas,
    toggleSound,
    adjustLag,
  };
}
