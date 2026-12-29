import { ref } from 'vue';
import { storage } from '../game/storage';
import { en } from './locales/en';
import { ja } from './locales/ja';
import { zhCN, type MessageKey, type Messages } from './locales/zh-CN';

export type Locale = 'zh-CN' | 'en' | 'ja';
export type { MessageKey, Messages };

export interface LocaleOption {
  id: Locale;
  label: string;
}

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { id: 'zh-CN', label: '简体中文' },
  { id: 'en', label: 'English' },
  { id: 'ja', label: '日本語' },
];

const MESSAGES: Record<Locale, Messages> = {
  'zh-CN': zhCN,
  en,
  ja,
};

function isLocale(val: string): val is Locale {
  return val === 'zh-CN' || val === 'en' || val === 'ja';
}

function detectInitialLocale(): Locale {
  const saved = storage.get('locale', '');
  if (isLocale(saved)) return saved;
  if (typeof navigator !== 'undefined') {
    const lang = (navigator.language || '').toLowerCase();
    if (lang.startsWith('ja')) return 'ja';
    if (lang.startsWith('zh')) return 'zh-CN';
    if (lang) return 'en';
  }
  return 'zh-CN';
}

const locale = ref<Locale>(detectInitialLocale());

function syncDocumentMeta(loc: Locale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = loc;
  document.title = MESSAGES[loc]['app.title'];
}

syncDocumentMeta(locale.value);

export function setLocale(next: Locale): void {
  if (!isLocale(next) || locale.value === next) return;
  locale.value = next;
  storage.set('locale', next);
  syncDocumentMeta(next);
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const template = MESSAGES[locale.value][key] ?? zhCN[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`,
  );
}

export function useI18n() {
  return {
    locale,
    setLocale,
    t,
    LOCALE_OPTIONS,
  };
}
