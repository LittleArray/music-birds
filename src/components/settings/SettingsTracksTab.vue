<script setup lang="ts">
import { ref } from 'vue';
import { createSampleBeatmapJson } from '../../game/beatmapLoader';
import type { Beatmap, TrackListItem } from '../../game/types';
import { useI18n } from '../../i18n';

const { t } = useI18n();

defineProps<{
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
  errorMsg: string;
  trackErrorMsg: string;
}>();

const emit = defineEmits<{
  selectPreset: [presetId: string];
  importBeatmap: [rawText: string, fallbackTitle?: string];
  importAudio: [file: File];
  clearAudio: [];
  replaceTrackBeatmap: [trackId: string, rawText: string, fallbackTitle?: string];
  replaceTrackAudio: [trackId: string, file: File];
  resetTrack: [trackId: string];
  togglePreview: [trackId: string];
  'update:errorMsg': [msg: string];
  'update:trackErrorMsg': [msg: string];
}>();

const beatmapFileInput = ref<HTMLInputElement | null>(null);
const audioFileInput = ref<HTMLInputElement | null>(null);
const trackBeatmapFileInput = ref<HTMLInputElement | null>(null);
const trackAudioFileInput = ref<HTMLInputElement | null>(null);
const pendingTrackId = ref<string | null>(null);
const jsonText = ref('');
const showPasteBox = ref(false);

function triggerBeatmapUpload(): void {
  emit('update:errorMsg', '');
  beatmapFileInput.value?.click();
}

function triggerAudioUpload(): void {
  emit('update:errorMsg', '');
  audioFileInput.value?.click();
}

function triggerTrackBeatmapUpload(trackId: string): void {
  emit('update:trackErrorMsg', '');
  pendingTrackId.value = trackId;
  trackBeatmapFileInput.value?.click();
}

function triggerTrackAudioUpload(trackId: string): void {
  emit('update:trackErrorMsg', '');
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
    emit('update:trackErrorMsg', '');
  } catch {
    emit('update:trackErrorMsg', t('tracks.errReadFile'));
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
    emit('update:errorMsg', '');
  } catch {
    emit('update:errorMsg', t('tracks.errReadFile'));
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
    emit('update:errorMsg', t('tracks.errEmptyJson'));
    return;
  }
  emit('importBeatmap', jsonText.value, t('tracks.customDefaultTitle'));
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
</script>

<template>
  <section class="card">
    <div class="track-summary">
      <div class="track-name">{{ trackInfo.title }}</div>
      <div class="track-meta">
        <span>{{ t('tracks.beats', { count: trackInfo.beatCount }) }}</span>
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
            <span>{{ t('tracks.beats', { count: track.beatCount }) }}</span>
            <span v-if="track.bpm">· {{ track.bpm }} BPM</span>
            <span v-if="track.bestScore > 0" class="track-best">
              {{ t('tracks.bestScore', { score: track.bestScore }) }}
            </span>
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
            :title="track.hasAudio ? t('tracks.preview') : t('tracks.noAudio')"
            @click.stop="emit('togglePreview', track.id)"
          >
            {{ previewingTrackId === track.id ? '■' : '▶' }}
          </button>
          <button
            type="button"
            class="track-mini-btn"
            @click.stop="triggerTrackBeatmapUpload(track.id)"
          >
            {{ t('tracks.replaceBeatmap') }}
          </button>
          <button
            type="button"
            class="track-mini-btn"
            @click.stop="triggerTrackAudioUpload(track.id)"
          >
            {{ t('tracks.replaceAudio') }}
          </button>
          <button
            v-if="track.hasCustomBeatmap || track.hasCustomAudio"
            type="button"
            class="track-mini-btn danger"
            @click.stop="emit('resetTrack', track.id)"
          >
            {{ t('common.restore') }}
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
      <span class="section-title">{{ t('tracks.customImport') }}</span>
      <div class="inline-links">
        <button class="link-btn" type="button" @click="showPasteBox = !showPasteBox">
          {{ showPasteBox ? t('tracks.collapse') : t('tracks.pasteJson') }}
        </button>
        <button class="link-btn" type="button" @click="downloadTemplate">
          {{ t('tracks.template') }}
        </button>
      </div>
    </div>

    <div class="import-actions">
      <button class="action-btn primary" type="button" @click="triggerBeatmapUpload">
        {{ t('tracks.importBeatmap') }}
      </button>
      <button class="action-btn" type="button" @click="triggerAudioUpload">
        {{ t('tracks.importAudio') }}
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
      <button class="link-btn danger" type="button" @click="emit('clearAudio')">
        {{ t('common.clear') }}
      </button>
    </div>

    <div v-if="showPasteBox" class="paste-box">
      <textarea
        v-model="jsonText"
        rows="4"
        :placeholder="t('tracks.pastePlaceholder')"
      />
      <button class="action-btn primary full" type="button" @click="submitPastedJson">
        {{ t('tracks.loadBeatmap') }}
      </button>
    </div>

    <p v-if="errorMsg" class="error-msg" role="alert">{{ errorMsg }}</p>
  </section>
</template>

<style scoped>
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
}

.inline-links {
  display: inline-flex;
  align-items: center;
  gap: 10px;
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

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>
