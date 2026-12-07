/**
 * BerryScan 解析エンジン
 * - 矩形 / 円形の解析領域から RGB・HSV・Lab を集計
 * - Red Index・赤色面積率・色ムラ指数・果肉色スコアを算出
 * - ホワイトバランス補正（グレーワールド法）ON/OFF に対応
 * - 自動検出は赤色マスク最大連結成分の外接矩形を利用
 */
import { clamp, circularMeanDeg, rgbToHsv } from './color';
import type { AnalysisOptions, Metrics, Region, ScoreComponent } from '../types';

const LINEAR_LUT = new Float64Array(256);
for (let i = 0; i < 256; i += 1) {
  const v = i / 255;
  LINEAR_LUT[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export class AnalysisError extends Error {
  code: 'EMPTY_REGION' | 'TOO_SMALL' | 'INVALID_REGION' | 'DECODE';
  constructor(code: AnalysisError['code'], message: string) {
    super(message);
    this.name = 'AnalysisError';
    this.code = code;
  }
}

export type Detection = {
  region: Region;
  rect: Region;
  circle: Region;
  confidence: number;
  method: 'red-mask' | 'fallback';
};

/** 赤色マスクの最大連結成分から解析領域を推定する */
export function detectRegion(imageData: ImageData): Detection {
  const { width, height, data } = imageData;
  const scale = Math.min(1, 320 / Math.max(width, height));
  const sw = Math.max(1, Math.round(width * scale));
  const sh = Math.max(1, Math.round(height * scale));
  const mask = new Uint8Array(sw * sh);
  let seeds = 0;

  for (let y = 0; y < sh; y += 1) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < sw; x += 1) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const i = (sy * width + sx) * 4;
      const { h, s, v } = rgbToHsv(data[i], data[i + 1], data[i + 2]);
      const red = s >= 0.24 && v >= 0.1 && (h <= 45 || h >= 312);
      const pink = s >= 0.14 && v >= 0.35 && h >= 320;
      if (red || pink) {
        mask[y * sw + x] = 1;
        seeds += 1;
      }
    }
  }

  const fallback = (): Detection => {
    const rect: Region = { shape: 'rect', x: width * 0.18, y: height * 0.18, w: width * 0.64, h: height * 0.64 };
    const circle: Region = { shape: 'circle', cx: width / 2, cy: height / 2, r: Math.min(width, height) * 0.3 };
    return { region: rect, rect, circle, confidence: 0, method: 'fallback' };
  };

  if (seeds < sw * sh * 0.004) return fallback();

  const labels = new Int32Array(sw * sh).fill(-1);
  const queue = new Int32Array(sw * sh);
  let bestLabel = -1;
  let bestSize = 0;
  let label = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] !== 1 || labels[i] !== -1) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    labels[i] = label;
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % sw;
      const cy = (cur - cx) / sw;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= sw || ny >= sh) continue;
          const ni = ny * sw + nx;
          if (mask[ni] === 1 && labels[ni] === -1) {
            labels[ni] = label;
            queue[tail++] = ni;
          }
        }
      }
    }
    if (tail > bestSize) {
      bestSize = tail;
      bestLabel = label;
    }
    label += 1;
  }

  if (bestSize < 40 || bestLabel < 0) return fallback();

  let minX = sw;
  let minY = sh;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      if (labels[y * sw + x] !== bestLabel) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  // 赤色マスクの重心と標準偏差から領域を決める（外接矩形だと背景の角を含むため）
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumYY = 0;
  let n = 0;
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      if (labels[y * sw + x] !== bestLabel) continue;
      sumX += x;
      sumY += y;
      sumXX += x * x;
      sumYY += y * y;
      n += 1;
    }
  }
  const mx = sumX / n;
  const my = sumY / n;
  const sx = Math.sqrt(Math.max(1, sumXX / n - mx * mx));
  const sy = Math.sqrt(Math.max(1, sumYY / n - my * my));
  const inv = 1 / scale;

  // 約 95% の赤色画素を含む範囲。外接矩形では背景の角が入りスコアが過小になる。
  const rx = Math.min((maxX - minX + 1) / 2, sx * 1.96);
  const ry = Math.min((maxY - minY + 1) / 2, sy * 1.96);
  const cx = clamp(mx, rx, sw - rx);
  const cy = clamp(my, ry, sh - ry);
  const x = (cx - rx) * inv;
  const y = (cy - ry) * inv;
  const w = Math.max(8, rx * 2 * inv);
  const h = Math.max(8, ry * 2 * inv);
  const rect: Region = {
    shape: 'rect',
    x: clamp(x, 0, Math.max(0, width - w)),
    y: clamp(y, 0, Math.max(0, height - h)),
    w: clamp(w, 8, width),
    h: clamp(h, 8, height),
  };
  const circle: Region = {
    shape: 'circle',
    cx: clamp(cx * inv, 0, width),
    cy: clamp(cy * inv, 0, height),
    r: clamp(Math.sqrt((rx * rx + ry * ry) / 2) * inv, 8, Math.max(width, height)),
  };
  const areaFrac = (w * h) / (width * height);
  return {
    region: rect,
    rect,
    circle,
    confidence: Math.round(clamp(0.5 + areaFrac, 0.3, 0.95) * 100) / 100,
    method: 'red-mask',
  };
}

export function clampRegion(region: Region, width: number, height: number): Region {
  if (region.shape === 'rect') {
    const w = clamp(region.w, 8, width);
    const h = clamp(region.h, 8, height);
    return { shape: 'rect', x: clamp(region.x, 0, width - w), y: clamp(region.y, 0, height - h), w, h };
  }
  return { shape: 'circle', cx: clamp(region.cx, 0, width), cy: clamp(region.cy, 0, height), r: clamp(region.r, 4, Math.max(width, height)) };
}

function bounds(region: Region, width: number, height: number) {
  if (region.shape === 'rect') {
    return {
      x0: Math.max(0, Math.floor(region.x)),
      x1: Math.min(width - 1, Math.ceil(region.x + region.w)),
      y0: Math.max(0, Math.floor(region.y)),
      y1: Math.min(height - 1, Math.ceil(region.y + region.h)),
    };
  }
  return {
    x0: Math.max(0, Math.floor(region.cx - region.r)),
    x1: Math.min(width - 1, Math.ceil(region.cx + region.r)),
    y0: Math.max(0, Math.floor(region.cy - region.r)),
    y1: Math.min(height - 1, Math.ceil(region.cy + region.r)),
  };
}

function contains(region: Region, x: number, y: number): boolean {
  if (region.shape === 'rect') {
    return x >= region.x && x <= region.x + region.w && y >= region.y && y <= region.y + region.h;
  }
  const dx = x - region.cx;
  const dy = y - region.cy;
  return dx * dx + dy * dy <= region.r * region.r;
}

export function regionArea(region: Region): number {
  return region.shape === 'rect' ? region.w * region.h : Math.PI * region.r * region.r;
}

export function scoreComponents(aValue: number, redIndex: number, redRatio: number): ScoreComponent[] {
  return [
    { key: 'a', label: 'a*（赤味）', value: clamp(((aValue - 10) / 38) * 100, 0, 100), weight: 0.45 },
    { key: 'redIndex', label: 'Red Index', value: clamp(((redIndex - 0.1) / 0.5) * 100, 0, 100), weight: 0.3 },
    { key: 'redRatio', label: '赤色面積率', value: clamp((redRatio / 85) * 100, 0, 100), weight: 0.25 },
  ];
}

export function computeScore(aValue: number, redIndex: number, redRatio: number): number {
  const sum = scoreComponents(aValue, redIndex, redRatio).reduce((acc, c) => acc + c.value * c.weight, 0);
  return Math.round(clamp(sum, 0, 100) * 10) / 10;
}

export function bandForScore(score: number) {
  if (score >= 80) return 'deep' as const;
  if (score >= 60) return 'red' as const;
  if (score >= 40) return 'mid' as const;
  if (score >= 20) return 'pale' as const;
  return 'white' as const;
}

function labOf(r: number, g: number, b: number) {
  const lr = LINEAR_LUT[r];
  const lg = LINEAR_LUT[g];
  const lb = LINEAR_LUT[b];
  const x = (lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375) / 0.95047;
  const y = lr * 0.2126729 + lg * 0.7151522 + lb * 0.072175;
  const z = (lr * 0.0193339 + lg * 0.119192 + lb * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 0.008856451679 ? Math.cbrt(t) : 7.787037037 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/**
 * 解析領域内の画素から色指標を算出する。
 * @param sampleStep 1=全画素, 2 以上=間引き（プレビュー用）
 */
export function analyzeRegion(
  imageData: ImageData,
  region: Region,
  options: AnalysisOptions,
  sampleStep = 1,
): Metrics {
  const { width, height, data } = imageData;
  if (region.shape === 'rect' ? region.w < 3 || region.h < 3 : region.r < 2) {
    throw new AnalysisError('INVALID_REGION', '解析領域が小さすぎます。領域を広げてください。');
  }
  const step = Math.max(1, Math.round(sampleStep));
  const { x0, x1, y0, y1 } = bounds(region, width, height);
  const threshold = clamp(options.redThreshold, -20, 80);

  // --- pass 1: 平均（除外判定込み） ---
  let n = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let dark = 0;
  let bg = 0;
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      if (!contains(region, x, y)) continue;
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const { s, v } = rgbToHsv(r, g, b);
      if (options.excludeDark && v < 0.17) {
        dark += 1;
        continue;
      }
      if (options.excludeBackground && s < 0.12 && v > 0.86) {
        bg += 1;
        continue;
      }
      n += 1;
      sumR += r;
      sumG += g;
      sumB += b;
    }
  }

  if (n === 0) throw new AnalysisError('EMPTY_REGION', '解析領域に有効な画素がありません。領域を広げるか、除外設定を変更してください。');
  if (n < 30) throw new AnalysisError('TOO_SMALL', '解析領域が小さすぎます（有効画素が 30 未満）。領域を広げてください。');

  let gains: Metrics['gains'] = null;
  if (options.whiteBalance) {
    const mR = sumR / n;
    const mG = sumG / n;
    const mB = sumB / n;
    const gray = (mR + mG + mB) / 3;
    gains = {
      r: clamp(gray / Math.max(1, mR), 0.6, 1.6),
      g: clamp(gray / Math.max(1, mG), 0.6, 1.6),
      b: clamp(gray / Math.max(1, mB), 0.6, 1.6),
    };
  }

  // --- pass 2: 指標 ---
  let count = 0;
  let sR = 0;
  let sG = 0;
  let sB = 0;
  let sS = 0;
  let sV = 0;
  let sL = 0;
  let sA = 0;
  let sBb = 0;
  let sA2 = 0;
  let redPixels = 0;
  const hues: number[] = [];
  const weights: number[] = [];

  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      if (!contains(region, x, y)) continue;
      const i = (y * width + x) * 4;
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];
      const hsv0 = rgbToHsv(r, g, b);
      if (options.excludeDark && hsv0.v < 0.17) continue;
      if (options.excludeBackground && hsv0.s < 0.12 && hsv0.v > 0.86) continue;
      if (gains) {
        r = clamp(Math.round(r * gains.r), 0, 255);
        g = clamp(Math.round(g * gains.g), 0, 255);
        b = clamp(Math.round(b * gains.b), 0, 255);
      }
      const hsv = rgbToHsv(r, g, b);
      const lab = labOf(r, g, b);
      count += 1;
      sR += r;
      sG += g;
      sB += b;
      sS += hsv.s;
      sV += hsv.v;
      sL += lab.L;
      sA += lab.a;
      sBb += lab.b;
      sA2 += lab.a * lab.a;
      if (lab.a >= threshold) redPixels += 1;
      hues.push(hsv.h);
      weights.push(hsv.s + 0.02);
    }
  }

  const rMean = sR / count;
  const gMean = sG / count;
  const bMean = sB / count;
  const aMean = sA / count;
  const bMeanLab = sBb / count;
  const redIndex = (rMean - gMean) / Math.max(1e-6, rMean + gMean);
  const redRatio = (redPixels / count) * 100;
  const variance = Math.max(0, sA2 / count - aMean * aMean);
  const aStd = Math.sqrt(variance);
  const score = computeScore(aMean, redIndex, redRatio);

  return {
    rMean: round(rMean, 1),
    gMean: round(gMean, 1),
    bMean: round(bMean, 1),
    hMean: round(circularMeanDeg(hues, weights), 1),
    sMean: round((sS / count) * 100, 1),
    vMean: round((sV / count) * 100, 1),
    lValue: round(sL / count, 1),
    aValue: round(aMean, 2),
    bValue: round(bMeanLab, 2),
    redIndex: round(redIndex, 4),
    redRatio: round(redRatio, 1),
    colorVariance: round(aStd, 2),
    colorScore: score,
    sampledPixels: count,
    excludedDarkPixels: dark,
    excludedBackgroundPixels: bg,
    aStd: round(aStd, 2),
    gains,
    scoreComponents: scoreComponents(aMean, redIndex, redRatio),
  };
}

/** 補正前後の比較（プレビュー用・間引きあり） */
export function compareWhiteBalance(
  imageData: ImageData,
  region: Region,
  options: AnalysisOptions,
  sampleStep = 2,
): { raw: Metrics; corrected: Metrics } {
  const raw = analyzeRegion(imageData, region, { ...options, whiteBalance: false }, sampleStep);
  const corrected = analyzeRegion(imageData, region, { ...options, whiteBalance: true }, sampleStep);
  return { raw, corrected };
}
