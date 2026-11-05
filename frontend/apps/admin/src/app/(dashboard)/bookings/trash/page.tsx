'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BedDouble, Loader2, RotateCcw, Search, Trash2, TriangleAlert } from 'lucide-react';
import { bookingApi, Booking } from '@/lib/api/bookingApi';
import { bookingRef } from '@/lib/booking-ref';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { useToast } from '@/hooks/use-toast';

const PAGE_SIZE = 10;

type TypeFilter = 'all' | 'standard' | 'block';

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

const fmtDateTime = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '—';

function errorMessage(err: any, fallback = 'Please try again.'): string {
  const raw = err?.response?.data?.message;
  return Array.isArray(raw) ? raw.join(' ') : raw ?? fallback;
}

function TrashPageInner() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<Booking | null>(null);

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ['bookings', 'trash', { search, type, page }],
    queryFn: () =>
      bookingApi.listTrash({
        search: search || undefined,
        bookingType: type === 'all' ? undefined : type,
        page,
        limit: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
  });

  const refresh = () => {
    // ['bookings'] covers the Trash list AND the All Bookings list / counts.
    queryClient.invalidateQueries({ queryKey: ['bookings'] });
  };

  const restoreMutation = useMutation({
    mutationFn: (b: Booking) => bookingApi.restore(b.id),
    onSuccess: (_res, b) => {
      toast({ title: 'Booking restored', description: `${bookingRef(b) || 'The booking'} is back in All Bookings.` });
      refresh();
    },
    onError: (err: any) =>
      toast({ title: 'Restore failed', description: errorMessage(err), variant: 'destructive' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (b: Booking) => bookingApi.permanentlyDelete(b.id),
    onSuccess: (_res, b) => {
      toast({ title: 'Permanently deleted', description: `${bookingRef(b) || 'The booking'} was removed for good.` });
      queryClient.removeQueries({ queryKey: ['booking', b.id] });
      setToDelete(null);
      refresh();
    },
    onError: (err: any) =>
      toast({ title: 'Delete failed', description: errorMessage(err), variant: 'destructive' }),
  });

  const rows = data?.data ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = data?.meta.totalPages ?? 1;
  const busyId = restoreMutation.isPending ? restoreMutation.variables?.id : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-white border-b border-slate-200 px-6 py-5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/bookings">
              <Button variant="ghost" size="icon-sm" className="text-slate-400 hover:text-slate-700" title="Back to bookings">
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
            <div>
              <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-slate-400" /> Trash
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Deleted bookings stay here until you restore them or delete them permanently.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-4">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <form
            className="relative"
            onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(searchInput.trim()); }}
          >
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (!e.target.value.trim() && search) { setSearch(''); setPage(1); }
              }}
              placeholder="Search booking no., customer, agent…"
              className="pl-9 w-72"
            />
          </form>
          {(['all', 'standard', 'block'] as TypeFilter[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => { setType(t); setPage(1); }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                type === t ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t === 'all' ? 'All' : t === 'standard' ? 'Confirm Booking' : 'Block Booking'}
            </button>
          ))}
          {isFetching && !isLoading && <Loader2 className="w-4 h-4 animate-spin text-slate-300" />}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="py-20 flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : isError ? (
            <div className="py-20 text-center text-sm text-rose-500">Could not load the Trash.</div>
          ) : rows.length === 0 ? (
            <div className="py-20 text-center">
              <Trash2 className="w-10 h-10 text-slate-200 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-500">
                {search || type !== 'all' ? 'No deleted bookings match your filters' : 'The Trash is empty'}
              </p>
              <p className="text-xs text-slate-400 mt-1">Bookings you delete will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                    <th className="px-4 py-3 font-semibold">Booking</th>
                    <th className="px-4 py-3 font-semibold">Customer / File</th>
                    <th className="px-4 py-3 font-semibold">Agent</th>
                    <th className="px-4 py-3 font-semibold">Travel dates</th>
                    <th className="px-4 py-3 font-semibold">Deleted</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {rows.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">{bookingRef(b) || '—'}</div>
                        {b.bookingType === 'block' && (
                          <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                            <BedDouble className="w-3 h-3" /> Block
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        <div className="truncate max-w-[220px]">{b.customerName || b.bookingFileName || '—'}</div>
                        {b.customerName && b.bookingFileName && (
                          <div className="text-[11px] text-slate-400 truncate max-w-[220px]">{b.bookingFileName}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">{b.agentName || '—'}</td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {fmtDate(b.departureDate)} – {fmtDate(b.returnDate)}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        <div className="whitespace-nowrap">{fmtDateTime(b.deletedAt)}</div>
                        <div className="text-[11px] text-slate-400">by {b.deletedByName || '—'}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800"
                            disabled={restoreMutation.isPending}
                            onClick={() => restoreMutation.mutate(b)}
                          >
                            {busyId === b.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                            Restore
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1 text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                            disabled={restoreMutation.isPending}
                            onClick={() => setToDelete(b)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete forever
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              Page {page} of {totalPages} · {total} deleted booking{total === 1 ? '' : 's'}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Permanent delete confirmation */}
      <Dialog open={!!toDelete} onOpenChange={(o) => { if (!o && !deleteMutation.isPending) setToDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TriangleAlert className="w-5 h-5 text-rose-500" />
              Delete {toDelete && bookingRef(toDelete) ? `booking ${bookingRef(toDelete)}` : 'this booking'} permanently?
            </DialogTitle>
            <DialogDescription>
              This removes the booking, its pax details and its PDF images for good. It can&apos;t be undone, and
              {toDelete?.bookingNumber ? ` the number ${toDelete.bookingNumber} becomes free to use again.` : ' it can no longer be restored.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)} disabled={deleteMutation.isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => toDelete && deleteMutation.mutate(toDelete)}
            >
              {deleteMutation.isPending ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function BookingsTrashPage() {
  return (
    <Can
      permission="bookings.delete"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
          <AccessDeniedFallback mode="inline" action="view the booking trash" />
        </div>
      }
    >
      <TrashPageInner />
    </Can>
  );
}