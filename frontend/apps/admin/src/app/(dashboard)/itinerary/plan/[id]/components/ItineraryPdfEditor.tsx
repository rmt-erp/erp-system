'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent as ReactChangeEvent, type MouseEvent as ReactMouseEvent } from 'react';
import dynamic from 'next/dynamic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { itineraryApi, AI_TONE_OPTIONS, DEFAULT_AI_TONE, type AiTone } from '@/lib/api/itineraryApi';
import { useToast } from '@/hooks/use-toast';
import {
  ItineraryCoverPreview,
  DEFAULT_COVER_TRANSFORM,
  type CoverImageTransform,
} from './ItineraryCoverPreview';
import { PagedPdfPreview } from '@/app/(dashboard)/bookings/components/PagedPdfPreview';
import { Download, Loader2, RotateCcw, Save, Sparkles, ChevronDown, FileText, FileStack, ClipboardList, ImagePlus, X, Eye, EyeOff, Plus } from 'lucide-react';
import type { AxiosError } from 'axios';
import type { AiDayFillRequest, ItineraryPdfImage, UpdateItineraryPdfPayload, WysiwygItineraryPdfDocument } from '@/lib/api/itineraryApi';
import { planDayGapFill } from '@/lib/dayGapFiller';
import { hasLegacyGalleryFigures, planGalleryPlacement, stripGalleryFigures } from '@/lib/galleryPagePlanner';
import {
  planOverviewGapImages,
  hasLegacyOverviewGap,
  hasOverviewGap,
  OV_GAP_SLOT,
  OV_GAP_FRAME_WIDTH,
  OV_GAP_FRAME_HEIGHT,
} from '@/lib/overviewGapPlanner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// CKEditor touches `window` on mount — must be client-only, no SSR.
const RichTextEditor = dynamic(
  () => import('@/app/(dashboard)/bookings/components/RichTextEditor').then((m) => m.RichTextEditor),
  { ssr: false, loading: () => <EditorSkeleton /> },
);

const WEATHER_IMAGE_SRC = '/pdf-assets/weather.png';

/**
 * "Services Excluded" always starts a new page (see h2.chn-excluded-title in pdf-body-print.css).
 * Adds that class to bodies saved before it existed, or rewritten by AI.
 */
function markServicesExcludedTitle(html: string): string {
  if (!html || typeof DOMParser === 'undefined' || !/excluded/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let changed = false;
  doc.body.querySelectorAll('h2').forEach((h) => {
    if (h.classList.contains('chn-excluded-title')) return;
    if (!/^services\s+excluded\b/i.test((h.textContent ?? '').replace(/\s+/g, ' ').trim())) return;
    h.classList.add('chn-excluded-title');
    changed = true;
  });
  return changed ? doc.body.innerHTML : html;
}

/**
 * The "Weather Information" text section (heading + its paragraphs) is no longer part of any itinerary —
 * only the weather graphic stays. Older saved documents still carry it, so it is removed when one is opened.
 * Returns `html` unchanged (same string) when there is no such section.
 */
function stripWeatherInformationSection(html: string): string {
  if (!html || typeof DOMParser === 'undefined' || !/weather/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let changed = false;
  doc.body.querySelectorAll('h2').forEach((h) => {
    if (!/^weather\s+information$/i.test((h.textContent ?? '').replace(/\s+/g, ' ').trim())) return;
    // Its text is the plain paragraphs right after the heading; the weather graphic (a figure) is kept.
    let next = h.nextElementSibling;
    while (next && next.tagName === 'P') {
      const after = next.nextElementSibling;
      next.remove();
      next = after;
    }
    h.remove();
    changed = true;
  });
  return changed ? doc.body.innerHTML : html;
}

/**
 * By default, every itinerary PDF body should end with the weather graphic.
 * Appends it (wrapped the way CKEditor's own Image feature would, so it's
 * fully editable/resizable/removable like any other image once it's in the
 * document) unless it's already present — safe to call on every load/
 * regenerate without ever duplicating it.
 */
function withDefaultWeatherImage(html: string): string {
  if (!html) {
    return `<figure class="image"><img src="${WEATHER_IMAGE_SRC}" alt="Weather"></figure>`;
  }
  if (html.includes(WEATHER_IMAGE_SRC)) return html;
  return `${html}<figure class="image"><img src="${WEATHER_IMAGE_SRC}" alt="Weather"></figure>`;
}

// ── Gallery images ("Images" panel) ──────────────────────────────────────
// The office picks HOW MANY extra images to add (0-10, see GALLERY_MAX_COUNT)
// via a dropdown in GalleryImagesPanel below and gets exactly that many upload
// slots. The extra images are placed ONLY on body pages that have no image of
// their own, with one image-less page left untouched between two of them, and
// rotate through four layouts by slot number: 1 left, 2 bottom, 3 top,
// 4 right, 5 left again, and so on. Which page that is can only be known by
// paginating the body, so it is done by planGalleryPlacement() in
// '@/lib/galleryPagePlanner' (see replanGallery() in the component below).
//
// These reuse the `dayNumber = 0` bucket on ItineraryPdfImage (see that
// entity's doc comment) with `sortOrder` repurposed as the 1-based slot
// number — one row per slot, replaced on re-upload, instead of an
// open-ended, ever-growing gallery.
const GALLERY_MAX_COUNT = 10;

// Extra images are no longer scattered next to headings. Where each one goes
// (left / bottom / top / right, only on image-less pages, one page gap between
// them) is decided by planGalleryPlacement() in '@/lib/galleryPagePlanner',
// which paginates the body exactly like the live preview does. The editor only
// calls replanGallery() below whenever an extra image is uploaded, removed or
// the "Number of images" count changes.

// Legacy only: the old placement rotated slots through these bleed variants.
// Kept solely so upgradeGalleryPhotoFigures() can still patch figures saved
// before the planner existed (they are re-planned on open anyway).
type GalleryBleedVariant = 'top' | 'bottom' | 'center';
const GALLERY_BLEED_SEQUENCE: GalleryBleedVariant[] = ['top', 'bottom', 'center'];
function galleryBleedVariantForSlot(slotIndex: number): GalleryBleedVariant {
  return GALLERY_BLEED_SEQUENCE[(slotIndex - 1) % GALLERY_BLEED_SEQUENCE.length];
}

// ── Legacy per-day placeholder cleanup ──────────────────────────────────
// The backend used to auto-insert a small gray "Day photo" placeholder,
// floated left/right/center in a fixed rotation, into EVERY day of EVERY
// itinerary — because dayNumber > 0 (a real per-day photo) has never
// actually had an upload control anywhere in this editor, only the cover
// (dayNumber: null) and gallery (dayNumber: 0) do. That's what made the
// generated document look so cramped/broken compared to the source
// template's full-bleed cover + full-width gallery-banner placement (see
// buildDayImageFigure's doc comment in itinerary-pdf.service.ts for the
// backend half of this fix). This mirrors that backend cleanup so an
// itinerary that already has the old placeholder baked into its saved
// bodyHtml is cleaned up the moment it's opened here too — the editor and
// live preview no longer need a manual "Regenerate" to look right. The
// placeholder is always an inline SVG data URI (a real uploaded day photo,
// if one is ever added down the line, is a "/static/..." or data:image
// upload — never this exact marker), so this can never strip a genuine
// photo, only ever the gray placeholder box.
function stripDayPhotoPlaceholderFigures(html: string): string {
  if (!html || !html.includes('data-day-photo')) return html;
  return html.replace(
    /<figure[^>]*\bdata-day-photo=["']\d+["'][^>]*>(?:(?!<\/figure>)[\s\S])*?data:image\/svg\+xml[\s\S]*?<\/figure>/gi,
    '',
  );
}

// ── Removed section photos cleanup ──────────────────────────────────────
// The Trip Summary's wide bottom photo and the Trip Highlights photo band no longer exist (the Trip Summary's
// side picture is now the generated route map, and Trip Highlights starts right after the summary text). A body
// saved before that still holds those frames, so they are dropped the moment the body is opened here. Mirrors
// stripRemovedSectionPhotos() in itinerary-pdf.service.ts (which does the same at render time).
function stripRemovedSectionPhotos(html: string): string {
  if (!html) return html;
  let out = html;
  if (out.includes('chn-summary-photo-wide')) {
    out = out.replace(/<figure\b[^>]*\bchn-summary-photo-wide\b[^>]*>[\s\S]*?<\/figure>/gi, '');
  }
  if (out.includes('chn-highlights-photos')) {
    out = out.replace(/<div\b[^>]*\bchn-highlights-photos\b[^>]*>[\s\S]*?<\/div>/gi, '');
  }
  return out;
}

/** dayNumber -> 'top' | 'bottom', mirroring dayImagePosition() in
 *  itinerary-pdf.service.ts exactly (odd day numbers on top, even on
 *  bottom) — used only as a fallback for upgradeDayPhotoFigures below,
 *  since a persisted figure doesn't carry its own position anywhere else. */
function dayImagePositionFallback(dayNumber: number): 'top' | 'bottom' {
  return (dayNumber - 1) % 2 === 0 ? 'top' : 'bottom';
}

/**
 * Upgrades an already-persisted per-day photo figure — one saved before
 * the edge-to-edge bleed redesign, so it's still the plain
 * `class="day-photo-row"` (no `pdf-bleed-*` modifier) this function was
 * generated with at the time — to carry the bleed class the current CSS
 * and buildDayImageFigure() (backend) both key off of now. Without this,
 * an itinerary saved before that change keeps rendering its day photo as
 * a plain contained banner forever, even after the stylesheet has moved
 * on — exactly the "why is my image not bleeding" gap a fresh
 * `data-day-photo` figure wouldn't have. Matching on the exact
 * `class="day-photo-row"` (no extra classes yet) makes this naturally
 * idempotent: an already-upgraded figure's class attribute no longer
 * matches, so re-running this on every load is always safe.
 */
function upgradeDayPhotoFigures(html: string): string {
  if (!html || !html.includes('data-day-photo')) return html;
  return html.replace(
    /<figure class="day-photo-row"( data-day-photo="(\d+)")/gi,
    (match: string, attrs: string, dayNumberStr: string) => {
      const position = dayImagePositionFallback(Number(dayNumberStr));
      return `<figure class="day-photo-row pdf-bleed-${position}"${attrs}`;
    },
  );
}

/**
 * Upgrades an already-persisted gallery photo figure that's missing its
 * `pdf-bleed-*` modifier — which, until now, was EVERY gallery figure ever
 * saved, not just old ones. the old buildGalleryImageFigureHtml() always
 * included the class when generating the figure, but CKEditor's
 * GeneralHtmlSupport allow-list (see RichTextEditor.tsx's `htmlSupport.allow`)
 * never included `pdf-bleed-*` in its pattern for `figure.gallery-photo-row`
 * — so the class was silently stripped the moment the figure passed through
 * the editor's data pipeline, the very first time the document was ever
 * loaded or saved. The gallery-specific sizing class (gallery-photo-row--lg/
 * md/sm) survived (it WAS allow-listed), which is exactly why affected
 * photos rendered as correctly-sized-but-flat banners: contained, padded,
 * never touching a page edge, never covering a header/footer logo — the
 * class the bleed CSS keys off of just wasn't there. Now that the allow-list
 * includes it, freshly generated figures keep their class; this patches up
 * every figure saved before that fix, computing the same slot -> variant
 * mapping that old builder itself used
 * (galleryBleedVariantForSlot) from the slot number already stored in
 * `data-gallery-photo`, so this is a pure function of what's already saved —
 * no guessing, no reshuffling. Matches `pdf-bleed-` in the figure's own class
 * attribute (not just anywhere in `html`) so this is naturally idempotent:
 * an already-upgraded figure's class list already contains it and is
 * skipped, making this always safe to re-run on every load.
 */
function upgradeGalleryPhotoFigures(html: string): string {
  if (!html || !html.includes('data-gallery-photo')) return html;
  return html.replace(
    /<figure class="([^"]*\bgallery-photo-row\b[^"]*)"( data-gallery-photo="(\d+)")/gi,
    (match: string, classAttr: string, attrs: string, slotStr: string) => {
      // New page-aware layout figures (galleryPagePlanner.ts) must never get a bleed class.
      if (/\bgallery-photo-row--layout\b/.test(classAttr)) return match;
      if (/\bpdf-bleed-(top|bottom|center)\b/.test(classAttr)) return match;
      const variant = galleryBleedVariantForSlot(Number(slotStr));
      return `<figure class="${classAttr} pdf-bleed-${variant}"${attrs}`;
    },
  );
}

// ── Built-in section photos ("Namaste from Nepal", "Trip Summary", "Trip
// Highlights") ────────────────────────────────────────────────────────────
// The generated body ships with fixed photos in those three opening
// sections (see buildChnIntroHtml / buildOpeningSectionsHtml in
// itinerary-pdf.service.ts) plus the three in "Why travel with us". They sit in fixed-size frames (object-fit:
// cover — see the `.chn-*` rules in pdf-body-print.css), so swapping the
// `src` never moves or resizes anything. Each one is a numbered "image
// slot": each has its own tile in the "Images" panel below, in
// this order. An uploaded image replaces the built-in photo in place; with
// no upload (or after removing it) the built-in `defaultSrc` is put back, so
// the document looks exactly as it always did.
//
// Stored on ItineraryPdfImage with `dayNumber = SECTION_PHOTO_BUCKET` (-1)
// and `sortOrder` = the section slot number (1-based) — a bucket distinct
// from the cover (null), the gallery (0) and real days (> 0), so nothing
// else that reads those rows can ever mistake one for the other.
const SECTION_PHOTO_BUCKET = -1;

interface SectionPhotoSlot {
  /** 1-based slot number — also the image number shown in the panel. */
  slot: number;
  /** Section the photo lives in. */
  section: string;
  /** Which photo within that section. */
  position: string;
  /** CSS selector of the `<img>` inside the generated body. */
  selector: string;
  /** Which match of `selector` (0-based) — for sections with several identical frames. Default 0. */
  index?: number;
  /** Legacy built-in photo. No longer shown for empty slots (an upload placeholder is), but still used to
   *  recognise bodies saved before the placeholder existed. */
  defaultSrc: string;
  /** Frame size in CSS px (A4 content width = 674px — see pdf-body-print.css) — the placeholder is drawn at exactly this size. */
  width: number;
  height: number;
}

const SECTION_PHOTO_SLOTS: SectionPhotoSlot[] = [
  { slot: 1, section: 'Namaste from Nepal', position: 'Group photo', selector: 'figure.chn-namaste-photo img', defaultSrc: '/pdf-assets/namaste-photo.jpg', width: 674, height: 340 },
  // Trip Summary side picture: the trip's route map, generated by AI from the whole itinerary (see buildRouteMapSrc in
  // itinerary-pdf.service.ts). Uploading a picture here replaces it. Slots 3-5 (the Trip Summary wide photo and the two
  // Trip Highlights photos) were removed; their numbers are NOT reused, because slots 6-8 are already stored in the database.
  { slot: 2, section: 'Trip Summary', position: 'Route map', selector: 'figure.chn-summary-photo-tall img', defaultSrc: '/pdf-assets/summary-photo-tall.jpg', width: 340, height: 300 },
  { slot: 6, section: 'Why travel with us', position: 'Local expertise', selector: 'figure.chn-why-photo img', index: 0, defaultSrc: '/pdf-assets/why-photo-1.jpg', width: 297, height: 200 },
  { slot: 7, section: 'Why travel with us', position: 'Journeys shaped around you', selector: 'figure.chn-why-photo img', index: 1, defaultSrc: '/pdf-assets/why-photo-2.jpg', width: 297, height: 200 },
  { slot: 8, section: 'Why travel with us', position: 'Safe and reliable travel', selector: 'figure.chn-why-photo img', index: 2, defaultSrc: '/pdf-assets/why-photo-3.jpg', width: 297, height: 200 },
  // Trip Overview bottom photo: only exists when the Trip Overview table leaves half a page or more empty (placed by
  // overviewGapPlanner.ts). Until a picture is uploaded it shows the "Click to upload image" placeholder.
  { slot: OV_GAP_SLOT, section: 'Trip Overview', position: 'Bottom photo (when the page is half empty)', selector: 'figure.chn-ov-gap-photo img', defaultSrc: '', width: OV_GAP_FRAME_WIDTH, height: OV_GAP_FRAME_HEIGHT },
];
const SECTION_PHOTO_COUNT = Math.max(...SECTION_PHOTO_SLOTS.map((d) => d.slot));

// ── "Click to upload image" placeholder for empty section-photo slots ─────
// An empty slot used to show the built-in default photo. It now shows a dashed "upload image" box of exactly the
// frame's size instead, so the editor and the live preview show precisely how much room a photo will take without
// loading every default picture. It is a self-sizing SVG data URI (intrinsic size = frame size), so it keeps its
// size in the editor panel (which has no `.chn-*` frame rules) and fills the fixed frame in the preview.
// `chn-upload-placeholder` is the marker used to recognise it (and to keep it out of the printed PDF — see
// the print rule in itinerary-pdf.service.ts).
const UPLOAD_PLACEHOLDER_MARKER = 'chn-upload-placeholder';

function buildUploadPlaceholderSrc(width: number, height: number): string {
  const cx = width / 2;
  const cy = height / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<desc>${UPLOAD_PLACEHOLDER_MARKER}</desc>` +
    `<rect width="${width}" height="${height}" fill="#f1f5f9"/>` +
    `<rect x="1.5" y="1.5" width="${width - 3}" height="${height - 3}" fill="none" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="8 6"/>` +
    `<g transform="translate(${cx - 24} ${cy - 48}) scale(2)" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"/>` +
    `<line x1="16" x2="22" y1="5" y2="5"/><line x1="19" x2="19" y1="2" y2="8"/>` +
    `<circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></g>` +
    `<text x="${cx}" y="${cy + 18}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="600" fill="#64748b">Click to upload image</text>` +
    `<text x="${cx}" y="${cy + 38}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#94a3b8">${width} × ${height} px</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function uploadPlaceholderSrcFor(def: { width: number; height: number }): string {
  return buildUploadPlaceholderSrc(def.width, def.height);
}

/** True for any src produced by buildUploadPlaceholderSrc. */
function isUploadPlaceholderSrc(src: string | null | undefined): boolean {
  return !!src && src.startsWith('data:image/svg+xml') && src.includes(UPLOAD_PLACEHOLDER_MARKER);
}

// ── Header / cover logos ─────────────────────────────────────────────────
// The two logos printed in the page header and on the cover (Royal Mountain
// Travel Nepal on the left, Travelife Certified on the right). Stored on
// ItineraryPdfImage with `dayNumber = LOGO_BUCKET` (-2) and `sortOrder` 1 =
// left, 2 = right — a bucket of its own, so it can never be mistaken for the
// cover (null), gallery (0), section photos (-1) or a real day (> 0). With
// nothing uploaded the built-in logo files are used, so the document looks
// exactly as it always has.
const LOGO_BUCKET = -2;
const LOGO_SLOTS = [
  { slot: 1, label: 'Left logo', hint: 'Header & cover', defaultSrc: '/pdf-assets/itinerary-header-left.png' },
  { slot: 2, label: 'Right logo', hint: 'Header & cover', defaultSrc: '/pdf-assets/itinerary-header-right.png' },
] as const;

/** Same transparent 1x1 GIF the generated body uses for hidden photo frames (PHOTO_OFF_SRC in itinerary-pdf.service.ts). */
const PHOTO_OFF_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Frame hidden (no picture): the PDF shows nothing there and the section's text reflows into the space. */
const PHOTO_OFF_CLASS = 'chn-photo-off';
/** Frame hidden ON PURPOSE by the office ("Hide image") while its upload is kept — stays hidden until shown again or re-uploaded. */
const PHOTO_HIDDEN_CLASS = 'chn-photo-hidden';

/**
 * Applies the uploaded section photos to `html`:
 *  - slot has an upload      -> the frame shows it, in the exact place the built-in photo used to be
 *                               (unless the office hid it on purpose — chn-photo-hidden — which is kept);
 *  - slot has no upload      -> a "Click to upload image" placeholder of the frame's exact size is shown, frame visible — also
 *                               repairing older bodies whose frames held the built-in photo or were generated hidden.
 * `opts.showSlot` un-hides that slot (used right after a new upload).
 * Only touches `src` / the two classes of those frames; a src the office set some other way is left exactly
 * as it is. Returns `html` unchanged (same string) when nothing needs to change or none of the frames exist.
 * Parsed with DOMParser — an inert document — so no image requests fire while doing it. Idempotent, so it is
 * safe to call after every load / regenerate / upload.
 */
function applySectionPhotosToHtml(
  html: string,
  images: ItineraryPdfImage[],
  sectionCount: number,
  opts: { showSlot?: number } = {},
): string {
  if (!html || typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let changed = false;
  for (const def of SECTION_PHOTO_SLOTS) {
    const imgEl = doc.body.querySelectorAll(def.selector)[def.index ?? 0];
    if (!imgEl) continue;
    const fig = imgEl.closest('figure');
    const uploaded =
      def.slot <= sectionCount
        ? images.find((img) => img.dayNumber === SECTION_PHOTO_BUCKET && img.sortOrder === def.slot)
        : undefined;
    const currentSrc = imgEl.getAttribute('src') ?? '';
    if (uploaded) {
      if (currentSrc !== uploaded.imageUrl) {
        imgEl.setAttribute('src', uploaded.imageUrl);
        changed = true;
      }
      if (fig) {
        if (opts.showSlot === def.slot && fig.classList.contains(PHOTO_HIDDEN_CLASS)) {
          fig.classList.remove(PHOTO_HIDDEN_CLASS);
          changed = true;
        }
        const shouldBeOff = fig.classList.contains(PHOTO_HIDDEN_CLASS);
        if (shouldBeOff !== fig.classList.contains(PHOTO_OFF_CLASS)) {
          fig.classList.toggle(PHOTO_OFF_CLASS, shouldBeOff);
          changed = true;
        }
      }
    } else {
      // Nothing uploaded: show the "Click to upload image" placeholder at the frame's exact size. Only ever
      // replace OUR placeholder, our upload or the old built-in photo — a src the office set some other way
      // is left exactly as it is (and stays visible).
      const norm = normalizeImgSrc(currentSrc);
      const isOurs =
        !currentSrc ||
        currentSrc === PHOTO_OFF_SRC ||
        isUploadPlaceholderSrc(currentSrc) ||
        norm === normalizeImgSrc(def.defaultSrc) ||
        currentSrc.includes('/static/itinerary-pdf-images/');
      if (isOurs) {
        const placeholderSrc = uploadPlaceholderSrcFor(def);
        if (currentSrc !== placeholderSrc) {
          imgEl.setAttribute('src', placeholderSrc);
          changed = true;
        }
        if (fig) {
          // Frames generated hidden (chn-photo-off + blank gif) become visible placeholders again; a frame the
          // office hid on purpose (chn-photo-hidden) stays hidden until they show it again.
          const hiddenOnPurpose = fig.classList.contains(PHOTO_HIDDEN_CLASS);
          if (!hiddenOnPurpose && fig.classList.contains(PHOTO_OFF_CLASS)) {
            fig.classList.remove(PHOTO_OFF_CLASS);
            changed = true;
          }
        }
      }
    }
  }
  return changed ? doc.body.innerHTML : html;
}

/** Hides (hide = true) or shows (hide = false) one section photo's frame without touching its upload. */
function setSectionPhotoHiddenInHtml(html: string, slot: number, hide: boolean): string {
  if (!html || typeof DOMParser === 'undefined') return html;
  const def = SECTION_PHOTO_SLOTS.find((d) => d.slot === slot);
  if (!def) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const fig = doc.body.querySelectorAll(def.selector)[def.index ?? 0]?.closest('figure');
  if (!fig) return html;
  fig.classList.toggle(PHOTO_HIDDEN_CLASS, hide);
  fig.classList.toggle(PHOTO_OFF_CLASS, hide);
  return doc.body.innerHTML;
}

/** Longest Trip Highlights title the "Add highlight" box accepts. */
const HIGHLIGHT_MAX_LENGTH = 200;

/** True when the body has a Trip Highlights list that a new highlight can be added to. */
function hasTripHighlightsGrid(html: string): boolean {
  return /<div\b[^>]*\bclass="[^"]*\bchn-highlights-grid\b[^"]*"/i.test(html || '');
}

/**
 * Adds one more Trip Highlights entry at the END of the highlights list, using exactly the markup the AI-written
 * highlights have (<div class="chn-highlight"><h3 class="chn-highlight-title">…</h3></div>), so it gets the very same
 * bullet, font, colour and spacing in the editor, the live preview and the downloaded PDF. Only that one spot in the
 * HTML is touched. Returns the html unchanged when there is no highlights list or no text.
 */
function addTripHighlightToHtml(html: string, title: string): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  if (!html || !clean) return html;
  const open = /<div\b[^>]*\bclass="[^"]*\bchn-highlights-grid\b[^"]*"[^>]*>/i.exec(html);
  if (!open) return html;
  const safe = clean.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const block = `<div class="chn-highlight"><h3 class="chn-highlight-title">${safe}</h3></div>`;
  // Walk the <div>…</div> nesting from the grid's opening tag to find the grid's own closing tag.
  const tagRe = /<(\/?)div\b[^>]*>/gi;
  tagRe.lastIndex = open.index + open[0].length;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(0, m.index) + block + html.slice(m.index);
  }
  return html;
}

/** Slots whose frame is currently hidden on purpose (chn-photo-hidden) — for the Images panel's Hide / Show toggle. */
function hiddenSectionSlotsOf(html: string): Set<number> {
  const out = new Set<number>();
  if (!html || typeof DOMParser === 'undefined') return out;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const def of SECTION_PHOTO_SLOTS) {
    const fig = doc.body.querySelectorAll(def.selector)[def.index ?? 0]?.closest('figure');
    if (fig?.classList.contains(PHOTO_HIDDEN_CLASS)) out.add(def.slot);
  }
  return out;
}

/** Section-photo slot of the Trip Summary route map (the only AI-generated picture — see SECTION_PHOTO_SLOTS). */
const ROUTE_MAP_SLOT = 2;

/**
 * Puts a freshly generated route map (an image src) into the Trip Summary picture frame and makes sure the frame is
 * visible (it may have been hidden by "Hide image", or generated hidden when no map could be drawn). Touches only that
 * one `<img>` src and the two hide classes of its frame. Returns `html` unchanged when the frame does not exist.
 */
function applyRouteMapToHtml(html: string, src: string): string {
  if (!html || !src || typeof DOMParser === 'undefined') return html;
  const def = SECTION_PHOTO_SLOTS.find((d) => d.slot === ROUTE_MAP_SLOT);
  if (!def) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const imgEl = doc.body.querySelectorAll(def.selector)[def.index ?? 0];
  if (!imgEl) return html;
  imgEl.setAttribute('src', src);
  const fig = imgEl.closest('figure');
  fig?.classList.remove(PHOTO_HIDDEN_CLASS);
  fig?.classList.remove(PHOTO_OFF_CLASS);
  return doc.body.innerHTML;
}

// ── Click-an-image-to-change ─────────────────────────────────────────────
// Clicking a replaceable photo in the editor panel or the live preview opens
// a small "Change image / Keep same" dialog. These helpers work out WHICH
// photo was clicked (a built-in section photo, an extra gallery banner or a
// per-day photo) and swap a day photo's `src` in the body HTML. Nothing else
// in the body is touched.
type ClickedPhotoTarget =
  | { kind: 'section'; slot: number; label: string }
  | { kind: 'gallery'; slot: number; label: string }
  | { kind: 'day'; day: number; label: string };

/** Path-only form of an image URL so `/pdf-assets/x.jpg` equals `http://host/pdf-assets/x.jpg`. */
function normalizeImgSrc(src: string | null | undefined): string {
  const raw = (src ?? '').trim();
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return raw;
  try {
    return new URL(raw, 'http://local.invalid').pathname;
  } catch {
    return raw;
  }
}

/**
 * Which replaceable photo (if any) is `img`? `zone` is the panel the click
 * happened in. Returns null for anything else (cover photo, weather graphic,
 * logos, hand-added images) so those clicks do nothing.
 */
function identifyClickedPhoto(img: HTMLImageElement, zone: HTMLElement, images: ItineraryPdfImage[]): ClickedPhotoTarget | null {
  const galleryFig = img.closest('figure[data-gallery-photo]');
  if (galleryFig) {
    const slot = Number(galleryFig.getAttribute('data-gallery-photo'));
    if (Number.isFinite(slot) && slot > 0) return { kind: 'gallery', slot, label: `Extra image ${slot}` };
  }
  const dayFig = img.closest('figure[data-day-photo]');
  if (dayFig) {
    const day = Number(dayFig.getAttribute('data-day-photo'));
    if (Number.isFinite(day) && day > 0) return { kind: 'day', day, label: `Day ${day} photo` };
  }
  // Built-in section photos: by position in the document first…
  for (const def of SECTION_PHOTO_SLOTS) {
    if (zone.querySelectorAll(def.selector)[def.index ?? 0] === img) {
      return { kind: 'section', slot: def.slot, label: `${def.section} · ${def.position}` };
    }
  }
  // …then by the photo's current src (built-in default or this slot's upload).
  const src = normalizeImgSrc(img.getAttribute('src'));
  if (src && !isUploadPlaceholderSrc(src)) {
    for (const def of SECTION_PHOTO_SLOTS) {
      const uploaded = images.find((i) => i.dayNumber === SECTION_PHOTO_BUCKET && i.sortOrder === def.slot);
      if (src === normalizeImgSrc(def.defaultSrc) || (uploaded && src === normalizeImgSrc(uploaded.imageUrl))) {
        return { kind: 'section', slot: def.slot, label: `${def.section} · ${def.position}` };
      }
    }
  }
  return null;
}

/** Points one day's photo `<img>` at `url`. Returns `html` unchanged if that day has no photo figure. */
function applyDayPhotoToHtml(html: string, dayNumber: number, url: string): string {
  if (!html || typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const imgEl = doc.body.querySelector(`figure[data-day-photo="${dayNumber}"] img`);
  if (!imgEl) return html;
  imgEl.setAttribute('src', url);
  return doc.body.innerHTML;
}

// ── Content-anchored scroll sync between the CKEditor panel and the live
// preview panel (used by the effect + repagination handler inside
// ItineraryPdfEditor below). Kept as free functions, not closures, so both
// call sites share one implementation instead of two copies that could
// drift apart.
//
// The editor and preview both render the exact same bodyHtml — the preview
// just additionally splits it across page boxes. So the Nth heading /
// paragraph / list item / figure / table in the editor IS the Nth one in
// the preview, in the same order; pagination only breaks that sequence
// across pages, it never reorders or duplicates it. Anchoring the two
// panels on that shared sequence of real content blocks tracks what's
// actually on screen, instead of a plain scroll-*height* ratio: a ratio
// mapping drifts by however much blank header/footer-band space (see
// HEADER_BAND_HEIGHT/FOOTER_BAND_HEIGHT in itinerary-pdf.service.ts) has
// piled up by that point in the preview, and that amount isn't constant —
// it depends on how many pages have gone by, which itself depends on how
// densely that particular stretch of content happened to lay out. That's
// exactly why the old ratio sync would sometimes leave the preview a page
// ahead of the editor and sometimes a page behind, instead of a
// consistent offset.
const SYNC_BLOCK_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, li, figure, table, blockquote';

/** True if `el` sits inside another element (below `boundary`) that also
 *  matches SYNC_BLOCK_SELECTOR — e.g. a `<p>` nested inside a `<li>`. Only
 *  the outermost match should count as its own sync anchor, applied
 *  identically on both sides so the two block lists stay 1:1. */
function hasMatchingBlockAncestor(el: Element, boundary: Element): boolean {
  let node = el.parentElement;
  while (node && node !== boundary) {
    if (node.matches(SYNC_BLOCK_SELECTOR)) return true;
    node = node.parentElement;
  }
  return false;
}

function getEditorSyncBlocks(editorEl: HTMLElement): HTMLElement[] {
  return Array.from(editorEl.querySelectorAll<HTMLElement>(SYNC_BLOCK_SELECTOR)).filter(
    (el) => !hasMatchingBlockAncestor(el, editorEl),
  );
}

/** Only walks each page's actual content box (`.pagedjs_page_content`) —
 *  never the running header/footer margin boxes Paged.js renders per page
 *  (those aren't part of bodyHtml, so they'd have no editor-side match at
 *  all) and never the cover page (rendered outside Paged.js's pagination
 *  entirely; the editor has no equivalent of it). */
function getPreviewSyncBlocks(previewEl: HTMLElement): HTMLElement[] {
  const blocks: HTMLElement[] = [];
  previewEl.querySelectorAll<HTMLElement>('.pagedjs_page_content').forEach((page) => {
    Array.from(page.querySelectorAll<HTMLElement>(SYNC_BLOCK_SELECTOR))
      // A paragraph / list item / table that Paged.js split across two pages exists TWICE in the preview
      // (the first part and a continuation carrying data-split-from) but only once in the editor. Counting
      // the continuation shifted every later block by one, so the panels drifted further apart the more
      // splits there were — it is skipped so the two lists stay 1:1.
      .filter((el) => !el.hasAttribute('data-split-from') && !hasMatchingBlockAncestor(el, page))
      .forEach((el) => blocks.push(el));
  });
  return blocks;
}

/** False for an element that takes no space (display:none), whose getBoundingClientRect() is all zeros. */
function hasLayoutBox(el: Element): boolean {
  return el.getClientRects().length > 0;
}

/** Tag + the start of the text — enough to tell whether two blocks are the "same" content. */
function blockSignature(el: HTMLElement): string {
  return `${el.tagName}:${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)}`;
}

/** The block in `toBlocks` that matches `fromBlock` (at position `index` in its own list). Normally that is
 *  simply the block at the same index; if its content doesn't match (the two lists got out of step), the
 *  nearest block with the same tag and text is used instead. A block that takes no space is never returned —
 *  the closest visible neighbour (next, else previous) stands in for it. */
function pickTargetBlock(toBlocks: HTMLElement[], index: number, fromBlock: HTMLElement): HTMLElement {
  const start = Math.min(index, toBlocks.length - 1);
  let pick = start;
  const wanted = blockSignature(fromBlock);
  if (blockSignature(toBlocks[start]) !== wanted) {
    for (let d = 1; d <= 300; d++) {
      const lo = start - d;
      const hi = start + d;
      if (hi < toBlocks.length && blockSignature(toBlocks[hi]) === wanted && hasLayoutBox(toBlocks[hi])) { pick = hi; break; }
      if (lo >= 0 && blockSignature(toBlocks[lo]) === wanted && hasLayoutBox(toBlocks[lo])) { pick = lo; break; }
      if (hi >= toBlocks.length && lo < 0) break;
    }
  }
  if (!hasLayoutBox(toBlocks[pick])) {
    for (let i = pick + 1; i < toBlocks.length; i++) if (hasLayoutBox(toBlocks[i])) return toBlocks[i];
    for (let i = pick - 1; i >= 0; i--) if (hasLayoutBox(toBlocks[i])) return toBlocks[i];
  }
  return toBlocks[pick];
}

/** `el`'s top position in `container`'s own content space — the scrollTop
 *  value that would put el's top flush with container's top edge. Built
 *  from getBoundingClientRect() diffs (both viewport-relative) rather than
 *  offsetTop, since offsetTop only walks the offsetParent chain and that
 *  breaks across Paged.js's own layout wrappers. */
function topInContainerSpace(el: Element, container: Element): number {
  const elRect = el.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  return elRect.top - containerRect.top + container.scrollTop;
}

/** Which block `container`'s current scrollTop currently sits inside (the
 *  last block, in order, whose own top is at-or-above the scroll
 *  position), and how far into that one block (0 = its top, 1 = its
 *  bottom) the scroll position is. */
function findScrollAnchor(blocks: HTMLElement[], container: HTMLElement): { index: number; fraction: number } {
  const scrollTop = container.scrollTop;
  let index = 0;
  for (let i = 0; i < blocks.length; i++) {
    // A block with no layout box (display:none — e.g. a hidden empty photo frame) has no real position.
    if (!hasLayoutBox(blocks[i])) continue;
    if (topInContainerSpace(blocks[i], container) <= scrollTop) {
      index = i;
    } else {
      break;
    }
  }
  const blockTop = topInContainerSpace(blocks[index], container);
  const blockHeight = blocks[index].getBoundingClientRect().height;
  const fraction = blockHeight > 0 ? Math.min(Math.max((scrollTop - blockTop) / blockHeight, 0), 1) : 0;
  return { index, fraction };
}

/** Plain scroll-height ratio — same math the old sync used everywhere.
 *  Kept only as a graceful degrade for when there are no matching content
 *  blocks to anchor on yet (e.g. a brand-new, still-empty document). */
function syncByHeightRatio(from: HTMLElement, to: HTMLElement): void {
  const range = from.scrollHeight - from.clientHeight;
  const ratio = range > 0 ? from.scrollTop / range : 0;
  const toRange = to.scrollHeight - to.clientHeight;
  to.scrollTop = ratio * Math.max(toRange, 0);
}

/** Scrolls `to` so it shows the same content `from` is currently showing,
 *  anchored on matching block-level elements — see the doc comment above
 *  SYNC_BLOCK_SELECTOR for why this replaced a plain height-ratio sync. */
function syncScrollByContent(
  from: HTMLElement,
  fromBlocks: HTMLElement[],
  to: HTMLElement,
  toBlocks: HTMLElement[],
): void {
  if (fromBlocks.length === 0 || toBlocks.length === 0) {
    syncByHeightRatio(from, to);
    return;
  }
  const { index, fraction } = findScrollAnchor(fromBlocks, from);
  const target = pickTargetBlock(toBlocks, index, fromBlocks[index]);
  const targetTop = topInContainerSpace(target, to);
  const targetHeight = target.getBoundingClientRect().height;
  to.scrollTop = targetTop + fraction * targetHeight;
}

/**
 * What the editor needs from the backend. The editor is used by two pages — the itinerary's "Edit PDF" page and
 * the booking's "PDF" page — which differ only in WHICH endpoints they call, so those calls are injected here.
 * `itineraryPdfEditorApi` (the default) is exactly what the editor called before this existed, so the itinerary
 * page behaves identically. The booking page passes bookingPdfEditorApi (bookings/components/bookingPdfEditorApi.ts).
 */
export type PdfEditorDocument = Omit<WysiwygItineraryPdfDocument, 'itinerary'> & {
  /** Only `id` and `title` are used: `title` names the downloaded file and the cover's proposal file name. */
  itinerary: { id: string; title: string };
};

export interface PdfEditorApi {
  /** React Query key of the loaded document (invalidated after every image change). */
  documentQueryKey: (id: string) => readonly unknown[];
  /** React Query key of the owning record (itinerary / booking) — invalidated after Save. */
  savedQueryKey: (id: string) => readonly unknown[];
  getDocument: (id: string) => Promise<PdfEditorDocument>;
  uploadImage: (
    id: string,
    file: File,
    dayNumber?: number | null,
    caption?: string,
    slotIndex?: number,
  ) => Promise<{ image: ItineraryPdfImage; images: ItineraryPdfImage[] }>;
  removeImage: (id: string, imageId: string) => Promise<unknown>;
  updatePdfContent: (id: string, payload: UpdateItineraryPdfPayload) => Promise<unknown>;
  /** `office` is only ever requested when `supportsOfficeItinerary` is set (the booking PDF page). */
  regenerateDefaultBody: (id: string, level: 'full' | 'short' | 'office') => Promise<string>;
  /** Shows the "Office Itinerary" option in Regenerate from Itinerary. Booking PDF page only. */
  supportsOfficeItinerary?: boolean;
  aiRephraseBodyStream: (
    id: string,
    bodyHtml: string,
    level: 'full' | 'short',
    tone: AiTone,
    onChunk?: (delta: string) => void,
  ) => Promise<string>;
  /** "Fill page gaps": extra Day by Day text for days with empty space under them. Omit to turn the feature off. */
  aiFillDayGaps?: (id: string, request: AiDayFillRequest) => Promise<{ dayNumber: number; paragraphs: string[] }[]>;
  /** Trip Summary route map: the prompt behind the current map (shown in "Generate with new prompt"). Omit to turn the feature off. */
  getRouteMapPrompt?: (id: string) => Promise<string>;
  /** Draws a new route map from an edited prompt; resolves with the image src (data URI). Nothing is saved. Omit to turn the feature off. */
  generateRouteMap?: (id: string, prompt: string) => Promise<string>;
  downloadPdf: (
    id: string,
    live: { coverTitle: string; coverSubtitle: string; proposalFor?: string; proposalValidity?: string; pdfBodyHtml: string },
    filename: string,
  ) => Promise<void>;
}

/** The itinerary's endpoints — the editor's default. */
export const itineraryPdfEditorApi: PdfEditorApi = {
  documentQueryKey: (id) => ['itinerary-pdf-document', id],
  savedQueryKey: (id) => ['itinerary', id],
  getDocument: (id) => itineraryApi.getWysiwygDocument(id),
  uploadImage: (id, file, dayNumber, caption, slotIndex) => itineraryApi.uploadImage(id, file, dayNumber, caption, slotIndex),
  removeImage: (id, imageId) => itineraryApi.removeImage(id, imageId),
  updatePdfContent: (id, payload) => itineraryApi.updatePdfContent(id, payload),
  regenerateDefaultBody: (id, level) => itineraryApi.regenerateDefaultBody(id, level === 'office' ? 'full' : level),
  aiRephraseBodyStream: (id, bodyHtml, level, tone, onChunk) => itineraryApi.aiRephraseBodyStream(id, bodyHtml, level, tone, onChunk),
  aiFillDayGaps: (id, request) => itineraryApi.aiFillDayGaps(id, request),
  getRouteMapPrompt: (id) => itineraryApi.getRouteMapPrompt(id),
  generateRouteMap: (id, prompt) => itineraryApi.generateRouteMap(id, prompt),
  downloadPdf: (id, live, filename) => itineraryApi.downloadPdf(id, live, filename),
};

const NOOP = () => {};

// ── Cover photo upload ──────────────────────────────────────────────────────
// The upload endpoints reject files over their size cap. A cover photo is usually a full-resolution camera photo,
// so it is the image most likely to exceed it — and the failure used to show only a bare "Upload failed". Big
// photos are therefore shrunk in the browser first (the cover is printed at A4 size, 3000px on the long side is
// more than enough). Small files, non-photos (SVG/GIF) and anything the browser can't decode are sent untouched.
const COVER_SHRINK_ABOVE_BYTES = 3 * 1024 * 1024;
const COVER_MAX_EDGE_PX = 3000;

async function prepareCoverFile(file: File): Promise<File> {
  try {
    if (file.size <= COVER_SHRINK_ABOVE_BYTES) return file;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, COVER_MAX_EDGE_PX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/**
 * Same authoring experience as the booking "Edit PDF" page (cover editor +
 * rich-text body + live paginated preview), but wired to the itinerary
 * directly so the office can build out the document before a booking exists.
 * Embedded inline as a tab (no back-link/top-bar chrome), matching how
 * BookingPdfEditor is embedded in the booking detail page.
 *
 * Layout: two equal-height columns — the CKEditor source on the left, the
 * live page preview (cover page merged right into it, editable in place) on
 * the right. Scrolling either panel scrolls the other in sync.
 */
export function ItineraryPdfEditor({
  itineraryId,
  initialDetailLevel,
  api = itineraryPdfEditorApi,
  readOnly = false,
}: {
  /** The record's id — an itinerary id by default, a booking id when `api` is the booking adapter. */
  itineraryId: string;
  /** Which endpoints to use. Omit for the itinerary's (the original behaviour). */
  api?: PdfEditorApi;
  /**
   * View / download only (e.g. a confirmed, locked booking): the editing controls are hidden and edits are
   * ignored; the live preview and Download PDF still work.
   */
  readOnly?: boolean;
  /**
   * When set (e.g. by the booking's Itinerary tab → "Edit Client Itinerary"), the
   * editor opens with a fresh Descriptive / Client Itinerary body already built from the
   * itinerary — exactly what Regenerate from Itinerary → Descriptive/Client Itinerary
   * does — instead of the last saved body. Nothing is saved until the user
   * clicks Save. Omit to open the saved document as-is.
   */
  initialDetailLevel?: 'full' | 'short';
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: api.documentQueryKey(itineraryId),
    queryFn: () => api.getDocument(itineraryId),
  });

  const [coverTitle, setCoverTitle] = useState('');
  const [coverSubtitle, setCoverSubtitle] = useState('');
  const [proposalFor, setProposalFor] = useState('');
  const [proposalValidity, setProposalValidity] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [dirty, setDirty] = useState(false);
  const [coverTransform, setCoverTransform] = useState<CoverImageTransform>(DEFAULT_COVER_TRANSFORM);
  // How many gallery slots are currently shown in the "Images" panel below
  // (0-GALLERY_MAX_COUNT) — seeded from whatever gallery images already
  // exist on load (the highest slot number actually uploaded), so
  // re-opening the editor shows the same slots the office set up last time
  // instead of resetting to zero. There's no separate persisted "count"
  // field for this — see the effect below.
  // The "Number of images" dropdown only controls these EXTRA gallery
  // banners. The built-in section photos (SECTION_PHOTO_SLOTS) are always
  // listed in the panel, so their slot count is a constant.
  const [galleryCount, setGalleryCount] = useState(0);
  const sectionCount = SECTION_PHOTO_COUNT;

  // ── Extra-image placement (galleryPagePlanner) ───────────────────────────
  // Placement needs a real pagination pass, so it is async. `bodyHtmlRef`
  // always holds the latest body; if the office types while the planner is
  // running, the plan is re-run on the newer text instead of overwriting it.
  const bodyHtmlRef = useRef('');
  bodyHtmlRef.current = bodyHtml;
  const placeRunRef = useRef(0);
  const [placingGallery, setPlacingGallery] = useState(false);

  // Trip Overview gap photos (overviewGapPlanner): when the Trip Overview table ends on a page with a big gap at the
  // foot, the two Trip Highlights photos are added there. Needs a pagination pass, so it runs after the body has been
  // set; if the text changed in the meantime the result is dropped rather than overwriting what was typed.
  const applyOverviewGap = async (html: string) => {
    try {
      // The planner only decides where the frame goes; the "Click to upload image" placeholder (or the uploaded
      // picture) is put into it by the same function that fills every other section photo.
      const planned = applySectionPhotosToHtml(await planOverviewGapImages(html), data?.images ?? [], SECTION_PHOTO_COUNT);
      if (planned !== html && bodyHtmlRef.current === html) {
        setBodyHtml(planned);
        bodyHtmlRef.current = planned;
        setDirty(true);
      }
    } catch {
      /* the body simply stays without the frame */
    }
  };

  // Day by Day gap fill (dayGapFiller): when a day leaves empty space at the foot of its page (the next day did not
  // fit and moved on), the AI continues that day's text to fill it. Needs a pagination pass and an AI call, so it is
  // async and runs after the body has been set (Regenerate / Generate with AI) or from the "Fill page gaps" button.
  // If the text changed in the meantime the result is dropped rather than overwriting what was typed.
  const [fillingDayGaps, setFillingDayGaps] = useState(false);
  const applyDayGapFill = async (opts: { manual?: boolean } = {}) => {
    const fill = api.aiFillDayGaps;
    if (!fill || readOnly) return;
    const base = bodyHtmlRef.current;
    if (!base.includes('chn-dd')) {
      if (opts.manual) toast({ title: 'No Day by Day section to fill' });
      return;
    }
    setFillingDayGaps(true);
    let requestFailed = false;
    try {
      const result = await planDayGapFill(base, async (days) => {
        try {
          return await fill(itineraryId, { title: data?.itinerary.title ?? '', days });
        } catch (err) {
          requestFailed = true;
          throw err;
        }
      });
      if (bodyHtmlRef.current !== base) {
        if (opts.manual) toast({ title: 'Page gaps not filled', description: 'The text changed while filling — try again.', variant: 'destructive' });
        return;
      }
      if (result.html !== base) {
        setBodyHtml(result.html);
        bodyHtmlRef.current = result.html;
        setDirty(true);
      }
      if (opts.manual) {
        if (requestFailed) toast({ title: 'Could not write the extra text', description: 'The AI request failed.', variant: 'destructive' });
        else if (result.filled.length) toast({ title: `Filled ${result.filled.length} page gap${result.filled.length === 1 ? '' : 's'} (Day ${result.filled.join(', ')})` });
        else if (result.gaps) toast({ title: 'No extra text could be added', description: 'The AI returned nothing usable for the empty space.' });
        else toast({ title: 'No page gaps to fill' });
      }
    } catch {
      /* the body simply stays as it is */
    } finally {
      setFillingDayGaps(false);
    }
  };

  /** Everything that tidies the empty space of a freshly built body: the Trip Overview photo frame, then the Day by Day gaps. */
  const applyPageGaps = async (html: string) => {
    await applyOverviewGap(html);
    await applyDayGapFill();
  };

  const replanGallery = async (images: ItineraryPdfImage[], count: number, baseOverride?: string) => {
    const run = ++placeRunRef.current;
    const gallery = images
      .filter((img) => img.dayNumber === 0 && img.sortOrder >= 1 && img.sortOrder <= count)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    // Nothing to place: just clear any extra-image figures.
    if (!gallery.length) {
      setBodyHtml((prev) => stripGalleryFigures(prev));
      setDirty(true);
      setPlacingGallery(false);
      return;
    }

    setPlacingGallery(true);
    try {
      let base = baseOverride ?? bodyHtmlRef.current;
      let result = await planGalleryPlacement(
        base,
        gallery.map((img) => ({ sortOrder: img.sortOrder, imageUrl: img.imageUrl, caption: img.caption })),
      );
      // Text changed while planning? Plan again on the new text (max 3 tries)
      // so nothing typed in the meantime is lost.
      for (let tries = 0; tries < 3 && run === placeRunRef.current && bodyHtmlRef.current !== base; tries++) {
        base = bodyHtmlRef.current;
        result = await planGalleryPlacement(
          base,
          gallery.map((img) => ({ sortOrder: img.sortOrder, imageUrl: img.imageUrl, caption: img.caption })),
        );
      }
      if (run !== placeRunRef.current) return; // a newer request took over
      if (bodyHtmlRef.current !== base) {
        toast({ title: 'Extra images not placed', description: 'The text changed while placing — change the image count again.', variant: 'destructive' });
        return;
      }
      setBodyHtml(result.html);
      bodyHtmlRef.current = result.html;
      setDirty(true);
      void applyOverviewGap(result.html);
      if (result.unplaced.length) {
        toast({
          title: 'Some extra images could not be placed',
          description: `Not enough suitable image-less pages for image ${result.unplaced.join(', ')}.`,
          variant: 'destructive',
        });
      }
    } catch {
      if (run === placeRunRef.current) {
        toast({ title: 'Could not place extra images', variant: 'destructive' });
      }
    } finally {
      if (run === placeRunRef.current) setPlacingGallery(false);
    }
  };
  // Tone applied by "Generate with AI" — the office picks this from the
  // dropdown before firing Descriptive Itinerary / Client Itinerary; sent through on
  // every aiRephraseBody call so the model replies using that tone only.
  const [aiTone, setAiTone] = useState<AiTone>(DEFAULT_AI_TONE);
  // Which body variant "Regenerate from Itinerary" assembles is chosen per
  // click from that button's dropdown (Descriptive Itinerary / Client Itinerary — see the
  // action bar below) rather than a separate persistent selector, since
  // there's nothing to persist: once generated, the result is just
  // ordinary editable body HTML like any other edit.

  // Seed local editor state once, when the document first loads. Whether
  // the weather graphic is present depends on detail level and is decided
  // at generation time (see the regenerate/AI-rephrase mutations below), so
  // it's never forced on here — that would re-add it to a Client Itinerary
  // document that intentionally has none.
  useEffect(() => {
    if (!data) return;
    setCoverTitle(data.coverTitle);
    setCoverSubtitle(data.coverSubtitle);
    setProposalFor(data.proposalFor ?? '');
    setProposalValidity(data.proposalValidity ?? '');

    // Seed the extra-banner count from whatever's already on the itinerary
    // (highest gallery slot actually uploaded) rather than always starting
    // at 0 — see galleryCount's doc comment above.
    const highestGallerySlot = data.images.reduce(
      (max, img) => (img.dayNumber === 0 && img.sortOrder > max ? img.sortOrder : max),
      0,
    );
    setGalleryCount(Math.min(highestGallerySlot, GALLERY_MAX_COUNT));
    const initialHtml = applySectionPhotosToHtml(
      upgradeGalleryPhotoFigures(upgradeDayPhotoFigures(stripDayPhotoPlaceholderFigures(stripRemovedSectionPhotos(stripWeatherInformationSection(markServicesExcludedTitle(data.bodyHtml)))))),
      data.images,
      SECTION_PHOTO_COUNT,
    );
    setBodyHtml(initialHtml);
    bodyHtmlRef.current = initialHtml;
    // Saved bodies that still hold the old two built-in photos under the Trip Overview — or never got the upload
    // frame — are re-planned once on open (only marks the document unsaved when something actually changes).
    if (hasLegacyOverviewGap(initialHtml) || !hasOverviewGap(initialHtml)) {
      void applyOverviewGap(initialHtml);
    }
    // Documents saved with the OLD heading-based placement are re-arranged
    // with the page-aware layout once on open (marks the document unsaved).
    if (hasLegacyGalleryFigures(initialHtml)) {
      void replanGallery(data.images, Math.min(highestGallerySlot, GALLERY_MAX_COUNT), initialHtml);
    }
  }, [data?.itinerary.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const coverImage = data?.images.find((i) => i.dayNumber === null) ?? null;
  // Gallery images currently on the itinerary (may include slots beyond
  // galleryCount briefly, e.g. right before handleGalleryCountChange's
  // cleanup mutations resolve) — sorted by slot number for display.
  const galleryImages = (data?.images ?? [])
    .filter((i) => i.dayNumber === 0)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  // Custom header/cover logos (slot 1 = left, 2 = right) — undefined = built-in.
  const logoImages = (data?.images ?? []).filter((i) => i.dayNumber === LOGO_BUCKET);
  const leftLogo = logoImages.find((i) => i.sortOrder === 1) ?? null;
  const rightLogo = logoImages.find((i) => i.sortOrder === 2) ?? null;
  // Uploaded photos for the built-in section slots (slots 1..8).
  const sectionImages = (data?.images ?? [])
    .filter((i) => i.dayNumber === SECTION_PHOTO_BUCKET)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  // Section photos the office hid on purpose (upload kept) — drives the Hide / Show toggle in the Images panel.
  const hiddenSectionSlots = useMemo(() => hiddenSectionSlotsOf(bodyHtml), [bodyHtml]);

  // Cover photo zoom/pan framing is a client-side preview aid (the real
  // cover is rendered server-side separately — see ItineraryCoverPreview's
  // doc comment), so it's kept per-image in localStorage rather than sent
  // to the API. Reset to a fresh frame whenever the underlying image changes.
  useEffect(() => {
    if (!coverImage) {
      setCoverTransform(DEFAULT_COVER_TRANSFORM);
      return;
    }
    const key = `itinerary-cover-transform:${coverImage.id}`;
    try {
      const saved = window.localStorage.getItem(key);
      setCoverTransform(saved ? JSON.parse(saved) : DEFAULT_COVER_TRANSFORM);
    } catch {
      setCoverTransform(DEFAULT_COVER_TRANSFORM);
    }
  }, [coverImage?.id]);

  const handleChangeCoverTransform = (t: CoverImageTransform) => {
    setCoverTransform(t);
    if (coverImage) {
      try {
        window.localStorage.setItem(`itinerary-cover-transform:${coverImage.id}`, JSON.stringify(t));
      } catch {
        // localStorage unavailable — framing just won't persist across reloads.
      }
    }
  };

  const invalidate = () => queryClient.invalidateQueries({ queryKey: api.documentQueryKey(itineraryId) });

  const uploadCoverMutation = useMutation({
    mutationFn: async (file: File) => api.uploadImage(itineraryId, await prepareCoverFile(file), null),
    onSuccess: invalidate,
    // Show the server's reason (e.g. "File too large") instead of a bare "Upload failed".
    onError: (err: unknown) =>
      toast({
        title: 'Upload failed',
        description: err instanceof Error && err.message ? err.message : undefined,
        variant: 'destructive',
      }),
  });

  const removeCoverMutation = useMutation({
    mutationFn: (imageId: string) => api.removeImage(itineraryId, imageId),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Remove failed', variant: 'destructive' }),
  });

  // ── Gallery images ──────────────────────────────────────────────────────
  // Uploading into a slot always rebuilds the WHOLE gallery section (see
  // replanGallery()'s doc comment) rather than swapping just that
  // one figure's src in place — a newly-filled slot can shift where every
  // other slot's figure lands once there's one more image to spread across
  // the document.
  const galleryImageMutation = useMutation({
    mutationFn: ({ file, slotIndex }: { file: File; slotIndex: number }) =>
      api.uploadImage(itineraryId, file, 0, undefined, slotIndex),
    onSuccess: ({ images }) => {
      invalidate();
      void replanGallery(images, galleryCount);
      toast({ title: 'Gallery image updated' });
    },
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });

  // Fire-and-forget-ish delete used both when the office removes a single
  // slot's image and when lowering the "Number of images" count drops slots
  // off the end — deliberately does NOT touch bodyHtml itself in onSuccess
  // (unlike galleryImageMutation above), since by the time this resolves
  // `galleryCount` may already have moved on to a newer value than when the
  // delete was fired; the caller updates bodyHtml synchronously, up front,
  // from state it already has in hand instead of waiting on this.
  const deleteGalleryImageMutation = useMutation({
    mutationFn: (imageId: string) => api.removeImage(itineraryId, imageId),
    onSuccess: () => invalidate(),
    onError: () => toast({ title: 'Remove failed', variant: 'destructive' }),
  });

  // Header/cover logos. Unlike the body images above these never touch
  // bodyHtml (the logos are drawn by the preview's page header and the cover,
  // and by the PDF renderer, straight from the saved image rows), so there's
  // nothing to mark unsaved — the upload/remove is applied immediately, same
  // as the cover photo.
  const logoMutation = useMutation({
    mutationFn: ({ file, slot }: { file: File; slot: number }) =>
      api.uploadImage(itineraryId, file, LOGO_BUCKET, undefined, slot),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });
  const removeLogoMutation = useMutation({
    mutationFn: (imageId: string) => api.removeImage(itineraryId, imageId),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Remove failed', variant: 'destructive' }),
  });

  // Section photo upload (slots 1..8) — fills that one photo frame in place (and un-hides it);
  // nothing else in the body is touched or moved.
  const sectionImageMutation = useMutation({
    mutationFn: ({ file, slot }: { file: File; slot: number }) =>
      api.uploadImage(itineraryId, file, SECTION_PHOTO_BUCKET, undefined, slot),
    onSuccess: ({ images }, { slot }) => {
      invalidate();
      setBodyHtml((prev) => applySectionPhotosToHtml(prev, images, sectionCount, { showSlot: slot }));
      setDirty(true);
      toast({ title: 'Section image updated' });
    },
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });

  // Per-day photo (dayNumber > 0) — replaced from the click-to-change dialog.
  const dayImageMutation = useMutation({
    mutationFn: ({ file, day }: { file: File; day: number }) => api.uploadImage(itineraryId, file, day),
    onSuccess: ({ image }, { day }) => {
      invalidate();
      setBodyHtml((prev) => applyDayPhotoToHtml(prev, day, image.imageUrl));
      setDirty(true);
      toast({ title: `Day ${day} photo updated` });
    },
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });

  // Click-an-image-to-change: the photo that was clicked (dialog open when
  // set), the zone it was clicked in, and a hidden file input the dialog's
  // "Change image" button opens.
  const [clickedPhoto, setClickedPhoto] = useState<{ target: ClickedPhotoTarget; src: string } | null>(null);
  const changeInputRef = useRef<HTMLInputElement>(null);
  const changeTargetRef = useRef<ClickedPhotoTarget | null>(null);

  const handleImageZoneClick = (e: ReactMouseEvent<HTMLElement>) => {
    if (readOnly) return;
    const el = e.target as HTMLElement | null;
    if (!el || el.tagName !== 'IMG') return;
    const img = el as HTMLImageElement;
    const target = identifyClickedPhoto(img, e.currentTarget, data?.images ?? []);
    if (!target) return;
    setClickedPhoto({ target, src: img.currentSrc || img.src });
  };

  // ── Trip Summary route map: "Generate with new prompt" ───────────────────
  // The dialog shows the prompt behind the current map (what the AI reads to work out the route), lets the office edit
  // it and redraws the map from it. The result goes into the body like any other edit (marked unsaved until Save).
  // `lastRoutePromptRef` remembers the last prompt used in this session so re-opening shows it; "Regenerate from
  // Itinerary" rebuilds the map from the plan, so it clears that memory.
  const [routePrompt, setRoutePrompt] = useState<{ text: string; loading: boolean; generating: boolean; error: string } | null>(null);
  const lastRoutePromptRef = useRef<string | null>(null);
  const routePromptRunRef = useRef(0);
  const canGenerateRouteMap = !!api.getRouteMapPrompt && !!api.generateRouteMap;

  const loadDefaultRoutePrompt = async () => {
    const getPrompt = api.getRouteMapPrompt;
    if (!getPrompt) return;
    const run = ++routePromptRunRef.current;
    setRoutePrompt({ text: '', loading: true, generating: false, error: '' });
    try {
      const text = await getPrompt(itineraryId);
      if (run !== routePromptRunRef.current) return;
      setRoutePrompt({ text, loading: false, generating: false, error: '' });
    } catch {
      if (run !== routePromptRunRef.current) return;
      setRoutePrompt({ text: '', loading: false, generating: false, error: 'Could not load the current prompt. You can still write one.' });
    }
  };

  const openRoutePromptDialog = () => {
    if (lastRoutePromptRef.current !== null) {
      routePromptRunRef.current += 1;
      setRoutePrompt({ text: lastRoutePromptRef.current, loading: false, generating: false, error: '' });
      return;
    }
    void loadDefaultRoutePrompt();
  };

  const closeRoutePromptDialog = () => {
    routePromptRunRef.current += 1; // drops any in-flight prompt load
    setRoutePrompt(null);
  };

  const handleGenerateRouteMap = async () => {
    const generate = api.generateRouteMap;
    if (!generate || !routePrompt || routePrompt.generating || routePrompt.loading) return;
    const text = routePrompt.text.trim();
    if (!text) {
      setRoutePrompt({ ...routePrompt, error: 'Write a prompt first.' });
      return;
    }
    const run = ++routePromptRunRef.current;
    setRoutePrompt({ ...routePrompt, generating: true, error: '' });
    try {
      const src = await generate(itineraryId, text);
      if (run !== routePromptRunRef.current) return; // dialog closed meanwhile
      const next = applyRouteMapToHtml(bodyHtmlRef.current, src);
      if (next === bodyHtmlRef.current) {
        setRoutePrompt((prev) => (prev ? { ...prev, generating: false, error: 'The Trip Summary picture was not found in the document.' } : prev));
        return;
      }
      setBodyHtml(next);
      bodyHtmlRef.current = next;
      setDirty(true);
      lastRoutePromptRef.current = text;
      // A picture uploaded into this slot would be put back on the next load, so the new map replaces it.
      const uploaded = sectionImages.find((i) => i.sortOrder === ROUTE_MAP_SLOT);
      if (uploaded) deleteGalleryImageMutation.mutate(uploaded.id);
      setRoutePrompt(null);
      toast({ title: 'New route map generated', description: 'Click Save to keep it.' });
    } catch (err) {
      if (run !== routePromptRunRef.current) return;
      const message = (err as AxiosError<{ message?: string | string[] }>)?.response?.data?.message;
      const reason = Array.isArray(message) ? message.join(' ') : message;
      setRoutePrompt((prev) => (prev ? { ...prev, generating: false, error: reason || 'Could not generate the route map. Please try again.' } : prev));
    }
  };

  const handleChangePhotoFile = (e: ReactChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = changeTargetRef.current;
    e.target.value = '';
    changeTargetRef.current = null;
    if (!file || !target) return;
    if (target.kind === 'section') sectionImageMutation.mutate({ file, slot: target.slot });
    else if (target.kind === 'gallery') galleryImageMutation.mutate({ file, slotIndex: target.slot });
    else dayImageMutation.mutate({ file, day: target.day });
  };

  /** Hide / show one section photo (the upload is kept) — hidden = the PDF shows nothing there and the text reflows. */
  const handleSetSectionHidden = (slot: number, hide: boolean) => {
    setBodyHtml((prev) => setSectionPhotoHiddenInHtml(prev, slot, hide));
    setDirty(true);
  };

  /** "Add highlight" — text typed in the dialog (null = dialog closed). */
  const [highlightDraft, setHighlightDraft] = useState<string | null>(null);
  const canAddHighlight = useMemo(() => hasTripHighlightsGrid(bodyHtml), [bodyHtml]);

  const handleAddHighlight = () => {
    const text = (highlightDraft ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const next = addTripHighlightToHtml(bodyHtmlRef.current, text);
    if (next === bodyHtmlRef.current) {
      toast({ title: 'Could not add the highlight', description: 'There is no Trip Highlights list in this document.', variant: 'destructive' });
      return;
    }
    setBodyHtml(next);
    bodyHtmlRef.current = next;
    setDirty(true);
    setHighlightDraft(null);
    toast({ title: 'Highlight added' });
  };

  /** Per-slot "remove" on a filled section tile — deletes the upload; the frame is hidden and the text reflows. */
  const handleRemoveSectionSlot = (image: ItineraryPdfImage) => {
    const remaining = sectionImages.filter((img) => img.id !== image.id);
    setBodyHtml((prev) => applySectionPhotosToHtml(prev, remaining, sectionCount));
    setDirty(true);
    deleteGalleryImageMutation.mutate(image.id);
  };

  /** Per-slot "remove" button on a filled GallerySlotTile. */
  const handleRemoveGallerySlot = (image: ItineraryPdfImage) => {
    const remaining = galleryImages.filter((img) => img.id !== image.id);
    void replanGallery(remaining, galleryCount);
    deleteGalleryImageMutation.mutate(image.id);
  };

  /**
   * "Number of images" dropdown in GalleryImagesPanel. Raising the count
   * just reveals more empty slots — nothing to upload yet, nothing to
   * re-plan. Lowering it also deletes the now-out-of-range slot images
   * server-side (not just visually), so they don't quietly reappear if the
   * count is raised again later, and re-plans the remaining images.
   */
  const handleGalleryCountChange = (nextCount: number) => {
    const toRemove = galleryImages.filter((img) => img.sortOrder > nextCount);
    const toKeep = galleryImages.filter((img) => img.sortOrder <= nextCount);
    setGalleryCount(nextCount);
    // Raising the count only reveals empty slots (a slot's layout depends on
    // its own number, not on the total), so only re-plan when slots are dropped.
    if (toRemove.length) void replanGallery(toKeep, nextCount);
    toRemove.forEach((img) => deleteGalleryImageMutation.mutate(img.id));
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      api.updatePdfContent(itineraryId, { coverTitle, coverSubtitle, proposalFor, proposalValidity, pdfBodyHtml: bodyHtml }),
    onSuccess: () => {
      setDirty(false);
      toast({ title: 'PDF saved' });
      queryClient.invalidateQueries({ queryKey: api.savedQueryKey(itineraryId) });
    },
    onError: () => toast({ title: 'Save failed', variant: 'destructive' }),
  });

  const regenerateMutation = useMutation({
    mutationFn: (level: 'full' | 'short' | 'office') => api.regenerateDefaultBody(itineraryId, level),
    onSuccess: (html, level) => {
      lastRoutePromptRef.current = null; // the map is rebuilt from the plan — the "existing prompt" is the default again
      const nextHtml = applySectionPhotosToHtml(level === 'full' ? withDefaultWeatherImage(html) : html, sectionImages, sectionCount);
      setBodyHtml(nextHtml);
      bodyHtmlRef.current = nextHtml;
      setDirty(true);
      void applyPageGaps(nextHtml);
      const versionName = level === 'short' ? 'Client Itinerary' : level === 'office' ? 'Office Itinerary' : 'Descriptive Itinerary';
      toast({ title: readOnly ? `Showing the ${versionName}` : `Body regenerated from itinerary (${versionName})` });
    },
    onError: () => toast({ title: 'Regenerate failed', variant: 'destructive' }),
  });

  // "Generate with AI" — rephrases everything in the current body EXCEPT
  // the ITINERARY and ACCOMMODATION sections via the office's own ChatGPT
  // key (Settings → AI Integration). Triggered straight from the dropdown
  // below — clicking "Descriptive Itinerary" or "Client Itinerary" fires this immediately
  // with that level, no separate selector + button click. Operates on
  // whatever's currently in the editor (bodyHtml), same as a manual edit —
  // nothing is auto-saved, the office still clicks "Save" to persist it.
  //
  // Streamed via SSE (aiRephraseBodyStream) rather than one blocking
  // request: a rephrase routinely takes 20-30s, and with a plain request
  // the person just watched a spinner the whole time with zero feedback
  // that anything was actually happening. aiStreamText accumulates the raw
  // token stream as it arrives purely so the action bar can show a live
  // "AI is writing…" readout — it's NOT valid partial HTML (a chunk can
  // land mid-tag) and is never written into bodyHtml/the CKEditor document.
  // The editor is only ever updated once, in onSuccess, with the final
  // fully-reassembled HTML the stream resolves with — identical to what the
  // old non-streaming call used to return in one shot.
  const [aiStreamText, setAiStreamText] = useState('');
  // Auto-scrolls the "AI is writing…" readout below to its own bottom as
  // aiStreamText grows, so the office can watch it write without having to
  // manually scroll the little box themselves. Only that box scrolls —
  // nothing else on the page is touched.
  const aiStreamRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = aiStreamRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [aiStreamText]);

  const aiRephraseMutation = useMutation({
    mutationFn: (level: 'full' | 'short') => {
      setAiStreamText('');
      return api.aiRephraseBodyStream(itineraryId, bodyHtml, level, aiTone, (delta) => {
        setAiStreamText((prev) => prev + delta);
      });
    },
    onSuccess: (rawHtml, level) => {
      const html = markServicesExcludedTitle(rawHtml);
      const nextHtml = applySectionPhotosToHtml(level === 'full' ? withDefaultWeatherImage(html) : html, sectionImages, sectionCount);
      setBodyHtml(nextHtml);
      bodyHtmlRef.current = nextHtml;
      setDirty(true);
      void applyPageGaps(nextHtml);
      setAiStreamText('');
      const toneLabel = AI_TONE_OPTIONS.find((t) => t.value === aiTone)?.label ?? aiTone;
      toast({ title: `Content rewritten with AI (${level === 'short' ? 'Client Itinerary' : 'Descriptive Itinerary'} · ${toneLabel})` });
    },
    onError: (err) => {
      setAiStreamText('');
      const message =
        (err as AxiosError<{ message?: string }>)?.response?.data?.message ||
        (err instanceof Error ? err.message : undefined) ||
        'AI generation failed';
      toast({ title: 'Generate with AI failed', description: message, variant: 'destructive' });
    },
  });

  const downloadMutation = useMutation({
    // Send the *current* React state — not whatever's persisted — so the
    // downloaded PDF always matches what's on screen in the live preview
    // to the right, save or no save. See itineraryApi.downloadPdf's doc
    // comment for why this used to drift.
    mutationFn: () =>
      api.downloadPdf(
        itineraryId,
        { coverTitle, coverSubtitle, proposalFor, proposalValidity, pdfBodyHtml: bodyHtml },
        `${data?.itinerary.title ?? itineraryId}-itinerary.pdf`,
      ),
    onError: () => toast({ title: 'Download failed', variant: 'destructive' }),
  });

  // Safety net: if the document comes back with no body content at all (e.g.
  // the editor has never been opened for this itinerary), pull it from the
  // live itinerary automatically instead of leaving the editor blank.
  // Defaults to Descriptive Itinerary — same as the old persistent selector's default.
  useEffect(() => {
    if (data && !data.bodyHtml && !regenerateMutation.isPending) {
      regenerateMutation.mutate(initialDetailLevel ?? 'full');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.itinerary.id, data?.bodyHtml]);

  // Opened with ?detail=full|short (see initialDetailLevel above): build that
  // version once on load. Skipped when the document is empty, since the
  // safety net above already builds it (at the same level) in that case.
  const initialDetailApplied = useRef(false);
  useEffect(() => {
    if (!initialDetailLevel || !data || !data.bodyHtml || initialDetailApplied.current) return;
    initialDetailApplied.current = true;
    regenerateMutation.mutate(initialDetailLevel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.itinerary.id, initialDetailLevel]);

  // ── Synced scrolling between the CKEditor content panel and the live
  // preview panel — see the SYNC_BLOCK_SELECTOR doc comment near the top of
  // this file for why this anchors on matching content blocks rather than
  // a plain scroll-height ratio. A guard flag stops the two scroll
  // listeners from bouncing off each other; a rAF-batched "pending" flag
  // per panel keeps the (DOM-measuring) sync work to once per frame no
  // matter how many raw scroll events a trackpad/wheel fires in between.
  const editorScrollRef = useRef<HTMLDivElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const syncingFrom = useRef<'editor' | 'preview' | null>(null);
  // Set while PagedPdfPreview is mid-rebuild (its debounced Paged.js re-run
  // after every edit). During that window it briefly clears and re-populates
  // its DOM, which collapses the preview panel's scrollHeight and makes the
  // browser force previewEl.scrollTop back to 0 — a purely mechanical side
  // effect, not the user scrolling. Without this guard, onPreviewScroll below
  // treated that as "the user scrolled the preview to the top" and mirrored
  // it onto the editor, which is exactly what was yanking the editor back to
  // the top every time typing paused long enough for the debounce to fire.
  const previewRepaginating = useRef(false);

  useEffect(() => {
    const editorEl = editorScrollRef.current;
    const previewEl = previewScrollRef.current;
    if (!editorEl || !previewEl) return;

    let editorSyncPending = false;
    let previewSyncPending = false;

    const onEditorScroll = () => {
      if (syncingFrom.current === 'preview' || editorSyncPending) return;
      editorSyncPending = true;
      requestAnimationFrame(() => {
        editorSyncPending = false;
        // The guard can have flipped to 'preview' while this frame was
        // pending (a preview-driven sync started after this was
        // scheduled) — re-check rather than trusting the state from when
        // it was scheduled.
        if (syncingFrom.current === 'preview') return;
        syncingFrom.current = 'editor';
        syncScrollByContent(editorEl, getEditorSyncBlocks(editorEl), previewEl, getPreviewSyncBlocks(previewEl));
        requestAnimationFrame(() => { syncingFrom.current = null; });
      });
    };

    const onPreviewScroll = () => {
      if (syncingFrom.current === 'editor' || previewSyncPending) return;
      // Paged.js is mid-rebuild — any scrollTop change on the preview right
      // now is the DOM-clear side effect described above, not a real user
      // scroll. Don't forward it to the editor.
      if (previewRepaginating.current) return;
      previewSyncPending = true;
      requestAnimationFrame(() => {
        previewSyncPending = false;
        if (syncingFrom.current === 'editor' || previewRepaginating.current) return;
        syncingFrom.current = 'preview';
        syncScrollByContent(previewEl, getPreviewSyncBlocks(previewEl), editorEl, getEditorSyncBlocks(editorEl));
        requestAnimationFrame(() => { syncingFrom.current = null; });
      });
    };

    editorEl.addEventListener('scroll', onEditorScroll, { passive: true });
    previewEl.addEventListener('scroll', onPreviewScroll, { passive: true });
    return () => {
      editorEl.removeEventListener('scroll', onEditorScroll);
      previewEl.removeEventListener('scroll', onPreviewScroll);
    };
  }, [isLoading]);

  // Called by PagedPdfPreview around each debounced Paged.js rebuild. While
  // active, onPreviewScroll above ignores the preview's scroll events. Once
  // the rebuild settles, the preview's scrollTop may be sitting wherever the
  // DOM-clear side effect left it (typically 0) rather than where it should
  // be for the editor's current position — re-derive it from the editor
  // (same content-anchored sync as onEditorScroll above) so the two panels
  // stay in sync instead of the preview visibly snapping to the top after
  // every pause.
  const handlePreviewRepaginatingChange = (active: boolean) => {
    previewRepaginating.current = active;
    if (active) return;
    const editorEl = editorScrollRef.current;
    const previewEl = previewScrollRef.current;
    if (!editorEl || !previewEl) return;
    // Give the just-finished repagination a frame to actually settle its
    // layout (Paged.js finishing its rebuild doesn't guarantee the browser
    // has committed layout for the new page boxes yet) before measuring
    // block positions off it.
    requestAnimationFrame(() => {
      syncingFrom.current = 'editor';
      syncScrollByContent(editorEl, getEditorSyncBlocks(editorEl), previewEl, getPreviewSyncBlocks(previewEl));
      requestAnimationFrame(() => { syncingFrom.current = null; });
    });
  };

  if (isLoading || !data) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Loading PDF editor…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Action bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-800">{readOnly ? 'PDF' : 'Edit PDF'}</span>
          {dirty && !readOnly && <span className="text-[10px] text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">Unsaved</span>}
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          {/* Every version (Descriptive / Client / Office) can be looked at by anyone who can open this page. In view-only mode
              this only changes what is shown and downloaded — nothing can be saved. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                disabled={regenerateMutation.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                title={readOnly ? 'Look at another version of this PDF (nothing is saved)' : 'Rebuild the body content from the live itinerary (discards manual edits)'}
              >
                {regenerateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                {readOnly ? 'View other versions' : 'Regenerate from Itinerary'}
                <ChevronDown className="w-3 h-3 opacity-60" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onClick={() => regenerateMutation.mutate('full')}
                disabled={regenerateMutation.isPending}
                className="cursor-pointer gap-2"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                <div className="flex flex-col">
                  <span className="text-xs font-medium">Descriptive Itinerary</span>
                  <span className="text-[11px] text-slate-400">Rebuild the full narrative document</span>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => regenerateMutation.mutate('short')}
                disabled={regenerateMutation.isPending}
                className="cursor-pointer gap-2"
              >
                <FileStack className="w-3.5 h-3.5 text-slate-500" />
                <div className="flex flex-col">
                  <span className="text-xs font-medium">Client Itinerary</span>
                  <span className="text-[11px] text-slate-400">Rebuild the bare-facts quotation format</span>
                </div>
              </DropdownMenuItem>
              {api.supportsOfficeItinerary && (
                <DropdownMenuItem
                  onClick={() => regenerateMutation.mutate('office')}
                  disabled={regenerateMutation.isPending}
                  className="cursor-pointer gap-2"
                >
                  <ClipboardList className="w-3.5 h-3.5 text-slate-500" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Office Itinerary</span>
                    <span className="text-[11px] text-slate-400">Internal: dates, room sharing &amp; pax flights</span>
                  </div>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {!readOnly && (<>
          <div className="h-4 w-px bg-slate-200 shrink-0" />
          <Select value={aiTone} onValueChange={(value) => setAiTone(value as AiTone)}>
            <SelectTrigger
              size="sm"
              className="h-[34px] text-xs border-violet-200 bg-violet-50/60 text-violet-700 hover:bg-violet-100 focus:ring-violet-300"
              title="Tone the AI should reply in for Generate with AI"
            >
              <SelectValue placeholder="Tone" />
            </SelectTrigger>
            <SelectContent align="end" className="max-h-72">
              {AI_TONE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value} className="cursor-pointer">
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">{option.label}</span>
                    <span className="text-[11px] text-slate-400">{option.description}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                disabled={aiRephraseMutation.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-violet-200 bg-violet-50 text-xs font-medium text-violet-700 hover:bg-violet-100 transition-colors disabled:opacity-50"
                title="Rephrase everything except the Itinerary and Accommodation sections using ChatGPT, in the selected tone"
              >
                {aiRephraseMutation.isPending
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : <Sparkles className="w-3.5 h-3.5" />}
                Generate with AI
                <ChevronDown className="w-3 h-3 opacity-60" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onClick={() => aiRephraseMutation.mutate('full')}
                disabled={aiRephraseMutation.isPending}
                className="cursor-pointer gap-2"
              >
                <FileText className="w-3.5 h-3.5 text-violet-500" />
                <div className="flex flex-col">
                  <span className="text-xs font-medium">Descriptive Itinerary</span>
                  <span className="text-[11px] text-slate-400">Rephrase, keep the same length</span>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => aiRephraseMutation.mutate('short')}
                disabled={aiRephraseMutation.isPending}
                className="cursor-pointer gap-2"
              >
                <FileStack className="w-3.5 h-3.5 text-violet-500" />
                <div className="flex flex-col">
                  <span className="text-xs font-medium">Client Itinerary</span>
                  <span className="text-[11px] text-slate-400">Rephrase and condense</span>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {api.aiFillDayGaps && (
            <button
              type="button"
              onClick={() => void applyDayGapFill({ manual: true })}
              disabled={fillingDayGaps || aiRephraseMutation.isPending || regenerateMutation.isPending}
              title="Where a day leaves empty space at the foot of its page, the AI adds text under it to fill it"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-violet-200 text-xs font-medium text-violet-700 hover:bg-violet-50 transition-colors disabled:opacity-50"
            >
              {fillingDayGaps ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Fill page gaps
            </button>
          )}
          {canAddHighlight && (
            <button
              type="button"
              onClick={() => setHighlightDraft('')}
              title="Add one more point to the Trip Highlights list"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add highlight
            </button>
          )}
          </>)}
          <button
            type="button"
            onClick={() => downloadMutation.mutate()}
            disabled={downloadMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            {downloadMutation.isPending
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : <Download className="w-3.5 h-3.5" />}
            Download PDF
          </button>
          {!readOnly && (
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
          >
            {saveMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save
          </button>
          )}
        </div>
      </div>

      {/* Live "AI is writing…" readout — only shown while a streamed
         Generate with AI call is in flight. Shows the raw token stream as
         it arrives purely for visible progress; the editor itself is only
         updated once, with the final parsed HTML, in onSuccess above. */}
      {aiRephraseMutation.isPending && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-4 py-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-violet-700">
            <Sparkles className="w-3.5 h-3.5" />
            AI is writing…
          </div>
          <p ref={aiStreamRef} className="text-[11px] leading-relaxed text-violet-900/70 max-h-24 overflow-y-auto whitespace-pre-wrap font-mono">
            {aiStreamText || 'Connecting…'}
          </p>
        </div>
      )}

      {/* Images — cover photo + the office-picked count of extra gallery
         images, placed on image-less pages (see the "Gallery images"
         doc comment above for the placement rules). */}
      {!readOnly && (<>
      {placingGallery && (
        <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Placing extra images…
        </div>
      )}
      {fillingDayGaps && (
        <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Filling empty space in the day-by-day pages…
        </div>
      )}
      <GalleryImagesPanel
        coverImage={coverImage}
        onUploadCover={(file) => uploadCoverMutation.mutate(file)}
        onRemoveCover={() => coverImage && removeCoverMutation.mutate(coverImage.id)}
        isCoverPending={uploadCoverMutation.isPending}
        galleryCount={galleryCount}
        onChangeGalleryCount={handleGalleryCountChange}
        galleryImages={galleryImages}
        onUploadGallerySlot={(slotIndex, file) => galleryImageMutation.mutate({ file, slotIndex })}
        onRemoveGallerySlot={handleRemoveGallerySlot}
        pendingSlotIndex={galleryImageMutation.isPending ? galleryImageMutation.variables?.slotIndex ?? null : null}
        sectionImages={sectionImages}
        onUploadSectionSlot={(slot, file) => sectionImageMutation.mutate({ file, slot })}
        onRemoveSectionSlot={handleRemoveSectionSlot}
        hiddenSectionSlots={hiddenSectionSlots}
        onSetSectionHidden={handleSetSectionHidden}
        pendingSectionSlot={sectionImageMutation.isPending ? sectionImageMutation.variables?.slot ?? null : null}
        logoImages={logoImages}
        onUploadLogo={(slot, file) => logoMutation.mutate({ file, slot })}
        onRemoveLogo={(image) => removeLogoMutation.mutate(image.id)}
        pendingLogoSlot={logoMutation.isPending ? logoMutation.variables?.slot ?? null : null}
      />
      </>)}

      {/* Click-an-image-to-change: pointer cursor on the replaceable photos,
         a hidden file input, and the "Change image / Keep same" dialog. */}
      <style>{`
        [data-img-zone] figure.chn-namaste-photo img,
        [data-img-zone] figure.chn-summary-photo-tall img,
        [data-img-zone] figure.chn-why-photo img,
        [data-img-zone] figure[data-gallery-photo] img,
        [data-img-zone] figure[data-day-photo] img { cursor: pointer; }
        [data-img-zone] figure.chn-namaste-photo img:hover,
        [data-img-zone] figure.chn-summary-photo-tall img:hover,
        [data-img-zone] figure.chn-why-photo img:hover,
        [data-img-zone] figure[data-gallery-photo] img:hover,
        [data-img-zone] figure[data-day-photo] img:hover { outline: 2px solid #f7941c; outline-offset: -2px; }
      `}</style>
      <input ref={changeInputRef} type="file" accept="image/*" className="hidden" onChange={handleChangePhotoFile} />
      {clickedPhoto && (() => {
        const { target, src } = clickedPhoto;
        const uploadedSectionImage =
          target.kind === 'section'
            ? sectionImages.find((i) => i.sortOrder === target.slot) ?? null
            : null;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onClick={() => setClickedPhoto(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Change image"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white shadow-xl p-5" onClick={(e) => e.stopPropagation()}>
              <p className="text-sm font-semibold text-slate-800">{target.label}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {target.kind === 'section' ? 'Change this image, hide it, or keep it the same?' : 'Change this image, or keep it the same?'}
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={target.label} className="mt-3 w-full h-40 object-contain bg-slate-50 rounded-lg border border-slate-200" />
              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    changeTargetRef.current = target;
                    setClickedPhoto(null);
                    changeInputRef.current?.click();
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#f7941c] px-3 py-2 text-sm font-medium text-white hover:opacity-90"
                >
                  <ImagePlus className="w-4 h-4" /> Change image
                </button>
                {target.kind === 'section' && (
                  <button
                    type="button"
                    onClick={() => {
                      setClickedPhoto(null);
                      handleSetSectionHidden(target.slot, true);
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <EyeOff className="w-4 h-4" /> Hide image
                  </button>
                )}
                {target.kind === 'section' && target.slot === ROUTE_MAP_SLOT && canGenerateRouteMap && (
                  <button
                    type="button"
                    onClick={() => {
                      setClickedPhoto(null);
                      openRoutePromptDialog();
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#f7941c] px-3 py-2 text-sm font-medium text-[#f7941c] hover:bg-orange-50"
                  >
                    <Sparkles className="w-4 h-4" /> Generate with new prompt
                  </button>
                )}
                {uploadedSectionImage && (
                  <button
                    type="button"
                    onClick={() => {
                      setClickedPhoto(null);
                      handleRemoveSectionSlot(uploadedSectionImage);
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="w-4 h-4" /> Remove image
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setClickedPhoto(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Keep same
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Trip Highlights — "Add highlight" dialog: the text is added to the end of the list in the same style as the others. */}
      {highlightDraft !== null && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setHighlightDraft(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Add a Trip Highlight"
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl p-5" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm font-semibold text-slate-800">Add a Trip Highlight</p>
            <p className="text-xs text-slate-500 mt-0.5">
              It is added at the end of the Trip Highlights list, in the same style as the others.
            </p>
            <input
              type="text"
              autoFocus
              value={highlightDraft}
              onChange={(e) => setHighlightDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); handleAddHighlight(); }
                else if (e.key === 'Escape') setHighlightDraft(null);
              }}
              maxLength={HIGHLIGHT_MAX_LENGTH}
              placeholder="e.g. Sunrise over the Annapurna range from Poon Hill"
              className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#f7941c]/40"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHighlightDraft(null)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddHighlight}
                disabled={!highlightDraft.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#f7941c] px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" /> Add
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Trip Summary route map — "Generate with new prompt" dialog: the existing prompt, editable, then Generate. */}
      {routePrompt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
          onClick={() => { if (!routePrompt.generating) closeRoutePromptDialog(); }}
          role="dialog"
          aria-modal="true"
          aria-label="Generate route map with a new prompt"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl p-5" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm font-semibold text-slate-800">Generate a new route map</p>
            <p className="text-xs text-slate-500 mt-0.5">
              This is what the AI reads to draw the Trip Summary route map. Edit it — change places or their order, remove days,
              or add instructions such as &ldquo;end the route at Lukla&rdquo; — then generate.
            </p>
            <div className="relative mt-3">
              <textarea
                value={routePrompt.text}
                onChange={(e) => setRoutePrompt((prev) => (prev ? { ...prev, text: e.target.value, error: '' } : prev))}
                disabled={routePrompt.loading || routePrompt.generating}
                rows={12}
                maxLength={14000}
                placeholder={routePrompt.loading ? 'Loading the current prompt…' : 'Describe the route, e.g. Kathmandu to Pokhara to Jomsom, back to Kathmandu'}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#f7941c]/40 disabled:bg-slate-50 disabled:text-slate-400"
              />
              {routePrompt.loading && <Loader2 className="absolute right-3 top-3 w-4 h-4 animate-spin text-slate-300" />}
            </div>
            {routePrompt.error && <p className="mt-2 text-xs text-red-600">{routePrompt.error}</p>}
            <p className="mt-2 text-[11px] text-slate-400">
              The new map replaces the current picture. It is kept only after you click Save.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => { lastRoutePromptRef.current = null; void loadDefaultRoutePrompt(); }}
                disabled={routePrompt.loading || routePrompt.generating}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs text-slate-500 hover:text-slate-800 disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset to original prompt
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={closeRoutePromptDialog}
                  disabled={routePrompt.generating}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleGenerateRouteMap()}
                  disabled={routePrompt.loading || routePrompt.generating || !routePrompt.text.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#f7941c] px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  {routePrompt.generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {routePrompt.generating ? 'Generating…' : 'Generate'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Body — editor and preview as two equal-height, scroll-synced columns.
         NOTE: each panel gets an explicit height directly (h-[70vh] on
         mobile, h-[calc(100vh-220px)] from lg up) rather than relying on
         the grid parent to stretch an implicit `auto` row to a shared
         height — CSS Grid doesn't reliably do that, and when it didn't the
         panels could collapse to ~0px tall, which is why nothing in the
         editor was clickable. Giving each column its own height sidesteps
         that entirely. */}
      <div className={`grid grid-cols-1 ${readOnly ? '' : 'lg:grid-cols-2'} gap-6`}>
        {/* CKEditor — the source you actually edit (hidden when read-only) */}
        {!readOnly && (
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white flex flex-col h-[70vh] lg:h-[calc(100vh-220px)]">
          <div className="px-4 py-3 border-b border-slate-100 shrink-0">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Document Content</span>
          </div>
          <div ref={editorScrollRef} data-img-zone onClickCapture={handleImageZoneClick} className="flex-1 min-h-0 overflow-auto">
            <RichTextEditor
              value={bodyHtml}
              onChange={(html) => { setBodyHtml(html); setDirty(true); }}
              disableImageInsert
            />
          </div>
        </div>
        )}

        {/* Live paginated preview — page 1 (cover, editable in place) + body */}
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100 flex flex-col h-[70vh] lg:h-[calc(100vh-220px)]">
          <div className="px-4 py-3 border-b border-slate-200 bg-white shrink-0">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Live Page Preview</span>
          </div>
          <div ref={previewScrollRef} data-img-zone onClickCapture={handleImageZoneClick} className="flex-1 min-h-0 overflow-auto">
            <PagedPdfPreview
              html={bodyHtml}
              onRepaginatingChange={handlePreviewRepaginatingChange}
              headerLogos={{ left: leftLogo?.imageUrl ?? null, right: rightLogo?.imageUrl ?? null }}
              coverPage={
                <ItineraryCoverPreview
                  imageUrl={coverImage?.imageUrl}
                  title={coverTitle}
                  subtitle={coverSubtitle}
                  dateLine={data.coverDateLine}
                  proposalFor={proposalFor}
                  onChangeProposalFor={readOnly ? NOOP : (v) => { setProposalFor(v); setDirty(true); }}
                  proposalFileName={data.itinerary.title}
                  proposalDate={data.proposalDate}
                  proposalValidity={proposalValidity}
                  onChangeProposalValidity={readOnly ? NOOP : (v) => { setProposalValidity(v); setDirty(true); }}
                  groupSize={data.groupSize}
                  onChangeTitle={readOnly ? NOOP : (v) => { setCoverTitle(v); setDirty(true); }}
                  onChangeSubtitle={readOnly ? NOOP : (v) => { setCoverSubtitle(v); setDirty(true); }}
                  onUploadImage={readOnly ? NOOP : (file) => uploadCoverMutation.mutate(file)}
                  onRemoveImage={readOnly ? NOOP : () => coverImage && removeCoverMutation.mutate(coverImage.id)}
                  isUploading={uploadCoverMutation.isPending}
                  leftLogoUrl={leftLogo?.imageUrl ?? null}
                  rightLogoUrl={rightLogo?.imageUrl ?? null}
                  transform={coverTransform}
                  onChangeTransform={handleChangeCoverTransform}
                />
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="h-[500px] flex items-center justify-center text-slate-300">
      <Loader2 className="w-5 h-5 animate-spin" />
    </div>
  );
}

// 0..GALLERY_MAX_COUNT extra banners
const GALLERY_COUNT_OPTIONS = Array.from({ length: GALLERY_MAX_COUNT + 1 }, (_, i) => i);

/**
 * "Images" panel, switchable between two tabs:
 *  - Images: the Cover Image, EVERY built-in section photo (Namaste from
 *    Nepal, Trip Summary, Trip Highlights, Why travel with us — see
 *    SECTION_PHOTO_SLOTS; each tile shows the photo currently in the
 *    document until one is uploaded, and an upload replaces it in place,
 *    same position and size), plus the extra banner images chosen with the
 *    "Number of images" dropdown, scattered through the document.
 *  - Logos: the left/right logos printed in the page header and on the cover.
 * Each tile uploads/replaces exactly one slot. See handleGalleryCountChange /
 * applySectionPhotosToHtml / replanGallery in the parent for how a
 * slot lands in the document.
 */
function GalleryImagesPanel({
  coverImage,
  onUploadCover,
  onRemoveCover,
  isCoverPending,
  galleryCount,
  onChangeGalleryCount,
  galleryImages,
  onUploadGallerySlot,
  onRemoveGallerySlot,
  pendingSlotIndex,
  sectionImages,
  onUploadSectionSlot,
  onRemoveSectionSlot,
  hiddenSectionSlots,
  onSetSectionHidden,
  pendingSectionSlot,
  logoImages,
  onUploadLogo,
  onRemoveLogo,
  pendingLogoSlot,
}: {
  coverImage: ItineraryPdfImage | null;
  onUploadCover: (file: File) => void;
  onRemoveCover: () => void;
  isCoverPending: boolean;
  galleryCount: number;
  onChangeGalleryCount: (count: number) => void;
  galleryImages: ItineraryPdfImage[];
  onUploadGallerySlot: (slotIndex: number, file: File) => void;
  onRemoveGallerySlot: (image: ItineraryPdfImage) => void;
  pendingSlotIndex: number | null;
  sectionImages: ItineraryPdfImage[];
  onUploadSectionSlot: (slot: number, file: File) => void;
  onRemoveSectionSlot: (image: ItineraryPdfImage) => void;
  hiddenSectionSlots: Set<number>;
  onSetSectionHidden: (slot: number, hide: boolean) => void;
  pendingSectionSlot: number | null;
  logoImages: ItineraryPdfImage[];
  onUploadLogo: (slot: number, file: File) => void;
  onRemoveLogo: (image: ItineraryPdfImage) => void;
  pendingLogoSlot: number | null;
}) {
  const [tab, setTab] = useState<'images' | 'logos'>('images');
  const imageBySlot = new Map(galleryImages.map((img) => [img.sortOrder, img]));
  const logoBySlot = new Map(logoImages.map((img) => [img.sortOrder, img]));
  const sectionImageBySlot = new Map(sectionImages.map((img) => [img.sortOrder, img]));
  const gallerySlots = Array.from({ length: galleryCount }, (_, i) => i + 1); // 1-based gallery slot numbers

  const tabClass = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
      active ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'
    }`;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-1" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'images'} onClick={() => setTab('images')} className={tabClass(tab === 'images')}>
            Images
          </button>
          <button type="button" role="tab" aria-selected={tab === 'logos'} onClick={() => setTab('logos')} className={tabClass(tab === 'logos')}>
            Logos
          </button>
        </div>
        {tab === 'images' && (
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">Number of images</span>
            <Select value={String(galleryCount)} onValueChange={(v) => onChangeGalleryCount(Number(v))}>
              <SelectTrigger size="sm" className="h-7 w-16 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {GALLERY_COUNT_OPTIONS.map((n) => (
                  <SelectItem key={n} value={String(n)} className="cursor-pointer text-xs">
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {tab === 'images' ? (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {/* Cover Image — always shown first. */}
          <CoverImageSlotTile
            image={coverImage}
            isPending={isCoverPending}
            onUpload={onUploadCover}
            onRemove={onRemoveCover}
          />

          {/* Every built-in section photo, always listed. */}
          {SECTION_PHOTO_SLOTS.map((def) => (
            <GallerySlotTile
              key={`section-${def.slot}`}
              slotIndex={def.slot}
              label={def.section}
              sublabel={def.position}
              sizeLabel={`${def.width} × ${def.height} px`}
              image={sectionImageBySlot.get(def.slot) ?? null}
              isPending={pendingSectionSlot === def.slot}
              onUpload={(file) => onUploadSectionSlot(def.slot, file)}
              onRemove={(image) => onRemoveSectionSlot(image)}
              hidden={hiddenSectionSlots.has(def.slot)}
              onToggleHidden={() => onSetSectionHidden(def.slot, !hiddenSectionSlots.has(def.slot))}
            />
          ))}

          {/* Extra banners — as many as the "Number of images" dropdown says. */}
          {gallerySlots.map((slot) => (
            <GallerySlotTile
              key={`gallery-${slot}`}
              slotIndex={slot}
              label={`Extra image ${slot}`}
              sublabel="Banner in the document"
              image={imageBySlot.get(slot) ?? null}
              isPending={pendingSlotIndex === slot}
              onUpload={(file) => onUploadGallerySlot(slot, file)}
              onRemove={(image) => onRemoveGallerySlot(image)}
            />
          ))}
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {/* Logos — printed in the page header and on the cover. Same
             position and size as the built-in ones; the default shows until
             one is uploaded. */}
          {LOGO_SLOTS.map((def) => (
            <GallerySlotTile
              key={`logo-${def.slot}`}
              slotIndex={def.slot}
              label={def.label}
              sublabel={def.hint}
              placeholderSrc={def.defaultSrc}
              fit="contain"
              image={logoBySlot.get(def.slot) ?? null}
              isPending={pendingLogoSlot === def.slot}
              onUpload={(file) => onUploadLogo(def.slot, file)}
              onRemove={(image) => onRemoveLogo(image)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Empty-slot thumbnail: a dashed "Upload image" prompt so a slot with no picture never looks blank. */
function UploadImagePrompt({ sizeLabel }: { sizeLabel?: string } = {}) {
  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-1 border border-dashed border-slate-300 bg-slate-100/70 text-slate-400 group-hover:text-slate-600 group-hover:border-slate-400 transition-colors">
      <ImagePlus className="w-5 h-5" />
      <span className="text-[10px] font-medium">Upload image</span>
      {sizeLabel && <span className="text-[9px] text-slate-400">{sizeLabel}</span>}
    </div>
  );
}

function CoverImageSlotTile({
  image,
  isPending,
  onUpload,
  onRemove,
}: {
  image: ItineraryPdfImage | null;
  isPending: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // The built-in default cover may be missing/unloadable — show an "Upload image" prompt instead of an empty box.
  const [defaultFailed, setDefaultFailed] = useState(false);
  const showPrompt = !image && defaultFailed;

  return (
    <div className="relative shrink-0 w-32 rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        className="relative block w-full h-20 group disabled:opacity-60"
        title="Upload or change the cover image"
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnail of an office-uploaded file, not a Next-optimizable static asset
          <img src={image.imageUrl} alt="Cover image" className="w-full h-full object-cover" />
        ) : defaultFailed ? (
          <UploadImagePrompt />
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- built-in public asset used only as a dimmed "current photo" preview */}
            <img src="/pdf-assets/cover-bg-default.jpg" alt="" className="w-full h-full object-cover opacity-50" onError={() => setDefaultFailed(true)} />
            <span className="absolute left-1 bottom-1 rounded bg-white/90 px-1 text-[9px] font-medium text-slate-500">Default</span>
          </>
        )}
        {(isPending || !showPrompt) && (
          <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 transition-colors flex items-center justify-center">
            {isPending ? (
              <Loader2 className={`w-4 h-4 animate-spin ${showPrompt ? 'text-slate-500' : 'text-white'}`} />
            ) : (
              <span className="opacity-0 group-hover:opacity-100 text-[10px] font-semibold text-white transition-opacity">
                {image ? 'Change' : 'Upload'}
              </span>
            )}
          </div>
        )}
      </button>
      {image && (
        <button
          type="button"
          onClick={onRemove}
          disabled={isPending}
          className="absolute top-1 right-1 z-10 w-4 h-4 rounded-full bg-white/90 text-slate-500 hover:text-red-600 flex items-center justify-center shadow-sm disabled:opacity-60"
          title="Remove cover image"
        >
          <X className="w-3 h-3" />
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUpload(file);
          e.target.value = '';
        }}
      />
      <div className="px-2 py-1.5 text-[10px] font-medium text-slate-600 truncate">Cover Image</div>
    </div>
  );
}

function GallerySlotTile({
  slotIndex,
  label,
  sublabel,
  placeholderSrc,
  sizeLabel,
  fit = 'cover',
  image,
  isPending,
  onUpload,
  onRemove,
  hidden = false,
  onToggleHidden,
}: {
  slotIndex: number;
  /** Heading under the thumbnail — defaults to "Image {slotIndex}". */
  label?: string;
  /** Second line under the heading, e.g. which section the image goes in. */
  sublabel?: string;
  /** Photo shown (dimmed) while nothing is uploaded — the one currently in the document. */
  placeholderSrc?: string;
  /** Frame size shown inside the empty "Upload image" prompt, e.g. "674 × 240 px". */
  sizeLabel?: string;
  /** How the thumbnail fills its box — 'contain' for logos so they're never cropped. */
  fit?: 'cover' | 'contain';
  image: ItineraryPdfImage | null;
  isPending: boolean;
  onUpload: (file: File) => void;
  onRemove: (image: ItineraryPdfImage) => void;
  /** Section photos only: the picture is uploaded but hidden in the document. */
  hidden?: boolean;
  /** Section photos only: shows the Hide / Show toggle for an uploaded picture. */
  onToggleHidden?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // If the built-in default photo can't be loaded, fall back to the "Upload image" prompt instead of an empty box.
  const [placeholderFailed, setPlaceholderFailed] = useState(false);
  const showPrompt = !image && (!placeholderSrc || placeholderFailed);

  return (
    <div className="relative shrink-0 w-32 rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        className={`relative block w-full h-20 group disabled:opacity-60 ${hidden ? 'opacity-50' : ''}`}
        title={`Upload or change ${label ?? `gallery image ${slotIndex}`}${sublabel ? ` (${sublabel})` : ''}`}
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnail of an office-uploaded file, not a Next-optimizable static asset
          <img src={image.imageUrl} alt={label ?? `Gallery image ${slotIndex}`} className={`w-full h-full ${fit === 'contain' ? 'object-contain p-1 bg-white' : 'object-cover'}`} />
        ) : placeholderSrc && !placeholderFailed ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- built-in public asset used only as a dimmed "current photo" preview */}
            <img src={placeholderSrc} alt="" onError={() => setPlaceholderFailed(true)} className={`w-full h-full opacity-50 ${fit === 'contain' ? 'object-contain p-1 bg-white' : 'object-cover'}`} />
            <span className="absolute left-1 bottom-1 rounded bg-white/90 px-1 text-[9px] font-medium text-slate-500">Default</span>
          </>
        ) : (
          <UploadImagePrompt sizeLabel={sizeLabel} />
        )}
        {(isPending || !showPrompt) && (
          <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 transition-colors flex items-center justify-center">
            {isPending ? (
              <Loader2 className={`w-4 h-4 animate-spin ${showPrompt ? 'text-slate-500' : 'text-white'}`} />
            ) : (
              <span className="opacity-0 group-hover:opacity-100 text-[10px] font-semibold text-white transition-opacity">
                {image ? 'Change' : 'Upload'}
              </span>
            )}
          </div>
        )}
      </button>
      {onToggleHidden && (
        <button
          type="button"
          onClick={onToggleHidden}
          disabled={isPending}
          className="absolute bottom-[38px] right-1 z-10 h-4 px-1 rounded bg-white/90 text-slate-600 hover:text-slate-900 flex items-center gap-0.5 text-[9px] font-medium shadow-sm disabled:opacity-60"
          title={hidden ? 'Show this image in the document' : image ? 'Hide this image (keeps the upload)' : 'Hide this empty image slot (the text fills the space)'}
        >
          {hidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
          {hidden ? 'Show' : 'Hide'}
        </button>
      )}
      {image && (
        <button
          type="button"
          onClick={() => onRemove(image)}
          disabled={isPending}
          className="absolute top-1 right-1 z-10 w-4 h-4 rounded-full bg-white/90 text-slate-500 hover:text-red-600 flex items-center justify-center shadow-sm disabled:opacity-60"
          title={placeholderSrc ? `Remove ${label ?? 'image'} (restores the default photo)` : `Remove ${label ?? `gallery image ${slotIndex}`}`}
        >
          <X className="w-3 h-3" />
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUpload(file);
          e.target.value = '';
        }}
      />
      <div className="px-2 py-1.5">
        <div className="text-[10px] font-medium text-slate-600 truncate">{label ?? `Image ${slotIndex}`}</div>
        {sublabel && <div className="text-[9px] text-slate-400 truncate" title={sublabel}>{sublabel}</div>}
      </div>
    </div>
  );
}