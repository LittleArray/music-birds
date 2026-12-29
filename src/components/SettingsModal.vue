<script setup lang="ts">
import { ref } from 'vue';
import type {
  Beatmap,
  HitSoundPreference,
  JudgeMode,
  ThemeId,
  TrackListItem,
} from '../game/types';
import OffsetControls from './OffsetControls.vue';
import SettingsPlayTab from './settings/SettingsPlayTab.vue';
import SettingsTracksTab from './settings/SettingsTracksTab.vue';
import { useI18n } from '../i18n';

const { t } = useI18n();

defineProps<{
  open: boolean;
  muted: boolean;
  bgmVolume: number;
  sfxVolume: number;
  defaultFov: number;
  hitSound: HitSoundPreference;
  assist: boolean;
  autoPlay: boolean;
  offsetMs: number;
  inputOffsetMs: number;
  judgeMode: JudgeMode;
  speed: number;
  selectedTheme: 'auto' | ThemeId;
  sceneFxEnabled: boolean;
  smartLoudness: boolean;
  driftCompensation: boolean;
  activePresetId: string;
  customBeatmap: Beatmap | null;
  customAudioName: string;
  trackList: TrackListItem[];
  previewingTrackId: string | null;
  trackInfo: {
    title: string;
    bpm?: number;
    beatCount: number;
    hasAudio: boolean;
    audioLabel: string;
  };
}>();

const emit = defineEmits<{
  close: [];
  toggleSound: [];
  setBgmVolume: [vol: number];
  setSfxVolume: [vol: number];
  setDefaultFov: [fov: number];
  setHitSound: [pref: HitSoundPreference];
  previewSfx: [];
  toggleTas: [];
  toggleAutoPlay: [];
  adjustOffset: [delta: number];
  setOffset: [value: number];
  adjustInputOffset: [delta: number];
  setInputOffset: [value: number];
  resetOffset: [];
  setJudgeMode: [mode: JudgeMode];
  setSpeed: [speed: number];
  selectTheme: [themeId: 'auto' | ThemeId];
  toggleSceneFx: [];
  toggleSmartLoudness: [];
  toggleDriftCompensation: [];
  selectPreset: [presetId: string];
  importBeatmap: [rawText: string, fallbackTitle?: string];
  importAudio: [file: File];
  clearAudio: [];
  replaceTrackBeatmap: [trackId: string, rawText: string, fallbackTitle?: string];
  replaceTrackAudio: [trackId: string, file: File];
  resetTrack: [trackId: string];
  togglePreview: [trackId: string];
}>();

const activeTab = ref<'tracks' | 'play' | 'calib'>('tracks');
const errorMsg = ref('');
const trackErrorMsg = ref('');

defineExpose({
  setError(msg: string) {
    errorMsg.value = msg;
  },
  clearError() {
    errorMsg.value = '';
  },
  setTrackError(msg: string) {
    trackErrorMsg.value = msg;
  },
  clearTrackError() {
    trackErrorMsg.value = '';
  },
});
</script>

<template>
  <div
    v-if="open"
    class="settings-backdrop"
    data-settings-panel
    role="dialog"
    aria-modal="true"
    :aria-label="t('settings.dialogAria')"
  >
    <div class="settings-sheet">
      <header class="settings-header">
        <h2>{{ t('settings.title') }}</h2>
        <div class="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="{ active: activeTab === 'tracks' }"
            :aria-selected="activeTab === 'tracks'"
            @click="activeTab = 'tracks'"
          >
            {{ t('settings.tabTracks') }}
          </button>
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="{ active: activeTab === 'play' }"
            :aria-selected="activeTab === 'play'"
            @click="activeTab = 'play'"
          >
            {{ t('settings.tabPlay') }}
          </button>
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="{ active: activeTab === 'calib' }"
            :aria-selected="activeTab === 'calib'"
            @click="activeTab = 'calib'"
          >
            {{ t('settings.tabCalib') }}
          </button>
        </div>
        <button class="close-btn" type="button" :aria-label="t('settings.closeAria')" @click="emit('close')">
          ✕
        </button>
      </header>

      <div class="settings-body">
        <SettingsTracksTab
          v-if="activeTab === 'tracks'"
          :active-preset-id="activePresetId"
          :custom-beatmap="customBeatmap"
          :custom-audio-name="customAudioName"
          :track-list="trackList"
          :previewing-track-id="previewingTrackId"
          :track-info="trackInfo"
          v-model:error-msg="errorMsg"
          v-model:track-error-msg="trackErrorMsg"
          @select-preset="(id) => emit('selectPreset', id)"
          @import-beatmap="(raw, title) => emit('importBeatmap', raw, title)"
          @import-audio="(file) => emit('importAudio', file)"
          @clear-audio="emit('clearAudio')"
          @replace-track-beatmap="(id, raw, title) => emit('replaceTrackBeatmap', id, raw, title)"
          @replace-track-audio="(id, file) => emit('replaceTrackAudio', id, file)"
          @reset-track="(id) => emit('resetTrack', id)"
          @toggle-preview="(id) => emit('togglePreview', id)"
        />

        <SettingsPlayTab
          v-else-if="activeTab === 'play'"
          :muted="muted"
          :bgm-volume="bgmVolume"
          :sfx-volume="sfxVolume"
          :default-fov="defaultFov"
          :hit-sound="hitSound"
          :assist="assist"
          :auto-play="autoPlay"
          :judge-mode="judgeMode"
          :speed="speed"
          :selected-theme="selectedTheme"
          :scene-fx-enabled="sceneFxEnabled"
          :smart-loudness="smartLoudness"
          :drift-compensation="driftCompensation"
          @toggle-sound="emit('toggleSound')"
          @set-bgm-volume="(v) => emit('setBgmVolume', v)"
          @set-sfx-volume="(v) => emit('setSfxVolume', v)"
          @set-default-fov="(f) => emit('setDefaultFov', f)"
          @set-hit-sound="(p) => emit('setHitSound', p)"
          @preview-sfx="emit('previewSfx')"
          @toggle-tas="emit('toggleTas')"
          @toggle-auto-play="emit('toggleAutoPlay')"
          @set-judge-mode="(m) => emit('setJudgeMode', m)"
          @set-speed="(s) => emit('setSpeed', s)"
          @select-theme="(t) => emit('selectTheme', t)"
          @toggle-scene-fx="emit('toggleSceneFx')"
          @toggle-smart-loudness="emit('toggleSmartLoudness')"
          @toggle-drift-compensation="emit('toggleDriftCompensation')"
        />

        <section v-else class="card">
          <div class="section-head">
            <span class="section-title">{{ t('settings.offsetSection') }}</span>
            <button class="link-btn" type="button" @click="emit('resetOffset')">
              {{ t('settings.offsetZero') }}
            </button>
          </div>
          <OffsetControls
            :offset-ms="offsetMs"
            :input-offset-ms="inputOffsetMs"
            @adjust="(delta) => emit('adjustOffset', delta)"
            @set-offset="(val) => emit('setOffset', val)"
            @adjust-input="(delta) => emit('adjustInputOffset', delta)"
            @set-input-offset="(val) => emit('setInputOffset', val)"
            @beat-tick="emit('previewSfx')"
          />
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: color-mix(in srgb, var(--dsh-text, #111) 36%, transparent);
  backdrop-filter: blur(6px);
  cursor: default;
}

.settings-sheet {
  width: min(100%, 480px);
  min-height: min(62dvh, 460px);
  max-height: min(88dvh, 720px);
  display: flex;
  flex-direction: column;
  background: var(--dsh-surface, #fff);
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: calc(var(--dsh-radius, 12px) + 4px);
  box-shadow: 0 22px 54px color-mix(in srgb, var(--dsh-text, #111) 24%, transparent);
  overflow: hidden;
  animation: sheet-in 0.22s cubic-bezier(0.22, 1.2, 0.36, 1);
}

.settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--dsh-border, #e5e5e5);
}

.settings-header h2 {
  margin: 0;
  font-size: 16px;
  color: var(--dsh-text, #111);
}

.tab-bar {
  display: inline-flex;
  padding: 3px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-text, #111) 7%, transparent);
  gap: 2px;
}

.tab-btn {
  padding: 5px 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}

.tab-btn.active {
  background: var(--dsh-surface, #fff);
  color: var(--dsh-accent, #2f6fed);
  box-shadow: 0 1px 4px color-mix(in srgb, var(--dsh-text, #111) 12%, transparent);
}

.close-btn {
  width: 36px;
  height: 36px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: transparent;
  color: var(--dsh-text-2, #555);
  cursor: pointer;
  font-size: 15px;
}

.close-btn:hover {
  background: var(--dsh-bg, #f5f6f8);
}

.settings-body {
  padding: 14px 18px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  user-select: text;
  -webkit-user-select: text;
}

.card {
  padding: 12px 14px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: var(--dsh-radius, 12px);
  background: color-mix(in srgb, var(--dsh-bg, #f5f6f8) 45%, var(--dsh-surface, #fff));
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.section-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--dsh-text, #111);
}

.link-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--dsh-accent, #2f6fed);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

@keyframes sheet-in {
  0% {
    opacity: 0;
    transform: translateY(12px) scale(0.96);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
</style>
