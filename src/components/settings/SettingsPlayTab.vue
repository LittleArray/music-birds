<script setup lang="ts">
import { HIT_SOUND_PRESETS, SPEED_OPTIONS } from '../../game/constants';
import { THEME_PRESETS } from '../../game/themes';
import type { HitSoundPreference, JudgeMode, ThemeId } from '../../game/types';
import { useI18n } from '../../i18n';

const { locale, setLocale, t, LOCALE_OPTIONS } = useI18n();

defineProps<{
  muted: boolean;
  bgmVolume: number;
  sfxVolume: number;
  defaultFov: number;
  hitSound: HitSoundPreference;
  assist: boolean;
  autoPlay: boolean;
  judgeMode: JudgeMode;
  speed: number;
  selectedTheme: 'auto' | ThemeId;
  sceneFxEnabled: boolean;
  smartLoudness: boolean;
  driftCompensation: boolean;
}>();

const emit = defineEmits<{
  toggleSound: [];
  setBgmVolume: [vol: number];
  setSfxVolume: [vol: number];
  setDefaultFov: [fov: number];
  setHitSound: [pref: HitSoundPreference];
  previewSfx: [];
  toggleTas: [];
  toggleAutoPlay: [];
  setJudgeMode: [mode: JudgeMode];
  setSpeed: [speed: number];
  selectTheme: [themeId: 'auto' | ThemeId];
  toggleSceneFx: [];
  toggleSmartLoudness: [];
  toggleDriftCompensation: [];
}>();
</script>

<template>
  <section class="card">
    <div class="section-title">{{ t('settings.language') }}</div>
    <div class="lang-grid">
      <button
        v-for="opt in LOCALE_OPTIONS"
        :key="opt.id"
        type="button"
        class="theme-chip lang-chip"
        :class="{ active: locale === opt.id }"
        @click="setLocale(opt.id)"
      >
        {{ opt.label }}
      </button>
    </div>
  </section>

  <section class="card">
    <div class="section-title">{{ t('settings.theme') }}</div>
    <div class="theme-grid">
      <button
        type="button"
        class="theme-chip"
        :class="{ active: selectedTheme === 'auto' }"
        @click="emit('selectTheme', 'auto')"
      >
        <span class="swatch-pair">
          <i style="background: #2f6fed" />
          <i style="background: #2f9e5f" />
        </span>
        <span>{{ t('common.follow') }}</span>
      </button>
      <button
        v-for="tp in THEME_PRESETS"
        :key="tp.id"
        type="button"
        class="theme-chip"
        :class="{ active: selectedTheme === tp.id }"
        @click="emit('selectTheme', tp.id)"
      >
        <span
          class="swatch-pair"
          :style="{ background: tp.colors.sky, borderColor: tp.colors.border }"
        >
          <i :style="{ background: tp.colors.accent }" />
          <i :style="{ background: tp.colors.success }" />
        </span>
        <span>{{ t(`theme.${tp.id}`) }}</span>
      </button>
    </div>
    <div class="switch-row" style="margin-top: 10px">
      <div>
        <div class="switch-label">{{ t('settings.sceneFx') }}</div>
        <div class="switch-desc">{{ t('settings.sceneFxDesc') }}</div>
      </div>
      <button
        type="button"
        class="pill-toggle"
        :class="{ on: sceneFxEnabled }"
        :aria-pressed="sceneFxEnabled"
        @click="emit('toggleSceneFx')"
      >
        {{ sceneFxEnabled ? t('common.on') : t('common.off') }}
      </button>
    </div>
    <div class="volume-row">
      <div class="volume-head">
        <span class="switch-label">{{ t('settings.defaultFov') }}</span>
        <span class="inline-links">
          <span class="volume-val">{{ defaultFov }}%</span>
          <button
            v-if="defaultFov !== 100"
            class="link-btn"
            type="button"
            @click="emit('setDefaultFov', 100)"
          >
            {{ t('common.reset') }}
          </button>
        </span>
      </div>
      <input
        type="range"
        min="70"
        max="160"
        step="5"
        class="volume-slider"
        :value="defaultFov"
        @input="emit('setDefaultFov', Number(($event.target as HTMLInputElement).value))"
      />
      <div class="switch-desc">{{ t('settings.defaultFovDesc') }}</div>
    </div>
  </section>

  <section class="card">
    <div class="switch-row">
      <div class="switch-label">{{ t('settings.sound') }}</div>
      <button
        type="button"
        class="pill-toggle"
        :class="{ on: !muted }"
        :aria-pressed="!muted"
        @click="emit('toggleSound')"
      >
        {{ muted ? t('common.off') : t('common.on') }}
      </button>
    </div>

    <div class="volume-row">
      <div class="volume-head">
        <span class="switch-label">{{ t('settings.bgm') }}</span>
        <span class="volume-val">{{ bgmVolume }}%</span>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        class="volume-slider"
        :value="bgmVolume"
        :disabled="muted"
        @input="emit('setBgmVolume', Number(($event.target as HTMLInputElement).value))"
      />
    </div>

    <div class="volume-row">
      <div class="volume-head">
        <span class="switch-label">{{ t('settings.sfx') }}</span>
        <span class="volume-val">{{ sfxVolume }}%</span>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        class="volume-slider"
        :value="sfxVolume"
        :disabled="muted"
        @input="emit('setSfxVolume', Number(($event.target as HTMLInputElement).value))"
        @change="emit('previewSfx')"
      />
    </div>

    <div class="switch-row">
      <div>
        <div class="switch-label">{{ t('settings.smartLoudness') }}</div>
        <div class="switch-desc">{{ t('settings.smartLoudnessDesc') }}</div>
      </div>
      <button
        type="button"
        class="pill-toggle"
        :class="{ on: smartLoudness }"
        :aria-pressed="smartLoudness"
        @click="emit('toggleSmartLoudness')"
      >
        {{ smartLoudness ? t('common.on') : t('common.off') }}
      </button>
    </div>

    <div class="sub-block">
      <div class="switch-label">{{ t('settings.hitSound') }}</div>
      <div class="hitsound-grid">
        <button
          type="button"
          class="theme-chip hitsound-chip"
          :class="{ active: hitSound === 'auto' }"
          @click="emit('setHitSound', 'auto')"
        >
          {{ t('common.follow') }}
        </button>
        <button
          v-for="preset in HIT_SOUND_PRESETS"
          :key="preset.id"
          type="button"
          class="theme-chip hitsound-chip"
          :class="{ active: hitSound === preset.id }"
          @click="emit('setHitSound', preset.id)"
        >
          {{ t(`hitSound.${preset.id}`) }}
        </button>
      </div>
    </div>

    <div class="switch-row">
      <div>
        <div class="switch-label">{{ t('settings.driftComp') }}</div>
        <div class="switch-desc">{{ t('settings.driftCompDesc') }}</div>
      </div>
      <button
        type="button"
        class="pill-toggle"
        :class="{ on: driftCompensation }"
        :aria-pressed="driftCompensation"
        @click="emit('toggleDriftCompensation')"
      >
        {{ driftCompensation ? t('common.on') : t('common.off') }}
      </button>
    </div>

    <div class="switch-row">
      <div>
        <div class="switch-label">{{ t('settings.tas') }}</div>
        <div class="switch-desc">{{ t('settings.tasDesc') }}</div>
      </div>
      <button
        type="button"
        class="pill-toggle"
        :class="{ on: assist }"
        :aria-pressed="assist"
        @click="emit('toggleTas')"
      >
        {{ assist ? t('common.on') : t('common.off') }}
      </button>
    </div>

    <div class="switch-row">
      <div>
        <div class="switch-label">{{ t('settings.autoPlay') }}</div>
        <div class="switch-desc">{{ t('settings.autoPlayDesc') }}</div>
      </div>
      <button
        type="button"
        class="pill-toggle"
        :class="{ on: autoPlay }"
        :aria-pressed="autoPlay"
        @click="emit('toggleAutoPlay')"
      >
        {{ autoPlay ? t('common.on') : t('common.off') }}
      </button>
    </div>

    <div class="sub-block">
      <div class="switch-label">{{ t('settings.judge') }}</div>
      <div class="judge-seg">
        <button
          type="button"
          class="seg-btn"
          :class="{ active: judgeMode === 'lenient' }"
          @click="emit('setJudgeMode', 'lenient')"
        >
          <b>{{ t('settings.judgeLenientTitle') }}</b>
          <span>{{ t('settings.judgeLenientDesc') }}</span>
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ active: judgeMode === 'strict' }"
          @click="emit('setJudgeMode', 'strict')"
        >
          <b>{{ t('settings.judgeStrictTitle') }}</b>
          <span>{{ t('settings.judgeStrictDesc') }}</span>
        </button>
      </div>
    </div>

    <div class="sub-block">
      <div class="switch-label">{{ t('settings.speed') }}</div>
      <div class="speed-grid">
        <button
          v-for="opt in SPEED_OPTIONS"
          :key="opt"
          type="button"
          class="theme-chip speed-chip"
          :class="{ active: speed === opt }"
          @click="emit('setSpeed', opt)"
        >
          {{ opt }}×
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.card {
  padding: 12px 14px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: var(--dsh-radius, 12px);
  background: color-mix(in srgb, var(--dsh-bg, #f5f6f8) 45%, var(--dsh-surface, #fff));
}

.section-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--dsh-text, #111);
  margin-bottom: 8px;
}

.inline-links {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.link-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--dsh-accent, #2f6fed);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.judge-seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 6px;
}

.seg-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 10px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text-2, #555);
  cursor: pointer;
  font-family: var(--dsh-font, system-ui, sans-serif);
}

.seg-btn b {
  font-size: 13px;
  color: var(--dsh-text, #111);
}

.seg-btn span {
  font-size: 11px;
  color: var(--dsh-text-3, #888);
}

.seg-btn.active {
  border-color: var(--dsh-accent, #2f6fed);
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 10%, var(--dsh-surface, #fff));
}

.seg-btn.active b {
  color: var(--dsh-accent, #2f6fed);
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
}

.switch-row + .switch-row {
  border-top: 1px solid var(--dsh-border, #e5e5e5);
  margin-top: 6px;
  padding-top: 10px;
}

.switch-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsh-text, #111);
}

.switch-desc {
  margin-top: 2px;
  font-size: 11px;
  color: var(--dsh-text-3, #888);
}

.pill-toggle {
  min-width: 56px;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 999px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text-2, #555);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.pill-toggle.on {
  background: var(--dsh-accent, #2f6fed);
  border-color: transparent;
  color: var(--dsh-on-accent, #fff);
}

.sub-block {
  border-top: 1px solid var(--dsh-border, #e5e5e5);
  margin-top: 8px;
  padding-top: 10px;
}

.speed-grid {
  margin-top: 6px;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.speed-chip {
  justify-content: center;
  font-family: var(--dsh-mono, ui-monospace, monospace);
}

.volume-row {
  padding: 6px 0 4px;
}

.volume-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.volume-val {
  font: 700 12px / 1 var(--dsh-mono, ui-monospace, monospace);
  color: var(--dsh-text-2, #555);
  font-variant-numeric: tabular-nums;
}

.volume-slider {
  width: 100%;
  accent-color: var(--dsh-accent, #2f6fed);
  cursor: pointer;
}

.volume-slider:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.hitsound-grid {
  margin-top: 6px;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.hitsound-chip {
  justify-content: center;
}

.lang-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.lang-chip {
  justify-content: center;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.theme-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  border-radius: 10px;
  background: var(--dsh-surface, #fff);
  color: var(--dsh-text, #111);
  font: 600 12px var(--dsh-font, system-ui, sans-serif);
  cursor: pointer;
}

.theme-chip.active {
  border-color: var(--dsh-accent, #2f6fed);
  background: color-mix(in srgb, var(--dsh-accent, #2f6fed) 12%, var(--dsh-surface, #fff));
  color: var(--dsh-accent, #2f6fed);
}

.swatch-pair {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  border: 1px solid var(--dsh-border, #e5e5e5);
  background: var(--dsh-bg, #f5f6f8);
}

.swatch-pair i {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 999px;
}
</style>
