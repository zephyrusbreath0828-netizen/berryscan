/** 画像の読み込み・回転・サムネイル生成（すべてブラウザ内で処理） */
import { maskBBox } from './segment';

const MAX_EDGE = 1400;
const THUMB_EDGE = 640;
/** セグメンテーション処理用の作業解像度 */
export const WORK_EDGE = 560;

export type LoadedImage = {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  convertedFromHeic: boolean;
};

export function isHeic(file: File): boolean {
  const name = file.name.toLowerCase();
  return /image\/hei[cf]/.test(file.type) || name.endsWith('.heic') || name.endsWith('.heif');
}

export function isSupportedImage(file: File): boolean {
  const name = file.name.toLowerCase();
  if (isHeic(file)) return true;
  return ['image/jpeg', 'image/jpg', 'image/png'].includes(file.type) || /\.(jpe?g|png)$/.test(name);
}

async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('画像を読み込めませんでした。ファイル形式をご確認ください。'));
        img.src = url;
      });
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
  }
}

export async function loadImageFile(file: File): Promise<LoadedImage> {
  let blob: Blob = file;
  let convertedFromHeic = false;
  if (isHeic(file)) {
    try {
      const mod = await import('heic2any');
      const converted = await mod.default({ blob: file, toType: 'image/jpeg', quality: 0.92 });
      blob = Array.isArray(converted) ? converted[0] : converted;
      convertedFromHeic = true;
    } catch {
      throw new Error(
        'HEIC 画像を変換できませんでした。iPhone は「設定 > カメラ > フォーマット > 互換性優先」で撮影するか、JPEG で保存してください。',
      );
    }
  }

  const source = await decode(blob);
  const sw = 'width' in source ? source.width : 0;
  const sh = 'height' in source ? source.height : 0;
  const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh));
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('キャンバスを初期化できませんでした。');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);
  if ('close' in source && typeof source.close === 'function') source.close();

  return { canvas, width, height, originalWidth: sw, originalHeight: sh, convertedFromHeic };
}

export function rotateCanvas(canvas: HTMLCanvasElement, direction: 'cw' | 'ccw'): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = canvas.height;
  out.height = canvas.width;
  const ctx = out.getContext('2d');
  if (!ctx) return canvas;
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((direction === 'cw' ? 90 : -90) * (Math.PI / 180));
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}

export function canvasToBlob(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('画像の生成に失敗しました。'))), 'image/jpeg', quality);
  });
}

/** セグメンテーション用の縮小画像と ImageData */
export function createWorkingImage(canvas: HTMLCanvasElement, maxEdge = WORK_EDGE): { canvas: HTMLCanvasElement; imageData: ImageData; width: number; height: number; scale: number } {
  const scale = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
  const w = Math.max(16, Math.round(canvas.width * scale));
  const h = Math.max(16, Math.round(canvas.height * scale));
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('キャンバスを初期化できませんでした。');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, w, h);
  return { canvas: out, imageData: ctx.getImageData(0, 0, w, h), width: w, height: h, scale };
}

/** 解析対象マスクの外接矩形で切り出したサムネイル */
export async function cropMaskThumbnail(
  canvas: HTMLCanvasElement,
  mask: Uint8Array,
  maskWidth: number,
  maskHeight: number,
  maxEdge = THUMB_EDGE,
): Promise<Blob> {
  const box = maskBBox(mask, maskWidth, maskHeight);
  const scaleX = canvas.width / maskWidth;
  const scaleY = canvas.height / maskHeight;
  const pad = 2;
  const x = Math.max(0, (box.x - pad) * scaleX);
  const y = Math.max(0, (box.y - pad) * scaleY);
  const w = Math.max(8, Math.min(canvas.width - x, (box.w + pad * 2) * scaleX));
  const h = Math.max(8, Math.min(canvas.height - y, (box.h + pad * 2) * scaleY));
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(w * scale));
  out.height = Math.max(1, Math.round(h * scale));
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('サムネイルを生成できませんでした。');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, x, y, w, h, 0, 0, out.width, out.height);
  return canvasToBlob(out, 0.86);
}

/** 撮影日時（EXIF DateTimeOriginal → ファイル更新日時 → 現在） */
export async function readCaptureDateTime(file: File): Promise<string> {
  try {
    const head = new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer());
    let text = '';
    for (let i = 0; i < head.length; i += 1) text += String.fromCharCode(head[i]);
    const match = text.match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
    if (match) {
      const [, y, mo, d, h, mi, s] = match;
      const iso = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
      if (!Number.isNaN(iso.getTime())) return iso.toISOString();
    }
  } catch {
    /* EXIF が読めない場合はファイル日時を使用 */
  }
  if (file.lastModified) return new Date(file.lastModified).toISOString();
  return new Date().toISOString();
}
