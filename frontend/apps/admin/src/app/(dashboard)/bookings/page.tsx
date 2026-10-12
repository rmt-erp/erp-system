'use client';

import { useState } from 'react';
import { useQuery, useQueries } from '@tanstack/react-query';
import Link from 'next/link';
import { bookingApi, Booking, BookingStatus } from '@/lib/api/bookingApi';
import { inventoryApi } from '@/lib/api/vendorApi';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { useFinancialPolicy } from '@/lib/api/financial-policy';
import { grandTotalForPax } from '../itinerary/components/PricingSheet';
import { DeleteBookingDialog } from './components/DeleteBookingDailog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Can } from '@/components/can';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useIsReservation } from '@/hooks/use-is-reservation';
import { useCanWorkTicketing } from '@/hooks/use-is-ticketing';
import {
  bookingTicketingApi,
  TICKETING_STATUS_CHIP,
  TICKETING_STATUS_LABEL,
  type TicketingBookingSummary,
} from '@/lib/api/bookingTicketingApi';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import {
  Search, Plus, ChevronLeft, ChevronRight,
  Calendar, Users, FileText, User, Eye, Download, Loader2, ExternalLink,
} from 'lucide-react';

const STATUS_CONFIG: Record<BookingStatus, { label: string; className: string }> = {
  draft:          { label: 'Draft',          className: 'bg-slate-100 text-slate-500' },
  tentative:      { label: 'Tentative',      className: 'bg-amber-50 text-amber-600 border border-amber-200' },
  confirmed:      { label: 'Confirmed',      className: 'bg-sky-50 text-sky-600 border border-sky-200' },
  partially_paid: { label: 'Partial',        className: 'bg-violet-50 text-violet-600 border border-violet-200' },
  fully_paid:     { label: 'Paid',           className: 'bg-emerald-50 text-emerald-600 border border-emerald-200' },
  in_progress:    { label: 'In Progress',    className: 'bg-blue-50 text-blue-600 border border-blue-200' },
  completed:      { label: 'Completed',      className: 'bg-slate-100 text-slate-600' },
  cancelled:      { label: 'Cancelled',      className: 'bg-rose-50 text-rose-500 border border-rose-200' },
};

// Every booking amount is shown in USD only, regardless of the currency
// (e.g. NPR) it was actually stored in — NPR amounts are converted using the
// current NPR-per-USD rate (same rate/source used on the itinerary Pricing
// Sheet and the new-booking flow: inventoryApi.getUSDRate()).
// Amounts are always rounded UP to the next whole dollar (no decimals) —
// e.g. 1.1 -> 2 and 1.9 -> 2 — never shown "in points".
function toRoundedUsd(amount: number, currency: string | undefined, nprPerUsd: number): number {
  const usd = (currency ?? 'USD').toUpperCase() === 'NPR' ? amount / nprPerUsd : amount;
  return Math.ceil(usd);
}

function fmtUsd(amount: number, currency: string | undefined, nprPerUsd: number): string {
  return `$${toRoundedUsd(amount, currency, nprPerUsd).toLocaleString()}`;
}

// Pulls the exact number shown in the Pricing Sheet's "Final Quotes" row —
// the per-person quote for the column matching this booking's own pax
// size — and multiplies it by that pax size. Mirrors, step for step, what
// you'd do by eye on the sheet: find the pax-size column, read its Final
// Quotes figure, × pax size.
//
// The sheet only ever RENDERS a Final Quotes row when the itinerary has
// markup turned on (PricingSheet: `{hasAny && hasMarkup && (...Final
// Quotes row...)}`) — with markup off, the sheet's last real figure for a
// column is its "Total" row instead (Sub Total + Tour Leader Cost, no
// markup applied). So this mirrors the sheet exactly by branching the same
// way: markup on → read Final Quotes for the pax-size column; markup off →
// there is no Final Quotes to read, so fall back to that column's Total,
// the same one-column-value-×-pax-size approach either way.
function liveBookingGroupTotal(
  b: Booking,
  itinerary: any | undefined,
  nprPerUsd: number,
  vatRate: number,
  agentNames: string[],
): number | null {
  if (!itinerary) return null;
  const paxSize = b.paxSize || (b.adultsCount + b.childrenCount) || 1;

  // Same inputs both Final Quotes and Total are built from: Sub Total +
  // Tour Leader cost for the pax-size column — see PricingSheet's own
  // "Total" row (Math.round(grandTotals[i] + tourLeaderTotalPerPaxByCol[i]))
  // and "Final Quotes" row (that same figure, with markup applied on top).
  // agentNames MUST be the itinerary's resolved agent NAME strings (not
  // ids, not []) — buildPricing falls back to itinerary.selectedAgentIds
  // whenever this is empty, and matching agent-specific rates by id
  // instead of name silently fails, pricing every such line at the
  // non-agent rate instead of the itinerary's real agent rate.
  const columnTotalPreMarkup = grandTotalForPax(itinerary, nprPerUsd, agentNames, 0, vatRate, paxSize);
  const hasMarkup = !!itinerary.hasMarkup && Number(itinerary.markupPercent) > 0;
  const markupPercent = hasMarkup ? Number(itinerary.markupPercent) : 0;

  // Read whichever row the sheet is actually showing for this itinerary:
  // Final Quotes (Total + markup) when markup is on, otherwise plain Total
  // — never a markup of 0% masquerading as "Final Quotes" on a sheet that
  // never rendered one. Round HERE, same as the sheet does, before
  // multiplying by pax size.
  const perPaxFigure = hasMarkup
    ? Math.round(columnTotalPreMarkup * (1 + markupPercent / 100)) // Final Quotes
    : Math.round(columnTotalPreMarkup); // Total (no Final Quotes row exists)

  return perPaxFigure * paxSize;
}

// Used only as a placeholder while the live itinerary is still loading (or
// if it's unavailable, e.g. deleted) — the frozen per-person snapshot ×
// pax size, same as before. Still missing markup, so it's a rough
// placeholder, not the source of truth.
function frozenBookingGroupTotal(b: Booking): number {
  const paxSize = b.paxSize || (b.adultsCount + b.childrenCount) || 1;
  return Number(b.totalAmount) * paxSize;
}

// Arrival (departure) date as a sortable number — bookings with a missing or
// unparseable date sink to the bottom instead of breaking the order.
function arrivalTime(d?: string | null): number {
  const t = d ? new Date(d).getTime() : NaN;
  return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
}

const STATUS_FILTERS: { value: BookingStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'tentative', label: 'Tentative' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'partially_paid', label: 'Partial' },
  { value: 'fully_paid', label: 'Paid' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

/** Ticketing status of one booking: progress chip, "n/m with PNR", and the next time limit. */
function TicketingCell({ booking, summary }: { booking: Booking; summary?: TicketingBookingSummary }) {
  if (!summary) return <span className="text-slate-300 text-xs">…</span>;
  if (summary.totalLines === 0) return <span className="text-slate-400 text-xs">No flights</span>;
  const days = summary.nextTtlDays;
  const ttlText =
    summary.nextTtl && summary.status !== 'ticketed'
      ? days === null ? null
        : days < 0 ? `TTL overdue by ${Math.abs(days)}d`
        : days === 0 ? 'TTL today'
        : `TTL in ${days}d`
      : null;
  const urgent = summary.overdue || (days !== null && days <= 5);
  return (
    <Link href={`/bookings/${booking.id}?tab=ticketing`} className="block group/t" title="Open the Ticketing tab">
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${TICKETING_STATUS_CHIP[summary.status]}`}>
        {TICKETING_STATUS_LABEL[summary.status]}
      </span>
      <p className="text-[10px] text-slate-400 mt-0.5">
        PNR {summary.withPnr}/{summary.totalLines} · Ticketed {summary.ticketed}/{summary.totalLines}
      </p>
      {summary.emailLines > 0 && (
        <p className="text-[10px] text-slate-400">Airline email {summary.emailsSent}/{summary.emailLines}</p>
      )}
      {ttlText && (
        <p className={`text-[10px] font-semibold ${urgent ? 'text-rose-600' : 'text-slate-500'}`}>{ttlText}</p>
      )}
    </Link>
  );
}

export default function BookingsPage() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<BookingStatus | ''>('');
  const [search, setSearch] = useState('');
  const [quickViewBooking, setQuickViewBooking] = useState<Booking | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const isAdmin = useIsAdmin(); // Delete is restricted to Super Admin / Admin
  // Creating bookings is exclusively a Sales task — Reservation works the tasks Sales sends it.
  const isReservation = useIsReservation();
  // Ticketing (and Admins) also see how far each booking's flight ticketing has got.
  const showTicketing = useCanWorkTicketing();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['bookings', page, statusFilter],
    queryFn: () => bookingApi.list({
      page,
      limit: 15,
      status: statusFilter || undefined,
      // Server sorts the whole list by arrival date so ordering holds across pages.
      sortBy: 'arrival',
    }),
  });

  // Current NPR-per-USD rate, used to convert any NPR-denominated booking
  // totals to USD for display. Falls back to 135 if the rate can't be
  // fetched, matching the fallback used on the new-booking page.
  const { data: nprPerUsd = 135 } = useQuery({
    queryKey: ['usd-rate'],
    queryFn: () => inventoryApi.getUSDRate().then((r) => r ?? 135).catch(() => 135),
    staleTime: 5 * 60 * 1000,
  });

  // One itinerary fetch per DISTINCT itinerary on this page (deduped and
  // cached by React Query — switching pages/filters won't re-fetch an
  // itinerary already seen), used only to recompute each row's live Total
  // via liveBookingGroupTotal above.
  const bookingsOnPage = data?.data ?? [];
  const uniqueItineraryIds = Array.from(
    new Set(bookingsOnPage.map((b) => b.itineraryId).filter((id): id is string => !!id))
  );
  const itineraryQueries = useQueries({
    queries: uniqueItineraryIds.map((id) => ({
      queryKey: ['booking-total-itinerary', id],
      queryFn: () => itineraryApi.get(id),
      staleTime: 5 * 60 * 1000,
    })),
  });
  const itineraryById = new Map<string, any>();
  uniqueItineraryIds.forEach((id, idx) => {
    const itinData = itineraryQueries[idx]?.data;
    if (itinData) itineraryById.set(id, itinData);
  });

  // Inventory agents, so each itinerary's selectedAgentIds can be resolved
  // to actual agent NAME strings before pricing — same as every other page
  // that renders PricingSheet/grandTotalForPax (itinerary Pricing page,
  // booking create/edit/detail pages). Vendor agentPricing[].agent stores
  // the agent's name, not its id, so any agent-specific (net) rate on a
  // transport/hotel/guide/permit/activity line only matches when we pass
  // names here — passing ids (or nothing) silently falls through to the
  // non-agent/retail rate on every such line, inflating the Total column
  // above what the Pricing Sheet's own Final Quotes actually shows.
  const { data: agents = [] } = useQuery({
    queryKey: ['agents-for-booking-list-pricing'],
    queryFn: () => inventoryApi.getAgents().catch(() => []),
  });
  const agentNamesByItineraryId = new Map<string, string[]>();
  itineraryById.forEach((itinData, id) => {
    const selectedIds: string[] = itinData?.selectedAgentIds ?? [];
    agentNamesByItineraryId.set(
      id,
      (agents as any[]).filter((a: any) => selectedIds.includes(a.id)).map((a: any) => a.name),
    );
  });

  // Same VAT source the Pricing Sheet itself uses (Settings → Financial
  // Policy, Guide/Staff rows only) — same 13% fallback while it loads, so
  // the Total column here can never drift from the sheet just because this
  // page used a different (hardcoded) VAT assumption.
  const { data: financialPolicy } = useFinancialPolicy();
  const vatRate = financialPolicy?.vatRate ?? 13;

  // Total shown for a booking — live Pricing Sheet figure when the itinerary
  // has loaded, otherwise the frozen snapshot. Shared by the table and Quick View.
  const bookingTotalLabel = (b: Booking): string => {
    const live = liveBookingGroupTotal(
      b,
      itineraryById.get(b.itineraryId),
      nprPerUsd,
      vatRate,
      agentNamesByItineraryId.get(b.itineraryId ?? '') ?? [],
    );
    return live != null
      ? `$${live.toLocaleString()}`
      : fmtUsd(frozenBookingGroupTotal(b), b.currency, nprPerUsd);
  };

  const handleDownloadPdf = async (b: Booking) => {
    setDownloadingId(b.id);
    try {
      await bookingApi.downloadPdf(b.id, `${b.bookingNumber}.pdf`);
    } catch (e: any) {
      toast({
        title: 'Could not download PDF',
        description: e?.response?.data?.message ?? 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const searched = search
    ? data?.data.filter((b) =>
        (b.customerName ?? '').toLowerCase().includes(search.toLowerCase()) ||
        b.bookingNumber.toLowerCase().includes(search.toLowerCase()) ||
        b.bookingFileName?.toLowerCase().includes(search.toLowerCase())
      )
    : data?.data;

  // Table rows are ordered by booking arrival date (earliest first). The
  // server already does this across pages; sorting here as well keeps the
  // page correct regardless and keeps search results in the same order.
  const filtered = searched
    ? [...searched].sort((a, b) => arrivalTime(a.departureDate) - arrivalTime(b.departureDate))
    : searched;

  // Ticketing progress (PNR / airline email / ticketed, next time limit) for the bookings on this page.
  const ticketingIds = (filtered ?? []).map((b) => b.id);
  const { data: ticketingSummaries = [] } = useQuery({
    queryKey: ['booking-ticketing-summary', ticketingIds.join(',')],
    queryFn: () => bookingTicketingApi.summary(ticketingIds),
    enabled: showTicketing && ticketingIds.length > 0,
    retry: false,
    staleTime: 60_000,
  });
  const ticketingByBooking = new Map<string, TicketingBookingSummary>(ticketingSummaries.map((t) => [t.bookingId, t]));

  return (
    <Can
      permission="bookings.view"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
          <AccessDeniedFallback mode="inline" action="view bookings" />
        </div>
      }
    >
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Bookings</h1>
            {data && (
              <p className="text-xs text-slate-400 mt-0.5">{data.meta.total} total bookings</p>
            )}
          </div>
          {!isReservation && (
            <Can permission="bookings.create">
              <Link href="/bookings/new">
                <Button className="bg-slate-900 hover:bg-slate-700 text-white gap-1.5">
                  <Plus className="w-4 h-4" />
                  New Booking
                </Button>
              </Link>
            </Can>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-5">
        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bookings…"
              className="pl-9 h-9 border-slate-200 bg-white text-sm"
            />
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => { setStatusFilter(f.value as any); setPage(1); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  statusFilter === f.value
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="py-16 flex items-center justify-center">
              <div className="space-y-3 text-center">
                <div className="w-8 h-8 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-400">Loading bookings…</p>
              </div>
            </div>
          ) : !filtered?.length ? (
            <div className="py-20 text-center">
              <FileText className="w-10 h-10 text-slate-200 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-500">No bookings found</p>
              <p className="text-xs text-slate-400 mt-1">
                {search
                  ? 'Try a different search term'
                  : isReservation
                    ? 'Bookings will appear here once Sales creates them'
                    : 'Create your first booking to get started'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-5 py-3">Booking</th>
                    <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Booking File</th>
                    <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Dates</th>
                    <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Group</th>
                    <th className="text-right text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Total</th>
                    <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Status</th>
                    {showTicketing && (
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Ticketing</th>
                    )}
                    <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Created By</th>
                    <th className="text-right text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filtered.map((b) => {
                    const sc = STATUS_CONFIG[b.status];
                    return (
                      <tr
                        key={b.id}
                        className="hover:bg-slate-50 transition-colors group"
                      >
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/bookings/${b.id}`}
                            className="font-semibold text-slate-900 text-sm hover:text-slate-600 transition-colors"
                          >
                            {b.bookingNumber}
                          </Link>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(b.createdAt).toLocaleDateString()}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <FileText className="w-3 h-3 text-slate-300 shrink-0" />
                            <p className="text-sm text-slate-700 truncate max-w-[160px]">
                              {b.bookingFileName || <span className="text-slate-400">—</span>}
                            </p>
                          </div>
                          {b.destination && (
                            <p className="text-[11px] text-slate-400 ml-4.5 mt-0.5">{b.destination}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5 text-xs text-slate-600">
                            <Calendar className="w-3 h-3 text-slate-300 shrink-0" />
                            <span>
                              {new Date(b.departureDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                              {' – '}
                              {new Date(b.returnDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5 text-xs text-slate-600">
                            <Users className="w-3 h-3 text-slate-300 shrink-0" />
                            <span>{b.adultsCount + b.childrenCount}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <p className="text-sm font-semibold text-slate-900">
                            {bookingTotalLabel(b)}
                          </p>
                          {b.paidAmount > 0 && (
                            <p className="text-[10px] text-slate-400">
                              Paid: {fmtUsd(Number(b.paidAmount), b.currency, nprPerUsd)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${sc.className}`}>
                            {sc.label}
                          </span>
                        </td>
                        {showTicketing && (
                          <td className="px-4 py-3.5">
                            <TicketingCell booking={b} summary={ticketingByBooking.get(b.id)} />
                          </td>
                        )}
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5 text-xs text-slate-600">
                            <User className="w-3 h-3 text-slate-300 shrink-0" />
                            <span className="truncate max-w-[140px]" title={b.createdByName ?? undefined}>
                              {b.createdByName || <span className="text-slate-400">—</span>}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                              title="Quick view"
                              onClick={() => setQuickViewBooking(b)}
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-slate-400 hover:text-sky-600 hover:bg-sky-50"
                              title="Download PDF"
                              disabled={downloadingId === b.id}
                              onClick={() => handleDownloadPdf(b)}
                            >
                              {downloadingId === b.id
                                ? <Loader2 className="w-4 h-4 animate-spin" />
                                : <Download className="w-4 h-4" />}
                            </Button>
                            {isAdmin && (
                              <DeleteBookingDialog bookingId={b.id} bookingNumber={b.bookingNumber} variant="icon" />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        {data && data.meta.totalPages > 1 && (
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              Page {page} of {data.meta.totalPages} · {data.meta.total} results
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="h-8 px-3 border-slate-200"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 px-3 border-slate-200"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
    {/* Quick view */}
    <Dialog open={!!quickViewBooking} onOpenChange={(o) => { if (!o) setQuickViewBooking(null); }}>
      <DialogContent className="sm:max-w-md">
        {quickViewBooking && (() => {
          const q = quickViewBooking;
          const qsc = STATUS_CONFIG[q.status];
          const rows: [string, React.ReactNode][] = [
            ['Booking File', q.bookingFileName || '—'],
            ['Destination', q.destination || '—'],
            ['Customer', q.customerName || '—'],
            ['Dates', `${new Date(q.departureDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${new Date(q.returnDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`],
            ['Travellers', `${q.adultsCount + q.childrenCount} pax`],
            ['Total', bookingTotalLabel(q)],
            ['Paid', q.paidAmount > 0 ? fmtUsd(Number(q.paidAmount), q.currency, nprPerUsd) : '—'],
            ['Status', (
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${qsc.className}`}>
                {qsc.label}
              </span>
            )],
            ['Created By', q.createdByName || '—'],
          ];
          return (
            <>
              <DialogHeader>
                <DialogTitle>{q.bookingNumber}</DialogTitle>
                <DialogDescription>
                  Created {new Date(q.createdAt).toLocaleDateString()}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2.5 py-1">
                {rows.map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-slate-400 shrink-0">{label}</span>
                    <span className="text-right text-slate-800 font-medium truncate">{value}</span>
                  </div>
                ))}
              </div>
              <DialogFooter>
                <Link href={`/bookings/${q.id}`}>
                  <Button className="gap-1.5 bg-slate-900 hover:bg-slate-700 text-white">
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open booking
                  </Button>
                </Link>
              </DialogFooter>
            </>
          );
        })()}
      </DialogContent>
    </Dialog>
    </Can>
  );
}