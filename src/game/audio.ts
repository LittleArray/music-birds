import type { HitSoundId, SfxKind } from './types';

export interface SoundEngine {
  isMuted(): boolean;
  setMuted(value: boolean): void;
  setBgmVolume(vol: number): void;
  setSfxVolume(vol: number): void;
  setPlaybackRate(rate: number): void;
  unlock(): void;
  play(kind: SfxKind): void;
  playHit(sound: HitSoundId, perfect?: boolean): void;
  prepareBgm(url?: string): void;
  startBgm(offsetSec?: number): void;
  pauseBgm(): void;
  resumeBgm(offsetSec?: number): void;
  stopBgm(): void;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 1;
  return Math.max(0, Math.min(1, v));
}

export function createSoundEngine(
  initialMuted: boolean,
  initialBgmVol = 1,
  initialSfxVol = 1,
): SoundEngine {
  let muted = initialMuted;
  let bgmVolume = clamp01(initialBgmVol);
  let sfxVolume = clamp01(initialSfxVol);
  let playbackRate = 1;
  let ac: AudioContext | null = null;
  let noiseBuf: AudioBuffer | null = null;
  let bgm: HTMLAudioElement | null = null;
  let bgmUrl = '';

  function applyPlaybackRate(el: HTMLAudioElement): void {
    el.playbackRate = playbackRate;
    (el as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch = false;
  }

  function applyBgmAudioSettings(el: HTMLAudioElement): void {
    el.muted = muted;
    el.volume = bgmVolume;
    applyPlaybackRate(el);
  }

  function ensureContext(): AudioContext | null {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ac) ac = new AudioCtx();
    if (ac.state === 'suspended') {
      void ac.resume();
    }
    return ac;
  }

  function ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) {
      return noiseBuf;
    }
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuf = buf;
    return buf;
  }

  function tone(
    type: OscillatorType,
    f1: number,
    f2: number,
    dur: number,
    vol: number,
    delay = 0,
  ): void {
    if (muted || sfxVolume <= 0) return;
    const scaledVol = vol * sfxVolume;
    if (scaledVol <= 0.0001) return;
    try {
      const ctx = ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f1, t);
      if (f2 && f2 !== f1) {
        osc.frequency.exponentialRampToValueAtTime(f2, t + dur);
      }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(scaledVol, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    } catch {
      // Ignore audio errors when blocked by autoplay policy
    }
  }

  function noiseBurst(
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    dur: number,
    vol: number,
    delay = 0,
  ): void {
    if (muted || sfxVolume <= 0) return;
    const scaledVol = vol * sfxVolume;
    if (scaledVol <= 0.0001) return;
    try {
      const ctx = ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = ensureNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, t);
      filter.Q.setValueAtTime(q, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(scaledVol, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + dur + 0.02);
    } catch {
      // Ignore audio errors
    }
  }

  function playHitPreset(sound: HitSoundId): void {
    switch (sound) {
      case 'kick':
        tone('sine', 180, 52, 0.105, 0.14, 0);
        tone('square', 2200, 1750, 0.018, 0.025, 0);
        break;
      case 'clap':
        noiseBurst('bandpass', 1550, 1.4, 0.07, 0.12, 0);
        noiseBurst('bandpass', 2100, 1.8, 0.085, 0.1, 0.012);
        tone('triangle', 920, 480, 0.035, 0.04, 0);
        break;
      case 'snare':
        tone('triangle', 230, 125, 0.075, 0.11, 0);
        noiseBurst('highpass', 1800, 0.9, 0.09, 0.11, 0);
        break;
      case 'woodblock':
        tone('triangle', 980, 760, 0.055, 0.12, 0);
        tone('sine', 1560, 1320, 0.04, 0.06, 0);
        break;
      case 'hat':
        noiseBurst('highpass', 6500, 1.1, 0.05, 0.11, 0);
        tone('square', 4200, 3400, 0.022, 0.02, 0);
        break;
      case 'bell':
        tone('sine', 1046.5, 1046.5, 0.18, 0.08, 0);
        tone('sine', 2093, 2093, 0.14, 0.045, 0);
        tone('triangle', 3136, 3136, 0.08, 0.02, 0);
        break;
    }
  }

  function ensureBgm(url?: string): HTMLAudioElement | null {
    if (!url) return null;
    if (!bgm || bgmUrl !== url) {
      if (bgm) {
        bgm.pause();
      }
      bgm = new Audio(url);
      bgm.preload = 'auto';
      applyBgmAudioSettings(bgm);
      bgmUrl = url;
    }
    return bgm;
  }

  return {
    isMuted: () => muted,
    setMuted(value: boolean) {
      muted = value;
      if (bgm) bgm.muted = muted;
    },
    setBgmVolume(vol: number) {
      bgmVolume = clamp01(vol);
      if (bgm) bgm.volume = bgmVolume;
    },
    setSfxVolume(vol: number) {
      sfxVolume = clamp01(vol);
    },
    setPlaybackRate(rate: number) {
      playbackRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      if (bgm) applyPlaybackRate(bgm);
    },
    unlock() {
      if (muted) return;
      try {
        ensureContext();
      } catch {
        // Ignore unlock errors
      }
    },
    playHit(sound: HitSoundId) {
      playHitPreset(sound);
    },
    play(kind: SfxKind) {
      if (kind === 'flap') {
        tone('triangle', 420, 620, 0.08, 0.05, 0);
      } else if (kind === 'score') {
        tone('sine', 880, 1100, 0.09, 0.05, 0);
      } else if (kind === 'hit') {
        tone('sawtooth', 200, 60, 0.26, 0.06, 0);
        tone('triangle', 120, 50, 0.3, 0.05, 0.02);
      } else if (kind === 'egg') {
        [523, 659, 784, 1047].forEach((freq, idx) => {
          tone('sine', freq, freq, 0.12, 0.06, idx * 0.08);
        });
      } else if (kind === 'tick' || kind === 'tickPerfect') {
        playHitPreset('kick');
      } else if (kind === 'tooEarly') {
        tone('square', 300, 240, 0.05, 0.03, 0);
      } else if (kind === 'checkpoint') {
        [784, 988, 1175].forEach((freq, idx) => {
          tone('sine', freq, freq, 0.09, 0.06, idx * 0.06);
        });
      }
    },
    prepareBgm(url?: string) {
      const el = ensureBgm(url);
      if (el) {
        applyBgmAudioSettings(el);
        el.load();
      }
    },
    startBgm(offsetSec = 0) {
      if (!bgm) return;
      applyBgmAudioSettings(bgm);
      try {
        bgm.currentTime = Math.max(0, offsetSec);
      } catch {
        // Ignore seek error before metadata loads
      }
      void bgm.play().catch(() => {});
    },
    pauseBgm() {
      if (bgm) bgm.pause();
    },
    resumeBgm(offsetSec?: number) {
      if (!bgm) return;
      applyBgmAudioSettings(bgm);
      if (typeof offsetSec === 'number' && Number.isFinite(offsetSec)) {
        try {
          bgm.currentTime = Math.max(0, offsetSec);
        } catch {
          // Ignore seek error
        }
      }
      void bgm.play().catch(() => {});
    },
    stopBgm() {
      if (!bgm) return;
      bgm.pause();
      try {
        bgm.currentTime = 0;
      } catch {
        // Ignore reset error
      }
    },
  };
}
