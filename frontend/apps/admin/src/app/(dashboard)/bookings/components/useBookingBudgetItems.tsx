'use client';

import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { bookingApi, type Booking } from '@/lib/api/bookingApi';
import { useBookingTourLeaders } from './TourLeaderFields';
import { serviceApi, servicePartnerGroupApi } from '@/lib/api/serviceApi';
import { vendorApi } from '@/lib/api/vendorApi';
import {
  collectBudgetCandidates,
  countBudgetPorters,
  guideAssignees,
  guideGroupTdsRate,
  isAdditionalDay,
  resolveBudgetItem,
  type BudgetCandidate,
  type BudgetItem,
} from '@/lib/booking-budget';
import { useFinancialPolicy } from '@/lib/api/financial-policy';
import { useBookingLatestPricing } from './useBookingLatestPricing';
import { pricingSheetChecker } from './budgetSheetPrices';

/**
 * The booking's cost-breakdown lines, each priced at its BASE price:
 *   • service lines (guide, permit, activity…) → read from the service module,
 *   • vendor lines (hotel, supplier…)           → read from the vendor module,
 *   • transport / flights                       → service module first, then the vendor module.
 *
 * Read-only: nothing is saved anywhere. The selling prices of the Cost Breakdown are never used.
 */
export function useBookingBudgetItems(booking: Booking | null | undefined) {
  const pricing = useBookingLatestPricing(booking);
  const { itinerary, ready, nprPerUsd, paxSize, agentNames } = pricing;

  // Same VAT rate (and fallback) as the Pricing Sheet.
  const { data: financialPolicy } = useFinancialPolicy();
  const vatRate: number = financialPolicy?.vatRate ?? 13;

  // Tour leaders on the itinerary (only counted when the itinerary has them).
  const tourLeaderCount = (itinerary as any)?.hasTourLeader
    ? Math.max(0, Math.floor(Number((itinerary as any)?.tourLeaderCount) || 0))
    : 0;

  // The rooms the booking's pax were put in (Edit / Amend → Room sharing) — the hotel rows are priced for these.
  const bookedRooms = useMemo(() => (Array.isArray(booking?.roomAssignments) ? booking!.roomAssignments : []), [booking?.roomAssignments]);

  const candidates: BudgetCandidate[] = useMemo(
    () => {
      if (!ready || !itinerary) return [];
      const rooms = Array.isArray((itinerary as any).tourLeaderRooms) ? (itinerary as any).tourLeaderRooms : [];
      // The pricing sheet words a hotel row by the agents it is priced for (itinerary agent ids when no agent name is known).
      const agents = agentNames.length > 0 ? agentNames : ((itinerary as any).selectedAgentIds ?? []);
      // Lines the Pricing Sheet shows as 0 for this pax size are not budget lines (activities excepted).
      const isPriced = pricingSheetChecker(itinerary, nprPerUsd, agentNames, vatRate, paxSize);
      return collectBudgetCandidates(itinerary.days ?? [], paxSize, tourLeaderCount > 0 ? { count: tourLeaderCount, rooms } : null, agents, bookedRooms, isPriced);
    },
    [ready, itinerary, paxSize, tourLeaderCount, agentNames, bookedRooms, nprPerUsd, vatRate],
  );

  // Unique ids to fetch, per module.
  const { serviceIds, vendorIds } = useMemo(() => {
    const s = new Set<string>();
    const v = new Set<string>();
    for (const c of candidates) {
      if (!c.recordId) continue;
      if (c.recordKind === 'service' || c.recordKind === 'either') s.add(c.recordId);
      if (c.recordKind === 'vendor' || c.recordKind === 'either') v.add(c.recordId);
    }
    return { serviceIds: [...s], vendorIds: [...v] };
  }, [candidates]);

  // A record that cannot be loaded (deleted, or the id belongs to the other module) resolves to null — never throws.
  const serviceQueries = useQueries({
    queries: serviceIds.map((id) => ({
      queryKey: ['budget-service', id],
      queryFn: () => serviceApi.get(id).catch(() => null),
      staleTime: 0,
      refetchOnMount: 'always' as const,
      retry: false,
    })),
  });
  const vendorQueries = useQueries({
    queries: vendorIds.map((id) => ({
      queryKey: ['budget-vendor', id],
      queryFn: () => vendorApi.get(id).catch(() => null),
      staleTime: 0,
      refetchOnMount: 'always' as const,
      retry: false,
    })),
  });

  // Guide groups: the group name is on the service record. Only when it does not say the TDS is the group's code read.
  const guideCategoryIds = [...new Set(
    candidates.flatMap((c) => {
      if (c.category !== 'guide' || !c.recordId) return [];
      const rec: any = serviceQueries[serviceIds.indexOf(c.recordId)]?.data;
      return rec?.partnerGroupId && rec.categoryId && guideGroupTdsRate(rec.partnerGroupName) === null
        ? [String(rec.categoryId)]
        : [];
    }),
  )];
  const groupQueries = useQueries({
    queries: guideCategoryIds.map((id) => ({
      queryKey: ['budget-guide-groups', id],
      queryFn: () => servicePartnerGroupApi.listByCat(id).catch(() => []),
      staleTime: 0,
      refetchOnMount: 'always' as const,
      retry: false,
    })),
  });

  const recordsLoading = [...serviceQueries, ...vendorQueries, ...groupQueries].some((q) => q.isLoading || !q.isFetchedAfterMount);
  const recordsKey =
    [serviceQueries, vendorQueries, groupQueries].map((list) => list.map((q) => q.dataUpdatedAt).join(',')).join('|');

  const items: BudgetItem[] = useMemo(() => {
    if (!ready || recordsLoading) return [];
    const services = new Map<string, any>();
    serviceIds.forEach((id, i) => services.set(id, serviceQueries[i]?.data ?? null));
    const vendors = new Map<string, any>();
    vendorIds.forEach((id, i) => vendors.set(id, vendorQueries[i]?.data ?? null));

    const groupCodes = new Map<string, string>(
      groupQueries.flatMap((q) => (q.data ?? []) as any[]).map((g) => [String(g.id), String(g.code ?? '')]),
    );
    const ctx = {
      groupCodes,
      nprPerUsd,
      paxSize,
      departureDate: booking?.departureDate,
      tourLeaderCount: Math.max(0, Number((itinerary as any)?.tourLeaderCount ?? 0) || 0),
    };
    return candidates.map((c) =>
      resolveBudgetItem(
        c,
        { service: c.recordId ? services.get(c.recordId) : null, vendor: c.recordId ? vendors.get(c.recordId) : null },
        ctx,
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, recordsLoading, candidates, recordsKey, nprPerUsd, paxSize, booking?.departureDate]);

  // Who is on each guide line (Itinerary table → Guide column). Same query as the Itinerary table, re-read on every visit
  // so a guide picked there shows here.
  const suppliersQ = useQuery({
    queryKey: ['booking-suppliers', booking?.id],
    queryFn: () => bookingApi.listSuppliers(booking!.id),
    enabled: !!booking?.id,
    refetchOnMount: 'always',
    retry: false,
  });
  // Compared as text: the hook hands out a new empty object on every render while there is nothing to show.
  const tourLeaderKey = JSON.stringify(useBookingTourLeaders(booking?.id ?? '', true).assignments);
  const namedItems: BudgetItem[] = useMemo(() => {
    const suppliers = suppliersQ.data;
    if (!suppliers) return items;
    const typed: Record<string, string[]> = JSON.parse(tourLeaderKey);
    return items.map((i) => (i.guideSlots ? { ...i, assignees: guideAssignees(i, suppliers, typed) } : i));
  }, [items, suppliersQ.data, tourLeaderKey]);

  return {
    items: namedItems,
    isLoading: !ready || recordsLoading || suppliersQ.isLoading,
    hasDays: pricing.hasDays,
    /** Day number + title of each main itinerary day (for the day-by-day table of the Excel file). Pre / post nights and
     *  airport transfers are left out and not counted, the same way the budget lines number their days. */
    days: ((itinerary?.days ?? []) as any[]).filter((d: any) => !isAdditionalDay(d)).map((d: any, i: number) => ({
      dayNumber: i + 1,
      // The day accordion's name; an unnamed day reads "Day N", as on the accordion.
      title: String(d?.title ?? d?.dayTitle ?? d?.name ?? '').trim() || `Day ${i + 1}`,
    })),
    paxSize,
    nprPerUsd,
    /** Tour leaders on the itinerary (0 when it has none) — their lines are put into the budget automatically. */
    tourLeaderCount,
    /** Total porters on the booking's itinerary (for the "Porter required" box). */
    porterCount: countBudgetPorters((itinerary?.days ?? []) as any[]),
  };
}