'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { bookingApi } from '@/lib/api/bookingApi';
import { BudgetBuilder } from '../../components/BudgetBuilder';

function BudgetPageInner() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const bookingId = params.id;
  const kind = search.get('kind') === 'final' ? 'final' : 'preliminary';
  // In the preview, Back returns to the budget's edit mode; from edit mode it returns to the booking.
  const inPreview = search.get('view') === 'preview';

  const { data: booking, isLoading } = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => bookingApi.getOne(bookingId),
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="border-b border-slate-200 bg-white px-4 py-2.5 md:px-6">
        <Link
          href={inPreview ? `/bookings/${bookingId}/budget?kind=${kind}` : `/bookings/${bookingId}`}
          replace={inPreview}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {inPreview ? 'Back to editing' : 'Back to booking'}
        </Link>
      </div>
      {isLoading || !booking ? (
        <div className="p-10 text-sm text-slate-500">{isLoading ? 'Loading booking…' : 'Booking not found.'}</div>
      ) : (
        <BudgetBuilder key={`${booking.id}:${kind}`} booking={booking} kind={kind} />
      )}
    </div>
  );
}

export default function BookingBudgetPage() {
  return (
    <Suspense fallback={<div className="p-10 text-sm text-slate-500">Loading…</div>}>
      <BudgetPageInner />
    </Suspense>
  );
}