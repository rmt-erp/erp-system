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

export function PagedPdfPreview({
  html,
  coverPage,
  onRepaginatingChange,
}: {
  html: string;
  coverPage?: React.ReactNode;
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
          const cssCheck = await fetch('/pdf-assets/pdf-body-print.css', { method: 'GET' });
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
        const paginatedHtml = await withImageDimensions(html);
        if (cancelled || !targetRef.current) return;

        // Render the new pages into a detached, off-screen container rather
        // than clearing/rebuilding the *visible* targetRef in place. Paged.js
        // takes real async time here (the awaits above, plus its own layout
        // passes) — the previous version cleared targetRef's innerHTML right
        // before that work started, so the visible preview sat empty for the
        // whole stretch. An empty container has ~0 scrollHeight, which forces
        // the browser to immediately clamp the panel's scrollTop to 0 — that's
        // the visible "jumps to the top" on every keystroke pause, followed by
        // handlePreviewRepaginatingChange snapping it back down once done
        // (the "goes up and down a lot" the user was seeing). Building
        // off-screen and swapping the finished result into targetRef in one
        // synchronous DOM operation means the old pages (and the current
        // scroll position) stay visible the entire time — there's nothing to
        // jump, because the container is never empty while it's on screen.
        staging = document.createElement('div');
        staging.style.position = 'fixed';
        staging.style.top = '-99999px';
        staging.style.left = '0';
        staging.style.width = `${PAGE_DESIGN_WIDTH}px`;
        staging.style.visibility = 'hidden';
        staging.style.pointerEvents = 'none';
        document.body.appendChild(staging);

        const previewer = new Previewer();
        const flow = await previewer.preview(
          paginatedHtml && paginatedHtml.trim()
            ? paginatedHtml
            : '<p style="color:#94a3b8">Start typing on the left to see the paginated document here…</p>',
          ['/pdf-assets/pdf-body-print.css'],
          staging,
        );

        if (cancelled || !targetRef.current) {
          staging.remove();
          staging = null;
          return;
        }

        // preview() can resolve without throwing yet still produce zero
        // pages (e.g. malformed HTML, or a stylesheet parse error Paged.js
        // swallows internally) — catch that case explicitly instead of
        // leaving a silent blank panel.
        const pageCount = flow?.total ?? staging.querySelectorAll('.pagedjs_page').length;
        if (!pageCount) {
          staging.remove();
          staging = null;
          throw new Error('Paged.js produced 0 pages from the current content — check the HTML for unclosed tags.');
        }

        // Single synchronous swap — old and new content never co-exist as
        // "container is empty" at any point the browser can paint.
        targetRef.current.replaceChildren(...Array.from(staging.childNodes));
        staging.remove();
        staging = null;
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
  }, [html]);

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