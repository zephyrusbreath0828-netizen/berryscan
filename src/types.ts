/** BerryScan v1.0.0 — 型定義 */

export type LightingCondition = '自然光' | 'LED' | '蛍光灯' | 'その他';
export const LIGHTING_CONDITIONS: LightingCondition[] = ['自然光', 'LED', '蛍光灯', 'その他'];

export type RegionShape = 'rect' | 'circle';

/** 解析領域（画像座標） */
export type Region =
  | { shape: 'rect'; x: number; y: number; w: number; h: number }
  | { shape: 'circle'; cx: number; cy: number; r: number };

export type AnalysisOptions = {
  /** 赤色面積率のしきい値（Lab a*） */
  redThreshold: number;
  /** 暗部（種子・陰影）を除外 */
  excludeDark: boolean;
  /** 白背景を除外 */
  excludeBackground: boolean;
  /** ホワイトバランス補正 */
  whiteBalance: boolean;
};

export type ScoreComponent = {
  key: 'a' | 'redIndex' | 'redRatio';
  label: string;
  value: number;
  weight: number;
};

export type Metrics = {
  rMean: number;
  gMean: number;
  bMean: number;
  hMean: number;
  sMean: number;
  vMean: number;
  lValue: number;
  aValue: number;
  bValue: number;
  redIndex: number;
  redRatio: number;
  colorVariance: number;
  colorScore: number;
  sampledPixels: number;
  excludedDarkPixels: number;
  excludedBackgroundPixels: number;
  aStd: number;
  /** WB 補正時のチャンネルゲイン（未補正は null） */
  gains: { r: number; g: number; b: number } | null;
  scoreComponents: ScoreComponent[];
};

export type ScoreBandKey = 'deep' | 'red' | 'mid' | 'pale' | 'white';

/** Firestore analysis_records のドキュメント（フィールド名は仕様どおり） */
export type AnalysisRecord = {
  id: string;
  createdAt: string;
  varietyName: string;
  plantId: string | null;
  fruitNo: string | null;
  measurementDate: string;
  cultivationGroup: string | null;
  comment: string | null;
  rMean: number;
  gMean: number;
  bMean: number;
  hMean: number;
  sMean: number;
  vMean: number;
  lValue: number;
  aValue: number;
  bValue: number;
  redIndex: number;
  redRatio: number;
  colorVariance: number;
  colorScore: number;
  deviceType: string;
  captureDateTime: string;
  lightingCondition: string;
};

export type NewAnalysisInput = {
  varietyName: string;
  plantId: string;
  fruitNo: string;
  measurementDate: string;
  cultivationGroup: string;
  comment: string;
  lightingCondition: LightingCondition;
  deviceType: string;
  captureDateTime: string;
  imageBlob: Blob;
  imageName: string;
  thumbnailBlob: Blob;
  region: Region;
  metrics: Metrics;
  redThreshold: number;
};

/** IndexedDB berryscan_local / local_images */
export type LocalImage = {
  id: string;
  createdAt: string;
  imageBlob: Blob;
  imageName: string;
  thumbnailBlob: Blob;
};

/** IndexedDB berryscan_local / analysis_cache */
export type AnalysisCacheEntry = {
  id: string;
  linkedImageId: string;
  colorScore: number;
  redIndex: number;
  aValue: number;
  createdAt: string;
};

export type RecordFilters = {
  variety: string;
  plantId: string;
  measurementDate: string;
  query: string;
};

export type SortOrder = 'newest' | 'oldest' | 'score';

export type RepositoryMode = 'firebase' | 'local';

export type StoredSettings = {
  redThreshold: number;
  excludeDark: boolean;
  excludeBackground: boolean;
  whiteBalance: boolean;
  analysisCount: number;
};

export const SCORE_BANDS: Record<
  ScoreBandKey,
  { min: number; max: number; label: string; short: string; color: string; text: string; bg: string }
> = {
  deep: { min: 80, max: 100, label: '濃赤', short: '濃赤', color: '#7f1d1d', text: 'text-berry-900', bg: 'bg-berry-900' },
  red: { min: 60, max: 79, label: '赤', short: '赤', color: '#dc2626', text: 'text-berry-700', bg: 'bg-berry-600' },
  mid: { min: 40, max: 59, label: '中間', short: '中間', color: '#f87171', text: 'text-berry-500', bg: 'bg-berry-400' },
  pale: { min: 20, max: 39, label: '淡赤', short: '淡赤', color: '#fca5a5', text: 'text-berry-400', bg: 'bg-berry-300' },
  white: { min: 0, max: 19, label: '白色傾向', short: '白', color: '#d6d3d1', text: 'text-ink-500', bg: 'bg-stone-300' },
};

export const CULTIVATION_GROUPS = ['促成', '半促成', '露地', '雨よけ', 'ポット', 'その他'];
