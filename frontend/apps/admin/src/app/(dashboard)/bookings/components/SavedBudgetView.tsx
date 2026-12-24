'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Booking } from '@/lib/api/bookingApi';
import type { BookingBudgets } from '@/lib/api/bookingBudgetApi';
import type { BudgetExcelModel } from '@/lib/export/BookingBudgetExcel';
import type { BudgetKind } from '@/lib/booking-budget';
import { BudgetPreview } from './BudgetPreview';

const when = (v?: unknown) => (typeof v === 'string' && v ? ` on ${new Date(v).toLocaleString()}` : '');

/**
 * "View budget": the budget exactly as it is stored on the booking, read-only, with Open / Download PDF.
 * An approved preliminary budget shows the approved document.
 */
export function SavedBudgetView({ booking, kind, data }: { booking: Booking; kind: BudgetKind; data: BookingBudgets }) {
  const router = useRouter();
  const saved = data[kind];
  const review = kind === 'preliminary' ? data.prelimReview ?? null : null;
  const approved = review?.status === 'approved';
  const model = (approved && review?.model) || (saved?.model as BudgetExcelModel | undefined);

  // Budgets saved before documents were stored: show the preview built from the saved lines instead.
  const needsPreview = !!saved && !model;
  useEffect(() => {
    if (needsPreview) router.replace(`/bookings/${booking.id}/budget?kind=${kind}&view=preview`);
  }, [needsPreview, router, booking.id, kind]);

  const label = kind === 'final' ? 'Final' : 'Preliminary';
  const editHref = `/bookings/${booking.id}/budget?kind=${kind}`;
  const linkButton = 'inline-flex rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50';

  if (needsPreview) return <div className="p-10 text-sm text-slate-500">Loading the saved budget…</div>;
  if (!model) {
    return (
      <div className="mx-auto max-w-xl space-y-3 p-10 text-sm text-slate-600">
        <h1 className="text-lg font-semibold text-slate-900">No {label.toLowerCase()} budget saved yet</h1>
        <p>It is saved automatically once it is generated and edited, or sent for review.</p>
        <Link href={editHref} className={linkButton}>Open the budget page</Link>
      </div>
    );
  }

  const status = approved
    ? `Approved by ${review?.approvedByName ?? 'an admin'}${when(review?.approvedAt)}.`
    : review?.status === 'pending'
      ? `Waiting for Super Admin / Admin review — sent by ${review.requestedByName}${when(review.requestedAt)}.`
      : review?.status === 'rejected'
        ? `Rejected by ${review.rejectedByName ?? 'an admin'}${when(review.rejectedAt)}.`
        : 'Not yet sent for review.';

  return (
    <div className="space-y-3 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{label} budget</h1>
          <p className="text-xs text-slate-500">
            {status}
            {saved?.savedAt ? ` Last saved${when(saved.savedAt)}${saved.savedBy ? ` by ${String(saved.savedBy)}` : ''}.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.final && (
            <Link href={`/bookings/${booking.id}/budget?kind=${kind === 'final' ? 'preliminary' : 'final'}&view=saved`} className={linkButton}>
              View {kind === 'final' ? 'preliminary' : 'final'} budget
            </Link>
          )}
          <Link href={editHref} className={linkButton}>Open budget page</Link>
        </div>
      </div>
      <BudgetPreview bookingId={booking.id} model={model} downloading={false} />
    </div>
  );
}