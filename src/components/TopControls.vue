<script setup lang="ts">
import type { GameMode } from '../game/types';

defineProps<{
  mode: GameMode;
  assist: boolean;
}>();

const emit = defineEmits<{
  toggleTas: [];
  togglePause: [];
  openSettings: [];
}>();
</script>

<template>
  <button
    class="icon-btn tas"
    :class="{ on: assist }"
    type="button"
    :title="assist ? 'TAS 纠错：开' : 'TAS 纠错：关'"
    :aria-label="assist ? '关闭 TAS 纠错' : '开启 TAS 纠错'"
    :aria-pressed="assist"
    @click.stop="emit('toggleTas')"
  >
    <!-- Sparkle / Auto-assist icon -->
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 3l2.2 5.3L19.5 10.5l-5.3 2.2L12 18l-2.2-5.3L4.5 10.5l5.3-2.2L12 3z" />
      <path d="M19 3v3M20.5 4.5h-3" />
    </svg>
  </button>

  <div class="right-controls">
    <button
      v-if="mode === 'play' || mode === 'paused' || mode === 'resume'"
      class="icon-btn"
      type="button"
      :title="mode === 'paused' ? '继续 (Esc / P)' : '暂停 (Esc / P)'"
      :aria-label="mode === 'paused' ? '继续游戏' : '暂停游戏'"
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
      title="设置与乐谱导入"
      aria-label="打开设置与乐谱导入"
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
  top: 12px;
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

.tas {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 3;
}

.tas.on {
  background: var(--dsh-accent, #2f6fed);
  border-color: transparent;
  color: var(--dsh-on-accent, #fff);
}
</style>
