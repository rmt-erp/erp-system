'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, ArrowUpRight } from 'lucide-react';
import { bookingApi } from '@/lib/api/bookingApi';
import { formatDateForDisplay } from '@/lib/date-format';

export function BookingsTab({ customerId }: { customerId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['customer-bookings', customerId],
    queryFn: () => bookingApi.list({ customerId, limit: 50 }),
  });

  const bookings = data?.data ?? [];

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    );
  }

  if (bookings.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
        <Briefcase className="h-8 w-8 text-muted-foreground/50" />
        <p className="mt-3 text-sm font-medium text-foreground">No bookings yet</p>
        <p className="mt-1 text-xs text-muted-foreground">Bookings created for this customer will appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {bookings.map((booking) => (
        <Link
          key={booking.id}
          href={`/bookings/${booking.id}`}
          className="group flex items-center justify-between rounded-xl border border-border/80 bg-card p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
        >
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-foreground">{booking.itineraryTitle}</p>
              <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium capitalize text-muted-foreground">
                {booking.status.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {booking.bookingNumber} · {booking.destination} · {formatDateForDisplay(booking.departureDate)} –{' '}
              {formatDateForDisplay(booking.returnDate)}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-semibold text-foreground">
                {Number(booking.totalAmount).toLocaleString(undefined, { style: 'currency', currency: booking.currency || 'USD' })}
              </p>
              <p className="text-[11px] text-muted-foreground">{booking.paxSize} pax</p>
            </div>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
        </Link>
      ))}
    </div>
  );
}
