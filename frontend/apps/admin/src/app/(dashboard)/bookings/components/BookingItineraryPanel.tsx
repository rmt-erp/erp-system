'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Package, ExternalLink, Lock, Eye, Filter } from 'lucide-react';
import { Booking } from '@/lib/api/bookingApi';
import { BookingItineraryTable } from './BookingItineraryTable';
import { BookingItineraryPdfSection } from './BookingItineraryPdfSection';
import { ExtraSalesItinerary, useBookingExtraSales } from './ExtraSalesItinerary';
import { ExtraSaleOwnAmendControl } from './ExtraSaleAmendControl';
import { isBookingLocked } from '@/lib/booking-lock';
import { additionalKindOfDay } from '@/lib/booking-additional';
import { useItineraryAccess } from '@/hooks/use-itinerary-access';
import { bookingTasksApi } from '@/lib/api/bookingTasksApi';
import { parseItineraryScope, taskScopeOf } from '@/lib/task-sections';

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
 * Also hosts the "Itinerary PDF" block (view / edit the Descriptive and Client Itinerary
 * PDF — see BookingItineraryPdfSection). Once the booking is confirmed
 * (isBookingLocked) everything here is read-only: the table's status / PNR /
 * TTL / guide / vehicle controls and the PDF Edit actions are all locked.
 *
 * When the booking has additional days (pre night, post night, airport arrival / departure — see
 * lib/booking-additional.ts), the table is split in two tabs: "Main itinerary" (the trip itself) and "Additional
 * booking itinerary" (those added days). Same table, same columns, same controls — only the days it is given differ.
 * A third tab, "Extra itinerary", sits next to them whenever extra sales (Extra Sales page) are linked to this booking: it
 * shows each extra sale's services in that same table (see ExtraSalesItinerary).
 * Day numbers are never changed, so every status / PNR / voucher key keeps pointing at the same day. A booking with no
 * additional day shows no tabs and the table exactly as before.
 *
 * Who sees what (see useItineraryAccess) — EVERY user sees all the table's columns; the access mode only decides
 * what they may change:
 *   • Super Admin / Admin (and Sales Admin) — everything, editable as before.
 *   • Sales — everything, but VIEW-ONLY: nothing in the table or the PDF block can be changed, except the
 *     Flight band's Arrival / Departure columns (flight number + time), which only the Sales department fills in.
 *   • Work departments (Hotel, Transport, Ticketing, Guide, Permit, Activities) — the whole table, but only the
 *     column group(s) of an open task assigned to them (or their own band, with the itinerary-update permission)
 *     can be worked; every other column is view-only. The costing-package cards and the PDF block are not shown.
 */
export function BookingItineraryPanel({ booking, readOnly = false }: { booking: Booking; readOnly?: boolean }) {
  const days = booking.itinerarySnapshot ?? [];
  const packages = booking.packages ?? [];
  const access = useItineraryAccess(booking.id);
  const salesView = access.mode === 'sales';
  const taskView = access.mode === 'task';
  // A work-department user with no open task: they can still view the whole table, but nothing in it is editable.
  const noTaskView = access.mode === 'none';
  // Work-department users (with or without an open task, or while their tasks load) only get the table itself —
  // not the costing-package cards, the PDF block or the Extra itinerary tab.
  const limitedView = taskView || noTaskView || (access.mode === 'loading' && access.hydrated);

  // A task notification / My Tasks card opens the Itinerary tab with ?scope=main|additional&section=…&task=… — show the half
  // (Main itinerary / Additional booking itinerary) the task was assigned from. Links without a scope fall back to the task itself.
  const searchParams = useSearchParams();
  const onItineraryLink = !readOnly && searchParams?.get('tab')?.toLowerCase() === 'itinerary';
  const linkedScopeParam = onItineraryLink ? parseItineraryScope(searchParams?.get('scope')) : null;
  const linkedTaskId = onItineraryLink ? searchParams?.get('task') : null;
  const { data: linkedLookup = [] } = useQuery({
    queryKey: ['booking-tasks', booking.id],
    queryFn: () => bookingTasksApi.list(booking.id),
    enabled: !!linkedTaskId && !linkedScopeParam,
    staleTime: 30_000,
    retry: false,
  });
  const linkedTask = linkedTaskId ? linkedLookup.find((t) => t.id === linkedTaskId) : undefined;
  const linkedScope = linkedScopeParam ?? (linkedTask ? taskScopeOf(linkedTask) : null);

  // Extra sales linked to this booking by QT number. Work-department users who only see their own part of the itinerary
  // (taskView) and saved versions (readOnly) don't get the tab.
  const extraSales = useBookingExtraSales(booking.id, !readOnly && !limitedView);
  const hasExtra = !readOnly && !limitedView && extraSales.length > 0;
  // The Extra Sales list opens a linked extra sale with ?tab=itinerary&scope=extra.
  const wantsExtra = onItineraryLink && searchParams?.get('scope')?.toLowerCase() === 'extra';

  const [tab, setTab] = useState<'main' | 'additional' | 'extra'>(linkedScope ?? (wantsExtra ? 'extra' : 'main'));
  useEffect(() => {
    if (linkedScope) setTab(linkedScope);
    else if (wantsExtra) setTab('extra');
  }, [linkedScope, linkedTaskId, wantsExtra]);
  const { mainDays, additionalDays } = useMemo(
    () => ({
      mainDays: days.filter((d: any) => additionalKindOfDay(d) === null),
      additionalDays: days.filter((d: any) => additionalKindOfDay(d) !== null),
    }),
    [days],
  );
  const split = additionalDays.length > 0 && mainDays.length > 0;
  const activeTab: 'main' | 'additional' | 'extra' = tab === 'extra' ? (hasExtra ? 'extra' : 'main') : split ? tab : 'main';
  const onExtraTab = activeTab === 'extra';
  const showTabs = split || hasExtra;
  const shownDays = !split ? days : activeTab === 'additional' ? additionalDays : mainDays;
  // The table dates a day from the departure date, and gives the LAST day it is shown the return date. With a split,
  // only the tab that holds the last day of the whole booking may use the return date.
  const lastDayOfBooking = days.reduce((max: number, d: any) => Math.max(max, Number(d?.dayNumber) || 0), 0);
  const shownHasLastDay = shownDays.some((d: any) => Number(d?.dayNumber) === lastDayOfBooking);
  // The half of the Itinerary tab the table below stands for (a booking made only of additional days is all "additional").
  const tableScope: 'main' | 'additional' =
    split ? (activeTab === 'additional' ? 'additional' : 'main') : days.length > 0 && additionalDays.length === days.length ? 'additional' : 'main';
  const shownReturnDate = !split || shownHasLastDay ? (booking.returnDate ?? null) : null;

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
          <span>
            You can view the whole itinerary. You can only update your department&apos;s columns and any part a task was
            assigned to you for — everything else is view-only.
          </span>
        </div>
      )}
      {noTaskView && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
          <Eye className="w-4 h-4 shrink-0" />
          <span>
            You can view the whole itinerary. Its columns become editable for you once a task is assigned to you or your department.
          </span>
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

      {!limitedView && packages.length > 0 && (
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
      {!readOnly && !limitedView && <BookingItineraryPdfSection booking={booking} viewOnly={salesView} />}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        {showTabs && (
          <div role="tablist" aria-label="Itinerary" className="mb-4 inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(
              [
                { id: 'main', label: 'Main itinerary', count: split ? mainDays.length : days.length },
                ...(split ? [{ id: 'additional', label: 'Additional booking itinerary', count: additionalDays.length }] : []),
                ...(hasExtra ? [{ id: 'extra', label: 'Extra itinerary', count: extraSales.length }] : []),
              ] as { id: 'main' | 'additional' | 'extra'; label: string; count: number }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  activeTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
                <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{t.count}</span>
              </button>
            ))}
          </div>
        )}
        {onExtraTab ? (
          <ExtraSalesItinerary sales={extraSales} />
        ) : (
        <BookingItineraryTable
          key={activeTab}
          itineraryScope={tableScope}
          bookingId={booking.id}
          days={shownDays}
          departureDate={booking.departureDate ?? null}
          returnDate={shownReturnDate}
          readOnly={readOnly}
          roomAssignments={booking.roomAssignments ?? []}
          paxDetails={booking.paxDetails ?? []}
          // "Email vendor" on the Stay band is for the main itinerary only.
          hideStayVendorEmail={shownDays.length > 0 && shownDays.every((d: any) => additionalKindOfDay(d) !== null)}
          // On an extra sale's own booking page, its amend control sits next to Re-sync (nothing shows on ordinary bookings).
          toolbarExtra={!readOnly && !limitedView && activeTab === 'main' ? <ExtraSaleOwnAmendControl bookingId={booking.id} /> : undefined}
        />
        )}
      </div>
    </div>
  );
}