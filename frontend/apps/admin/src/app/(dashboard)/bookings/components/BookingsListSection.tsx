'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { bookingApi, Booking, BookingStatus, InvoiceTrackingStatus } from '@/lib/api/bookingApi';
import { inventoryApi } from '@/lib/api/vendorApi';
import { useBookingLatestPricing } from './useBookingLatestPricing';
import { DeleteBookingDialog } from './DeleteBookingDialog';
import { isBookingLocked } from '@/lib/booking-lock';
import { getConfirmBlockers } from './booking-confirm-readiness';
import { SendAgentEmailButton } from './SendAgentEmailDialog';
import { AssignBookingTaskMenu } from './AssignBookingTaskMenu';
import { useIsOperation, useOperationWorkingBookingIds } from '@/hooks/use-operation-access';
import { BookingRowDecisionActions } from './BookingRowDecisionActions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { bookingRef } from '@/lib/booking-ref';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useIsReservation } from '@/hooks/use-is-reservation';
import { useCanWorkTicketing } from '@/hooks/use-is-ticketing';
import { usePermission } from '@/hooks/use-permission';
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
import {
  Search, ChevronLeft, ChevronRight,
  Calendar, Users, FileText, Eye, Download, Loader2, ExternalLink, AlertTriangle, CheckCircle2, BedDouble,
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

/**
 * The booking's Total = the "Total Price" of its Invoice tab: the LATEST pricing sheet (useBookingLatestPricing — the
 * booking's saved days, all its itineraries and its pax size). `label` is null while that is still loading.
 */
function useBookingTotalLabel(booking: Booking): string | null {
  const latest = useBookingLatestPricing(booking);
  if (!latest.ready) return null;
  const amount = Number(latest.total).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${latest.currency} ${amount}`;
}

function BookingTotal({ booking }: { booking: Booking }) {
  const label = useBookingTotalLabel(booking);
  return <>{label ?? <span className="text-slate-400">…</span>}</>;
}

/** The "Send Email" button quotes the same total, so it only appears once the total is known. */
function BookingSendEmail({ booking }: { booking: Booking }) {
  const label = useBookingTotalLabel(booking);
  if (label === null) return <span className="text-xs text-slate-400">…</span>;
  return <SendAgentEmailButton booking={booking} priceLabel={label} />;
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

/**
 * Where a block booking is in its workflow (Confirm / Cancel → QT Generate → QT generated).
 * Shown under the booking status in the Block Booking view so Sales can see what is waiting for them.
 */
const BLOCK_STAGE_CHIP: Record<string, { label: string; className: string }> = {
  created: { label: 'Step 1 · Confirm or cancel', className: 'bg-orange-50 text-orange-700 border-orange-200' },
  // Older bookings assigned under the previous flow — same step as "created".
  tasks_assigned: { label: 'Step 1 · Confirm or cancel', className: 'bg-orange-50 text-orange-700 border-orange-200' },
  departure_confirmed: { label: 'Step 2 · QT Generate', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  qt_generated: { label: 'QT generated', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  handed_over: { label: 'Handed over', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  cancelled: { label: 'Departure cancelled', className: 'bg-rose-50 text-rose-600 border-rose-200' },
};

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


// ── Pending (items still to be confirmed before the booking can be confirmed) ──

/**
 * Number of items left before this booking can be confirmed — the exact same
 * count the "N items left before confirming" note on the booking detail page
 * shows (see getConfirmBlockers: every Pending / Cancelled supplier status plus
 * the vehicle number, road captain, PNR, TTL and guide picks the itinerary table asks for).
 * Only draft / tentative bookings can still be confirmed; every other status shows "—".
 */
function PendingCell({ booking, suppliers, loading }: { booking: Booking; suppliers?: any[]; loading: boolean }) {
  const confirmable = booking.status === 'draft' || booking.status === 'tentative';
  if (!confirmable) return <span className="text-slate-300 text-xs">—</span>;
  if (loading || !suppliers) return <span className="text-slate-300 text-xs">…</span>;

  const blockers = getConfirmBlockers(booking.itinerarySnapshot, suppliers, (booking as any).lineStatuses);
  if (blockers.length === 0) {
    return (
      <Link
        href={`/bookings/${booking.id}`}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600 text-[10px] font-semibold"
        title="Everything is confirmed — this booking can be confirmed now"
      >
        <CheckCircle2 className="w-3 h-3" /> Ready
      </Link>
    );
  }
  const tip = blockers
    .map((b) => `${b.section} · Day ${b.dayNumber} · ${b.label}\n  - ${b.issues.join('\n  - ')}`)
    .join('\n');
  return (
    <Link
      href={`/bookings/${booking.id}?tab=itinerary`}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-200 bg-amber-50 text-amber-700 text-[10px] font-semibold hover:bg-amber-100 transition-colors"
      title={`${blockers.length} pending — cannot confirm yet\n\n${tip}`}
    >
      <AlertTriangle className="w-3 h-3" />
      {blockers.length} pending
    </Link>
  );
}

// ── Invoice tracking: Invoice (dropdown) · Sent Date ───────────────────────────

const INVOICE_OPTIONS: { value: InvoiceTrackingStatus | ''; label: string; className: string }[] = [
  { value: '',                     label: '—',                    className: 'bg-slate-50 text-slate-400 border-slate-200' },
  { value: 'bank',                 label: 'BANK',                 className: 'bg-indigo-50 text-indigo-600 border-indigo-200' },
  { value: 'invoice_prepared',     label: 'INVOICE PREPARED',     className: 'bg-amber-50 text-amber-600 border-amber-200' },
  { value: 'invoice_sent',         label: 'INVOICE SENT',         className: 'bg-sky-50 text-sky-600 border-sky-200' },
  { value: 'invoice_not_prepared', label: 'INVOICE NOT PREPARED', className: 'bg-rose-50 text-rose-600 border-rose-200' },
  { value: 'payment_received',     label: 'PAYMENT RECEIVED',     className: 'bg-emerald-50 text-emerald-600 border-emerald-200' },
  { value: 'locally_paid',         label: 'LOCALLY PAID',         className: 'bg-teal-50 text-teal-600 border-teal-200' },
];

/**
 * Bookings saved before the new options existed hold the old value 'sent' — that is now "Invoice sent".
 * (A database migration converts them; this keeps the dropdown correct until it has run.)
 */
const normalizeInvoiceStatus = (v?: string | null): InvoiceTrackingStatus | '' =>
  v === 'sent' ? 'invoice_sent' : ((v ?? '') as InvoiceTrackingStatus | '');

const todayYmd = () => new Date().toISOString().slice(0, 10);
/** Booking dates come back as "YYYY-MM-DD" (or a full ISO string) — a date input needs the first 10 characters. */
const toDateInput = (d?: string | null) => (d ? String(d).slice(0, 10) : '');

const dateInputClass =
  'h-7 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] text-slate-700 outline-none focus:border-slate-400 disabled:opacity-60';

/**
 * Two <td>s — Invoice dropdown and Sent Date — saved per booking through
 * PATCH /bookings/:id/invoice-tracking. Optimistic: the cell flips immediately and rolls
 * back (with a toast) if the request fails. Choosing "Invoice sent" stamps today as the Sent Date
 * when none is set yet; either date can be changed afterwards.
 */
function InvoiceTrackingCells({ booking }: { booking: Booking }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState<InvoiceTrackingStatus | ''>(normalizeInvoiceStatus(booking.invoiceStatus));
  const [sentDate, setSentDate] = useState(toDateInput(booking.invoiceSentDate));
  const [saving, setSaving] = useState(false);

  // Follow the server copy whenever the list is refetched.
  useEffect(() => { setStatus(normalizeInvoiceStatus(booking.invoiceStatus)); }, [booking.invoiceStatus]);
  useEffect(() => { setSentDate(toDateInput(booking.invoiceSentDate)); }, [booking.invoiceSentDate]);

  const save = async (
    patch: { invoiceStatus?: InvoiceTrackingStatus | null; invoiceSentDate?: string | null },
    rollback: () => void,
  ) => {
    setSaving(true);
    try {
      const saved = await bookingApi.updateInvoiceTracking(booking.id, patch);
      // Keep every cached copy of the list (Bookings page + Department Dashboard) in step.
      qc.setQueriesData<{ data: Booking[]; meta: any } | undefined>({ queryKey: ['bookings'] }, (old) =>
        old && Array.isArray(old.data)
          ? {
              ...old,
              data: old.data.map((x) =>
                x.id === booking.id
                  ? { ...x, invoiceStatus: saved.invoiceStatus, invoiceSentDate: saved.invoiceSentDate }
                  : x,
              ),
            }
          : old,
      );
    } catch (e: any) {
      rollback();
      toast({
        title: 'Could not save invoice details',
        description: e?.response?.data?.message ?? 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const onStatus = (next: InvoiceTrackingStatus | '') => {
    const prevStatus = status;
    const prevSent = sentDate;
    setStatus(next);
    const patch: { invoiceStatus: InvoiceTrackingStatus | null; invoiceSentDate?: string } = { invoiceStatus: next || null };
    if (next === 'invoice_sent' && !sentDate) {
      const t = todayYmd();
      setSentDate(t);
      patch.invoiceSentDate = t;
    }
    void save(patch, () => { setStatus(prevStatus); setSentDate(prevSent); });
  };

  const onSentDate = (next: string) => {
    const prev = sentDate;
    setSentDate(next);
    void save({ invoiceSentDate: next || null }, () => setSentDate(prev));
  };

  const opt = INVOICE_OPTIONS.find((o) => o.value === status) ?? INVOICE_OPTIONS[0];

  return (
    <>
      <td className="px-4 py-3.5">
        <select
          value={status}
          disabled={saving}
          onChange={(e) => onStatus(e.target.value as InvoiceTrackingStatus | '')}
          title="Invoice status"
          className={`h-7 rounded-full border px-2.5 text-[11px] font-semibold outline-none cursor-pointer disabled:opacity-60 disabled:cursor-wait ${opt.className}`}
        >
          {INVOICE_OPTIONS.map((o) => (
            <option key={o.value || 'none'} value={o.value} className="bg-white text-slate-800 font-normal">
              {o.value === '' ? 'Select…' : o.label}
            </option>
          ))}
        </select>
      </td>
      <td className="px-4 py-3.5">
        <input
          type="date"
          value={sentDate}
          disabled={saving}
          onChange={(e) => onSentDate(e.target.value)}
          title="Date the invoice was sent"
          className={dateInputClass}
        />
      </td>
    </>
  );
}

/**
 * The bookings list: search, status filters, table, pagination and quick view.
 * Shared by the Bookings page and the Department Dashboard so both always show
 * exactly the same table.
 *
 * Optional props (used by the All Bookings page only — the Department Dashboard passes none, so
 * it is unchanged):
 *   bookingType  'standard' = confirm bookings only, 'block' = block bookings only.
 *   itineraryId  only bookings that use this itinerary.
 * A block list shows block-relevant columns (rooms, agent) instead of totals / invoices / ticketing.
 */
export function BookingsListSection({
  onTotalChange,
  bookingType,
  itineraryId,
  allowAssignTask = false,
  allowConfirmCancel = false,
}: {
  onTotalChange?: (total: number) => void;
  bookingType?: 'standard' | 'block';
  itineraryId?: string;
  /** Show the per-row "Assign task to a department" action (Sales on the All Bookings page). Off by default. */
  allowAssignTask?: boolean;
  /** Show the per-row Confirm / Cancel buttons (Sales on the All Bookings page). Off by default. */
  allowConfirmCancel?: boolean;
}) {
  const isBlockView = bookingType === 'block';
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<BookingStatus | ''>('');
  const [search, setSearch] = useState('');
  // The search runs on the server (all pages, not just the 15 rows on screen), so wait for a pause in typing.
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch((prev) => {
        const next = search.trim();
        if (next !== prev) setPage(1);
        return next;
      });
    }, 350);
    return () => clearTimeout(t);
  }, [search]);
  const [quickViewBooking, setQuickViewBooking] = useState<Booking | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const isAdmin = useIsAdmin(); // Delete is restricted to Super Admin / Admin
  // Creating bookings is exclusively a Sales task — Reservation works the tasks Sales sends it.
  const isReservation = useIsReservation();
  // Ticketing (and Admins) also see how far each booking's flight ticketing has got.
  const showTicketing = useCanWorkTicketing();
  // Same permission the API requires for POST …/tasks/assign-section.
  const canEditBookings = usePermission('bookings.edit');
  const showAssignTask = allowAssignTask && canEditBookings && !isBlockView;
  // Operation Team: "Assign task" is a hand-off to Reservation / Transport / Ticketing / Permit, and only on the
  // bookings they currently hold an open Operation task for (the API enforces the same rule).
  const isOperation = useIsOperation();
  const { ids: operationBookingIds } = useOperationWorkingBookingIds();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['bookings', page, statusFilter, debouncedSearch, bookingType ?? null, itineraryId ?? null],
    queryFn: () => bookingApi.list({
      page,
      limit: 15,
      status: statusFilter || undefined,
      search: debouncedSearch || undefined,
      bookingType,
      itineraryId,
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

  // Search (booking / customer / file / agent / sales member / travel date) is done by the API.
  const searched = data?.data;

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
    enabled: showTicketing && !isBlockView && ticketingIds.length > 0,
    retry: false,
    staleTime: 60_000,
  });
  const ticketingByBooking = new Map<string, TicketingBookingSummary>(ticketingSummaries.map((t) => [t.bookingId, t]));

  // Pending column — the itinerary's supplier statuses of every draft / tentative booking on this
  // page (same query key as the booking detail page, so the two share one cache entry).
  const confirmableIds = (filtered ?? [])
    .filter((b) => !isBlockView && (b.status === 'draft' || b.status === 'tentative'))
    .map((b) => b.id);
  const supplierQueries = useQueries({
    queries: confirmableIds.map((id) => ({
      queryKey: ['booking-suppliers', id],
      queryFn: () => bookingApi.listSuppliers(id),
      staleTime: 30 * 1000,
    })),
  });
  const suppliersByBooking = new Map<string, { data?: any[]; loading: boolean }>();
  confirmableIds.forEach((id, idx) => {
    suppliersByBooking.set(id, { data: supplierQueries[idx]?.data as any[] | undefined, loading: !!supplierQueries[idx]?.isLoading });
  });

  // Lets the page header show "N total bookings" without owning the query.
  const total = data?.meta.total;
  // While searching, `total` is the number of matches — the header should keep showing all bookings.
  useEffect(() => { if (total !== undefined && !debouncedSearch) onTotalChange?.(total); }, [total, onTotalChange, debouncedSearch]);

  // Same pagination controls above and below the table.
  const paginationBar = (
    data && data.meta.totalPages > 1 ? (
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
      ) : null
  );

  return (
    <>
      <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search booking, agent, sales member, travel date…"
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

      {/* Pagination (top) */}
      {paginationBar}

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
                  {isBlockView ? (
                    <>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Agent</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Rooms</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Status</th>
                    </>
                  ) : (
                    <>
                      <th className="text-right text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Total</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Status</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Pending</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Invoice</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Sent Date</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Send Email</th>
                      {showTicketing && (
                        <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">Ticketing</th>
                      )}
                    </>
                  )}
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
                          {bookingRef(b) || b.bookingNumber}
                        </Link>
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
                      {isBlockView ? (
                        <>
                          <td className="px-4 py-3.5">
                            <p className="text-sm text-slate-700 truncate max-w-[150px]">
                              {b.agentName || <span className="text-slate-400">Direct</span>}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-1.5 text-xs text-slate-600">
                              <BedDouble className="w-3 h-3 text-slate-300 shrink-0" />
                              <span>
                                {b.blockSingleRooms ?? 0} single · {b.blockDoubleTwinRooms ?? 0} double/twin · {b.blockTourLeaderRooms ?? 0} TL
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${sc.className}`}>
                              {sc.label}
                            </span>
                            {b.blockStage && BLOCK_STAGE_CHIP[b.blockStage] && (
                              <p className={`mt-1 inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${BLOCK_STAGE_CHIP[b.blockStage].className}`}>
                                {BLOCK_STAGE_CHIP[b.blockStage].label}
                              </p>
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-3.5 text-right">
                            <p className="text-sm font-semibold text-slate-900">
                              <BookingTotal booking={b} />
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
                          <td className="px-4 py-3.5">
                            <PendingCell
                              booking={b}
                              suppliers={suppliersByBooking.get(b.id)?.data}
                              loading={suppliersByBooking.get(b.id)?.loading ?? false}
                            />
                          </td>
                          <InvoiceTrackingCells booking={b} />
                          <td className="px-4 py-3.5">
                            <BookingSendEmail booking={b} />
                          </td>
                          {showTicketing && (
                            <td className="px-4 py-3.5">
                              <TicketingCell booking={b} summary={ticketingByBooking.get(b.id)} />
                            </td>
                          )}
                        </>
                      )}
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-0.5">
                          {isBlockView ? (
                            <Link href={`/bookings/${b.id}`} title="Open booking">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                                tabIndex={-1}
                              >
                                <Eye className="w-4 h-4" />
                              </Button>
                            </Link>
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                              title="Quick view"
                              onClick={() => setQuickViewBooking(b)}
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                          )}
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
                          {allowConfirmCancel && (
                            <BookingRowDecisionActions
                              booking={b}
                              suppliers={suppliersByBooking.get(b.id)?.data}
                              suppliersLoading={suppliersByBooking.get(b.id)?.loading ?? false}
                            />
                          )}
                          {showAssignTask && b.status !== 'cancelled' && (!isOperation || operationBookingIds.has(b.id)) && (
                            <AssignBookingTaskMenu bookingId={b.id} bookingNumber={b.bookingNumber} handoffOnly={isOperation} />
                          )}
                          {isAdmin && (
                            <DeleteBookingDialog bookingId={b.id} bookingNumber={b.bookingNumber} variant="icon" locked={isBookingLocked(b)} />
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

      {/* Pagination (bottom) */}
      {paginationBar}
      </div>

    </>
  );
}