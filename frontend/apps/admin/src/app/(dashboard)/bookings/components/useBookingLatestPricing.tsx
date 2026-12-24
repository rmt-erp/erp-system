'use client';

import { useMemo } from 'react';
import { useQuery, useQueries } from '@tanstack/react-query';
import type { Booking } from '@/lib/api/bookingApi';
import { itineraryApi } from '@/lib/api/itineraryApi';
import type { ItineraryDay } from '@/lib/api/itineraryApi';
import { inventoryApi } from '@/lib/api/vendorApi';
import { useFinancialPolicy } from '@/lib/api/financial-policy';
import { combineItinerariesForBooking } from '@/lib/booking-package-combine';
import { overlapPackageIds, withBookingMarkup } from '@/lib/booking-markup';
import {
  buildCostingLinesFromPricing,
  buildPricing,
  scaleCostingLinesToGroupTotal,
} from '@/app/(dashboard)/itinerary/components/PricingSheet';
import type { FlatCostingLine } from '@/app/(dashboard)/itinerary/components/PricingSheet';
import {
  buildLegacyWorkingDays,
  normalizeDays,
} from '../[id]/edit/components/booking-days';

/**
 * The LATEST pricing sheet of a booking — built exactly the way the booking
 * Edit page builds its right-hand "Updated Pricing Sheet":
 *
 *   • pricing flags / agents / markup  = the booking's current itineraries
 *     (booking.itineraryIds) combined into one itinerary-shaped object,
 *   • days                             = the booking's working day list
 *     (booking.itinerarySnapshot — what the office last saved on Edit),
 *   • pax                              = the booking's pax size.
 *
 * The same object drives (a) the Cost Breakdown tab's PricingSheet and (b) the
 * Invoice tab's Package Invoice total + Breakdown rows, so the three can never
 * disagree. Nothing here writes anything.
 */

/** Reserved keys inside Booking.addedItems — same values the Edit page uses. */
const EDITOR_KEY = '_editor';
const INSERTED_DAYS_KEY = '_insertedDayNumbers';

export interface BookingLatestPricing {
  /** Itinerary-shaped object to hand to <PricingSheet itinerary={…} />. Null until everything has loaded. */
  itinerary: any | null;
  /** True once the itinerary + rates needed to price the booking have loaded. */
  ready: boolean;
  isLoading: boolean;
  /** The booking has no days at all (every day / itinerary was removed) — nothing to price. */
  hasDays: boolean;
  nprPerUsd: number;
  agentNames: string[];
  paxSize: number;
  currency: string;
  /** Group-total costing lines (per-item unit price × pax, markup folded in) — same math the Edit page saves. */
  lines: FlatCostingLine[];
  /** Sum of `lines`. */
  total: number;
  /**
   * `lines` split in two, for the Total Invoice. `tripLines` = everything the sheet's "Trip Total (All Pax)" covers;
   * `additionalLines` = the sheet's "Additional Costing" block (shown after the total, e.g. international / charter /
   * foreigner flights). `tripLines` + `additionalLines` always equals `lines`.
   */
  tripLines: FlatCostingLine[];
  additionalLines: FlatCostingLine[];
}

const EMPTY: FlatCostingLine[] = [];

export function useBookingLatestPricing(
  booking: Booking | null | undefined,
  enabled = true,
): BookingLatestPricing {
  // A booking can come from one OR MORE itineraries (itineraryIds, in pick order).
  const itineraryIds: string[] = useMemo(() => {
    if (!booking) return [];
    if (booking.itineraryIds?.length) return booking.itineraryIds;
    return booking.itineraryId ? [booking.itineraryId] : [];
  }, [booking]);

  // Also load an itinerary folded into another one's day, so its own markup (or lack of it) is known.
  const loadIds: string[] = useMemo(
    () => Array.from(new Set([...itineraryIds, ...overlapPackageIds(booking?.itinerarySnapshot as any[] | undefined)])),
    [booking, itineraryIds],
  );
  const idsKey = loadIds.join(',');

  const sourceQueries = useQueries({
    queries: loadIds.map((id) => ({
      queryKey: ['itinerary-for-booking-sheets', id],
      queryFn: () => itineraryApi.get(id),
      enabled: enabled && !!booking,
    })),
  });

  const { data: nprPerUsd = 135, isLoading: rateLoading } = useQuery({
    queryKey: ['usd-rate-for-booking-pricing'],
    queryFn: () => inventoryApi.getUSDRate().then((r) => r ?? 135).catch(() => 135),
    enabled,
  });

  const { data: agents = [], isLoading: agentsLoading } = useQuery({
    queryKey: ['agents-for-booking-pricing'],
    queryFn: () => inventoryApi.getAgents().catch(() => []),
    enabled,
  });

  // The pricing sheet itself reads VAT from this same hook (falling back to 13),
  // so using it here keeps the Breakdown rows and the sheet on one VAT rate.
  const { data: financialPolicy, isLoading: policyLoading } = useFinancialPolicy();
  const vatRate: number = financialPolicy?.vatRate ?? 13;

  const loaded = sourceQueries.map((q) => q.data).filter(Boolean) as any[];
  const sources = loaded.filter((s) => itineraryIds.includes(s.id));
  const sourcesLoading = sourceQueries.some((q) => q.isLoading);
  // Re-derive only when the set of loaded sources really changes.
  const sourcesKey = loaded.map((s) => `${s.id}:${s.updatedAt ?? ''}`).join('|');

  const itinerary = useMemo(() => {
    if (!booking) return null;

    // ── Pricing flags / metadata (hasMarkup, markupPercent, hasTourLeader, tourLeaderRooms,
    //    gitFitType, selectedAgentIds, currency…) from the itineraries now on the booking ──
    const meta: any = sources.length
      ? combineItinerariesForBooking(sources, sources.map(() => false)).itinerary
      : {
          days: [],
          numberOfDays: 0,
          destination: booking.destination ?? null,
          title: booking.itineraryTitle,
          currency: booking.currency ?? 'USD',
        };

    // ── Working days (the booking's own itinerary) ──
    const rawAdded: Record<string, any> = (booking as any).addedItems ?? {};
    const editor = rawAdded[EDITOR_KEY];
    const snapshot: any[] | null = Array.isArray(booking.itinerarySnapshot) ? (booking.itinerarySnapshot as any[]) : null;
    const isNewShape = editor?.version === 2 && Array.isArray(snapshot);
    const snapshotCorrupt =
      isNewShape && snapshot!.some((d: any) => !d || typeof d !== 'object' || Array.isArray(d));
    const repaired = snapshotCorrupt && Array.isArray(editor?.originalDays);

    let days: ItineraryDay[];
    if (isNewShape) {
      days = normalizeDays((repaired ? editor.originalDays : snapshot) as ItineraryDay[]);
    } else {
      // Booking saved by the older Edit page: frozen days + deleted / inserted / added days.
      const frozen: any[] = snapshot?.length
        ? snapshot
        : sources.length
          ? ((combineItinerariesForBooking(sources).itinerary as any).days ?? [])
          : [];
      const mirrored = frozen.map((d: any) => ({
        ...d,
        _packageItineraryId: d._packageItineraryId ?? d.packageItineraryId,
        _packageTitle: d._packageTitle ?? d.packageTitle,
      }));
      const parsedAdded: Record<number, ItineraryDay> = {};
      for (const [k, v] of Object.entries(rawAdded)) {
        if (k === INSERTED_DAYS_KEY || k === EDITOR_KEY) continue;
        const n = Number(k);
        if (!Number.isNaN(n) && v) parsedAdded[n] = v as ItineraryDay;
      }
      const rawInserted = rawAdded[INSERTED_DAYS_KEY];
      const insertedDayNumbers: number[] = Array.isArray(rawInserted)
        ? Array.from(
            new Set<number>(
              rawInserted.map(Number).filter((n: number) => Number.isInteger(n) && n >= 1),
            ),
          ).sort((a, b) => a - b)
        : [];
      days = buildLegacyWorkingDays({
        frozenDays: mirrored as ItineraryDay[],
        deletedDayNumbers: booking.deletedDayNumbers ?? [],
        insertedDayNumbers,
        addedDays: parsedAdded,
        departureDate: booking.departureDate ?? null,
        returnDate: booking.returnDate ?? null,
      });
    }

    return {
      ...withBookingMarkup(meta, (id) => loaded.find((s) => s.id === id), itineraryIds, days),
      days,
      numberOfDays: days.length,
      totalDays: days.length,
      totalNights: Math.max(0, days.length - 1),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking, idsKey, sourcesKey]);

  const agentNames: string[] = useMemo(() => {
    const ids: string[] = itinerary?.selectedAgentIds ?? [];
    return (agents as any[]).filter((a: any) => ids.includes(a.id)).map((a: any) => a.name);
  }, [agents, itinerary]);

  const paxSize = booking ? Math.max(1, booking.paxSize ?? booking.adultsCount ?? 1) : 1;
  const currency: string = itinerary?.currency ?? booking?.currency ?? 'USD';
  const hasDays = (itinerary?.days?.length ?? 0) > 0;

  const { lines, tripLines, additionalLines } = useMemo(() => {
    if (!itinerary || !hasDays) return { lines: EMPTY, tripLines: EMPTY, additionalLines: EMPTY };
    // Same two steps the Edit page runs before saving: per-person rate for this pax column,
    // then scaled to the whole group (markup folded into the unit price, qty = pax).
    const perPerson = buildCostingLinesFromPricing(itinerary, nprPerUsd, agentNames, 0, currency, vatRate, paxSize);

    // Which of those lines come from the sheet's "Additional Costing" block (it sits after the total there).
    const pricing = buildPricing(itinerary, nprPerUsd, agentNames, undefined, vatRate, paxSize);
    const colIdx = Math.max(0, paxSize - 1);
    const pending = pricing.additionalAirlines
      .map((i) => ({ label: i.label, total: i.costs[colIdx] ?? 0 }))
      .filter((i) => i.total);
    const isAdditional = new Array<boolean>(perPerson.length).fill(false);
    // Walk from the end: the additional lines are pushed after the normal airline lines.
    for (let i = perPerson.length - 1; i >= 0; i--) {
      const l = perPerson[i];
      if (l.category !== 'airline') continue;
      const k = pending.findIndex((e) => e.label === l.label && e.total === l.unitPrice);
      if (k >= 0) {
        pending.splice(k, 1);
        isAdditional[i] = true;
      }
    }

    return {
      lines: scaleCostingLinesToGroupTotal(perPerson, itinerary, paxSize),
      tripLines: scaleCostingLinesToGroupTotal(perPerson.filter((_, i) => !isAdditional[i]), itinerary, paxSize),
      additionalLines: scaleCostingLinesToGroupTotal(perPerson.filter((_, i) => isAdditional[i]), itinerary, paxSize),
    };
  }, [itinerary, hasDays, nprPerUsd, agentNames, currency, vatRate, paxSize]);

  const total = useMemo(
    () => Math.round(lines.reduce((s, l) => s + l.total, 0) * 100) / 100,
    [lines],
  );

  const isLoading = enabled && (sourcesLoading || rateLoading || agentsLoading || policyLoading);
  // A source itinerary that failed to load (e.g. since deleted) must not block pricing: the booking's own
  // saved days are enough to price, so only wait while requests are still in flight.
  const ready = enabled && !!booking && !isLoading;

  return {
    itinerary: ready ? itinerary : null,
    ready,
    isLoading,
    hasDays,
    nprPerUsd,
    agentNames,
    paxSize,
    currency,
    lines,
    total,
    tripLines,
    additionalLines,
  };
}