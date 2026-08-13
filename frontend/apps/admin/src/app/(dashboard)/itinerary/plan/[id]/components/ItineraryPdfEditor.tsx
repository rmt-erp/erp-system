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
import { Download, Loader2, RotateCcw, Save, Sparkles, ChevronDown, FileText, FileStack, ImagePlus } from 'lucide-react';
import type { AxiosError } from 'axios';
import type { ItineraryDay, ItineraryPdfImage } from '@/lib/api/itineraryApi';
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

// ── Auto per-day photo ───────────────────────────────────────────────────────
// The rich-text editor's own "insert image" feature is turned off for this
// page (see `disableImageInsert` on the <RichTextEditor> below) — instead
// the server auto-places exactly one fixed-position photo per day when the
// body is generated (see buildDayImageFigure in itinerary-pdf.service.ts),
// cycling left/center/right by day number, never editable in place. The
// office can only change WHICH photo fills that slot, via the "Day Photos"
// strip rendered under the action bar below.
//
// Mirrors the backend's own dayImagePosition() purely for display purposes
// (the little L/C/R badge on each day tile) — the office never sets or sees
// this as an editable field, it's just read off day.dayNumber the same way
// the server derives it.
const DAY_PHOTO_POSITIONS = ['left', 'center', 'right'] as const;
function dayPhotoPosition(dayNumber: number): (typeof DAY_PHOTO_POSITIONS)[number] {
  const n = Number.isFinite(dayNumber) && dayNumber > 0 ? dayNumber : 1;
  return DAY_PHOTO_POSITIONS[(n - 1) % DAY_PHOTO_POSITIONS.length];
}

/** Minimal attribute-value escaping — mirrors the backend's escapeHtml(),
 *  used only for the `src` we splice into the figure below (our own
 *  upload API's URLs never contain these characters in practice, but this
 *  keeps the string surgery honest instead of assuming that). */
function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Builds the exact same fixed-position `<figure>` markup as the backend's
 * buildDayImageFigure() (itinerary-pdf.service.ts) — same class names,
 * `contenteditable="false"`, and `data-day-photo` marker, so a figure
 * inserted here from the browser is indistinguishable from one the server
 * generated, and RichTextEditor's GeneralHtmlSupport allow-list (which only
 * recognizes this exact shape) accepts it without stripping it.
 */
function buildDayImageFigureHtml(dayNumber: number, imageUrl: string): string {
  const position = dayPhotoPosition(dayNumber);
  return `<figure class="day-photo-row day-photo-row--${position}" data-day-photo="${dayNumber}" contenteditable="false"><img class="day-photo-img" src="${escapeAttr(imageUrl)}" alt="Day ${dayNumber} photo"></figure>`;
}

/**
 * Finds where a missing day-photo figure should be inserted: right after
 * the block-level element that reads as that day's heading (`<h3>DAY 01:
 * ...</h3>` in Full Detail, `<p><strong>DAY 01: ...</strong></p>` in Short
 * Detail — see buildDefaultBodyHtml / buildShortDetailBodyHtml). Matched on
 * the "DAY <n>" marker text itself with a word boundary (so day 1 doesn't
 * match inside "DAY 10"), not on tag name or exact formatting, since this
 * heading is exactly the part AI rephrasing / manual edits are least likely
 * to touch — it's the structural day marker the office relies on to know
 * which section is which. Returns the index right after that heading's
 * closing tag, or -1 if no such heading can be found at all (e.g. the day
 * was removed from the visible text entirely).
 */
function findDayHeadingInsertIndex(html: string, dayNumber: number): number {
  const headingRe = new RegExp(`<(h[1-6]|p)\\b[^>]*>(?:(?!<\\/\\1>)[\\s\\S])*?\\bDAY\\s*0*${dayNumber}\\b(?:(?!<\\/\\1>)[\\s\\S])*?<\\/\\1>`, 'i');
  const match = html.match(headingRe);
  if (!match || match.index === undefined) return -1;
  return match.index + match[0].length;
}

/**
 * Places (or swaps) the day-photo figure for one specific day directly
 * inside the current (possibly AI-generated and/or hand-edited) bodyHtml
 * string — WITHOUT touching anything else in the document. Deliberately
 * string surgery, not a full "Regenerate from Itinerary" call: regenerating
 * would blow away every other edit the office has made to the surrounding
 * text, which changing (or first adding) one day's photo must never do.
 *
 * Three cases, in order:
 *   1. A `data-day-photo="N"` figure already exists → swap its `src` only.
 *   2. No figure exists yet, but that day's heading can be found → insert a
 *      brand-new figure right after it. This is the common case for content
 *      that predates this feature, or that came back from "Generate with
 *      AI" (which only ever touches prose, never re-adds these figures).
 *   3. Neither exists (the day's heading text itself is gone) → returns
 *      `null` so the caller can tell "placed" apart from "genuinely
 *      couldn't find where this day lives in the document" and say so,
 *      instead of silently doing nothing.
 */
function applyDayPhotoToHtml(html: string, dayNumber: number, newUrl: string): string | null {
  const figureRe = new RegExp(
    `(<figure[^>]*data-day-photo=["']${dayNumber}["'][^>]*>)([\\s\\S]*?)(<\\/figure>)`,
    'i',
  );
  const match = html.match(figureRe);
  if (match) {
    const inner = match[2].replace(/(<img[^>]*\bsrc=)(["'])([^"']*)\2/i, (_m, pre, quote) => `${pre}${quote}${newUrl}${quote}`);
    return html.slice(0, match.index!) + match[1] + inner + match[3] + html.slice(match.index! + match[0].length);
  }

  const insertAt = findDayHeadingInsertIndex(html, dayNumber);
  if (insertAt === -1) return null;
  const figure = buildDayImageFigureHtml(dayNumber, newUrl);
  return html.slice(0, insertAt) + figure + html.slice(insertAt);
}

// ── Short Detail has no per-day photo ───────────────────────────────────────
// Short Detail is the bare-facts quotation format — the backend's
// buildShortDetailBodyHtml() (itinerary-pdf.service.ts) never places a
// per-day photo in it, so the "Day Photos" strip (the only UI for changing
// one) has nothing to act on and is hidden entirely whenever the body
// currently open is Short Detail — see bodyDetailLevel state below.
//
// There's no persisted "this document is Short Detail" flag — the level is
// only ever chosen per click on "Regenerate"/"Generate with AI" (see the
// action bar). So on load, and any time content changes underneath us in a
// way we didn't drive ourselves, we sniff it from the HTML's own shape
// instead: every Short Detail body opens with an "AGENCY: " line (see
// buildShortDetailBodyHtml) that Full Detail bodies never contain, since
// Full Detail starts straight into narrative prose/trip-summary sections.
function detectBodyDetailLevel(html: string): 'full' | 'short' {
  if (!html) return 'full';
  return /<strong>\s*AGENCY:\s*<\/strong>/i.test(html) ? 'short' : 'full';
}

/**
 * Strips any `data-day-photo="N"` figures already baked into `html` —
 * cleanup for Short Detail documents saved before day photos were removed
 * from that format (older saves may still carry one). Called once, only
 * when a loaded document is detected as Short Detail, so the editor/
 * preview/download never show a day photo for Short Detail regardless of
 * when the underlying content was generated. A no-op (returns the same
 * string) when there's nothing to strip.
 */
function stripDayPhotoFigures(html: string): string {
  if (!html || !html.includes('data-day-photo')) return html;
  return html.replace(/<figure[^>]*\bdata-day-photo=["']\d+["'][^>]*>[\s\S]*?<\/figure>/gi, '');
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
export function ItineraryPdfEditor({ itineraryId }: { itineraryId: string }) {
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
  // Which detail level the currently-open body is — drives whether the "Day
  // Photos" strip below shows at all (Short Detail never gets a per-day
  // photo; see the doc comment on detectBodyDetailLevel above). Detected
  // from the loaded HTML on open, then kept in sync explicitly by whichever
  // action (Regenerate / Generate with AI) last rebuilt the body — see
  // their onSuccess handlers below.
  const [bodyDetailLevel, setBodyDetailLevel] = useState<'full' | 'short'>('full');
  const [coverTransform, setCoverTransform] = useState<CoverImageTransform>(DEFAULT_COVER_TRANSFORM);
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
    const level = detectBodyDetailLevel(data.bodyHtml);
    setBodyDetailLevel(level);
    // Short Detail documents saved before day photos were removed from that
    // format may still carry one baked into the HTML — strip it on open so
    // it never shows in the editor/preview/download, same as a freshly
    // generated Short Detail body. Marks the doc dirty only when it actually
    // had something to strip, so the office sees an "Unsaved" nudge to
    // persist the cleanup rather than it silently drifting from what's saved.
    const cleaned = level === 'short' ? stripDayPhotoFigures(data.bodyHtml) : data.bodyHtml;
    setBodyHtml(cleaned);
    if (cleaned !== data.bodyHtml) setDirty(true);
  }, [data?.itinerary.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const coverImage = data?.images.find((i) => i.dayNumber === null) ?? null;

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

  // ── Day photos ──────────────────────────────────────────────────────────
  // One image per day, in a fixed left/center/right slot the office can
  // never move (see dayPhotoPosition() above and buildDayImageFigure() on
  // the backend) — this mutation is the ONLY way to change what's shown for
  // a given day, since the CKEditor toolbar's own image-insert feature is
  // switched off on this page (`disableImageInsert` on <RichTextEditor>
  // below). itineraryApi.uploadImage(..., day.dayNumber) already REPLACES
  // any existing photo for that day server-side (see ItineraryService#
  // addImage) — there is only ever at most one row per real day.
  const dayPhotoMutation = useMutation({
    mutationFn: ({ file, dayNumber }: { file: File; dayNumber: number }) =>
      itineraryApi.uploadImage(itineraryId, file, dayNumber),
    onSuccess: ({ image }) => {
      invalidate();
      // Patch the currently-open document in place — see
      // applyDayPhotoToHtml's doc comment for why this is string surgery
      // rather than a full regenerate: regenerating would discard any
      // AI-generated or hand-edited prose currently in the editor, which a
      // photo swap must never do. applyDayPhotoToHtml both swaps an
      // existing figure AND inserts a brand-new one next to that day's
      // heading when the document never had one (content written/edited
      // before this feature existed, or content that came back from
      // "Generate with AI" — that flow only ever rewrites prose, it never
      // re-adds these figures itself).
      let placed = true;
      setBodyHtml((prev) => {
        const next = applyDayPhotoToHtml(prev, image.dayNumber as number, image.imageUrl);
        if (next === null) {
          placed = false;
          return prev;
        }
        return next;
      });
      if (placed) {
        setDirty(true);
        toast({ title: 'Day photo updated' });
      } else {
        // Genuinely couldn't find where Day N lives in the current text
        // (its heading itself is gone) — the photo is still saved
        // server-side and will show correctly next time the body is
        // regenerated; nothing was silently dropped.
        toast({
          title: 'Day photo saved, but not placed',
          description: `Couldn\u2019t find a "Day ${image.dayNumber}" heading in the current document to place it next to.`,
          variant: 'destructive',
        });
      }
    },
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });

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
      setBodyDetailLevel(level);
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
      setBodyDetailLevel(level);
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
      regenerateMutation.mutate('full');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.itinerary.id, data?.bodyHtml]);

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

      {/* Day Photos — the only place to change a day's auto-placed photo now
         that the CKEditor toolbar's own image-insert is switched off (see
         `disableImageInsert` below). One tile per day; position (L/C/R) is
         shown as a read-only badge, never editable — it's derived purely
         from the day number, same as the server.

         Hidden entirely for Short Detail: that format is the bare-facts
         quotation layout and never places a per-day photo (see
         buildShortDetailBodyHtml on the backend), so there's nothing here
         for this control to act on — showing it would just invite uploads
         that silently go nowhere. */}
      {bodyDetailLevel === 'full' && (
        <DayPhotosStrip
          days={data.itinerary.days ?? []}
          images={data.images}
          onChangePhoto={(dayNumber, file) => dayPhotoMutation.mutate({ file, dayNumber })}
          pendingDayNumber={dayPhotoMutation.isPending ? dayPhotoMutation.variables?.dayNumber ?? null : null}
        />
      )}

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

const DAY_PHOTO_POSITION_LABEL: Record<(typeof DAY_PHOTO_POSITIONS)[number], string> = {
  left: 'L',
  center: 'C',
  right: 'R',
};

/**
 * One tile per itinerary day, each a "Change photo" control for that day's
 * fixed-position auto photo (see the doc comment on dayPhotoMutation above
 * for why this — and NOT the CKEditor toolbar — is the only way to change
 * one). The L/C/R badge is read-only: it shows where the photo will render,
 * it's never a control the office can change.
 */
function DayPhotosStrip({
  days,
  images,
  onChangePhoto,
  pendingDayNumber,
}: {
  days: ItineraryDay[];
  images: ItineraryPdfImage[];
  onChangePhoto: (dayNumber: number, file: File) => void;
  pendingDayNumber: number | null;
}) {
  const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  if (!sortedDays.length) return null;

  const imageByDay = new Map(
    images.filter((i) => i.dayNumber != null && i.dayNumber > 0).map((i) => [i.dayNumber as number, i]),
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between px-1 pb-2">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Day Photos</span>
        <span className="text-[11px] text-slate-400">One auto-placed photo per day — position is fixed, only the photo can be changed</span>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {sortedDays.map((day) => (
          <DayPhotoTile
            key={day.dayNumber}
            day={day}
            image={imageByDay.get(day.dayNumber) ?? null}
            isPending={pendingDayNumber === day.dayNumber}
            onChangePhoto={(file) => onChangePhoto(day.dayNumber, file)}
          />
        ))}
      </div>
    </div>
  );
}

function DayPhotoTile({
  day,
  image,
  isPending,
  onChangePhoto,
}: {
  day: ItineraryDay;
  image: ItineraryPdfImage | null;
  isPending: boolean;
  onChangePhoto: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const position = dayPhotoPosition(day.dayNumber);

  return (
    <div className="shrink-0 w-32 rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        className="relative block w-full h-20 group disabled:opacity-60"
        title={`Change the photo for Day ${day.dayNumber}`}
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnail of an office-uploaded file, not a Next-optimizable static asset
          <img src={image.imageUrl} alt={`Day ${day.dayNumber} photo`} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300">
            <ImagePlus className="w-5 h-5" />
          </div>
        )}
        <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 transition-colors flex items-center justify-center">
          {isPending ? (
            <Loader2 className="w-4 h-4 text-white animate-spin" />
          ) : (
            <span className="opacity-0 group-hover:opacity-100 text-[10px] font-semibold text-white transition-opacity">Change</span>
          )}
        </div>
        <span
          className="absolute top-1 left-1 w-4 h-4 rounded-full bg-white/90 text-slate-500 text-[9px] font-bold flex items-center justify-center"
          title={`Fixed position: ${position}`}
        >
          {DAY_PHOTO_POSITION_LABEL[position]}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onChangePhoto(file);
          e.target.value = '';
        }}
      />
      <div className="px-2 py-1.5 text-[10px] font-medium text-slate-600 truncate">
        Day {day.dayNumber}{day.title ? ` — ${day.title}` : ''}
      </div>
    </div>
  );
}