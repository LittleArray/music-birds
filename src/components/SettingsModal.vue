<script setup lang="ts">
import { ref } from 'vue';
import { createSampleBeatmapJson } from '../game/beatmapLoader';
import { HIT_SOUND_PRESETS, SPEED_OPTIONS } from '../game/constants';
import { THEME_PRESETS } from '../game/themes';
import type {
  Beatmap,
  HitSoundPreference,
  JudgeMode,
  ThemeId,
  TrackListItem,
} from '../game/types';
import OffsetControls from './OffsetControls.vue';

defineProps<{
  open: boolean;
  muted: boolean;
  bgmVolume: number;
  sfxVolume: number;
  defaultFov: number;
  hitSound: HitSoundPreference;
  assist: boolean;
  autoPlay: boolean;
  offsetMs: number;
  inputOffsetMs: number;
  judgeMode: JudgeMode;
  speed: number;
  selectedTheme: 'auto' | ThemeId;
  sceneFxEnabled: boolean;
  smartLoudness: boolean;
  activePresetId: string;
  customBeatmap: Beatmap | null;
  customAudioName: string;
  trackList: TrackListItem[];
  previewingTrackId: string | null;
  trackInfo: {
    title: string;
    bpm?: number;
    beatCount: number;
    hasAudio: boolean;
    audioLabel: string;
  };
}>();

const emit = defineEmits<{
  close: [];
  toggleSound: [];
  setBgmVolume: [vol: number];
  setSfxVolume: [vol: number];
  setDefaultFov: [fov: number];
  setHitSound: [pref: HitSoundPreference];
  previewSfx: [];
  toggleTas: [];
  toggleAutoPlay: [];
  adjustOffset: [delta: number];
  setOffset: [value: number];
  adjustInputOffset: [delta: number];
  setInputOffset: [value: number];
  resetOffset: [];
  setJudgeMode: [mode: JudgeMode];
  setSpeed: [speed: number];
  selectTheme: [themeId: 'auto' | ThemeId];
  toggleSceneFx: [];
  toggleSmartLoudness: [];
  selectPreset: [presetId: string];
  importBeatmap: [rawText: string, fallbackTitle?: string];
  importAudio: [file: File];
  clearAudio: [];
  replaceTrackBeatmap: [trackId: string, rawText: string, fallbackTitle?: string];
  replaceTrackAudio: [trackId: string, file: File];
  resetTrack: [trackId: string];
  togglePreview: [trackId: string];
}>();

const beatmapFileInput = ref<HTMLInputElement | null>(null);
const audioFileInput = ref<HTMLInputElement | null>(null);
const trackBeatmapFileInput = ref<HTMLInputElement | null>(null);
const trackAudioFileInput = ref<HTMLInputElement | null>(null);
const pendingTrackId = ref<string | null>(null);
const activeTab = ref<'tracks' | 'play' | 'calib'>('tracks');
const jsonText = ref('');
const showPasteBox = ref(false);
const errorMsg = ref('');
const trackErrorMsg = ref('');

function triggerBeatmapUpload(): void {
  errorMsg.value = '';
  beatmapFileInput.value?.click();
}

function triggerAudioUpload(): void {
  errorMsg.value = '';
  audioFileInput.value?.click();
}

function triggerTrackBeatmapUpload(trackId: string): void {
  trackErrorMsg.value = '';
  pendingTrackId.value = trackId;
  trackBeatmapFileInput.value?.click();
}

function triggerTrackAudioUpload(trackId: string): void {
  trackErrorMsg.value = '';
  pendingTrackId.value = trackId;
  trackAudioFileInput.value?.click();
}

async function onTrackBeatmapFileChange(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  const targetId = pendingTrackId.value;
  input.value = '';
  pendingTrackId.value = null;
  if (!file || !targetId) return;
  try {
    const text = await file.text();
    const baseName = file.name.replace(/\.json$/i, '');
    emit('replaceTrackBeatmap', targetId, text, baseName);
    trackErrorMsg.value = '';
  } catch {
    trackErrorMsg.value = '读取乐谱文件失败，请重试';
  }
}

function onTrackAudioFileChange(e: Event): void {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  const targetId = pendingTrackId.value;
  input.value = '';
  pendingTrackId.value = null;
  if (!file || !targetId) return;
  emit('replaceTrackAudio', targetId, file);
}

async function onBeatmapFileChange(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const baseName = file.name.replace(/\.json$/i, '');
    emit('importBeatmap', text, baseName);
    errorMsg.value = '';
  } catch {
    errorMsg.value = '读取乐谱文件失败，请重试';
  }
}

function onAudioFileChange(e: Event): void {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  emit('importAudio', file);
}

function submitPastedJson(): void {
  if (!jsonText.value.trim()) {
    errorMsg.value = '请先粘贴乐谱 JSON 内容';
    return;
  }
  emit('importBeatmap', jsonText.value, '自定义乐谱');
}

function downloadTemplate(): void {
  const blob = new Blob([createSampleBeatmapJson()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'beatmap-template.json';
  a.click();
  URL.revokeObjectURL(url);
}

defineExpose({
  setError(msg: string) {
    errorMsg.value = msg;
  },
  clearError() {
    errorMsg.value = '';
  },
  setTrackError(msg: string) {
    trackErrorMsg.value = msg;
  },
  clearTrackError() {
    trackErrorMsg.value = '';
  },
});
</script>

<template>
  <div
    v-if="open"
    class="settings-backdrop"
    data-settings-panel
    role="dialog"
    aria-modal="true"
    aria-label="游戏设置与乐谱管理"
  >
    <div class="settings-sheet">
      <header class="settings-header">
        <h2>设置</h2>
        <div class="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="{ active: activeTab === 'tracks' }"
            :aria-selected="activeTab === 'tracks'"
            @click="activeTab = 'tracks'"
          >
            曲库
          </button>
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="{ active: activeTab === 'play' }"
            :aria-selected="activeTab === 'play'"
            @click="activeTab = 'play'"
          >
            玩法
          </button>
          <button
            type="button"
            role="tab"
            class="tab-btn"
            :class="{ active: activeTab === 'calib' }"
            :aria-selected="activeTab === 'calib'"
            @click="activeTab = 'calib'"
          >
            校准
          </button>
        </div>
        <button class="close-btn" type="button" aria-label="关闭设置" @click="emit('close')">
          ✕
        </button>
      </header>

      <div class="settings-body">
        <!-- Tab 1: 曲库与导入 -->
        <template v-if="activeTab === 'tracks'">
        <section class="card">
          <div class="track-summary">
            <div class="track-name">{{ trackInfo.title }}</div>
            <div class="track-meta">
              <span>{{ trackInfo.beatCount }} 拍</span>
              <span v-if="trackInfo.bpm">· {{ trackInfo.bpm }} BPM</span>
              <span>· {{ trackInfo.audioLabel }}</span>
            </div>
          </div>

          <div class="preset-list">
            <div
              v-for="track in trackList"
              :key="track.id"
              class="track-item"
              :class="{ active: activePresetId === track.id }"
            >
              <button
                type="button"
                class="track-select-btn"
                @click="emit('selectPreset', track.id)"
              >
                <div class="track-item-title">{{ track.label }}</div>
                <div class="track-item-meta">
                  <span>{{ track.beatCount }} 拍</span>
                  <span v-if="track.bpm">· {{ track.bpm }} BPM</span>
                  <span v-if="track.bestScore > 0" class="track-best">· 最高 {{ track.bestScore }}</span>
                  <span v-if="track.hasCustomAudio" class="track-tag">
                    {{ track.audioName }}
                  </span>
                </div>
              </button>
              <div class="track-actions">
                <button
                  type="button"
                  class="track-mini-btn"
                  :class="{ playing: previewingTrackId === track.id }"
                  :disabled="!track.hasAudio"
                  :title="track.hasAudio ? '试听' : '无音频'"
                  @click.stop="emit('togglePreview', track.id)"
                >
                  {{ previewingTrackId === track.id ? '■' : '▶' }}
                </button>
                <button
                  type="button"
                  class="track-mini-btn"
                  @click.stop="triggerTrackBeatmapUpload(track.id)"
                >
                  换谱
                </button>
                <button
                  type="button"
                  class="track-mini-btn"
                  @click.stop="triggerTrackAudioUpload(track.id)"
                >
                  换音
                </button>
                <button
                  v-if="track.hasCustomBeatmap || track.hasCustomAudio"
                  type="button"
                  class="track-mini-btn danger"
                  @click.stop="emit('resetTrack', track.id)"
                >
                  还原
                </button>
              </div>
            </div>
          </div>

          <input
            ref="trackBeatmapFileInput"
            type="file"
            accept=".json,application/json"
            class="sr-only"
            @change="onTrackBeatmapFileChange"
          />
          <input
            ref="trackAudioFileInput"
            type="file"
            accept="audio/*"
            class="sr-only"
            @change="onTrackAudioFileChange"
          />

          <p v-if="trackErrorMsg" class="error-msg" role="alert">{{ trackErrorMsg }}</p>
        </section>

        <section class="card">
          <div class="section-head">
            <span class="section-title">自定义导入</span>
            <div class="inline-links">
              <button class="link-btn" type="button" @click="showPasteBox = !showPasteBox">
                {{ showPasteBox ? '收起' : '粘贴 JSON' }}
              </button>
              <button class="link-btn" type="button" @click="downloadTemplate">模板</button>
            </div>
          </div>

          <div class="import-actions">
            <button class="action-btn primary" type="button" @click="triggerBeatmapUpload">
              导入谱面
            </button>
            <button class="action-btn" type="button" @click="triggerAudioUpload">
              导入音频
            </button>
          </div>

          <input
            ref="beatmapFileInput"
            type="file"
            accept=".json,application/json"
            class="sr-only"
            @change="onBeatmapFileChange"
          />
          <input
            ref="audioFileInput"
            type="file"
            accept="audio/*"
            class="sr-only"
            @change="onAudioFileChange"
          />

          <div v-if="customAudioName" class="audio-pill">
            <span class="audio-pill-name">{{ customAudioName }}</span>
            <button class="link-btn danger" type="button" @click="emit('clearAudio')">清除</button>
          </div>

          <div v-if="showPasteBox" class="paste-box">
            <textarea
              v-model="jsonText"
              rows="4"
              placeholder='{"title":"我的谱子","bpm":128,"taps":[0.5,1.0,1.5]}'
            />
            <button class="action-btn primary full" type="button" @click="submitPastedJson">
              加载谱面
            </button>
          </div>

          <p v-if="errorMsg" class="error-msg" role="alert">{{ errorMsg }}</p>
        </section>
        </template>

        <!-- Tab 2: 玩法、视觉与音频 -->
        <template v-else-if="activeTab === 'play'">
        <section class="card">
          <div class="section-title">主题</div>
          <div class="theme-grid">
            <button
              type="button"
              class="theme-chip"
              :class="{ active: selectedTheme === 'auto' }"
              @click="emit('selectTheme', 'auto')"
            >
              <span class="swatch-pair">
                <i style="background: #2f6fed" />
                <i style="background: #2f9e5f" />
              </span>
              <span>跟随</span>
            </button>
            <button
              v-for="tp in THEME_PRESETS"
              :key="tp.id"
              type="button"
              class="theme-chip"
              :class="{ active: selectedTheme === tp.id }"
              @click="emit('selectTheme', tp.id)"
            >
              <span class="swatch-pair" :style="{ background: tp.colors.sky, borderColor: tp.colors.border }">
                <i :style="{ background: tp.colors.accent }" />
                <i :style="{ background: tp.colors.success }" />
              </span>
              <span>{{ tp.name }}</span>
            </button>
          </div>
          <div class="switch-row" style="margin-top: 10px">
            <div>
              <div class="switch-label">场景特效</div>
              <div class="switch-desc">全屏烟花等谱面演出特效</div>
            </div>
            <button
              type="button"
              class="pill-toggle"
              :class="{ on: sceneFxEnabled }"
              :aria-pressed="sceneFxEnabled"
              @click="emit('toggleSceneFx')"
            >
              {{ sceneFxEnabled ? '开' : '关' }}
            </button>
          </div>
          <div class="volume-row">
            <div class="volume-head">
              <span class="switch-label">默认视野 (FOV)</span>
              <span class="inline-links">
                <span class="volume-val">{{ defaultFov }}%</span>
                <button
                  v-if="defaultFov !== 100"
                  class="link-btn"
                  type="button"
                  @click="emit('setDefaultFov', 100)"
                >
                  重置
                </button>
              </span>
            </div>
            <input
              type="range"
              min="70"
              max="160"
              step="5"
              class="volume-slider"
              :value="defaultFov"
              @input="emit('setDefaultFov', Number(($event.target as HTMLInputElement).value))"
            />
            <div class="switch-desc">数值越大视野越广（70%–160%）</div>
          </div>
        </section>

        <section class="card">
          <div class="switch-row">
            <div class="switch-label">声音</div>
            <button
              type="button"
              class="pill-toggle"
              :class="{ on: !muted }"
              :aria-pressed="!muted"
              @click="emit('toggleSound')"
            >
              {{ muted ? '关' : '开' }}
            </button>
          </div>

          <div class="volume-row">
            <div class="volume-head">
              <span class="switch-label">音乐</span>
              <span class="volume-val">{{ bgmVolume }}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              class="volume-slider"
              :value="bgmVolume"
              :disabled="muted"
              @input="emit('setBgmVolume', Number(($event.target as HTMLInputElement).value))"
            />
          </div>

          <div class="volume-row">
            <div class="volume-head">
              <span class="switch-label">音效</span>
              <span class="volume-val">{{ sfxVolume }}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              class="volume-slider"
              :value="sfxVolume"
              :disabled="muted"
              @input="emit('setSfxVolume', Number(($event.target as HTMLInputElement).value))"
              @change="emit('previewSfx')"
            />
          </div>

          <div class="switch-row">
            <div>
              <div class="switch-label">智能响度均衡</div>
              <div class="switch-desc">按原曲实时响度动态抬升拍子音效</div>
            </div>
            <button
              type="button"
              class="pill-toggle"
              :class="{ on: smartLoudness }"
              :aria-pressed="smartLoudness"
              @click="emit('toggleSmartLoudness')"
            >
              {{ smartLoudness ? '开' : '关' }}
            </button>
          </div>

          <div class="sub-block">
            <div class="switch-label">打击音</div>
            <div class="hitsound-grid">
              <button
                type="button"
                class="theme-chip hitsound-chip"
                :class="{ active: hitSound === 'auto' }"
                @click="emit('setHitSound', 'auto')"
              >
                跟随
              </button>
              <button
                v-for="preset in HIT_SOUND_PRESETS"
                :key="preset.id"
                type="button"
                class="theme-chip hitsound-chip"
                :class="{ active: hitSound === preset.id }"
                @click="emit('setHitSound', preset.id)"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>

          <div class="switch-row">
            <div>
              <div class="switch-label">TAS 纠错</div>
              <div class="switch-desc">漏拍自动兜底 · 补拍 0 分</div>
            </div>
            <button
              type="button"
              class="pill-toggle"
              :class="{ on: assist }"
              :aria-pressed="assist"
              @click="emit('toggleTas')"
            >
              {{ assist ? '开' : '关' }}
            </button>
          </div>

          <div class="switch-row">
            <div>
              <div class="switch-label">AUTO 演示</div>
              <div class="switch-desc">全程自动 · 不计入记录</div>
            </div>
            <button
              type="button"
              class="pill-toggle"
              :class="{ on: autoPlay }"
              :aria-pressed="autoPlay"
              @click="emit('toggleAutoPlay')"
            >
              {{ autoPlay ? '开' : '关' }}
            </button>
          </div>

          <div class="sub-block">
            <div class="switch-label">判定</div>
            <div class="judge-seg">
              <button
                type="button"
                class="seg-btn"
                :class="{ active: judgeMode === 'lenient' }"
                @click="emit('setJudgeMode', 'lenient')"
              >
                <b>宽松</b>
                <span>连错 3 次失败</span>
              </button>
              <button
                type="button"
                class="seg-btn"
                :class="{ active: judgeMode === 'strict' }"
                @click="emit('setJudgeMode', 'strict')"
              >
                <b>严格</b>
                <span>拍外即失败</span>
              </button>
            </div>
          </div>

          <div class="sub-block">
            <div class="switch-label">倍速</div>
            <div class="speed-grid">
              <button
                v-for="opt in SPEED_OPTIONS"
                :key="opt"
                type="button"
                class="theme-chip speed-chip"
                :class="{ active: speed === opt }"
                @click="emit('setSpeed', opt)"
              >
                {{ opt }}×
              </button>
            </div>
          </div>
        </section>
        </template>

        <!-- Tab 3: 延迟校准 -->
        <template v-else>
        <section class="card">
          <div class="section-head">
            <span class="section-title">延迟偏移</span>
            <button class="link-btn" type="button" @click="emit('resetOffset')">归零</button>
          </div>
          <OffsetControls
            :offset-ms="offsetMs"
            :input-offset-ms="inputOffsetMs"
            @adjust="(delta) => emit('adjustOffset', delta)"
            @set-offset="(val) => emit('setOffset', val)"
            @adjust-input="(delta) => emit('adjustInputOffset', delta)"
            @set-input-offset="(val) => emit('setInputOffset', val)"
            @beat-tick="emit('previewSfx')"
          />
        </section>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: color-mix(in srgb, var(--dsh-text, #111) 36%, transparent);
  backdrop-filter: blur(6px);
  cursor: default;
}

.settings-sheet {
  width: min(100%, 480px);
  min-height: min(62dvh, 460px);
  max-height: min(88dvh, 720px);
  display: flex;
  flex-direction: column;
  background: var(--dsh-surface, #fff);
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: calc(var(--dsh-radius, 12px) + 4px);
  box-shadow: 0 22px 54px color-mix(in srgb, var(--dsh-text, #111) 24%, transparent);
  overflow: hidden;
  animation: sheet-in 0.22s cubic-bezier(0.22, 1.2, 0.36, 1);
}

.settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--dsh-border, #e5e5e5);
}

.settings-header h2 {
  margin: 0;
  font-size: 16px;
  color: var(--dsh-text, #111);
}

.tab-bar {
  display: inline-flex;
  padding: 3px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-text, #111) 7%, transparent);
  gap: 2px;
}

.tab-btn {
  padding: 5px 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}

.tab-btn.active {
  background: var(--dsh-surface, #fff);
  color: var(--dsh-accent, #2f6fed);
  box-shadow: 0 1px 4px color-mix(in srgb, var(--dsh-text, #111) 12%, transparent);
}

.inline-links {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.judge-seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 6px;
}

.seg-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 10px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text-2, #555);
  cursor: pointer;
  font-family: var(--dsh-font, system-ui, sans-serif);
}

.seg-btn b {
  font-size: 13px;
  color: var(--dsh-text, #111);
}

.seg-btn span {
  font-size: 11px;
  color: var(--dsh-text-3, #888);
}

.seg-btn.active {
  border-color: var(--dsh-accent, #2f6fed);
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 10%, var(--dsh-surface, #fff));
}

.seg-btn.active b {
  color: var(--dsh-accent, #2f6fed);
}

.close-btn {
  width: 36px;
  height: 36px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: transparent;
  color: var(--dsh-text-2, #555);
  cursor: pointer;
  font-size: 15px;
}

.close-btn:hover {
  background: var(--dsh-bg, #f5f6f8);
}

.settings-body {
  padding: 14px 18px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  user-select: text;
  -webkit-user-select: text;
}

.card {
  padding: 12px 14px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: var(--dsh-radius, 12px);
  background: color-mix(in srgb, var(--dsh-bg, #f5f6f8) 45%, var(--dsh-surface, #fff));
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.section-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--dsh-text, #111);
  margin-bottom: 8px;
}

.section-head .section-title {
  margin-bottom: 0;
}

.track-summary {
  margin-bottom: 10px;
}

.track-name {
  font-size: 15px;
  font-weight: 700;
  color: var(--dsh-text, #111);
}

.track-meta {
  margin-top: 3px;
  font-size: 12px;
  color: var(--dsh-text-2, #555);
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.preset-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 300px;
  overflow-y: auto;
  padding-right: 2px;
  overscroll-behavior: contain;
}

.track-item {
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 10px;
  background: var(--dsh-surface, #fff);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.track-item.active {
  border-color: var(--dsh-accent, #2f6fed);
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 8%, var(--dsh-surface, #fff));
}

.track-select-btn {
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: inherit;
}

.track-item-title {
  font: 600 13px / 1.35 var(--dsh-font, system-ui, sans-serif);
  color: var(--dsh-text, #111);
}

.track-item.active .track-item-title {
  color: var(--dsh-accent, #2f6fed);
}

.track-item-meta {
  margin-top: 2px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--dsh-text-2, #555);
}

.track-best {
  font-weight: 700;
  color: var(--dsh-warning, #e59a24);
}

.track-tag {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-success, #2f9e5f) 14%, transparent);
  color: var(--dsh-success, #2f9e5f);
  font-weight: 600;
}

.track-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.track-mini-btn {
  padding: 4px 9px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-bg, #f5f6f8) 65%, var(--dsh-surface, #fff));
  color: var(--dsh-text-2, #555);
  font: 600 11px / 1.2 var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.track-mini-btn:hover:not(:disabled) {
  border-color: var(--dsh-accent, #2f6fed);
  color: var(--dsh-accent, #2f6fed);
}

.track-mini-btn.playing {
  background: var(--dsh-accent, #2f6fed);
  border-color: transparent;
  color: var(--dsh-on-accent, #fff);
}

.track-mini-btn.danger {
  color: var(--dsh-danger, #d64545);
}

.track-mini-btn.danger:hover:not(:disabled) {
  border-color: var(--dsh-danger, #d64545);
  color: var(--dsh-danger, #d64545);
}

.track-mini-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.preset-btn {
  width: 100%;
  text-align: left;
  padding: 9px 12px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 10px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text, #111);
  font: 600 13px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.preset-btn.active {
  border-color: var(--dsh-accent, #2f6fed);
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 10%, var(--dsh-surface, #fff));
  color: var(--dsh-accent, #2f6fed);
}

.import-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.action-btn {
  min-height: 40px;
  padding: 0 12px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 10px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text, #111);
  font: 600 13px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.action-btn.primary {
  background: var(--dsh-accent, #2f6fed);
  border-color: transparent;
  color: var(--dsh-on-accent, #fff);
}

.action-btn.full {
  width: 100%;
  margin-top: 8px;
}

.audio-pill {
  margin-top: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsh-success, #2f9e5f) 12%, transparent);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--dsh-text, #111);
}

.audio-pill-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.paste-toggle {
  margin-top: 8px;
}

.paste-box {
  margin-top: 8px;
}

.paste-box textarea {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 8px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text, #111);
  font: 500 12px / 1.45 var(--dsh-mono, ui-monospace, monospace);
  resize: vertical;
}

.link-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--dsh-accent, #2f6fed);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.link-btn.danger {
  color: var(--dsh-danger, #d64545);
}

.error-msg {
  margin: 8px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsh-danger, #d64545) 12%, transparent);
  color: var(--dsh-danger, #d64545);
  font-size: 12px;
}

.format-hint {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--dsh-text-3, #888);
}

.format-hint code {
  font-family: var(--dsh-mono, ui-monospace, monospace);
  padding: 1px 4px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsh-text, #111) 7%, transparent);
  color: var(--dsh-text-2, #555);
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
}

.switch-row + .switch-row {
  border-top: 1px solid var(--dsh-border, #e5e5e5);
  margin-top: 6px;
  padding-top: 10px;
}

.switch-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsh-text, #111);
}

.switch-desc {
  margin-top: 2px;
  font-size: 11px;
  color: var(--dsh-text-3, #888);
}

.pill-toggle {
  min-width: 56px;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.pill-toggle.on {
  background: var(--dsh-accent, #2f6fed);
  border-color: transparent;
  color: var(--dsh-on-accent, #fff);
}

.sub-block {
  border-top: 1px solid var(--dsh-border, #e5e5e5);
  margin-top: 8px;
  padding-top: 10px;
}

.mode-list {
  margin-top: 6px;
}

.speed-grid {
  margin-top: 6px;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.speed-chip {
  justify-content: center;
  font-family: var(--dsh-mono, ui-monospace, monospace);
}

.volume-row {
  padding: 6px 0 4px;
}

.volume-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.volume-val {
  font: 700 12px / 1 var(--dsh-mono, ui-monospace, monospace);
  color: var(--dsh-text-2, #555);
  font-variant-numeric: tabular-nums;
}

.volume-slider {
  width: 100%;
  accent-color: var(--dsh-accent, #2f6fed);
  cursor: pointer;
}

.volume-slider:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.hitsound-grid {
  margin-top: 6px;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.hitsound-chip {
  justify-content: center;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.theme-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 10px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text, #111);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.theme-chip.active {
  border-color: var(--dsh-accent, #2f6fed);
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 12%, var(--dsh-surface, #fff));
  color: var(--dsh-accent, #2f6fed);
}

.swatch-pair {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  background: var(--dsh-bg, #f5f6f8);
}

.swatch-pair i {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 999px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

@keyframes sheet-in {
  0% {
    opacity: 0;
    transform: translateY(12px) scale(0.96);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
</style>
