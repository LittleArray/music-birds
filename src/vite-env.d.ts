/// <reference types="vite/client" />

import type { Beatmap } from './game/types';

declare global {
  interface Window {
    FLYING_BIRDS_BEATMAP?: Beatmap;
    webkitAudioContext?: typeof AudioContext;
  }
}
