'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { extraSalesApi } from '@/lib/api/extraSalesApi';
import { ExtraSaleAmendControl } from './ExtraSaleAmendControl';

/**
 * Shown at the top of a booking page that is really an EXTRA SALE (its number is the EX number): who it was sold to,
 * the company, the service date, the price and the review note — plus a link back to the QT booking when it has one.
 * Renders nothing for every ordinary booking.
 */
export function ExtraSaleBanner({ bookingId }: { bookingId: string }) {
  const { data: sale } = useQuery({
    queryKey: ['extra-sales', 'by-extra-booking', bookingId],
    queryFn: () => extraSalesApi.byExtraBooking(bookingId),
    staleTime: 60_000,
    retry: false,
  });
  if (!sale) return null;

  const money = `${sale.currency} ${Number(sale.totalAmount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <div className="border-b border-orange-200 bg-orange-50 px-6 py-2.5 text-sm text-orange-900">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <ShoppingBag className="h-4 w-4" /> Extra sale {sale.exNumber}
        </span>
        {sale.companyName && <span>{sale.companyName}</span>}
        {sale.serviceDate && <span>Service date {sale.serviceDate}</span>}
        <span className="font-semibold">
          {money}
          <span className="ml-1 font-normal text-orange-700">
            ({sale.priceBasis === 'per_person' ? `${sale.currency} ${sale.unitPrice} per person` : 'total'})
          </span>
        </span>
        {sale.qtNumber && sale.bookingId && (
          <Link href={`/bookings/${sale.bookingId}?tab=itinerary&scope=extra`} className="font-medium underline">
            Linked to {sale.qtNumber}
          </Link>
        )}
        {sale.review && <span className="basis-full text-xs text-orange-800">Review: {sale.review}</span>}
        <ExtraSaleAmendControl sale={sale} tone="banner" className="basis-full" />
      </div>
    </div>
  );
}