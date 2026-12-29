<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import {
  INPUT_OFFSET_MAX_MS,
  INPUT_OFFSET_MIN_MS,
  OFFSET_MAX_MS,
  OFFSET_MIN_MS,
  OFFSET_STEP_MS,
} from '../game/constants';
import { useI18n } from '../i18n';

const { t } = useI18n();

const props = defineProps<{
  offsetMs: number;
  inputOffsetMs: number;
}>();

const emit = defineEmits<{
  adjust: [delta: number];
  setOffset: [value: number];
  adjustInput: [delta: number];
  setInputOffset: [value: number];
  beatTick: [];
}>();

const formattedOffset = computed(
  () => `${props.offsetMs > 0 ? '+' : ''}${props.offsetMs} ms`,
);
const formattedInputOffset = computed(
  () => `${props.inputOffsetMs > 0 ? '+' : ''}${props.inputOffsetMs} ms`,
);

// ---------- 90 BPM 实时听拍校准（666.7ms/拍，覆盖 ±300ms 全量程不回绕） ----------
const BEAT_MS = 666.6667;
const CALIB_BPM = 90;
const calibrating = ref(false);
const pulseOn = ref(false);
const samples = ref<number[]>([]);
const lastDelta = ref<number | null>(null);

let startTime = 0;
let nextBeatIdx = 0;
let rafId = 0;
let pulseTimer = 0;
let lastTapTime = 0;
/** 最近几次真实发出节拍声的时间戳（消除 setTimeout / 掉帧漂移） */
let actualBeatTimes: number[] = [];

const avgSampleMs = computed(() => {
  const list = samples.value;
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  // 样本 >= 5 时剔除最高与最低离群点再取中位/均值，防止单次误触拉飞结果
  const core = sorted.length >= 5 ? sorted.slice(1, -1) : sorted;
  const sum = core.reduce((a, b) => a + b, 0);
  return Math.round(sum / core.length);
});

const suggestedOffsetMs = computed(() => {
  if (avgSampleMs.value === null) return null;
  const snapped = Math.round(avgSampleMs.value / OFFSET_STEP_MS) * OFFSET_STEP_MS;
  return Math.max(INPUT_OFFSET_MIN_MS, Math.min(INPUT_OFFSET_MAX_MS, snapped));
});

const lastDeltaText = computed(() => {
  if (lastDelta.value === null) return t('offset.calibPrompt');
  const sign = lastDelta.value > 0 ? '+' : '';
  return `${sign}${lastDelta.value} ms`;
});

function calibDeltaToPct(ms: number): number {
  const clamped = Math.max(-200, Math.min(200, ms));
  return 50 + (clamped / 200) * 50;
}

const lastDeltaClass = computed(() => {
  if (lastDelta.value === null) return '';
  const abs = Math.abs(lastDelta.value);
  if (abs <= 15) return 'good';
  if (abs <= 40) return 'warn';
  return 'bad';
});

function triggerBeatVisual(now: number): void {
  actualBeatTimes.push(now);
  if (actualBeatTimes.length > 6) {
    actualBeatTimes.shift();
  }
  pulseOn.value = true;
  emit('beatTick');
  window.clearTimeout(pulseTimer);
  pulseTimer = window.setTimeout(() => {
    pulseOn.value = false;
  }, 140);
}

function tickCalibration(): void {
  if (!calibrating.value) return;
  const now = performance.now();
  const targetTime = startTime + nextBeatIdx * BEAT_MS;
  if (now >= targetTime - 2) {
    nextBeatIdx += 1;
    // Skip missed beats if the tab briefly stalled, never double-fire the same beat
    while (startTime + nextBeatIdx * BEAT_MS <= now + 20) {
      nextBeatIdx += 1;
    }
    triggerBeatVisual(now);
  }
  rafId = window.requestAnimationFrame(tickCalibration);
}

function recordTap(): void {
  if (!calibrating.value || !actualBeatTimes.length) return;
  const now = performance.now();
  // 防抖：同一拍内重复误触直接忽略
  if (now - lastTapTime < BEAT_MS * 0.45) return;
  lastTapTime = now;

  // 相对最近一次「真实发声时刻」及下一拍预计发声时刻取最近距离，彻底消除定时器漂移
  const lastActual = actualBeatTimes[actualBeatTimes.length - 1];
  const nextExpected = startTime + nextBeatIdx * BEAT_MS;
  let bestDelta = now - lastActual;
  for (let i = 0; i < actualBeatTimes.length - 1; i++) {
    const d = now - actualBeatTimes[i];
    if (Math.abs(d) < Math.abs(bestDelta)) bestDelta = d;
  }
  const dNext = now - nextExpected;
  if (Math.abs(dNext) < Math.abs(bestDelta)) {
    bestDelta = dNext;
  }

  const delta = Math.round(bestDelta);
  if (Math.abs(delta) > OFFSET_MAX_MS) return;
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
  actualBeatTimes = [];
  lastTapTime = 0;
  startTime = performance.now();
  nextBeatIdx = 1;
  triggerBeatVisual(startTime);
  rafId = window.requestAnimationFrame(tickCalibration);
  window.addEventListener('keydown', onCalibKeyDown, true);
}

function stopCalibration(): void {
  calibrating.value = false;
  pulseOn.value = false;
  if (rafId) window.cancelAnimationFrame(rafId);
  rafId = 0;
  window.clearTimeout(pulseTimer);
  window.removeEventListener('keydown', onCalibKeyDown, true);
}

function toggleCalibration(): void {
  if (calibrating.value) stopCalibration();
  else startCalibration();
}

function applySuggested(): void {
  if (suggestedOffsetMs.value === null) return;
  emit('setInputOffset', suggestedOffsetMs.value);
  stopCalibration();
}

onUnmounted(() => {
  stopCalibration();
});
</script>

<template>
  <div class="offsets">
    <div class="offset-group">
      <div class="offset-label-row">
        <span class="offset-name">{{ t('offset.inputTitle') }}</span>
        <span class="offset-sub">{{ t('offset.inputSub') }}</span>
      </div>
      <div class="offrow">
        <button
          class="offbtn"
          type="button"
          :aria-label="t('offset.inputMinusAria')"
          @click.stop="emit('adjustInput', -OFFSET_STEP_MS)"
        >
          −
        </button>
        <span class="offval" aria-live="polite">{{ formattedInputOffset }}</span>
        <button
          class="offbtn"
          type="button"
          :aria-label="t('offset.inputPlusAria')"
          @click.stop="emit('adjustInput', OFFSET_STEP_MS)"
        >
          +
        </button>
      </div>

      <input
        type="range"
        class="off-slider"
        :min="INPUT_OFFSET_MIN_MS"
        :max="INPUT_OFFSET_MAX_MS"
        :step="OFFSET_STEP_MS"
        :value="inputOffsetMs"
        :aria-label="t('offset.inputSliderAria')"
        @input="emit('setInputOffset', Number(($event.target as HTMLInputElement).value))"
      />
      <div class="offhint">
        {{ t('offset.inputHintEarly') }} <b>−</b> · {{ t('offset.inputHintLate') }} <b>+</b>
      </div>
    </div>

    <div class="offset-group">
      <div class="offset-label-row">
        <span class="offset-name">{{ t('offset.audioTitle') }}</span>
        <span class="offset-sub">{{ t('offset.audioSub') }}</span>
      </div>
      <div class="offrow">
        <button
          class="offbtn"
          type="button"
          :aria-label="t('offset.audioMinusAria')"
          @click.stop="emit('adjust', -OFFSET_STEP_MS)"
        >
          −
        </button>
        <span class="offval" aria-live="polite">{{ formattedOffset }}</span>
        <button
          class="offbtn"
          type="button"
          :aria-label="t('offset.audioPlusAria')"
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
        :aria-label="t('offset.audioSliderAria')"
        @input="emit('setOffset', Number(($event.target as HTMLInputElement).value))"
      />
      <div class="offhint">
        {{ t('offset.audioHintBt') }} <b>+</b> · {{ t('offset.audioHintVisual') }} <b>−</b>
      </div>
    </div>

    <!-- 实时听拍校准器 -->
    <div class="calib-box">
      <div class="calib-head">
        <span class="calib-title">{{ t('offset.calibTitle', { bpm: CALIB_BPM }) }}</span>
        <button type="button" class="calib-toggle" @click.stop="toggleCalibration">
          {{ calibrating ? t('common.stop') : t('common.start') }}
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
          <span>{{ t('offset.calibEarly') }}</span>
          <span>0</span>
          <span>{{ t('offset.calibLate') }}</span>
        </div>

        <button
          type="button"
          class="calib-tap-btn"
          @pointerdown.prevent.stop="recordTap"
        >
          {{ t('offset.calibTapBtn', { count: samples.length }) }}
        </button>

        <div v-if="samples.length >= 4 && suggestedOffsetMs !== null" class="calib-result">
          <span>
            {{ t('offset.calibSuggested') }}
            <b>{{ suggestedOffsetMs > 0 ? '+' : '' }}{{ suggestedOffsetMs }} ms</b>
          </span>
          <button type="button" class="calib-apply" @click.stop="applySuggested">
            {{ t('common.apply') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.offsets {
  padding-top: 2px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.offset-group {
  padding-bottom: 10px;
  border-bottom: 1px solid color-mix(in srgb, var(--dsh-border, #e5e5e5) 70%, transparent);
}

.offset-label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 4px;
}

.offset-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--dsh-text, #111);
}

.offset-sub {
  font-size: 11px;
  color: var(--dsh-text-2, #666);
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
