import { NANATSUKAZE_BEATMAP } from './beatmaps/nanatsukaze';
import { HENCEFORTH_BEATMAP } from './beatmaps/henceforth';
import { M3_LES_APOLLO_BEATMAP } from './beatmaps/m3-les-apollo';
import { TIWATE_FOLK_BEATMAP } from './beatmaps/tiwate-folk';
import { AT_THE_EDGE_BEATMAP } from './beatmaps/at-the-edge';
import { DOU_DEMO_II_YA_BEATMAP } from './beatmaps/dou-demo-ii-ya';
import { JOURNEY_BEATMAP } from './beatmaps/journey';
import { LAST_DAY_BEATMAP } from './beatmaps/last-day';
import { MAKE_A_MOVE_BEATMAP } from './beatmaps/make-a-move';
import { MONTAGEM_SIN_NADA_BEATMAP } from './beatmaps/montagem-sin-nada';
import { NEMURENAI_YORU_BEATMAP } from './beatmaps/nemurenai-yoru';
import { SEASIDE_STEPS_BEATMAP } from './beatmaps/seaside-steps';
import { SHANA_BEATMAP } from './beatmaps/shana';
import { YIMENG_QIANXIAO_BEATMAP } from './beatmaps/yimeng-qianxiao';
import { ZIZAI_FREE_BEATMAP } from './beatmaps/zizai-free';
import { XIAO_TUAN_YUAN_BEATMAP } from './beatmaps/xiao-tuan-yuan';
import { DEFAULT_BEATMAP, VALID_HIT_SOUND_IDS } from './constants';
import { VALID_THEME_IDS } from './themes';
import type {
  Beatmap,
  BeatmapSection,
  BeatText,
  BeatTextColor,
  CameraEasing,
  CameraEvent,
  HitSoundId,
  HitSoundSection,
  SceneEffectEvent,
  SceneEffectId,
  ThemeId,
} from './types';

const VALID_SCENE_EFFECTS: ReadonlySet<string> = new Set<SceneEffectId>(['grandFireworks']);

const VALID_BEAT_TEXT_COLORS: ReadonlySet<string> = new Set<BeatTextColor>([
  'accent',
  'warning',
  'success',
  'danger',
  'text',
]);

const VALID_EASINGS: ReadonlySet<string> = new Set<CameraEasing>([
  'linear',
  'easeIn',
  'easeOut',
  'easeInOut',
  'elastic',
  'backOut',
]);

const VALID_FLASH_COLORS = new Set(['accent', 'warning', 'danger', 'white']);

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
    id: 'henceforth',
    label: 'Henceforth (feat. IA) - Orangestar',
    beatmap: HENCEFORTH_BEATMAP,
  },
  {
    id: 'm3-les-apollo',
    label: 'M3 - Les Apollo',
    beatmap: M3_LES_APOLLO_BEATMAP,
  },
  {
    id: 'tiwate-folk',
    label: '提瓦特民谣',
    beatmap: TIWATE_FOLK_BEATMAP,
  },
  {
    id: 'nanatsukaze',
    label: '空耳 - ナナツカゼ',
    beatmap: NANATSUKAZE_BEATMAP,
  },
  {
    id: 'yimeng-qianxiao',
    label: '一梦千宵 - 苏逸 / 洛天依',
    beatmap: YIMENG_QIANXIAO_BEATMAP,
  },
  {
    id: 'zizai-free',
    label: '自在 (Free) - BUTON',
    beatmap: ZIZAI_FREE_BEATMAP,
  },
  {
    id: 'at-the-edge',
    label: 'At The Edge - 千坂',
    beatmap: AT_THE_EDGE_BEATMAP,
  },
  {
    id: 'journey',
    label: 'Journey - Kirara Magic',
    beatmap: JOURNEY_BEATMAP,
  },
  {
    id: 'last-day',
    label: 'Last Day (Inst.) - SER',
    beatmap: LAST_DAY_BEATMAP,
  },
  {
    id: 'make-a-move',
    label: 'Make A Move - EMMA WAHLIN',
    beatmap: MAKE_A_MOVE_BEATMAP,
  },
  {
    id: 'montagem-sin-nada',
    label: 'MONTAGEM SIN NADA - Kyrex',
    beatmap: MONTAGEM_SIN_NADA_BEATMAP,
  },
  {
    id: 'seaside-steps',
    label: 'Seaside Steps - Orangestar',
    beatmap: SEASIDE_STEPS_BEATMAP,
  },
  {
    id: 'shana',
    label: 'シャナ - Guiano / IA',
    beatmap: SHANA_BEATMAP,
  },
  {
    id: 'dou-demo-ii-ya',
    label: 'どおでもいいや - さんうさぎ',
    beatmap: DOU_DEMO_II_YA_BEATMAP,
  },
  {
    id: 'nemurenai-yoru',
    label: 'ねむれないよる (feat. 可不) - shizuku',
    beatmap: NEMURENAI_YORU_BEATMAP,
  },
  {
    id: 'xiao-tuan-yuan',
    label: '小团圆 - 兰音Reine / 徐梦圆',
    beatmap: XIAO_TUAN_YUAN_BEATMAP,
  },
  {
    id: 'default',
    label: '内置练习谱',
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

  let gravity: number | undefined;
  if (obj.gravity !== undefined) {
    const g = Number(obj.gravity);
    if (!Number.isFinite(g) || g < 0.4 || g > 8.0) {
      return { ok: false, error: 'gravity 必须在 0.4 ~ 8.0 之间' };
    }
    gravity = g;
  }

  let flap: number | undefined;
  if (obj.flap !== undefined) {
    const f = Number(obj.flap);
    if (!Number.isFinite(f) || Math.abs(f) < 0.15 || Math.abs(f) > 3.5) {
      return { ok: false, error: 'flap 绝对值必须在 0.15 ~ 3.5 之间' };
    }
    flap = f;
  }

  let theme: ThemeId | undefined;
  if (obj.theme !== undefined) {
    if (typeof obj.theme !== 'string' || !VALID_THEME_IDS.has(obj.theme)) {
      return {
        ok: false,
        error: `theme 无效，支持：daylight / sunset / midnight / sakura / cyber / forest / newyear / spring / summer / autumn / winter`,
      };
    }
    theme = obj.theme as ThemeId;
  }

  let hitSound: HitSoundId | undefined;
  if (obj.hitSound !== undefined) {
    if (typeof obj.hitSound !== 'string' || !VALID_HIT_SOUND_IDS.has(obj.hitSound)) {
      return {
        ok: false,
        error: `hitSound 无效，支持：kick / clap / snare / woodblock / hat / bell`,
      };
    }
    hitSound = obj.hitSound as HitSoundId;
  }

  let hitSounds: HitSoundSection[] | undefined;
  if (obj.hitSounds !== undefined) {
    if (!Array.isArray(obj.hitSounds)) {
      return { ok: false, error: '"hitSounds" 必须是音效段落数组（HitSoundSection[]）' };
    }
    hitSounds = [];
    for (let i = 0; i < obj.hitSounds.length; i++) {
      const rawSec = obj.hitSounds[i];
      if (!rawSec || typeof rawSec !== 'object' || Array.isArray(rawSec)) {
        return { ok: false, error: `hitSounds[${i}] 必须是 JSON 对象` };
      }
      const sec = rawSec as Record<string, unknown>;
      if (typeof sec.sound !== 'string' || !VALID_HIT_SOUND_IDS.has(sec.sound)) {
        return {
          ok: false,
          error: `hitSounds[${i}].sound 无效，支持：kick / clap / snare / woodblock / hat / bell`,
        };
      }
      const parsedSec: HitSoundSection = { sound: sec.sound as HitSoundId };
      if (sec.from !== undefined) {
        const v = Number(sec.from);
        if (!Number.isFinite(v) || v < 0) {
          return { ok: false, error: `hitSounds[${i}].from 必须是非负数字（秒）` };
        }
        parsedSec.from = v;
      }
      if (sec.to !== undefined) {
        const v = Number(sec.to);
        if (!Number.isFinite(v) || v < 0) {
          return { ok: false, error: `hitSounds[${i}].to 必须是非负数字（秒）` };
        }
        parsedSec.to = v;
      }
      if (sec.fromBeat !== undefined) {
        const v = Math.floor(Number(sec.fromBeat));
        if (!Number.isFinite(v) || v < 0) {
          return { ok: false, error: `hitSounds[${i}].fromBeat 必须是非负整数` };
        }
        parsedSec.fromBeat = v;
      }
      if (sec.toBeat !== undefined) {
        const v = Math.floor(Number(sec.toBeat));
        if (!Number.isFinite(v) || v < 0) {
          return { ok: false, error: `hitSounds[${i}].toBeat 必须是非负整数` };
        }
        parsedSec.toBeat = v;
      }
      hitSounds.push(parsedSec);
    }
  }

  const hasTaps = Array.isArray(obj.taps) && obj.taps.length > 0;
  const hasSections = Array.isArray(obj.sections) && obj.sections.length > 0;

  if (!hasTaps && !hasSections) {
    return {
      ok: false,
      error: '乐谱必须包含非空的 "taps"（秒数数组）或 "sections"（BPM 分段数组）',
    };
  }

  let events: CameraEvent[] | undefined;
  if (obj.events !== undefined) {
    if (!Array.isArray(obj.events)) {
      return { ok: false, error: '"events" 必须是镜头事件数组（CameraEvent[]）' };
    }
    events = [];
    for (let i = 0; i < obj.events.length; i++) {
      const rawEv = obj.events[i];
      if (!rawEv || typeof rawEv !== 'object' || Array.isArray(rawEv)) {
        return { ok: false, error: `events[${i}] 必须是 JSON 对象` };
      }
      const ev = rawEv as Record<string, unknown>;
      const t = Number(ev.t);
      if (!Number.isFinite(t) || t < 0) {
        return { ok: false, error: `events[${i}].t 必须是非负数字（单位：秒）` };
      }

      const parsedEv: CameraEvent = { t };
      if (ev.duration !== undefined) {
        const dur = Number(ev.duration);
        if (!Number.isFinite(dur) || dur < 0) {
          return { ok: false, error: `events[${i}].duration 必须是非负数字` };
        }
        parsedEv.duration = dur;
      }
      if (ev.easing !== undefined) {
        if (typeof ev.easing !== 'string' || !VALID_EASINGS.has(ev.easing)) {
          return {
            ok: false,
            error: `events[${i}].easing 无效，支持：linear / easeIn / easeOut / easeInOut / elastic / backOut`,
          };
        }
        parsedEv.easing = ev.easing as CameraEasing;
      }
      if (ev.zoom !== undefined) {
        const z = Number(ev.zoom);
        if (!Number.isFinite(z) || z < 0.35 || z > 3.0) {
          return { ok: false, error: `events[${i}].zoom 必须在 0.35 ~ 3.0 之间` };
        }
        parsedEv.zoom = z;
      }
      if (ev.rotate !== undefined) {
        const r = Number(ev.rotate);
        if (!Number.isFinite(r) || Math.abs(r) > 3600) {
          return { ok: false, error: `events[${i}].rotate 必须是有效角度数字（单位：度）` };
        }
        parsedEv.rotate = r;
      }
      if (ev.panX !== undefined) {
        const px = Number(ev.panX);
        if (!Number.isFinite(px) || px < -0.5 || px > 0.5) {
          return { ok: false, error: `events[${i}].panX 必须在 -0.5 ~ 0.5 之间` };
        }
        parsedEv.panX = px;
      }
      if (ev.panY !== undefined) {
        const py = Number(ev.panY);
        if (!Number.isFinite(py) || py < -0.5 || py > 0.5) {
          return { ok: false, error: `events[${i}].panY 必须在 -0.5 ~ 0.5 之间` };
        }
        parsedEv.panY = py;
      }
      if (ev.shake !== undefined) {
        const s = Number(ev.shake);
        if (!Number.isFinite(s) || s < 0 || s > 1) {
          return { ok: false, error: `events[${i}].shake 必须在 0 ~ 1 之间` };
        }
        parsedEv.shake = s;
      }
      if (ev.chroma !== undefined) {
        const c = Number(ev.chroma);
        if (!Number.isFinite(c) || c < 0 || c > 1) {
          return { ok: false, error: `events[${i}].chroma 必须在 0 ~ 1 之间` };
        }
        parsedEv.chroma = c;
      }
      if (ev.flash !== undefined) {
        const fl = Number(ev.flash);
        if (!Number.isFinite(fl) || fl < 0 || fl > 1) {
          return { ok: false, error: `events[${i}].flash 必须在 0 ~ 1 之间` };
        }
        parsedEv.flash = fl;
      }
      if (ev.flashColor !== undefined) {
        if (typeof ev.flashColor !== 'string' || !VALID_FLASH_COLORS.has(ev.flashColor)) {
          return {
            ok: false,
            error: `events[${i}].flashColor 无效，支持：accent / warning / danger / white`,
          };
        }
        parsedEv.flashColor = ev.flashColor as CameraEvent['flashColor'];
      }
      if (ev.theme !== undefined) {
        if (typeof ev.theme !== 'string' || !VALID_THEME_IDS.has(ev.theme)) {
          return {
            ok: false,
            error: `events[${i}].theme 无效，支持：daylight / sunset / midnight / sakura / cyber / forest / newyear / spring / summer / autumn / winter`,
          };
        }
        parsedEv.theme = ev.theme as ThemeId;
      }

      events.push(parsedEv);
    }
    events.sort((a, b) => a.t - b.t);
  }

  let effects: SceneEffectEvent[] | undefined;
  if (obj.effects !== undefined) {
    if (!Array.isArray(obj.effects)) {
      return { ok: false, error: '"effects" 必须是场景特效数组（SceneEffectEvent[]）' };
    }
    effects = [];
    for (let i = 0; i < obj.effects.length; i++) {
      const rawEf = obj.effects[i];
      if (!rawEf || typeof rawEf !== 'object' || Array.isArray(rawEf)) {
        return { ok: false, error: `effects[${i}] 必须是 JSON 对象` };
      }
      const ef = rawEf as Record<string, unknown>;
      const t = Number(ef.t);
      const duration = Number(ef.duration);
      if (!Number.isFinite(t) || t < 0) {
        return { ok: false, error: `effects[${i}].t 必须是非负数字（秒）` };
      }
      if (!Number.isFinite(duration) || duration <= 0) {
        return { ok: false, error: `effects[${i}].duration 必须是正数（秒）` };
      }
      if (typeof ef.effect !== 'string' || !VALID_SCENE_EFFECTS.has(ef.effect)) {
        return {
          ok: false,
          error: `effects[${i}].effect 无效，支持：grandFireworks`,
        };
      }
      const parsedEf: SceneEffectEvent = {
        t,
        duration,
        effect: ef.effect as SceneEffectId,
      };
      if (ef.intensity !== undefined) {
        const intensity = Number(ef.intensity);
        if (!Number.isFinite(intensity) || intensity < 0.1 || intensity > 2.0) {
          return { ok: false, error: `effects[${i}].intensity 必须在 0.1 ~ 2.0 之间` };
        }
        parsedEf.intensity = intensity;
      }
      effects.push(parsedEf);
    }
    effects.sort((a, b) => a.t - b.t);
  }

  let beatTexts: BeatText[] | undefined;
  if (obj.beatTexts !== undefined) {
    if (!Array.isArray(obj.beatTexts)) {
      return { ok: false, error: '"beatTexts" 必须是拍点文字数组（BeatText[]）' };
    }
    beatTexts = [];
    for (let i = 0; i < obj.beatTexts.length; i++) {
      const rawBt = obj.beatTexts[i];
      if (!rawBt || typeof rawBt !== 'object' || Array.isArray(rawBt)) {
        return { ok: false, error: `beatTexts[${i}] 必须是 JSON 对象` };
      }
      const bt = rawBt as Record<string, unknown>;
      if (typeof bt.text !== 'string' || !bt.text.trim()) {
        return { ok: false, error: `beatTexts[${i}].text 必须是非空字符串` };
      }
      const parsedBt: BeatText = { text: bt.text.trim() };
      let hasAnchor = false;
      if (bt.beat !== undefined) {
        const b = Math.floor(Number(bt.beat));
        if (!Number.isFinite(b) || b < 0) {
          return { ok: false, error: `beatTexts[${i}].beat 必须是非负整数` };
        }
        parsedBt.beat = b;
        hasAnchor = true;
      }
      if (bt.t !== undefined) {
        const t = Number(bt.t);
        if (!Number.isFinite(t) || t < 0) {
          return { ok: false, error: `beatTexts[${i}].t 必须是非负数字（秒）` };
        }
        parsedBt.t = t;
        hasAnchor = true;
      }
      if (!hasAnchor) {
        return {
          ok: false,
          error: `beatTexts[${i}] 必须指定 "beat"（拍子序号）或 "t"（秒）`,
        };
      }
      if (bt.color !== undefined) {
        if (typeof bt.color !== 'string' || !VALID_BEAT_TEXT_COLORS.has(bt.color)) {
          return {
            ok: false,
            error: `beatTexts[${i}].color 无效，支持：accent / warning / success / danger / text`,
          };
        }
        parsedBt.color = bt.color as BeatTextColor;
      }
      if (bt.scale !== undefined) {
        const sc = Number(bt.scale);
        if (!Number.isFinite(sc) || sc < 0.5 || sc > 2.5) {
          return { ok: false, error: `beatTexts[${i}].scale 必须在 0.5 ~ 2.5 之间` };
        }
        parsedBt.scale = sc;
      }
      beatTexts.push(parsedBt);
    }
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
    const beatmap: Beatmap = {
      title,
      bpm,
      offset,
      audioUrl,
      theme,
      gravity,
      flap,
      hitSound,
      hitSounds,
      taps,
      events,
      effects,
      beatTexts,
    };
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

  const beatmap: Beatmap = {
    title,
    bpm: bpm ?? sections[0].bpm,
    offset,
    audioUrl,
    theme,
    gravity,
    flap,
    hitSound,
    hitSounds,
    sections,
    events,
    effects,
    beatTexts,
  };
  return { ok: true, beatmap, beatCount: countBeatmapTaps(beatmap) };
}

export function createSampleBeatmapJson(): string {
  const sample: Beatmap = {
    title: '示例乐谱（含镜头、主题、分段音效与拍点文字）',
    bpm: 120,
    theme: 'daylight',
    hitSound: 'kick',
    hitSounds: [
      { sound: 'woodblock', from: 0, to: 2.0 },
      { sound: 'clap', from: 2.0, to: 4.0 },
      { sound: 'bell', fromBeat: 8, toBeat: 11 },
    ],
    offset: 0,
    taps: [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0],
    beatTexts: [
      { beat: 0, text: 'READY', color: 'accent' },
      { beat: 3, text: '起飞！', color: 'warning', scale: 1.15 },
      { t: 3.5, text: 'DROP', color: 'danger', scale: 1.3 },
      { beat: 11, text: 'FINISH', color: 'success' },
    ],
    events: [
      { t: 0.5, duration: 0.5, zoom: 1.18, rotate: -6, easing: 'backOut' },
      { t: 2.0, duration: 1.0, zoom: 0.82, rotate: 12, theme: 'sunset', easing: 'easeInOut' },
      {
        t: 3.5,
        duration: 0,
        theme: 'cyber',
        shake: 0.45,
        chroma: 0.6,
        flash: 0.35,
        flashColor: 'accent',
      },
      { t: 3.5, duration: 1.0, zoom: 1.25, rotate: 360, easing: 'easeInOut' },
      { t: 5.0, duration: 0.8, zoom: 1.0, rotate: 360, theme: 'daylight', easing: 'easeOut' },
    ],
  };
  return JSON.stringify(sample, null, 2);
}
