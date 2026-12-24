import type { ThemeColors } from './types';

function readCssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export function readThemeColors(): ThemeColors {
  return {
    sky: readCssVar('--dsh-surface', '#ffffff'),
    bg: readCssVar('--dsh-bg', '#f5f6f8'),
    accent: readCssVar('--dsh-accent', '#2f6fed'),
    onAccent: readCssVar('--dsh-on-accent', '#ffffff'),
    text: readCssVar('--dsh-text', '#111111'),
    text2: readCssVar('--dsh-text-2', '#555555'),
    border: readCssVar('--dsh-border', '#e2e2e6'),
    success: readCssVar('--dsh-success', '#2f9e5f'),
    warning: readCssVar('--dsh-warning', '#e59a1a'),
    danger: readCssVar('--dsh-danger', '#d64545'),
  };
}

/**
 * Watches host app's dynamic theme style tag (`style[data-dsh-app]`) if present.
 */
export function observeHostTheme(onChange: () => void): () => void {
  const styleTag = document.querySelector('style[data-dsh-app]');
  if (!styleTag) return () => {};
  const observer = new MutationObserver(onChange);
  observer.observe(styleTag, { childList: true, characterData: true, subtree: true });
  return () => observer.disconnect();
}
