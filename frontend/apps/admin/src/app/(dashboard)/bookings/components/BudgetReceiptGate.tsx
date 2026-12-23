'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Lock } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { bookingBudgetApi } from '@/lib/api/bookingBudgetApi';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useToast } from '@/hooks/use-toast';
import { useAuthStore } from '@/store/auth.store';
import { BudgetBuilder } from './BudgetBuilder';
import { ReceiptNoEditor } from './ReceiptNoEditor';

const box = 'h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800';

/**
 * Stands in front of the budget builder. While the booking's agent pays before arrival and there is no receipt
 * number, the builder is not rendered at all (no items, preview, export or saving).
 */
export function BudgetReceiptGate({ booking, kind }: { booking: Booking; kind: 'preliminary' | 'final' }) {
  const isAdmin = useIsAdmin();
  const authReady = useAuthStore((s) => s._hasHydrated);
  const { toast } = useToast();
  const qc = useQueryClient();
  const queryKey = ['booking-budget', booking.id];
  const [sending, setSending] = useState(false);
  const [poll, setPoll] = useState(false);

  const q = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await bookingBudgetApi.get(booking.id);
      // While locked, check again now and then so the page opens by itself once the number is entered.
      setPoll(!!res.receiptLock?.locked);
      return res;
    },
    retry: 1,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: poll ? 30_000 : false,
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

  const lock = q.data.receiptLock;
  // The final budget opens with the approval of the preliminary one (a final budget saved earlier stays open).
  if (!lock?.locked && kind === 'final' && q.data.prelimReview?.status !== 'approved' && !q.data.final) {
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
  if (!lock?.locked) return <BudgetBuilder key={kind} booking={booking} kind={kind} />;

  async function sendRequest() {
    setSending(true);
    try {
      await bookingBudgetApi.requestReceiptNumber(booking.id);
      await qc.invalidateQueries({ queryKey });
      toast({ title: 'Request sent to Super Admin / Admin' });
    } catch (e: any) {
      toast({ title: 'Could not send the request', description: e?.response?.data?.message ?? 'Please try again.', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 p-6 md:p-10">
      <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <Lock className="h-4 w-4" /> {kind === 'final' ? 'Final budget' : 'Preliminary budget'} is locked
      </h1>
      <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <b className="font-semibold">Payment terms conflict.</b> Either update the Receipt number field or contact Super Admin.
        </span>
      </div>
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-[11px] font-medium text-slate-500">
        <label className="block space-y-1">
          Payment terms
          <input className={`${box} bg-slate-50`} value={lock.paymentTerms} readOnly />
        </label>
        <div className="space-y-1">
          Receipt number
          {isAdmin ? (
            <ReceiptNoEditor bookingId={booking.id} value={lock.receiptNo} className={box} />
          ) : (
            <input className={`${box} cursor-not-allowed bg-slate-100`} disabled placeholder="Only Super Admin / Admin can enter this" aria-label="Receipt number" />
          )}
        </div>
        {lock.request && (
          <p className="text-xs font-normal text-slate-600">
            Requested by {lock.request.by} on {new Date(lock.request.at).toLocaleString()}.
          </p>
        )}
        {!isAdmin && (
          <button
            type="button" onClick={sendRequest} disabled={sending}
            className="rounded-md bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-40"
          >
            {sending ? 'Sending…' : 'Request receipt number update'}
          </button>
        )}
      </div>
    </div>
  );
}