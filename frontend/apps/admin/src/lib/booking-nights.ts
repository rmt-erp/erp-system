// ─────────────────────────────────────────────────────────────────────────────
// booking-nights — pure helpers for "Pre night" / "Post night".
//
// A pre / post night EXTENDS THE STAY at a hotel the booking already has:
//   • Pre night  → extra night(s) BEFORE the trip, at the hotel(s) on the FIRST day.
//   • Post night → extra night(s) AFTER the trip, at the hotel(s) on the LAST day.
//
// Every hotel selection on a day is priced as ONE night, so an extra night is
// simply one new day that carries a copy of that day's hotel(s). The caller
// puts the new days at the start / end of the day list and moves the travel
// dates by the same number of days (departure earlier for pre nights, return
// later for post nights).
//
// Nothing here mutates its input.
// ─────────────────────────────────────────────────────────────────────────────

import type { ItineraryDay } from "@/lib/api/itineraryApi";

export type NightKind = "pre" | "post";

/** Upper bound for one request — guards against a mistyped number. */
export const MAX_EXTRA_NIGHTS = 30;

/** Whole number between 1 and MAX_EXTRA_NIGHTS (anything invalid becomes 1). */
export function clampNights(raw: number): number {
  const n = Math.floor(Number(raw) || 0);
  return Math.max(1, Math.min(MAX_EXTRA_NIGHTS, n));
}

/**
 * Days between the departure date and an itinerary day that has no chosen date. Day 1 = departure date, except a
 * post night: the first one falls ON the trip's last date (not the day after), so it sits one day earlier.
 * Mirrors dayDateOffset in the backend (utils/vendor-email-lines.util.ts).
 */
export function dayDateOffset(day: any, dayNumber: number): number {
  return Math.max(0, dayNumber - (day?._nightExtension === "post" ? 2 : 1));
}

/** The priced hotel selections of a day (a selection without a vendor is skipped by the pricing sheet too). */
export function dayHotels(day: any): any[] {
  return ((day?.hotelSelections ?? []) as any[]).filter((h) => !!h?.vendorId);
}

/** Distinct hotel names on a day, in order. */
export function hotelNamesOf(day: any): string[] {
  const out: string[] = [];
  for (const h of dayHotels(day)) {
    const name = String(h.vendorName ?? "").trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/**
 * The day whose hotel(s) a pre / post night extends.
 *   • pre  → the FIRST day.
 *   • post → the LAST day that actually has a hotel. A trip's final day is
 *     usually the departure day and carries no hotel (the last stay is on the
 *     day before), so insisting on the literal last day made "Post night"
 *     permanently disabled for most itineraries. Falls back to the last day
 *     when no day has a hotel (the control then stays disabled).
 */
export function findStaySourceDay(days: any[] | null | undefined, kind: NightKind): any | undefined {
  if (!days || !days.length) return undefined;
  if (kind === "pre") return days[0];
  for (let i = days.length - 1; i >= 0; i--) {
    if (dayHotels(days[i]).length > 0) return days[i];
  }
  return days[days.length - 1];
}

function genInstanceKey(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function cloneHotelForNight(h: any, pkgId?: string, pkgTitle?: string): any {
  const copy = JSON.parse(JSON.stringify(h));
  // Each row needs its own key so edit / delete / drag target this night only.
  copy._instanceKey = genInstanceKey();
  // A multi-day hotel package is charged once, on the day it was picked — an
  // extra night is an ordinary room night, never a second copy of the package
  // (which would also be expanded into more days when the booking is opened).
  copy._assignedPackages = [];
  delete copy._expandedPackageIds;
  // Keep "remove this itinerary" working: the copy belongs to the same itinerary.
  if (pkgId && !copy._sourcePackageId) {
    copy._sourcePackageId = pkgId;
    if (pkgTitle) copy._sourcePackageTitle = copy._sourcePackageTitle ?? pkgTitle;
  }
  return copy;
}

/**
 * `nights` new days, each carrying a copy of `source`'s hotel(s). Day numbers
 * are left at 0 — the caller numbers them. Returns [] when `source` has no
 * hotel, since there is nothing to extend.
 */
export function buildNightDays(source: any, kind: NightKind, nights: number): ItineraryDay[] {
  const hotels = dayHotels(source);
  if (!hotels.length) return [];

  const count = clampNights(nights);
  const pkgId: string | undefined = source?._packageItineraryId ?? source?.packageItineraryId ?? undefined;
  const pkgTitle: string | undefined = source?._packageTitle ?? source?.packageTitle ?? undefined;
  const title = `${kind === "pre" ? "Pre-night" : "Post-night"} · ${hotelNamesOf(source).join(", ")}`;

  return Array.from({ length: count }, () => {
    const day: any = {
      dayNumber: 0,
      title,
      activities: [],
      notes: null,
      hotelSelections: hotels.map((h) => cloneHotelForNight(h, pkgId, pkgTitle)),
      transportSelections: [],
      airlineSelections: [],
      guideSelections: [],
      permitSelections: [],
      activitySelections: [],
      activitySupplierSelections: [],
      images: [],
      // Marks a night added by this feature (shown in the day title; lets the
      // office delete it again without needing the delete-day permission).
      _nightExtension: kind,
    };
    if (pkgId) {
      day._packageItineraryId = pkgId;
      day.packageItineraryId = pkgId;
      day._itemsTagged = true;
      if (pkgTitle) {
        day._packageTitle = pkgTitle;
        day.packageTitle = pkgTitle;
      }
    }
    return day as ItineraryDay;
  });
}