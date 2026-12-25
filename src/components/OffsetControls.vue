<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { OFFSET_MAX_MS, OFFSET_MIN_MS, OFFSET_STEP_MS } from '../game/constants';

const props = defineProps<{
  offsetMs: number;
}>();

const emit = defineEmits<{
  adjust: [delta: number];
  setOffset: [value: number];
  beatTick: [];
}>();

const formattedOffset = computed(
  () => `${props.offsetMs > 0 ? '+' : ''}${props.offsetMs} ms`,
);

// ---------- 120 BPM 实时听拍校准 ----------
const BEAT_MS = 500;
const calibrating = ref(false);
const pulseOn = ref(false);
const samples = ref<number[]>([]);
const lastDelta = ref<number | null>(null);

let startTime = 0;
let nextBeatIdx = 0;
let timerId = 0;
let pulseTimer = 0;

const avgSampleMs = computed(() => {
  if (!samples.value.length) return null;
  const sum = samples.value.reduce((a, b) => a + b, 0);
  return Math.round(sum / samples.value.length);
});

const suggestedOffsetMs = computed(() => {
  if (avgSampleMs.value === null) return null;
  const snapped = Math.round(avgSampleMs.value / OFFSET_STEP_MS) * OFFSET_STEP_MS;
  return Math.max(OFFSET_MIN_MS, Math.min(OFFSET_MAX_MS, snapped));
});

const lastDeltaText = computed(() => {
  if (lastDelta.value === null) return '跟着节拍点按下方按钮或按空格';
  if (Math.abs(lastDelta.value) <= 8) return `精准 (${lastDelta.value > 0 ? '+' : ''}${lastDelta.value} ms)`;
  return lastDelta.value < 0
    ? `偏早 ${Math.abs(lastDelta.value)} ms（在左）`
    : `偏晚 +${lastDelta.value} ms（在右）`;
});

function calibDeltaToPct(ms: number): number {
  const clamped = Math.max(-150, Math.min(150, ms));
  return 50 + (clamped / 150) * 50;
}

const lastDeltaClass = computed(() => {
  if (lastDelta.value === null) return '';
  const abs = Math.abs(lastDelta.value);
  if (abs <= 15) return 'good';
  if (abs <= 40) return 'warn';
  return 'bad';
});

function triggerBeatVisual(): void {
  pulseOn.value = true;
  emit('beatTick');
  window.clearTimeout(pulseTimer);
  pulseTimer = window.setTimeout(() => {
    pulseOn.value = false;
  }, 140);
}

function scheduleNextBeat(): void {
  if (!calibrating.value) return;
  const targetTime = startTime + nextBeatIdx * BEAT_MS;
  const delay = Math.max(0, targetTime - performance.now());
  timerId = window.setTimeout(() => {
    if (!calibrating.value) return;
    nextBeatIdx += 1;
    // Skip missed beats if the tab briefly stalled, never double-fire the same beat
    const now = performance.now();
    while (startTime + nextBeatIdx * BEAT_MS <= now + 20) {
      nextBeatIdx += 1;
    }
    triggerBeatVisual();
    scheduleNextBeat();
  }, delay);
}

function recordTap(): void {
  if (!calibrating.value) return;
  const elapsed = performance.now() - startTime;
  const nearestBeat = Math.round(elapsed / BEAT_MS);
  const delta = Math.round(elapsed - nearestBeat * BEAT_MS);
  if (Math.abs(delta) > BEAT_MS / 2) return;
  lastDelta.value = delta;
  samples.value = [...samples.value.slice(-7), delta];
}

function onCalibKeyDown(e: KeyboardEvent): void {
  if (!calibrating.value) return;
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) recordTap();
  }
}

function startCalibration(): void {
  calibrating.value = true;
  samples.value = [];
  lastDelta.value = null;
  startTime = performance.now();
  nextBeatIdx = 1;
  triggerBeatVisual();
  scheduleNextBeat();
  window.addEventListener('keydown', onCalibKeyDown, true);
}

function stopCalibration(): void {
  calibrating.value = false;
  pulseOn.value = false;
  window.clearTimeout(timerId);
  window.clearTimeout(pulseTimer);
  window.removeEventListener('keydown', onCalibKeyDown, true);
}

function toggleCalibration(): void {
  if (calibrating.value) stopCalibration();
  else startCalibration();
}

function applySuggested(): void {
  if (suggestedOffsetMs.value === null) return;
  emit('setOffset', suggestedOffsetMs.value);
  stopCalibration();
}

onUnmounted(() => {
  stopCalibration();
});
</script>

<template>
  <div class="offsets">
    <div class="offrow">
      <button
        class="offbtn"
        type="button"
        aria-label="偏移减 5 毫秒"
        @click.stop="emit('adjust', -OFFSET_STEP_MS)"
      >
        −
      </button>
      <span class="offval" aria-live="polite">{{ formattedOffset }}</span>
      <button
        class="offbtn"
        type="button"
        aria-label="偏移加 5 毫秒"
        @click.stop="emit('adjust', OFFSET_STEP_MS)"
      >
        +
      </button>
    </div>

    <input
      type="range"
      class="off-slider"
      :min="OFFSET_MIN_MS"
      :max="OFFSET_MAX_MS"
      :step="OFFSET_STEP_MS"
      :value="offsetMs"
      aria-label="全局判定偏移滑块"
      @input="emit('setOffset', Number(($event.target as HTMLInputElement).value))"
    />

    <div class="offhint">
      感觉总判 Early（偏早）往 <b>−</b> 调 · 感觉总判 Late（偏晚）往 <b>+</b> 调
    </div>

    <!-- 实时听拍校准器 -->
    <div class="calib-box">
      <div class="calib-head">
        <span class="calib-title">实时听拍校准（120 BPM）</span>
        <button type="button" class="calib-toggle" @click.stop="toggleCalibration">
          {{ calibrating ? '停止' : '开始校准' }}
        </button>
      </div>

      <div v-if="calibrating" class="calib-body">
        <div class="beat-lamp" :class="{ lit: pulseOn }" />
        <div class="calib-live" :class="lastDeltaClass">{{ lastDeltaText }}</div>

        <div class="calib-scale" aria-hidden="true">
          <div class="calib-scale-center" />
          <div
            v-for="(s, idx) in samples"
            :key="idx"
            class="calib-scale-dot"
            :style="{
              left: `${calibDeltaToPct(s)}%`,
              opacity: 0.35 + 0.65 * ((idx + 1) / Math.max(1, samples.length)),
            }"
          />
          <div
            v-if="avgSampleMs !== null"
            class="calib-scale-avg"
            :style="{ left: `${calibDeltaToPct(avgSampleMs)}%` }"
          />
        </div>
        <div class="calib-scale-labels">
          <span>← 偏早（往 − 调）</span>
          <span>0</span>
          <span>偏晚（往 + 调）→</span>
        </div>

        <button
          type="button"
          class="calib-tap-btn"
          @pointerdown.prevent.stop="recordTap"
        >
          跟拍点击（或按空格）· 已采样 {{ samples.length }}/8
        </button>

        <div v-if="samples.length >= 4 && suggestedOffsetMs !== null" class="calib-result">
          <span>
            平均误差 <b>{{ avgSampleMs! > 0 ? '+' : '' }}{{ avgSampleMs }} ms</b> →
            建议偏移 <b>{{ suggestedOffsetMs > 0 ? '+' : '' }}{{ suggestedOffsetMs }} ms</b>
          </span>
          <button type="button" class="calib-apply" @click.stop="applySuggested">
            一键应用
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.offsets {
  padding-top: 2px;
}

.offrow {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 44px;
}

.offbtn {
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text, #111);
  cursor: pointer;
  font: 600 18px var(--dsh-font, system-ui, sans-serif);
}

.offbtn:active {
  background: var(--dsh-border, #e5e5e5);
}

.offval {
  min-width: 74px;
  text-align: center;
  color: var(--dsh-text, #111);
  font: 700 15px var(--dsh-mono, monospace);
  font-variant-numeric: tabular-nums;
}

.off-slider {
  width: 100%;
  margin-top: 6px;
  accent-color: var(--dsh-accent, #2f6fed);
  cursor: pointer;
}

.offhint {
  margin-top: 4px;
  text-align: center;
  color: var(--dsh-text-3, #888);
  font-size: 11px;
  line-height: 1.4;
}

.offhint b {
  color: var(--dsh-text-2, #555);
}

.calib-box {
  margin-top: 10px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px dashed var(--dsh-border, #e5e5e5);
  background: var(--dsh-surface, #fff);
}

.calib-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.calib-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--dsh-text-2, #555);
}

.calib-toggle {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--dsh-accent, #2f6fed);
  background: transparent;
  color: var(--dsh-accent, #2f6fed);
  font: 600 11px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.calib-body {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.beat-lamp {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 20%, transparent);
  transition: transform 0.08s ease-out, background-color 0.08s ease-out;
}

.beat-lamp.lit {
  transform: scale(1.45);
  background: var(--dsh-accent, #2f6fed);
  box-shadow: 0 0 12px color-mix(in srgb, var(--dsh-accent, #2f6fed) 55%, transparent);
}

.calib-live {
  font: 700 12px var(--dsh-mono, monospace);
  color: var(--dsh-text-2, #555);
}

.calib-live.good {
  color: var(--dsh-success, #2f9e5f);
}

.calib-live.warn {
  color: var(--dsh-warning, #e59a24);
}

.calib-live.bad {
  color: var(--dsh-danger, #d64545);
}

.calib-scale {
  position: relative;
  width: 100%;
  height: 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-text, #111) 8%, transparent);
}

.calib-scale-center {
  position: absolute;
  top: -2px;
  bottom: -2px;
  left: 50%;
  width: 2px;
  transform: translateX(-50%);
  background: color-mix(in srgb, var(--dsh-text, #111) 45%, transparent);
}

.calib-scale-dot {
  position: absolute;
  top: 1px;
  width: 4px;
  height: 8px;
  transform: translateX(-50%);
  border-radius: 2px;
  background: var(--dsh-accent, #2f6fed);
}

.calib-scale-avg {
  position: absolute;
  top: -5px;
  width: 0;
  height: 0;
  transform: translateX(-50%);
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid var(--dsh-success, #2f9e5f);
}

.calib-scale-labels {
  width: 100%;
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: var(--dsh-text-3, #888);
  margin-top: -4px;
}

.calib-tap-btn {
  width: 100%;
  min-height: 38px;
  border: 0;
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 14%, transparent);
  color: var(--dsh-accent, #2f6fed);
  font: 700 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.calib-tap-btn:active {
  transform: scale(0.98);
}

.calib-result {
  width: 100%;
  padding: 7px 9px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsh-success, #2f9e5f) 10%, transparent);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--dsh-text-2, #555);
}

.calib-result b {
  color: var(--dsh-text, #111);
  font-family: var(--dsh-mono, monospace);
}

.calib-apply {
  flex-shrink: 0;
  padding: 4px 10px;
  border: 0;
  border-radius: 999px;
  background: var(--dsh-success, #2f9e5f);
  color: var(--dsh-on-accent, #fff);
  font: 600 11px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}
</style>
