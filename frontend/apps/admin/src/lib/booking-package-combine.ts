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
// ─────────────────────────────────────────────────────────────────────────────

import type { Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";

/** Display metadata for one selected package, mirroring the backend's BookingPackageInfo. */
export interface CombinedPackageInfo {
  itineraryId: string;
  title: string;
  destination: string | null;
  /** Number of days this package contributed to the combined day list. */
  numberOfDays: number;
  /** How many combined days came before this package's first day (0-based). */
  dayOffset: number;
}

export interface CombinedItineraryResult {
  /** Itinerary-shaped object suitable for PricingSheet / buildCostingLinesFromPricing / BookingDayAccordion. */
  itinerary: Itinerary & { _isCombinedPreview?: boolean };
  packages: CombinedPackageInfo[];
}

export function combineItinerariesForBooking(sources: Itinerary[]): CombinedItineraryResult {
  if (sources.length === 1) {
    // Nothing to combine — hand the single source back untouched so a
    // one-package booking behaves exactly as it always has (no synthetic
    // id, no re-prefixed nested ids, byte-for-byte the same object shape
    // the booking page has always worked with).
    const [only] = sources;
    return {
      itinerary: only,
      packages: [
        {
          itineraryId: only.id,
          title: only.title,
          destination: only.destination ?? null,
          numberOfDays: only.days?.length ?? only.numberOfDays ?? 0,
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
    const dayOffset = dayCursor;

    for (const day of src.days ?? []) {
      dayCursor += 1;
      days.push({
        ...JSON.parse(JSON.stringify(day)),
        dayNumber: dayCursor,
        activities: (day.activities ?? []).map((a: any) => ({ ...a, id: `${prefix}-${a.id}` })),
        images: (day.images ?? []).map((img: any) => ({ ...img, id: `${prefix}-${img.id}` })),
        // Tags the day with the package it came from — BookingDayAccordion
        // uses these to show a package-group header when packages.length > 1.
        _packageItineraryId: src.id,
        _packageTitle: src.title,
      } as ItineraryDay);
    }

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
      numberOfDays: src.days?.length ?? src.numberOfDays ?? 0,
      dayOffset,
    });
  });

  const numberOfDays = days.length || 1;
  const hasGitFitPricing = sources.some((s) => s.hasGitFitPricing);
  const hasAgentPricing = sources.some((s) => s.hasAgentPricing);
  const hasTourLeader = sources.some((s) => s.hasTourLeader);
  const hasMarkup = sources.some((s) => s.hasMarkup);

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
    hasMarkup,
    markupPercent: hasMarkup ? sources.find((s) => s.hasMarkup)?.markupPercent ?? null : null,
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