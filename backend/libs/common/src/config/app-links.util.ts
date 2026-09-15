/**
 * Builds an absolute, clickable frontend URL for links sent in emails and
 * in-app notifications (itinerary "Verify & Lock" requests/decisions,
 * comment-thread notifications, booking comment notifications, etc).
 *
 * Mirrors the FRONTEND_URL convention already used by
 * itinerary-pdf.service.ts and AuthService#resolveFrontendUrl — same env
 * var, same localhost:3005 fallback for local dev — so every part of the
 * app agrees on what a "frontend URL" looks like.
 *
 * This intentionally does NOT trust a request's Origin/Referer header the
 * way AuthService#resolveFrontendUrl does: emails and background
 * notification jobs have no request context to draw an Origin from, and a
 * single canonical FRONTEND_URL is exactly what belongs in a link that
 * outlives the request that triggered it.
 *
 * Root cause this fixes: the "Verify & Lock" email used to build its link
 * with `${process.env.APP_BASE_URL ?? ''}/itinerary/plan/${id}` —
 * APP_BASE_URL was never set anywhere in this project, so the link
 * silently fell back to a bare relative path like
 * `/itinerary/plan/f60e8cdc-...`. Outlook doesn't recognise a leading-
 * slash path as a URL and rewrites it as a local/UNC file path, which is
 * what triggered the "This location may be unsafe" prompt. Using
 * FRONTEND_URL (the variable this codebase actually sets) fixes that.
 */
export function buildFrontendUrl(path: string): string {
  const base = (process.env.FRONTEND_URL ?? 'http://localhost:3005').replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}