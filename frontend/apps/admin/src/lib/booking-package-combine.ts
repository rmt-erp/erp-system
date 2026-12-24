// ─────────────────────────────────────────────────────────────────────────────
// combineItinerariesForBooking
//
// When Sales picks more than one itinerary costing package for a single
// booking (e.g. "International Arrival Package" + "Cooking Course" +
// "Annapurna Poonhill Trek"), the New Booking page needs one coherent
// itinerary-shaped object to feed into the existing PricingSheet /
// buildCostingLinesFromPricing / BookingDayAccordion components — none of
// which need to change, since they already work off a plain itinerary shape.
//
// This mirrors ItineraryService#mergeItineraries on the backend field-for-
// field (see that method's doc comment for the full rulebook: days
// concatenated and renumbered 1..N, nested ids re-prefixed per source so two
// packages can never collide, groupSize = the largest source, pricing flags
// OR'd together, tour leader rooms concatenated, dates take the earliest
// start / latest end, etc.) so a combined booking prices exactly the way a
// real "Merge trips" itinerary would. Unlike that backend method, this never
// creates a new Itinerary record — it's a purely in-memory, throwaway object
// used only to drive this page's pricing/day-list UI and to build the
// booking's combined costing at submit time. The actual create-booking
// request sends the real source itineraryIds (see bookingApi.createFromItinerary),
// not this synthetic object.
//
// ── Overlapping handover days ───────────────────────────────────────────────
// Plain concatenation (day 1..N of source A, then day 1..N of source B, …)
// is correct only when every source starts on a brand-new calendar day. In
// practice a lot of packages are built "night-first": a 2N/3D package's own
// day 1 is the arrival night, which is meant to land on the SAME calendar
// day as the previous package's last day, not the day after it. E.g. a 2-day
// package (15 Mar, 16 Mar) followed by a 2N/3D package whose day 1 is the
// night of 16 Mar should combine into 15/16/17/18 Mar (4 days total), not
// 15/16/17/18/19 (5 days) — the second package's day 1 isn't a new day, it's
// the same 16 Mar day the first package already ended on, just with that
// night's accommodation added on top.
//
// `overlapWithPrevious[idx]` (idx aligned to `sources[idx]`, idx 0 is always
// ignored — there's no "previous" package to overlap with) tells this
// function which sources were picked with that in mind. When true, that
// source's own day 1 is folded into the day already at the end of `days`
// (its activities/images/selections/notes appended, not a new day pushed)
// and day numbering carries on from there for the rest of that source's
// days. When not passed explicitly, it's auto-detected per package (see
// `computeAutoOverlapFlags`): a package's day 1 defaults to overlapping
// whenever the previous package's last day has no accommodation booked —
// e.g. a package that ends on a travel/activity day with nowhere to sleep
// yet, followed by a package that opens with a hotel, is assumed to be the
// same calendar day rather than two. The office can always override this
// per package (see the toggle in bookings/new/page.tsx and
// `resolveOverlapFlags`).
//
// ── Item-level provenance on a mixed day ────────────────────────────────────
// Once two packages' items land on one combined day, every hotel/transport/
// airline/guide/permit/activity(Supplier) selection and every activity
// carries a `_sourcePackageTitle` tag (see `tagWithSource`) naming the
// package it came from. BookingDayAccordion uses this to badge individual
// items whenever a day turns out to mix more than one package, so the two
// itineraries stay visually distinguishable even after they're merged onto
// the same day.
//
// ── Multi-day hotel packages ────────────────────────────────────────────────
// A hotel package such as "2N/3D" is picked on ONE itinerary day, but covers
// three. Every source's days are therefore run through
// `expandHotelPackageDays` (lib/package-days.ts) BEFORE they are combined:
// package days 2..N become real days right after the day that carries the
// package, with the package's own day titles + activities, and everything
// after shifts down. `numberOfDays`, the package day-offsets and the day
// list all include them, so the booking's day count follows the package.
// (The backend does the same when it builds the saved snapshot — see
// BookingsService / package-days.util.ts — keep both in sync.)
// ─────────────────────────────────────────────────────────────────────────────

import type { Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";
import { expandHotelPackageDays } from "@/lib/package-days";
import { packageMarkupFields } from "@/lib/booking-markup";

/** Display metadata for one selected package, mirroring the backend's BookingPackageInfo. */
export interface CombinedPackageInfo {
  itineraryId: string;
  title: string;
  destination: string | null;
  /** Number of days this package contributed to the combined day list. */
  numberOfDays: number;
  /** How many combined days came before this package's first day (0-based). */
  dayOffset: number;
  /**
   * True when this package's own day 1 was folded into the previous
   * package's last day (a shared handover/arrival day) rather than starting
   * a fresh combined day — see `overlapWithPrevious` above. Always false
   * for the first package.
   */
  overlapsWithPrevious?: boolean;
}

export interface CombinedItineraryResult {
  /** Itinerary-shaped object suitable for PricingSheet / buildCostingLinesFromPricing / BookingDayAccordion. */
  itinerary: Itinerary & { _isCombinedPreview?: boolean };
  packages: CombinedPackageInfo[];
}

/** Per-day arrays that can carry over selections and simply get concatenated on merge. */
const DAY_SELECTION_KEYS = [
  "hotelSelections",
  "transportSelections",
  "airlineSelections",
  "guideSelections",
  "permitSelections",
  "activitySelections",
  "activitySupplierSelections",
] as const;

/**
 * True when a day has at least one hotel selection — i.e. somewhere to
 * sleep has actually been booked for that calendar day/night. Used both to
 * auto-suggest the overlap toggle (see `computeAutoOverlapFlags`) and, in
 * principle, anywhere else that needs to know whether a day is "just
 * transit/activities" vs an actual overnight stop.
 */
export function dayHasAccommodation(day: ItineraryDay | null | undefined): boolean {
  return ((day as any)?.hotelSelections?.length ?? 0) > 0;
}

/**
 * Tags every element of `list` with the title of the package it came from,
 * so that once two packages' items land on the same combined day (an
 * overlap/handover day — see below), the UI can still show which item came
 * from which original itinerary. Non-destructive: returns a new array.
 */
function tagWithSource<T extends object>(list: T[] | undefined, src: { id: string; title: string }): (T & { _sourcePackageId: string; _sourcePackageTitle: string })[] {
  return (list ?? []).map((item) => ({ ...item, _sourcePackageId: src.id, _sourcePackageTitle: src.title }));
}

/**
 * Suggests, for each source (aligned index-for-index with `sources`), a
 * default value for its "day 1 continues the previous package's last day"
 * overlap toggle — idx 0 is always false, since there's no previous package.
 *
 * The heuristic: if the *previous* package's last day has no accommodation
 * booked yet (see `dayHasAccommodation`), it's still an open travel/arrival
 * day rather than a finished overnight stop, so the next package's day 1 —
 * which is exactly where that accommodation usually shows up — most likely
 * belongs on that same calendar day rather than starting a fresh one. This
 * is only ever a *default*: callers (see `resolveOverlapFlags`) let the
 * office override it per package.
 */
export function computeAutoOverlapFlags(sources: Itinerary[]): boolean[] {
  return sources.map((_, idx) => {
    if (idx === 0) return false;
    const prevDays = sources[idx - 1]?.days ?? [];
    const prevLastDay = prevDays[prevDays.length - 1];
    return prevDays.length > 0 && !dayHasAccommodation(prevLastDay);
  });
}

/**
 * Resolves the actual overlap flags to use for a combine: the office's
 * explicit per-package choice (`manualOverrides`, keyed by itinerary id)
 * wins where it's been set; every other package falls back to the
 * auto-detected suggestion from `computeAutoOverlapFlags`.
 */
export function resolveOverlapFlags(
  sources: Itinerary[],
  manualOverrides: Record<string, boolean | undefined>,
): boolean[] {
  const auto = computeAutoOverlapFlags(sources);
  return sources.map((src, idx) => {
    const manual = manualOverrides[src.id];
    return manual !== undefined ? manual : auto[idx];
  });
}

/**
 * Folds `incomingDay` (a source's own day 1, deep-cloned already) into
 * `target` (the combined day already sitting at the end of `days`) in place,
 * because the two represent the same calendar day. Nested ids are
 * re-prefixed exactly like a normal appended day so they can never collide.
 */
function mergeOverlapDayInto(target: ItineraryDay, incomingDay: ItineraryDay, prefix: string, src: Itinerary) {
  const incoming = JSON.parse(JSON.stringify(incomingDay)) as ItineraryDay;

  target.activities = [
    ...(target.activities ?? []),
    ...((incoming.activities ?? []).map((a: any) => ({ ...a, id: `${prefix}-${a.id}`, _sourcePackageTitle: src.title }))),
  ];
  (target as any).images = [
    ...((target as any).images ?? []),
    ...(((incoming as any).images ?? []).map((img: any) => ({ ...img, id: `${prefix}-${img.id}` }))),
  ];

  for (const key of DAY_SELECTION_KEYS) {
    const incomingList = (incoming as any)[key];
    if (incomingList?.length) {
      // Existing target-side entries were already tagged with their own
      // source package title when their day was first created below, so
      // only the freshly-folded-in list needs tagging here.
      (target as any)[key] = [...((target as any)[key] ?? []), ...tagWithSource(incomingList, src)];
    }
  }

  if (incoming.notes) {
    target.notes = target.notes ? `${target.notes}\n\n${incoming.notes}` : incoming.notes;
  }
  if (incoming.title && incoming.title !== target.title) {
    target.title = target.title ? `${target.title} / ${incoming.title}` : incoming.title;
  }

  // Keep the hotel-package day info (see lib/package-days.ts) of the folded-in day.
  if ((incoming as any)._packageDays?.length) {
    (target as any)._packageDays = [...((target as any)._packageDays ?? []), ...(incoming as any)._packageDays];
  }

  // Tags this shared day with the package that continues on from it, so the
  // UI (BookingDayAccordion) can badge it as a handover day instead of
  // silently absorbing it into the earlier package with no indication.
  (target as any)._overlapPackageItineraryId = src.id;
  (target as any)._overlapPackageTitle = src.title;
}

export function combineItinerariesForBooking(
  sources: Itinerary[],
  // Defaults to the auto-detected suggestion (see computeAutoOverlapFlags)
  // rather than all-false, so a caller that doesn't pass this explicitly —
  // or passes it in for only some indices — still gets the "no
  // accommodation on the previous day ⇒ fold the next day in" behaviour by
  // default. Callers that want the office's manual per-package choice to
  // win should resolve it themselves first via `resolveOverlapFlags` and
  // pass the result straight through.
  overlapWithPrevious: boolean[] = computeAutoOverlapFlags(sources),
): CombinedItineraryResult {
  if (sources.length === 1) {
    // Nothing to combine — hand the single source back untouched so a
    // one-package booking behaves exactly as it always has (no synthetic
    // id, no re-prefixed nested ids, byte-for-byte the same object shape
    // the booking page has always worked with).
    const [only] = sources;
    // A multi-day hotel package (e.g. 2N/3D) on one of its days adds the
    // package's remaining days. When there's nothing to expand this is the
    // very same object as before.
    const expandedOnly = expandHotelPackageDays(only.days as any[]);
    const itineraryOut: any = expandedOnly.changed
      ? {
          ...only,
          days: expandedOnly.days,
          numberOfDays: expandedOnly.days.length || only.numberOfDays,
          totalDays: expandedOnly.days.length || (only as any).totalDays,
          totalNights: expandedOnly.days.length > 0 ? expandedOnly.days.length - 1 : (only as any).totalNights,
        }
      : only;
    return {
      itinerary: itineraryOut,
      packages: [
        {
          itineraryId: only.id,
          title: only.title,
          destination: only.destination ?? null,
          numberOfDays: itineraryOut.days?.length ?? only.numberOfDays ?? 0,
          dayOffset: 0,
        },
      ],
    };
  }

  const days: ItineraryDay[] = [];
  const reservations: any[] = [];
  const noteLists: any[] = [];
  const untitledSections: any[] = [];
  const tourLeaderRooms: any[] = [];
  const selectedAgentIdSet = new Set<string>();
  const packages: CombinedPackageInfo[] = [];
  let dayCursor = 0;

  sources.forEach((src, idx) => {
    const prefix = `pkg${idx}`;
    // Multi-day hotel packages (e.g. 2N/3D) get their remaining days here.
    const srcDays = expandHotelPackageDays((src.days ?? []) as any[]).days as ItineraryDay[];
    // idx 0 has no previous package to overlap with, regardless of what was passed in.
    const overlaps = idx > 0 && !!overlapWithPrevious[idx] && srcDays.length > 0 && days.length > 0;
    const dayOffset = overlaps ? dayCursor - 1 : dayCursor;

    srcDays.forEach((day, dayIdx) => {
      if (overlaps && dayIdx === 0) {
        // This package's day 1 is the same calendar day as the combined
        // day already at the end of `days` (e.g. an arrival night that
        // starts on the previous package's last day) — fold it in rather
        // than pushing a new day / advancing dayCursor.
        mergeOverlapDayInto(days[days.length - 1], day, prefix, src);
        return;
      }
      dayCursor += 1;
      const clonedDay = JSON.parse(JSON.stringify(day));
      // Tag every selection on a fresh day with its own package title too
      // (not just the day itself) — a day that later has another package's
      // day 1 folded into it (see mergeOverlapDayInto) needs each of its
      // pre-existing items already carrying this tag so the two packages'
      // items stay distinguishable once mixed on one combined day.
      for (const key of DAY_SELECTION_KEYS) {
        if (clonedDay[key]?.length) clonedDay[key] = tagWithSource(clonedDay[key], src);
      }
      days.push({
        ...clonedDay,
        dayNumber: dayCursor,
        activities: (day.activities ?? []).map((a: any) => ({ ...a, id: `${prefix}-${a.id}`, _sourcePackageTitle: src.title })),
        images: (day.images ?? []).map((img: any) => ({ ...img, id: `${prefix}-${img.id}` })),
        // Tags the day with the package it came from — BookingDayAccordion
        // uses these to show a package-group header when packages.length > 1.
        _packageItineraryId: src.id,
        _packageTitle: src.title,
      } as ItineraryDay);
    });

    for (const r of src.reservations ?? []) reservations.push(JSON.parse(JSON.stringify(r)));

    for (const nl of src.noteLists ?? []) {
      noteLists.push({
        ...nl,
        id: `${prefix}-${nl.id}`,
        items: (nl.items ?? []).map((it: any) => ({ ...it, id: `${prefix}-${it.id}` })),
      });
    }

    for (const us of src.untitledSections ?? []) {
      untitledSections.push({
        ...us,
        id: `${prefix}-${us.id}`,
        lists: (us.lists ?? []).map((nl: any) => ({
          ...nl,
          id: `${prefix}-${nl.id}`,
          items: (nl.items ?? []).map((it: any) => ({ ...it, id: `${prefix}-${it.id}` })),
        })),
      });
    }

    if (src.hasTourLeader) tourLeaderRooms.push(...(src.tourLeaderRooms ?? []));
    for (const agentId of src.selectedAgentIds ?? []) selectedAgentIdSet.add(agentId);

    packages.push({
      itineraryId: src.id,
      title: src.title,
      destination: src.destination ?? null,
      numberOfDays: srcDays.length ?? src.numberOfDays ?? 0,
      dayOffset,
      overlapsWithPrevious: overlaps,
    });
  });

  const numberOfDays = days.length || 1;
  const hasGitFitPricing = sources.some((s) => s.hasGitFitPricing);
  const hasAgentPricing = sources.some((s) => s.hasAgentPricing);
  const hasTourLeader = sources.some((s) => s.hasTourLeader);
  // Each itinerary's markup stays on its own items — see lib/booking-markup.ts.
  const markup = packageMarkupFields(sources);

  const startDates = sources.map((s) => s.startDate).filter((d): d is string => !!d).sort();
  const endDates = sources.map((s) => s.endDate).filter((d): d is string => !!d).sort();

  const destinations = Array.from(new Set(sources.map((s) => s.destination).filter((d): d is string => !!d)));

  const combined: Itinerary & { _isCombinedPreview?: boolean } = {
    ...sources[0],
    // Synthetic id — never sent to the backend directly (the real create-
    // booking request sends the real source ids; see bookingApi.createFromItinerary).
    // Kept joined-by-comma purely so any incidental `itinerary.id` reads
    // elsewhere on this page render something recognisable instead of undefined.
    id: sources.map((s) => s.id).join(","),
    title: sources.map((s) => s.title).join(" + "),
    destination: destinations.length ? destinations.join(", ") : null,
    numberOfDays,
    groupSize: Math.max(1, ...sources.map((s) => s.groupSize || 1)),
    hasGitFitPricing,
    gitFitType: hasGitFitPricing ? sources.find((s) => s.hasGitFitPricing)?.gitFitType ?? null : null,
    hasAgentPricing,
    selectedAgentIds: Array.from(selectedAgentIdSet),
    hasTourLeader,
    tourLeaderCount: hasTourLeader
      ? sources.reduce((sum, s) => sum + (s.hasTourLeader ? s.tourLeaderCount ?? 0 : 0), 0)
      : 0,
    tourLeaderRooms,
    ...markup,
    startDate: startDates[0] ?? null,
    endDate: endDates[endDates.length - 1] ?? null,
    totalDays: numberOfDays,
    totalNights: numberOfDays > 0 ? numberOfDays - 1 : 0,
    days,
    reservations,
    noteLists,
    untitledSections,
    agentOverride: null,
    currency: sources[0].currency ?? "USD",
    // Every source is required to be locked before it can be picked at all
    // (see the bookings/new picker) — combined is "locked" only if every
    // package still is by the time this page loaded.
    isLocked: sources.every((s) => s.isLocked),
    leadId: null,
    customerId: null,
    quotationId: null,
    customerName: null,
    _isCombinedPreview: true,
  };

  return { itinerary: combined, packages };
}