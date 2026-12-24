<script setup lang="ts">
defineProps<{
  visible: boolean;
  score: number;
  best: number;
}>();
</script>

<template>
  <div class="hud" :class="{ hide: !visible }">
    <div class="score-wrap">
      <div class="score">{{ score }}</div>
      <div class="besthud">最高 {{ best }}</div>
    </div>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  transition: opacity 0.15s;
}

.hud.hide {
  opacity: 0;
}

.score-wrap {
  position: absolute;
  top: 14px;
  left: 0;
  right: 0;
  text-align: center;
}

.score {
  font: 700 44px / 1 var(--dsh-mono, ui-monospace, monospace);
  letter-spacing: -0.03em;
  color: var(--dsh-text, #111);
  -webkit-text-stroke: 2px var(--dsh-surface, #fff);
  paint-order: stroke fill;
}

.besthud {
  margin-top: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsh-text-2, #555);
}
</style>
