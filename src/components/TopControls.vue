<script setup lang="ts">
defineProps<{
  muted: boolean;
  assist: boolean;
}>();

const emit = defineEmits<{
  toggleSound: [];
  toggleTas: [];
}>();
</script>

<template>
  <button
    class="sound"
    type="button"
    aria-label="音效开关"
    :aria-pressed="!muted"
    @click.stop="emit('toggleSound')"
  >
    {{ muted ? '音效 关' : '音效 开' }}
  </button>

  <button
    class="tas"
    :class="{ on: assist }"
    type="button"
    aria-label="TAS 纠错开关"
    :aria-pressed="assist"
    @click.stop="emit('toggleTas')"
  >
    {{ assist ? 'TAS 纠错 开' : 'TAS 纠错 关' }}
  </button>
</template>

<style scoped>
.sound {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 3;
  min-height: 44px;
  padding: 0 12px;
  cursor: pointer;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: var(--dsh-surface, #fff);
  background: color-mix(in srgb, var(--dsh-surface, #fff) 80%, transparent);
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
}

.tas {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 3;
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  cursor: pointer;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: var(--dsh-surface, #fff);
  background: color-mix(in srgb, var(--dsh-surface, #fff) 80%, transparent);
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
}

.tas.on {
  background: var(--dsh-accent, #2f6fed);
  border-color: transparent;
  color: var(--dsh-on-accent, #fff);
}
</style>
