'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ImagePlus,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RefreshCcw,
} from 'lucide-react';

// Sized to A4 at 96dpi (793 x 1122px) so it lines up exactly with the
// Paged.js body pages rendered directly below it in PagedPdfPreview.
const COVER_W = 793;
const COVER_H = 1122;

const ZOOM_MIN = 1;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.1;
const NUDGE_STEP = 30;

export interface CoverImageTransform {
  zoom: number;
  x: number;
  y: number;
}

export const DEFAULT_COVER_TRANSFORM: CoverImageTransform = { zoom: 1, x: 0, y: 0 };

function clampTransform(t: CoverImageTransform): CoverImageTransform {
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, t.zoom));
  // At `zoom`, the image (which exactly covers the frame at zoom=1 thanks to
  // object-fit: cover) overflows the frame by (zoom-1) * frame size, split
  // evenly on both sides — that overflow is exactly how far it can pan.
  const maxX = (COVER_W * (zoom - 1)) / 2;
  const maxY = (COVER_H * (zoom - 1)) / 2;
  return {
    zoom,
    x: Math.min(maxX, Math.max(-maxX, t.x)),
    y: Math.min(maxY, Math.max(-maxY, t.y)),
  };
}

interface ItineraryCoverPreviewProps {
  imageUrl?: string | null;
  title: string;
  subtitle: string;
  onChangeTitle: (v: string) => void;
  onChangeSubtitle: (v: string) => void;
  onUploadImage: (file: File) => void;
  onRemoveImage: () => void;
  isUploading?: boolean;
  transform: CoverImageTransform;
  onChangeTransform: (t: CoverImageTransform) => void;
}

/**
 * Page 1 of the document, now doubling as the editor for it: a full-bleed
 * cover photo with the Royal Mountain Travel / Travelife logos, an editable
 * headline overlaid, and zoom/pan controls for framing the photo — all
 * rendered directly inside the "Live Page Preview" panel so there's exactly
 * one place to work on the cover instead of a separate editor box.
 *
 * Sized to match CoverPagePreview / the Paged.js pages (793 x 1122) so it
 * lines up as true page 1 above the paginated body.
 *
 * Note: zoom/pan framing is a client-side preview aid — the real cover page
 * is still rendered server-side by a separate Puppeteer pass. If you want
 * the chosen framing to carry through to the downloaded PDF, the same
 * zoom/x/y values need to be persisted (e.g. alongside coverTitle/
 * coverSubtitle) and applied in that server-side render too.
 */
export function ItineraryCoverPreview({
  imageUrl,
  title,
  subtitle,
  onChangeTitle,
  onChangeSubtitle,
  onUploadImage,
  onRemoveImage,
  isUploading,
  transform,
  onChangeTransform,
}: ItineraryCoverPreviewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragState = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const setZoom = (zoom: number) => onChangeTransform(clampTransform({ ...transform, zoom }));
  const nudge = (dx: number, dy: number) =>
    onChangeTransform(clampTransform({ ...transform, x: transform.x + dx, y: transform.y + dy }));
  const reset = () => onChangeTransform(DEFAULT_COVER_TRANSFORM);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageUrl) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragState.current = { startX: e.clientX, startY: e.clientY, x: transform.x, y: transform.y };
    setIsDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    onChangeTransform(
      clampTransform({ zoom: transform.zoom, x: dragState.current.x + dx, y: dragState.current.y + dy }),
    );
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current) {
      try { (e.target as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* noop */ }
    }
    dragState.current = null;
    setIsDragging(false);
  };

  return (
    <div className="flex justify-center pt-5">
      <div
        className="relative overflow-hidden bg-[#0c1420] shadow-[0_1px_3px_rgba(15,23,42,0.08),0_8px_24px_rgba(15,23,42,0.08)] rounded-[2px]"
        style={{ width: COVER_W, height: COVER_H, flexShrink: 0 }}
      >
        {imageUrl ? (
          <div
            className="absolute inset-0 overflow-hidden touch-none"
            style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Cover"
              draggable={false}
              className="absolute top-1/2 left-1/2 w-full h-full object-cover select-none"
              style={{
                transform: `translate(-50%, -50%) translate(${transform.x}px, ${transform.y}px) scale(${transform.zoom})`,
                transformOrigin: 'center center',
                transition: isDragging ? 'none' : 'transform 0.12s ease-out',
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-slate-300 transition-colors z-10"
          >
            <ImagePlus className="w-9 h-9" />
            <span className="text-sm">{isUploading ? 'Uploading…' : 'Click to upload cover photo'}</span>
          </button>
        )}

        {/* Header logos — matches .cover-logos in buildCoverHtml */}
        <div className="absolute top-[36px] left-0 right-0 flex items-center justify-between px-[48px] z-10 pointer-events-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pdf-assets/header-logo-left.png" alt="" className="h-[46px] object-contain" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pdf-assets/header-logo-right.png" alt="" className="h-[46px] object-contain" />
        </div>

        {/* Editable title block — matches .cover-text in buildCoverHtml */}
        {imageUrl && (
          <div className="absolute left-[48px] right-[48px] bottom-[100px] z-10">
            <div
              contentEditable
              suppressContentEditableWarning
              onPointerDown={(e) => e.stopPropagation()}
              onBlur={(e) => onChangeSubtitle(e.currentTarget.textContent ?? '')}
              className="outline-none cursor-text m-0 mb-1"
              style={{
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontStyle: 'italic',
                fontSize: 26,
                color: '#6c7dfb',
                textShadow: '2px 2px 0 #fff',
              }}
            >
              {subtitle || 'Stories from our'}
            </div>
            <div
              contentEditable
              suppressContentEditableWarning
              onPointerDown={(e) => e.stopPropagation()}
              onBlur={(e) => onChangeTitle(e.currentTarget.textContent ?? '')}
              className="outline-none cursor-text uppercase m-0"
              style={{
                fontFamily: '"Arial Black", Arial, sans-serif',
                fontWeight: 900,
                fontSize: 58,
                lineHeight: 0.95,
                color: '#f2894e',
                textShadow: '3px 3px 0 #fff',
                wordBreak: 'break-word',
              }}
            >
              {title || 'STORIES FROM OUR HIMALAYAS'}
            </div>
          </div>
        )}

        {/* Photo toolbar: upload/replace/remove + zoom/pan controls.
           Kept on the LEFT so it never overlaps PagedPdfPreview's
           "View full page" button, which lives top-right of this same
           panel and needs a clean, unobstructed hit target. */}
        <div className="absolute top-3 left-3 z-20 flex flex-col items-start gap-2">
          <div className="flex items-center gap-1 bg-white/95 border border-slate-200 rounded-full px-1.5 py-1 shadow-sm">
            {imageUrl && (
              <button
                type="button"
                title="Remove photo"
                onClick={onRemoveImage}
                className="p-1.5 rounded-full text-rose-500 hover:bg-rose-50"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              title={imageUrl ? 'Replace photo' : 'Upload photo'}
              onClick={() => fileInputRef.current?.click()}
              className="p-1.5 rounded-full text-slate-600 hover:bg-slate-100"
            >
              {imageUrl ? <RefreshCcw className="w-3.5 h-3.5" /> : <ImagePlus className="w-3.5 h-3.5" />}
            </button>
          </div>

          {imageUrl && (
            <div className="flex items-center gap-1 bg-white/95 border border-slate-200 rounded-full px-1.5 py-1 shadow-sm">
              <button
                type="button"
                title="Zoom out"
                onClick={() => setZoom(transform.zoom - ZOOM_STEP)}
                disabled={transform.zoom <= ZOOM_MIN}
                className="p-1.5 rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-30"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-medium text-slate-500 w-9 text-center tabular-nums">
                {Math.round(transform.zoom * 100)}%
              </span>
              <button
                type="button"
                title="Zoom in"
                onClick={() => setZoom(transform.zoom + ZOOM_STEP)}
                disabled={transform.zoom >= ZOOM_MAX}
                className="p-1.5 rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-30"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {imageUrl && (
            <div className="grid grid-cols-3 gap-0.5 bg-white/95 border border-slate-200 rounded-xl p-1 shadow-sm">
              <div />
              <button type="button" title="Move up" onClick={() => nudge(0, NUDGE_STEP)} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <div />
              <button type="button" title="Move left" onClick={() => nudge(NUDGE_STEP, 0)} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button type="button" title="Reset framing" onClick={reset} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button type="button" title="Move right" onClick={() => nudge(-NUDGE_STEP, 0)} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <div />
              <button type="button" title="Move down" onClick={() => nudge(0, -NUDGE_STEP)} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100">
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <div />
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadImage(file);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}