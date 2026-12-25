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
  assist,
  inputLagMs,
  audioLagMs,
  hudVisible,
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
} = useFlyingBirds(stageRef, canvasRef);

function handleImportBeatmap(rawText: string, fallbackTitle?: string): void {
  const res = importBeatmapText(rawText, fallbackTitle);
  if (!res.ok && res.error) {
    settingsRef.value?.setError(res.error);
  } else {
    settingsRef.value?.clearError();
  }
}
</script>

<template>
  <div ref="stageRef" class="stage" @pointerdown="handleStagePointerDown">
    <canvas ref="canvasRef" role="img" aria-label="飞鸟越过管道的小游戏画面" />

    <GameHud :visible="hudVisible" :score="score" :combo="combo" :best="bestHud" />

    <TopControls
      :mode="mode"
      :assist="assist"
      @toggle-tas="toggleTas"
      @toggle-pause="togglePause"
      @open-settings="openSettings"
    />

    <GameOverlay
      :mode="mode"
      :overlay="overlay"
      :best="best"
      :track-label="`${activeTrackInfo.title} · ${activeTrackInfo.beatCount} 拍`"
      @start="handleStartButtonClick"
      @restart="restartGame"
      @open-settings="openSettings"
    />

    <CountdownOverlay :visible="countdownVisible" :count="countdownNum" />

    <ToastBanner :visible="toastVisible" :text="toastText" />

    <SettingsModal
      ref="settingsRef"
      :open="settingsOpen"
      :muted="muted"
      :assist="assist"
      :input-lag-ms="inputLagMs"
      :audio-lag-ms="audioLagMs"
      :selected-theme="selectedTheme"
      :active-preset-id="activePresetId"
      :custom-beatmap="customBeatmap"
      :custom-audio-name="customAudioName"
      :track-info="activeTrackInfo"
      @close="closeSettings"
      @toggle-sound="toggleSound"
      @toggle-tas="toggleTas"
      @adjust-lag="adjustLag"
      @reset-lags="resetLags"
      @select-theme="selectTheme"
      @select-preset="selectPreset"
      @import-beatmap="handleImportBeatmap"
      @import-audio="importAudioFile"
      @clear-audio="clearCustomAudio"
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
