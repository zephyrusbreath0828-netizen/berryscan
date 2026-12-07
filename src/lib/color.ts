/** 色空間変換・統計ユーティリティ */

export type RGB = { r: number; g: number; b: number }; // 0-255
export type HSV = { h: number; s: number; v: number }; // h: 0-360, s/v: 0-1
export type Lab = { L: number; a: number; b: number };

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** sRGB (0-255) → HSV (h 0-360, s/v 0-1) */
export function rgbToHsv(r: number, g: number, b: number): HSV {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

/** sRGB (0-255) → CIE Lab (D65, 2°) */
export function rgbToLab(r: number, g: number, b: number): Lab {
  const srgb = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  // sRGB → XYZ (D65)
  const x = (srgb[0] * 0.4124564 + srgb[1] * 0.3575761 + srgb[2] * 0.1804375) / 0.95047;
  const y = srgb[0] * 0.2126729 + srgb[1] * 0.7151522 + srgb[2] * 0.072175;
  const z = (srgb[0] * 0.0193339 + srgb[1] * 0.119192 + srgb[2] * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 0.008856451679 ? Math.cbrt(t) : 7.787037037 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

/** 実数配列の平均・標準偏差（母集団） */
export function meanStd(values: ArrayLike<number>): { mean: number; std: number } {
  const n = values.length;
  if (n === 0) return { mean: 0, std: 0 };
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += values[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i += 1) {
    const d = values[i] - mean;
    sq += d * d;
  }
  return { mean, std: Math.sqrt(sq / n) };
}

/** 角度の円周平均（度）。重み付き。 */
export function circularMeanDeg(angles: number[], weights: number[]): number {
  let x = 0;
  let y = 0;
  for (let i = 0; i < angles.length; i += 1) {
    const rad = (angles[i] * Math.PI) / 180;
    const w = weights[i];
    x += Math.cos(rad) * w;
    y += Math.sin(rad) * w;
  }
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return 0;
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return deg < 0 ? deg + 360 : deg;
}

export function hexToRgb(hex: string): RGB {
  const m = hex.replace('#', '');
  const bigint = parseInt(m.length === 3 ? m.split('').map((c) => c + c).join('') : m, 16);
  return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
}

export function rgbToCss(r: number, g: number, b: number): string {
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;
}

export function labToApproxRgb(L: number, a: number, b: number): RGB {
  // Lab → XYZ → sRGB（表示用の近似）
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const inv = (t: number) => {
    const t3 = t * t * t;
    return t3 > 0.008856451679 ? t3 : (t - 16 / 116) / 7.787037037;
  };
  const x = 0.95047 * inv(fx);
  const y = 1.0 * inv(fy);
  const z = 1.08883 * inv(fz);
  const rl = x * 3.2404542 + y * -1.5371385 + z * -0.4985314;
  const gl = x * -0.969266 + y * 1.8760108 + z * 0.041556;
  const bl = x * 0.0556434 + y * -0.2040259 + z * 1.0572252;
  const gamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  return {
    r: clamp(gamma(rl) * 255, 0, 255),
    g: clamp(gamma(gl) * 255, 0, 255),
    b: clamp(gamma(bl) * 255, 0, 255),
  };
}
