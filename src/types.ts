/** BerryScan v1.1.0 — 型定義 */

export type LightingCondition = '自然光' | 'LED' | '蛍光灯' | 'その他';
export const LIGHTING_CONDITIONS: LightingCondition[] = ['自然光', 'LED', '蛍光灯', 'その他'];

/* ----------------------------- 解析対象 ----------------------------- */

/** 解析対象（自動セグメント） */
export type AnalysisMode = 'whole' | 'fruit' | 'peel' | 'flesh' | 'core' | 'custom';

export type AnalysisModeMeta = {
  key: AnalysisMode;
  label: string;
  short: string;
  /** オーバーレイ表示色 */
  color: string;
  /** 薄い背景色（CSS） */
  tint: string;
  description: string;
  /** 比較グラフ等での表示に使う（カスタムは除外可） */
  comparable: boolean;
};

export const ANALYSIS_MODES: AnalysisModeMeta[] = [
  {
    key: 'whole',
    label: 'ヘタを含む全体',
    short: '全体',
    color: '#dc2626',
    tint: '#fee2e2',
    description: '果実全体にヘタ（緑色領域）を加えた範囲。',
    comparable: true,
  },
  {
    key: 'fruit',
    label: 'ヘタ除外果実',
    short: '果実',
    color: '#ef4444',
    tint: '#fee2e2',
    description: '果実本体のみ。ヘタ・背景を除いた全周。',
    comparable: true,
  },
  {
    key: 'peel',
    label: '果皮のみ',
    short: '果皮',
    color: '#eab308',
    tint: '#fef9c3',
    description: '果実外周のリング状領域。厚みは比率で変更できます。',
    comparable: true,
  },
  {
    key: 'flesh',
    label: '果肉のみ',
    short: '果肉',
    color: '#2563eb',
    tint: '#dbeafe',
    description: '果実全体から果皮と中心部を除いた領域（果肉 = 全体 − 果皮 − 中心部）。',
    comparable: true,
  },
  {
    key: 'core',
    label: '中心部のみ',
    short: '中心',
    color: '#7c3aed',
    tint: '#ede9fe',
    description: '重心から推定した中心部。径は比率で変更できます。',
    comparable: true,
  },
  {
    key: 'custom',
    label: 'カスタム',
    short: 'カスタム',
    color: '#0f766e',
    tint: '#ccfbf1',
    description: '手動修正モードで作成・調整した任意領域。',
    comparable: false,
  },
];

export const ANALYSIS_MODE_MAP: Record<AnalysisMode, AnalysisModeMeta> = ANALYSIS_MODES.reduce(
  (acc, m) => ({ ...acc, [m.key]: m }),
  {} as Record<AnalysisMode, AnalysisModeMeta>,
);

export function isAnalysisMode(value: unknown): value is AnalysisMode {
  return typeof value === 'string' && ANALYSIS_MODES.some((m) => m.key === value);
}

/** 果皮・中心部の比率（%）選択肢 */
export const RATIO_OPTIONS = [5, 10, 15, 20, 25] as const;

/* ----------------------------- 解析オプション ----------------------------- */

export type AnalysisOptions = {
  /** 赤色面積率のしきい値（Lab a*） */
  redThreshold: number;
  /** 暗部（種子・陰影）を除外 */
  excludeDark: boolean;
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

/* ----------------------------- 手動修正 ----------------------------- */

export type EditTool = 'add' | 'subtract' | 'polygon' | 'lasso' | 'eraser' | 'removeRegion';

export type EditOperation = {
  tool: EditTool;
  brush: number;
  /** 正規化座標（0..1）を x,y 順に格納。ポリゴンは頂点列。 */
  points: number[];
  /** 適用先の解析対象 */
  mode: AnalysisMode;
  at: string;
};

export const BRUSH_SIZES = [5, 10, 20, 50, 100] as const;
export const ZOOM_LEVELS = [0.5, 1, 2, 4, 8] as const;

/* ----------------------------- Firestore ----------------------------- */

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
  /* v1.1.0 追加 */
  analysisMode: AnalysisMode;
  /** 自動認識精度 0–100 */
  confidenceScore: number;
  /** 解析対象面積（画像全体に対する %） */
  maskArea: number;
  manualCorrection: boolean;
  /** 果皮リング厚み（% of radius） */
  peelRatio: number;
  /** 中心部径（% of area） */
  coreRatio: number;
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
  analysisMode: AnalysisMode;
  confidenceScore: number;
  maskArea: number;
  manualCorrection: boolean;
  peelRatio: number;
  coreRatio: number;
  metrics: Metrics;
  maskBlob: Blob;
  /** 一括保存時に同一IDを共有する場合の上書き用 */
  recordId?: string;
  maskWidth: number;
  maskHeight: number;
  contour: number[];
  editHistory: EditOperation[];
};

/* ----------------------------- IndexedDB ----------------------------- */

/** IndexedDB berryscan_local / local_images */
export type LocalImage = {
  id: string;
  createdAt: string;
  imageBlob: Blob;
  imageName: string;
  thumbnailBlob: Blob;
};

/** IndexedDB berryscan_local / analysis_masks（v1.1.0 追加） */
export type LocalMask = {
  id: string;
  createdAt: string;
  width: number;
  height: number;
  /** 解析対象マスク（PNG, 白=対象） */
  maskBlob: Blob;
  /** 認識輪郭（正規化 0..1 の x,y 配列） */
  contour: number[];
  editHistory: EditOperation[];
  /** 同一画像内の区分別スコア（比較用） */
  segmentScores: Partial<Record<AnalysisMode, number>>;
};

/** IndexedDB berryscan_local / analysis_cache */
export type AnalysisCacheEntry = {
  id: string;
  linkedImageId: string;
  colorScore: number;
  redIndex: number;
  aValue: number;
  createdAt: string;
  analysisMode?: AnalysisMode;
};

export type RecordFilters = {
  variety: string;
  plantId: string;
  measurementDate: string;
  query: string;
  mode: string;
};

export type SortOrder = 'newest' | 'oldest' | 'score';

export type RepositoryMode = 'firebase' | 'local';

export type StoredSettings = {
  redThreshold: number;
  excludeDark: boolean;
  excludeBackground: boolean;
  whiteBalance: boolean;
  analysisCount: number;
  peelRatio: number;
  coreRatio: number;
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
