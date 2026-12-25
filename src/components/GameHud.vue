<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  visible: boolean;
  title?: string;
  score: number;
  combo: number;
  best: number;
  accuracy: number;
  progress: number;
  songSec: number;
  totalSec: number;
  speed: number;
}>();

function formatMinSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem < 10 ? '0' : ''}${rem}s`;
}

const timeLabel = computed(() =>
  props.totalSec > 0
    ? `${formatMinSec(props.songSec)} / ${formatMinSec(props.totalSec)}`
    : formatMinSec(props.songSec),
);
</script>

<template>
  <div class="hud" :class="{ hide: !visible }">
    <div class="progress-track">
      <div class="progress-fill" :style="{ width: `${Math.max(0, Math.min(100, progress))}%` }" />
    </div>
    <div class="score-wrap">
      <div v-if="title" class="track-title" :title="title">{{ title }}</div>
      <div :key="score" class="score" :class="{ pop: score > 0 }">{{ score }}</div>
      <div class="besthud">已过管道 · 最高 {{ best }}</div>
      <div class="meta-line">
        <span>{{ timeLabel }}</span>
        <span>·</span>
        <span>精准度 {{ accuracy.toFixed(2) }}%</span>
        <span>·</span>
        <span>{{ progress }}%</span>
        <span v-if="speed !== 1" class="speed-badge">×{{ speed }}</span>
      </div>
      <div v-if="combo >= 2" :key="combo" class="combo">{{ combo }} COMBO</div>
    </div>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  transition: opacity 0.15s;
}

.hud.hide {
  opacity: 0;
}

.progress-track {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: color-mix(in srgb, var(--dsh-text, #111) 10%, transparent);
}

.progress-fill {
  height: 100%;
  background: var(--dsh-accent, #2f6fed);
  transition: width 0.14s ease-out;
}

.score-wrap {
  position: absolute;
  top: 12px;
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.track-title {
  max-width: min(60vw, 360px);
  margin-bottom: 4px;
  padding: 2px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-surface, #fff) 72%, transparent);
  color: var(--dsh-text-2, #555);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.score {
  display: inline-block;
  font: 700 44px / 1 var(--dsh-mono, ui-monospace, monospace);
  letter-spacing: -0.03em;
  color: var(--dsh-text, #111);
  -webkit-text-stroke: 2px var(--dsh-surface, #fff);
  paint-order: stroke fill;
}

.score.pop {
  animation: score-pop 0.24s cubic-bezier(0.22, 1.4, 0.36, 1);
}

.besthud {
  margin-top: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsh-text-2, #555);
}

.meta-line {
  margin-top: 4px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: 600 12px / 1.3 var(--dsh-mono, ui-monospace, monospace);
  color: var(--dsh-text-2, #555);
}

.speed-badge {
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-warning, #e59a24) 18%, transparent);
  color: var(--dsh-warning, #e59a24);
  font-weight: 800;
}

.combo {
  display: inline-block;
  margin-top: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 14%, transparent);
  color: var(--dsh-accent, #2f6fed);
  font: 800 12px / 1.4 var(--dsh-mono, ui-monospace, monospace);
  letter-spacing: 0.06em;
  animation: combo-bounce 0.2s cubic-bezier(0.22, 1.5, 0.36, 1);
}

@keyframes score-pop {
  0% {
    transform: scale(1.32);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes combo-bounce {
  0% {
    transform: scale(1.25) translateY(-2px);
  }
  100% {
    transform: scale(1) translateY(0);
  }
}
</style>
