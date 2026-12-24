import { Itinerary, ItineraryDay } from '../../itinerary/entities/itinerary.entity';
import { BookingPackageInfo } from '../entities/booking.entity';
import { expandHotelPackageDays } from './package-days.util';

// ─────────────────────────────────────────────────────────────────────────────
// combineBookingItineraryDays
//
// Server-side counterpart of the frontend's combineItinerariesForBooking
// (lib/booking-package-combine.ts). BookingsService#createFromItineraryPackages
// used to do its own plain concatenation here (Day 1..N straight through, no
// overlap awareness), which is what actually got written to
// Booking.itinerarySnapshot — so a booking made from 2+ costing packages
// never matched the office's overlap toggle choice shown in the New Booking
// preview. This is now the single source of truth for that merge on create;
// the frontend util remains for the live pricing/day-list preview only.
//
// `overlapWithPrevious[idx]` (aligned to `sources[idx]`, idx 0 ignored —
// there's no previous package to overlap with) marks a source whose own
// Day 1 is the SAME calendar day as the previous package's last day (e.g. a
// 2N/3D package's arrival night landing on the day the prior package already
// ended on) rather than a fresh day after it. When true, that day's
// activities/images/selections/notes are folded into the day already at the
// end of the combined sequence instead of pushing a new day, and day
// numbering carries on from there. Defaults to all-false, i.e. the previous
// plain-concatenation behaviour.
//
// Multi-day hotel packages: a package such as "2N/3D" is picked on ONE
// itinerary day but covers three. Every source's days are run through
// expandHotelPackageDays (see package-days.util.ts) BEFORE they are combined,
// so package days 2..N become real days (with the package's own titles and
// activities) right after the day carrying the package, and everything after
// shifts down — matching the preview on the New Booking page, which applies
// the identical expansion (lib/package-days.ts).
// ─────────────────────────────────────────────────────────────────────────────

const DAY_SELECTION_KEYS = [
  'hotelSelections',
  'transportSelections',
  'airlineSelections',
  'guideSelections',
  'permitSelections',
  'activitySelections',
  'activitySupplierSelections',
] as const;

export interface CombineBookingItineraryDaysResult {
  /** Combined, renumbered 1..N day sequence — goes straight into Booking.itinerarySnapshot. */
  days: any[];
  /** Package metadata (dayOffset/overlapsWithPrevious per source) — goes into Booking.packages. */
  packages: BookingPackageInfo[];
}

function mergeOverlapDayInto(target: any, incomingDay: ItineraryDay, prefix: string, src: Itinerary) {
  const incoming = JSON.parse(JSON.stringify(incomingDay)) as any;

  target.activities = [
    ...(target.activities ?? []),
    ...((incoming.activities ?? []).map((a: any) => ({ ...a, id: `${prefix}-${a.id}` }))),
  ];
  target.images = [
    ...(target.images ?? []),
    ...((incoming.images ?? []).map((img: any) => ({ ...img, id: `${prefix}-${img.id}` }))),
  ];

  for (const key of DAY_SELECTION_KEYS) {
    const incomingList = incoming[key];
    if (incomingList?.length) {
      // Tagged with its own itinerary: the day itself belongs to the previous one.
      const tagged = incomingList.map((it: any) => ({ ...it, _sourcePackageId: src.id, _sourcePackageTitle: src.title }));
      target[key] = [...(target[key] ?? []), ...tagged];
    }
  }

  if (incoming.notes) {
    target.notes = target.notes ? `${target.notes}\n\n${incoming.notes}` : incoming.notes;
  }
  if (incoming.title && incoming.title !== target.title) {
    target.title = target.title ? `${target.title} / ${incoming.title}` : incoming.title;
  }

  // Keep the hotel-package day info of the folded-in day.
  if (incoming._packageDays?.length) {
    target._packageDays = [...(target._packageDays ?? []), ...incoming._packageDays];
  }

  // Tags this shared day with the package that continues on from it, so the
  // booking's day accordion (and PDF) can badge it as a handover day instead
  // of silently absorbing it into the earlier package with no indication —
  // matches the field names BookingDayAccordion already reads on the
  // frontend combine util's output.
  target._overlapPackageItineraryId = src.id;
  target._overlapPackageTitle = src.title;
}

/**
 * Drops the given day numbers out of `days` — as combineBookingItineraryDays
 * numbered them, i.e. BEFORE this filtering runs — and renumbers whatever's
 * left 1..N, exactly the same renumbering rule ItineraryService#deleteDay
 * applies when a day is deleted from a single itinerary's own plan. A no-op
 * when `deletedDayNumbers` is empty, so every existing caller that never
 * passes it keeps behaving exactly as before.
 */
export function applyDeletedDayNumbers(days: any[], deletedDayNumbers: number[] = []): any[] {
  if (!deletedDayNumbers.length) return days;
  const drop = new Set(deletedDayNumbers);
  return days
    .filter((d) => !drop.has(d.dayNumber))
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((d, i) => ({ ...d, dayNumber: i + 1 }));
}

export function combineBookingItineraryDays(
  sources: Itinerary[],
  overlapWithPrevious: boolean[] = [],
): CombineBookingItineraryDaysResult {
  const days: any[] = [];
  const packages: BookingPackageInfo[] = [];
  let dayCursor = 0;

  sources.forEach((src, idx) => {
    const prefix = `pkg${idx}`;
    // Multi-day hotel packages (e.g. 2N/3D) get their remaining days here.
    const srcDays: any[] = expandHotelPackageDays<any>((src as any).days ?? []).days;
    // idx 0 has no previous package to overlap with, regardless of what was passed in.
    const overlaps = idx > 0 && !!overlapWithPrevious[idx] && srcDays.length > 0 && days.length > 0;
    const dayOffset = overlaps ? dayCursor - 1 : dayCursor;

    srcDays.forEach((day: ItineraryDay, dayIdx: number) => {
      if (overlaps && dayIdx === 0) {
        // This package's day 1 is the same calendar day as the combined day
        // already at the end of `days` — fold it in rather than pushing a
        // new day / advancing dayCursor.
        mergeOverlapDayInto(days[days.length - 1], day, prefix, src);
        return;
      }
      dayCursor += 1;
      days.push({
        ...JSON.parse(JSON.stringify(day)),
        dayNumber: dayCursor,
        packageItineraryId: src.id,
        packageTitle: src.title,
        activities: (day.activities ?? []).map((a: any) => ({ ...a, id: `${prefix}-${a.id}` })),
        images: ((day as any).images ?? []).map((img: any) => ({ ...img, id: `${prefix}-${img.id}` })),
      });
    });

    packages.push({
      itineraryId: src.id,
      title: src.title,
      destination: (src as any).destination ?? null,
      numberOfDays: srcDays.length ?? (src as any).numberOfDays ?? 0,
      dayOffset,
      overlapsWithPrevious: overlaps,
    });
  });

  return { days, packages };
}