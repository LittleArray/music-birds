<script setup lang="ts">
defineProps<{
  visible: boolean;
  text: string;
}>();
</script>

<template>
  <div class="toast" :class="{ show: visible }" role="status">
    {{ text }}
  </div>
</template>

<style scoped>
.toast {
  position: absolute;
  left: 50%;
  top: 24%;
  z-index: 4;
  transform: translate(-50%, -8px);
  max-width: 88%;
  padding: 9px 14px;
  border-radius: 999px;
  background: var(--dsh-text, #111);
  color: var(--dsh-bg, #fff);
  text-align: center;
  font: 600 13px var(--dsh-font, system-ui, sans-serif);
  opacity: 0;
  pointer-events: none;
  transition:
    opacity 0.2s,
    transform 0.2s;
}

.toast.show {
  opacity: 1;
  transform: translate(-50%, 0);
}
</style>
