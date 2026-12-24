'use client';

// Renders the CKEditor body HTML as real, paginated A4 sheets — using Paged.js
// (a CSS Paged Media polyfill) so the office sees actual page breaks with the
// Royal Mountain Travel / Travelife header and the destination-photo footer
// strip repeating on every page, live, as they type. This mirrors exactly
// what booking-pdf.service.ts renders server-side for the real PDF (same
// margins, same header/footer bands) — just running in the browser instead
// of Puppeteer.

// Requires: npm install pagedjs, plus a one-time copy of its UMD build into
// /public/pdf-assets/paged.js — see the comment above loadPagedJs() below.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Loader2, Maximize2, Minimize2 } from 'lucide-react';
import { tidyDayByDayHtml } from '@/lib/tidyDayByDay';

declare global {
  interface Window {
    Paged?: { Previewer: new () => any };
  }
}

// We deliberately do NOT `import('pagedjs')` or any subpath of it. Two
// separate problems rule that out:
//
// 1. `pagedjs`'s package.json `exports` map only declares the bare "."
//    entry (with import/require/browser/polyfill conditions) — it does not
//    list "./dist/paged.esm.js" as an importable subpath. Node/webpack
//    enforce "exports" encapsulation, so reaching into that file directly
//    is rejected with "Module not found", even though the file physically
//    exists in node_modules.
// 2. The bare specifier `import('pagedjs')` resolves through that same
//    exports map, and its "import" condition is listed *before* "browser"
//    — conditions are matched in declaration order, so a dynamic import
//    always lands on the "import" condition (raw, unbundled `src/index.js`)
//    rather than any pre-bundled build. That raw source pulls in the real
//    `event-emitter` -> `d` -> `es5-ext` packages as separate CommonJS
//    modules with old circular `require()`s, which under webpack/Turbopack's
//    CJS interop can throw "contains.call is not a function".
//
// The fix that avoids both problems: don't ask webpack to resolve the
// module at all. Paged.js ships a self-contained UMD bundle
// (node_modules/pagedjs/dist/paged.js) with every dependency already
// inlined — no external requires, nothing for webpack to resolve. Serve
// that file as a static asset and load it with a plain <script> tag, the
// same way the print stylesheet below is fetched as a static asset instead
// of being imported.
//
// One-time setup is handled by scripts/copy-pagedjs.js, wired into this
// package's postinstall/predev/prebuild — it copies the UMD build into
// public/pdf-assets/paged.js automatically. Run it manually
// (`node scripts/copy-pagedjs.js`) if this ever 404s unexpectedly.
const PAGEDJS_SCRIPT_SRC = '/pdf-assets/paged.js';

// A4 at 96dpi — the fixed design width every page (cover included) is laid
// out at. The scaling wrapper below shrinks/grows this to whatever width
// the panel actually has, so the preview never overflows its column.
const PAGE_DESIGN_WIDTH = 793;

/**
 * Paged.js paginates the HTML string synchronously as soon as `preview()` is
 * called — it does NOT reliably wait for <img> tags in that HTML to finish
 * loading (and reflowing) before measuring layout. Any image without an
 * explicit `width`/`height` attribute — like the weather graphic that's
 * auto-appended to every booking's content, not authored in the editor —
 * therefore gets measured as 0-height while Paged.js lays out the page.
 * Since it's the trailing element, a 0-height box doesn't get pushed onto
 * its own page — it just gets silently dropped from the output entirely.
 *
 * A previous version of this file only *warmed the browser's image cache*
 * (via a throwaway `new Image()` per src) before calling preview(). That
 * doesn't actually fix this: even a cached image needs a layout/paint tick
 * before `naturalWidth`/`naturalHeight` are available on the *new* <img>
 * element Paged.js itself creates when it clones the content — cache hits
 * make that tick fast, but Paged.js's own layout pass doesn't wait for it.
 *
 * The real fix: rewrite the HTML string itself, setting real pixel
 * `width`/`height` attributes on every image, before it's ever handed to
 * Paged.js. HTML width/height attributes reserve the box's aspect ratio
 * synchronously, independent of whether the image has actually finished
 * loading/decoding yet — this is the standard fix for image-collapse /
 * layout-shift, and it's what makes Paged.js give the image a stable box
 * (and, since it no longer collapses to 0, its own page if it doesn't fit
 * on the current one) instead of dropping it.
 *
 * The print stylesheet's `img { max-width: 100%; height: auto; }` (or
 * equivalent) still makes the image scale responsively to the page's
 * content width — these attributes only fix the *aspect ratio* used while
 * scaling, they don't force the image to render at its raw pixel size.
 */
function withImageDimensions(html: string): Promise<string> {
  if (!html || !html.trim()) return Promise.resolve(html);

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const imgs = Array.from(doc.querySelectorAll('img'));
  if (!imgs.length) return Promise.resolve(html);

  const jobs = imgs.map(
    (img) =>
      new Promise<void>((resolve) => {
        const src = img.getAttribute('src');
        if (!src) { resolve(); return; }

        // Already has both dimensions authored (e.g. an editor-inserted
        // image the user resized) — nothing to fix, don't override it.
        if (img.hasAttribute('width') && img.hasAttribute('height')) {
          resolve();
          return;
        }

        const probe = new window.Image();
        // Never let a slow/broken image hang pagination forever — if it
        // times out, we just leave that one image without dimensions
        // rather than blocking every other page from rendering.
        const timeout = setTimeout(resolve, 4000);

        const applyDims = () => {
          if (probe.naturalWidth && probe.naturalHeight) {
            img.setAttribute('width', String(probe.naturalWidth));
            img.setAttribute('height', String(probe.naturalHeight));
          }
          clearTimeout(timeout);
          resolve();
        };

        probe.onload = applyDims;
        probe.onerror = () => { clearTimeout(timeout); resolve(); };
        probe.src = src;
        // Already in the browser's cache from a previous render — apply
        // immediately instead of waiting on an onload that may never fire
        // again for an already-complete image.
        if (probe.complete) applyDims();
      }),
  );

  return Promise.all(jobs).then(() => doc.body.innerHTML);
}

/**
 * Detects any image Paged.js failed to carry through to the output — so the
 * caller can force just that one onto a fresh page and re-lay-out, instead
 * of either leaving it missing/invisible OR unconditionally exiling every
 * image (weather graphic included) to its own page regardless of whether it
 * would've fit fine where it was. Covers two distinct, unrelated upstream
 * Paged.js gaps that both happen to manifest as "the image vanished":
 *
 * 1. pagedjs/pagedjs#153 — floated elements (CKEditor's left/right/"side"
 *    image alignment styles are `float`, see pdf-body-print.css, since
 *    that's the only way to get real "text wraps around the image" layout)
 *    are unconditionally SKIPPED when Paged.js measures whether a page's
 *    content overflows — "paged.js thinks that floating elements never
 *    overflow" (the maintainers' own words on that issue). This same bug
 *    can ALSO make `break-before` unreliable on a floated element even
 *    once forced — see withForcedPageBreaks()/the escalation loop in
 *    the pagination effect below for how that's handled.
 * 2. pagedjs/pagedjs#271 — separately, a childless overflowing element
 *    (which an <img> always is, floated or not — e.g. the trailing weather
 *    graphic, or any centered/inline image) gets silently discarded instead
 *    of flowed onto a new page the way text content does.
 *
 * `expectedSrcs` is every image src present in the SOURCE html for this
 * layout pass — passed in (rather than re-derived from the rendered output)
 * because the whole point is to catch images that never made it into the
 * rendered output at all, so there's nothing in `container` to find them
 * from. See findOverflowingImageSrcs's primary check below.
 *
 * `bleedSrcs` is every image src that carries a `pdf-bleed-top`/
 * `pdf-bleed-bottom`/`pdf-bleed-center` figure (gallery/day photos — see
 * pdf-body-print.css's "Bleed variants" rules) in the SOURCE html. These
 * already have deterministic, CSS-native placement (`break-before: page`
 * for top, `break-after: page` for bottom) — they don't need or benefit
 * from this function's JS-driven escalation, and including them can only
 * make things worse. A `pdf-bleed-*` figure's entire point is to poke past
 * its page's content box on purpose (that's what "bleed" means), which is
 * indistinguishable, from Paged.js's OWN internal layout engine, from a
 * genuine pagedjs/pagedjs#271 overflow — so Paged.js itself can silently
 * drop a bleed figure from the rendered output exactly the way it drops a
 * real overflow bug. That trips the PRIMARY check below (missing from
 * render), which was never guarded the way the secondary/visual check
 * further down already is for `.pdf-bleed-bottom` — so the caller still
 * stacks an extra `.force-page-break-before` on top of the bleed rule's
 * own CSS-native break, exactly the "stranded alone on a near-empty page"
 * failure mode that exclusion was meant to prevent in the first place, just
 * reached through the other check. Excluding bleed srcs from BOTH checks
 * (not just the visual one) is what actually closes that gap — for both
 * pdf-bleed-top (occasionally skipping an extra page instead of landing on
 * the very next one) and pdf-bleed-bottom (landing alone with dead space
 * below it instead of staying wherever it naturally fit).
 */
function findOverflowingImageSrcs(container: HTMLElement, expectedSrcs: string[], bleedSrcs: Set<string>): string[] {
  const overflowing = new Set<string>();

  // Primary check: images present in the source but altogether missing
  // from the rendered output — see the doc comment above for why this is
  // the shape the bug actually takes most of the time. Bleed images are
  // skipped here (see `bleedSrcs` doc comment above) — their placement is
  // already guaranteed by CSS, so a Paged.js-side "missing" reading here is
  // never a real #271 drop for them, only the bleed itself being
  // misread as overflow.
  const renderedSrcs = new Set(
    Array.from(container.querySelectorAll('img'))
      .map((img) => img.getAttribute('src'))
      .filter((src): src is string => Boolean(src)),
  );
  expectedSrcs.forEach((src) => {
    if (bleedSrcs.has(src)) return;
    if (!renderedSrcs.has(src)) overflowing.add(src);
  });

  // Secondary check: images that DID make it into the DOM but visually
  // overflow the page content box they landed in (present-but-clipped,
  // rather than dropped outright).
  // A couple of px of slack for sub-pixel layout/rounding — not a
  // meaningful "does it fit" signal, just avoids false positives on
  // figures/images that fit exactly.
  const TOLERANCE_PX = 2;

  container.querySelectorAll('.pagedjs_page').forEach((page) => {
    // The actual page-margin content box Paged.js lays content out inside
    // — falls back to the page element itself if Paged.js's internal DOM
    // structure ever changes class names, so this degrades to "no
    // detection" rather than throwing.
    const contentBox = page.querySelector('.pagedjs_page_content') ?? page;
    const contentRect = contentBox.getBoundingClientRect();

    // Every <figure> — floated/aligned or not (image-style-side/left/right,
    // image-style-align-center, or a plain figure like the auto-appended
    // weather graphic) — checked the same way, since #271 above hits ANY
    // childless image element, not just floated ones.
    //
    // EXCEPTION: .pdf-bleed-top/.pdf-bleed-bottom figures (day/gallery
    // photos — see the "Bleed variants" rule in pdf-body-print.css) are
    // DELIBERATELY given large negative margins so they extend past this
    // exact `contentRect` box on purpose, reaching into the header/footer
    // band / page edge. That's not overflow, it's the whole point of
    // "bleed" — this check can't tell the difference, and now that
    // `bleedSrcs` already excludes these from the primary check above too
    // (see that check's comment), skipping them here as well means neither
    // check penalizes intentional, designed bleed. Matched by class (not
    // `bleedSrcs`) since this loop already has the rendered element in
    // hand and the class survives Paged.js's clone.
    page.querySelectorAll('figure').forEach((fig) => {
      if (fig.classList.contains('pdf-bleed-bottom') || fig.classList.contains('pdf-bleed-top')) return;
      const rect = fig.getBoundingClientRect();
      if (rect.bottom > contentRect.bottom + TOLERANCE_PX) {
        const src = fig.querySelector('img')?.getAttribute('src');
        if (src) overflowing.add(src);
      }
    });

    // Bare <img>s not wrapped in a <figure> (e.g. an image pasted or
    // inserted without CKEditor's figure wrapper) hit the exact same #271
    // bug and need the same check — skip ones already covered above via
    // their enclosing <figure>.
    page.querySelectorAll('img').forEach((img) => {
      if (img.closest('figure')) return;
      const rect = img.getBoundingClientRect();
      if (rect.bottom > contentRect.bottom + TOLERANCE_PX) {
        const src = img.getAttribute('src');
        if (src) overflowing.add(src);
      }
    });
  });

  return Array.from(overflowing);
}

/**
 * Marks the figures/images for the given `src`s so pdf-body-print.css's
 * `.force-page-break-before` rule sends them to a fresh page — see
 * findOverflowingImageSrcs above. Fresh pages always have their full
 * content height free, so an image forced onto one is guaranteed to fit
 * (baring an image taller than a full page, which is a separate, much
 * rarer problem) and never gets caught by either overflow bug again. A
 * floated figure keeps its float — it still wraps whatever text follows
 * it, it just always starts that wrap at the top of a page instead of
 * mid-page. Operates on a copy of the HTML string; never touches the
 * CKEditor source (`html`/`bodyHtml`) itself.
 *
 * `unfloatSrcs` is a second, smaller set: images where forcing the page
 * break ALONE still wasn't enough (see the escalation comment in
 * findOverflowingImageSrcs above — pagedjs/pagedjs#153 can make
 * break-before unreliable on a float, not just overflow-detection). For
 * those, `.force-unfloat` is added too, stripping the float so Paged.js
 * paginates the element as a plain block — which it does correctly. Every
 * src in `unfloatSrcs` is expected to already be in `breakSrcs`; both
 * classes are applied together for it.
 */
function withForcedPageBreaks(html: string, breakSrcs: Set<string>, unfloatSrcs: Set<string>): string {
  if (!breakSrcs.size || !html || !html.trim()) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src');
    if (!src || !breakSrcs.has(src)) return;
    const figure = img.closest('figure') ?? img;
    figure.classList.add('force-page-break-before');
    if (unfloatSrcs.has(src)) {
      figure.classList.add('force-unfloat');
    }
  });
  return doc.body.innerHTML;
}

let pagedjsScriptPromise: Promise<{ Previewer: new () => any }> | null = null;
function loadPagedJs(): Promise<{ Previewer: new () => any }> {
  if (window.Paged) {
    return Promise.resolve(window.Paged);
  }
  if (!pagedjsScriptPromise) {
    pagedjsScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${PAGEDJS_SCRIPT_SRC}"]`,
      );
      const script = existing ?? document.createElement('script');
      script.addEventListener('load', () => {
        if (window.Paged) resolve(window.Paged);
        else reject(new Error(`${PAGEDJS_SCRIPT_SRC} loaded but did not set window.Paged`));
      });
      script.addEventListener('error', () => {
        reject(new Error(`Could not load ${PAGEDJS_SCRIPT_SRC} (404, or the file is missing from /public)`));
      });
      if (!existing) {
        script.src = PAGEDJS_SCRIPT_SRC;
        document.head.appendChild(script);
      }
    });
  }
  return pagedjsScriptPromise;
}

/**
 * Scales its children (fixed at PAGE_DESIGN_WIDTH) down or up so they always
 * fill the available width of `outerRef`'s parent — the "make the preview
 * more responsive / stop it overflowing the screen" fix. Pure CSS transform
 * (no re-layout of the underlying content), so text stays crisp at any size.
 * The outer frame's height is kept in sync with the *scaled* content height
 * via ResizeObserver so it doesn't leave a tall blank gap below the pages.
 */
function useFitWidthScale(
  outerRef: React.RefObject<HTMLDivElement | null>,
  innerRef: React.RefObject<HTMLDivElement | null>,
  recomputeKey: unknown,
) {
  const [scale, setScale] = useState(1);
  const [naturalHeight, setNaturalHeight] = useState(0);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const recompute = () => {
      const availableWidth = outer.clientWidth;
      // Capped at 1 — shrink to fit a narrow panel, but never blow the page
      // up past its natural size. This is what keeps a wide/fullscreen view
      // looking like the original (page centered at its real size, roomy
      // margins around it) instead of stretching it edge-to-edge.
      const nextScale = availableWidth > 0 ? Math.min(1, availableWidth / PAGE_DESIGN_WIDTH) : 1;
      setScale(nextScale);
      setNaturalHeight(inner.scrollHeight);
    };

    recompute();
    const ro = new ResizeObserver(recompute);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recomputeKey]);

  return { scale, naturalHeight };
}

// ── Custom header logos (itinerary editor only) ─────────────────────────────
// pdf-body-print.css paints the page header from ONE combined image
// (itinerary-header-logos.png): the Royal Mountain Travel Nepal logo and the
// Travelife Certified logo side by side, both 52px tall with a 40px gap,
// bottom-anchored in a 74px-tall margin box. When the office uploads their
// own left and/or right logo, buildHeaderLogosCss() below produces an extra
// stylesheet that redraws that same box from two separate images using the
// exact same geometry (52px tall, 40px gap, centered as a pair, bottom-
// anchored) — an upload therefore lands exactly where the built-in logo
// was, and the real PDF (itinerary-pdf.service.ts: .pdf-header-band) uses
// the same 52px / 40px numbers. With no custom logo this returns null and
// the stylesheet is never added, so nothing changes at all.
export interface PreviewHeaderLogos {
  left?: string | null;
  right?: string | null;
}
const HEADER_LOGO_DEFAULT_LEFT = '/pdf-assets/itinerary-header-left.png';
const HEADER_LOGO_DEFAULT_RIGHT = '/pdf-assets/itinerary-header-right.png';
const HEADER_LOGO_HEIGHT_PX = 52;
const HEADER_LOGO_GAP_PX = 40;
const HEADER_BOX_HEIGHT_PX = 120; // 130px top margin minus the 10px orange bar
const HEADER_MAX_WIDTH_PX = 674; // A4 (794px) minus the 60px side margins

function measureImage(src: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function cssUrl(src: string): string {
  return `url("${src.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`;
}

async function buildHeaderLogosCss(logos: PreviewHeaderLogos | undefined): Promise<string | null> {
  if (!logos || (!logos.left && !logos.right)) return null;
  const leftSrc = logos.left || HEADER_LOGO_DEFAULT_LEFT;
  const rightSrc = logos.right || HEADER_LOGO_DEFAULT_RIGHT;
  const [l, r] = await Promise.all([measureImage(leftSrc), measureImage(rightSrc)]);
  if (!l || !r) return null; // can't measure — keep the built-in header rather than risk a broken one
  const widthL = (l.w / l.h) * HEADER_LOGO_HEIGHT_PX;
  const widthR = (r.w / r.h) * HEADER_LOGO_HEIGHT_PX;
  const total = widthL + HEADER_LOGO_GAP_PX + widthR;
  // Very wide uploads shrink the pair proportionally so it never overflows the page.
  const k = total > HEADER_MAX_WIDTH_PX ? HEADER_MAX_WIDTH_PX / total : 1;
  const logoH = HEADER_LOGO_HEIGHT_PX * k;
  return `@page {
  @top-center {
    content: "";
    background: ${cssUrl(leftSrc)} no-repeat left center, ${cssUrl(rightSrc)} no-repeat right center;
    background-size: auto ${logoH}px, auto ${logoH}px;
    width: ${total * k}px;
    height: ${HEADER_BOX_HEIGHT_PX}px;
  }
}`;
}

export function PagedPdfPreview({
  html,
  coverPage,
  onRepaginatingChange,
  headerLogos,
}: {
  html: string;
  coverPage?: React.ReactNode;
  /** Optional custom left/right header logos (itinerary editor). Omit — as
   *  every other caller does — to keep the built-in combined header image. */
  headerLogos?: PreviewHeaderLogos;
  /** Fires true right before the debounced rebuild below starts touching
   * the DOM, and false once it's fully settled again. A consuming page that
   * syncs this panel's scroll with another (see ItineraryPdfEditor) should
   * ignore 'scroll' events on this panel's scrollable ancestor while this
   * is true — see the comment above `scrollParent` below for why. */
  onRepaginatingChange?: (active: boolean) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const scaleOuterRef = useRef<HTMLDivElement>(null);
  const scaleInnerRef = useRef<HTMLDivElement>(null);
  const [isPaginating, setIsPaginating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const { scale, naturalHeight } = useFitWidthScale(scaleOuterRef, scaleInnerRef, isPaginating);

  // Track fullscreen state from the browser itself (not just our own toggle)
  // so the button/icon stays correct if the user exits via Escape or the
  // browser's own UI rather than our button.
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      wrapperRef.current.requestFullscreen().catch((err) => {
        // eslint-disable-next-line no-console
        console.error('Could not enter fullscreen', err);
      });
    }
  };

  useEffect(() => {
    let cancelled = false;
    // The off-screen container Paged.js renders the *new* pages into for
    // this run — see the comment below on why this exists. Tracked here
    // (not just a local variable inside the async closure) so the effect's
    // cleanup can remove it if the run is cancelled mid-flight.
    let staging: HTMLDivElement | null = null;

    const timer = setTimeout(async () => {
      if (!targetRef.current) return;
      setIsPaginating(true);
      onRepaginatingChange?.(true);
      setError(null);
      try {
        const pagedGlobal = await loadPagedJs().catch((err: any) => {
          pagedjsScriptPromise = null; // allow a retry on the next run if this attempt failed
          throw new Error(
            `Could not load Paged.js (${err?.message ?? err}). ` +
            `Make sure node_modules/pagedjs/dist/paged.js has been copied to ` +
            `public${PAGEDJS_SCRIPT_SRC} and restart the dev server.`,
          );
        });
        const { Previewer } = pagedGlobal;
        if (!Previewer) {
          throw new Error(`${PAGEDJS_SCRIPT_SRC} loaded but window.Paged.Previewer is missing — check the installed version.`);
        }
        if (cancelled || !targetRef.current) return;

        // Confirm the print stylesheet Paged.js needs is actually reachable —
        // a 404 here (wrong path, or the file missing from /public) makes
        // Paged.js fail to lay out pages with no obvious error otherwise.
        try {
          const cssCheck = await fetch('/pdf-assets/pdf-body-print.css?v=20261224', { method: 'GET' });
          if (!cssCheck.ok) {
            throw new Error(`/pdf-assets/pdf-body-print.css returned ${cssCheck.status}`);
          }
        } catch (cssErr: any) {
          throw new Error(`Could not load the print stylesheet: ${cssErr?.message ?? cssErr}`);
        }

        // Rewrite the HTML so every <img> carries real width/height
        // attributes before Paged.js ever sees it — see the doc comment
        // above withImageDimensions() for why this (not just cache-warming)
        // is what actually keeps trailing images from collapsing to
        // 0-height and getting dropped from the output.
        const paginatedHtml = await withImageDimensions(tidyDayByDayHtml(html));
        if (cancelled || !targetRef.current) return;

        // Every image src present in the SOURCE content being laid out this
        // run — computed once, up front, from `paginatedHtml` itself (not
        // from any rendered output). This is what findOverflowingImageSrcs
        // compares the rendered pages against to catch images Paged.js
        // silently drops entirely (see its doc comment above) rather than
        // just clips. Doesn't need to be recomputed per pass below — the
        // underlying source/srcs never change between passes, only which
        // images get force-page-break-before / force-unfloat added.
        const expectedImageSrcs = Array.from(
          new DOMParser().parseFromString(paginatedHtml, 'text/html').querySelectorAll('img'),
        )
          .map((img) => img.getAttribute('src'))
          .filter((src): src is string => Boolean(src));

        // Every image src that lives inside a pdf-bleed-top/bottom/center
        // figure in the SOURCE content — see findOverflowingImageSrcs's
        // `bleedSrcs` doc comment for why these are excluded from its
        // overflow checks entirely (their placement is already guaranteed
        // by CSS, not something the JS escalation loop should second-guess).
        // Derived once, up front, same as expectedImageSrcs — the source
        // doesn't change between passes below.
        const bleedImageSrcs = new Set(
          Array.from(
            new DOMParser().parseFromString(paginatedHtml, 'text/html')
              .querySelectorAll('figure.pdf-bleed-top img, figure.pdf-bleed-bottom img, figure.pdf-bleed-center img'),
          )
            .map((img) => img.getAttribute('src'))
            .filter((src): src is string => Boolean(src)),
        );

        // Left/right/side-aligned images are floated so text genuinely
        // wraps around them (see pdf-body-print.css) — but Paged.js has an
        // upstream bug (pagedjs/pagedjs#153, see findOverflowingImageSrcs
        // above) where a floated figure that doesn't fit the remaining
        // space on its page just gets silently dropped instead of flowing
        // to the next page. Separately (pagedjs/pagedjs#271), ANY image —
        // floated or not, including the auto-appended weather graphic —
        // can get silently discarded the same way if it overflows, since
        // an <img> is a childless element and Paged.js only flows
        // *overflowing* childless elements onto a new page unreliably.
        // There's no way to know in advance which images (if any) that'll
        // hit, since it depends on exactly where pagination lands them —
        // so this lays the document out, checks the *actual rendered
        // result* for any image that got caught by either bug, and if it
        // finds one, forces that specific image onto a fresh page and lays
        // out again. Every image that already fits where it landed is left
        // completely untouched — still floated/wrapping text if it was,
        // and critically, the weather graphic is NOT unconditionally
        // exiled to its own page anymore: it only moves if it genuinely
        // doesn't fit the space left above it.
        //
        // Two-stage escalation per image (see withForcedPageBreaks and
        // findOverflowingImageSrcs's doc comments): a floated figure first
        // gets `.force-page-break-before` alone, keeping its text-wrap. If
        // it's STILL missing/overflowing on the pass after that (i.e.
        // break-before itself wasn't honored on the float — the sharper
        // edge of #153), it gets escalated to ALSO `.force-unfloat` on the
        // next pass, which reliably fixes it at the cost of that one
        // image's text-wrap. Non-floated images (e.g. the weather graphic)
        // are normally fixed by the first stage alone.
        //
        // Bounded to a handful of passes: each pass can only add more
        // forced breaks/unfloats, never remove them, so this always
        // converges — the cap just guards against looping forever if some
        // future Paged.js/CSS change makes an image "overflow" even after
        // both stages (e.g. an image genuinely taller than one page).
        const MAX_LAYOUT_PASSES = 5;
        const forcedBreakSrcs = new Set<string>();
        const forcedUnfloatSrcs = new Set<string>();
        let finalStaging: HTMLDivElement | null = null;
        let finalPageCount = 0;

        for (let pass = 0; pass < MAX_LAYOUT_PASSES; pass++) {
          const passHtml = withForcedPageBreaks(paginatedHtml, forcedBreakSrcs, forcedUnfloatSrcs);

          // Render the new pages into a detached, off-screen container
          // rather than clearing/rebuilding the *visible* targetRef in
          // place. Paged.js takes real async time here (the awaits above,
          // plus its own layout passes) — the previous version cleared
          // targetRef's innerHTML right before that work started, so the
          // visible preview sat empty for the whole stretch. An empty
          // container has ~0 scrollHeight, which forces the browser to
          // immediately clamp the panel's scrollTop to 0 — that's the
          // visible "jumps to the top" on every keystroke pause, followed
          // by handlePreviewRepaginatingChange snapping it back down once
          // done (the "goes up and down a lot" the user was seeing).
          // Building off-screen and swapping the finished result into
          // targetRef in one synchronous DOM operation means the old
          // pages (and the current scroll position) stay visible the
          // entire time — there's nothing to jump, because the container
          // is never empty while it's on screen.
          staging = document.createElement('div');
          staging.style.position = 'fixed';
          staging.style.top = '-99999px';
          staging.style.left = '0';
          staging.style.width = `${PAGE_DESIGN_WIDTH}px`;
          staging.style.visibility = 'hidden';
          staging.style.pointerEvents = 'none';
          document.body.appendChild(staging);

          const previewer = new Previewer();
          // Extra header-logo stylesheet, only when custom logos were
          // uploaded — see buildHeaderLogosCss above. A pseudo-URL keyed
          // object is how Paged.js accepts inline CSS text.
          const headerLogosCss = await buildHeaderLogosCss(headerLogos);
          const flow = await previewer.preview(
            passHtml && passHtml.trim()
              ? passHtml
              : '<p style="color:#94a3b8">Start typing on the left to see the paginated document here…</p>',
            headerLogosCss
              ? ['/pdf-assets/pdf-body-print.css?v=20261224', { '/pdf-assets/header-logos-override.css': headerLogosCss }]
              : ['/pdf-assets/pdf-body-print.css?v=20261224'],
            staging,
          );

          if (cancelled || !targetRef.current) {
            staging.remove();
            staging = null;
            return;
          }

          // preview() can resolve without throwing yet still produce zero
          // pages (e.g. malformed HTML, or a stylesheet parse error
          // Paged.js swallows internally) — catch that case explicitly
          // instead of leaving a silent blank panel.
          const pageCount = flow?.total ?? staging.querySelectorAll('.pagedjs_page').length;
          if (!pageCount) {
            staging.remove();
            staging = null;
            throw new Error('Paged.js produced 0 pages from the current content — check the HTML for unclosed tags.');
          }

          const overflowingSrcs = findOverflowingImageSrcs(staging, expectedImageSrcs, bleedImageSrcs);
          // Anything already escalated to force-unfloat that's STILL
          // overflowing is treated as unfixable within our budget (both
          // stages tried) — don't keep re-queuing it pass after pass, or
          // it'd just burn the remaining budget without making progress.
          const newlyOverflowing = overflowingSrcs.filter((src) => !forcedUnfloatSrcs.has(src));

          if (newlyOverflowing.length && pass < MAX_LAYOUT_PASSES - 1) {
            newlyOverflowing.forEach((src) => {
              if (forcedBreakSrcs.has(src)) {
                // Stage 1 (break-before alone, float kept) was already
                // tried for this image and it's STILL missing/overflowing
                // — escalate to stage 2 (also strip the float).
                forcedUnfloatSrcs.add(src);
              } else {
                // First time seeing this image overflow — try the
                // text-wrap-preserving fix first.
                forcedBreakSrcs.add(src);
              }
            });
            staging.remove();
            staging = null;
            continue;
          }

          // Either nothing overflowed, or we've hit the pass cap — this is
          // the layout we're going with. Hand ownership of `staging` to
          // `finalStaging` so the outer cleanup below doesn't remove it.
          finalStaging = staging;
          staging = null;
          finalPageCount = pageCount;
          break;
        }

        if (cancelled || !targetRef.current) {
          finalStaging?.remove();
          return;
        }
        if (!finalStaging || !finalPageCount) {
          finalStaging?.remove();
          throw new Error('Paged.js could not produce a stable layout for the current content.');
        }

        // Single synchronous swap — old and new content never co-exist as
        // "container is empty" at any point the browser can paint.
        targetRef.current.replaceChildren(...Array.from(finalStaging.childNodes));
        finalStaging.remove();
      } catch (err: any) {
        // eslint-disable-next-line no-console
        console.error('Paged.js pagination failed', err);
        if (!cancelled) setError(err?.message ?? String(err));
      } finally {
        if (staging) {
          staging.remove();
          staging = null;
        }
        if (!cancelled) {
          setIsPaginating(false);
          onRepaginatingChange?.(false);
        }
      }
    }, 500); // debounce so we don't re-paginate on every keystroke

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (staging) {
        staging.remove();
        staging = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, headerLogos?.left ?? '', headerLogos?.right ?? '']);

  return (
    <div ref={wrapperRef} className={`relative ${isFullscreen ? 'bg-slate-100 overflow-auto h-full w-full' : ''}`}>
      <button
        type="button"
        onClick={toggleFullscreen}
        className="absolute top-3 right-3 z-30 flex items-center gap-1.5 bg-white border border-slate-200 rounded-full px-3 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm hover:bg-slate-50 hover:border-slate-300 transition-colors"
        title={isFullscreen ? 'Exit full page view' : 'View full page'}
      >
        {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        {isFullscreen ? 'Exit full page' : 'View full page'}
      </button>

      {isPaginating && (
        <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 bg-white/90 border border-slate-200 rounded-full px-2.5 py-1 text-[10px] text-slate-500 shadow-sm">
          <Loader2 className="w-3 h-3 animate-spin" />
          Repaginating…
        </div>
      )}

      {error && (
        <div className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
          <p className="text-xs font-semibold text-rose-700 mb-1">Preview failed to render</p>
          <p className="text-[11px] text-rose-600 font-mono whitespace-pre-wrap break-words">{error}</p>
        </div>
      )}

      {/* Fit-to-width scaling frame — shrinks the fixed-width A4 pages to
         match this panel's width by default, and rescales live as the
         panel/window resizes or fullscreen is toggled. `overflow-x-auto`
         (rather than `-hidden`) so that if the scale calculation is ever
         stale (e.g. right after a resize, before the ResizeObserver has
         re-measured) the page becomes horizontally scrollable instead of
         being clipped — the user can always reach the full page width.
         Never `overflow-y`/height-capped, so a stale measurement can only
         ever leave a little extra/missing whitespace below the pages. */}
      <div ref={scaleOuterRef} className="w-full overflow-x-auto">
        <div
          ref={scaleInnerRef}
          style={{
            width: PAGE_DESIGN_WIDTH,
            transform: `scale(${scale})`,
            transformOrigin: 'top center',
            marginLeft: 'auto',
            marginRight: 'auto',
            // `transform` doesn't change the element's own layout size, so
            // without this the browser would still reserve the natural
            // (un-scaled) height below it, leaving a tall blank gap
            // whenever scale < 1. Pull that reserved space back up to
            // match what's actually visible.
            marginBottom: naturalHeight * (scale - 1),
          }}
        >
          {/* Rendered inside this same wrapper (not as a sibling in the parent
             page) so that requestFullscreen() below — which only shows the
             element it's called on plus its descendants — actually includes
             the cover page when the user clicks "View full page".
             The wrapping div itself carries no styling — it's purely a
             stable hook (`.pagedjs-cover-page`) so an ancestor (the editor
             page's scroll-sync effect) can measure the cover's actual
             rendered height and treat it as a fixed offset, since the
             CKEditor panel has no equivalent cover content to scroll past. */}
          <div className="pagedjs-cover-page">{coverPage}</div>

          <div ref={targetRef} className="pagedjs-target" />
        </div>
      </div>

      <style jsx global>{`
        .pagedjs-target .pagedjs_pages {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
          /* Extra top padding (was 20px) so the floating "View full page" /
             "Repaginating…" pills — absolutely positioned at top-3 over this
             wrapper — don't sit on top of the document's own header logo
             band on page 1, especially in the fullscreen "full page" view. */
          padding: 56px 0 40px;
        }
        .pagedjs-target .pagedjs_page {
          background: white;
          box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08), 0 8px 24px rgba(15, 23, 42, 0.08);
          border-radius: 2px;
        }
      `}</style>
    </div>
  );
}