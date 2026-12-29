<script setup lang="ts">
import type { GameMode } from '../game/types';
import { useI18n } from '../i18n';

const { t } = useI18n();

defineProps<{
  mode: GameMode;
  assist: boolean;
  autoPlay: boolean;
}>();

const emit = defineEmits<{
  toggleTas: [];
  toggleAutoPlay: [];
  togglePause: [];
  openSettings: [];
}>();
</script>

<template>
  <div class="left-controls">
    <button
      class="mode-pill"
      :class="{ on: assist }"
      type="button"
      :title="assist ? t('controls.tasTitleOn') : t('controls.tasTitleOff')"
      :aria-label="assist ? t('controls.tasAriaOn') : t('controls.tasAriaOff')"
      :aria-pressed="assist"
      @click.stop="emit('toggleTas')"
    >
      TAS
    </button>
    <button
      class="mode-pill auto"
      :class="{ on: autoPlay }"
      type="button"
      :title="autoPlay ? t('controls.autoTitleOn') : t('controls.autoTitleOff')"
      :aria-label="autoPlay ? t('controls.autoAriaOn') : t('controls.autoAriaOff')"
      :aria-pressed="autoPlay"
      @click.stop="emit('toggleAutoPlay')"
    >
      AUTO
    </button>
  </div>

  <div class="right-controls">
    <button
      v-if="mode === 'play' || mode === 'paused' || mode === 'resume'"
      class="icon-btn"
      type="button"
      :title="mode === 'paused' ? t('controls.resumeTitle') : t('controls.pauseTitle')"
      :aria-label="mode === 'paused' ? t('controls.resumeAria') : t('controls.pauseAria')"
      @click.stop="emit('togglePause')"
    >
      <!-- Play icon when paused, Pause icon when playing -->
      <svg v-if="mode === 'paused'" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
        <path d="M8 5.5v13l10.5-6.5L8 5.5z" />
      </svg>
      <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
        <rect x="6.5" y="5" width="4" height="14" rx="1.2" />
        <rect x="13.5" y="5" width="4" height="14" rx="1.2" />
      </svg>
    </button>

    <button
      class="icon-btn"
      type="button"
      :title="t('controls.settingsTitle')"
      :aria-label="t('controls.settingsAria')"
      @click.stop="emit('openSettings')"
    >
      <!-- Gear / Settings icon -->
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.right-controls {
  position: absolute;
  top: max(18px, calc(env(safe-area-inset-top, 0px) + 16px));
  right: 12px;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 8px;
}

.icon-btn {
  width: 44px;
  height: 44px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: var(--dsh-surface, #fff);
  background: color-mix(in srgb, var(--dsh-surface, #fff) 82%, transparent);
  backdrop-filter: blur(6px);
  color: var(--dsh-text-2, #555);
  transition:
    transform 0.14s ease,
    background-color 0.16s ease,
    color 0.16s ease,
    border-color 0.16s ease;
}

.icon-btn:active {
  transform: scale(0.92);
}

.left-controls {
  position: absolute;
  top: max(18px, calc(env(safe-area-inset-top, 0px) + 16px));
  left: 12px;
  z-index: 3;
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.mode-pill {
  height: 36px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: var(--dsh-surface, #fff);
  background: color-mix(in srgb, var(--dsh-surface, #fff) 82%, transparent);
  backdrop-filter: blur(6px);
  color: var(--dsh-text-2, #555);
  font: 800 11px / 1 var(--dsh-mono, ui-monospace, monospace);
  letter-spacing: 0.04em;
  transition:
    transform 0.14s ease,
    background-color 0.16s ease,
    color 0.16s ease,
    border-color 0.16s ease;
}

.mode-pill:active {
  transform: scale(0.94);
}

.mode-pill.on {
  background: var(--dsh-accent, #2f6fed);
  border-color: transparent;
  color: var(--dsh-on-accent, #fff);
}

.mode-pill.auto.on {
  background: var(--dsh-warning, #e59a24);
  border-color: transparent;
  color: #fff;
}
</style>
