/**
 * The final booking email (with vouchers) goes to each vendor about 15 days before their first
 * service. Shared by the daily reminder and by the vendor list inside "Email vendor".
 */

/** The final email is due this many days before the vendor's first service date. */
export const FINAL_LEAD_DAYS = 15;
/** From here on the reminder is marked urgent. */
export const FINAL_URGENT_DAYS = 7;

const pad = (n: number) => String(n).padStart(2, '0');

/** Today as yyyy-MM-dd in the server's local time zone. */
export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Whole days from `from` to `to` (both yyyy-MM-dd); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export interface FinalDueInfo {
  firstServiceDate: string | null;
  /** yyyy-MM-dd — FINAL_LEAD_DAYS before the first service. */
  finalDueDate: string | null;
  /** Days from today until the first service (negative = already started). */
  daysToService: number | null;
}

export function finalDueInfo(firstServiceDate: string | null, today = todayIso()): FinalDueInfo {
  if (!firstServiceDate) return { firstServiceDate: null, finalDueDate: null, daysToService: null };
  const [y, m, d] = firstServiceDate.split('-').map(Number);
  const due = new Date(Date.UTC(y, m - 1, d - FINAL_LEAD_DAYS)).toISOString().slice(0, 10);
  return { firstServiceDate, finalDueDate: due, daysToService: daysBetween(today, firstServiceDate) };
}

/** Earliest yyyy-MM-dd of a list (nulls ignored), or null. */
export function earliestDate(dates: (string | null | undefined)[]): string | null {
  const real = dates.filter((x): x is string => !!x).sort();
  return real[0] ?? null;
}
