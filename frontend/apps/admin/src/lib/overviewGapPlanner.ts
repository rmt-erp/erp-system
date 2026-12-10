// Adds a "Click to upload image" photo frame under a Trip Overview table — but only when the table leaves at least
// HALF A PAGE empty.
//
// WHEN
// The Trip Overview table is one long block. Whatever page the table ENDS on (the first one, if it fits on one page,
// or the last of several) is checked: if nothing else shares that page and the table covers half of the page or
// less (so half or more of it is empty), one full-width photo frame is added right under the table. If the page is
// more than half full, nothing is added.
//
// WHAT
// The frame is a normal numbered section-photo slot (OV_GAP_SLOT in ItineraryPdfEditor.tsx -> SECTION_PHOTO_SLOTS),
// exactly like the Namaste / Trip Summary / Why-travel-with-us photos: with nothing uploaded it shows the dashed
// "Click to upload image" placeholder (editor + live preview; invisible and collapsed in the printed PDF), and
// uploading from the Images panel or by clicking the placeholder fills it in place. This file only decides WHERE
// the frame goes; the editor puts the placeholder / uploaded picture into it (applySectionPhotosToHtml).
//
// HOW
// Like galleryPagePlanner.ts this needs a real pagination pass (Paged.js + pdf-body-print.css, off-screen), so it is
// async. The frame is inserted, the document is paginated again and the result is checked: the frame must sit on the
// same page as the end of the table, fully inside it, and the page count must not change. Otherwise it is rolled
// back. The result is plain static HTML (a `div.chn-ov-gap` holding one figure), so the saved body, the live
// preview and the downloaded PDF all render the same markup. Its CSS lives in pdf-body-print.css (public + backend
// copy) and in bodyStyles() in itinerary-pdf.service.ts; the class names are allow-listed in RichTextEditor.tsx.

import { paginate } from '@/lib/galleryPagePlanner';

/** Section-photo slot number of the frame (stored with dayNumber -1; 3-5 were retired and 6-8 are in use). */
export const OV_GAP_SLOT = 9;
/** Frame size in CSS px (A4 content width = 674px). MUST match `.chn-ov-gap` in pdf-body-print.css and bodyStyles() in itinerary-pdf.service.ts. */
export const OV_GAP_FRAME_WIDTH = 674;
export const OV_GAP_FRAME_HEIGHT = 320;
const GAP_MARGIN_TOP = 26;
/** Spare room kept free under the frame, so a slightly different line break in the real PDF can't push it onto a page of its own. */
const SAFETY_PX = 56;
/** The table must leave at least this share of the page empty (i.e. cover half of the page or less). */
const MIN_EMPTY_SHARE = 0.5;
/** Transparent 1x1 GIF — same as PHOTO_OFF_SRC in ItineraryPdfEditor.tsx; the editor swaps in the upload placeholder / uploaded picture. */
const BLANK_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// Matches the current block (one figure) and the older one (two built-in photos).
const GAP_BLOCK_RE = /<div\b[^>]*\bchn-ov-gap\b[^>]*>[\s\S]*?<\/figure>(?:\s*<figure\b[\s\S]*?<\/figure>)?\s*<\/div>/gi;

export function buildOverviewGapHtml(opts: { hidden?: boolean } = {}): string {
  const cls = 'chn-ov-gap-photo' + (opts.hidden ? ' chn-photo-hidden chn-photo-off' : '');
  return (
    '<div class="chn-ov-gap">' +
    `<figure class="${cls}"><img class="chn-ov-gap-img" src="${BLANK_SRC}" alt="Trip overview photo"></figure>` +
    '</div>'
  );
}

/** Removes every photo block this planner added (the current one and the older two-photo one). */
export function stripOverviewGapImages(html: string): string {
  if (!html || !html.includes('chn-ov-gap')) return html;
  return html.replace(GAP_BLOCK_RE, '');
}

/** True when the body still holds the OLD block with the two built-in photos. */
export function hasLegacyOverviewGap(html: string): boolean {
  return !!html && html.includes('chn-ov-gap-photo-left');
}

/** True when the body already holds a gap block. */
export function hasOverviewGap(html: string): boolean {
  return !!html && html.includes('chn-ov-gap');
}

/** Indexes (among the body's top-level blocks) of the "Trip Overview" tables — not "Day by Day Itinerary", which shares the class. */
function tripOverviewIndexes(html: string): number[] {
  const doc = new DOMParser().parseFromString(`<div id="gp-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('gp-root') as HTMLElement;
  const out: number[] = [];
  Array.from(root.children).forEach((el, i) => {
    if (!el.classList.contains('chn-overview')) return;
    const title = el.querySelector('h2.chn-ov-title')?.textContent ?? '';
    if (/trip\s*overview/i.test(title)) out.push(i);
  });
  return out;
}

function insertAfterBlock(html: string, index: number, blockHtml: string): string {
  const doc = new DOMParser().parseFromString(`<div id="gp-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('gp-root') as HTMLElement;
  const target = root.children[index];
  if (!target) return html;
  target.insertAdjacentHTML('afterend', blockHtml);
  return root.innerHTML;
}

/**
 * Returns `baseHtml` with a photo frame added under every Trip Overview table that ends on a page that is at least
 * half empty (any block added earlier is removed first, so this is always a full re-plan; a frame the office hid
 * on purpose stays hidden). Never throws: on any problem the body is returned without the frame.
 */
export async function planOverviewGapImages(baseHtml: string): Promise<string> {
  const input = baseHtml || '';
  const wasHidden = /chn-ov-gap[\s\S]*?chn-photo-hidden/.test(input.match(GAP_BLOCK_RE)?.[0] ?? '');
  const clean = stripOverviewGapImages(input);
  try {
    if (!clean.trim() || tripOverviewIndexes(clean).length === 0) return clean;

    let html = clean;
    let handled = 0;
    // Each insertion shifts the block indexes after it, so the n-th table is looked up again every round.
    for (;;) {
      const idx = tripOverviewIndexes(html)[handled];
      if (idx === undefined) break;
      handled += 1;

      const snap = await paginate(html);
      const pagesOfTable = snap.pages.filter((p) => p.blocks.some((b) => b.i === idx));
      const lastPage = pagesOfTable[pagesOfTable.length - 1];
      if (!lastPage) continue;
      const piece = lastPage.blocks.find((b) => b.i === idx);
      if (!piece || piece.splitTo) continue;
      // Anything else after the table on the same page means there is no gap to fill.
      if (lastPage.blocks.some((b) => b.i > idx)) continue;
      const pageHeight = lastPage.contentBottom - lastPage.contentTop;
      const free = lastPage.contentBottom - piece.bottom;
      // Only when half of the page or more is empty...
      if (free < pageHeight * MIN_EMPTY_SHARE) continue;
      // ...and the frame really fits in it.
      if (free < OV_GAP_FRAME_HEIGHT + GAP_MARGIN_TOP + SAFETY_PX) continue;

      const trial = insertAfterBlock(html, idx, buildOverviewGapHtml({ hidden: wasHidden }));
      if (wasHidden) {
        html = trial;
        continue;
      }
      const trialSnap = await paginate(trial);
      const photoPage = trialSnap.pages.find((p) => p.blocks.some((b) => b.i === idx + 1));
      const photoBlock = photoPage?.blocks.find((b) => b.i === idx + 1);
      const ok =
        !!photoPage &&
        !!photoBlock &&
        photoPage.index === lastPage.index &&
        !photoBlock.splitFrom &&
        !photoBlock.splitTo &&
        photoBlock.bottom <= photoPage.contentBottom - 8 &&
        trialSnap.pages.length === snap.pages.length;
      if (ok) html = trial;
    }
    return html;
  } catch {
    return clean;
  }
}