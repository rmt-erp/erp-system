'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle, ArrowLeft, Calendar, ChevronRight, DollarSign, History, Loader2, Lock, MapPin, Users,
  FileText, Clock, CheckCircle2, CreditCard, Ban, Plane,
} from 'lucide-react';
import { bookingApi, type Booking, type BookingStatus } from '@/lib/api/bookingApi';
import { inventoryApi } from '@/lib/api/vendorApi';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { BookingVersionSwitcher } from '../../../components/BookingVersionSwitcher';
import { BookingItineraryPanel } from '../../../components/BookingItineraryPanel';
import { BookingInvoicePanel } from '../../../components/BookingInvoicePanel';
import { BookingTasksPanel } from '../../../components/BookingTasksPanel';
import { costingSummary } from '../../../components/BookingRevisionHistory';
import {
  scopeLabel,
  tripChangeLines,
  daysLabel,
  formatWhen,
  latestRevisionNumber,
  versionLabel,
} from '@/lib/booking-revision-view';

// Same badges as the booking detail page.
const STATUS_CONFIG: Record<BookingStatus, { label: string; icon: React.ReactNode; className: string }> = {
  draft:          { label: 'Draft',          icon: <FileText className="w-3 h-3" />,     className: 'bg-slate-100 text-slate-600' },
  tentative:      { label: 'Tentative',      icon: <Clock className="w-3 h-3" />,        className: 'bg-amber-50 text-amber-600 border border-amber-200' },
  confirmed:      { label: 'Confirmed',      icon: <CheckCircle2 className="w-3 h-3" />, className: 'bg-sky-50 text-sky-600 border border-sky-200' },
  partially_paid: { label: 'Partial Pay',    icon: <CreditCard className="w-3 h-3" />,   className: 'bg-violet-50 text-violet-600 border border-violet-200' },
  fully_paid:     { label: 'Fully Paid',     icon: <CheckCircle2 className="w-3 h-3" />, className: 'bg-emerald-50 text-emerald-600 border border-emerald-200' },
  in_progress:    { label: 'In Progress',    icon: <Plane className="w-3 h-3" />,        className: 'bg-blue-50 text-blue-600 border border-blue-200' },
  completed:      { label: 'Completed',      icon: <CheckCircle2 className="w-3 h-3" />, className: 'bg-slate-100 text-slate-600' },
  cancelled:      { label: 'Cancelled',      icon: <Ban className="w-3 h-3" />,          className: 'bg-rose-50 text-rose-500 border border-rose-200' },
};

// Same tab names and order as the booking detail page, minus the ones that are
// not part of a saved version (Pax Detail, Cost Breakdown and Amendments read
// live data, so they stay on the booking page).
const TABS = ['Itinerary', 'Invoice', 'Communication'] as const;
type Tab = typeof TABS[number];

/**
 * /bookings/[id]/revisions/[n] — one saved version of a booking, fully read-only.
 * Opened in a new tab from the version dropdown. It looks exactly like the booking
 * page (same header, stat cards, tabs, itinerary table, invoice and communication
 * panels) but is fed the version's stored snapshot and every panel is switched to
 * read-only, so nothing here can be edited, synced, paid or replied to.
 */
export default function BookingRevisionPage() {
  const params = useParams<{ id: string; revisionNumber: string }>();
  const bookingId = params.id;
  const revisionNumber = Number(params.revisionNumber);
  const validNumber = Number.isInteger(revisionNumber) && revisionNumber >= 1;
  const [activeTab, setActiveTab] = useState<Tab>('Itinerary');

  const { data: booking } = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => bookingApi.getOne(bookingId),
  });
  const { data: revisions = [] } = useQuery({
    queryKey: ['booking-revisions', bookingId],
    queryFn: () => bookingApi.listRevisions(bookingId),
  });
  const { data: revision, isLoading, isError } = useQuery({
    queryKey: ['booking-revision', bookingId, revisionNumber],
    queryFn: () => bookingApi.getRevision(bookingId, revisionNumber),
    enabled: validNumber,
  });
  const { data: nprPerUsd = 135 } = useQuery({
    queryKey: ['usd-rate-for-booking-pricing'],
    queryFn: () => inventoryApi.getUSDRate().then((r) => r ?? 135).catch(() => 135),
  });

  const latest = latestRevisionNumber(revisions);

  // The live booking with this version's saved fields laid over it. Payments are
  // real-world money and are not versioned, so paid amount stays live.
  const viewBooking: Booking | null =
    booking && revision
      ? ({
          ...booking,
          itinerarySnapshot: revision.snapshot.itinerarySnapshot ?? [],
          packages: revision.snapshot.packages ?? booking.packages,
          costing: revision.snapshot.costing,
          totalAmount: revision.snapshot.totalAmount,
          currency: revision.snapshot.currency,
          departureDate: revision.snapshot.departureDate ?? booking.departureDate,
          returnDate: revision.snapshot.returnDate ?? booking.returnDate,
          adultsCount: revision.snapshot.adultsCount,
          childrenCount: revision.snapshot.childrenCount,
          infantsCount: revision.snapshot.infantsCount,
          paxSize: revision.snapshot.paxSize,
          itineraryTitle: revision.snapshot.itineraryTitle ?? booking.itineraryTitle,
          destination: revision.snapshot.destination ?? booking.destination,
          balanceAmount: Number(revision.snapshot.totalAmount) - Number(booking.paidAmount),
        } as Booking)
      : null;

  const sc = booking ? STATUS_CONFIG[booking.status] : null;
  const paidPct =
    viewBooking && viewBooking.totalAmount > 0
      ? Math.min(100, Math.round((viewBooking.paidAmount / viewBooking.totalAmount) * 100))
      : 0;

  return (
    <Can
      permission="bookings.view"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
          <AccessDeniedFallback mode="inline" action="view this booking" />
        </div>
      }
    >
      <div className="min-h-screen bg-slate-50">
        {/* Top bar */}
        <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-3.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              <Link href={`/bookings/${bookingId}`}>
                <button className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-700 transition-colors shrink-0">
                  <ArrowLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Booking</span>
                </button>
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="text-sm font-bold text-slate-800 truncate">{booking?.bookingNumber ?? 'Booking'}</span>
              {sc && (
                <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ml-1 ${sc.className}`}>
                  {sc.icon}{sc.label}
                </span>
              )}
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                <Lock className="w-3 h-3" />
                Locked
              </span>
              {validNumber && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  <History className="w-3 h-3" />
                  Version {revisionNumber}
                </span>
              )}
            </div>
            <BookingVersionSwitcher bookingId={bookingId} revisions={revisions} viewing={validNumber ? revisionNumber : undefined} />
          </div>
        </div>

        {!validNumber || isError ? (
          <div className="max-w-7xl mx-auto px-6 py-6">
            <div className="bg-white rounded-2xl border border-slate-200 py-14 text-center space-y-2">
              <AlertCircle className="w-7 h-7 text-rose-300 mx-auto" />
              <p className="text-sm font-medium text-slate-800">This version does not exist.</p>
              <Link href={`/bookings/${bookingId}`} className="text-xs text-sky-600 hover:underline">Back to the booking</Link>
            </div>
          </div>
        ) : isLoading || !revision || !viewBooking ? (
          <div className="py-20 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400 mx-auto" />
          </div>
        ) : (
          <>
            {/* Which version is this? */}
            <div
              className={`border-b px-6 py-2.5 ${
                revisionNumber === latest
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="max-w-7xl mx-auto text-sm">
                {revisionNumber === latest ? (
                  <>
                    <span className="font-semibold">{versionLabel(revision)} is the latest version.</span> It matches the booking page.
                  </>
                ) : (
                  <>
                    <span className="font-semibold">You are viewing {versionLabel(revision)}, an earlier version.</span> It is read only
                    and may differ from the current booking.{' '}
                    <Link href={`/bookings/${bookingId}`} className="font-medium underline underline-offset-2">
                      Open the latest (version {latest})
                    </Link>
                  </>
                )}
                <p className="text-xs opacity-80 mt-0.5">
                  {revision.kind === 'original'
                    ? `The booking as it was when locked. Saved ${formatWhen(revision.createdAt)}.`
                    : `Saved ${formatWhen(revision.createdAt)}${revision.createdByName ? ` by ${revision.createdByName}` : ''}.`}
                </p>
              </div>
            </div>

            {/* Hero strip */}
            <div className="bg-white border-b border-slate-100 px-6 py-5">
              <div className="max-w-7xl mx-auto">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{viewBooking.itineraryTitle}{viewBooking.destination ? ` · ${viewBooking.destination}` : ''}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <h1 className="text-2xl font-bold text-slate-900">{viewBooking.bookingNumber}</h1>
                    </div>
                  </div>
                  {/* Payment bar */}
                  <div className="sm:text-right">
                    <p className="text-xs text-slate-400 mb-1">
                      {viewBooking.currency} {Number(viewBooking.paidAmount).toLocaleString()} paid of {Number(viewBooking.totalAmount).toLocaleString()}
                    </p>
                    <div className="w-48 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-400 rounded-full transition-all" style={{ width: `${paidPct}%` }} />
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">{paidPct}% paid</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Stat cards */}
            <div className="bg-white border-b border-slate-100 px-6 py-4">
              <div className="max-w-7xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-3">
                <StatCard
                  icon={<Users className="w-4 h-4 text-slate-400" />}
                  label="Travellers"
                  value={`${viewBooking.adultsCount} adult${viewBooking.adultsCount !== 1 ? 's' : ''}${viewBooking.childrenCount ? `, ${viewBooking.childrenCount} child` : ''}`}
                />
                <StatCard
                  icon={<Calendar className="w-4 h-4 text-slate-400" />}
                  label="Departure"
                  value={new Date(viewBooking.departureDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                />
                <StatCard
                  icon={<Calendar className="w-4 h-4 text-slate-400" />}
                  label="Return"
                  value={new Date(viewBooking.returnDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                />
                <StatCard
                  icon={<DollarSign className="w-4 h-4 text-slate-400" />}
                  label="Balance Due"
                  value={`USD ${(viewBooking.currency === 'USD'
                    ? Number(viewBooking.balanceAmount)
                    : Number(viewBooking.balanceAmount) / nprPerUsd
                  ).toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                  valueClass={viewBooking.balanceAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}
                />
              </div>
            </div>

            {/* Tabs */}
            <div className="bg-white border-b border-slate-200 px-6">
              <div className="max-w-7xl mx-auto flex gap-0">
                {TABS.map((t) => (
                  <button
                    key={t}
                    onClick={() => setActiveTab(t)}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                      activeTab === t
                        ? 'border-slate-900 text-slate-900'
                        : 'border-transparent text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab content */}
            <div className="max-w-7xl mx-auto px-6 py-6 space-y-5">
              {/* What this version changed */}
              {revision.kind === 'amendment' && (
                <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100">
                    <h2 className="text-sm font-semibold text-slate-800">What changed in this version</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {[scopeLabel(revision.scope), daysLabel(revision.amendedDayNumbers) || null, costingSummary(revision)]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                  <div className="px-5 py-4 space-y-2">
                    {tripChangeLines(revision).length > 0 && (
                      <div className="rounded-lg bg-slate-50 px-3 py-2">
                        <p className="text-xs font-semibold text-slate-700">Trip details</p>
                        <ul className="mt-1 space-y-0.5">
                          {tripChangeLines(revision).map((l, i) => <li key={i} className="text-xs text-slate-600">{l}</li>)}
                        </ul>
                      </div>
                    )}
                    {(revision.changes?.days ?? []).length === 0 ? (
                      tripChangeLines(revision).length === 0 ? <p className="text-xs text-slate-400">No itinerary content changed.</p> : null
                    ) : (
                      revision.changes.days.map((d) => (
                        <div key={d.dayNumber} className="rounded-lg bg-slate-50 px-3 py-2">
                          <p className="text-xs font-semibold text-slate-700">Day {d.dayNumber}</p>
                          <ul className="mt-1 space-y-0.5">
                            {d.lines.map((l, i) => <li key={i} className="text-xs text-slate-600">{l}</li>)}
                          </ul>
                        </div>
                      ))
                    )}
                    {revision.reason && (
                      <p className="text-xs text-slate-600 pt-1">
                        <span className="font-semibold text-slate-700">Reason: </span>{revision.reason}
                      </p>
                    )}
                  </div>
                </section>
              )}

              {activeTab === 'Itinerary' && (
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Itinerary</h1>
                  <p className="text-slate-500 text-sm mb-6">
                    {viewBooking.packages?.length > 1
                      ? `The ${viewBooking.packages.length} itinerary packages this booking was made from, day by day.`
                      : 'The day-by-day plan this booking was made from.'}
                  </p>
                  <BookingItineraryPanel booking={viewBooking} readOnly />
                </div>
              )}

              {activeTab === 'Invoice' && (
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Invoice</h1>
                  <p className="text-slate-500 text-sm mb-6">Costing this booking was quoted at, and its payment history.</p>
                  <BookingInvoicePanel booking={viewBooking} readOnly />
                </div>
              )}

              {activeTab === 'Communication' && (
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Communication</h1>
                  <p className="text-slate-500 text-sm mb-6">Route tasks to departments and assign teammates — everyone on a task can reply in its thread until it's marked resolved.</p>
                  <BookingTasksPanel bookingId={viewBooking.id} readOnly />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Can>
  );
}

function StatCard({ icon, label, value, valueClass }: {
  icon: React.ReactNode; label: string; value: string; valueClass?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div>
        <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">{label}</p>
        <p className={`text-sm font-semibold text-slate-800 ${valueClass ?? ''}`}>{value}</p>
      </div>
    </div>
  );
}