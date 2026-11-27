'use client';

import Link from 'next/link';
import { Package, ExternalLink, Lock, Eye, Filter } from 'lucide-react';
import { Booking } from '@/lib/api/bookingApi';
import { BookingItineraryTable } from './BookingItineraryTable';
import { BookingItineraryPdfSection } from './BookingItineraryPdfSection';
import { isBookingLocked } from '@/lib/booking-lock';
import { useItineraryAccess } from '@/hooks/use-itinerary-access';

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
 *
 * Also hosts the "Itinerary PDF" block (view / edit the Full and Short Detail
 * PDF — see BookingItineraryPdfSection). Once the booking is confirmed
 * (isBookingLocked) everything here is read-only: the table's status / PNR /
 * TTL / guide / vehicle controls and the PDF Edit actions are all locked.
 *
 * Who sees what (see useItineraryAccess):
 *   • Super Admin / Admin (and Sales Admin) — everything, editable as before.
 *   • Sales — everything, but VIEW-ONLY: nothing in the table or the PDF block can be changed, except the
 *     Flight band's Arrival / Departure columns (flight number + time), which only the Sales department fills in.
 *   • Work departments (Hotel, Transport, Ticketing, Guide, Permit, Activities) — only while a task
 *     from the Itinerary is open for them, and then ONLY the table with Date, Program and the
 *     assigned column group(s); the costing-package cards and the PDF block are not shown.
 */
export function BookingItineraryPanel({ booking, readOnly = false }: { booking: Booking; readOnly?: boolean }) {
  const days = booking.itinerarySnapshot ?? [];
  const packages = booking.packages ?? [];
  const access = useItineraryAccess(booking.id);
  const salesView = access.mode === 'sales';
  const taskView = access.mode === 'task';

  return (
    <div className="space-y-5">
      {salesView && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
          <Eye className="w-4 h-4 shrink-0" />
          <span>
            You have view-only access to the itinerary, except the Arrival and Departure flight details, which you can fill in.
            To change anything else on this booking, use Amend.
          </span>
        </div>
      )}
      {taskView && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          <Filter className="w-4 h-4 shrink-0" />
          <span>Showing only the part of the itinerary you work on — your department&apos;s columns and any part a task was assigned to you for.</span>
        </div>
      )}

      {(readOnly || isBookingLocked(booking)) && (
        <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-800">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            {readOnly
              ? 'This is a saved version of the booking — the itinerary is view-only.'
              : salesView
                ? 'This booking is confirmed and locked — the itinerary is view-only, except the Arrival and Departure flight details.'
                : 'This booking is confirmed and locked — the itinerary is view-only.'}
          </span>
        </div>
      )}

      {!taskView && packages.length > 0 && (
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

      {/* The PDF is built from the live itinerary, so it is not shown on a saved version. */}
      {!readOnly && !taskView && <BookingItineraryPdfSection booking={booking} viewOnly={salesView} />}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <BookingItineraryTable
          bookingId={booking.id}
          days={days}
          departureDate={booking.departureDate ?? null}
          returnDate={booking.returnDate ?? null}
          readOnly={readOnly}
          roomAssignments={booking.roomAssignments ?? []}
          paxDetails={booking.paxDetails ?? []}
        />
      </div>
    </div>
  );
}