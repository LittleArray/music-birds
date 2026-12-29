<script setup lang="ts">
import { computed } from 'vue';
import { OFFSET_MAX_MS, OFFSET_MIN_MS } from '../game/constants';
import type { GameMode, OverlayState, ResultSummary, TrackRecord } from '../game/types';
import { useI18n } from '../i18n';

const { t } = useI18n();

const props = defineProps<{
  mode: GameMode;
  overlay: OverlayState;
  lockSec: number;
  best: number;
  trackLabel: string;
  results: ResultSummary | null;
  checkpointLabel: string | null;
  record: TrackRecord | null;
  offsetMs: number;
}>();

const locked = computed(() => props.lockSec > 0);

const emit = defineEmits<{
  start: [];
  continue: [];
  restart: [];
  openSettings: [];
  applyOffset: [deltaMs: number];
}>();

const calibrationHint = computed(() => {
  const avg = props.results?.avgOffsetMs;
  if (avg === null || avg === undefined || Math.abs(avg) < 10) return null;
  const suggested = Math.max(
    OFFSET_MIN_MS,
    Math.min(OFFSET_MAX_MS, Math.round((props.offsetMs + avg) / 5) * 5),
  );
  return {
    avg,
    suggested,
    suggestedText: `${suggested > 0 ? '+' : ''}${suggested} ms`,
  };
});
</script>

<template>
  <div class="overlay" :class="{ show: overlay.visible }">
    <div class="panel">
      <h1>{{ overlay.title }}</h1>
      <div class="track-badge">{{ trackLabel }}</div>
      <p v-if="overlay.tip">{{ overlay.tip }}</p>

      <!-- 结算统计卡片 -->
      <div v-if="mode === 'over' && results" class="result-card">
        <div class="result-top">
          <div class="rank-badge" :class="`rank-${results.rank.toLowerCase()}`">
            <span>{{ results.rank }}</span>
            <small v-if="results.rank === 'P'">{{ t('overlay.rankPerfect') }}</small>
            <small v-else-if="results.rank === 'AUTO'">{{ t('overlay.rankAuto') }}</small>
            <small v-else-if="results.rank === 'TAS'">{{ t('overlay.rankTas') }}</small>
          </div>
          <div class="result-metrics">
            <div class="metric-row">
              <span>{{ t('overlay.metricScore') }}</span>
              <b>{{ results.score }}</b>
            </div>
            <div class="metric-row">
              <span>{{ t('overlay.metricProgress') }}</span>
              <b>{{ results.progress }}%</b>
            </div>
            <div class="metric-row">
              <span>{{ t('overlay.metricAccuracy') }}</span>
              <b>{{ results.stats.accCount > 0 ? `${results.accuracy.toFixed(1)}%` : '—' }}</b>
            </div>
            <div v-if="results.assisted" class="metric-row">
              <span>{{ t('overlay.metricAutoHits') }}</span>
              <b>{{ results.autoHits }}</b>
            </div>
            <div v-else class="metric-row">
              <span>{{ t('overlay.metricCombo') }}</span>
              <b>{{ results.maxCombo }}</b>
            </div>
          </div>
        </div>

        <div v-if="!results.assisted || results.stats.accCount > 0" class="judge-chips">
          <span class="chip success">P {{ results.stats.perfect }}</span>
          <span class="chip warning">EP {{ results.stats.ePerfect }}</span>
          <span class="chip warning">LP {{ results.stats.lPerfect }}</span>
          <span class="chip danger">E {{ results.stats.early }}</span>
          <span class="chip danger">L {{ results.stats.late }}</span>
          <span v-if="results.stats.tooEarly > 0" class="chip danger">
            {{ t('overlay.chipTooEarly', { count: results.stats.tooEarly }) }}
          </span>
          <span v-if="results.stats.miss > 0" class="chip danger">
            {{ t('overlay.chipMiss', { count: results.stats.miss }) }}
          </span>
        </div>

        <div
          v-if="results.newRecord || results.speed !== 1 || results.checkpointUses > 0"
          class="result-tags"
        >
          <span v-if="results.newRecord" class="tag record">{{ t('overlay.tagNewRecord') }}</span>
          <span v-if="results.speed !== 1" class="tag">×{{ results.speed }}</span>
          <span v-if="results.checkpointUses > 0" class="tag">
            {{ t('overlay.tagCheckpoint', { count: results.checkpointUses }) }}
          </span>
        </div>

        <div v-if="calibrationHint" class="calib-hint">
          <span>
            {{ t('overlay.calibAvg') }} <b>{{ calibrationHint.avg > 0 ? '+' : '' }}{{ calibrationHint.avg }} ms</b>
            → {{ t('overlay.calibSuggested') }} <b>{{ calibrationHint.suggestedText }}</b>
          </span>
          <button
            type="button"
            class="calib-btn"
            :disabled="locked"
            @click.stop="emit('applyOffset', calibrationHint.avg)"
          >
            {{ t('common.apply') }}
          </button>
        </div>
      </div>

      <!-- 准备界面曲目最佳记录 -->
      <div v-if="mode === 'ready' && record" class="track-record">
        {{ t('overlay.recordBest') }} <b>{{ record.progress }}%</b> · <b>{{ record.accuracy.toFixed(1) }}%</b>
        <span v-if="record.cleared" class="cleared-tag">{{ t('overlay.recordCleared') }}</span>
      </div>

      <div class="best">
        {{ t('overlay.highScore') }} <b>{{ best }}</b>
      </div>

      <button
        v-if="checkpointLabel"
        class="start"
        type="button"
        :disabled="locked"
        @click.stop="emit('continue')"
      >
        {{ checkpointLabel }}{{ locked ? ` (${lockSec}s)` : '' }}
      </button>
      <button v-else class="start" type="button" :disabled="locked" @click.stop="emit('start')">
        {{ overlay.buttonText }}{{ locked ? ` (${lockSec}s)` : '' }}
      </button>

      <div class="secondary-row">
        <button
          v-if="mode === 'paused' || checkpointLabel"
          class="secondary"
          type="button"
          :disabled="locked"
          @click.stop="emit('restart')"
        >
          {{ t('overlay.restart') }}
        </button>
        <button class="secondary" type="button" :disabled="locked" @click.stop="emit('openSettings')">
          {{ t('overlay.tracksAndSettings') }}
        </button>
      </div>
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
  width: min(90%, 336px);
  padding: 20px 18px 16px;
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

.track-badge {
  display: inline-block;
  margin-bottom: 10px;
  padding: 3px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 10%, transparent);
  color: var(--dsh-accent, #2f6fed);
  font-size: 12px;
  font-weight: 600;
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

.secondary-row {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.secondary {
  flex: 1;
  min-height: 40px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  cursor: pointer;
  background: transparent;
  color: var(--dsh-text-2, #555);
  font: 600 13px var(--dsh-font, system-ui, sans-serif);
}

.secondary:hover:not(:disabled) {
  background: var(--dsh-bg, #f5f6f8);
}

.panel button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.result-card {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  background: color-mix(in srgb, var(--dsh-bg, #f5f6f8) 60%, var(--dsh-surface, #fff));
  text-align: left;
}

.result-top {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rank-badge {
  min-width: 56px;
  height: 56px;
  padding: 0 6px;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font: 800 26px / 1 var(--dsh-mono, ui-monospace, monospace);
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 14%, transparent);
  color: var(--dsh-accent, #2f6fed);
}

.rank-badge small {
  margin-top: 2px;
  font-size: 9px;
  font-weight: 700;
}

.rank-badge.rank-p,
.rank-badge.rank-s {
  background: color-mix(in srgb, var(--dsh-warning, #e59a24) 18%, transparent);
  color: var(--dsh-warning, #e59a24);
}

.rank-badge.rank-a,
.rank-badge.rank-b {
  background: color-mix(in srgb, var(--dsh-success, #2f9e5f) 16%, transparent);
  color: var(--dsh-success, #2f9e5f);
}

.rank-badge.rank-c,
.rank-badge.rank-d {
  background: color-mix(in srgb, var(--dsh-danger, #d64545) 14%, transparent);
  color: var(--dsh-danger, #d64545);
}

.rank-badge.rank-tas,
.rank-badge.rank-auto {
  font-size: 16px;
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 15%, transparent);
  color: var(--dsh-accent, #2f6fed);
  border: 1px dashed color-mix(in srgb, var(--dsh-accent, #2f6fed) 45%, transparent);
}

.rank-badge.rank-auto {
  background: color-mix(in srgb, var(--dsh-warning, #e59a24) 16%, transparent);
  color: var(--dsh-warning, #e59a24);
  border-color: color-mix(in srgb, var(--dsh-warning, #e59a24) 48%, transparent);
}

.tas-notice {
  margin-top: 8px;
  padding: 5px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 10%, transparent);
  color: var(--dsh-accent, #2f6fed);
  font-size: 11px;
  font-weight: 600;
  text-align: center;
}

.result-metrics {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.metric-row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--dsh-text-2, #555);
}

.metric-row b {
  font-family: var(--dsh-mono, ui-monospace, monospace);
  color: var(--dsh-text, #111);
}

.judge-chips {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.chip {
  padding: 2px 6px;
  border-radius: 6px;
  font: 700 11px / 1.3 var(--dsh-mono, ui-monospace, monospace);
}

.chip.success {
  background: color-mix(in srgb, var(--dsh-success, #2f9e5f) 15%, transparent);
  color: var(--dsh-success, #2f9e5f);
}

.chip.warning {
  background: color-mix(in srgb, var(--dsh-warning, #e59a24) 16%, transparent);
  color: var(--dsh-warning, #e59a24);
}

.chip.danger {
  background: color-mix(in srgb, var(--dsh-danger, #d64545) 14%, transparent);
  color: var(--dsh-danger, #d64545);
}

.result-tags {
  margin-top: 7px;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.tag {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: color-mix(in srgb, var(--dsh-text, #111) 8%, transparent);
  color: var(--dsh-text-2, #555);
}

.tag.record {
  background: color-mix(in srgb, var(--dsh-warning, #e59a24) 20%, transparent);
  color: var(--dsh-warning, #e59a24);
}

.calib-hint {
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 10%, transparent);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  line-height: 1.35;
  color: var(--dsh-text-2, #555);
}

.calib-hint b {
  color: var(--dsh-text, #111);
  font-family: var(--dsh-mono, monospace);
}

.calib-btn {
  flex-shrink: 0;
  padding: 3px 9px;
  border: 0;
  border-radius: 999px;
  background: var(--dsh-accent, #2f6fed);
  color: var(--dsh-on-accent, #fff);
  font: 600 11px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.track-record {
  margin-top: 10px;
  padding: 6px 10px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsh-success, #2f9e5f) 10%, transparent);
  font-size: 12px;
  color: var(--dsh-text-2, #555);
}

.track-record b {
  color: var(--dsh-text, #111);
  font-family: var(--dsh-mono, ui-monospace, monospace);
}

.cleared-tag {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--dsh-success, #2f9e5f);
  color: var(--dsh-on-accent, #fff);
  font-size: 10px;
  font-weight: 700;
}
</style>
