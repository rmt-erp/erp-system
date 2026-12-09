// Page-aware placement of the "extra" (gallery) images in the itinerary PDF.
//
// WHAT THIS DOES
// The office picks N extra images (Images panel -> "Number of images"). Instead
// of scattering them next to headings, they now go ONLY on body pages that
// have no image of their own (the built-in Namaste / Trip Summary / Trip
// Highlights / Why-travel-with-us photos, the weather graphic, ... all make a
// page "taken"), with ONE image-less page left untouched between every two
// extra images:
//
//   image 1 -> 1st image-less page  : LEFT   (photo on the left, text wraps)
//              2nd image-less page  : untouched
//   image 2 -> 3rd image-less page  : BOTTOM (full-width photo ending the page)
//              4th image-less page  : untouched
//   image 3 -> 5th image-less page  : TOP    (full-width photo opening the page)
//              6th image-less page  : untouched
//   image 4 -> 7th image-less page  : RIGHT  (photo on the right, text wraps)
//              8th image-less page  : untouched
//   image 5 -> starts again from LEFT, and so on (left, bottom, top, right).
//   When the document has too few suitable image-less pages, the remaining
//   images are reported as `unplaced` rather than forced in out of order or
//   next to another extra image.
//
// HOW
// "Which page is image-less" can only be known by actually paginating the
// document, so this runs the same Paged.js + pdf-body-print.css pipeline the
// live preview uses, in an off-screen staging <div>. Images are placed one at
// a time: place -> re-paginate -> verify the photo really landed on the page
// that was picked (and nothing got stranded) -> only then pick the next page.
// An image that does not land cleanly is rolled back and the next eligible
// page is tried, so a bad pick can never leave a stray photo-only page.
//
// The result is plain static HTML (figures carrying `data-gallery-photo`),
// so the saved document, the live preview and the downloaded PDF all render
// the exact same markup. The CSS for the four layouts lives in
// pdf-body-print.css and bodyStyles() in itinerary-pdf.service.ts.

export type GalleryLayout = 'left' | 'bottom' | 'top' | 'right';

/** Slot 1 -> left, 2 -> bottom, 3 -> top, 4 -> right, 5 -> left, ... */
export const GALLERY_LAYOUT_SEQUENCE: GalleryLayout[] = ['left', 'bottom', 'top', 'right'];

export function galleryLayoutForSlot(slotIndex: number): GalleryLayout {
  const n = Math.max(1, Math.floor(slotIndex));
  return GALLERY_LAYOUT_SEQUENCE[(n - 1) % GALLERY_LAYOUT_SEQUENCE.length];
}

export interface GalleryPlanImage {
  /** 1-based slot number (ItineraryPdfImage.sortOrder). */
  sortOrder: number;
  imageUrl: string;
  caption?: string | null;
}

export interface GalleryPlanResult {
  html: string;
  /** Slots that were placed. */
  placed: number[];
  /** Slots that could not be placed (not enough suitable image-less pages). */
  unplaced: number[];
}

// ── Layout sizes (px) — MUST match the `.gallery-photo-row--layout-*` rules in
// pdf-body-print.css and bodyStyles() in itinerary-pdf.service.ts. ────────────
export const TOP_HEIGHT = 215; // like the Trip Highlights photos
export const TOP_MARGIN_BOTTOM = 24;
const BOTTOM_HEIGHT = 240; // like the Trip Summary wide photo
const BOTTOM_MARGIN_TOP = 26;
export const SIDE_HEIGHT = 520; // like the Trip Summary tall photo (300 x 560)
const PAGE_DESIGN_WIDTH = 793; // A4 @ 96dpi, same as PagedPdfPreview
const PAGED_SCRIPT_SRC = '/pdf-assets/paged.js';
const PRINT_CSS = '/pdf-assets/pdf-body-print.css?v=20261211';
/** Safety margin so a photo that "just fits" in Paged.js can't tip over in Chrome. */
const FIT_TOLERANCE_PX = 24;
/** Bottom layout: spare room on the page is taken up in steps of this many px
 *  (see `.gallery-photo-row--lift-N` in the CSS), keeping LIFT_SAFETY_PX free so
 *  a slightly different line break in the real PDF can't push the photo onto
 *  a page of its own. */
const LIFT_STEP_PX = 24;
const MAX_LIFT_STEPS = 12;
const LIFT_SAFETY_PX = 48;
/** A page that starts with the tail of a paragraph from the previous page can
 *  still open with a photo: the whole paragraph moves with it. Allowed only
 *  while the part left behind on the previous page is this small, so that page
 *  doesn't end with a big white gap. */
const MAX_PULLBACK_PX = 200;

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** One extra image's `<figure>`. Not `class="image"`, so CKEditor never treats
 *  it as an editable image widget — it can only be replaced/removed from the
 *  Images panel. `data-gallery-photo` carries the slot number. */
export function buildGalleryLayoutFigureHtml(
  slotIndex: number,
  layout: GalleryLayout,
  imageUrl: string,
  caption?: string | null,
  lift = 0,
): string {
  const alt = caption ? escapeAttr(caption) : `Gallery photo ${slotIndex}`;
  // `lift` (bottom layout only) pushes the photo down toward the foot of the
  // page in LIFT_STEP_PX steps — a class rather than an inline style so it
  // survives CKEditor's HTML filtering.
  const liftClass = layout === 'bottom' && lift > 0 ? ` gallery-photo-row--lift-${Math.min(lift, MAX_LIFT_STEPS)}` : '';
  return (
    `<figure class="gallery-photo-row gallery-photo-row--layout gallery-photo-row--layout-${layout}${liftClass}" ` +
    `data-gallery-photo="${slotIndex}" contenteditable="false">` +
    `<img class="gallery-photo-img" src="${escapeAttr(imageUrl)}" alt="${alt}"></figure>`
  );
}

/** Removes every extra-image figure (new layout AND legacy bleed banners). */
export function stripGalleryFigures(html: string): string {
  if (!html || !html.includes('data-gallery-photo')) return html;
  return html.replace(/<figure[^>]*\bdata-gallery-photo=["']\d+["'][^>]*>[\s\S]*?<\/figure>/gi, '');
}

/** True when the HTML still carries extra images from the OLD scatter/bleed
 *  placement (figures without the new `gallery-photo-row--layout` class). */
export function hasLegacyGalleryFigures(html: string): boolean {
  if (!html || !html.includes('data-gallery-photo')) return false;
  const re = /<figure[^>]*\bdata-gallery-photo=["']\d+["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (!/gallery-photo-row--layout\b/.test(m[0])) return true;
  }
  return false;
}

// ── Paged.js plumbing ────────────────────────────────────────────────────────

type PagedGlobal = { Previewer: new () => any };
let pagedPromise: Promise<PagedGlobal> | null = null;

function loadPaged(): Promise<PagedGlobal> {
  const w = window as unknown as { Paged?: PagedGlobal };
  if (w.Paged) return Promise.resolve(w.Paged);
  if (!pagedPromise) {
    pagedPromise = new Promise<PagedGlobal>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${PAGED_SCRIPT_SRC}"]`);
      const script = existing ?? document.createElement('script');
      script.addEventListener('load', () => (w.Paged ? resolve(w.Paged) : reject(new Error('paged.js did not set window.Paged'))));
      script.addEventListener('error', () => reject(new Error(`Could not load ${PAGED_SCRIPT_SRC}`)));
      if (!existing) {
        script.src = PAGED_SCRIPT_SRC;
        document.head.appendChild(script);
      } else if (w.Paged) {
        resolve(w.Paged);
      }
    }).catch((err) => {
      pagedPromise = null;
      throw err;
    });
  }
  return pagedPromise;
}

/** Same idea as withImageDimensions() in PagedPdfPreview: give every <img> real
 *  width/height attributes BEFORE pagination so Paged.js never measures an
 *  unloaded image as 0px tall. */
async function withImageDimensions(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          const src = img.getAttribute('src');
          if (!src || (img.hasAttribute('width') && img.hasAttribute('height'))) return resolve();
          // Gallery figures are sized purely by CSS (fixed box + object-fit).
          if (img.classList.contains('gallery-photo-img')) return resolve();
          const probe = new window.Image();
          const timer = setTimeout(resolve, 4000);
          const done = () => {
            if (probe.naturalWidth && probe.naturalHeight) {
              img.setAttribute('width', String(probe.naturalWidth));
              img.setAttribute('height', String(probe.naturalHeight));
            }
            clearTimeout(timer);
            resolve();
          };
          probe.onload = done;
          probe.onerror = () => {
            clearTimeout(timer);
            resolve();
          };
          probe.src = src;
          if (probe.complete) done();
        }),
    ),
  );
}

export interface BlockInfo {
  /** Index of the top-level block in the source HTML. */
  i: number;
  top: number;
  bottom: number;
  /** This is the tail of a block that started on an earlier page. */
  splitFrom: boolean;
  /** This block continues onto the next page. */
  splitTo: boolean;
}

/** A "Day by Day Itinerary" day block (`.chn-dd`) as laid out on a page — used by dayGapFiller.ts. */
export interface DayBlockInfo {
  /** Position among all `.chn-dd` blocks in the body (0-based, document order). */
  n: number;
  top: number;
  bottom: number;
  splitFrom: boolean;
  splitTo: boolean;
}

export interface PageInfo {
  index: number;
  /** Any <img> in the page body (built-in photo, weather graphic, extra image). */
  hasImage: boolean;
  /** Slots of extra images that sit on this page. */
  gallerySlots: number[];
  blocks: BlockInfo[];
  /** Day-by-day day blocks (`.chn-dd`) on this page, in order. */
  dds: DayBlockInfo[];
  contentTop: number;
  contentBottom: number;
  /** Bottom of the lowest extra-image figure/float on the page (or -Infinity). */
  figureBottom: number;
}

export interface Snapshot {
  pages: PageInfo[];
  /** Top-level source blocks (as inserted into Paged.js), index-aligned with BlockInfo.i. */
  meta: { tag: string; className: string; gridLike: boolean; heading: boolean; gallerySlot: number | null }[];
}

const GRID_LIKE_SELECTOR =
  'table, [class*="chn-ov"], .chn-dayplan, .chn-partners-grid, .chn-highlights-grid, .chn-namaste-cols, .chn-summary-top, .chn-why-row';

export async function paginate(html: string): Promise<Snapshot> {
  const { Previewer } = await loadPaged();

  // Tag every top-level block so pages can be mapped back to source blocks.
  const doc = new DOMParser().parseFromString(`<div id="gp-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('gp-root') as HTMLElement;
  const meta: Snapshot['meta'] = [];
  Array.from(root.children).forEach((el, i) => {
    el.setAttribute('data-gp-i', String(i));
    const slotAttr = el.getAttribute('data-gallery-photo');
    meta.push({
      tag: el.tagName.toLowerCase(),
      className: el.getAttribute('class') ?? '',
      gridLike: el.matches(GRID_LIKE_SELECTOR) || !!el.querySelector(GRID_LIKE_SELECTOR),
      heading: /^h[1-6]$/i.test(el.tagName),
      gallerySlot: slotAttr ? Number(slotAttr) : null,
    });
  });
  // Day-by-day day blocks are nested inside one top-level block, so they get their own tag.
  root.querySelectorAll('.chn-dd').forEach((el, n) => el.setAttribute('data-gp-dd', String(n)));
  await withImageDimensions(root);

  const staging = document.createElement('div');
  staging.style.cssText = `position:fixed;top:-99999px;left:0;width:${PAGE_DESIGN_WIDTH}px;visibility:hidden;pointer-events:none`;
  document.body.appendChild(staging);

  try {
    const previewer = new Previewer();
    await previewer.preview(root.innerHTML || '<p></p>', [PRINT_CSS], staging);

    const pages: PageInfo[] = [];
    staging.querySelectorAll<HTMLElement>('.pagedjs_page').forEach((pageEl, index) => {
      const content = (pageEl.querySelector('.pagedjs_page_content') as HTMLElement) ?? pageEl;
      const cr = content.getBoundingClientRect();
      const blocks: BlockInfo[] = [];
      content.querySelectorAll<HTMLElement>('[data-gp-i]').forEach((el) => {
        const r = el.getBoundingClientRect();
        blocks.push({
          i: Number(el.getAttribute('data-gp-i')),
          top: r.top - cr.top,
          bottom: r.bottom - cr.top,
          splitFrom: el.hasAttribute('data-split-from'),
          splitTo: el.hasAttribute('data-split-to'),
        });
      });
      const dds: DayBlockInfo[] = [];
      content.querySelectorAll<HTMLElement>('[data-gp-dd]').forEach((el) => {
        const r = el.getBoundingClientRect();
        dds.push({
          n: Number(el.getAttribute('data-gp-dd')),
          top: r.top - cr.top,
          bottom: r.bottom - cr.top,
          splitFrom: el.hasAttribute('data-split-from'),
          splitTo: el.hasAttribute('data-split-to'),
        });
      });
      const gallerySlots: number[] = [];
      let figureBottom = -Infinity;
      content.querySelectorAll<HTMLElement>('figure[data-gallery-photo]').forEach((fig) => {
        gallerySlots.push(Number(fig.getAttribute('data-gallery-photo')));
        const img = fig.querySelector('img');
        const r = (img ?? fig).getBoundingClientRect();
        figureBottom = Math.max(figureBottom, r.bottom - cr.top);
      });
      pages.push({
        index,
        hasImage: !!content.querySelector('img'),
        gallerySlots,
        blocks,
        dds,
        contentTop: 0,
        contentBottom: cr.height,
        figureBottom,
      });
    });
    return { pages, meta };
  } finally {
    staging.remove();
  }
}

// ── Choosing a page for a layout ─────────────────────────────────────────────

/** Can a figure be inserted right before `first` so that it opens `page`? Fine
 *  when `first` starts on this page; when it is the tail of a block from the
 *  previous page, only if the part left on that page is small (see
 *  MAX_PULLBACK_PX). */
function canOpenPageBefore(first: BlockInfo, page: PageInfo, snap: Snapshot): boolean {
  if (!first.splitFrom) return true;
  const prev = snap.pages[page.index - 1];
  const head = prev?.blocks.find((b) => b.i === first.i);
  if (!head) return false;
  if (snap.meta[first.i]?.gridLike) return false;
  return head.bottom - head.top <= MAX_PULLBACK_PX;
}

/** Where to insert the figure on page `page` for `layout`, or null when this
 *  page can't host that layout cleanly. `anchor` = index of the source block
 *  the figure goes next to; `where` = before/after it. */
function pickInsertion(
  layout: GalleryLayout,
  page: PageInfo,
  snap: Snapshot,
): { anchor: number; where: 'before' | 'after' } | null {
  const real = page.blocks.filter((b) => snap.meta[b.i]?.gallerySlot == null);
  if (!real.length) return null;
  const first = real[0];

  if (layout === 'top') {
    if (!canOpenPageBefore(first, page, snap)) return null;
    return { anchor: first.i, where: 'before' };
  }

  if (layout === 'left' || layout === 'right') {
    if (!canOpenPageBefore(first, page, snap)) return null;
    // Text must wrap beside the photo: skip table/grid style pages (day-by-day
    // overview etc.) and near-empty pages.
    if (real.some((b) => snap.meta[b.i]?.gridLike)) return null;
    const used = Math.max(...real.map((b) => b.bottom)) - first.top;
    if (used < (page.contentBottom - page.contentTop) * 0.4) return null;
    return { anchor: first.i, where: 'before' };
  }

  // bottom: keep every block that still leaves room for the photo, push the
  // rest to the next page (the figure ends its page — see CSS break-after).
  const room = BOTTOM_MARGIN_TOP + BOTTOM_HEIGHT + FIT_TOLERANCE_PX;
  const limit = page.contentBottom - room;
  let chosen: BlockInfo | null = null;
  for (const b of real) {
    if (b.splitTo) break; // a block that runs onto the next page can't be the last one kept
    if (b.bottom <= limit) chosen = b;
    else break;
  }
  // Never hang a photo straight under a heading (it would separate the
  // heading from its text) — back up to the previous block.
  while (chosen && snap.meta[chosen.i]?.heading) {
    const idx = real.indexOf(chosen);
    chosen = idx > 0 ? real[idx - 1] : null;
  }
  if (!chosen) return null;
  return { anchor: chosen.i, where: 'after' };
}

/** Removes just the figure for `slot` (used to re-insert it with a lift). */
function stripOneFigure(html: string, slot: number): string {
  const re = new RegExp(`<figure[^>]*\\bdata-gallery-photo=["']${slot}["'][^>]*>[\\s\\S]*?<\\/figure>`, 'i');
  return html.replace(re, '');
}

function insertFigure(html: string, anchor: number, where: 'before' | 'after', figureHtml: string): string {
  const doc = new DOMParser().parseFromString(`<div id="gp-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('gp-root') as HTMLElement;
  const target = root.children[anchor];
  if (!target) return html;
  target.insertAdjacentHTML(where === 'before' ? 'beforebegin' : 'afterend', figureHtml);
  return root.innerHTML;
}

/** After inserting, did the photo really land where intended, cleanly? */
function verifyPlacement(
  snap: Snapshot,
  slot: number,
  layout: GalleryLayout,
  expectedPage: number,
): { ok: boolean; pageIndex: number } {
  const page = snap.pages.find((p) => p.gallerySlots.includes(slot));
  if (!page) return { ok: false, pageIndex: -1 };
  if (page.index !== expectedPage) return { ok: false, pageIndex: page.index };
  // Only this photo may be on the page — and never a photo-only page.
  if (page.gallerySlots.length !== 1) return { ok: false, pageIndex: page.index };
  const textBlocks = page.blocks.filter((b) => snap.meta[b.i]?.gallerySlot == null);
  if (!textBlocks.length) return { ok: false, pageIndex: page.index };
  // The photo must sit fully inside the page.
  if (page.figureBottom > page.contentBottom + 2) return { ok: false, pageIndex: page.index };
  // Side layouts need text actually wrapping beside the photo.
  if ((layout === 'left' || layout === 'right') && textBlocks.length < 1) return { ok: false, pageIndex: page.index };
  return { ok: true, pageIndex: page.index };
}

/**
 * Plans and inserts every extra image into `baseHtml` (any existing extra-image
 * figures are stripped first, so this is always a full re-plan).
 */
export async function planGalleryPlacement(
  baseHtml: string,
  images: GalleryPlanImage[],
): Promise<GalleryPlanResult> {
  let html = stripGalleryFigures(baseHtml || '');
  const sorted = [...images].sort((a, b) => a.sortOrder - b.sortOrder);
  const placed: number[] = [];
  const unplaced: number[] = [];
  if (!sorted.length || !html.trim()) {
    return { html, placed, unplaced: sorted.map((i) => i.sortOrder) };
  }

  let snap = await paginate(html);
  let cursorPage = -1; // page index of the last extra image placed
  let isFirst = true;

  for (const img of sorted) {
    const layout = galleryLayoutForSlot(img.sortOrder);
    const figureHtml = buildGalleryLayoutFigureHtml(img.sortOrder, layout, img.imageUrl, img.caption);

    // Image-less pages after the last extra image; skip ONE of them (the gap).
    const imageless = snap.pages.filter((p) => !p.hasImage && p.blocks.length > 0);
    const after = imageless.filter((p) => p.index > cursorPage);
    const gap = isFirst ? 0 : 1;
    // Strictly in order (never back to an earlier page) and never on a page
    // right next to a page that already holds an extra image — that would
    // break the one-page gap. If the document runs out of suitable pages the
    // image is reported as unplaced instead of being forced in.
    const nextToExtraImage = (idx: number) =>
      snap.pages.some((p) => p.gallerySlots.length > 0 && Math.abs(p.index - idx) <= 1);
    const preference = [
      ...after.slice(gap),
      ...after.slice(0, gap), // gap relaxed only if nothing else fits
    ].filter((p) => !nextToExtraImage(p.index));

    let done = false;
    for (const candidate of preference.slice(0, 8)) {
      const spot = pickInsertion(layout, candidate, snap);
      if (!spot) continue;
      const trial = insertFigure(html, spot.anchor, spot.where, figureHtml);
      const trialSnap = await paginate(trial);
      const check = verifyPlacement(trialSnap, img.sortOrder, layout, candidate.index);
      if (check.ok) {
        html = trial;
        snap = trialSnap;
        cursorPage = check.pageIndex;
        if (layout === 'bottom') {
          // Pin the photo toward the foot of the page when there's spare room.
          const pg = snap.pages[check.pageIndex];
          const lift = Math.min(
            MAX_LIFT_STEPS,
            Math.floor((pg.contentBottom - pg.figureBottom - LIFT_SAFETY_PX) / LIFT_STEP_PX),
          );
          if (lift > 0) {
            const liftedFigure = buildGalleryLayoutFigureHtml(img.sortOrder, layout, img.imageUrl, img.caption, lift);
            const lifted = insertFigure(stripOneFigure(html, img.sortOrder), spot.anchor, spot.where, liftedFigure);
            const liftedSnap = await paginate(lifted);
            if (verifyPlacement(liftedSnap, img.sortOrder, layout, candidate.index).ok) {
              html = lifted;
              snap = liftedSnap;
            }
          }
        }
        isFirst = false;
        placed.push(img.sortOrder);
        done = true;
        break;
      }
      // not clean -> rolled back (html/snap untouched); try the next page
    }
    if (!done) unplaced.push(img.sortOrder);
  }

  return { html, placed, unplaced };
}