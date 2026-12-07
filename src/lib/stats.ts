/** 集計・整形ユーティリティ */
import { ANALYSIS_MODE_MAP, type AnalysisMode, type AnalysisRecord, type RecordFilters, type SortOrder } from '../types';

export function filterRecords(records: AnalysisRecord[], f: RecordFilters): AnalysisRecord[] {
  const q = f.query.trim().toLowerCase();
  return records.filter((r) => {
    if (f.variety && r.varietyName !== f.variety) return false;
    if (f.plantId && !(r.plantId ?? '').toLowerCase().includes(f.plantId.toLowerCase())) return false;
    if (f.measurementDate && r.measurementDate !== f.measurementDate) return false;
    if (f.mode && r.analysisMode !== f.mode) return false;
    if (q) {
      const hay = [r.varietyName, r.plantId, r.fruitNo, r.comment, r.cultivationGroup, r.lightingCondition]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function sortRecords(records: AnalysisRecord[], sort: SortOrder): AnalysisRecord[] {
  const copy = [...records];
  if (sort === 'score') return copy.sort((a, b) => b.colorScore - a.colorScore);
  if (sort === 'oldest') return copy.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  return copy.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function uniqueValues(records: AnalysisRecord[], key: 'varietyName' | 'plantId' | 'cultivationGroup'): string[] {
  const set = new Set<string>();
  records.forEach((r) => {
    const v = r[key];
    if (v) set.add(v);
  });
  return [...set].sort((a, b) => a.localeCompare(b, 'ja'));
}

export type VarietyAverage = { variety: string; mean: number; count: number; min: number; max: number };

export function varietyAverages(records: AnalysisRecord[]): VarietyAverage[] {
  const map = new Map<string, number[]>();
  records.forEach((r) => {
    const key = r.varietyName || '未設定';
    const list = map.get(key) ?? [];
    list.push(r.colorScore);
    map.set(key, list);
  });
  return [...map.entries()]
    .map(([variety, scores]) => ({
      variety,
      mean: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10,
      count: scores.length,
      min: Math.min(...scores),
      max: Math.max(...scores),
    }))
    .sort((a, b) => b.mean - a.mean);
}

export function histogram(scores: number[], binSize = 10) {
  const bins = Array.from({ length: Math.ceil(100 / binSize) }, (_, i) => ({
    label: `${i * binSize}–${(i + 1) * binSize - 1}`,
    from: i * binSize,
    to: (i + 1) * binSize - 1,
    count: 0,
  }));
  scores.forEach((s) => {
    const idx = Math.min(bins.length - 1, Math.floor(Math.max(0, s) / binSize));
    bins[idx].count += 1;
  });
  return bins;
}

export type TrendPoint = { date: string; value: number; label: string; id: string };

export function timeSeries(records: AnalysisRecord[]): TrendPoint[] {
  return [...records]
    .sort((a, b) => (a.measurementDate < b.measurementDate ? -1 : 1))
    .map((r) => ({
      date: r.measurementDate,
      value: r.colorScore,
      label: [r.varietyName, r.plantId, r.fruitNo && `No.${r.fruitNo}`].filter(Boolean).join(' / '),
      id: r.id,
    }));
}

export function summary(records: AnalysisRecord[]) {
  const varieties = new Set(records.map((r) => r.varietyName).filter(Boolean));
  const plants = new Set(records.map((r) => r.plantId).filter(Boolean));
  const avg = records.length ? records.reduce((a, r) => a + r.colorScore, 0) / records.length : 0;
  return {
    count: records.length,
    varieties: varieties.size,
    plants: plants.size,
    avgScore: Math.round(avg * 10) / 10,
  };
}

export function formatDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${formatDate(iso)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function relativeDate(iso: string): string {
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return '—';
  const diff = Date.now() - d;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'たった今';
  if (min < 60) return `${min}分前`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}時間前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}日前`;
  return formatDate(iso);
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** デバイス種別（deviceType に保存） */
export function detectDeviceType(): string {
  const ua = navigator.userAgent;
  if (/iPad|Macintosh.*Mobile/.test(ua)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android Phone' : 'Android Tablet';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/Macintosh|Mac OS X/.test(ua)) return 'Mac';
  if (/Linux/.test(ua)) return 'Linux PC';
  return 'その他';
}

export type ModeAverage = { mode: AnalysisMode; label: string; color: string; mean: number; count: number };

/** 解析対象（区分）別の平均スコア */
export function modeAverages(records: AnalysisRecord[]): ModeAverage[] {
  const map = new Map<AnalysisMode, number[]>();
  records.forEach((r) => {
    const list = map.get(r.analysisMode) ?? [];
    list.push(r.colorScore);
    map.set(r.analysisMode, list);
  });
  return [...map.entries()]
    .map(([mode, scores]) => ({
      mode,
      label: ANALYSIS_MODE_MAP[mode]?.short ?? mode,
      color: ANALYSIS_MODE_MAP[mode]?.color ?? '#e11d48',
      mean: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10,
      count: scores.length,
    }))
    .sort((a, b) => b.mean - a.mean);
}

/** 品種 × 解析対象 の平均スコア（ヒートマップ用） */
export function modeVarietyMatrix(records: AnalysisRecord[]) {
  const varieties = [...new Set(records.map((r) => r.varietyName || '未設定'))].sort((a, b) => a.localeCompare(b, 'ja')).slice(0, 8);
  const modes = [...new Set(records.map((r) => r.analysisMode))];
  const cells = varieties.map((variety) =>
    modes.map((mode) => {
      const rows = records.filter((r) => (r.varietyName || '未設定') === variety && r.analysisMode === mode);
      if (!rows.length) return null;
      return Math.round((rows.reduce((a, r) => a + r.colorScore, 0) / rows.length) * 10) / 10;
    }),
  );
  return { varieties, modes, cells };
}

/** 測定日 × 区分 の系列（折れ線用） */
export function modeSeries(records: AnalysisRecord[]) {
  const dates = [...new Set(records.map((r) => r.measurementDate))].sort();
  const modes = [...new Set(records.map((r) => r.analysisMode))];
  const series = modes.map((mode) => ({
    mode,
    label: ANALYSIS_MODE_MAP[mode]?.short ?? mode,
    color: ANALYSIS_MODE_MAP[mode]?.color ?? '#e11d48',
    points: dates.map((date) => {
      const rows = records.filter((r) => r.measurementDate === date && r.analysisMode === mode);
      return rows.length ? Math.round((rows.reduce((a, r) => a + r.colorScore, 0) / rows.length) * 10) / 10 : null;
    }),
  }));
  return { dates, series };
}
