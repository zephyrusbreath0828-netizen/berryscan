/**
 * BerryScan v1.1.0 — 自動セグメンテーション
 *
 * 処理パイプライン
 *   1. 画像読込（呼び出し側で縮小済み ImageData を渡す）
 *   2. ノイズ除去（Gaussian Blur 5×5）
 *   3. 背景除去（Otsu 法による二値化）
 *   4. 輪郭抽出（findContours）
 *   5. 最大輪郭取得（果実本体）
 *   6. Convex Hull（輪郭平滑化）
 *   7. マスク生成（果実領域）
 *
 * OpenCV.js が読み込めた場合は cv.* を使用し、失敗時は同等の純 JS 実装へ
 * フォールバックする（オフライン・非対応端末でも解析を継続するため）。
 */
import { clamp, rgbToHsv } from './color';
import type { AnalysisMode } from '../types';

export type SegMethod = 'opencv' | 'canvas';

export type SegmentationBase = {
  width: number;
  height: number;
  /** 果実本体（Convex Hull 充填） */
  fruit: Uint8Array;
  /** ヘタ（緑色領域） */
  calyx: Uint8Array;
  /** 果実内部の境界からの距離（px） */
  dist: Float32Array;
  maxDist: number;
  area: number;
  hullArea: number;
  areaRatio: number;
  cx: number;
  cy: number;
  sx: number;
  sy: number;
  /** 正規化した輪郭（x,y の配列, 0..1） */
  contour: number[];
  confidence: number;
  method: SegMethod;
  solidity: number;
  separation: number;
  borderTouch: number;
  warnings: string[];
  calyxArea: number;
};

export type SegmentMasks = {
  whole: Uint8Array;
  fruit: Uint8Array;
  peel: Uint8Array;
  flesh: Uint8Array;
  core: Uint8Array;
  calyx: Uint8Array;
};

/* ----------------------------- OpenCV ローダ ----------------------------- */

type OpenCv = Record<string, any>;
let cvPromise: Promise<OpenCv | null> | null = null;
declare global {
  interface Window {
    cv?: any;
    Module?: any;
  }
}

export function loadOpenCv(timeoutMs = 15000): Promise<OpenCv | null> {
  if (cvPromise) return cvPromise;
  cvPromise = new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const existing = window.cv;
    if (existing && existing.Mat) {
      resolve(existing);
      return;
    }
    const script = document.createElement('script');
    script.src = '/opencv/opencv.js';
    script.async = true;
    let settled = false;
    const finish = (cv: OpenCv | null) => {
      if (settled) return;
      settled = true;
      resolve(cv);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    script.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    script.onload = () => {
      const cv = window.cv;
      if (!cv) {
        window.clearTimeout(timer);
        finish(null);
        return;
      }
      cv['onRuntimeInitialized'] = () => {
        window.clearTimeout(timer);
        finish(cv);
      };
      // 既に初期化済みのビルドでは onRuntimeInitialized が呼ばれないためポーリングする
      const started = Date.now();
      const poll = () => {
        if (settled) return;
        if (cv.Mat && cv.findContours) {
          window.clearTimeout(timer);
          finish(cv);
        } else if (Date.now() - started > timeoutMs) {
          window.clearTimeout(timer);
          finish(null);
        } else {
          window.setTimeout(poll, 200);
        }
      };
      window.setTimeout(poll, 200);
    };
    document.head.appendChild(script);
  });
  return cvPromise;
}

/* ----------------------------- 画像処理ヘルパ ----------------------------- */

function grayscale(imageData: ImageData): Float32Array {
  const { data, width, height } = imageData;
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 4) {
    out[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return out;
}

/** 5×5 ガウス（σ≈1.0）を分離畳み込みで適用 */
function gaussianBlur(src: Float32Array, width: number, height: number): Float32Array {
  const k = [1, 4, 6, 4, 1];
  const sum = 16;
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -2; i <= 2; i += 1) {
        const xx = clamp(x + i, 0, width - 1);
        acc += src[y * width + xx] * k[i + 2];
      }
      tmp[y * width + x] = acc / sum;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -2; i <= 2; i += 1) {
        const yy = clamp(y + i, 0, height - 1);
        acc += tmp[yy * width + x] * k[i + 2];
      }
      out[y * width + x] = acc / sum;
    }
  }
  return out;
}

function histogram256(gray: Float32Array): Uint32Array {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i += 1) hist[Math.min(255, Math.max(0, Math.round(gray[i])))] += 1;
  return hist;
}

/** Otsu 法。分離度（between-class variance / total variance）も返す。 */
function otsu(hist: Uint32Array, total: number): { threshold: number; separation: number } {
  let sum = 0;
  for (let i = 0; i < 256; i += 1) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestT = 128;
  let bestBetween = 0;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      bestT = t;
      bestBetween = between;
    }
  }
  const totalVar = sum / total;
  let varTotal = 0;
  for (let i = 0; i < 256; i += 1) varTotal += hist[i] * (i - totalVar) * (i - totalVar);
  const separation = varTotal > 0 ? clamp(bestBetween / varTotal, 0, 1) : 0;
  return { threshold: bestT, separation };
}

/** 境界画素の平均輝度（前景/背景の極性判定に使用） */
function borderMean(gray: Float32Array, width: number, height: number): number {
  let sum = 0;
  let n = 0;
  for (let x = 0; x < width; x += 1) {
    sum += gray[x] + gray[(height - 1) * width + x];
    n += 2;
  }
  for (let y = 0; y < height; y += 1) {
    sum += gray[y * width] + gray[y * width + width - 1];
    n += 2;
  }
  return sum / n;
}

function thresholdInto(gray: Float32Array, t: number, invert: boolean): Uint8Array {
  const out = new Uint8Array(gray.length);
  if (invert) {
    for (let i = 0; i < gray.length; i += 1) out[i] = gray[i] < t ? 1 : 0;
  } else {
    for (let i = 0; i < gray.length; i += 1) out[i] = gray[i] > t ? 1 : 0;
  }
  return out;
}

/** モルフォロジ（3×3 近似）。mode: open / close */
function morph(mask: Uint8Array, width: number, height: number, mode: 'open' | 'close', radius = 1): Uint8Array {
  const erode = (src: Uint8Array): Uint8Array => {
    const out = new Uint8Array(src.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let keep = 1;
        for (let dy = -radius; dy <= radius && keep; dy += 1) {
          for (let dx = -radius; dx <= radius; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            if (!src[ny * width + nx]) {
              keep = 0;
              break;
            }
          }
        }
        out[y * width + x] = keep;
      }
    }
    return out;
  };
  const dilate = (src: Uint8Array): Uint8Array => {
    const out = new Uint8Array(src.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let hit = 0;
        for (let dy = -radius; dy <= radius && !hit; dy += 1) {
          for (let dx = -radius; dx <= radius; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            if (src[ny * width + nx]) {
              hit = 1;
              break;
            }
          }
        }
        out[y * width + x] = hit;
      }
    }
    return out;
  };
  return mode === 'open' ? dilate(erode(mask)) : erode(dilate(mask));
}

/** 分離型 max フィルタ（O(n·r)）。大きな半径でも高速。 */
export function dilateMask(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Uint8Array(mask.length);
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let hit = 0;
      for (let dx = -r; dx <= r; dx += 1) {
        const nx = x + dx;
        if (nx < 0 || nx >= width) continue;
        if (mask[y * width + nx]) { hit = 1; break; }
      }
      tmp[y * width + x] = hit;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let hit = 0;
      for (let dy = -r; dy <= r; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        if (tmp[ny * width + x]) { hit = 1; break; }
      }
      out[y * width + x] = hit;
    }
  }
  return out;
}

/** アイドル時に OpenCV.js を先読み（失敗しても解析は JS 実装で継続） */
let warmStarted = false;
export function warmUpOpenCv(): void {
  if (warmStarted || typeof window === 'undefined') return;
  warmStarted = true;
  const start = () => { void loadOpenCv(25000); };
  if ('requestIdleCallback' in window) {
    (window as unknown as { requestIdleCallback: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback(start, { timeout: 8000 });
  } else {
    setTimeout(start, 4000);
  }
}

/** 最大連結成分のみ残す */
function largestComponent(mask: Uint8Array, width: number, height: number): { mask: Uint8Array; area: number; touchesBorder: number } {
  const labels = new Int32Array(mask.length).fill(-1);
  const stack = new Int32Array(mask.length);
  let bestLabel = -1;
  let bestSize = 0;
  let label = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i] || labels[i] !== -1) continue;
    let top = 0;
    stack[top++] = i;
    labels[i] = label;
    let size = 0;
    while (top > 0) {
      const cur = stack[--top];
      size += 1;
      const cx = cur % width;
      const cy = (cur - cx) / width;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const ni = ny * width + nx;
          if (mask[ni] && labels[ni] === -1) {
            labels[ni] = label;
            stack[top++] = ni;
          }
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      bestLabel = label;
    }
    label += 1;
  }
  const out = new Uint8Array(mask.length);
  let touches = 0;
  if (bestLabel >= 0) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = y * width + x;
        if (labels[i] !== bestLabel) continue;
        out[i] = 1;
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touches += 1;
      }
    }
  }
  return { mask: out, area: bestSize, touchesBorder: touches };
}

/** Andrew の monotone chain */
function convexHull(points: { x: number; y: number }[]): { x: number; y: number }[] {
  if (points.length < 3) return points;
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: { x: number; y: number }[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: { x: number; y: number }[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** 多角形充填（even-odd スキャンライン） */
function fillPolygon(poly: { x: number; y: number }[], width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  if (poly.length < 3) return out;
  const xs: number[] = [];
  for (let y = 0; y < height; y += 1) {
    xs.length = 0;
    const scanY = y + 0.5;
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if ((a.y <= scanY && b.y > scanY) || (b.y <= scanY && a.y > scanY)) {
        xs.push(a.x + ((scanY - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x0 = Math.max(0, Math.ceil(xs[i] - 0.5));
      const x1 = Math.min(width - 1, Math.floor(xs[i + 1] - 0.5));
      for (let x = x0; x <= x1; x += 1) out[y * width + x] = 1;
    }
  }
  return out;
}

function contourPoints(mask: Uint8Array, width: number, height: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (!mask[i]) continue;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - width] || !mask[i + width]) {
        pts.push({ x, y });
      }
    }
  }
  return pts;
}

/** チェスボード距離変換（3-4 chamfer）。境界からの距離を返す。 */
function distanceTransform(mask: Uint8Array, width: number, height: number): { dist: Float32Array; maxDist: number } {
  const dist = new Float32Array(mask.length);
  const INF = 1e9;
  for (let i = 0; i < mask.length; i += 1) dist[i] = mask[i] ? INF : 0;
  const a = 1;
  const b = 1.41421356;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (!mask[i]) continue;
      let d = dist[i];
      if (x > 0) d = Math.min(d, dist[i - 1] + a);
      if (y > 0) d = Math.min(d, dist[i - width] + a);
      if (x > 0 && y > 0) d = Math.min(d, dist[i - width - 1] + b);
      if (x < width - 1 && y > 0) d = Math.min(d, dist[i - width + 1] + b);
      dist[i] = d;
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const i = y * width + x;
      if (!mask[i]) continue;
      let d = dist[i];
      if (x < width - 1) d = Math.min(d, dist[i + 1] + a);
      if (y < height - 1) d = Math.min(d, dist[i + width] + a);
      if (x < width - 1 && y < height - 1) d = Math.min(d, dist[i + width + 1] + b);
      if (x > 0 && y < height - 1) d = Math.min(d, dist[i + width - 1] + b);
      dist[i] = d;
    }
  }
  let maxDist = 0;
  for (let i = 0; i < dist.length; i += 1) if (dist[i] > maxDist && dist[i] < INF) maxDist = dist[i];
  for (let i = 0; i < dist.length; i += 1) if (dist[i] >= INF) dist[i] = 0;
  return { dist, maxDist };
}

function moments(mask: Uint8Array, width: number, height: number) {
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      n += 1;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!n) return { n: 0, cx: 0, cy: 0, sx: 1, sy: 1, minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const cx = sx / n;
  const cy = sy / n;
  return {
    n,
    cx,
    cy,
    sx: Math.sqrt(Math.max(1, sxx / n - cx * cx)),
    sy: Math.sqrt(Math.max(1, syy / n - cy * cy)),
    sxy: sxy / n - cx * cy,
    minX,
    minY,
    maxX,
    maxY,
  };
}

function polygonArea(poly: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

/** ヘタ（緑色）抽出。果実を少し膨張させた範囲内の緑画素。 */
function detectCalyx(imageData: ImageData, fruit: Uint8Array, width: number, height: number): { mask: Uint8Array; area: number } {
  const { data } = imageData;
  const near = dilateMask(fruit, width, height, Math.min(6, Math.max(2, Math.round(Math.min(width, height) * 0.015))));
  const out = new Uint8Array(width * height);
  let area = 0;
  for (let i = 0, p = 0; i < out.length; i += 1, p += 4) {
    if (!near[i]) continue;
    const { h, s, v } = rgbToHsv(data[p], data[p + 1], data[p + 2]);
    if (h >= 65 && h <= 180 && s >= 0.13 && v >= 0.08) {
      out[i] = 1;
      area += 1;
    }
  }
  return { mask: out, area };
}

/* ----------------------------- 検出本体 ----------------------------- */

export async function detectFruit(imageData: ImageData): Promise<SegmentationBase> {
  const { width, height } = imageData;
  const warnings: string[] = [];
  const gray = grayscale(imageData);
  const blurred = gaussianBlur(gray, width, height);
  const hist = histogram256(blurred);
  const { threshold, separation } = otsu(hist, width * height);
  const bMean = borderMean(blurred, width, height);
  // 背景（画像の縁）が明るければ暗い領域が果実、暗ければ明るい領域が果実。
  const invert = bMean > threshold;

  // 初期化済みのときだけ OpenCV を使用する（初回は JS 実装で即応答し、裏で先読み）
  const cv = typeof window !== 'undefined' && window.cv && window.cv.Mat && window.cv.findContours ? (window.cv as OpenCv) : null;
  if (!cv) warmUpOpenCv();
  let fruitMask: Uint8Array | null = null;
  let hullPoly: { x: number; y: number }[] = [];
  let method: SegMethod = 'canvas';

  if (cv) {
    try {
      const result = detectWithOpenCv(cv, blurred, width, height, threshold, invert);
      if (result) {
        fruitMask = result.mask;
        hullPoly = result.hull;
        method = 'opencv';
      }
    } catch (err) {
      console.warn('OpenCV.js による検出に失敗したため、代替処理を使用します。', err);
    }
  }

  if (!fruitMask) {
    const bin = morph(thresholdInto(blurred, threshold, invert), width, height, 'open', 1);
    const closed = morph(bin, width, height, 'close', 1);
    const largest = largestComponent(closed, width, height);
    if (largest.area > 40) {
      const hullPoints = convexHull(contourPoints(largest.mask, width, height));
      hullPoly = hullPoints;
      fruitMask = fillPolygon(hullPoints, width, height);
      // 充填で欠けた内部の穴を埋める
      const filled = largestComponent(fruitMask, width, height);
      if (filled.area > largest.area) fruitMask = filled.mask;
    }
    method = 'canvas';
  }

  if (!fruitMask) {
    // 検出失敗：中央楕円のフォールバック
    const mask = new Uint8Array(width * height);
    const cx = width / 2;
    const cy = height / 2;
    const rx = width * 0.32;
    const ry = height * 0.32;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) mask[y * width + x] = 1;
      }
    }
    fruitMask = mask;
    hullPoly = [
      { x: cx - rx, y: cy },
      { x: cx, y: cy - ry },
      { x: cx + rx, y: cy },
      { x: cx, y: cy + ry },
    ];
    warnings.push('果実を自動認識できませんでした。手動修正で領域を調整してください。');
  }

  const m = moments(fruitMask, width, height);
  const hullArea = Math.max(1, polygonArea(hullPoly));
  const areaRatio = m.n / (width * height);
  const solidity = clamp(m.n / hullArea, 0, 1);
  const borderTouch = m.n ? clamp(countBorder(fruitMask, width, height) / (2 * (width + height)), 0, 1) : 0;
  const plausibility = clamp(1 - Math.abs(areaRatio - 0.42) / 0.6, 0, 1);
  const confidence = Math.round(clamp(0.45 * solidity + 0.2 * separation + 0.15 * (1 - borderTouch) + 0.2 * plausibility, 0, 1) * 100);
  const { dist, maxDist } = distanceTransform(fruitMask, width, height);
  const calyx = detectCalyx(imageData, fruitMask, width, height);

  if (areaRatio < 0.05) warnings.push('認識面積が画像全体の5%未満です。背景と果実のコントラストを確認してください。');
  if (areaRatio > 0.95) warnings.push('認識面積が画像全体の95%以上です。背景が果実と同化している可能性があります。');
  if (confidence < 45) warnings.push('認識精度が低めです。手動修正モードで領域を調整してください。');
  if (calyx.area > 0 && calyx.area / m.n > 0.25) warnings.push('ヘタ領域が大きすぎます。背景の緑が混入している可能性があります。');

  const contour: number[] = [];
  hullPoly.forEach((p) => {
    contour.push(p.x / width, p.y / height);
  });

  return {
    width,
    height,
    fruit: fruitMask,
    calyx: calyx.mask,
    dist,
    maxDist: Math.max(1, maxDist),
    area: m.n,
    hullArea,
    areaRatio,
    cx: m.cx,
    cy: m.cy,
    sx: Math.max(1, m.sx),
    sy: Math.max(1, m.sy),
    contour,
    confidence,
    method,
    solidity,
    separation,
    borderTouch,
    warnings,
    calyxArea: calyx.area,
  };
}

function countBorder(mask: Uint8Array, width: number, height: number): number {
  let n = 0;
  for (let x = 0; x < width; x += 1) {
    if (mask[x]) n += 1;
    if (mask[(height - 1) * width + x]) n += 1;
  }
  for (let y = 0; y < height; y += 1) {
    if (mask[y * width]) n += 1;
    if (mask[y * width + width - 1]) n += 1;
  }
  return n;
}

function detectWithOpenCv(
  cv: OpenCv,
  gray: Float32Array,
  width: number,
  height: number,
  threshold: number,
  invert: boolean,
): { mask: Uint8Array; hull: { x: number; y: number }[] } | null {
  const mat = new cv.Mat(height, width, cv.CV_8UC1);
  for (let i = 0; i < gray.length; i += 1) mat.data[i] = clamp(Math.round(gray[i]), 0, 255);

  const binary = new cv.Mat();
  cv.threshold(mat, binary, threshold, 255, invert ? cv.THRESH_BINARY_INV : cv.THRESH_BINARY);
  const kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3));
  cv.morphologyEx(binary, binary, cv.MORPH_OPEN, kernel);
  cv.morphologyEx(binary, binary, cv.MORPH_CLOSE, kernel);

  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  cv.findContours(binary, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
  const count = contours.size();
  if (!count) {
    mat.delete();
    binary.delete();
    kernel.delete();
    contours.delete();
    hierarchy.delete();
    return null;
  }
  let bestIdx = 0;
  let bestArea = 0;
  for (let i = 0; i < count; i += 1) {
    const c = contours.get(i);
    const a = Math.abs(cv.contourArea(c));
    if (a > bestArea) {
      bestArea = a;
      bestIdx = i;
    }
    c.delete();
  }
  const biggest = contours.get(bestIdx);
  const hull = new cv.Mat();
  cv.convexHull(biggest, hull, false, true);
  const hullMask = new cv.Mat.zeros(height, width, cv.CV_8UC1);
  const hullVec = new cv.MatVector();
  hullVec.push_back(hull);
  cv.fillPoly(hullMask, hullVec, new cv.Scalar(255));
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) mask[i] = hullMask.data[i] > 127 ? 1 : 0;

  const hullPts: { x: number; y: number }[] = [];
  const data = hull.data32S;
  for (let i = 0; i + 1 < data.length; i += 2) hullPts.push({ x: data[i], y: data[i + 1] });

  biggest.delete();
  hull.delete();
  hullMask.delete();
  hullVec.delete();
  mat.delete();
  binary.delete();
  kernel.delete();
  contours.delete();
  hierarchy.delete();
  if (bestArea < 40 || hullPts.length < 3) return null;
  return { mask, hull: hullPts };
}

/** 比率から各セグメントのマスクを生成する */
export function buildSegments(base: SegmentationBase, peelRatio: number, coreRatio: number): SegmentMasks {
  const { width, height, fruit, calyx, dist, maxDist, area, cx, cy, sx, sy } = base;
  const peel = new Uint8Array(width * height);
  const core = new Uint8Array(width * height);
  const flesh = new Uint8Array(width * height);
  const whole = new Uint8Array(width * height);

  const peelThickness = (peelRatio / 100) * maxDist;
  // 楕円の面積が coreRatio% になるようスケール（σ = 半軸/2）
  const k = Math.sqrt((coreRatio / 100) * area / (4 * Math.PI * sx * sy));
  const ax = Math.max(2, sx * 2 * k);
  const ay = Math.max(2, sy * 2 * k);

  for (let y = 0; y < height; y += 1) {
    const dy = (y - cy) / ay;
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const dx = (x - cx) / ax;
      const inCore = dx * dx + dy * dy <= 1;
      if (fruit[i]) {
        if (dist[i] <= peelThickness) peel[i] = 1;
        else if (inCore) core[i] = 1;
        else flesh[i] = 1;
      }
      whole[i] = fruit[i] || calyx[i] ? 1 : 0;
    }
  }
  return { whole, fruit, peel, flesh, core, calyx };
}

export function maskForMode(masks: SegmentMasks, mode: AnalysisMode, custom?: Uint8Array | null): Uint8Array {
  switch (mode) {
    case 'whole':
      return masks.whole;
    case 'fruit':
      return masks.fruit;
    case 'peel':
      return masks.peel;
    case 'flesh':
      return masks.flesh;
    case 'core':
      return masks.core;
    case 'custom':
      return custom ?? masks.flesh;
    default:
      return masks.fruit;
  }
}

export function maskBBox(mask: Uint8Array, width: number, height: number) {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let n = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      n += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!n) return { x: 0, y: 0, w: width, h: height, count: 0, ratio: 0 };
  return {
    x: minX,
    y: minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
    count: n,
    ratio: n / (width * height),
  };
}

/** マスクを PNG Blob 化（白 = 解析対象） */
export async function maskToBlob(mask: Uint8Array, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('マスク画像を生成できませんでした。');
  const imageData = ctx.createImageData(width, height);
  for (let i = 0; i < mask.length; i += 1) {
    const v = mask[i] ? 255 : 0;
    const p = i * 4;
    imageData.data[p] = v;
    imageData.data[p + 1] = v;
    imageData.data[p + 2] = v;
    imageData.data[p + 3] = 255;
  }
  ctx.putImageData(imageData, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('マスク画像を生成できませんでした。'))), 'image/png'),
  );
}

/** モード別に補正したマスク（手動修正の初期値などに使用） */
export function cloneMask(mask: Uint8Array): Uint8Array {
  return mask.slice();
}
