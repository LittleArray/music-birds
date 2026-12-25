<script setup lang="ts">
import { computed } from 'vue';
import { OFFSET_MAX_MS, OFFSET_MIN_MS } from '../game/constants';
import type { GameMode, OverlayState, ResultSummary, TrackRecord } from '../game/types';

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
    direction: avg < 0 ? '偏早' : '偏晚',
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
      <p>{{ overlay.tip }}</p>

      <!-- 结算统计卡片 -->
      <div v-if="mode === 'over' && results" class="result-card">
        <div class="result-top">
          <div class="rank-badge" :class="`rank-${results.rank.toLowerCase()}`">
            <span>{{ results.rank }}</span>
            <small v-if="results.rank === 'P'">完美无瑕</small>
            <small v-else-if="results.rank === 'AUTO'">自动演示</small>
            <small v-else-if="results.rank === 'TAS'">辅助模式</small>
          </div>
          <div class="result-metrics">
            <div class="metric-row">
              <span>本局得分</span>
              <b>{{ results.score }} / 10000</b>
            </div>
            <div class="metric-row">
              <span>完成度</span>
              <b>{{ results.progress }}%</b>
            </div>
            <div class="metric-row">
              <span>{{ results.assisted ? '手动精准度' : '精准度' }}</span>
              <b>{{ results.stats.accCount > 0 ? `${results.accuracy.toFixed(2)}%` : '—' }}</b>
            </div>
            <div v-if="results.assisted" class="metric-row">
              <span>自动补拍</span>
              <b>{{ results.autoHits }} 拍</b>
            </div>
            <div v-else class="metric-row">
              <span>最高连击</span>
              <b>{{ results.maxCombo }}</b>
            </div>
          </div>
        </div>

        <div v-if="results.autoPlay" class="tas-notice">
          AUTO 自动演示模式 · 不计入最高分与最佳记录
        </div>
        <div v-else-if="results.assisted" class="tas-notice">
          TAS 辅助模式 · 自动补拍不计分，得分与手动模式同标准可比
        </div>

        <div v-if="!results.assisted || results.stats.accCount > 0" class="judge-chips">
          <span class="chip success">P {{ results.stats.perfect }}</span>
          <span class="chip warning">EP {{ results.stats.ePerfect }}</span>
          <span class="chip warning">LP {{ results.stats.lPerfect }}</span>
          <span class="chip danger">E {{ results.stats.early }}</span>
          <span class="chip danger">L {{ results.stats.late }}</span>
          <span v-if="results.stats.tooEarly > 0" class="chip danger">
            过早 {{ results.stats.tooEarly }}
          </span>
          <span v-if="results.stats.miss > 0" class="chip danger">
            漏 {{ results.stats.miss }}
          </span>
        </div>

        <div class="result-tags">
          <span v-if="results.newRecord" class="tag record">新纪录</span>
          <span v-if="results.speed !== 1" class="tag">速度 ×{{ results.speed }}</span>
          <span v-if="results.checkpointUses > 0" class="tag">
            检查点 ×{{ results.checkpointUses }}
          </span>
          <span v-if="results.autoPlay" class="tag">AUTO</span>
          <span v-else-if="results.assisted" class="tag">TAS</span>
        </div>

        <div v-if="calibrationHint" class="calib-hint">
          <span>
            本局平均{{ calibrationHint.direction }}
            <b>{{ calibrationHint.avg > 0 ? '+' : '' }}{{ calibrationHint.avg }} ms</b>
            → 建议偏移 <b>{{ calibrationHint.suggestedText }}</b>
          </span>
          <button
            type="button"
            class="calib-btn"
            :disabled="locked"
            @click.stop="emit('applyOffset', calibrationHint.avg)"
          >
            应用
          </button>
        </div>
      </div>

      <!-- 准备界面曲目最佳记录 -->
      <div v-if="mode === 'ready' && record" class="track-record">
        最佳：完成度 <b>{{ record.progress }}%</b> · 精准度
        <b>{{ record.accuracy.toFixed(2) }}%</b>
        <span v-if="record.cleared" class="cleared-tag">已通关</span>
      </div>

      <div class="best">
        最高分<b>{{ best }}</b>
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

      <button
        v-if="mode === 'paused' || checkpointLabel"
        class="secondary"
        type="button"
        :disabled="locked"
        @click.stop="emit('restart')"
      >
        {{ checkpointLabel ? '从头开始' : '重新开始' }}
      </button>
      <button class="secondary" type="button" :disabled="locked" @click.stop="emit('openSettings')">
        设置 · 导入乐谱 / 音频
      </button>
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

.secondary {
  width: 100%;
  min-height: 40px;
  margin-top: 8px;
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
