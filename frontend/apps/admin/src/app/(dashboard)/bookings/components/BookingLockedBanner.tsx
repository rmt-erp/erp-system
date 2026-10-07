'use client';

import { Lock } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { isBookingLocked } from '@/lib/booking-lock';

/** Banner shown to everyone once a booking is confirmed (and stays confirmed / progressed). */
export function BookingLockedBanner({ booking }: { booking: Booking }) {
  if (!isBookingLocked(booking)) return null;
  return (
    <div className="bg-sky-50 border-b border-sky-200 px-6 py-2.5">
      <div className="max-w-7xl mx-auto flex items-center gap-2 text-sm text-sky-800">
        <Lock className="w-4 h-4 shrink-0" />
        <span>
          <span className="font-semibold">This booking is confirmed and locked</span>. Changes are made through an amendment, and every version is kept.
        </span>
      </div>
    </div>
  );
}