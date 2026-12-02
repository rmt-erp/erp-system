'use client';

import { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { AdditionalBookingModal } from './AdditionalBookingModal';

/**
 * "Additional booking" button — sits to the left of the Amend / Edit button and opens the Additional booking window
 * (pre night, post night, airport arrival / departure). Shown on confirmed bookings and on bookings that are not
 * confirmed yet. The caller decides who sees it (same rule as Amend).
 */
export function AdditionalBookingButton({ booking }: { booking: Booking }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Add pre nights, post nights or airport transfers to this booking. Saved as a new version."
        className="flex items-center gap-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-3 py-2 transition-colors"
      >
        <CalendarPlus className="w-3.5 h-3.5" />
        Additional booking
      </button>

      {open && <AdditionalBookingModal booking={booking} open onClose={() => setOpen(false)} />}
    </>
  );
}