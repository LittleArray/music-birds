<script setup lang="ts">
defineProps<{
  visible: boolean;
  score: number;
  combo: number;
  best: number;
}>();
</script>

<template>
  <div class="hud" :class="{ hide: !visible }">
    <div class="score-wrap">
      <div :key="score" class="score" :class="{ pop: score > 0 }">{{ score }}</div>
      <div class="besthud">最高 {{ best }}</div>
      <div v-if="combo >= 2" :key="combo" class="combo">{{ combo }} COMBO</div>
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
  display: inline-block;
  font: 700 44px / 1 var(--dsh-mono, ui-monospace, monospace);
  letter-spacing: -0.03em;
  color: var(--dsh-text, #111);
  -webkit-text-stroke: 2px var(--dsh-surface, #fff);
  paint-order: stroke fill;
}

.score.pop {
  animation: score-pop 0.24s cubic-bezier(0.22, 1.4, 0.36, 1);
}

.besthud {
  margin-top: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsh-text-2, #555);
}

.combo {
  display: inline-block;
  margin-top: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 14%, transparent);
  color: var(--dsh-accent, #2f6fed);
  font: 800 12px / 1.4 var(--dsh-mono, ui-monospace, monospace);
  letter-spacing: 0.06em;
  animation: combo-bounce 0.2s cubic-bezier(0.22, 1.5, 0.36, 1);
}

@keyframes score-pop {
  0% {
    transform: scale(1.32);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes combo-bounce {
  0% {
    transform: scale(1.25) translateY(-2px);
  }
  100% {
    transform: scale(1) translateY(0);
  }
}
</style>
