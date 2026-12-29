<script setup lang="ts">
import { ref } from 'vue';
import BloomEffect from './components/BloomEffect.vue';
import CountdownOverlay from './components/CountdownOverlay.vue';
import GameHud from './components/GameHud.vue';
import GameOverlay from './components/GameOverlay.vue';
import SettingsModal from './components/SettingsModal.vue';
import ToastBanner from './components/ToastBanner.vue';
import TopControls from './components/TopControls.vue';
import { useFlyingBirds } from './composables/useFlyingBirds';
import { useI18n } from './i18n';

const { t } = useI18n();

const stageRef = ref<HTMLElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const settingsRef = ref<InstanceType<typeof SettingsModal> | null>(null);

const {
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
  driftCompensation,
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
  toggleDriftCompensation,
  selectPreset,
  importBeatmapText,
  importAudioFile,
  clearCustomAudio,
  replaceTrackBeatmap,
  replaceTrackAudio,
  resetTrackCustomization,
  togglePreviewTrack,
} = useFlyingBirds(stageRef, canvasRef);

function handleImportBeatmap(rawText: string, fallbackTitle?: string): void {
  const res = importBeatmapText(rawText, fallbackTitle);
  if (!res.ok && res.error) {
    settingsRef.value?.setError(res.error);
  } else {
    settingsRef.value?.clearError();
  }
}

function handleReplaceTrackBeatmap(
  trackId: string,
  rawText: string,
  fallbackTitle?: string,
): void {
  const res = replaceTrackBeatmap(trackId, rawText, fallbackTitle);
  if (!res.ok && res.error) {
    settingsRef.value?.setTrackError(res.error);
  } else {
    settingsRef.value?.clearTrackError();
  }
}
</script>

<template>
  <div ref="stageRef" class="stage" @pointerdown="handleStagePointerDown">
    <canvas ref="canvasRef" role="img" :aria-label="t('app.canvasAria')" />

    <GameHud
      :visible="hudVisible"
      :title="activeTrackInfo.rawTitle"
      :score="score"
      :combo="combo"
      :best="bestHud"
      :accuracy="accuracy"
      :progress="progress"
      :song-sec="songSec"
      :total-sec="totalSec"
      :speed="speed"
      :recent-deltas="recentHitDeltas"
    />

    <TopControls
      :mode="mode"
      :assist="assist"
      :auto-play="autoPlay"
      @toggle-tas="toggleTas"
      @toggle-auto-play="toggleAutoPlay"
      @toggle-pause="togglePause"
      @open-settings="openSettings"
    />

    <GameOverlay
      :mode="mode"
      :overlay="overlay"
      :lock-sec="overlayLockSec"
      :best="best"
      :track-label="activeTrackInfo.title"
      :results="results"
      :checkpoint-label="checkpointLabel"
      :record="trackRecord"
      :offset-ms="inputOffsetMs"
      @start="handleStartButtonClick"
      @continue="continueFromCheckpoint"
      @restart="restartGame"
      @open-settings="openSettings"
      @apply-offset="applySuggestedOffset"
    />

    <CountdownOverlay :visible="countdownVisible" :count="countdownNum" />

    <ToastBanner :visible="toastVisible" :text="toastText" />

    <SettingsModal
      ref="settingsRef"
      :open="settingsOpen"
      :muted="muted"
      :bgm-volume="bgmVolume"
      :sfx-volume="sfxVolume"
      :default-fov="defaultFov"
      :hit-sound="hitSound"
      :assist="assist"
      :auto-play="autoPlay"
      :offset-ms="offsetMs"
      :input-offset-ms="inputOffsetMs"
      :judge-mode="judgeMode"
      :speed="speed"
      :selected-theme="selectedTheme"
      :scene-fx-enabled="sceneFxEnabled"
      :smart-loudness="smartLoudness"
      :drift-compensation="driftCompensation"
      :active-preset-id="activePresetId"
      :custom-beatmap="customBeatmap"
      :custom-audio-name="customAudioName"
      :track-list="trackList"
      :previewing-track-id="previewingTrackId"
      :track-info="activeTrackInfo"
      @close="closeSettings"
      @toggle-sound="toggleSound"
      @set-bgm-volume="setBgmVolume"
      @set-sfx-volume="setSfxVolume"
      @set-default-fov="setDefaultFov"
      @set-hit-sound="setHitSound"
      @preview-sfx="previewHitSound()"
      @toggle-tas="toggleTas"
      @toggle-auto-play="toggleAutoPlay"
      @adjust-offset="adjustOffset"
      @set-offset="setOffsetMs"
      @adjust-input-offset="adjustInputOffset"
      @set-input-offset="setInputOffsetMs"
      @reset-offset="resetOffset"
      @set-judge-mode="setJudgeMode"
      @set-speed="setSpeed"
      @select-theme="selectTheme"
      @toggle-scene-fx="toggleSceneFx"
      @toggle-smart-loudness="toggleSmartLoudness"
      @toggle-drift-compensation="toggleDriftCompensation"
      @select-preset="selectPreset"
      @import-beatmap="handleImportBeatmap"
      @import-audio="importAudioFile"
      @clear-audio="clearCustomAudio"
      @replace-track-beatmap="handleReplaceTrackBeatmap"
      @replace-track-audio="replaceTrackAudio"
      @reset-track="resetTrackCustomization"
      @toggle-preview="togglePreviewTrack"
    />
  </div>

  <BloomEffect :active="bloomActive" :pulse-key="bloomKey" />
</template>

<style scoped>
.stage {
  position: relative;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  background: var(--dsh-surface, #fff);
  overflow: hidden;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  cursor: pointer;
}

canvas {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
