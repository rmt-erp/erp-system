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
// Lower part of the page the cover photo fills — must match
// `.cover-photo { height }` in ItineraryPdfService#buildCoverHtml.
// Proposal block on the cover. Set to false to hide it (also set SHOW_PROPOSAL_BLOCK in itinerary-pdf.service.ts).
const SHOW_PROPOSAL_BLOCK = true;
// Grey italic route line under the title — hidden for now. Set to true to bring it back (also set SHOW_COVER_SUBTITLE in itinerary-pdf.service.ts).
const SHOW_COVER_SUBTITLE = false;
const PHOTO_H = SHOW_PROPOSAL_BLOCK ? (SHOW_COVER_SUBTITLE ? 580 : 650) : 740;

// Shown when no cover image has been uploaded — same file the PDF falls back to
// (assets/pdf-template/cover-bg-default.jpg on the backend).
const DEFAULT_COVER_BG = '/pdf-assets/cover-bg-default.jpg';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-01-15" → "15 Jan 2027" (same format the PDF prints). '' when empty/invalid. */
function formatIsoDate(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? '');
  if (!m) return '';
  return `${m[3]} ${MONTHS[Number(m[2]) - 1] ?? ''} ${m[1]}`;
}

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
  const maxY = (PHOTO_H * (zoom - 1)) / 2;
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
  /** Read-only date line derived from the itinerary dates, e.g. "16 – 26 MAY 2027". */
  dateLine?: string;
  /** Editable "Proposal for" line. */
  proposalFor: string;
  onChangeProposalFor: (v: string) => void;
  /** No longer shown on the cover (the "Proposal file name" cell was removed); kept optional so existing callers still compile. */
  proposalFileName?: string;
  /** Read-only: the itinerary's creation date, already formatted. */
  proposalDate: string;
  /** Editable proposal valid-until date, YYYY-MM-DD ('' when not set). */
  proposalValidity: string;
  onChangeProposalValidity: (v: string) => void;
  /** Read-only: the itinerary's group size. */
  groupSize?: number | null;
  onChangeTitle: (v: string) => void;
  onChangeSubtitle: (v: string) => void;
  onUploadImage: (file: File) => void;
  onRemoveImage: () => void;
  isUploading?: boolean;
  transform: CoverImageTransform;
  onChangeTransform: (t: CoverImageTransform) => void;
  /** Custom left/right cover logos (uploaded from the Images panel). Omit/null to show the built-in logos. */
  leftLogoUrl?: string | null;
  rightLogoUrl?: string | null;
}

/**
 * Page 1 of the document, now doubling as the editor for it: a white cover
 * with the Community Homestay Network + Community Connect logos, an editable
 * title and route line, the (read-only) travel dates, and the uploaded cover
 * image filling the lower part of the page with zoom/pan controls — all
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
  dateLine,
  proposalFor,
  onChangeProposalFor,
  proposalDate,
  proposalValidity,
  onChangeProposalValidity,
  groupSize,
  onChangeTitle,
  onChangeSubtitle,
  onUploadImage,
  onRemoveImage,
  isUploading,
  transform,
  onChangeTransform,
  leftLogoUrl,
  rightLogoUrl,
}: ItineraryCoverPreviewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragState = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  // The uploaded cover if there is one, otherwise the bundled default background.
  // If the bundled default can't be loaded, drop it so the "Click to upload cover image" prompt shows
  // instead of an empty photo area.
  const [defaultBgFailed, setDefaultBgFailed] = useState(false);
  const photoUrl = imageUrl || (defaultBgFailed ? null : DEFAULT_COVER_BG);
  const validityInputRef = useRef<HTMLInputElement>(null);

  const setZoom = (zoom: number) => onChangeTransform(clampTransform({ ...transform, zoom }));
  const nudge = (dx: number, dy: number) =>
    onChangeTransform(clampTransform({ ...transform, x: transform.x + dx, y: transform.y + dy }));
  const reset = () => onChangeTransform(DEFAULT_COVER_TRANSFORM);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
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
        className="relative overflow-hidden bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08),0_8px_24px_rgba(15,23,42,0.08)] rounded-[2px]"
        style={{ width: COVER_W, height: COVER_H, flexShrink: 0 }}
      >
        {/* Logos — matches .cover-logos in ItineraryPdfService#buildCoverHtml */}
        <div className="absolute left-0 right-0 flex items-center justify-center pointer-events-none" style={{ top: 78, height: 84, gap: 40 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={leftLogoUrl || '/pdf-assets/itinerary-header-left.png'} alt="Royal Mountain Travel Nepal" style={{ height: 76, width: 'auto' }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={rightLogoUrl || '/pdf-assets/itinerary-header-right.png'} alt="Travelife Certified" style={{ height: 76, width: 'auto' }} />
        </div>

        {/* Editable title block — matches .cover-text in buildCoverHtml */}
        <div className="absolute z-10 text-center" style={{ top: 196, left: 48, right: 48 }}>
          <div
            contentEditable
            suppressContentEditableWarning
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => onChangeTitle(e.currentTarget.textContent ?? '')}
            className="outline-none cursor-text uppercase m-0"
            style={{
              fontFamily: '"Arial Black", Arial, sans-serif',
              fontWeight: 900,
              fontSize: 46,
              lineHeight: 1.05,
              color: '#f7941c',
              wordBreak: 'break-word',
            }}
          >
            {title}
          </div>
          {SHOW_COVER_SUBTITLE && (
          <div
            contentEditable
            suppressContentEditableWarning
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => onChangeSubtitle(e.currentTarget.textContent ?? '')}
            className="outline-none cursor-text m-0"
            style={{
              fontFamily: 'Georgia, "Times New Roman", serif',
              fontStyle: 'italic',
              fontSize: 30,
              color: '#6f675f',
              marginTop: 20,
              minHeight: 36,
            }}
          >
            {subtitle}
          </div>
          )}
          {dateLine && (
            <div
              className="m-0 uppercase select-none"
              title="Taken from the itinerary's start and end dates"
              style={{
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontWeight: 700,
                fontSize: 20,
                letterSpacing: '0.32em',
                color: '#c9690a',
                marginTop: 26,
              }}
            >
              {dateLine}
            </div>
          )}

          {/* Proposal block — matches .proposal in buildCoverHtml. "Proposal for"
              and "Proposal validity" are editable; the rest come from the itinerary. */}
          {SHOW_PROPOSAL_BLOCK && (
          <div
            className="mx-auto"
            style={{ width: 620, marginTop: 30, padding: '14px 0', borderTop: '1px solid #f0cfa3', borderBottom: '1px solid #f0cfa3' }}
          >
            <div className="flex justify-center">
              <ProposalCell label="Proposal for">
                <div
                  contentEditable
                  suppressContentEditableWarning
                  data-placeholder="Click to add name"
                  onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
                  onBlur={(e) => onChangeProposalFor(e.currentTarget.textContent ?? '')}
                  className="outline-none cursor-text empty:before:content-[attr(data-placeholder)] empty:before:text-slate-300"
                  style={PROPOSAL_VALUE_STYLE}
                >
                  {proposalFor}
                </div>
              </ProposalCell>
            </div>
            <div className="flex justify-center" style={{ marginTop: 12 }}>
              <ProposalCell label="Proposal date">
                <div style={PROPOSAL_VALUE_STYLE} title="The date this itinerary was created">{proposalDate}</div>
              </ProposalCell>
              <ProposalCell label="Proposal validity" divider>
                <div className="relative" style={PROPOSAL_VALUE_STYLE}>
                  <span className={proposalValidity ? '' : 'text-slate-300'}>
                    {formatIsoDate(proposalValidity) || 'Select date'}
                  </span>
                  <input
                    ref={validityInputRef}
                    type="date"
                    value={proposalValidity}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => { try { validityInputRef.current?.showPicker?.(); } catch { /* noop */ } }}
                    onChange={(e) => onChangeProposalValidity(e.target.value)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    aria-label="Proposal validity date"
                  />
                </div>
              </ProposalCell>
              <ProposalCell label="Group size" divider>
                <div style={PROPOSAL_VALUE_STYLE} title="Taken from the itinerary's group size">
                  {groupSize ? `${groupSize} Pax` : ''}
                </div>
              </ProposalCell>
            </div>
          </div>
          )}
        </div>

        {/* Cover photo — bottom PHOTO_H px of the page, matches .cover-photo */}
        <div className="absolute left-0 right-0 bottom-0 overflow-hidden" style={{ height: PHOTO_H }}>
          {photoUrl ? (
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
                src={photoUrl}
                alt="Cover"
                draggable={false}
                onError={() => { if (!imageUrl) setDefaultBgFailed(true); }}
                className="absolute top-1/2 left-1/2 w-full h-full object-cover select-none"
                style={{
                  objectPosition: 'center bottom',
                  // Default background only: fade the top edge, same as .cover-photo.is-default in the PDF.
                  ...(imageUrl ? {} : { WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 90px)', maskImage: 'linear-gradient(to bottom, transparent 0, #000 90px)' }),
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
              className="absolute inset-6 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 text-slate-400 hover:text-slate-500 hover:border-slate-300 transition-colors z-10"
            >
              <ImagePlus className="w-9 h-9" />
              <span className="text-sm">{isUploading ? 'Uploading…' : 'Click to upload cover image'}</span>
            </button>
          )}
        </div>

        {/* Photo toolbar: upload/replace/remove + zoom/pan controls.
           Kept on the LEFT so it never overlaps PagedPdfPreview's
           "View full page" button, which lives top-right of this same
           panel and needs a clean, unobstructed hit target. */}
        <div className="absolute left-3 z-20 flex flex-col items-start gap-2" style={{ top: COVER_H - PHOTO_H + 12 }}>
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
              title={imageUrl ? 'Replace photo' : 'Upload your own photo'}
              onClick={() => fileInputRef.current?.click()}
              className="p-1.5 rounded-full text-slate-600 hover:bg-slate-100"
            >
              {imageUrl ? <RefreshCcw className="w-3.5 h-3.5" /> : <ImagePlus className="w-3.5 h-3.5" />}
            </button>
          </div>

          {photoUrl && (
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

          {photoUrl && (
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

const PROPOSAL_VALUE_STYLE: React.CSSProperties = {
  fontFamily: 'Georgia, "Times New Roman", serif',
  fontSize: 16,
  lineHeight: 1.25,
  color: '#3b352f',
  margin: 0,
  minHeight: 20,
  maxHeight: 40,
  overflow: 'hidden',
  wordBreak: 'break-word',
};

/** One label/value cell of the cover's proposal block — matches .proposal-cell in buildCoverHtml. */
function ProposalCell({ label, divider, children }: { label: string; divider?: boolean; children: React.ReactNode }) {
  return (
    <div
      className="min-w-0 text-center"
      style={{ flex: '1 1 0', padding: '0 12px', borderLeft: divider ? '1px solid #f3dfc2' : undefined }}
    >
      <p
        className="m-0 uppercase select-none"
        style={{ fontFamily: 'Arial, sans-serif', fontWeight: 700, fontSize: 9.5, letterSpacing: '0.2em', color: '#c9690a', marginBottom: 4 }}
      >
        {label}
      </p>
      {children}
    </div>
  );
}