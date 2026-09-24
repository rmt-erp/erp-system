'use client';

import Link from 'next/link';
import { Package, ExternalLink } from 'lucide-react';
import { Booking } from '@/lib/api/bookingApi';
import { BookingItineraryTable } from './BookingItineraryTable';

/**
 * Itinerary tab on the booking detail page. Shown as a day-by-day trip-sheet
 * TABLE (Date / Program / Accommodation / Transport / Airline / Guide /
 * Permit / Activities / Activity Suppliers, each supplier column paired with
 * a changeable confirmation-status dropdown) fed with
 * `booking.itinerarySnapshot` — the frozen, already overlap-corrected day
 * sequence captured at creation time (see
 * BookingsService#createFromItineraryPackages / combineBookingItineraryDays)
 * — so this tab never has to recombine anything itself and always matches
 * what the office actually booked, even if a source itinerary is edited or
 * deleted later. See BookingItineraryTable for the table + status wiring.
 */
export function BookingItineraryPanel({ booking }: { booking: Booking }) {
  const days = booking.itinerarySnapshot ?? [];
  const packages = booking.packages ?? [];

  return (
    <div className="space-y-5">
      {packages.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
            <Package className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              {packages.length > 1 ? `${packages.length} Costing Packages` : 'Costing Package'}
            </span>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {packages.map((pkg) => (
              <div key={pkg.itineraryId} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{pkg.title}</p>
                    {pkg.destination && (
                      <p className="text-[11px] text-slate-400 mt-0.5 truncate">{pkg.destination}</p>
                    )}
                  </div>
                  <Link href={`/itinerary/plan/${pkg.itineraryId}`} target="_blank">
                    <ExternalLink className="w-3.5 h-3.5 text-slate-300 hover:text-slate-500 shrink-0" />
                  </Link>
                </div>
                <p className="text-[11px] text-slate-400 mt-2">
                  {pkg.numberOfDays} day{pkg.numberOfDays !== 1 ? 's' : ''}
                  {pkg.overlapsWithPrevious ? ' · handover day shared with previous package' : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <BookingItineraryTable
          bookingId={booking.id}
          days={days}
          departureDate={booking.departureDate ?? null}
          returnDate={booking.returnDate ?? null}
        />
      </div>
    </div>
  );
}