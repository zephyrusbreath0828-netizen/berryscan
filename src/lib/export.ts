/** CSV / Excel 出力 */
import type { AnalysisRecord } from '../types';

type Column = { key: keyof AnalysisRecord; label: string };

const COLUMNS: Column[] = [
  { key: 'id', label: 'ID' },
  { key: 'createdAt', label: '登録日時' },
  { key: 'varietyName', label: '品種名' },
  { key: 'plantId', label: '個体ID' },
  { key: 'fruitNo', label: '果実番号' },
  { key: 'measurementDate', label: '測定日' },
  { key: 'cultivationGroup', label: '栽培区分' },
  { key: 'comment', label: 'コメント' },
  { key: 'rMean', label: 'R平均' },
  { key: 'gMean', label: 'G平均' },
  { key: 'bMean', label: 'B平均' },
  { key: 'hMean', label: 'H平均' },
  { key: 'sMean', label: 'S平均' },
  { key: 'vMean', label: 'V平均' },
  { key: 'lValue', label: 'L*' },
  { key: 'aValue', label: 'a*' },
  { key: 'bValue', label: 'b*' },
  { key: 'redIndex', label: 'Red Index' },
  { key: 'redRatio', label: '赤色面積率(%)' },
  { key: 'colorVariance', label: '色ムラ指数' },
  { key: 'colorScore', label: '果肉色スコア' },
  { key: 'deviceType', label: '端末' },
  { key: 'captureDateTime', label: '撮影日時' },
  { key: 'lightingCondition', label: '撮影条件' },
];

function cell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function recordsToCsv(records: AnalysisRecord[]): string {
  const header = COLUMNS.map((c) => c.label).join(',');
  const rows = records.map((r) => COLUMNS.map((c) => cell(r[c.key])).join(','));
  return [header, ...rows].join('\r\n');
}

export function exportFilename(prefix: string, ext: string): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${prefix}_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadCsv(records: AnalysisRecord[], filename: string): void {
  // UTF-8 BOM 付き（Excel で文字化けしない）
  const blob = new Blob(['\uFEFF' + recordsToCsv(records)], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
}

export async function downloadExcel(records: AnalysisRecord[], filename: string): Promise<void> {
  const XLSX = await import('xlsx');
  const header = COLUMNS.map((c) => c.label);
  const body = records.map((r) => COLUMNS.map((c) => r[c.key] ?? ''));
  const ws = XLSX.utils.aoa_to_sheet([header, ...body]);
  ws['!cols'] = COLUMNS.map((c) => ({ wch: Math.max(10, Math.min(28, c.label.length * 2 + 4)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '解析記録');

  const defs = [
    ['指標', '定義'],
    ['Red Index', '(R − G) / (R + G)'],
    ['赤色面積率', 'ROI 内で a* がしきい値以上の画素割合（%）'],
    ['色ムラ指数', 'ROI 内 a* の標準偏差'],
    ['果肉色スコア', '0.45×norm(a*) + 0.30×norm(RedIndex) + 0.25×norm(赤色面積率)'],
    ['色階級', '80–100 濃赤 / 60–79 赤 / 40–59 中間 / 20–39 淡赤 / 0–19 白色傾向'],
    ['ホワイトバランス', '解析時に補正 ON の場合、グレーワールド法によるチャンネルゲインを適用'],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(defs);
  ws2['!cols'] = [{ wch: 16 }, { wch: 72 }];
  XLSX.utils.book_append_sheet(wb, ws2, '指標定義');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownload(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename);
}
