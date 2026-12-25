<script setup lang="ts">
import { ref } from 'vue';
import BloomEffect from './components/BloomEffect.vue';
import CountdownOverlay from './components/CountdownOverlay.vue';
import GameHud from './components/GameHud.vue';
import GameOverlay from './components/GameOverlay.vue';
import ToastBanner from './components/ToastBanner.vue';
import TopControls from './components/TopControls.vue';
import { useFlyingBirds } from './composables/useFlyingBirds';

const stageRef = ref<HTMLElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);

const {
  score,
  combo,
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
} = useFlyingBirds(stageRef, canvasRef);
</script>

<template>
  <div ref="stageRef" class="stage" @pointerdown="handleStagePointerDown">
    <canvas ref="canvasRef" role="img" aria-label="飞鸟越过管道的小游戏画面" />

    <GameHud :visible="hudVisible" :score="score" :combo="combo" :best="bestHud" />

    <TopControls
      :muted="muted"
      :assist="assist"
      @toggle-sound="toggleSound"
      @toggle-tas="toggleTas"
    />

    <GameOverlay
      :overlay="overlay"
      :best="best"
      :offsets-visible="offsetsVisible"
      :input-lag-ms="inputLagMs"
      :audio-lag-ms="audioLagMs"
      @start="handleStartButtonClick"
      @adjust-lag="adjustLag"
    />

    <CountdownOverlay :visible="countdownVisible" :count="countdownNum" />

    <ToastBanner :visible="toastVisible" :text="toastText" />
  </div>

  <BloomEffect :active="bloomActive" :pulse-key="bloomKey" />
</template>

<style scoped>
.stage {
  position: relative;
  width: 100%;
  max-width: 520px;
  margin: 0 auto;
  aspect-ratio: 3 / 4;
  background: var(--dsh-surface, #fff);
  border-radius: var(--dsh-radius, 12px);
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
