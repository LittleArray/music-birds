<script setup lang="ts">
defineProps<{
  active: boolean;
  pulseKey: number;
}>();
</script>

<template>
  <div v-if="active" :key="pulseKey" class="bloom on" aria-hidden="true" />
  <div v-else class="bloom" aria-hidden="true" />
</template>

<style scoped>
.bloom {
  position: fixed;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  opacity: 0;
  user-select: none;
}

.bloom::before {
  content: '';
  position: absolute;
  inset: 0;
  box-shadow: inset 0 0 0 2px var(--dsh-accent, #2f6fed);
  box-shadow:
    inset 0 0 0 2px var(--dsh-accent, #2f6fed),
    inset 0 0 26px 2px color-mix(in srgb, var(--dsh-accent, #2f6fed) 55%, transparent),
    inset 0 0 64px 8px color-mix(in srgb, var(--dsh-accent, #2f6fed) 18%, transparent);
}

.bloom.on {
  animation: pagebloom 0.45s ease-out;
}

@keyframes pagebloom {
  0% {
    opacity: 0;
  }
  12% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
</style>
