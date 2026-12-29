import type { HitSoundId, SfxKind } from './types';

export interface SoundEngine {
  isMuted(): boolean;
  setMuted(value: boolean): void;
  setBgmVolume(vol: number): void;
  setSfxVolume(vol: number): void;
  setPlaybackRate(rate: number): void;
  setSmartLoudness(enabled: boolean): void;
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

const PRESET_REF_RMS: Record<HitSoundId, number> = {
  kick: 0.105,
  clap: 0.095,
  snare: 0.1,
  woodblock: 0.11,
  hat: 0.085,
  bell: 0.08,
};

export function createSoundEngine(
  initialMuted: boolean,
  initialBgmVol = 1,
  initialSfxVol = 1,
  initialSmartLoudness = true,
): SoundEngine {
  let muted = initialMuted;
  let bgmVolume = clamp01(initialBgmVol);
  let sfxVolume = clamp01(initialSfxVol);
  let playbackRate = 1;
  let smartLoudness = initialSmartLoudness;
  let ac: AudioContext | null = null;
  let noiseBuf: AudioBuffer | null = null;

  // Fallback HTMLAudioElement path (used if Web Audio buffer is still decoding or fetch fails)
  let bgmEl: HTMLAudioElement | null = null;
  let bgmUrl = '';

  // Low-latency Web Audio BGM path (shares the exact same AudioContext clock as SFX!)
  const bufferCache = new Map<string, AudioBuffer>();
  const decodingUrls = new Set<string>();
  let bgmGain: GainNode | null = null;
  let masterLimiter: DynamicsCompressorNode | null = null;
  let bgmSource: AudioBufferSourceNode | null = null;
  let bgmPlayingWebAudio = false;
  let bgmStartCtxTime = 0;
  let bgmStartOffsetSec = 0;
  let bgmPausedOffsetSec = 0;
  let smoothedBgmRms: number | null = null;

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

  function ensureMasterOutput(ctx: AudioContext): AudioNode {
    if (!masterLimiter || masterLimiter.context !== ctx) {
      masterLimiter = ctx.createDynamicsCompressor();
      masterLimiter.threshold.value = -3;
      masterLimiter.knee.value = 6;
      masterLimiter.ratio.value = 6;
      masterLimiter.attack.value = 0.002;
      masterLimiter.release.value = 0.08;
      masterLimiter.connect(ctx.destination);
    }
    return masterLimiter;
  }

  function ensureBgmGain(ctx: AudioContext): GainNode {
    if (!bgmGain || bgmGain.context !== ctx) {
      bgmGain = ctx.createGain();
      bgmGain.connect(ensureMasterOutput(ctx));
    }
    bgmGain.gain.cancelScheduledValues(ctx.currentTime);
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
    smoothedBgmRms = null;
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

  function computeWindowRms(buf: AudioBuffer, startSec: number, endSec: number): number {
    const sr = buf.sampleRate;
    if (
      !Number.isFinite(sr) ||
      sr <= 0 ||
      buf.numberOfChannels <= 0 ||
      !Number.isFinite(startSec) ||
      !Number.isFinite(endSec)
    ) {
      return 0;
    }
    const totalSamples =
      Number.isFinite(buf.length) && buf.length > 0
        ? buf.length
        : Math.floor(buf.duration * sr);
    const start = Math.max(0, Math.floor(startSec * sr));
    const end = Math.min(totalSamples, Math.ceil(endSec * sr));
    if (end <= start) return 0;
    const step = Math.max(1, Math.floor(sr / 4000));
    let sumSquares = 0;
    let count = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const data = buf.getChannelData(ch);
      const channelEnd = Math.min(end, data.length);
      for (let i = start; i < channelEnd; i += step) {
        const sample = data[i];
        sumSquares += sample * sample;
        count += 1;
      }
    }
    return count > 0 ? Math.sqrt(sumSquares / count) : 0;
  }

  function measureBgmBeatRms(): number | null {
    if (bgmPlayingWebAudio) {
      const buf = bufferCache.get(bgmUrl);
      const cur = getWebAudioCurrentSec();
      if (buf && cur !== null) {
        const beatRms = computeWindowRms(buf, cur - 0.045, cur + 0.065);
        const ctxRms = computeWindowRms(buf, cur - 0.25, cur + 0.05);
        const rawRms = (0.65 * beatRms + 0.35 * ctxRms) * bgmVolume;
        const prev = smoothedBgmRms;
        if (prev === null) {
          smoothedBgmRms = rawRms;
        } else if (rawRms > prev) {
          smoothedBgmRms = 0.65 * rawRms + 0.35 * prev;
        } else {
          smoothedBgmRms = 0.35 * rawRms + 0.65 * prev;
        }
        return smoothedBgmRms;
      }
    }
    if (bgmEl && !bgmEl.paused && !bgmEl.ended) {
      return 0.18 * bgmVolume;
    }
    return null;
  }

  function computeHitGainScale(sound: HitSoundId): number {
    if (!smartLoudness) return 1;
    const bgmRms = measureBgmBeatRms();
    if (bgmRms === null) return 1;
    const targetRms = bgmRms * 1.55;
    const scale = targetRms / PRESET_REF_RMS[sound];
    return Math.max(0.75, Math.min(3.2, scale));
  }

  function triggerBgmMicroDuck(ctx: AudioContext, baseTime: number): void {
    if (
      !smartLoudness ||
      muted ||
      !bgmPlayingWebAudio ||
      !bgmGain ||
      bgmVolume <= 0.05 ||
      sfxVolume <= 0.05
    ) {
      return;
    }
    const gain = bgmGain.gain;
    const now = ctx.currentTime;
    const t = Math.max(baseTime, now);
    const current = Math.max(0.0001, gain.value);
    gain.cancelScheduledValues(baseTime);
    gain.setValueAtTime(current, t);
    gain.linearRampToValueAtTime(Math.max(0.0001, bgmVolume * 0.79), t + 0.004);
    gain.exponentialRampToValueAtTime(Math.max(0.0001, bgmVolume), t + 0.069);
  }

  function startWebAudioBgm(buf: AudioBuffer, offsetSec: number): boolean {
    smoothedBgmRms = null;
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
    gainScale = 1,
  ): void {
    if (muted || sfxVolume <= 0) return;
    const scaledVol = Math.min(1.0, vol * sfxVolume * gainScale);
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
      gain.connect(ensureMasterOutput(ctx));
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
    gainScale = 1,
  ): void {
    if (muted || sfxVolume <= 0) return;
    const scaledVol = Math.min(1.0, vol * sfxVolume * gainScale);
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
      gain.connect(ensureMasterOutput(ctx));
      src.start(t);
      src.stop(t + dur + 0.02);
    } catch {
      // Ignore audio errors
    }
  }

  function playHitPreset(sound: HitSoundId): void {
    const ctx = ensureContext();
    const baseTime = ctx ? ctx.currentTime : undefined;
    const gainScale = computeHitGainScale(sound);
    switch (sound) {
      case 'kick':
        // Unified single-transient kick: low body + tight mid-low beater click on the exact same timestamp
        tone('sine', 160, 48, 0.1, 0.16, 0, baseTime, gainScale);
        tone('triangle', 520, 140, 0.016, 0.045, 0, baseTime, gainScale);
        break;
      case 'clap':
        noiseBurst('bandpass', 1550, 1.4, 0.065, 0.13, 0, baseTime, gainScale);
        noiseBurst('bandpass', 2100, 1.8, 0.075, 0.09, 0.004, baseTime, gainScale);
        tone('triangle', 920, 480, 0.03, 0.04, 0, baseTime, gainScale);
        break;
      case 'snare':
        tone('triangle', 230, 125, 0.075, 0.11, 0, baseTime, gainScale);
        noiseBurst('highpass', 1800, 0.9, 0.09, 0.11, 0, baseTime, gainScale);
        break;
      case 'woodblock':
        tone('triangle', 980, 760, 0.055, 0.12, 0, baseTime, gainScale);
        tone('sine', 1560, 1320, 0.04, 0.06, 0, baseTime, gainScale);
        break;
      case 'hat':
        noiseBurst('highpass', 6500, 1.1, 0.05, 0.11, 0, baseTime, gainScale);
        tone('square', 4200, 3400, 0.022, 0.02, 0, baseTime, gainScale);
        break;
      case 'bell':
        tone('sine', 1046.5, 1046.5, 0.18, 0.08, 0, baseTime, gainScale);
        tone('sine', 2093, 2093, 0.14, 0.045, 0, baseTime, gainScale);
        tone('triangle', 3136, 3136, 0.08, 0.02, 0, baseTime, gainScale);
        break;
    }
    if (ctx && baseTime !== undefined) {
      triggerBgmMicroDuck(ctx, baseTime);
    }
  }

  return {
    isMuted: () => muted,
    setMuted(value: boolean) {
      muted = value;
      if (bgmEl) bgmEl.muted = muted;
      if (bgmGain && ac) {
        bgmGain.gain.cancelScheduledValues(ac.currentTime);
        bgmGain.gain.setValueAtTime(muted ? 0 : bgmVolume, ac.currentTime);
      }
    },
    setBgmVolume(vol: number) {
      bgmVolume = clamp01(vol);
      if (bgmEl) bgmEl.volume = bgmVolume;
      if (bgmGain && ac) {
        bgmGain.gain.cancelScheduledValues(ac.currentTime);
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
    setSmartLoudness(enabled: boolean) {
      smartLoudness = enabled;
      if (!enabled && bgmGain && ac) {
        bgmGain.gain.cancelScheduledValues(ac.currentTime);
        bgmGain.gain.setValueAtTime(muted ? 0 : bgmVolume, ac.currentTime);
      }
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
      smoothedBgmRms = null;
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
      smoothedBgmRms = null;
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
