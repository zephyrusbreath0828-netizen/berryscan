/**
 * BerryScan v1.1.0 解析エンジン
 * - セグメントマスク（果実全体・果皮・果肉・中心部・カスタム）内の画素を集計
 * - Red Index・赤色面積率・色ムラ指数・果肉色スコアを算出
 * - ホワイトバランス補正（グレーワールド法）ON/OFF に対応
 * - 背景はマスクで除去済みのため excludeBackground は使用しない
 */
import { clamp, circularMeanDeg, rgbToHsv } from './color';
import type { AnalysisMode, AnalysisOptions, Metrics, ScoreComponent } from '../types';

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
 * マスク（1 = 解析対象）内の画素から色指標を算出する。
 * @param sampleStep 1=全画素, 2 以上=間引き（プレビュー用）
 */
export function analyzeMask(
  imageData: ImageData,
  mask: Uint8Array,
  options: AnalysisOptions,
  sampleStep = 1,
): Metrics {
  const { width, height, data } = imageData;
  if (mask.length !== width * height) {
    throw new AnalysisError('INVALID_REGION', 'マスクのサイズが画像と一致しません。');
  }
  const step = Math.max(1, Math.round(sampleStep));
  const threshold = clamp(options.redThreshold, -20, 80);

  // --- pass 1: 平均（除外判定込み） ---
  let n = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let dark = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = y * width + x;
      if (!mask[i]) continue;
      const p = i * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      if (options.excludeDark) {
        const { v } = rgbToHsv(r, g, b);
        if (v < 0.17) {
          dark += 1;
          continue;
        }
      }
      n += 1;
      sumR += r;
      sumG += g;
      sumB += b;
    }
  }

  if (n === 0) throw new AnalysisError('EMPTY_REGION', '解析対象に有効な画素がありません。手動修正で領域を広げてください。');
  if (n < 30) throw new AnalysisError('TOO_SMALL', '解析対象が小さすぎます（有効画素が 30 未満）。手動修正で領域を広げてください。');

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

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = y * width + x;
      if (!mask[i]) continue;
      const p = i * 4;
      let r = data[p];
      let g = data[p + 1];
      let b = data[p + 2];
      if (options.excludeDark && rgbToHsv(r, g, b).v < 0.17) continue;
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

  if (count === 0) throw new AnalysisError('EMPTY_REGION', '解析対象に有効な画素がありません。手動修正で領域を広げてください。');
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
    excludedBackgroundPixels: 0,
    aStd: round(aStd, 2),
    gains,
    scoreComponents: scoreComponents(aMean, redIndex, redRatio),
  };
}

/** 補正前後の比較（マスク版・プレビュー用） */
export function compareWhiteBalanceMask(
  imageData: ImageData,
  mask: Uint8Array,
  options: AnalysisOptions,
  sampleStep = 2,
): { raw: Metrics; corrected: Metrics } {
  const raw = analyzeMask(imageData, mask, { ...options, whiteBalance: false }, sampleStep);
  const corrected = analyzeMask(imageData, mask, { ...options, whiteBalance: true }, sampleStep);
  return { raw, corrected };
}

/** 同一画像の区分別スコアをまとめて算出（比較用） */
export function analyzeSegments(
  imageData: ImageData,
  masks: Partial<Record<AnalysisMode, Uint8Array>>,
  options: AnalysisOptions,
  sampleStep = 2,
): Partial<Record<AnalysisMode, Metrics>> {
  const out: Partial<Record<AnalysisMode, Metrics>> = {};
  (Object.keys(masks) as AnalysisMode[]).forEach((mode) => {
    const mask = masks[mode];
    if (!mask) return;
    try {
      out[mode] = analyzeMask(imageData, mask, options, sampleStep);
    } catch {
      /* 空の領域はスキップ */
    }
  });
  return out;
}
