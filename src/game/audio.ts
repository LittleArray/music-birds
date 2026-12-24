import type { SfxKind } from './types';

export interface SoundEngine {
  isMuted(): boolean;
  setMuted(value: boolean): void;
  unlock(): void;
  play(kind: SfxKind): void;
  prepareBgm(url?: string): void;
  startBgm(offsetSec?: number): void;
  pauseBgm(): void;
  resumeBgm(offsetSec?: number): void;
  stopBgm(): void;
}

export function createSoundEngine(initialMuted: boolean): SoundEngine {
  let muted = initialMuted;
  let ac: AudioContext | null = null;
  let bgm: HTMLAudioElement | null = null;
  let bgmUrl = '';

  function ensureContext(): AudioContext | null {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ac) ac = new AudioCtx();
    if (ac.state === 'suspended') {
      void ac.resume();
    }
    return ac;
  }

  function tone(
    type: OscillatorType,
    f1: number,
    f2: number,
    dur: number,
    vol: number,
    delay = 0,
  ): void {
    if (muted) return;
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
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    } catch {
      // Ignore audio errors when blocked by autoplay policy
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
      bgm.muted = muted;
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
    unlock() {
      if (muted) return;
      try {
        ensureContext();
      } catch {
        // Ignore unlock errors
      }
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
      }
    },
    prepareBgm(url?: string) {
      const el = ensureBgm(url);
      if (el) {
        el.muted = muted;
        el.load();
      }
    },
    startBgm(offsetSec = 0) {
      if (!bgm) return;
      bgm.muted = muted;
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
      bgm.muted = muted;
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
