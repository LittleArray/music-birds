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
  /**
   * Returns the current authoritative BGM playback position in song seconds,
   * or null if no BGM is actively playing.
   */
  getBgmTime(): number | null;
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

  // Fallback HTMLAudioElement path (used if Web Audio buffer is still decoding or fetch fails)
  let bgmEl: HTMLAudioElement | null = null;
  let bgmUrl = '';

  // Low-latency Web Audio BGM path (shares the exact same AudioContext clock as SFX!)
  const bufferCache = new Map<string, AudioBuffer>();
  const decodingUrls = new Set<string>();
  let bgmGain: GainNode | null = null;
  let bgmSource: AudioBufferSourceNode | null = null;
  let bgmPlayingWebAudio = false;
  let bgmStartCtxTime = 0;
  let bgmStartOffsetSec = 0;
  let bgmPausedOffsetSec = 0;

  function ensureContext(): AudioContext | null {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ac) {
      try {
        ac = new AudioCtx({ latencyHint: 'interactive' });
      } catch {
        ac = new AudioCtx();
      }
    }
    if (ac.state === 'suspended') {
      void ac.resume();
    }
    return ac;
  }

  function ensureBgmGain(ctx: AudioContext): GainNode {
    if (!bgmGain || bgmGain.context !== ctx) {
      bgmGain = ctx.createGain();
      bgmGain.connect(ctx.destination);
    }
    bgmGain.gain.setValueAtTime(muted ? 0 : bgmVolume, ctx.currentTime);
    return bgmGain;
  }

  function applyPlaybackRate(el: HTMLAudioElement): void {
    el.playbackRate = playbackRate;
    (el as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch = false;
  }

  function applyBgmElSettings(el: HTMLAudioElement): void {
    el.muted = muted;
    el.volume = bgmVolume;
    applyPlaybackRate(el);
  }

  function ensureBgmEl(url?: string): HTMLAudioElement | null {
    if (!url) return null;
    if (!bgmEl || bgmUrl !== url) {
      if (bgmEl) {
        bgmEl.pause();
      }
      bgmEl = new Audio(url);
      bgmEl.preload = 'auto';
      applyBgmElSettings(bgmEl);
      bgmUrl = url;
    }
    return bgmEl;
  }

  function preloadWebAudioBuffer(url: string): void {
    if (!url || bufferCache.has(url) || decodingUrls.has(url)) return;
    const ctx = ensureContext();
    if (!ctx) return;
    decodingUrls.add(url);
    void fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        bufferCache.set(url, decoded);
      })
      .catch(() => {
        // Silently fall back to HTMLAudioElement if fetch/decode fails
      })
      .finally(() => {
        decodingUrls.delete(url);
      });
  }

  function stopWebAudioBgm(): void {
    if (bgmSource) {
      try {
        bgmSource.onended = null;
        bgmSource.stop();
        bgmSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      bgmSource = null;
    }
    bgmPlayingWebAudio = false;
  }

  function getWebAudioCurrentSec(): number | null {
    if (!bgmPlayingWebAudio || !ac) return null;
    const elapsed = Math.max(0, ac.currentTime - bgmStartCtxTime);
    return bgmStartOffsetSec + elapsed * playbackRate;
  }

  function startWebAudioBgm(buf: AudioBuffer, offsetSec: number): boolean {
    const ctx = ensureContext();
    if (!ctx) return false;
    stopWebAudioBgm();
    if (bgmEl) bgmEl.pause();

    const safeOffset = Math.max(0, offsetSec);
    if (safeOffset >= buf.duration) {
      bgmPausedOffsetSec = buf.duration;
      return true;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
    src.connect(ensureBgmGain(ctx));

    const startAt = ctx.currentTime;
    src.start(startAt, safeOffset);
    src.onended = () => {
      if (bgmSource === src) {
        bgmPlayingWebAudio = false;
        bgmSource = null;
      }
    };

    bgmSource = src;
    bgmStartCtxTime = startAt;
    bgmStartOffsetSec = safeOffset;
    bgmPausedOffsetSec = safeOffset;
    bgmPlayingWebAudio = true;
    return true;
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
    baseTime?: number,
  ): void {
    if (muted || sfxVolume <= 0) return;
    const scaledVol = vol * sfxVolume;
    if (scaledVol <= 0.0001) return;
    try {
      const ctx = ensureContext();
      if (!ctx) return;
      const t = (baseTime ?? ctx.currentTime) + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f1, t);
      if (f2 && f2 !== f1) {
        osc.frequency.exponentialRampToValueAtTime(f2, t + dur);
      }
      gain.gain.setValueAtTime(0.0001, t);
      // Fast 2ms attack for crisp, zero-mush transient response
      gain.gain.exponentialRampToValueAtTime(scaledVol, t + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.025);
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
    baseTime?: number,
  ): void {
    if (muted || sfxVolume <= 0) return;
    const scaledVol = vol * sfxVolume;
    if (scaledVol <= 0.0001) return;
    try {
      const ctx = ensureContext();
      if (!ctx) return;
      const t = (baseTime ?? ctx.currentTime) + delay;
      const src = ctx.createBufferSource();
      src.buffer = ensureNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, t);
      filter.Q.setValueAtTime(q, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(scaledVol, t + 0.002);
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
    const ctx = ensureContext();
    const baseTime = ctx ? ctx.currentTime : undefined;
    switch (sound) {
      case 'kick':
        // Unified single-transient kick: low body + tight mid-low beater click on the exact same timestamp
        tone('sine', 160, 48, 0.1, 0.16, 0, baseTime);
        tone('triangle', 520, 140, 0.016, 0.045, 0, baseTime);
        break;
      case 'clap':
        noiseBurst('bandpass', 1550, 1.4, 0.065, 0.13, 0, baseTime);
        noiseBurst('bandpass', 2100, 1.8, 0.075, 0.09, 0.004, baseTime);
        tone('triangle', 920, 480, 0.03, 0.04, 0, baseTime);
        break;
      case 'snare':
        tone('triangle', 230, 125, 0.075, 0.11, 0, baseTime);
        noiseBurst('highpass', 1800, 0.9, 0.09, 0.11, 0, baseTime);
        break;
      case 'woodblock':
        tone('triangle', 980, 760, 0.055, 0.12, 0, baseTime);
        tone('sine', 1560, 1320, 0.04, 0.06, 0, baseTime);
        break;
      case 'hat':
        noiseBurst('highpass', 6500, 1.1, 0.05, 0.11, 0, baseTime);
        tone('square', 4200, 3400, 0.022, 0.02, 0, baseTime);
        break;
      case 'bell':
        tone('sine', 1046.5, 1046.5, 0.18, 0.08, 0, baseTime);
        tone('sine', 2093, 2093, 0.14, 0.045, 0, baseTime);
        tone('triangle', 3136, 3136, 0.08, 0.02, 0, baseTime);
        break;
    }
  }

  return {
    isMuted: () => muted,
    setMuted(value: boolean) {
      muted = value;
      if (bgmEl) bgmEl.muted = muted;
      if (bgmGain && ac) {
        bgmGain.gain.setValueAtTime(muted ? 0 : bgmVolume, ac.currentTime);
      }
    },
    setBgmVolume(vol: number) {
      bgmVolume = clamp01(vol);
      if (bgmEl) bgmEl.volume = bgmVolume;
      if (bgmGain && ac) {
        bgmGain.gain.setValueAtTime(muted ? 0 : bgmVolume, ac.currentTime);
      }
    },
    setSfxVolume(vol: number) {
      sfxVolume = clamp01(vol);
    },
    setPlaybackRate(rate: number) {
      const nextRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      // Preserve Web Audio song position across playbackRate changes
      if (bgmPlayingWebAudio && ac && bgmSource) {
        const cur = getWebAudioCurrentSec();
        if (cur !== null) {
          bgmStartOffsetSec = cur;
          bgmStartCtxTime = ac.currentTime;
        }
        bgmSource.playbackRate.setValueAtTime(nextRate, ac.currentTime);
      }
      playbackRate = nextRate;
      if (bgmEl) applyPlaybackRate(bgmEl);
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
      if (!url) {
        stopWebAudioBgm();
        if (bgmEl) bgmEl.pause();
        bgmUrl = '';
        return;
      }
      const el = ensureBgmEl(url);
      if (el) {
        applyBgmElSettings(el);
        el.load();
      }
      preloadWebAudioBuffer(url);
    },
    startBgm(offsetSec = 0) {
      if (!bgmUrl) return;
      const buf = bufferCache.get(bgmUrl);
      if (buf && startWebAudioBgm(buf, offsetSec)) {
        return;
      }
      if (!bgmEl) return;
      stopWebAudioBgm();
      applyBgmElSettings(bgmEl);
      try {
        bgmEl.currentTime = Math.max(0, offsetSec);
      } catch {
        // Ignore seek error before metadata loads
      }
      void bgmEl.play().catch(() => {});
    },
    pauseBgm() {
      if (bgmPlayingWebAudio) {
        const cur = getWebAudioCurrentSec();
        if (cur !== null) bgmPausedOffsetSec = cur;
        stopWebAudioBgm();
      }
      if (bgmEl) bgmEl.pause();
    },
    resumeBgm(offsetSec?: number) {
      if (!bgmUrl) return;
      const target =
        typeof offsetSec === 'number' && Number.isFinite(offsetSec)
          ? Math.max(0, offsetSec)
          : bgmPausedOffsetSec;
      const buf = bufferCache.get(bgmUrl);
      if (buf && startWebAudioBgm(buf, target)) {
        return;
      }
      if (!bgmEl) return;
      stopWebAudioBgm();
      applyBgmElSettings(bgmEl);
      if (typeof offsetSec === 'number' && Number.isFinite(offsetSec)) {
        try {
          bgmEl.currentTime = Math.max(0, offsetSec);
        } catch {
          // Ignore seek error
        }
      }
      void bgmEl.play().catch(() => {});
    },
    stopBgm() {
      stopWebAudioBgm();
      bgmPausedOffsetSec = 0;
      if (!bgmEl) return;
      bgmEl.pause();
      try {
        bgmEl.currentTime = 0;
      } catch {
        // Ignore reset error
      }
    },
    getBgmTime(): number | null {
      const waTime = getWebAudioCurrentSec();
      if (waTime !== null) return waTime;
      if (bgmEl && !bgmEl.paused && !bgmEl.ended && bgmEl.readyState >= 2) {
        return bgmEl.currentTime;
      }
      return null;
    },
  };
}
