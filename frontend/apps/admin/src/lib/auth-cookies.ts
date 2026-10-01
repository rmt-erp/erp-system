/**
 * Token cookie helpers. Kept free of any other app imports so both the axios
 * client and the auth helpers can use it without creating a circular import.
 */

export const TOKEN_COOKIE = "token";
export const REFRESH_COOKIE = "refreshToken";
export const AUTH_STORE_COOKIE = "auth-store";

/** Lifetime of the refresh token cookie (matches the backend's JWT_REFRESH_EXPIRES_IN default of 7d). */
export const REFRESH_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT";

function cookieFlags(): string {
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  return `; path=/; SameSite=Lax${secure}`;
}

export function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function getTokenFromCookie(): string | null {
  return getCookie(TOKEN_COOKIE);
}

export function getRefreshTokenFromCookie(): string | null {
  return getCookie(REFRESH_COOKIE);
}

export function setTokenCookies(tokens: {
  accessToken: string;
  refreshToken: string;
}): void {
  if (typeof document === "undefined") return;
  // The access-token cookie deliberately lives as long as the refresh token
  // (not just the ~1 day the JWT itself is valid). Previously it vanished the
  // moment the JWT expired, so the edge proxy immediately treated the user as
  // logged-out and the (valid) refresh token could never be used. An expired
  // access token is now simply exchanged for a new one on the first 401.
  const flags = cookieFlags();
  document.cookie = `${TOKEN_COOKIE}=${encodeURIComponent(tokens.accessToken)}${flags}; max-age=${REFRESH_MAX_AGE_SECONDS}`;
  document.cookie = `${REFRESH_COOKIE}=${encodeURIComponent(tokens.refreshToken)}${flags}; max-age=${REFRESH_MAX_AGE_SECONDS}`;
}

export function clearTokenCookies(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${TOKEN_COOKIE}=; path=/; ${EXPIRED}`;
  document.cookie = `${REFRESH_COOKIE}=; path=/; ${EXPIRED}`;
  document.cookie = `${AUTH_STORE_COOKIE}=; path=/; ${EXPIRED}`;
  try {
    window.localStorage.removeItem(AUTH_STORE_COOKIE);
  } catch {
    /* localStorage blocked — nothing to clear */
  }
}
