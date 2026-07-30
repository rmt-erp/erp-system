import { existsSync, readFileSync } from 'fs';
import { extname, join } from 'path';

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