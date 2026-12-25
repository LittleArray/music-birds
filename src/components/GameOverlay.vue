<script setup lang="ts">
import type { OverlayState } from '../game/types';
import OffsetControls from './OffsetControls.vue';

defineProps<{
  overlay: OverlayState;
  best: number;
  offsetsVisible: boolean;
  inputLagMs: number;
  audioLagMs: number;
}>();

const emit = defineEmits<{
  start: [];
  adjustLag: [kind: 'input' | 'audio', delta: number];
}>();
</script>

<template>
  <div class="overlay" :class="{ show: overlay.visible }">
    <div class="panel">
      <h1>{{ overlay.title }}</h1>
      <p>{{ overlay.tip }}</p>
      <div class="best">
        最高分<b>{{ best }}</b>
      </div>
      <button class="start" type="button" @click.stop="emit('start')">
        {{ overlay.buttonText }}
      </button>
      <OffsetControls
        v-show="offsetsVisible"
        :input-lag-ms="inputLagMs"
        :audio-lag-ms="audioLagMs"
        @adjust="(kind, delta) => emit('adjustLag', kind, delta)"
      />
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: var(--dsh-bg, #f5f6f8);
  background: color-mix(in srgb, var(--dsh-bg, #f5f6f8) 40%, transparent);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.18s;
}

.overlay.show {
  opacity: 1;
  pointer-events: auto;
}

.panel {
  width: min(84%, 264px);
  padding: 18px 18px 16px;
  text-align: center;
  background: var(--dsh-surface, #fff);
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: calc(var(--dsh-radius, 12px) + 4px);
  box-shadow: 0 14px 34px color-mix(in srgb, var(--dsh-text, #111) 16%, transparent);
  transform: translateY(14px) scale(0.94);
  transition: transform 0.24s cubic-bezier(0.22, 1.25, 0.36, 1);
}

.overlay.show .panel {
  transform: translateY(0) scale(1);
}

.panel h1 {
  margin: 0 0 6px;
  font-size: 23px;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--dsh-text, #111);
}

.panel p {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--dsh-text-2, #555);
}

.panel .best {
  margin: 12px 0 14px;
  font-size: 12px;
  color: var(--dsh-text-3, #888);
}

.panel .best b {
  margin-left: 4px;
  font-size: 16px;
  color: var(--dsh-text, #111);
  font-variant-numeric: tabular-nums;
}

.start {
  width: 100%;
  min-height: 44px;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  background: var(--dsh-accent, #2f6fed);
  color: var(--dsh-on-accent, #fff);
  font: 600 15px var(--dsh-font, system-ui, sans-serif);
}

.start:active {
  transform: scale(0.98);
}
</style>
