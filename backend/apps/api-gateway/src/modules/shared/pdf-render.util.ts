import { existsSync, readFileSync } from 'fs';
import { extname, join } from 'path';

/**
 * ── Header/footer/cover brand-asset resolution ──────────────────────────────
 *
 * itinerary-pdf.service.ts and booking-pdf.service.ts each hardcoded a
 * single guessed asset directory:
 *
 *   const ASSET_DIR = join(__dirname, '..', '..', '..', 'assets', 'pdf-template');
 *
 * That one guess ("go up 3 directories from this compiled file, then into
 * assets/pdf-template") only happens to be right for one specific build
 * layout. The moment the actual layout differs even slightly — e.g. `tsc`/
 * `nest build` only ever compiles `.ts` → `.js`, it does NOT copy image
 * assets into `dist/` unless a build step explicitly does so, so
 * `dist/modules/.../services/../../../assets/pdf-template` frequently just
 * doesn't exist even though the *source* `backend/assets/pdf-template` does
 * — this silently resolves to a missing file. `assetDataUri()` then quietly
 * returned `''` for that filename, which becomes `<img src="">` in the
 * header/footer template. Puppeteer renders that as nothing at all — not a
 * broken-image icon, just blank — which is exactly "the header and footer
 * are not showing up in the downloaded PDF" with no error anywhere obvious.
 *
 * Fix: instead of one hardcoded guess, try every layout we might plausibly
 * be running under (dev via ts-node, compiled to dist/, run from a
 * different cwd, one extra/one fewer nesting level after a build tweak,
 * etc.) and use whichever one actually has the file. Resolved once per
 * caller directory and cached, so this cost is paid a handful of times
 * total, not per-request. If genuinely nothing is found, this now logs a
 * loud, actionable `console.error` (old code only warned) listing every
 * path it tried, instead of failing silently.
 */
const resolvedAssetCache = new Map<string, string>();

function resolvePdfTemplateAssetDir(callerDir: string): { dir: string; candidates: string[] } {
  const candidates = [
    // Original assumption: <backend-root>/assets/pdf-template, reached by
    // going up out of modules/<module>/services.
    join(callerDir, '..', '..', '..', 'assets', 'pdf-template'),
    // One extra nesting level (e.g. a dist/ layout one level deeper than expected).
    join(callerDir, '..', '..', '..', '..', 'assets', 'pdf-template'),
    // cwd-relative — covers `node dist/main.js` run from the backend's own
    // root directory, the normal way a built Nest app is started.
    join(process.cwd(), 'assets', 'pdf-template'),
    join(process.cwd(), 'dist', 'assets', 'pdf-template'),
    join(process.cwd(), 'backend', 'assets', 'pdf-template'),
    // Dev run via ts-node/nodemon straight out of src/.
    join(process.cwd(), 'src', 'assets', 'pdf-template'),
  ];
  const found = candidates.find((dir) => existsSync(dir));
  return { dir: found ?? candidates[0], candidates };
}

/**
 * Resolves one PDF-template brand asset (header logo, footer strip, etc.)
 * to an embeddable `data:` URI, trying every plausible asset-directory
 * layout. Cached per (callerDir, filename) after the first lookup.
 *
 * @param callerDir Pass the calling service's own `__dirname` — the asset
 *   layout is resolved relative to where that file actually lives on disk,
 *   not relative to this shared util file.
 */
export function pdfTemplateAssetDataUri(callerDir: string, filename: string, mime: string): string {
  const cacheKey = `${callerDir}::${filename}`;
  const cached = resolvedAssetCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const { dir, candidates } = resolvePdfTemplateAssetDir(callerDir);
  const p = join(dir, filename);
  if (!existsSync(p)) {
    // eslint-disable-next-line no-console
    console.error(
      `[pdf-render] Missing PDF template asset "${filename}" — it will render ` +
        `blank in the header/footer/cover until this is fixed. Tried:\n` +
        candidates.map((c) => `  - ${join(c, filename)}`).join('\n') +
        `\nMake sure "assets/pdf-template" is deployed next to your compiled ` +
        `output (tsc/nest build does not copy non-.ts files by default — add ` +
        `a copy step, e.g. a "postbuild" script or a nest-cli.json "assets" entry).`,
    );
    resolvedAssetCache.set(cacheKey, '');
    return '';
  }
  const uri = `data:${mime};base64,${readFileSync(p).toString('base64')}`;
  resolvedAssetCache.set(cacheKey, uri);
  return uri;
}

/**
 * Must match `join(process.cwd(), 'uploads')` in main.ts's
 * `app.useStaticAssets(...)` call and the `UPLOAD_ROOT` constants in
 * ItineraryController / BookingsController — this is the same folder every
 * uploaded PDF image (cover photo, per-day gallery image, CKEditor content
 * image) is actually written to on disk.
 */
const UPLOAD_ROOT = join(process.cwd(), 'uploads');

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

function mimeFor(filePath: string): string {
  return MIME_BY_EXT[extname(filePath).toLowerCase()] || 'application/octet-stream';
}

/**
 * Every uploaded PDF image is saved to local disk under UPLOAD_ROOT and
 * served back out publicly as an absolute "https://your-domain/static/
 * <sub-dir>/<file>" URL (see ItineraryController#uploadImage /
 * BookingsController's equivalent) — that public URL is what actually gets
 * persisted in the database and shown in the browser preview.
 *
 * Puppeteer, however, runs as a headless browser process on this same
 * server, and asking it to fetch that same "public" URL back over the
 * network is exactly the kind of request that quietly fails in production:
 * the container/VM often can't resolve or "hairpin" back to its own public
 * domain, a reverse proxy in front may reject a request with no real
 * browser Origin/Referer, or a self-signed/invalid cert makes headless
 * Chrome refuse the connection outright — all while the exact same URL
 * loads perfectly fine in an actual browser tab elsewhere. None of that
 * surfaces as a clear error in the PDF; the image just silently never
 * shows up.
 *
 * Since the file being requested over the network is, in every one of
 * these cases, already sitting right there on this server's own disk, the
 * fix is to skip the network round-trip entirely: recognize our own
 * "/static/<sub-dir>/<file>" shape (regardless of hostname/protocol — so
 * this works whether the DB has an http or https URL, localhost, the VPS's
 * domain, or a differently-configured API_BASE_URL) and read the file
 * directly from UPLOAD_ROOT, embedding it as a data URI instead.
 */
function localFileDataUri(url: string): string | null {
  let pathname: string;
  try {
    // The base URL here is only there to satisfy the URL constructor when
    // `url` is already root-relative ("/static/..."); it's discarded — we
    // only ever read `.pathname` back out.
    pathname = new URL(url, 'http://placeholder.local').pathname;
  } catch {
    return null;
  }

  const marker = '/static/';
  const idx = pathname.indexOf(marker);
  if (idx === -1) return null;

  const relative = decodeURIComponent(pathname.slice(idx + marker.length));
  const filePath = join(UPLOAD_ROOT, relative);
  // Guard against a crafted "../../etc/passwd"-style path escaping UPLOAD_ROOT.
  if (!filePath.startsWith(UPLOAD_ROOT)) return null;
  if (!existsSync(filePath)) return null;

  return `data:${mimeFor(filePath)};base64,${readFileSync(filePath).toString('base64')}`;
}

const RENDER_BASE_URL = process.env.API_BASE_URL || `http://localhost:${process.env.APP_PORT ?? '3001'}`;

/**
 * Resolves any image src (cover photo, gallery image, CKEditor content
 * image) to something Puppeteer is guaranteed to be able to render:
 *   1. Already a data URI → left untouched.
 *   2. One of our own "/static/..." uploads (whether it arrived as a full
 *      "https://domain/static/..." URL or a bare "/static/..." path) → read
 *      straight off disk and embedded as a data URI (see localFileDataUri
 *      above). This is the fix for "images don't come through in the PDF".
 *   3. Some other root-relative path ("/foo/bar.png") → absolutized against
 *      this API's own base URL, in case it's ever a genuinely different
 *      local route that isn't under /static.
 *   4. Any other absolute http(s) URL (a truly external image host, e.g. a
 *      third-party CDN) → left as-is; Puppeteer fetches it over the network
 *      like a real browser would.
 */
export function resolveImageSrcForRender(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('data:')) return url;

  const local = localFileDataUri(url);
  if (local) return local;

  if (/^https?:\/\//i.test(url)) return url; // already a fully-qualified external URL
  if (url.startsWith('/')) return `${RENDER_BASE_URL}${url}`;
  return url;
}

/** Same resolution, applied to every <img src="..."> inside an HTML string (e.g. CKEditor body content). */
export function rewriteHtmlImgSrcsForRender(html: string): string {
  if (!html) return html;
  return html.replace(/(<img\b[^>]*\bsrc=")([^"]*)(")/gi, (_match, prefix, src, suffix) => {
    const resolved = resolveImageSrcForRender(src);
    return `${prefix}${resolved ?? src}${suffix}`;
  });
}

/**
 * `page.setContent({ waitUntil: 'networkidle0' })` only guarantees the
 * network has gone quiet — it does NOT guarantee every already-fetched
 * <img> has actually finished decoding and painting yet, especially for a
 * large full-bleed cover photo (`position: absolute; inset: 0`) or a
 * content image dropped mid-body. That gap is exactly the kind of thing
 * that renders fine most of the time but occasionally ships a PDF with a
 * missing/blank image under load — this closes it by explicitly waiting on
 * every image's load (or error) event before the page is snapshotted via
 * `.pdf()`. A generous but bounded timeout keeps one broken/slow image src
 * from hanging the whole render forever.
 */
/**
 * `page.setContent(html, { waitUntil: 'networkidle0' })` only resolves once
 * the page has gone a full 500ms with zero in-flight network requests. Every
 * image WE control (header/footer/cover/weather graphic, and any content
 * image uploaded through our own `/static/...` endpoint) is already inlined
 * to a `data:` URI before this is ever called — see
 * resolveImageSrcForRender / rewriteHtmlImgSrcsForRender above — so none of
 * those can hold this open.
 *
 * The one thing that CAN still be an in-flight request when this is called
 * is a genuinely external image the office pasted straight into the CKEditor
 * body (a URL from some other website, not run through our upload flow —
 * see resolveImageSrcForRender's doc comment, branch 4). If that host is
 * slow, offline, or a dead link, the request may never resolve *or error*,
 * and Puppeteer just sits there until its own default 30s navigation
 * timeout fires — which surfaces as a bare, unhelpful `TimeoutError:
 * Navigation timeout of 30000 ms exceeded` and fails the entire PDF
 * download (see ItineraryController#downloadLivePdf /
 * BookingsController's equivalent), even though every image WE control
 * loaded instantly.
 *
 * Fix: still attempt networkidle0 first — a live-but-slow external image
 * deserves a real chance to load — but bound that attempt well under
 * Puppeteer's own 30s ceiling so a dead one fails fast and predictably
 * instead of hanging the whole request. If it times out, fall back to
 * `domcontentloaded` (no network dependency at all — cannot hang) so the
 * render always makes forward progress; `waitForImagesToLoad` below still
 * gives any slow-but-alive image its own bounded (8s) last chance before the
 * page is snapshotted, so this only actually loses an image that was never
 * going to load anyway.
 */
export async function setPdfPageContent(page: any, html: string, networkIdleTimeoutMs = 12000): Promise<void> {
  try {
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: networkIdleTimeoutMs });
  } catch (err: any) {
    if (err?.name !== 'TimeoutError') throw err;
    // eslint-disable-next-line no-console
    console.warn(
      `[pdf-render] setContent networkidle0 timed out after ${networkIdleTimeoutMs}ms — this document ` +
        `likely references a slow/unreachable external image. Falling back to a network-independent ` +
        `render so the download still completes; that image may come through blank.`,
    );
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
  }
}

export async function waitForImagesToLoad(page: any): Promise<void> {
  await page.evaluate(() => {
    const imgs = Array.from(document.images);
    return Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 8000);
        });
      }),
    );
  });
}

/**
 * Uploaded photos are inlined at full camera resolution (often 4000-8000px wide). Chromium then has to write every
 * one of those pixels into the PDF, which makes `page.pdf()` slow or run out of memory — the "Download failed" seen
 * after adding photos. This redraws any oversized inlined photo at print resolution before the snapshot. Only this
 * render is affected; the uploaded file is untouched. Call it after waitForImagesToLoad().
 *
 * The function passed to page.evaluate() deliberately avoids async/await, so no compiler helper is needed in the page.
 */
export async function downscaleOversizedImages(page: any, maxEdgePx = 2400): Promise<void> {
  await page.evaluate((maxEdge: number) => {
    const shrink = (img: HTMLImageElement): Promise<void> => {
      const match = /^data:(image\/(?:jpeg|png|webp));/.exec(img.src);
      const longest = Math.max(img.naturalWidth, img.naturalHeight);
      if (!match || longest <= maxEdge) return Promise.resolve();
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.naturalWidth * maxEdge) / longest));
        canvas.height = Math.max(1, Math.round((img.naturalHeight * maxEdge) / longest));
        const ctx = canvas.getContext('2d');
        if (!ctx) return Promise.resolve();
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        // JPEG is far smaller, but has no transparency — keep PNG for pictures that use it (e.g. logos).
        let transparent = false;
        if (match[1] !== 'image/jpeg') {
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          for (let i = 3; i < pixels.length; i += 4) {
            if (pixels[i] < 255) {
              transparent = true;
              break;
            }
          }
        }
        const src = transparent ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86);
        return new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
          img.src = src;
        });
      } catch {
        return Promise.resolve(); // keep the original picture
      }
    };
    // One at a time, so a page full of big photos is not decoded into canvases all at once.
    return Array.from(document.images).reduce((done, img) => done.then(() => shrink(img)), Promise.resolve());
  }, maxEdgePx);
}