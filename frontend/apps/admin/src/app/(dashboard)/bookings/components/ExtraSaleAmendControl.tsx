'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Clock, FilePenLine, Loader2, PencilLine, ShieldAlert, X } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useCanCreateExtraSale } from '@/hooks/use-can-create-extra-sale';
import { useIsSuperAdmin } from '@/hooks/use-is-super-admin';
import { approvalStatusOf, extraSalesApi, type ExtraSale } from '@/lib/api/extraSalesApi';
import { extraSaleAmendmentsApi, isOpenAmendment, type ExtraSaleAmendment } from '@/lib/api/extraSaleAmendmentsApi';

const errorText = (e: any): string => {
  const m = e?.response?.data?.message ?? e?.message;
  return Array.isArray(m) ? m.join(' ') : typeof m === 'string' ? m : 'Something went wrong. Try again.';
};

/**
 * Amendment control of ONE extra sale — shown in the toolbar of its itinerary table, right next to the Re-sync button: on the
 * QT booking's "Extra itinerary" tab, and on the extra sale's own booking page (see ExtraSaleOwnAmendControl). It is no longer
 * part of the orange extra-sale banner.
 *
 *   nothing open  → "Request amend extra sales" (asks why, then sends a task + notification to the Super Admin)
 *   pending       → "Waiting for the Super Admin" (+ Withdraw)
 *   approved      → "Amend extra sales" (opens the pre-filled form)
 *   submitted     → "Waiting for verification"
 *
 * Only the Sales department and the Super Admin see it, and only on an approved extra sale — the same people the backend lets
 * amend. Everyone else (and a declined / pending extra sale) sees nothing, so no existing screen changes for them.
 */
export function ExtraSaleAmendControl({
  sale,
  tone = 'default',
  className = '',
}: {
  sale: ExtraSale;
  tone?: 'default' | 'banner';
  className?: string;
}) {
  const qc = useQueryClient();
  const canAmend = useCanCreateExtraSale();
  const isSuperAdmin = useIsSuperAdmin();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const approved = approvalStatusOf(sale) === 'approved';
  const enabled = canAmend && approved;

  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');

  const { data: amendments = [] } = useQuery({
    queryKey: ['extra-sale-amendments', 'by-sale', sale.id],
    queryFn: () => extraSaleAmendmentsApi.bySale(sale.id),
    enabled,
    staleTime: 15_000,
    retry: false,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['extra-sale-amendments'] });
    // The request creates a task on the extra sale's booking and a notification — refresh the task lists too.
    qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('my-task') || q.queryKey[0] === 'booking-tasks' });
  };

  const request = useMutation({
    mutationFn: () => extraSaleAmendmentsApi.request(sale.id, reason.trim()),
    onSuccess: () => {
      setAsking(false);
      setReason('');
      refresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: (id: string) => extraSaleAmendmentsApi.cancel(id),
    onSuccess: refresh,
  });

  if (!enabled) return null;

  const open: ExtraSaleAmendment | undefined = amendments.find((a) => isOpenAmendment(a));
  const latest = amendments[0];
  const mine = !!open && (isSuperAdmin || open.requestedBy === userId);
  const banner = tone === 'banner';
  const btnBase = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-60';
  const primary = `${btnBase} bg-orange-500 text-white hover:bg-orange-600`;
  const ghost = banner
    ? `${btnBase} border border-orange-300 bg-white text-orange-700 hover:bg-orange-100`
    : `${btnBase} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`;

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {!open && (
        <button type="button" className={primary} onClick={() => setAsking(true)}>
          <FilePenLine className="h-3.5 w-3.5" /> Request amend extra sales
        </button>
      )}

      {open?.status === 'pending' && (
        <>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
            <Clock className="h-3.5 w-3.5" /> Amend request sent — waiting for the Super Admin
          </span>
          {mine && (
            <button type="button" className={ghost} disabled={withdraw.isPending} onClick={() => withdraw.mutate(open.id)}>
              {withdraw.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />} Withdraw
            </button>
          )}
        </>
      )}

      {open?.status === 'approved' &&
        (mine ? (
          <>
            <Link href={`/extra-sales/new?amendId=${open.id}`} className={primary}>
              <PencilLine className="h-3.5 w-3.5" /> Amend extra sales
            </Link>
            <button type="button" className={ghost} disabled={withdraw.isPending} onClick={() => withdraw.mutate(open.id)}>
              {withdraw.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />} Withdraw
            </button>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
            <PencilLine className="h-3.5 w-3.5" /> Amendment approved — {open.requestedByName ?? 'the requester'} can edit it
          </span>
        ))}

      {open?.status === 'submitted' && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800">
          <ShieldAlert className="h-3.5 w-3.5" /> Amended — waiting for the Super Admin to verify
        </span>
      )}

      {/* Last closed request that was turned down: say so, with the reason. */}
      {!open && latest && (latest.status === 'declined' || latest.status === 'rejected') && (
        <span
          className="inline-flex max-w-full items-center gap-1.5 text-[11px] text-slate-500"
          title={(latest.status === 'declined' ? latest.decisionNote : latest.reviewNote) ?? undefined}
        >
          <Ban className="h-3.5 w-3.5 shrink-0" />
          Last {latest.status === 'declined' ? 'request' : 'amendment'} was declined
          {(latest.status === 'declined' ? latest.decisionNote : latest.reviewNote)
            ? ` — ${latest.status === 'declined' ? latest.decisionNote : latest.reviewNote}`
            : ''}
        </span>
      )}

      {withdraw.isError && <span className="text-[11px] text-rose-600">{errorText(withdraw.error)}</span>}

      {asking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Request amendment of ${sale.exNumber}`}
          onClick={() => !request.isPending && setAsking(false)}
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-slate-900">Request amend extra sales — {sale.exNumber}</h3>
            <p className="mt-1 text-xs text-slate-500">
              The Super Admin gets a task and a notification. Once they confirm, the “Amend extra sales” button appears here and you can edit the
              extra sale; your changes are then sent back to them for verification.
            </p>
            <label className="mt-4 block text-xs font-semibold text-slate-700">
              Why does it have to be amended? <span className="text-rose-600">*</span>
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
              maxLength={2000}
              autoFocus
              disabled={request.isPending}
              placeholder="e.g. Client changed the service date and added one more pax"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400"
            />
            {request.isError && (
              <p role="alert" className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorText(request.error)}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAsking(false)}
                disabled={request.isPending}
                className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => request.mutate()}
                disabled={request.isPending || reason.trim().length < 3}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-orange-500 px-4 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
              >
                {request.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Send request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The amend control for the booking page of an extra sale itself (its EX number): looks the extra sale up by this booking id
 * and renders its ExtraSaleAmendControl. Renders nothing for every ordinary booking. Meant for the `toolbarExtra` slot of that
 * booking's itinerary table. Shares its query with the extra-sale banner, so it costs no extra request.
 */
export function ExtraSaleOwnAmendControl({ bookingId, enabled = true }: { bookingId: string; enabled?: boolean }) {
  const { data: sale } = useQuery({
    queryKey: ['extra-sales', 'by-extra-booking', bookingId],
    queryFn: () => extraSalesApi.byExtraBooking(bookingId),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
  if (!sale) return null;
  return <ExtraSaleAmendControl sale={sale} />;
}