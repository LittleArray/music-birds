<script setup lang="ts">
import { useI18n } from '../i18n';

defineProps<{
  visible: boolean;
  count: number;
}>();

const { t } = useI18n();
</script>

<template>
  <div class="countdown" :class="{ show: visible }" role="status" aria-live="polite">
    <small>{{ t('countdown.ready') }}</small>
    <b :key="count">{{ count }}</b>
  </div>
</template>

<style scoped>
.countdown {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition:
    opacity 0.15s,
    visibility 0.15s;
}

.countdown.show {
  opacity: 1;
  visibility: visible;
}

.countdown b {
  color: var(--dsh-accent, #2f6fed);
  font: 700 68px / 0.95 var(--dsh-mono, ui-monospace, monospace);
  letter-spacing: -0.04em;
  animation: count-slam 0.38s cubic-bezier(0.18, 1.35, 0.32, 1);
}

.countdown small {
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  letter-spacing: 0.12em;
}

@keyframes count-slam {
  0% {
    opacity: 0;
    transform: scale(1.75);
  }
  45% {
    opacity: 1;
    transform: scale(0.94);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
