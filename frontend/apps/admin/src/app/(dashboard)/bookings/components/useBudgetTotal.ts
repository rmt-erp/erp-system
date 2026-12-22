'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Booking } from '@/lib/api/bookingApi';
import { bookingBudgetApi } from '@/lib/api/bookingBudgetApi';
import { computeTotals, isTourLeaderKey, normaliseSavedBudget, resolveSavedItems } from '@/lib/booking-budget';
import { useBookingBudgetItems } from './useBookingBudgetItems';

/**
 * The receipt number of the booking's budget, and the budget's "Total payable (A + B + C)" in NPR — worked out the
 * same way as on the budget page. The final budget is used when it has lines, else the preliminary one.
 */
export function useBudgetTotal(booking: Booking) {
  const { items: source, isLoading: pricing, nprPerUsd } = useBookingBudgetItems(booking);
  const q = useQuery({
    queryKey: ['booking-budget', booking.id],
    queryFn: () => bookingBudgetApi.get(booking.id),
    refetchOnMount: 'always',
    retry: 1,
  });

  const budget = useMemo(() => {
    const sourceByKey = new Map(source.map((s) => [s.key, s]));
    for (const kind of ['final', 'preliminary'] as const) {
      const raw = q.data?.[kind];
      if (!raw) continue;
      const saved = normaliseSavedBudget(raw);
      // Tour leader lines are part of a budget unless they were removed (as in BudgetBuilder).
      const leaders = source
        .filter((s) => isTourLeaderKey(s.key) && !saved.added.includes(s.key) && !saved.removed.includes(s.key))
        .map((s) => s.key);
      const items = resolveSavedItems({ ...saved, added: [...saved.added, ...leaders] }, sourceByKey);
      if (items.length) return { kind, totalNpr: computeTotals(items).all.payable };
    }
    return null;
  }, [q.data, source]);

  return {
    isLoading: q.isLoading || pricing,
    receiptNo: q.data?.receiptLock?.receiptNo ?? '',
    budget,
    nprPerUsd,
  };
}