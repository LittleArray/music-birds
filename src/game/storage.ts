const STORAGE_PREFIX = 'flying-birds:';

export const storage = {
  get(key: string, fallback: string): string {
    try {
      const value = localStorage.getItem(STORAGE_PREFIX + key);
      return value == null ? fallback : value;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: string | number): void {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, String(value));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  },
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
