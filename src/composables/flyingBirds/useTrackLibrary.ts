import { computed, ref, type Ref } from 'vue';
import type { SoundEngine } from '../../game/audio';
import {
  countBeatmapTaps,
  parseBeatmapJson,
  PRESET_BEATMAPS,
} from '../../game/beatmapLoader';
import { getActiveBeatmap } from '../../game/level';
import { clamp, storage } from '../../game/storage';
import { t } from '../../i18n';
import type { Beatmap, SimulationState, TrackListItem, TrackRecord } from '../../game/types';

export interface TrackLibraryDeps {
  sim: SimulationState;
  sound: SoundEngine;
  muted: Ref<boolean>;
  bgmVolume: Ref<number>;
  showToast: (text: string) => void;
  refreshReadyState: () => void;
}

export function useTrackLibrary(deps: TrackLibraryDeps) {
  const { sim, sound, muted, bgmVolume, showToast, refreshReadyState } = deps;

  const best = ref(0);
  const bestScoreVersion = ref(0);
  const trackRecord = ref<TrackRecord | null>(null);
  const activePresetId = ref<string>('nanatsukaze');
  const customBeatmap = ref<Beatmap | null>(null);
  const presetBeatmapOverrides = ref<Record<string, Beatmap>>({});
  const presetAudioOverrides = ref<Record<string, { url: string; name: string }>>({});
  const previewingTrackId = ref<string | null>(null);
  let previewAudio: HTMLAudioElement | null = null;

  const customAudioName = computed(
    () => presetAudioOverrides.value[activePresetId.value]?.name ?? '',
  );

  function resolveBeatmapForId(trackId: string): Beatmap {
    let base: Beatmap;
    if (trackId === 'custom' && customBeatmap.value) {
      base = customBeatmap.value;
    } else {
      const found = PRESET_BEATMAPS.find((p) => p.id === trackId);
      const original = found ? found.beatmap : getActiveBeatmap();
      const override = presetBeatmapOverrides.value[trackId];
      if (override) {
        base = override.audioUrl ? override : { ...override, audioUrl: original.audioUrl };
      } else {
        base = original;
      }
    }
    const audioOverride = presetAudioOverrides.value[trackId];
    if (audioOverride) {
      return { ...base, audioUrl: audioOverride.url };
    }
    return base;
  }

  const activeBeatmap = computed<Beatmap>(() => resolveBeatmapForId(activePresetId.value));

  function bestScoreStorageKey(trackId = activePresetId.value, title?: string): string {
    if (trackId === 'custom') {
      const t = title ?? customBeatmap.value?.title ?? activeBeatmap.value.title ?? '自定义乐谱';
      return `bestScore:custom:${t}`;
    }
    return `bestScore:${trackId}`;
  }

  function readTrackBestScore(trackId: string, title?: string): number {
    const raw = storage.get(bestScoreStorageKey(trackId, title), '0');
    return Math.max(0, parseInt(raw, 10) || 0);
  }

  function recordStorageKey(): string {
    if (activePresetId.value === 'custom') {
      return `record:custom:${activeBeatmap.value.title || '自定义乐谱'}`;
    }
    return `record:${activePresetId.value}`;
  }

  function loadTrackBest(): void {
    best.value = readTrackBestScore(activePresetId.value, activeBeatmap.value.title);
  }

  function loadTrackRecord(): void {
    const raw = storage.get(recordStorageKey(), '');
    if (!raw) {
      trackRecord.value = null;
      return;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<TrackRecord>;
      if (
        typeof parsed.progress === 'number' &&
        typeof parsed.accuracy === 'number' &&
        typeof parsed.cleared === 'boolean'
      ) {
        trackRecord.value = {
          progress: parsed.progress,
          accuracy: parsed.accuracy,
          cleared: parsed.cleared,
        };
        return;
      }
    } catch {
      // Ignore malformed stored record
    }
    trackRecord.value = null;
  }

  function saveTrackRecord(prog: number, acc: number, didWin: boolean): boolean {
    if (sim.usedAuto || sim.autoPlay || sim.usedAssist || sim.assist) return false;
    const old = trackRecord.value;
    const nextRec: TrackRecord = {
      progress: Math.max(old?.progress ?? 0, prog),
      accuracy: didWin ? Math.max(old?.accuracy ?? 0, acc) : (old?.accuracy ?? 0),
      cleared: Boolean(old?.cleared || didWin),
    };
    const isNew =
      !old ||
      nextRec.progress > old.progress ||
      (didWin && nextRec.accuracy > old.accuracy) ||
      (didWin && !old.cleared);
    trackRecord.value = nextRec;
    storage.set(recordStorageKey(), JSON.stringify(nextRec));
    return isNew;
  }

  function updateBestRecord(): boolean {
    if (sim.score > best.value) {
      best.value = sim.score;
      storage.set(bestScoreStorageKey(), best.value);
      bestScoreVersion.value += 1;
      return true;
    }
    return false;
  }

  const trackList = computed<TrackListItem[]>(() => {
    void bestScoreVersion.value;
    const items: TrackListItem[] = PRESET_BEATMAPS.map((preset) => {
      const resolved = resolveBeatmapForId(preset.id);
      const beatmapOverride = presetBeatmapOverrides.value[preset.id];
      const audioOverride = presetAudioOverrides.value[preset.id];
      const label = beatmapOverride?.title?.trim() || preset.label;
      return {
        id: preset.id,
        label,
        beatCount: countBeatmapTaps(resolved),
        bpm: resolved.bpm,
        hasAudio: Boolean(resolved.audioUrl),
        audioName: audioOverride?.name ?? '',
        hasCustomBeatmap: Boolean(beatmapOverride),
        hasCustomAudio: Boolean(audioOverride),
        bestScore: readTrackBestScore(preset.id),
      };
    });

    if (customBeatmap.value) {
      const resolved = resolveBeatmapForId('custom');
      const audioOverride = presetAudioOverrides.value.custom;
      const customTitle = customBeatmap.value.title?.trim() || t('tracks.customDefaultTitle');
      items.push({
        id: 'custom',
        label: customTitle,
        beatCount: countBeatmapTaps(resolved),
        bpm: resolved.bpm,
        hasAudio: Boolean(resolved.audioUrl),
        audioName: audioOverride?.name ?? '',
        hasCustomBeatmap: false,
        hasCustomAudio: Boolean(audioOverride),
        bestScore: readTrackBestScore('custom', customTitle),
      });
    }

    return items;
  });

  const activeTrackInfo = computed(() => {
    const bm = activeBeatmap.value;
    const rawTitle = bm.title?.trim() || '';
    const audioOverride = presetAudioOverrides.value[activePresetId.value];
    return {
      title: rawTitle || t('tracks.untitled'),
      rawTitle,
      bpm: bm.bpm,
      beatCount: countBeatmapTaps(bm),
      hasAudio: Boolean(bm.audioUrl),
      audioLabel: audioOverride
        ? audioOverride.name || t('tracks.localAudio')
        : bm.audioUrl
          ? t('tracks.builtinAudio')
          : t('tracks.noAudio'),
    };
  });

  function stopPreviewAudio(): void {
    if (previewAudio) {
      previewAudio.pause();
      previewAudio.onended = null;
      previewAudio.onerror = null;
      previewAudio.src = '';
      previewAudio = null;
    }
    previewingTrackId.value = null;
  }

  function syncPreviewAudioState(): void {
    if (!previewAudio) return;
    previewAudio.muted = muted.value;
    previewAudio.volume = clamp(bgmVolume.value / 100, 0, 1);
  }

  function togglePreviewTrack(trackId: string): void {
    if (previewingTrackId.value === trackId) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const bm = resolveBeatmapForId(trackId);
    if (!bm.audioUrl) {
      showToast(t('toast.noAudioPreview'));
      return;
    }
    sound.unlock();
    const audio = new Audio(bm.audioUrl);
    audio.muted = muted.value;
    audio.volume = clamp(bgmVolume.value / 100, 0, 1);
    audio.onended = () => {
      if (previewAudio === audio) {
        previewingTrackId.value = null;
        previewAudio = null;
      }
    };
    audio.onerror = () => {
      if (previewAudio === audio) {
        stopPreviewAudio();
        showToast(t('toast.previewLoadFailed'));
      }
    };
    previewAudio = audio;
    previewingTrackId.value = trackId;
    void audio.play().catch(() => {
      if (previewAudio === audio) {
        stopPreviewAudio();
        showToast(t('toast.previewBlocked'));
      }
    });
  }

  function persistPresetBeatmapOverrides(): void {
    storage.set('presetBeatmapOverrides', JSON.stringify(presetBeatmapOverrides.value));
  }

  function selectPreset(presetId: string): void {
    if (presetId === 'custom' && !customBeatmap.value) return;
    activePresetId.value = presetId;
    storage.set('presetId', presetId);
    refreshReadyState();
    showToast(t('toast.switchedTrack', { title: activeTrackInfo.value.title }));
  }

  function importBeatmapText(
    rawText: string,
    fallbackTitle?: string,
  ): { ok: boolean; error?: string } {
    const parsed = parseBeatmapJson(rawText, fallbackTitle);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    customBeatmap.value = parsed.beatmap;
    activePresetId.value = 'custom';
    storage.set('presetId', 'custom');
    storage.set('customBeatmap', JSON.stringify(parsed.beatmap));
    refreshReadyState();
    showToast(
      t('toast.importedBeatmap', {
        title: parsed.beatmap.title || t('tracks.customDefaultTitle'),
      }),
    );
    return { ok: true };
  }

  function replaceTrackBeatmap(
    trackId: string,
    rawText: string,
    fallbackTitle?: string,
  ): { ok: boolean; error?: string } {
    if (trackId === 'custom') {
      return importBeatmapText(rawText, fallbackTitle);
    }
    const preset = PRESET_BEATMAPS.find((p) => p.id === trackId);
    if (!preset) {
      return { ok: false, error: t('tracks.errTargetNotFound') };
    }
    const parsed = parseBeatmapJson(rawText, fallbackTitle || preset.beatmap.title || preset.label);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    const nextBeatmap: Beatmap = parsed.beatmap.audioUrl
      ? parsed.beatmap
      : { ...parsed.beatmap, audioUrl: preset.beatmap.audioUrl };
    presetBeatmapOverrides.value = {
      ...presetBeatmapOverrides.value,
      [trackId]: nextBeatmap,
    };
    persistPresetBeatmapOverrides();
    if (activePresetId.value === trackId) {
      refreshReadyState();
    }
    showToast(t('toast.replacedBeatmap', { title: nextBeatmap.title || preset.label }));
    return { ok: true };
  }

  function replaceTrackAudio(trackId: string, file: File): void {
    const prev = presetAudioOverrides.value[trackId];
    if (prev) {
      URL.revokeObjectURL(prev.url);
    }
    const url = URL.createObjectURL(file);
    presetAudioOverrides.value = {
      ...presetAudioOverrides.value,
      [trackId]: { url, name: file.name },
    };
    if (previewingTrackId.value === trackId) {
      stopPreviewAudio();
    }
    if (activePresetId.value === trackId) {
      sound.prepareBgm(url);
      if (sim.mode === 'ready' || sim.mode === 'over') {
        refreshReadyState();
      }
    }
    showToast(t('toast.replacedAudio', { name: file.name }));
  }

  function clearTrackAudio(trackId: string): void {
    const prev = presetAudioOverrides.value[trackId];
    if (!prev) return;
    URL.revokeObjectURL(prev.url);
    const next = { ...presetAudioOverrides.value };
    delete next[trackId];
    presetAudioOverrides.value = next;
    if (previewingTrackId.value === trackId) {
      stopPreviewAudio();
    }
    if (activePresetId.value === trackId) {
      sound.stopBgm();
      if (sim.mode === 'ready' || sim.mode === 'over') {
        refreshReadyState();
      }
    }
    showToast(t('toast.clearedAudio'));
  }

  function resetTrackCustomization(trackId: string): void {
    let changed = false;
    if (presetBeatmapOverrides.value[trackId]) {
      const nextBm = { ...presetBeatmapOverrides.value };
      delete nextBm[trackId];
      presetBeatmapOverrides.value = nextBm;
      persistPresetBeatmapOverrides();
      changed = true;
    }
    const prevAudio = presetAudioOverrides.value[trackId];
    if (prevAudio) {
      URL.revokeObjectURL(prevAudio.url);
      const nextAudio = { ...presetAudioOverrides.value };
      delete nextAudio[trackId];
      presetAudioOverrides.value = nextAudio;
      changed = true;
    }
    if (!changed) return;
    if (previewingTrackId.value === trackId) {
      stopPreviewAudio();
    }
    if (activePresetId.value === trackId) {
      sound.stopBgm();
      refreshReadyState();
    }
    showToast(t('toast.restoredDefault'));
  }

  function importAudioFile(file: File): void {
    replaceTrackAudio(activePresetId.value, file);
  }

  function clearCustomAudio(): void {
    clearTrackAudio(activePresetId.value);
  }

  function restorePersistedTracks(): void {
    const savedCustom = storage.get('customBeatmap', '');
    if (savedCustom) {
      const parsed = parseBeatmapJson(savedCustom);
      if (parsed.ok) {
        customBeatmap.value = parsed.beatmap;
      }
    }
    const savedOverrides = storage.get('presetBeatmapOverrides', '');
    if (savedOverrides) {
      try {
        const rawMap = JSON.parse(savedOverrides) as Record<string, unknown>;
        if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
          const restored: Record<string, Beatmap> = {};
          for (const [id, val] of Object.entries(rawMap)) {
            if (!PRESET_BEATMAPS.some((p) => p.id === id)) continue;
            const parsed = parseBeatmapJson(JSON.stringify(val));
            if (parsed.ok) {
              restored[id] = parsed.beatmap;
            }
          }
          presetBeatmapOverrides.value = restored;
        }
      } catch {
        // Ignore malformed overrides
      }
    }
    const savedPreset = storage.get('presetId', 'nanatsukaze');
    if (
      savedPreset === 'custom'
        ? Boolean(customBeatmap.value)
        : PRESET_BEATMAPS.some((p) => p.id === savedPreset)
    ) {
      activePresetId.value = savedPreset;
    }
  }

  function disposeTrackAudioUrls(): void {
    stopPreviewAudio();
    for (const item of Object.values(presetAudioOverrides.value)) {
      URL.revokeObjectURL(item.url);
    }
    presetAudioOverrides.value = {};
  }

  return {
    best,
    trackRecord,
    activePresetId,
    customBeatmap,
    customAudioName,
    activeBeatmap,
    trackList,
    activeTrackInfo,
    previewingTrackId,
    loadTrackBest,
    loadTrackRecord,
    saveTrackRecord,
    updateBestRecord,
    stopPreviewAudio,
    syncPreviewAudioState,
    togglePreviewTrack,
    selectPreset,
    importBeatmapText,
    replaceTrackBeatmap,
    replaceTrackAudio,
    clearTrackAudio,
    resetTrackCustomization,
    importAudioFile,
    clearCustomAudio,
    restorePersistedTracks,
    disposeTrackAudioUrls,
  };
}
