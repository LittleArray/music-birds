<script setup lang="ts">
import { computed } from 'vue';
import { GREAT_WINDOW, HIT_WINDOW, PERFECT_WINDOW } from '../game/constants';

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
  recentDeltas: number[];
}>();

const MAX_MS = HIT_WINDOW * 1000;
const PERFECT_PCT = (PERFECT_WINDOW / HIT_WINDOW) * 100;
const GREAT_PCT = (GREAT_WINDOW / HIT_WINDOW) * 100;

function deltaToPct(ms: number): number {
  const clamped = Math.max(-MAX_MS, Math.min(MAX_MS, ms));
  return 50 + (clamped / MAX_MS) * 50;
}

function deltaTone(ms: number): 'perfect' | 'great' | 'edge' {
  const abs = Math.abs(ms);
  if (abs <= PERFECT_WINDOW * 1000) return 'perfect';
  if (abs <= GREAT_WINDOW * 1000) return 'great';
  return 'edge';
}

const recentTicks = computed(() => {
  const list = props.recentDeltas;
  const n = list.length;
  return list.map((ms, idx) => ({
    ms,
    pct: deltaToPct(ms),
    tone: deltaTone(ms),
    opacity: 0.25 + 0.75 * ((idx + 1) / Math.max(1, n)),
    isLatest: idx === n - 1,
  }));
});

const avgDeltaMs = computed(() => {
  const list = props.recentDeltas;
  if (!list.length) return null;
  const sum = list.reduce((a, b) => a + b, 0);
  return Math.round(sum / list.length);
});

const avgPct = computed(() => (avgDeltaMs.value === null ? 50 : deltaToPct(avgDeltaMs.value)));

const timingReadout = computed(() => {
  const avg = avgDeltaMs.value;
  if (avg === null) return null;
  if (Math.abs(avg) <= 8) {
    return { text: `精准 (${avg > 0 ? '+' : ''}${avg} ms)`, tone: 'perfect' };
  }
  if (avg < 0) {
    return {
      text: `偏早 ${Math.abs(avg)} ms · 偏移可往 − 调`,
      tone: Math.abs(avg) <= 35 ? 'great' : 'edge',
    };
  }
  return {
    text: `偏晚 +${avg} ms · 偏移可往 + 调`,
    tone: Math.abs(avg) <= 35 ? 'great' : 'edge',
  };
});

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
      <div
        class="progress-fill"
        :style="{ transform: `scaleX(${Math.max(0, Math.min(100, progress)) / 100})` }"
      />
    </div>
    <div class="score-wrap">
      <div v-if="title" class="track-title" :title="title">{{ title }}</div>
      <div class="score">{{ score }}</div>
      <div class="besthud">得分 / 10000 · 最高 {{ best }}</div>
      <div class="meta-line">
        <span>{{ timeLabel }}</span>
        <span>·</span>
        <span>精准度 {{ accuracy.toFixed(2) }}%</span>
        <span>·</span>
        <span>{{ progress }}%</span>
        <span v-if="speed !== 1" class="speed-badge">×{{ speed }}</span>
      </div>
      <div v-if="combo >= 2" class="combo">{{ combo }} COMBO</div>
    </div>

    <!-- 实时早晚判定条（一眼看出偏早还是偏晚） -->
    <div v-if="recentDeltas.length > 0" class="timing-meter" aria-hidden="true">
      <div class="meter-labels">
        <span>早 Early</span>
        <span v-if="timingReadout" class="meter-readout" :class="timingReadout.tone">
          {{ timingReadout.text }}
        </span>
        <span>晚 Late</span>
      </div>
      <div class="meter-bar">
        <div
          class="meter-zone great"
          :style="{ left: `${50 - GREAT_PCT / 2}%`, width: `${GREAT_PCT}%` }"
        />
        <div
          class="meter-zone perfect"
          :style="{ left: `${50 - PERFECT_PCT / 2}%`, width: `${PERFECT_PCT}%` }"
        />
        <div class="meter-center" />
        <div
          v-for="(tick, idx) in recentTicks"
          :key="idx"
          class="meter-tick"
          :class="[tick.tone, { latest: tick.isLatest }]"
          :style="{ left: `${tick.pct}%`, opacity: tick.opacity }"
        />
        <div
          v-if="avgDeltaMs !== null"
          class="meter-avg"
          :style="{ left: `${avgPct}%` }"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  contain: layout style;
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
  width: 100%;
  height: 100%;
  background: var(--dsh-accent, #2f6fed);
  transform-origin: left center;
  will-change: transform;
  transition: transform 0.14s ease-out;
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
  contain: layout style;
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
  font-variant-numeric: tabular-nums;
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
  font-variant-numeric: tabular-nums;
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
  font-variant-numeric: tabular-nums;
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

.timing-meter {
  position: absolute;
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom, 18px));
  transform: translateX(-50%);
  width: min(76vw, 270px);
  padding: 6px 10px 8px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--dsh-surface, #fff) 78%, transparent);
  backdrop-filter: blur(4px);
  border: 1px solid color-mix(in srgb, var(--dsh-border, #e5e5e5) 75%, transparent);
}

.meter-labels {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 5px;
  font: 700 10px / 1.2 var(--dsh-mono, ui-monospace, monospace);
  color: var(--dsh-text-3, #888);
}

.meter-readout {
  font-size: 11px;
  white-space: nowrap;
}

.meter-readout.perfect {
  color: var(--dsh-success, #2f9e5f);
}

.meter-readout.great {
  color: var(--dsh-warning, #e59a24);
}

.meter-readout.edge {
  color: var(--dsh-danger, #d64545);
}

.meter-bar {
  position: relative;
  height: 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-danger, #d64545) 18%, transparent);
  overflow: visible;
}

.meter-zone {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
}

.meter-zone.great {
  background: color-mix(in srgb, var(--dsh-warning, #e59a24) 24%, transparent);
}

.meter-zone.perfect {
  background: color-mix(in srgb, var(--dsh-success, #2f9e5f) 32%, transparent);
}

.meter-center {
  position: absolute;
  top: -2px;
  bottom: -2px;
  left: 50%;
  width: 2px;
  transform: translateX(-50%);
  background: color-mix(in srgb, var(--dsh-text, #111) 55%, transparent);
  border-radius: 1px;
}

.meter-tick {
  position: absolute;
  top: 1px;
  bottom: 1px;
  width: 2px;
  transform: translateX(-50%);
  border-radius: 1px;
}

.meter-tick.perfect {
  background: var(--dsh-success, #2f9e5f);
}

.meter-tick.great {
  background: var(--dsh-warning, #e59a24);
}

.meter-tick.edge {
  background: var(--dsh-danger, #d64545);
}

.meter-tick.latest {
  top: -2px;
  bottom: -2px;
  width: 3px;
}

.meter-avg {
  position: absolute;
  top: -6px;
  width: 0;
  height: 0;
  transform: translateX(-50%);
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid var(--dsh-text, #111);
  transition: left 0.12s ease-out;
}
</style>
