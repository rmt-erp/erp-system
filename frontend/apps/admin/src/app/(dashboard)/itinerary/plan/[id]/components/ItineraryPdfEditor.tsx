'use client';

import { useEffect, useRef, useState } from 'react';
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
import { Download, Loader2, RotateCcw, Save, Sparkles, ChevronDown, FileText, FileStack, ImagePlus, X } from 'lucide-react';
import type { AxiosError } from 'axios';
import type { ItineraryPdfImage } from '@/lib/api/itineraryApi';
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

/** Minimal attribute-value escaping — mirrors the backend's escapeHtml(),
 *  used only for the `src` we splice into the figure below (our own
 *  upload API's URLs never contain these characters in practice, but this
 *  keeps the string surgery honest instead of assuming that). */
function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Gallery images ("Images" panel) ──────────────────────────────────────
// The office picks HOW MANY extra images to add (0-10, see
// GALLERY_MAX_COUNT) via a dropdown in GalleryImagesPanel below, gets
// exactly that many upload slots, and each slot is auto-scattered to a
// different point in the document — some near the top, some mid-document,
// some near the end — instead of all piling up in one place. Each one
// renders as a full-width section-break banner (matching the sample-PDF
// itinerary's own pattern of a full-bleed photo sitting at the top of a
// page under a heading, or as the last thing before the next section) —
// never a small thumbnail floated next to running text. Which slot lands
// where, and how tall it renders, is a pure function of the slot number and
// the total count, NOT randomized per render — so "image 2 of 6" always
// looks the same on every itinerary, and re-opening the editor never
// reshuffles anything that's already placed.
//
// These reuse the `dayNumber = 0` bucket on ItineraryPdfImage (see that
// entity's doc comment) with `sortOrder` repurposed as the 1-based slot
// number — one row per slot, replaced on re-upload, instead of an
// open-ended, ever-growing gallery.
const GALLERY_MAX_COUNT = 10;

// NOTE: every gallery figure now always carries a pdf-bleed-top/-bottom/
// -center modifier (see galleryBleedVariantForSlot below), and the bleed
// CSS gives all three variants the same fixed ~20-30%-of-page height (see
// BANNER_HEIGHT_PX in pdf-body-print.css) regardless of this tier — so in
// practice this size class only ever matters as a fallback for a legacy
// figure that somehow has no pdf-bleed-* class at all. Kept for that
// backward-compat case: the more images the office selects, the shorter
// each untagged legacy figure renders (never narrower).
type GallerySize = 'lg' | 'md' | 'sm';
function galleryImageSizeForCount(totalCount: number): GallerySize {
  if (totalCount <= 3) return 'lg';
  if (totalCount <= 6) return 'md';
  return 'sm';
}

// Which edge (if any) each gallery photo bleeds off of. Rotated by slot
// number in a 3-step cycle — 1st photo bleeds off the TOP of a page
// (forced to start a fresh page, then pulled up over that page's
// header-logo band — this is what lands slot 1 at the top of the second
// page of the PDF, right after the cover), 2nd bleeds off the BOTTOM
// (forced to end its page, pulled down over the footer strip — this is
// what lands slot 2 at the end of the following page), 3rd is a
// full-width CENTER banner sitting in the middle of the page (touching
// both left/right content edges but never covering the header/footer
// logos, with ordinary content above and below it) — then it repeats
// (4th back to top, exactly like the 1st; 5th back to bottom, exactly
// like the 2nd; 6th center again; ...). None of the three variants take
// a whole page to themselves any more (see BANNER_HEIGHT_PX in
// pdf-body-print.css) — each one shares its page with ordinary content,
// it just claims a fixed-height band at the top, bottom, or middle of it.
// This is what keeps consecutive photos from ever landing in the same
// spot or with the same treatment, matching the sample PDF's mix of
// top-bleed photos, bottom-bleed photos, and mid-page banners scattered
// through the day-to-day itinerary. Purely a function of slot number,
// same as galleryImageSizeForCount — deterministic, never re-shuffled on
// re-render.
type GalleryBleedVariant = 'top' | 'bottom' | 'center';
const GALLERY_BLEED_SEQUENCE: GalleryBleedVariant[] = ['top', 'bottom', 'center'];
function galleryBleedVariantForSlot(slotIndex: number): GalleryBleedVariant {
  return GALLERY_BLEED_SEQUENCE[(slotIndex - 1) % GALLERY_BLEED_SEQUENCE.length];
}

/**
 * Builds one gallery image's `<figure>` — deliberately NOT `class="image"`
 * so CKEditor's Image plugin never claims it as a widget; GeneralHtmlSupport passes it through
 * as inert HTML instead, `contenteditable="false"` and all — the office can
 * never drag/resize/reposition it from inside the editor, only replace or
 * remove it from the "Images" panel. `data-gallery-photo` carries the slot
 * number so a saved document's gallery section can be identified and fully
 * rebuilt by regenerateGalleryFigures below. The `gallery-photo-row--bleed-*`
 * class (see galleryBleedVariantForSlot above) is what actually pushes the
 * image edge-to-edge / over the header-footer bands — sizing alone
 * (gallery-photo-row--lg/md/sm) only ever controlled height, never how far
 * off the page's own content margins the image sits.
 */
function buildGalleryImageFigureHtml(slotIndex: number, totalCount: number, imageUrl: string, caption?: string | null): string {
  const size = galleryImageSizeForCount(totalCount);
  const variant = galleryBleedVariantForSlot(slotIndex);
  const escapedCaption = caption ? escapeAttr(caption) : '';
  const alt = escapedCaption || `Gallery photo ${slotIndex}`;
  // `pdf-bleed-${variant}` is the shared modifier class (see
  // pdf-body-print.css) also used by the per-day photo figure below — kept
  // as one shared name, not a gallery-specific one, so both photo types
  // get identical edge-to-edge/header-footer-bleed behavior from a single
  // set of CSS rules instead of two near-duplicate rule sets that could
  // drift apart.
  //
  // `top`/`bottom` are a fixed-height band (20-30% of the page, see
  // BANNER_HEIGHT_PX in pdf-body-print.css) pinned to the top/bottom edge
  // of whichever page they land on — not a full dedicated page, so
  // ordinary content still shares that page above/below the photo — a
  // caption renders as a title-card overlay on that band when one was
  // provided; `center` never gets one since it's a modest in-flow banner
  // with no room reserved for overlay text.
  const captionHtml =
    escapedCaption && variant !== 'center' ? `<figcaption class="pdf-photo-caption">${escapedCaption}</figcaption>` : '';
  return `<figure class="gallery-photo-row gallery-photo-row--${size} pdf-bleed-${variant}" data-gallery-photo="${slotIndex}" contenteditable="false"><img class="gallery-photo-img" src="${escapeAttr(imageUrl)}" alt="${alt}">${captionHtml}</figure>`;
}

/** Removes every existing gallery figure. regenerateGalleryFigures always
 *  rebuilds the whole gallery section from scratch since adding/removing a
 *  slot changes the total count, which changes every remaining slot's size AND
 *  can shift where each one lands in the document — a partial patch can't
 *  account for that, only a full strip + re-scatter can. Safe / a no-op
 *  when there's nothing to strip. */
function stripGalleryPhotoFigures(html: string): string {
  if (!html || !html.includes('data-gallery-photo')) return html;
  return html.replace(/<figure[^>]*\bdata-gallery-photo=["']\d+["'][^>]*>[\s\S]*?<\/figure>/gi, '');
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
 * saved, not just old ones. buildGalleryImageFigureHtml() has always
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
 * mapping buildGalleryImageFigureHtml() itself used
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
      if (/\bpdf-bleed-(top|bottom|center)\b/.test(classAttr)) return match;
      const variant = galleryBleedVariantForSlot(Number(slotStr));
      return `<figure class="${classAttr} pdf-bleed-${variant}"${attrs}`;
    },
  );
}

/**
 * Every top-level `<h2>`/`<h3>` section heading in `container`, in document
 * order — Trip Summary, Why This Circuit Matters, Trip Highlights, Trip
 * Impact, ITINERARY, each individual `DAY NN`, Services Included/Excluded,
 * Accommodation (+ its Hotel/Homestay sub-headings), General Info, and so
 * on. These are the anchor points gallery photos actually get scattered
 * against.
 *
 * Previously this only matched `<h3>DAY NN: ...</h3>` headings, which
 * meant every gallery photo — no matter how many the office added, or how
 * the "spread across the document" math below worked out — could only ever
 * land somewhere inside the itinerary's day-by-day section, since that was
 * the only kind of anchor that existed. Every other page of the document
 * (Trip Summary, Accommodation, General Info, ...) was structurally
 * unreachable, so with only a day or two in the itinerary every photo
 * visibly piled up right under the "ITINERARY" heading — exactly the "why
 * do all my images land in the itinerary section" bug. Widening the anchor
 * set to every section heading, not just day headings, is what actually
 * lets slot 1 land near the top of the document, the last slot land near
 * the end, and everything else spread proportionally across ALL of the
 * document's pages/sections in between — matching what the doc comment
 * above GALLERY_MAX_COUNT always claimed happens ("some near the top, some
 * mid-document, some near the end") but the day-heading-only anchor set
 * could never actually deliver.
 */
function getSectionAnchorBlocks(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('h2, h3'));
}

/**
 * Scatters `images` (already filtered to slots within the current count,
 * sorted by slot number ascending) across `html`'s day sections — some near
 * the top of the itinerary, some in the middle, some near the end — using
 * real DOM operations on a detached, off-screen `<div>` rather than regex,
 * since this needs to walk and split across the day headings. Anchors on
 * getSectionAnchorBlocks() (every `<h2>`/`<h3>` section heading across the
 * WHOLE document, not just the itinerary's day headings) rather than every
 * generic content block, so a gallery photo always lands as a full-bleed
 * banner sitting right before a section starts — matching the sample PDF's
 * own pattern of a full-width photo at the top of a page under/before a
 * heading — and never mid-paragraph or wedged inside unrelated running
 * text the way a plain paragraph/list-item anchor could.
 *
 * Each image's target heading is simply `headings[slotIndex - 1]` (its own
 * 1-based slot number, 0-indexed and clamped to the last heading) — NOT a
 * fraction of the currently-selected total count. That distinction matters:
 * slot 1 must always land at the very first section heading — the earliest
 * point in the body, right after the cover — regardless of whether the
 * office picked 1 image or 10. A `fraction = slot / (totalSelected + 1)`
 * scheme (the previous approach) would instead slide slot 1 toward the
 * MIDDLE of the document whenever a small total count was picked (e.g.
 * with only 1 image selected, fraction = 1/2 lands it on a mid-document
 * heading, not the first one) — exactly the "first image doesn't start at
 * the top of the second page" bug. Keying purely off the slot's own number
 * makes every slot's target heading fixed and independent of how many
 * other slots are currently selected: slot 1 -> heading[0] (top of the
 * first body page, i.e. the PDF's 2nd page after the cover), slot 2 ->
 * heading[1] (bottom of the next page), slot 3 -> heading[2] (a centered
 * banner further in), slot 4 -> heading[3] (top again, like slot 1), and
 * so on — combined with galleryBleedVariantForSlot's top/bottom/center
 * rotation, this reproduces the sample PDF's "top photo, bottom photo,
 * mid-page banner, top photo, ..." pattern deterministically. Multiple
 * images that resolve to the same heading (more slots than headings) are
 * inserted one after another in slot order (tracked via `cursors`),
 * stacked together right before that heading, instead of piling up in
 * reverse order.
 */
function applyGalleryImagesToHtml(html: string, images: ItineraryPdfImage[], totalCount: number): string {
  if (!images.length || typeof document === 'undefined') return html;

  const container = document.createElement('div');
  container.innerHTML = html;
  const sectionHeadings = getSectionAnchorBlocks(container);

  if (!sectionHeadings.length) {
    // No section headings to anchor on at all (e.g. a stripped-down body
    // with no h2/h3 in it) — fall back to the generic content blocks so
    // images still land somewhere sensible instead of not appearing.
    const blocks = getEditorSyncBlocks(container);
    if (!blocks.length) {
      for (const img of images) {
        container.insertAdjacentHTML(
          'beforeend',
          buildGalleryImageFigureHtml(img.sortOrder, totalCount, img.imageUrl, img.caption),
        );
      }
      return container.innerHTML;
    }
    const fallbackCursors = new Map<number, Element>();
    images.forEach((img) => {
      const blockIndex = Math.min(blocks.length - 1, Math.max(0, img.sortOrder - 1));
      const anchor = fallbackCursors.get(blockIndex) ?? blocks[blockIndex];
      const figureHtml = buildGalleryImageFigureHtml(img.sortOrder, totalCount, img.imageUrl, img.caption);
      anchor.insertAdjacentHTML('afterend', figureHtml);
      const inserted = anchor.nextElementSibling;
      if (inserted) fallbackCursors.set(blockIndex, inserted);
    });
    return container.innerHTML;
  }

  // Anchor each image just before a section heading — banner sits at the
  // top of that section, spread across the WHOLE document (not just the
  // itinerary's day headings) so images land on different pages throughout
  // — Trip Summary, individual days, Accommodation, General Info, etc.
  const cursors = new Map<number, Element>();
  images.forEach((img) => {
    const headingIndex = Math.min(sectionHeadings.length - 1, Math.max(0, img.sortOrder - 1));
    const heading = sectionHeadings[headingIndex];
    const figureHtml = buildGalleryImageFigureHtml(img.sortOrder, totalCount, img.imageUrl, img.caption);
    const previouslyInserted = cursors.get(headingIndex);
    if (previouslyInserted) {
      // Another gallery image already landed on this same heading — stack
      // this one right after it (still before the heading), keeping
      // multiple images at one boundary in slot order.
      previouslyInserted.insertAdjacentHTML('afterend', figureHtml);
      const inserted = previouslyInserted.nextElementSibling;
      if (inserted) cursors.set(headingIndex, inserted);
    } else {
      heading.insertAdjacentHTML('beforebegin', figureHtml);
      const inserted = heading.previousElementSibling;
      if (inserted) cursors.set(headingIndex, inserted);
    }
  });

  return container.innerHTML;
}

/**
 * Rebuilds the ENTIRE gallery section of `html` from `allImages` (the
 * full, freshly-fetched image list off the itinerary) and `count` (the
 * office's current "Number of images" selection) — strips whatever gallery
 * figures are already there and re-scatters from scratch. See
 * stripGalleryPhotoFigures's doc comment for why this can't be a partial
 * patch. Images whose slot number exceeds
 * `count` (left over from a higher count the office has since dialled back
 * down) are excluded, not just left in place — GalleryImagesPanel is
 * responsible for actually deleting those rows server-side too (see
 * handleGalleryCountChange below) so they don't silently reappear if the
 * count is raised again later.
 */
function regenerateGalleryFigures(html: string, allImages: ItineraryPdfImage[], count: number): string {
  const stripped = stripGalleryPhotoFigures(html);
  const gallery = allImages
    .filter((img) => img.dayNumber === 0 && img.sortOrder >= 1 && img.sortOrder <= count)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  if (!gallery.length) return stripped;
  return applyGalleryImagesToHtml(stripped, gallery, count);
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
      .filter((el) => !hasMatchingBlockAncestor(el, page))
      .forEach((el) => blocks.push(el));
  });
  return blocks;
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
  const target = toBlocks[Math.min(index, toBlocks.length - 1)];
  const targetTop = topInContainerSpace(target, to);
  const targetHeight = target.getBoundingClientRect().height;
  to.scrollTop = targetTop + fraction * targetHeight;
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
}: {
  itineraryId: string;
  /**
   * When set (e.g. by the booking's Itinerary tab → "Edit Short Detail"), the
   * editor opens with a fresh Full / Short Detail body already built from the
   * itinerary — exactly what Regenerate from Itinerary → Full/Short Detail
   * does — instead of the last saved body. Nothing is saved until the user
   * clicks Save. Omit to open the saved document as-is.
   */
  initialDetailLevel?: 'full' | 'short';
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['itinerary-pdf-document', itineraryId],
    queryFn: () => itineraryApi.getWysiwygDocument(itineraryId),
  });

  const [coverTitle, setCoverTitle] = useState('');
  const [coverSubtitle, setCoverSubtitle] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [dirty, setDirty] = useState(false);
  const [coverTransform, setCoverTransform] = useState<CoverImageTransform>(DEFAULT_COVER_TRANSFORM);
  // How many gallery slots are currently shown in the "Images" panel below
  // (0-GALLERY_MAX_COUNT) — seeded from whatever gallery images already
  // exist on load (the highest slot number actually uploaded), so
  // re-opening the editor shows the same slots the office set up last time
  // instead of resetting to zero. There's no separate persisted "count"
  // field for this — see the effect below.
  const [galleryCount, setGalleryCount] = useState(0);
  // Tone applied by "Generate with AI" — the office picks this from the
  // dropdown before firing Full Detail / Short Detail; sent through on
  // every aiRephraseBody call so the model replies using that tone only.
  const [aiTone, setAiTone] = useState<AiTone>(DEFAULT_AI_TONE);
  // Which body variant "Regenerate from Itinerary" assembles is chosen per
  // click from that button's dropdown (Full Detail / Short Detail — see the
  // action bar below) rather than a separate persistent selector, since
  // there's nothing to persist: once generated, the result is just
  // ordinary editable body HTML like any other edit.

  // Seed local editor state once, when the document first loads. Whether
  // the weather graphic is present depends on detail level and is decided
  // at generation time (see the regenerate/AI-rephrase mutations below), so
  // it's never forced on here — that would re-add it to a Short Detail
  // document that intentionally has none.
  useEffect(() => {
    if (!data) return;
    setCoverTitle(data.coverTitle);
    setCoverSubtitle(data.coverSubtitle);
    setBodyHtml(upgradeGalleryPhotoFigures(upgradeDayPhotoFigures(stripDayPhotoPlaceholderFigures(data.bodyHtml))));

    // Seed the gallery slot count from whatever's already on the itinerary
    // (highest gallery slot number actually uploaded) rather than always
    // starting at 0 — see galleryCount's doc comment above.
    const highestGallerySlot = data.images.reduce(
      (max, img) => (img.dayNumber === 0 && img.sortOrder > max ? img.sortOrder : max),
      0,
    );
    setGalleryCount(Math.min(highestGallerySlot, GALLERY_MAX_COUNT));
  }, [data?.itinerary.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const coverImage = data?.images.find((i) => i.dayNumber === null) ?? null;
  // Gallery images currently on the itinerary (may include slots beyond
  // galleryCount briefly, e.g. right before handleGalleryCountChange's
  // cleanup mutations resolve) — sorted by slot number for display.
  const galleryImages = (data?.images ?? [])
    .filter((i) => i.dayNumber === 0)
    .sort((a, b) => a.sortOrder - b.sortOrder);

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

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['itinerary-pdf-document', itineraryId] });

  const uploadCoverMutation = useMutation({
    mutationFn: (file: File) => itineraryApi.uploadImage(itineraryId, file, null),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });

  const removeCoverMutation = useMutation({
    mutationFn: (imageId: string) => itineraryApi.removeImage(itineraryId, imageId),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Remove failed', variant: 'destructive' }),
  });

  // ── Gallery images ──────────────────────────────────────────────────────
  // Uploading into a slot always rebuilds the WHOLE gallery section (see
  // regenerateGalleryFigures's doc comment) rather than swapping just that
  // one figure's src in place — a newly-filled slot can shift where every
  // other slot's figure lands once there's one more image to spread across
  // the document.
  const galleryImageMutation = useMutation({
    mutationFn: ({ file, slotIndex }: { file: File; slotIndex: number }) =>
      itineraryApi.uploadImage(itineraryId, file, 0, undefined, slotIndex),
    onSuccess: ({ images }) => {
      invalidate();
      setBodyHtml((prev) => regenerateGalleryFigures(prev, images, galleryCount));
      setDirty(true);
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
    mutationFn: (imageId: string) => itineraryApi.removeImage(itineraryId, imageId),
    onSuccess: () => invalidate(),
    onError: () => toast({ title: 'Remove failed', variant: 'destructive' }),
  });

  /** Per-slot "remove" button on a filled GallerySlotTile. */
  const handleRemoveGallerySlot = (image: ItineraryPdfImage) => {
    const remaining = galleryImages.filter((img) => img.id !== image.id);
    setBodyHtml((prev) => regenerateGalleryFigures(prev, remaining, galleryCount));
    setDirty(true);
    deleteGalleryImageMutation.mutate(image.id);
  };

  /**
   * "Number of images" dropdown in GalleryImagesPanel. Raising the count
   * just reveals more empty slots — nothing to upload yet, nothing to
   * regenerate. Lowering it also deletes the now-out-of-range slot images
   * server-side (not just visually), so they don't quietly reappear if the
   * count is raised again later, and re-scatters the remaining slots'
   * figures since their size/position depends on the new (smaller) total
   * count.
   */
  const handleGalleryCountChange = (nextCount: number) => {
    const toRemove = galleryImages.filter((img) => img.sortOrder > nextCount);
    const toKeep = galleryImages.filter((img) => img.sortOrder <= nextCount);
    setGalleryCount(nextCount);
    setBodyHtml((prev) => regenerateGalleryFigures(prev, toKeep, nextCount));
    setDirty(true);
    toRemove.forEach((img) => deleteGalleryImageMutation.mutate(img.id));
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      itineraryApi.updatePdfContent(itineraryId, { coverTitle, coverSubtitle, pdfBodyHtml: bodyHtml }),
    onSuccess: () => {
      setDirty(false);
      toast({ title: 'PDF saved' });
      queryClient.invalidateQueries({ queryKey: ['itinerary', itineraryId] });
    },
    onError: () => toast({ title: 'Save failed', variant: 'destructive' }),
  });

  const regenerateMutation = useMutation({
    mutationFn: (level: 'full' | 'short') => itineraryApi.regenerateDefaultBody(itineraryId, level),
    onSuccess: (html, level) => {
      setBodyHtml(level === 'full' ? withDefaultWeatherImage(html) : html);
      setDirty(true);
      toast({ title: `Body regenerated from itinerary (${level === 'short' ? 'Short Detail' : 'Full Detail'})` });
    },
    onError: () => toast({ title: 'Regenerate failed', variant: 'destructive' }),
  });

  // "Generate with AI" — rephrases everything in the current body EXCEPT
  // the ITINERARY and ACCOMMODATION sections via the office's own ChatGPT
  // key (Settings → AI Integration). Triggered straight from the dropdown
  // below — clicking "Full Detail" or "Short Detail" fires this immediately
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
      return itineraryApi.aiRephraseBodyStream(itineraryId, bodyHtml, level, aiTone, (delta) => {
        setAiStreamText((prev) => prev + delta);
      });
    },
    onSuccess: (html, level) => {
      setBodyHtml(level === 'full' ? withDefaultWeatherImage(html) : html);
      setDirty(true);
      setAiStreamText('');
      const toneLabel = AI_TONE_OPTIONS.find((t) => t.value === aiTone)?.label ?? aiTone;
      toast({ title: `Content rewritten with AI (${level === 'short' ? 'Short Detail' : 'Full Detail'} · ${toneLabel})` });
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
      itineraryApi.downloadPdf(
        itineraryId,
        { coverTitle, coverSubtitle, pdfBodyHtml: bodyHtml },
        `${data?.itinerary.title ?? itineraryId}-itinerary.pdf`,
      ),
    onError: () => toast({ title: 'Download failed', variant: 'destructive' }),
  });

  // Safety net: if the document comes back with no body content at all (e.g.
  // the editor has never been opened for this itinerary), pull it from the
  // live itinerary automatically instead of leaving the editor blank.
  // Defaults to Full Detail — same as the old persistent selector's default.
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
          <span className="text-sm font-bold text-slate-800">Edit PDF</span>
          {dirty && <span className="text-[10px] text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">Unsaved</span>}
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                disabled={regenerateMutation.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                title="Rebuild the body content from the live itinerary (discards manual edits)"
              >
                {regenerateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                Regenerate from Itinerary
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
                  <span className="text-xs font-medium">Full Detail</span>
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
                  <span className="text-xs font-medium">Short Detail</span>
                  <span className="text-[11px] text-slate-400">Rebuild the bare-facts quotation format</span>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
                  <span className="text-xs font-medium">Full Detail</span>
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
                  <span className="text-xs font-medium">Short Detail</span>
                  <span className="text-[11px] text-slate-400">Rephrase and condense</span>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
          >
            {saveMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save
          </button>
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
         images, auto-scattered through the document (see the "Gallery
         images" doc comment above for the placement rules). */}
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
      />

      {/* Body — editor and preview as two equal-height, scroll-synced columns.
         NOTE: each panel gets an explicit height directly (h-[70vh] on
         mobile, h-[calc(100vh-220px)] from lg up) rather than relying on
         the grid parent to stretch an implicit `auto` row to a shared
         height — CSS Grid doesn't reliably do that, and when it didn't the
         panels could collapse to ~0px tall, which is why nothing in the
         editor was clickable. Giving each column its own height sidesteps
         that entirely. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* CKEditor — the source you actually edit */}
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white flex flex-col h-[70vh] lg:h-[calc(100vh-220px)]">
          <div className="px-4 py-3 border-b border-slate-100 shrink-0">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Document Content</span>
          </div>
          <div ref={editorScrollRef} className="flex-1 min-h-0 overflow-auto">
            <RichTextEditor
              value={bodyHtml}
              onChange={(html) => { setBodyHtml(html); setDirty(true); }}
              disableImageInsert
            />
          </div>
        </div>

        {/* Live paginated preview — page 1 (cover, editable in place) + body */}
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100 flex flex-col h-[70vh] lg:h-[calc(100vh-220px)]">
          <div className="px-4 py-3 border-b border-slate-200 bg-white shrink-0">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Live Page Preview</span>
          </div>
          <div ref={previewScrollRef} className="flex-1 min-h-0 overflow-auto">
            <PagedPdfPreview
              html={bodyHtml}
              onRepaginatingChange={handlePreviewRepaginatingChange}
              coverPage={
                <ItineraryCoverPreview
                  imageUrl={coverImage?.imageUrl}
                  title={coverTitle}
                  subtitle={coverSubtitle}
                  onChangeTitle={(v) => { setCoverTitle(v); setDirty(true); }}
                  onChangeSubtitle={(v) => { setCoverSubtitle(v); setDirty(true); }}
                  onUploadImage={(file) => uploadCoverMutation.mutate(file)}
                  onRemoveImage={() => coverImage && removeCoverMutation.mutate(coverImage.id)}
                  isUploading={uploadCoverMutation.isPending}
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

const GALLERY_COUNT_OPTIONS = Array.from({ length: GALLERY_MAX_COUNT + 1 }, (_, i) => i); // 0..GALLERY_MAX_COUNT

/**
 * "Images" panel — the Cover Image slot plus the office's chosen number of
 * gallery slots. Picking a count from the dropdown immediately shows that
 * many upload tiles; each tile uploads/replaces exactly one slot. See
 * handleGalleryCountChange / regenerateGalleryFigures in the parent for how
 * a slot actually lands in the document once uploaded.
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
}) {
  const imageBySlot = new Map(galleryImages.map((img) => [img.sortOrder, img]));
  const slots = Array.from({ length: galleryCount }, (_, i) => i + 1); // 1-based slot numbers

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Images</span>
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
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1">
        {/* Cover Image — always shown first, regardless of the gallery count. */}
        <CoverImageSlotTile
          image={coverImage}
          isPending={isCoverPending}
          onUpload={onUploadCover}
          onRemove={onRemoveCover}
        />

        {slots.map((slotIndex) => (
          <GallerySlotTile
            key={slotIndex}
            slotIndex={slotIndex}
            image={imageBySlot.get(slotIndex) ?? null}
            isPending={pendingSlotIndex === slotIndex}
            onUpload={(file) => onUploadGallerySlot(slotIndex, file)}
            onRemove={(image) => onRemoveGallerySlot(image)}
          />
        ))}

        {galleryCount === 0 && (
          <div className="flex items-center text-[11px] text-slate-400 px-2">
            Pick a number of images above to add extra photos scattered through the document.
          </div>
        )}
      </div>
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
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300">
            <ImagePlus className="w-5 h-5" />
          </div>
        )}
        <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 transition-colors flex items-center justify-center">
          {isPending ? (
            <Loader2 className="w-4 h-4 text-white animate-spin" />
          ) : (
            <span className="opacity-0 group-hover:opacity-100 text-[10px] font-semibold text-white transition-opacity">
              {image ? 'Change' : 'Upload'}
            </span>
          )}
        </div>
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
  image,
  isPending,
  onUpload,
  onRemove,
}: {
  slotIndex: number;
  image: ItineraryPdfImage | null;
  isPending: boolean;
  onUpload: (file: File) => void;
  onRemove: (image: ItineraryPdfImage) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="relative shrink-0 w-32 rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        className="relative block w-full h-20 group disabled:opacity-60"
        title={`Upload or change gallery image ${slotIndex}`}
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnail of an office-uploaded file, not a Next-optimizable static asset
          <img src={image.imageUrl} alt={`Gallery image ${slotIndex}`} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300">
            <ImagePlus className="w-5 h-5" />
          </div>
        )}
        <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 transition-colors flex items-center justify-center">
          {isPending ? (
            <Loader2 className="w-4 h-4 text-white animate-spin" />
          ) : (
            <span className="opacity-0 group-hover:opacity-100 text-[10px] font-semibold text-white transition-opacity">
              {image ? 'Change' : 'Upload'}
            </span>
          )}
        </div>
      </button>
      {image && (
        <button
          type="button"
          onClick={() => onRemove(image)}
          disabled={isPending}
          className="absolute top-1 right-1 z-10 w-4 h-4 rounded-full bg-white/90 text-slate-500 hover:text-red-600 flex items-center justify-center shadow-sm disabled:opacity-60"
          title={`Remove gallery image ${slotIndex}`}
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
      <div className="px-2 py-1.5 text-[10px] font-medium text-slate-600 truncate">Image {slotIndex}</div>
    </div>
  );
}