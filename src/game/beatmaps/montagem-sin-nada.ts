import type { Beatmap } from '../types';

/**
 * 曲目：MONTAGEM SIN NADA - Kyrex / Trispect
 * 生成方式：全混音分析 -> 高精度定速（动态节拍网格）-> 小节强弱拍相位锁定（normal，1拍小节 40 / 2拍小节 12） -> 自动运镜/主题/音效（neon，15 镜头事件 / 6 音效段）
 * BPM: 126.00 | 总拍数: 184 | 时长: 101.23s
 */
export const MONTAGEM_SIN_NADA_BEATMAP: Beatmap = {
  title: "MONTAGEM SIN NADA - Kyrex / Trispect",
  bpm: 126.00,
  audioUrl: "/audio/montagem-sin-nada.mp3",
  offset: 0,
  taps: [
    1.004, 1.463, 1.933, 2.415, 2.885, 3.837, 4.830, 5.747, 6.687, 7.639,
    8.620, 9.085, 9.555, 10.048, 10.524, 10.989, 11.453, 11.941, 12.440, 12.899,
    13.363, 13.845, 14.315, 14.785, 15.261, 15.743, 16.219, 16.701, 17.171, 17.641,
    18.123, 18.593, 19.075, 19.551, 20.027, 20.509, 20.979, 21.461, 21.937, 22.413,
    22.883, 23.365, 23.841, 24.317, 24.793, 25.269, 25.739, 26.221, 26.697, 27.191,
    27.667, 28.131, 28.613, 29.089, 29.559, 30.029, 30.499, 30.987, 31.457, 31.939,
    32.409, 32.885, 33.367, 33.837, 34.313, 34.795, 35.271, 35.747, 36.217, 36.699,
    37.175, 37.645, 38.116, 38.603, 39.079, 39.555, 40.025, 40.507, 40.983, 41.453,
    41.929, 42.411, 42.887, 43.363, 43.833, 44.317, 44.793, 45.269, 45.745, 46.221,
    46.697, 47.174, 47.650, 48.126, 48.602, 49.078, 49.555, 50.031, 50.507, 50.983,
    51.459, 51.936, 52.412, 52.888, 53.364, 53.840, 54.317, 54.793, 55.269, 55.745,
    56.221, 56.697, 57.174, 57.650, 58.126, 58.602, 59.078, 59.555, 60.031, 60.507,
    60.983, 61.459, 61.936, 62.888, 63.840, 64.793, 65.745, 66.697, 67.650, 68.602,
    69.555, 70.507, 71.459, 72.412, 73.364, 74.317, 75.269, 76.221, 77.174, 77.650,
    78.126, 78.602, 79.078, 79.555, 80.031, 80.507, 80.983, 81.459, 81.936, 82.412,
    82.888, 83.364, 83.840, 84.317, 84.793, 85.269, 85.745, 86.221, 86.697, 87.174,
    87.650, 88.126, 88.602, 89.078, 89.555, 90.031, 90.507, 90.983, 91.459, 91.936,
    92.412, 92.888, 93.364, 93.840, 94.317, 94.793, 95.269, 95.745, 96.221, 96.697,
    97.174, 97.650, 98.126, 99.078,
  ],
  theme: "midnight",
  events: [
    { t: 0.0, duration: 0.0, zoom: 0.9, rotate: 0, theme: "midnight" },
    { t: 1.004, duration: 3.43, zoom: 1.0, rotate: 0, easing: "easeOut" },
    { t: 8.62, duration: 0.9, zoom: 1.06, rotate: 5, easing: "easeInOut", theme: "sunset" },
    { t: 10.989, duration: 1.0, zoom: 1.0, rotate: 0, easing: "easeOut" },
    { t: 31.457, duration: 1.8, zoom: 1.22, rotate: 360, easing: "easeInOut", chroma: 0.6, flash: 0.36, flashColor: "accent", theme: "cyber" },
    { t: 33.837, duration: 0.9, zoom: 1.04, rotate: 360, easing: "easeOut" },
    { t: 46.697, duration: 0.65, zoom: 1.16, rotate: 348, easing: "easeInOut", chroma: 0.38 },
    { t: 49.078, duration: 0.9, zoom: 1.0, rotate: 360, easing: "easeOut" },
    { t: 61.936, duration: 2.2, zoom: 0.78, rotate: 353, easing: "easeInOut", theme: "sakura" },
    { t: 77.65, duration: 0, theme: "cyber", shake: 0.48, chroma: 0.58, flash: 0.4, flashColor: "warning" },
    { t: 77.65, duration: 0.45, zoom: 1.24, rotate: 370, easing: "backOut" },
    { t: 79.555, duration: 1.0, zoom: 1.04, rotate: 360, easing: "easeOut" },
    { t: 89.078, duration: 0.9, zoom: 1.06, rotate: 355, easing: "easeInOut", theme: "sunset" },
    { t: 91.459, duration: 1.0, zoom: 1.0, rotate: 360, easing: "easeOut" },
    { t: 96.697, duration: 1.4, zoom: 0.84, rotate: 360, easing: "easeInOut", theme: "midnight" },
  ],
  hitSound: "kick",
  hitSounds: [
    { sound: "woodblock", from: 0, to: 8.57 },
    { sound: "kick", from: 8.57, to: 31.41 },
    { sound: "clap", from: 31.41, to: 61.89 },
    { sound: "bell", from: 61.89, to: 77.60 },
    { sound: "kick", from: 77.60, to: 96.65 },
    { sound: "bell", from: 96.65 },
  ],
};
