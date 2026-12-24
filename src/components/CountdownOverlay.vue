<script setup lang="ts">
defineProps<{
  visible: boolean;
  count: number;
}>();
</script>

<template>
  <div class="countdown" :class="{ show: visible }" role="status" aria-live="polite">
    <small>准备</small>
    <b>{{ count }}</b>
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
}

.countdown small {
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  letter-spacing: 0.12em;
}
</style>
