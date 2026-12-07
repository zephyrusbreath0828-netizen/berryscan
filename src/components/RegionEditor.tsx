/** 解析領域エディタ（矩形 / 円形）— ドラッグで作成・移動・リサイズ、ホイールでズーム */
import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { Region, RegionShape } from '../types';

type Props = {
  imageSrc: string;
  width: number;
  height: number;
  region: Region | null;
  shape: RegionShape;
  onChange: (region: Region) => void;
  className?: string;
};

type DragState =
  | { mode: 'draw'; startX: number; startY: number }
  | { mode: 'move'; offsetX: number; offsetY: number }
  | { mode: 'resize'; corner: number; anchorX: number; anchorY: number }
  | null;

const HANDLE = 18;

export function RegionEditor({ imageSrc, width, height, region, shape, onChange, className }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<DragState>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    setView({ scale: 1, x: 0, y: 0 });
  }, [imageSrc]);

  const toImage = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }, []);

  const clampRect = (x: number, y: number, w: number, h: number): Region => {
    const nw = Math.max(12, Math.min(width, Math.abs(w)));
    const nh = Math.max(12, Math.min(height, Math.abs(h)));
    return {
      shape: 'rect',
      x: Math.max(0, Math.min(width - nw, w < 0 ? x + w : x)),
      y: Math.max(0, Math.min(height - nh, h < 0 ? y + h : y)),
      w: nw,
      h: nh,
    };
  };

  const corners = (r: Region) =>
    r.shape === 'rect'
      ? [
          { x: r.x, y: r.y },
          { x: r.x + r.w, y: r.y },
          { x: r.x + r.w, y: r.y + r.h },
          { x: r.x, y: r.y + r.h },
        ]
      : [{ x: r.cx + r.r, y: r.cy }];

  const hitCorner = (r: Region, p: { x: number; y: number }) =>
    corners(r).findIndex((c) => Math.abs(c.x - p.x) < HANDLE && Math.abs(c.y - p.y) < HANDLE);

  const inside = (r: Region, p: { x: number; y: number }) =>
    r.shape === 'rect'
      ? p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
      : (p.x - r.cx) ** 2 + (p.y - r.cy) ** 2 <= r.r ** 2;

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toImage(e.clientX, e.clientY);
    setDragging(true);
    if (region) {
      const idx = hitCorner(region, p);
      if (idx >= 0) {
        const opposite =
          region.shape === 'rect'
            ? corners(region)[(idx + 2) % 4]
            : { x: region.cx - region.r, y: region.cy };
        drag.current = { mode: 'resize', corner: idx, anchorX: opposite.x, anchorY: opposite.y };
        return;
      }
      if (inside(region, p)) {
        const ox = region.shape === 'rect' ? p.x - region.x : p.x - region.cx;
        const oy = region.shape === 'rect' ? p.y - region.y : p.y - region.cy;
        drag.current = { mode: 'move', offsetX: ox, offsetY: oy };
        return;
      }
    }
    drag.current = { mode: 'draw', startX: p.x, startY: p.y };
    if (shape === 'rect') onChange(clampRect(p.x, p.y, 1, 1));
    else onChange({ shape: 'circle', cx: p.x, cy: p.y, r: 2 });
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = toImage(e.clientX, e.clientY);
    if (d.mode === 'draw') {
      if (shape === 'rect') onChange(clampRect(d.startX, d.startY, p.x - d.startX, p.y - d.startY));
      else {
        const r = Math.hypot(p.x - d.startX, p.y - d.startY);
        onChange({ shape: 'circle', cx: d.startX, cy: d.startY, r: Math.max(4, r) });
      }
      return;
    }
    if (d.mode === 'move') {
      if (shape === 'rect') {
        const w = (region as { w: number }).w;
        const h = (region as { h: number }).h;
        onChange(clampRect(p.x - d.offsetX, p.y - d.offsetY, w, h));
      } else {
        onChange({ shape: 'circle', cx: Math.max(0, Math.min(width, p.x - d.offsetX)), cy: Math.max(0, Math.min(height, p.y - d.offsetY)), r: (region as { r: number }).r });
      }
      return;
    }
    if (d.mode === 'resize') {
      if (shape === 'rect') onChange(clampRect(d.anchorX, d.anchorY, p.x - d.anchorX, p.y - d.anchorY));
      else onChange({ shape: 'circle', cx: d.anchorX, cy: d.anchorY, r: Math.max(4, Math.hypot(p.x - d.anchorX, p.y - d.anchorY)) });
    }
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d || !region) return;
    if (region.shape === 'rect' && (region.w < 12 || region.h < 12)) {
      onChange({ shape: 'rect', x: width * 0.2, y: height * 0.2, w: width * 0.6, h: height * 0.6 });
    }
    if (region.shape === 'circle' && region.r < 8) {
      onChange({ shape: 'circle', cx: width / 2, cy: height / 2, r: Math.min(width, height) * 0.3 });
    }
  };

  const zoom = (delta: number) =>
    setView((v) => ({ ...v, scale: Math.max(1, Math.min(6, Math.round((v.scale + delta) * 10) / 10)) }));

  const maskPath = () => {
    if (!region) return '';
    if (region.shape === 'rect') return `M0,0H${width}V${height}H0Z M${region.x},${region.y}h${region.w}v${region.h}h${-region.w}Z`;
    const { cx, cy, r } = region;
    return `M0,0H${width}V${height}H0Z M${cx - r},${cy} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0`;
  };

  return (
    <div className={clsx('relative', className)}>
      <div className="absolute left-2 top-2 z-10 flex gap-1">
        <button type="button" onClick={() => zoom(0.5)} className="rounded-lg border border-white/20 bg-black/55 p-1.5 text-white backdrop-blur hover:bg-black/70" aria-label="拡大">
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => zoom(-0.5)} className="rounded-lg border border-white/20 bg-black/55 p-1.5 text-white backdrop-blur hover:bg-black/70" aria-label="縮小">
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => setView({ scale: 1, x: 0, y: 0 })} className="rounded-lg border border-white/20 bg-black/55 p-1.5 text-white backdrop-blur hover:bg-black/70" aria-label="リセット">
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <span className="rounded-lg bg-black/55 px-2 py-1 text-[10px] text-white/80 backdrop-blur">×{view.scale.toFixed(1)}</span>
      </div>

      <div className="overflow-hidden rounded-xl bg-ink-950">
        <div style={{ transform: `scale(${view.scale})`, transformOrigin: 'center center' }} className="transition-transform duration-150">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className={clsx('block w-full touch-none select-none', dragging ? 'cursor-grabbing' : 'cursor-crosshair')}
            style={{ aspectRatio: `${width} / ${height}` }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={(e) => {
              e.preventDefault();
              zoom(e.deltaY < 0 ? 0.3 : -0.3);
            }}
          >
            <image href={imageSrc} width={width} height={height} preserveAspectRatio="xMidYMid slice" />
            <path d={maskPath()} fill="rgba(6,6,8,0.55)" fillRule="evenodd" />
            {region && (
              <>
                {region.shape === 'rect' ? (
                  <rect
                    x={region.x}
                    y={region.y}
                    width={region.w}
                    height={region.h}
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth={2.5}
                    vectorEffect="non-scaling-stroke"
                    rx={2}
                  />
                ) : (
                  <circle cx={region.cx} cy={region.cy} r={region.r} fill="none" stroke="#fb7185" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                )}
                {corners(region).map((c, i) => (
                  <circle key={i} cx={c.x} cy={c.y} r={7} fill="#fff" stroke="#e11d48" strokeWidth={2} vectorEffect="non-scaling-stroke" style={{ cursor: 'nwse-resize' }} />
                ))}
              </>
            )}
          </svg>
        </div>
      </div>
      <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">
        ドラッグで領域を作成、内側をドラッグで移動、白いハンドルでサイズ変更。ホイール / ボタンで拡大できます。
      </p>
    </div>
  );
}
