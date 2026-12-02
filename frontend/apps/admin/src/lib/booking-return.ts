/**
 * Remembers the last page the user was on OUTSIDE the booking's own pages (All Bookings with its view / itinerary,
 * a department dashboard, a customer, a task list …), so the Back button of the booking detail page can take them
 * back to exactly where they came from. Kept in sessionStorage (per browser tab). Written by
 * components/layout/booking-return-tracker.tsx, read by the booking detail page.
 */
const KEY = 'booking-return-to';

/** Pages that belong to a booking itself (detail, edit, revisions, new) — never a place to go "back" to. */
export function isBookingOwnPage(pathname: string): boolean {
  return /^\/bookings\/(?!trash(\/|$))[^/]+/.test(pathname);
}

export function rememberBookingReturn(path: string): void {
  try {
    if (typeof window === 'undefined') return;
    if (!path.startsWith('/') || path.startsWith('//')) return;
    window.sessionStorage.setItem(KEY, path);
  } catch {
    /* storage unavailable — Back simply falls back to the bookings page */
  }
}

export function getBookingReturn(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const v = window.sessionStorage.getItem(KEY);
    return v && v.startsWith('/') && !v.startsWith('//') ? v : null;
  } catch {
    return null;
  }
}