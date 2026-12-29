<script setup lang="ts">
import { computed, ref, watch } from 'vue';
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
  const sign = avg > 0 ? '+' : '';
  const abs = Math.abs(avg);
  const tone = abs <= 8 ? 'perfect' : abs <= 35 ? 'great' : 'edge';
  return { text: `${sign}${avg} ms`, tone };
});

function formatMinSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

const timeLabel = computed(() =>
  props.totalSec > 0
    ? `${formatMinSec(props.songSec)} / ${formatMinSec(props.totalSec)}`
    : formatMinSec(props.songSec),
);

const comboTier = computed<0 | 1 | 2 | 3>(() => {
  if (props.combo >= 50) return 3;
  if (props.combo >= 25) return 2;
  if (props.combo >= 10) return 1;
  return 0;
});

const scorePopping = ref(false);
let popTimer = 0;
watch(
  () => props.score,
  (next, prev) => {
    if (next <= prev) return;
    scorePopping.value = false;
    window.clearTimeout(popTimer);
    window.requestAnimationFrame(() => {
      scorePopping.value = true;
      popTimer = window.setTimeout(() => {
        scorePopping.value = false;
      }, 220);
    });
  },
);

const EMBER_SPECS = [
  { left: '18%', delay: '0s', dur: '1.1s', dx: '-10px' },
  { left: '34%', delay: '0.28s', dur: '0.95s', dx: '8px' },
  { left: '50%', delay: '0.52s', dur: '1.2s', dx: '-6px' },
  { left: '66%', delay: '0.15s', dur: '1.05s', dx: '11px' },
  { left: '82%', delay: '0.42s', dur: '0.9s', dx: '-9px' },
  { left: '44%', delay: '0.72s', dur: '1.15s', dx: '7px' },
] as const;
</script>

<template>
  <div class="hud" :class="{ hide: !visible }">
    <!-- Fluid flame turbulence SVG filter for high-combo score bloom -->
    <svg class="fx-defs" aria-hidden="true" focusable="false">
      <defs>
        <filter id="score-fluid-flame" x="-35%" y="-60%" width="170%" height="220%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035 0.085"
            numOctaves="2"
            seed="7"
            result="noise"
          >
            <animate
              attributeName="baseFrequency"
              dur="1.6s"
              values="0.032 0.08;0.042 0.11;0.032 0.08"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feOffset in="noise" dx="0" dy="0" result="shiftedNoise">
            <animate
              attributeName="dy"
              dur="0.85s"
              from="0"
              to="-26"
              repeatCount="indefinite"
            />
          </feOffset>
          <feDisplacementMap
            in="SourceGraphic"
            in2="shiftedNoise"
            scale="10"
            xChannelSelector="R"
            yChannelSelector="G"
            result="warped"
          />
          <feGaussianBlur in="warped" stdDeviation="2.6" result="blurred" />
          <feMerge>
            <feMergeNode in="blurred" />
            <feMergeNode in="warped" />
          </feMerge>
        </filter>
      </defs>
    </svg>

    <div class="progress-track">
      <div
        class="progress-fill"
        :style="{ transform: `scaleX(${Math.max(0, Math.min(100, progress)) / 100})` }"
      />
    </div>
    <div class="score-wrap">
      <div v-if="title" class="track-title" :title="title">
        <span class="gradient-label">{{ title }}</span>
      </div>
      <div
        class="score-stage"
        :class="[`tier-${comboTier}`, { pop: scorePopping }]"
      >
        <span v-if="comboTier >= 2" class="score-flame" aria-hidden="true">{{ score }}</span>
        <span v-if="comboTier >= 2" class="score-flame outer" aria-hidden="true">{{ score }}</span>
        <span class="score">{{ score }}</span>
        <div v-if="comboTier >= 2" class="score-embers" aria-hidden="true">
          <i
            v-for="(eb, idx) in EMBER_SPECS"
            :key="idx"
            class="ember"
            :style="{
              left: eb.left,
              animationDelay: eb.delay,
              animationDuration: eb.dur,
              '--dx': eb.dx,
            }"
          />
        </div>
      </div>
      <div class="besthud">BEST {{ best }}</div>
      <div class="meta-line">
        <span>{{ timeLabel }}</span>
        <span>·</span>
        <span>{{ accuracy.toFixed(1) }}%</span>
        <span>·</span>
        <span>{{ progress }}%</span>
        <span v-if="speed !== 1" class="speed-badge">×{{ speed }}</span>
      </div>
      <div v-if="combo >= 2" class="combo" :class="`tier-${comboTier}`">
        <span class="combo-text">{{ combo }} COMBO</span>
      </div>
    </div>

    <!-- 底部 HUD：实时早晚判定条 + 移动端歌曲名称 -->
    <div class="bottom-hud">
      <div v-if="recentDeltas.length > 0" class="timing-meter" aria-hidden="true">
        <div class="meter-labels">
          <span>EARLY</span>
          <span v-if="timingReadout" class="meter-readout" :class="timingReadout.tone">
            {{ timingReadout.text }}
          </span>
          <span>LATE</span>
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

      <div v-if="title" class="track-title-mobile" :title="title">
        <span class="gradient-label">{{ title }}</span>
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
  top: max(22px, calc(env(safe-area-inset-top, 0px) + 18px));
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  contain: layout style;
}

.track-title {
  max-width: min(calc(100vw - 260px), 360px);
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

.gradient-label {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: bottom;
  background: linear-gradient(
    90deg,
    var(--dsh-grad-1, var(--dsh-text, #111)) 0%,
    var(--dsh-grad-2, var(--dsh-accent, #2f6fed)) 52%,
    var(--dsh-grad-3, var(--dsh-success, #2f9e5f)) 100%
  );
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
}

.fx-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  pointer-events: none;
}

.score-stage {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.14s ease-out;
}

.score-stage.pop {
  animation: score-pop 0.22s cubic-bezier(0.22, 1.4, 0.36, 1);
}

.score {
  position: relative;
  z-index: 2;
  display: inline-block;
  font: 700 44px / 1 var(--dsh-mono, ui-monospace, monospace);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
  background: linear-gradient(
    180deg,
    var(--dsh-grad-1, var(--dsh-text, #111)) 10%,
    var(--dsh-grad-2, var(--dsh-accent, #2f6fed)) 60%,
    var(--dsh-grad-3, var(--dsh-success, #2f9e5f)) 100%
  );
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 1px 0 var(--dsh-surface, #fff)) drop-shadow(0 2px 6px rgba(0, 0, 0, 0.24));
  transition: filter 0.25s ease;
}

.score-stage.tier-1 .score {
  background: linear-gradient(
    180deg,
    var(--dsh-grad-1, var(--dsh-text, #111)) 4%,
    var(--dsh-grad-2, var(--dsh-accent, #2f6fed)) 52%,
    var(--dsh-grad-3, var(--dsh-success, #2f9e5f)) 100%
  );
  background-clip: text;
  -webkit-background-clip: text;
  filter:
    drop-shadow(0 1px 0 var(--dsh-surface, #fff))
    drop-shadow(0 0 8px color-mix(in srgb, var(--dsh-accent, #2f6fed) 55%, transparent));
}

.score-stage.tier-2 .score {
  background: linear-gradient(180deg, #fff4b8 0%, #ffb347 52%, #ff6a00 100%);
  background-clip: text;
  -webkit-background-clip: text;
  filter:
    drop-shadow(0 0 8px rgba(255, 136, 20, 0.78))
    drop-shadow(0 -2px 14px rgba(255, 72, 16, 0.52));
}

.score-stage.tier-3 .score {
  background: linear-gradient(180deg, #ffffff 0%, #ffe680 38%, #ff8c1a 76%, #ff3b5c 100%);
  background-clip: text;
  -webkit-background-clip: text;
  filter:
    drop-shadow(0 0 10px rgba(255, 196, 48, 0.92))
    drop-shadow(0 -3px 18px rgba(255, 68, 24, 0.78))
    drop-shadow(0 0 28px rgba(255, 42, 92, 0.45));
}

.score-flame {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: inline-block;
  font: 700 44px / 1 var(--dsh-mono, ui-monospace, monospace);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
  color: #ff6a00;
  -webkit-text-stroke: 5px #ff4d00;
  paint-order: stroke fill;
  filter: url(#score-fluid-flame);
  opacity: 0.72;
  transform: translateY(-2px) scale(1.04, 1.12);
  transform-origin: center bottom;
  pointer-events: none;
  animation: flame-breathe 0.9s ease-in-out infinite alternate;
}

.score-flame.outer {
  color: #ffae00;
  -webkit-text-stroke: 8px #ff2e00;
  opacity: 0.42;
  transform: translateY(-5px) scale(1.09, 1.24);
  animation-duration: 1.25s;
}

.score-stage.tier-3 .score-flame {
  opacity: 0.92;
  -webkit-text-stroke: 6px #ff3b00;
}

.score-stage.tier-3 .score-flame.outer {
  color: #ff4500;
  -webkit-text-stroke: 10px #ff0055;
  opacity: 0.56;
  transform: translateY(-7px) scale(1.13, 1.32);
}

.score-embers {
  position: absolute;
  inset: -6px -10px;
  z-index: 3;
  pointer-events: none;
  overflow: visible;
}

.ember {
  position: absolute;
  bottom: 45%;
  width: 4px;
  height: 4px;
  border-radius: 999px;
  background: #ffd15c;
  box-shadow: 0 0 6px #ff6a00, 0 0 12px #ff3300;
  opacity: 0;
  animation: ember-rise 1.05s ease-out infinite;
}

.score-stage.tier-3 .ember {
  width: 5px;
  height: 5px;
  background: #fff1a8;
  box-shadow: 0 0 8px #ff9a00, 0 0 14px #ff1e56;
}

@media (max-width: 640px) {
  .score-wrap {
    top: max(26px, calc(env(safe-area-inset-top, 0px) + 22px));
  }

  .track-title {
    display: none;
  }

  .score,
  .score-flame {
    font-size: 32px;
  }

  .besthud {
    margin-top: 3px;
    font-size: 11px;
  }

  .meta-line {
    margin-top: 2px;
    font-size: 11px;
  }
}

.combo.tier-1 {
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 20%, transparent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--dsh-accent, #2f6fed) 35%, transparent);
}

.combo.tier-2 {
  background: linear-gradient(135deg, rgba(255, 136, 20, 0.24), rgba(255, 68, 24, 0.22));
  color: #ff6a00;
  box-shadow: 0 0 12px rgba(255, 106, 0, 0.4);
}

.combo.tier-3 {
  background: linear-gradient(135deg, rgba(255, 196, 48, 0.3), rgba(255, 42, 92, 0.26));
  color: #ff4500;
  box-shadow: 0 0 16px rgba(255, 80, 20, 0.55);
}

@keyframes flame-breathe {
  0% {
    transform: translateY(-2px) scale(1.03, 1.1);
  }
  100% {
    transform: translateY(-5px) scale(1.07, 1.2);
  }
}

@keyframes ember-rise {
  0% {
    opacity: 0;
    transform: translate(0, 6px) scale(0.6);
  }
  20% {
    opacity: 0.95;
  }
  100% {
    opacity: 0;
    transform: translate(var(--dx, 0px), -28px) scale(0.15);
  }
}

@media (prefers-reduced-motion: reduce) {
  .score-flame,
  .score-embers {
    display: none;
  }
}

.besthud {
  margin-top: 6px;
  font-size: 12px;
  font-weight: 700;
  background: linear-gradient(
    90deg,
    var(--dsh-text-2, #555) 0%,
    var(--dsh-grad-2, var(--dsh-accent, #2f6fed)) 50%,
    var(--dsh-text-2, #555) 100%
  );
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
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
  font: 800 12px / 1.4 var(--dsh-mono, ui-monospace, monospace);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.06em;
  animation: combo-bounce 0.2s cubic-bezier(0.22, 1.5, 0.36, 1);
}

.combo-text {
  background: linear-gradient(
    90deg,
    var(--dsh-grad-2, var(--dsh-accent, #2f6fed)) 0%,
    var(--dsh-grad-3, var(--dsh-success, #2f9e5f)) 100%
  );
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
}

.combo.tier-2 .combo-text {
  background: linear-gradient(90deg, #ffe27a 0%, #ff8814 55%, #ff4418 100%);
  background-clip: text;
  -webkit-background-clip: text;
}

.combo.tier-3 .combo-text {
  background: linear-gradient(90deg, #ffffff 0%, #ffd84d 42%, #ff5c1a 78%, #ff2a5c 100%);
  background-clip: text;
  -webkit-background-clip: text;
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

.bottom-hud {
  position: absolute;
  left: 50%;
  bottom: max(14px, env(safe-area-inset-bottom, 14px));
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: min(88vw, 340px);
}

.timing-meter {
  width: min(76vw, 270px);
  padding: 6px 10px 8px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--dsh-surface, #fff) 78%, transparent);
  backdrop-filter: blur(4px);
  border: 1px solid color-mix(in srgb, var(--dsh-border, #e5e5e5) 75%, transparent);
}

.track-title-mobile {
  display: none;
  max-width: 100%;
  padding: 4px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-surface, #fff) 68%, transparent);
  backdrop-filter: blur(4px);
  border: 1px solid color-mix(in srgb, var(--dsh-border, #e5e5e5) 65%, transparent);
  color: var(--dsh-text-2, #555);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

@media (max-width: 640px) {
  .track-title-mobile {
    display: block;
  }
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
