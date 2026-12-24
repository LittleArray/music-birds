<script setup lang="ts">
import { computed } from 'vue';
import { LAG_STEP_MS } from '../game/constants';

const props = defineProps<{
  inputLagMs: number;
  audioLagMs: number;
}>();

const emit = defineEmits<{
  adjust: [kind: 'input' | 'audio', delta: number];
}>();

const formattedAudioLag = computed(
  () => `${props.audioLagMs > 0 ? '+' : ''}${props.audioLagMs} ms`,
);
</script>

<template>
  <div class="offsets">
    <div class="offrow">
      <span class="offname">输入</span>
      <button
        class="offbtn"
        type="button"
        aria-label="输入延迟减 5 毫秒"
        @click.stop="emit('adjust', 'input', -LAG_STEP_MS)"
      >
        −
      </button>
      <span class="offval" aria-live="polite">{{ inputLagMs }} ms</span>
      <button
        class="offbtn"
        type="button"
        aria-label="输入延迟加 5 毫秒"
        @click.stop="emit('adjust', 'input', LAG_STEP_MS)"
      >
        +
      </button>
    </div>

    <div class="offrow">
      <span class="offname">音频</span>
      <button
        class="offbtn"
        type="button"
        aria-label="音频延迟减 5 毫秒"
        @click.stop="emit('adjust', 'audio', -LAG_STEP_MS)"
      >
        −
      </button>
      <span class="offval" aria-live="polite">{{ formattedAudioLag }}</span>
      <button
        class="offbtn"
        type="button"
        aria-label="音频延迟加 5 毫秒"
        @click.stop="emit('adjust', 'audio', LAG_STEP_MS)"
      >
        +
      </button>
    </div>

    <div class="offhint">输入：提示提前 · 音频：拍点后移</div>
  </div>
</template>

<style scoped>
.offsets {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--dsh-border, #e5e5e5);
}

.offrow {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
}

.offname {
  width: 30px;
  text-align: left;
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
}

.offbtn {
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: transparent;
  color: var(--dsh-text, #111);
  cursor: pointer;
  font: 600 18px var(--dsh-font, system-ui, sans-serif);
}

.offbtn:active {
  background: var(--dsh-border, #e5e5e5);
}

.offval {
  min-width: 58px;
  text-align: center;
  color: var(--dsh-text, #111);
  font: 600 13px var(--dsh-mono, ui-monospace, monospace);
  font-variant-numeric: tabular-nums;
}

.offhint {
  margin-top: 5px;
  color: var(--dsh-text-3, #888);
  font-size: 11px;
  line-height: 1.35;
}
</style>
