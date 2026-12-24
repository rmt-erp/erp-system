'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { bookingBudgetApi } from '@/lib/api/bookingBudgetApi';
import { useAuthStore } from '@/store/auth.store';
import { BudgetBuilder } from './BudgetBuilder';
import { SavedBudgetView } from './SavedBudgetView';

/**
 * Stands in front of the budget builder: waits for the saved budget, and keeps the final budget closed until the
 * preliminary one is approved. Payment terms and the receipt number do not block either budget.
 */
export function BudgetReceiptGate({ booking, kind }: { booking: Booking; kind: 'preliminary' | 'final' }) {
  const authReady = useAuthStore((s) => s._hasHydrated);
  const savedView = useSearchParams().get('view') === 'saved';

  const q = useQuery({
    queryKey: ['booking-budget', booking.id],
    queryFn: () => bookingBudgetApi.get(booking.id),
    retry: 1,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (!authReady || (!q.isFetchedAfterMount && !q.isError)) {
    return <div className="p-10 text-sm text-slate-500">Loading the saved budget…</div>;
  }
  if (!q.data) {
    return (
      <div className="space-y-3 p-10 text-sm text-slate-600">
        <p>The saved budget could not be loaded, so nothing was changed.</p>
        <button type="button" onClick={() => q.refetch()} className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">Try again</button>
      </div>
    );
  }

  // "View budget": the stored document, read-only.
  if (savedView) return <SavedBudgetView booking={booking} kind={kind} data={q.data} />;

  // The final budget opens with the approval of the preliminary one (a final budget saved earlier stays open).
  if (kind === 'final' && q.data.prelimReview?.status !== 'approved' && !q.data.final) {
    return (
      <div className="mx-auto max-w-xl space-y-3 p-10 text-sm text-slate-600">
        <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><Lock className="h-4 w-4" /> Final budget is locked</h1>
        <p>The final budget opens after Super Admin / Admin approve the preliminary budget.</p>
        <Link href={`/bookings/${booking.id}/budget?kind=preliminary`} className="inline-flex rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">
          Open the preliminary budget
        </Link>
      </div>
    );
  }
  return <BudgetBuilder key={kind} booking={booking} kind={kind} />;
}