import { ref, type Ref } from 'vue';
import type { SoundEngine } from '../../game/audio';
import {
  INPUT_OFFSET_MAX_MS,
  INPUT_OFFSET_MIN_MS,
  OFFSET_MAX_MS,
  OFFSET_MIN_MS,
  SPEED_OPTIONS,
  VALID_HIT_SOUND_IDS,
} from '../../game/constants';
import { clamp, storage } from '../../game/storage';
import { VALID_THEME_IDS } from '../../game/themes';
import { t } from '../../i18n';
import type {
  HitSoundId,
  HitSoundPreference,
  JudgeMode,
  OverlayState,
  SimulationState,
  ThemeId,
} from '../../game/types';

function readStoredVolume(key: string, fallback: number): number {
  const raw = storage.get(key, '');
  if (raw === '') return fallback;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? clamp(n, 0, 100) : fallback;
}

function readInitialAudioOffset(): number {
  const saved = storage.get('offsetMs', '');
  if (saved !== '') {
    const n = parseInt(saved, 10);
    if (Number.isFinite(n)) return clamp(n, OFFSET_MIN_MS, OFFSET_MAX_MS);
  }
  const oldAu = parseInt(storage.get('audioLagMs', '0'), 10) || 0;
  return clamp(oldAu, OFFSET_MIN_MS, OFFSET_MAX_MS);
}

function readInitialInputOffset(): number {
  const saved = storage.get('inputOffsetMs', '');
  if (saved !== '') {
    const n = parseInt(saved, 10);
    if (Number.isFinite(n)) return clamp(n, INPUT_OFFSET_MIN_MS, INPUT_OFFSET_MAX_MS);
  }
  const oldIn = parseInt(storage.get('inputLagMs', '0'), 10) || 0;
  return clamp(oldIn, INPUT_OFFSET_MIN_MS, INPUT_OFFSET_MAX_MS);
}

export function createInitialSettingsRefs() {
  const muted = ref(storage.get('mute', '0') === '1');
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
  const savedTheme = storage.get('theme', 'auto');
  const selectedTheme = ref<'auto' | ThemeId>(
    savedTheme === 'auto' || VALID_THEME_IDS.has(savedTheme)
      ? (savedTheme as 'auto' | ThemeId)
      : 'auto',
  );
  const sceneFxEnabled = ref<boolean>(storage.get('sceneFx', '1') !== '0');
  const smartLoudness = ref<boolean>(storage.get('smartLoudness', '1') !== '0');
  const driftCompensation = ref<boolean>(storage.get('driftCompensation', '1') !== '0');

  return {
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
  };
}

export type SettingsRefs = ReturnType<typeof createInitialSettingsRefs>;

export interface GameSettingsActionsDeps {
  refs: SettingsRefs;
  sim: SimulationState;
  sound: SoundEngine;
  settingsOpen: Ref<boolean>;
  overlay: OverlayState;
  readyTip: () => string;
  showToast: (text: string) => void;
  syncPreviewAudioState: () => void;
  onVisualSettingChanged: () => void;
}

export function createGameSettingsActions(deps: GameSettingsActionsDeps) {
  const {
    refs,
    sim,
    sound,
    settingsOpen,
    overlay,
    readyTip,
    showToast,
    syncPreviewAudioState,
    onVisualSettingChanged,
  } = deps;

  function toggleSceneFx(): void {
    refs.sceneFxEnabled.value = !refs.sceneFxEnabled.value;
    storage.set('sceneFx', refs.sceneFxEnabled.value ? '1' : '0');
    onVisualSettingChanged();
  }

  function toggleSmartLoudness(): void {
    refs.smartLoudness.value = !refs.smartLoudness.value;
    storage.set('smartLoudness', refs.smartLoudness.value ? '1' : '0');
    sound.setSmartLoudness(refs.smartLoudness.value);
  }

  function toggleDriftCompensation(): void {
    refs.driftCompensation.value = !refs.driftCompensation.value;
    sim.driftCompensation = refs.driftCompensation.value;
    storage.set('driftCompensation', refs.driftCompensation.value ? '1' : '0');
  }

  function setDefaultFov(fov: number): void {
    const v = clamp(Math.round(fov), 70, 160);
    refs.defaultFov.value = v;
    storage.set('defaultFov', v);
    sim.camera.baseFov = v;
  }

  function selectTheme(id: 'auto' | ThemeId): void {
    refs.selectedTheme.value = id;
    storage.set('theme', id);
    onVisualSettingChanged();
  }

  function setJudgeMode(nextMode: JudgeMode): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    refs.judgeMode.value = nextMode;
    sim.judgeMode = nextMode;
    storage.set('judgeMode', nextMode);
    if (sim.mode === 'ready') {
      overlay.tip = readyTip();
    }
  }

  function setSpeed(nextSpeed: number): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    if (!(SPEED_OPTIONS as readonly number[]).includes(nextSpeed)) return;
    refs.speed.value = nextSpeed;
    sim.speed = nextSpeed;
    storage.set('speed', nextSpeed);
    sound.setPlaybackRate(nextSpeed);
  }

  function toggleTas(): void {
    refs.assist.value = !refs.assist.value;
    sim.assist = refs.assist.value;
    if (refs.assist.value && refs.autoPlay.value) {
      refs.autoPlay.value = false;
      sim.autoPlay = false;
      storage.set('autoPlay', '0');
    }
    if (
      refs.assist.value &&
      (sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume')
    ) {
      sim.usedAssist = true;
    }
    storage.set('tas', refs.assist.value ? '1' : '0');
    showToast(refs.assist.value ? t('toast.tasOn') : t('toast.tasOff'));
  }

  function toggleAutoPlay(): void {
    refs.autoPlay.value = !refs.autoPlay.value;
    sim.autoPlay = refs.autoPlay.value;
    if (refs.autoPlay.value && refs.assist.value) {
      refs.assist.value = false;
      sim.assist = false;
      storage.set('tas', '0');
    }
    if (
      refs.autoPlay.value &&
      (sim.mode === 'play' || sim.mode === 'paused' || sim.mode === 'resume')
    ) {
      sim.usedAuto = true;
    }
    storage.set('autoPlay', refs.autoPlay.value ? '1' : '0');
    showToast(refs.autoPlay.value ? t('toast.autoOn') : t('toast.autoOff'));
  }

  function previewHitSound(id?: HitSoundId): void {
    sound.unlock();
    const target: HitSoundId =
      id ?? (refs.hitSound.value === 'auto' ? 'kick' : refs.hitSound.value);
    sound.playHit(target, false);
  }

  function toggleSound(): void {
    refs.muted.value = !refs.muted.value;
    sound.setMuted(refs.muted.value);
    syncPreviewAudioState();
    storage.set('mute', refs.muted.value ? '1' : '0');
    if (!refs.muted.value) previewHitSound();
  }

  function setBgmVolume(vol: number): void {
    const v = clamp(Math.round(vol), 0, 100);
    refs.bgmVolume.value = v;
    storage.set('bgmVolume', v);
    sound.setBgmVolume(v / 100);
    syncPreviewAudioState();
  }

  function setSfxVolume(vol: number): void {
    const v = clamp(Math.round(vol), 0, 100);
    refs.sfxVolume.value = v;
    storage.set('sfxVolume', v);
    sound.setSfxVolume(v / 100);
  }

  function setHitSound(pref: HitSoundPreference): void {
    refs.hitSound.value = pref;
    storage.set('hitSound', pref);
    previewHitSound(pref === 'auto' ? 'kick' : pref);
  }

  function setOffsetMs(nextMs: number): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    const clamped = clamp(Math.round(nextMs), OFFSET_MIN_MS, OFFSET_MAX_MS);
    refs.offsetMs.value = clamped;
    sim.offsetMs = clamped;
    storage.set('offsetMs', clamped);
  }

  function adjustOffset(delta: number): void {
    setOffsetMs(refs.offsetMs.value + delta);
  }

  function setInputOffsetMs(nextMs: number): void {
    if (sim.mode !== 'ready' && sim.mode !== 'over' && !settingsOpen.value) return;
    const clamped = clamp(Math.round(nextMs), INPUT_OFFSET_MIN_MS, INPUT_OFFSET_MAX_MS);
    refs.inputOffsetMs.value = clamped;
    sim.inputOffsetMs = clamped;
    storage.set('inputOffsetMs', clamped);
  }

  function adjustInputOffset(delta: number): void {
    setInputOffsetMs(refs.inputOffsetMs.value + delta);
  }

  function resetOffset(): void {
    setOffsetMs(0);
    setInputOffsetMs(0);
  }

  function applySuggestedOffset(deltaMs: number): void {
    const rawNext = refs.inputOffsetMs.value + deltaMs;
    const snapped = Math.round(rawNext / 5) * 5;
    const clamped = clamp(snapped, INPUT_OFFSET_MIN_MS, INPUT_OFFSET_MAX_MS);
    refs.inputOffsetMs.value = clamped;
    sim.inputOffsetMs = clamped;
    storage.set('inputOffsetMs', clamped);
    const sign = clamped > 0 ? '+' : '';
    showToast(t('toast.inputOffset', { val: `${sign}${clamped}` }));
  }

  return {
    toggleSceneFx,
    toggleSmartLoudness,
    toggleDriftCompensation,
    setDefaultFov,
    selectTheme,
    setJudgeMode,
    setSpeed,
    toggleTas,
    toggleAutoPlay,
    toggleSound,
    setBgmVolume,
    setSfxVolume,
    previewHitSound,
    setHitSound,
    setOffsetMs,
    adjustOffset,
    setInputOffsetMs,
    adjustInputOffset,
    resetOffset,
    applySuggestedOffset,
  };
}
