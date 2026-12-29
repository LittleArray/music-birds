import type { Ref } from 'vue';
import type { SoundEngine } from '../../game/audio';
import {
  addTrauma,
  evaluateScriptedCamera,
  punchZoom,
  triggerChroma,
  triggerFlash,
  updateCamera,
} from '../../game/camera';
import {
  BIRD_X_W,
  GROUND_TILE_H,
  GROUND_TOP,
  HIT_WINDOW,
  HR_H,
  MAXFALL,
  PIPE_W_H,
  R_H,
  SNAP_TAU,
  SPEED_H,
  STEP,
} from '../../game/constants';
import { spawnPipeClearBurst, updateEffects } from '../../game/effects';
import { findFirstPipeIndex, pathYAt } from '../../game/level';
import { clamp } from '../../game/storage';
import type {
  DeathReason,
  HitSoundId,
  HitSoundPreference,
  SimulationState,
} from '../../game/types';
import {
  checkPipeColliderHit,
  syncSceneEffects,
  updateAltitude,
  updateClicks,
  updateClouds,
  updateParts,
} from './physics';
import type { GameRuntime } from './useGameInput';

export interface GameLoopDeps {
  sim: SimulationState;
  runtime: GameRuntime;
  sound: SoundEngine;
  hitSound: Ref<HitSoundPreference>;
  sceneFxEnabled: Ref<boolean>;
  countdownNum: Ref<number>;
  songSec: Ref<number>;
  addClick: (origin: { x: number; y: number } | null) => void;
  hitBeat: (i: number, deltaSec?: number, isAuto?: boolean, breakCombo?: boolean) => void;
  skipMissedBeats: (judgeT: number) => boolean;
  refreshScoreAndGolden: () => void;
  die: (reason?: DeathReason) => void;
  beginPlayPhase: () => void;
  finishResumePhase: (overshootSec?: number) => void;
  syncThemeColors: (songTime: number, applyScripted: boolean) => void;
  draw: () => void;
}

export function createGameLoop(deps: GameLoopDeps) {
  const {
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
  } = deps;

  let rafId = 0;
  let lastFrameTime = 0;

  function updatePrep(dt: number): void {
    if (!sim.level) return;
    const { width, height } = runtime;
    sim.time += dt;
    sim.prepLeft -= dt;
    sim.bird.x = width * BIRD_X_W;
    sim.bird.y = sim.level.yStart;
    sim.bird.vy = sim.level.vyStart;
    sim.bird.rot = 0;
    sim.bird.wing += dt * 9;
    updateClouds(sim, width, dt, 1);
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
    updateClouds(sim, runtime.width, dt, 0.5);

    const targetBgm = Math.max(0, sim.song + sim.offsetMs / 1000);
    const bgmT = runtime.resumeBgmStarted ? sound.getBgmTime() : null;
    if (bgmT !== null) {
      // 倒计时直接锁定权威音频时钟，消除暂停/继续时的帧抖动与累积偏移
      sim.prepLeft = (targetBgm - bgmT) / sim.speed;
    } else {
      sim.prepLeft -= dt;
    }

    // 若暂停点在歌曲前 3 秒内，等到剩余倒计时（按倍速换算）与当前歌曲进度对齐时再从 0s 切入 BGM
    if (!runtime.resumeBgmStarted && sim.prepLeft * sim.speed <= targetBgm) {
      sound.resumeBgm(Math.max(0, targetBgm - sim.prepLeft * sim.speed));
      runtime.resumeBgmStarted = true;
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
    const { width, height } = runtime;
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
        runtime.nextAutoAudioBeat < lv.beats.length &&
        lv.beats[runtime.nextAutoAudioBeat].t <= audioBgmClock + 1e-9 &&
        aGuard++ < 4
      ) {
        const ab = lv.beats[runtime.nextAutoAudioBeat];
        const activeHitSound: HitSoundId =
          hitSound.value === 'auto' ? (ab.sound ?? 'kick') : hitSound.value;
        sound.playHit(activeHitSound, true);
        runtime.nextAutoAudioBeat += 1;
      }
    }

    // 消费预输入缓冲：当校准后判定时钟进入目标拍的 [-HIT_WINDOW] 窗口时自动落拍并播放音效
    if (!sim.autoPlay && runtime.pendingPreInput) {
      const nowMs = performance.now();
      const nb = lv.beats[sim.nextBeat];
      if (
        !nb ||
        nowMs > runtime.pendingPreInput.expiresAtMs ||
        (runtime.pendingPreInput.beatIdx >= 0 && runtime.pendingPreInput.beatIdx !== sim.nextBeat)
      ) {
        runtime.pendingPreInput = null;
      } else if (judgeSong >= nb.t - HIT_WINDOW) {
        const buffered = runtime.pendingPreInput;
        runtime.pendingPreInput = null;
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

    if (
      !runtime.introFreeControl &&
      sim.nextBeat === 0 &&
      lv.introLaunchT > 1e-6 &&
      sim.song < lv.introLaunchT - 1e-12
    ) {
      // 长前奏阶段在玩家尚未操作前保持水平巡航；一旦玩家主动扇翅立即交还全部操控权
      b.vy = 0;
      b.y = lv.yStart;
    } else {
      if (
        !runtime.introFreeControl &&
        sim.nextBeat === 0 &&
        lv.introLaunchT > 1e-6 &&
        sim.song - dt < lv.introLaunchT - 1e-12 &&
        sim.song >= lv.introLaunchT - 1e-12
      ) {
        b.vy = lv.flap;
        b.wing = 0;
      }
      b.vy = Math.min(b.vy + lv.gravity * dt, MAXFALL);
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
    if (!runtime.reducedMotion && lv.events.length) {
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

    // 管道碰撞（精确圆形小鸟 vs 上下管道矩形碰撞体）与通过检测合并为单次局部遍历，二分定位起始管道
    const birdXPx = width * BIRD_X_W;
    const pipeHalfPx = (height * PIPE_W_H) / 2;
    const birdRadPx = height * HR_H;
    const speedPx = SPEED_H * height;
    const pipeHalfW = PIPE_W_H / 2;
    const overlapHalfT = (pipeHalfW + HR_H) / SPEED_H;
    const firstPipe = findFirstPipeIndex(lv.pipes, song - overlapHalfT - 1.2);
    for (let i = firstPipe; i < lv.pipes.length; i++) {
      const pipe = lv.pipes[i];
      const dtPipe = pipe.t - song;
      if (dtPipe > overlapHalfT + 0.25) break;
      if (pipe.clearFlash && pipe.clearFlash > 0) {
        pipe.clearFlash = Math.max(0, pipe.clearFlash - dt * 2.8);
      }
      if (!invincible && Math.abs(dtPipe) < overlapHalfT && checkPipeColliderHit(b.y, dtPipe, pipe)) {
        die('pipe');
        return;
      }
      if (!pipe.cleared && dtPipe < 0) {
        const cx = birdXPx + speedPx * dtPipe;
        if (cx + pipeHalfPx < birdXPx - birdRadPx) {
          pipe.cleared = true;
          pipe.clearFlash = 1;
          runtime.clearedPipeCount += 1;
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
    updateClouds(sim, width, dt, 1);
    updateClicks(sim, dt);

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
    updateParts(sim, dt);
  }

  function updateAmbient(dt: number): void {
    const { width, height } = runtime;
    sim.time += dt;
    updateClicks(sim, dt);
    sim.shake = Math.max(0, sim.shake - dt * 2.2);

    if (sim.mode === 'ready') {
      sim.ground = (sim.ground + height * 0.15 * dt) % (height * GROUND_TILE_H);
      updateClouds(sim, width, dt, 1);
      const b = sim.bird;
      b.x = width * BIRD_X_W;
      b.y = 0.45 + Math.sin(sim.time * 2.4) * 0.025;
      b.rot = Math.sin(sim.time * 2.4) * 0.08;
      b.wing += dt * 9;
    } else if (sim.mode === 'over') {
      updateClouds(sim, width, dt, 0.3);
      updateParts(sim, dt);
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

    updateAltitude(sim, frameDt);

    const { width, height, reducedMotion } = runtime;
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
    syncSceneEffects(sim, sim.song, hasScriptedTimeline, sceneFxEnabled.value, reducedMotion);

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

  return {
    startLoop,
    stopLoop,
  };
}
