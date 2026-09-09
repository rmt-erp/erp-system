'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { bookingApi, BookingStatus } from '@/lib/api/bookingApi';
import { inventoryApi } from '@/lib/api/vendorApi';
import { DeleteBookingDialog } from './components/DeleteBookingDailog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import {
  Search, Plus, ChevronLeft, ChevronRight,
  Calendar, Users, FileText, Send,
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

export default function BookingsPage() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<BookingStatus | ''>('');
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['bookings', page, statusFilter],
    queryFn: () => bookingApi.list({
      page,
      limit: 15,
      status: statusFilter || undefined,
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

  const filtered = search
    ? data?.data.filter((b) =>
        (b.customerName ?? '').toLowerCase().includes(search.toLowerCase()) ||
        b.bookingNumber.toLowerCase().includes(search.toLowerCase()) ||
        b.bookingFileName?.toLowerCase().includes(search.toLowerCase())
      )
    : data?.data;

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
          <Can permission="bookings.create">
            <Link href="/bookings/new">
              <Button className="bg-slate-900 hover:bg-slate-700 text-white gap-1.5">
                <Plus className="w-4 h-4" />
                New Booking
              </Button>
            </Link>
          </Can>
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
                {search ? 'Try a different search term' : 'Create your first booking to get started'}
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
                    <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-3">PDF</th>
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
                            {fmtUsd(Number(b.totalAmount), b.currency, nprPerUsd)}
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
                          {b.pdfSentAt ? (
                            <div className="flex items-center gap-1 text-emerald-600">
                              <Send className="w-3 h-3" />
                              <span className="text-[10px] font-medium">
                                Sent{b.pdfSendCount > 1 ? ` ×${b.pdfSendCount}` : ''}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-300">Not sent</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <DeleteBookingDialog bookingId={b.id} bookingNumber={b.bookingNumber} variant="icon" />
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
    </Can>
  );
}