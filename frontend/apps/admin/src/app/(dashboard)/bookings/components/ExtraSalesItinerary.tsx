'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Loader2, ShoppingBag } from 'lucide-react';
import { bookingApi } from '@/lib/api/bookingApi';
import { extraSalesApi, type ExtraSale } from '@/lib/api/extraSalesApi';
import { BookingItineraryTable } from './BookingItineraryTable';
import { ExtraSaleAmendControl } from './ExtraSaleAmendControl';

const money = (n: number | null | undefined, currency: string) =>
  `${currency} ${Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * One extra sale inside the "Extra itinerary" tab: its header (EX number, company, date, price) and the SAME itinerary
 * table the main itinerary uses, fed with the days of the extra sale's own booking record (`extraBookingId`). Because the
 * table works off that booking id, every status, vehicle, guide, ticketing and task control behaves exactly like the
 * main itinerary — and never mixes with the main itinerary's days.
 */
function ExtraSaleSection({ sale }: { sale: ExtraSale }) {
  const extraId = sale.extraBookingId as string;
  const { data: extra, isLoading, isError } = useQuery({
    queryKey: ['booking', extraId],
    queryFn: () => bookingApi.getOne(extraId),
    retry: false,
  });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <ShoppingBag className="h-4 w-4 text-orange-500" />
            {sale.exNumber}
          </span>
          {sale.companyName && <span className="text-xs text-slate-500">{sale.companyName}</span>}
          {sale.serviceDate && <span className="text-xs text-slate-500">Service date {sale.serviceDate}</span>}
          {sale.paxGroupName && <span className="text-xs text-slate-500">{sale.paxGroupName}</span>}
          <span className="text-xs font-semibold text-slate-700">{money(sale.totalAmount, sale.currency)}</span>
        </div>
        {/* Pax details, Edit, Amend, Additional booking, PDF … of this extra sale live on its own booking page. */}
        <Link
          href={`/bookings/${extraId}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Open {sale.exNumber}
        </Link>
      </div>

      {/* Request amend → (Super Admin confirms) → Amend extra sales. Renders nothing for people who may not amend. */}
      <ExtraSaleAmendControl sale={sale} className="border-b border-slate-100 px-5 py-2.5" />

      <div className="p-5">
        {isLoading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading {sale.exNumber}…
          </div>
        ) : isError || !extra ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            You don&apos;t have access to the itinerary of {sale.exNumber}.
          </p>
        ) : (
          <BookingItineraryTable
            itineraryScope="main"
            bookingId={extra.id}
            days={extra.itinerarySnapshot ?? []}
            departureDate={extra.departureDate ?? null}
            returnDate={extra.returnDate ?? null}
            roomAssignments={extra.roomAssignments ?? []}
            paxDetails={extra.paxDetails ?? []}
          />
        )}
      </div>
    </div>
  );
}

/** "Extra itinerary" tab of a booking's Itinerary section: every extra sale linked to this booking, one table each. */
export function ExtraSalesItinerary({ sales }: { sales: ExtraSale[] }) {
  const ready = sales.filter((s) => !!s.extraBookingId);
  if (ready.length === 0) {
    return <p className="py-6 text-sm text-slate-500">No extra sales are linked to this booking.</p>;
  }
  return (
    <div className="space-y-5">
      {ready.map((s) => (
        <ExtraSaleSection key={s.id} sale={s} />
      ))}
    </div>
  );
}

/** Extra sales linked to a booking (empty while loading, or when the user may not see them). Shared by the Itinerary panel. */
export function useBookingExtraSales(bookingId: string, enabled: boolean) {
  const { data = [] } = useQuery({
    queryKey: ['extra-sales', 'by-booking', bookingId],
    queryFn: () => extraSalesApi.byBooking(bookingId),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
  return data;
}