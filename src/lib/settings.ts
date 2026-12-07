/** 端末設定の永続化 */
import type { StoredSettings } from '../types';

const KEY = 'berryscan:settings:v1';

export const DEFAULT_SETTINGS: StoredSettings = {
  redThreshold: 20,
  excludeDark: true,
  excludeBackground: true,
  whiteBalance: true,
  analysisCount: 0,
  peelRatio: 15,
  coreRatio: 10,
};

export function loadSettings(): StoredSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw) as Partial<StoredSettings>;
    return {
      redThreshold: typeof p.redThreshold === 'number' ? p.redThreshold : DEFAULT_SETTINGS.redThreshold,
      excludeDark: p.excludeDark ?? DEFAULT_SETTINGS.excludeDark,
      excludeBackground: p.excludeBackground ?? DEFAULT_SETTINGS.excludeBackground,
      whiteBalance: p.whiteBalance ?? DEFAULT_SETTINGS.whiteBalance,
      analysisCount: typeof p.analysisCount === 'number' ? p.analysisCount : 0,
      peelRatio: typeof p.peelRatio === 'number' ? p.peelRatio : DEFAULT_SETTINGS.peelRatio,
      coreRatio: typeof p.coreRatio === 'number' ? p.coreRatio : DEFAULT_SETTINGS.coreRatio,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: StoredSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* 保存できなくても解析は継続 */
  }
}

export function bumpAnalysisCount(): number {
  const next = { ...loadSettings(), analysisCount: loadSettings().analysisCount + 1 };
  saveSettings(next);
  return next.analysisCount;
}
