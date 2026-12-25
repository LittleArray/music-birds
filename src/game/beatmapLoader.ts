import { NANATSUKAZE_BEATMAP } from './beatmaps/nanatsukaze';
import { DEFAULT_BEATMAP } from './constants';
import type { Beatmap, BeatmapSection } from './types';

export interface ParsedBeatmapResult {
  ok: true;
  beatmap: Beatmap;
  beatCount: number;
}

export interface ParsedBeatmapError {
  ok: false;
  error: string;
}

export type BeatmapParseOutcome = ParsedBeatmapResult | ParsedBeatmapError;

export interface PresetBeatmapEntry {
  id: string;
  label: string;
  beatmap: Beatmap;
}

export const PRESET_BEATMAPS: PresetBeatmapEntry[] = [
  {
    id: 'nanatsukaze',
    label: '空耳 - ナナツカゼ（Demucs 低频鼓点）',
    beatmap: NANATSUKAZE_BEATMAP,
  },
  {
    id: 'default',
    label: '内置练习谱（多段变速 32 拍）',
    beatmap: {
      title: '内置练习谱',
      bpm: 120,
      ...DEFAULT_BEATMAP,
    },
  },
];

export function countBeatmapTaps(bm: Beatmap): number {
  if (Array.isArray(bm.taps) && bm.taps.length > 0) {
    return bm.taps.length;
  }
  if (Array.isArray(bm.sections) && bm.sections.length > 0) {
    return bm.sections.reduce((acc, s) => acc + Math.max(1, Math.floor(Number(s.beats) || 0)), 0);
  }
  return 0;
}

/**
 * Validates and normalizes an imported JSON beatmap object.
 * Supports either `taps: number[]` (seconds) or `sections: { bpm, beats }[]`.
 */
export function parseBeatmapJson(rawText: string, fallbackTitle = '自定义乐谱'): BeatmapParseOutcome {
  let data: unknown;
  try {
    data = JSON.parse(rawText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'JSON 语法无效';
    return { ok: false, error: `JSON 解析失败：${msg}` };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: '乐谱根节点必须是 JSON 对象（{ ... }）' };
  }

  const obj = data as Record<string, unknown>;
  const title =
    typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : fallbackTitle;
  const offset = typeof obj.offset === 'number' && Number.isFinite(obj.offset) ? obj.offset : 0;
  const bpm =
    typeof obj.bpm === 'number' && Number.isFinite(obj.bpm) && obj.bpm > 0 ? obj.bpm : undefined;
  const audioUrl =
    typeof obj.audioUrl === 'string' && obj.audioUrl.trim() ? obj.audioUrl.trim() : undefined;

  const hasTaps = Array.isArray(obj.taps) && obj.taps.length > 0;
  const hasSections = Array.isArray(obj.sections) && obj.sections.length > 0;

  if (!hasTaps && !hasSections) {
    return {
      ok: false,
      error: '乐谱必须包含非空的 "taps"（秒数数组）或 "sections"（BPM 分段数组）',
    };
  }

  if (hasTaps) {
    const rawTaps = obj.taps as unknown[];
    const taps: number[] = [];
    for (let i = 0; i < rawTaps.length; i++) {
      const val = Number(rawTaps[i]);
      if (!Number.isFinite(val) || val < 0) {
        return { ok: false, error: `taps[${i}] 必须是非负数字（单位：秒）` };
      }
      taps.push(val);
    }
    taps.sort((a, b) => a - b);
    const beatmap: Beatmap = { title, bpm, offset, audioUrl, taps };
    return { ok: true, beatmap, beatCount: taps.length };
  }

  const rawSections = obj.sections as unknown[];
  const sections: BeatmapSection[] = [];
  for (let i = 0; i < rawSections.length; i++) {
    const item = rawSections[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `sections[${i}] 必须是包含 bpm 和 beats 的对象` };
    }
    const sec = item as Record<string, unknown>;
    const secBpm = Number(sec.bpm);
    const secBeats = Math.floor(Number(sec.beats));
    if (!Number.isFinite(secBpm) || secBpm < 20 || secBpm > 600) {
      return { ok: false, error: `sections[${i}].bpm 必须在 20 ~ 600 之间` };
    }
    if (!Number.isFinite(secBeats) || secBeats < 1 || secBeats > 1024) {
      return { ok: false, error: `sections[${i}].beats 必须是 1 ~ 1024 的整数` };
    }
    sections.push({ bpm: secBpm, beats: secBeats });
  }

  const beatmap: Beatmap = { title, bpm: bpm ?? sections[0].bpm, offset, audioUrl, sections };
  return { ok: true, beatmap, beatCount: countBeatmapTaps(beatmap) };
}

export function createSampleBeatmapJson(): string {
  const sample: Beatmap = {
    title: '示例乐谱（自定义）',
    bpm: 120,
    offset: 0,
    taps: [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0],
  };
  return JSON.stringify(sample, null, 2);
}
