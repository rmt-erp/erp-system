import { ConfigService } from '@nestjs/config';

/**
 * Origins that are always trusted, regardless of environment. Keeps local
 * development working out of the box even before any env vars are set.
 */
const DEFAULT_LOCAL_ORIGINS = ['http://localhost:3005', 'http://localhost:3000'];

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

/**
 * Builds the full list of trusted frontend origins for this deployment by
 * merging:
 *  - FRONTEND_URLS (comma-separated, preferred going forward)
 *  - CORS_ORIGIN   (legacy single-origin var, still honoured)
 *  - the hard-coded local dev defaults
 *
 * This is the single source of truth used both for CORS (main.ts) and for
 * building links that get emailed to users (password reset, email
 * verification, etc.) — so a URL is only ever considered "trusted" in one
 * place.
 */
export function getAllowedFrontendOrigins(configService: ConfigService): string[] {
  const fromList = (configService.get<string>('FRONTEND_URLS', '') || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const legacySingle = configService.get<string>('CORS_ORIGIN', '');

  const origins = [...fromList, legacySingle, ...DEFAULT_LOCAL_ORIGINS]
    .filter((o): o is string => !!o)
    .map(normalizeOrigin);

  return Array.from(new Set(origins));
}

/**
 * Given the Origin (or Referer) header sent by the browser that made the
 * request, resolve which frontend base URL should be used to build a
 * clickable link (e.g. in a password reset email).
 *
 * Only origins in `allowedOrigins` are ever returned as-is — this prevents
 * an attacker-supplied Origin/Referer header from being used to build
 * phishing links containing a real reset token. Anything not on the
 * allowlist falls back to `defaultOrigin`.
 */
export function resolveFrontendOrigin(
  requestOrigin: string | undefined | null,
  allowedOrigins: string[],
  defaultOrigin: string,
): string {
  if (!requestOrigin) return normalizeOrigin(defaultOrigin);

  const normalizedRequestOrigin = normalizeOrigin(requestOrigin);
  const match = allowedOrigins.find(
    (o) => o.toLowerCase() === normalizedRequestOrigin.toLowerCase(),
  );

  return match ?? normalizeOrigin(defaultOrigin);
}

/**
 * Extracts an "origin" (scheme + host + port, no path) from a request's
 * Origin header, falling back to parsing it out of the Referer header.
 * Browsers always send Origin on fetch/XHR POSTs, but we fall back to
 * Referer to be defensive (e.g. some proxies strip Origin on same-site
 * navigations).
 */
export function extractOriginFromHeaders(headers: {
  origin?: string | string[];
  referer?: string | string[];
  referrer?: string | string[];
}): string | undefined {
  const origin = Array.isArray(headers.origin) ? headers.origin[0] : headers.origin;
  if (origin) return origin;

  const referer = Array.isArray(headers.referer)
    ? headers.referer[0]
    : headers.referer ?? (Array.isArray(headers.referrer) ? headers.referrer[0] : headers.referrer);

  if (!referer) return undefined;

  try {
    const url = new URL(referer);
    return url.origin;
  } catch {
    return undefined;
  }
}
