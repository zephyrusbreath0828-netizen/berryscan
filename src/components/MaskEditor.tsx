/** セグメント表示・手動修正用キャンバス */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Eraser, Hand, Hexagon, Pencil, Plus, Redo2, Scissors, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { BRUSH_SIZES, ZOOM_LEVELS, type EditOperation, type EditTool } from '../types';
import { cloneMask } from '../lib/segment';

/* --------------------------------- 共通描画 --------------------------------- */

function paintMask(
  ctx: CanvasRenderingContext2D,
  mask: Uint8Array,
  width: number,
  height: number,
  color: string,
  opacity = 0.5,
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const mctx = canvas.getContext('2d');
  if (!mctx) return;
  const data = mctx.createImageData(width, height);
  const rgb = hexToRgb(color);
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i]) continue;
    const p = i * 4;
    data.data[p] = rgb.r;
    data.data[p + 1] = rgb.g;
    data.data[p + 2] = rgb.b;
    data.data[p + 3] = 255;
  }
  mctx.putImageData(data, 0, 0);
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}

function paintVeil(ctx: CanvasRenderingContext2D, mask: Uint8Array, width: number, height: number, alpha = 0.6) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const mctx = canvas.getContext('2d');
  if (!mctx) return;
  mctx.fillStyle = '#9ca3af';
  mctx.fillRect(0, 0, width, height);
  const data = mctx.getImageData(0, 0, width, height);
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i]) data.data[i * 4 + 3] = 0;
  }
  mctx.putImageData(data, 0, 0);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}

function hexToRgb(hex: string) {
  const v = hex.replace('#', '');
  const n = parseInt(v, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/* ------------------------------- プレビュー ------------------------------- */

export function SegmentPreview({
  imageSrc,
  width,
  height,
  mask,
  color,
  className,
  badge,
}: {
  imageSrc: string;
  width: number;
  height: number;
  mask: Uint8Array;
  color: string;
  className?: string;
  badge?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setImg(image);
    image.src = imageSrc;
  }, [imageSrc]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img || !mask.length) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    paintVeil(ctx, mask, width, height, 0.6);
    paintMask(ctx, mask, width, height, color, 0.45);
  }, [img, mask, width, height, color]);

  return (
    <div className={clsx('relative overflow-hidden rounded-xl bg-ink-950', className)}>
      <canvas ref={canvasRef} className="mx-auto block max-h-[52vh] w-auto max-w-full object-contain" />
      {badge && (
        <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
          {badge}
        </span>
      )}
    </div>
  );
}

/* ------------------------------ 手動修正エディタ ------------------------------ */

const TOOLS: { key: EditTool; label: string; icon: typeof Plus; hint: string }[] = [
  { key: 'add', label: '領域追加', icon: Plus, hint: 'ドラッグで解析対象を追加' },
  { key: 'subtract', label: '領域削除', icon: Scissors, hint: 'クリックした連結領域を削除' },
  { key: 'polygon', label: 'ポリゴン', icon: Hexagon, hint: '頂点をクリック → 確定で塗りつぶし' },
  { key: 'lasso', label: '自由描画', icon: Pencil, hint: '囲んだ範囲を追加' },
  { key: 'eraser', label: '消しゴム', icon: Eraser, hint: 'ドラッグで解析対象を削除' },
  { key: 'removeRegion', label: '移動', icon: Hand, hint: 'ドラッグで表示を移動' },
];

export function MaskEditor({
  imageSrc,
  width,
  height,
  mask,
  color,
  onChange,
}: {
  imageSrc: string;
  width: number;
  height: number;
  mask: Uint8Array;
  color: string;
  onChange: (next: Uint8Array, op: EditOperation | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<EditTool>('add');
  const [brush, setBrush] = useState<number>(20);
  const [zoom, setZoom] = useState<number>(1);
  const [undoDepth, setUndoDepth] = useState(0);
  const [redoDepth, setRedoDepth] = useState(0);

  const working = useRef<Uint8Array>(mask.slice());
  const undoStack = useRef<Uint8Array[]>([]);
  const redoStack = useRef<Uint8Array[]>([]);
  const drawing = useRef(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const polygon = useRef<{ x: number; y: number }[]>([]);
  const lasso = useRef<{ x: number; y: number }[]>([]);
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStart = useRef<{ dist: number; zoom: number } | null>(null);
  const panStart = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  useEffect(() => {
    working.current = mask.slice();
    undoStack.current = [];
    redoStack.current = [];
    setUndoDepth(0);
    setRedoDepth(0);
  }, [mask]);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setImg(image);
    image.src = imageSrc;
  }, [imageSrc]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    paintVeil(ctx, working.current, width, height, 0.6);
    paintMask(ctx, working.current, width, height, color, 0.45);
    const pts = polygon.current;
    if (pts.length) {
      ctx.save();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = Math.max(1, 2 / zoom);
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      pts.forEach((p) => ctx.fillRect(p.x - 2 / zoom, p.y - 2 / zoom, 4 / zoom, 4 / zoom));
      ctx.restore();
    }
  }, [img, width, height, color, zoom]);

  useEffect(() => {
    draw();
  }, [draw, mask]);

  const toPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.round(((clientX - rect.left) / rect.width) * width),
      y: Math.round(((clientY - rect.top) / rect.height) * height),
    };
  };

  const pushHistory = () => {
    undoStack.current.push(working.current.slice());
    if (undoStack.current.length > 24) undoStack.current.shift();
    redoStack.current = [];
    setUndoDepth(undoStack.current.length);
    setRedoDepth(0);
  };

  const stamp = (x: number, y: number, radius: number, value: 1 | 0) => {
    const m = working.current;
    const r = Math.max(1, radius);
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx * dx + dy * dy > r * r) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        m[ny * width + nx] = value;
      }
    }
  };

  const strokeLine = (a: { x: number; y: number }, b: { x: number; y: number }, radius: number, value: 1 | 0) => {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius / 2)));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      stamp(Math.round(a.x + (b.x - a.x) * t), Math.round(a.y + (b.y - a.y) * t), radius, value);
    }
  };

  const fillPolygonIn = (poly: { x: number; y: number }[], value: 1 | 0) => {
    if (poly.length < 3) return;
    const m = working.current;
    const xs: number[] = [];
    for (let y = 0; y < height; y += 1) {
      xs.length = 0;
      const sy = y + 0.5;
      for (let i = 0; i < poly.length; i += 1) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        if ((a.y <= sy && b.y > sy) || (b.y <= sy && a.y > sy)) xs.push(a.x + ((sy - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
      xs.sort((m1, n1) => m1 - n1);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        for (let x = Math.max(0, Math.ceil(xs[i])); x <= Math.min(width - 1, Math.floor(xs[i + 1])); x += 1) m[y * width + x] = value;
      }
    }
  };

  const removeAt = (x: number, y: number) => {
    const m = working.current;
    const idx = y * width + x;
    if (!m[idx]) return;
    const stack = [idx];
    m[idx] = 0;
    while (stack.length) {
      const cur = stack.pop() as number;
      const cx = cur % width;
      const cy = (cur - cx) / width;
      const neighbours = [cur - 1, cur + 1, cur - width, cur + width];
      neighbours.forEach((ni, k) => {
        if (k === 0 && cx === 0) return;
        if (k === 1 && cx === width - 1) return;
        if (k === 2 && cy === 0) return;
        if (k === 3 && cy === height - 1) return;
        if (m[ni]) {
          m[ni] = 0;
          stack.push(ni);
        }
      });
    }
  };

  const commit = (op: EditOperation | null) => {
    onChange(working.current.slice(), op);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchStart.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
      drawing.current = false;
      return;
    }
    const p = toPoint(e.clientX, e.clientY);
    if (tool === 'removeRegion') {
      panStart.current = { x: e.clientX, y: e.clientY, left: scrollRef.current?.scrollLeft ?? 0, top: scrollRef.current?.scrollTop ?? 0 };
      return;
    }
    pushHistory();
    if (tool === 'polygon') {
      polygon.current.push(p);
      draw();
      return;
    }
    if (tool === 'subtract') {
      removeAt(p.x, p.y);
      draw();
      commit({ tool, brush, points: [p.x / width, p.y / height], mode: 'custom', at: new Date().toISOString() });
      return;
    }
    drawing.current = true;
    lastPoint.current = p;
    if (tool === 'lasso') {
      lasso.current = [p];
    } else {
      stamp(p.x, p.y, brush / 2, tool === 'eraser' ? 0 : 1);
      draw();
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinchStart.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const ratio = dist / Math.max(1, pinchStart.current.dist);
      const next = Math.min(8, Math.max(0.5, pinchStart.current.zoom * ratio));
      setZoom(next);
      return;
    }
    if (panStart.current && !drawing.current) {
      const sc = scrollRef.current;
      if (sc) {
        sc.scrollLeft = panStart.current.left - (e.clientX - panStart.current.x);
        sc.scrollTop = panStart.current.top - (e.clientY - panStart.current.y);
      }
      return;
    }
    if (!drawing.current) return;
    const p = toPoint(e.clientX, e.clientY);
    if (tool === 'lasso') {
      lasso.current.push(p);
      draw();
      return;
    }
    const last = lastPoint.current ?? p;
    strokeLine(last, p, brush / 2, tool === 'eraser' ? 0 : 1);
    lastPoint.current = p;
    draw();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
    if (panStart.current) {
      panStart.current = null;
      return;
    }
    if (!drawing.current) return;
    drawing.current = false;
    if (tool === 'lasso') {
      fillPolygonIn(lasso.current, 1);
      commit({ tool: 'lasso', brush, points: lasso.current.flatMap((p) => [p.x / width, p.y / height]), mode: 'custom', at: new Date().toISOString() });
      lasso.current = [];
    } else {
      commit({ tool, brush, points: [], mode: 'custom', at: new Date().toISOString() });
    }
    lastPoint.current = null;
    draw();
  };

  const commitPolygon = () => {
    if (polygon.current.length < 3) return;
    fillPolygonIn(polygon.current, 1);
    commit({
      tool: 'polygon',
      brush,
      points: polygon.current.flatMap((p) => [p.x / width, p.y / height]),
      mode: 'custom',
      at: new Date().toISOString(),
    });
    polygon.current = [];
    draw();
  };

  const undo = () => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(working.current.slice());
    working.current = prev;
    setUndoDepth(undoStack.current.length);
    setRedoDepth(redoStack.current.length);
    commit(null);
    draw();
  };

  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(working.current.slice());
    working.current = next;
    setUndoDepth(undoStack.current.length);
    setRedoDepth(redoStack.current.length);
    commit(null);
    draw();
  };

  const clearMask = () => {
    pushHistory();
    working.current = new Uint8Array(width * height);
    commit({ tool: 'removeRegion', brush, points: [], mode: 'custom', at: new Date().toISOString() });
    draw();
  };

  const activeTool = useMemo(() => TOOLS.find((t) => t.key === tool) ?? TOOLS[0], [tool]);

  return (
    <div className="rounded-xl border border-ink-200 bg-white">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-100 px-2 py-2">
        {TOOLS.map((t) => (
          <button
            key={t.key}
            type="button"
            title={t.hint}
            onClick={() => {
              setTool(t.key);
              polygon.current = [];
              draw();
            }}
            className={clsx(
              'flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] transition',
              tool === t.key ? 'border-ink-800 bg-ink-900 text-white' : 'border-ink-200 text-ink-600 hover:bg-ink-50',
            )}
          >
            <t.icon className="h-3.5 w-3.5" /> {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-2 py-2 text-[11px] text-ink-500">
        <span className="text-ink-400">ブラシ</span>
        {BRUSH_SIZES.map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => setBrush(b)}
            className={clsx('rounded-md border px-1.5 py-0.5 text-[10.5px]', brush === b ? 'border-berry-400 bg-berry-50 text-berry-700' : 'border-ink-200 text-ink-500')}
          >
            {b}px
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-ink-200" />
        <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z - 0.5))} className="rounded p-1 hover:bg-ink-100" aria-label="縮小"><ZoomOut className="h-3.5 w-3.5" /></button>
        <span className="num w-10 text-center">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom((z) => Math.min(8, z + 0.5))} className="rounded p-1 hover:bg-ink-100" aria-label="拡大"><ZoomIn className="h-3.5 w-3.5" /></button>
        <div className="flex gap-0.5">
          {ZOOM_LEVELS.map((z) => (
            <button key={z} type="button" onClick={() => setZoom(z)} className={clsx('rounded px-1.5 py-0.5 text-[10px]', zoom === z ? 'bg-ink-900 text-white' : 'text-ink-400 hover:bg-ink-100')}>
              {z * 100}%
            </button>
          ))}
        </div>
        <span className="mx-1 h-4 w-px bg-ink-200" />
        <button type="button" onClick={undo} disabled={!undoDepth} className="flex items-center gap-1 rounded px-1.5 py-0.5 disabled:opacity-30 hover:bg-ink-100"><Undo2 className="h-3.5 w-3.5" /> Undo</button>
        <button type="button" onClick={redo} disabled={!redoDepth} className="flex items-center gap-1 rounded px-1.5 py-0.5 disabled:opacity-30 hover:bg-ink-100"><Redo2 className="h-3.5 w-3.5" /> Redo</button>
        {tool === 'polygon' && (
          <button type="button" onClick={commitPolygon} className="rounded bg-ink-900 px-2 py-0.5 text-[10.5px] text-white">ポリゴン確定</button>
        )}
        <button type="button" onClick={clearMask} className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-berry-600 hover:bg-berry-50"><Trash2 className="h-3.5 w-3.5" /> クリア</button>
      </div>

      <div ref={scrollRef} className="max-h-[56vh] overflow-auto bg-[#101014] p-2">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{ width: `${zoom * 100}%`, touchAction: 'none' }}
          className={clsx('mx-auto block select-none', tool === 'removeRegion' ? 'cursor-grab' : 'cursor-crosshair')}
        />
      </div>
      <p className="px-3 py-2 text-[10.5px] leading-relaxed text-ink-400">
        {activeTool.hint}。1本指で描画、2本指でズーム／スクロール。操作は Undo / Redo で取り消せます。
      </p>
    </div>
  );
}
