'use client';

import { useMemo, useState } from 'react';
import { useIsSuperAdmin } from '@/hooks/use-is-super-admin';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Hotel, Bus, UserRound, Plane, CheckCircle2, Clock, Ban,
  RefreshCw, FileText, Download, Send, Plus, History, CalendarClock, Users2, AlertTriangle, LockOpen,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ConfirmDialog } from '@/components/confirm-model';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { getConfirmBlockers } from './booking-confirm-readiness';
import { useCanEditBooking } from '@/hooks/use-can-edit-booking';
import {
  bookingApi,
  type Booking,
  type BookingSupplierStatus,
  type SupplierBookingStatusValue,
  type SupplierType,
} from '@/lib/api/bookingApi';

// ── Shared shell (matches Panel styling on the booking detail page) ──────────

function Shell({
  title, icon, action, children,
}: { title: string; icon: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-xs font-semibold uppercase tracking-wide">{title}</span>
        </div>
        {action}
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  );
}

// ── 1. "Confirm booking" action ──────────────────────────────────────────────
//
// A booking can only be confirmed once everything on its itinerary is sorted:
//   • Accommodation  — every status Confirmed
//   • Transport      — road captain picked for every vehicle, status Confirmed
//                      (vehicle number is optional for now)
//   • Flight         — PNR entered, TTL date set, status Confirmed (Issued counts as Confirmed)
//   • Guide          — guide picked, status Confirmed
// Until then the Confirm button is HIDDEN; a small "N items left" note opens the
// checklist of what's still missing. Only the booking's creator, Super Admin,
// Admin / Administrator and Sales Admin ever see any of this (the API enforces
// the same rule). Once confirmed the booking is locked (see '@/lib/booking-lock')
// — changes are then made through an amendment.

export function UnlockBookingButton({ booking }: { booking: Booking }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const isSuperAdmin = useIsSuperAdmin();

  const mutation = useMutation({
    mutationFn: () => bookingApi.unlock(booking.id),
    onSuccess: () => {
      toast({ title: 'Booking unlocked', description: `${booking.bookingNumber || 'The booking'} is tentative again and can be edited.` });
      qc.invalidateQueries({ queryKey: ['booking', booking.id] });
      qc.invalidateQueries({ queryKey: ['booking-suppliers', booking.id] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      setOpen(false);
    },
    onError: (e: any) => {
      toast({ title: 'Could not unlock booking', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
      setOpen(false);
    },
  });

  if (!isSuperAdmin || booking.status !== 'confirmed') return null;

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="gap-1.5">
        <LockOpen className="w-4 h-4" />
        Unlock
      </Button>
      <ConfirmDialog
        open={open}
        title="Unlock this booking?"
        description="It goes back to Tentative and can be edited again. Line statuses are not changed. It has to be confirmed again once every line is Confirmed."
        confirmLabel="Unlock Booking"
        variant="info"
        isLoading={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

export function ConfirmBookingButton({ booking }: { booking: Booking }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);

  // Who may confirm: the creator, Super Admin / Admin / Administrator, Sales Admin —
  // the same rule as editing (false until the auth store has loaded).
  const mayConfirm = useCanEditBooking(booking);
  const canConfirm = mayConfirm && (booking.status === 'draft' || booking.status === 'tentative');

  // Same query (and cache entry) the itinerary table uses.
  const { data: suppliers, isLoading: suppliersLoading } = useQuery({
    queryKey: ['booking-suppliers', booking.id],
    queryFn: () => bookingApi.listSuppliers(booking.id),
    enabled: canConfirm,
  });

  const blockers = useMemo(
    () => (suppliers ? getConfirmBlockers(booking.itinerarySnapshot, suppliers, (booking as any).lineStatuses) : []),
    [booking.itinerarySnapshot, suppliers, (booking as any).lineStatuses],
  );
  const ready = !!suppliers && blockers.length === 0;

  const mutation = useMutation({
    mutationFn: () => bookingApi.confirm(booking.id),
    onSuccess: () => {
      toast({ title: 'Booking confirmed', description: `${booking.bookingNumber} is now confirmed and locked.` });
      qc.invalidateQueries({ queryKey: ['booking', booking.id] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      setOpen(false);
    },
    onError: (e: any) => {
      toast({ title: 'Could not confirm booking', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
      setOpen(false);
    },
  });

  // Not allowed to confirm (or nothing to confirm): render nothing at all.
  if (!canConfirm || suppliersLoading || !suppliers) return null;

  return (
    <>
      {ready ? (
        <Button size="sm" onClick={() => setOpen(true)} className="gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          Confirm Booking
        </Button>
      ) : (
        // Not ready: no Confirm button — just a quiet note that opens the checklist.
        <button
          type="button"
          onClick={() => setChecklistOpen(true)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:text-amber-900 hover:underline underline-offset-2"
          title="These items must be completed before this booking can be confirmed"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {blockers.length} item{blockers.length === 1 ? '' : 's'} left before confirming
        </button>
      )}

      <ConfirmDialog
        open={open}
        title="Confirm this booking?"
        description="Everything on the itinerary is in place. Once confirmed, the booking is locked and nothing in it can be changed."
        confirmLabel="Confirm Booking"
        variant="info"
        isLoading={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => setOpen(false)}
      />

      <Dialog open={checklistOpen} onOpenChange={setChecklistOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Can&apos;t confirm yet</DialogTitle>
            <DialogDescription>
              Complete the items below on the Itinerary tab. The Confirm Booking button appears once everything is done.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] overflow-y-auto space-y-3 pr-1">
            {blockers.map((b, i) => (
              <div key={i} className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2.5">
                <p className="text-sm font-semibold text-slate-800">
                  {b.section} <span className="font-normal text-slate-500">· Day {b.dayNumber} · {b.label}</span>
                </p>
                <ul className="mt-1 list-disc pl-4 space-y-0.5">
                  {b.issues.map((issue, j) => (
                    <li key={j} className="text-xs text-slate-600">{issue}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setChecklistOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── 2. Supplier booking status board ─────────────────────────────────────────

const SUPPLIER_ICON: Record<SupplierType, React.ReactNode> = {
  hotel: <Hotel className="w-3.5 h-3.5" />,
  transport: <Bus className="w-3.5 h-3.5" />,
  guide: <UserRound className="w-3.5 h-3.5" />,
  flight: <Plane className="w-3.5 h-3.5" />,
};

const STATUS_STYLE: Record<SupplierBookingStatusValue, { label: string; icon: React.ReactNode; className: string }> = {
  pending: { label: 'Pending', icon: <Clock className="w-3 h-3" />, className: 'bg-amber-50 text-amber-600 border border-amber-200' },
  booked: { label: 'Booked', icon: <CheckCircle2 className="w-3 h-3" />, className: 'bg-sky-50 text-sky-600 border border-sky-200' },
  planned: { label: 'Planned', icon: <Clock className="w-3 h-3" />, className: 'bg-violet-50 text-violet-600 border border-violet-200' },
  confirmed: { label: 'Confirmed', icon: <CheckCircle2 className="w-3 h-3" />, className: 'bg-emerald-50 text-emerald-600 border border-emerald-200' },
  cancelled: { label: 'Cancelled', icon: <Ban className="w-3 h-3" />, className: 'bg-rose-50 text-rose-500 border border-rose-200' },
};

export function SupplierStatusPanel({ bookingId }: { bookingId: string }) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: suppliers = [], isLoading } = useQuery({
    queryKey: ['booking-suppliers', bookingId],
    queryFn: () => bookingApi.listSuppliers(bookingId),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['booking-suppliers', bookingId] });

  const seedMutation = useMutation({
    mutationFn: () => bookingApi.autoSeedSuppliers(bookingId),
    onSuccess: (rows) => {
      toast({ title: `${rows.length} supplier line(s) on this booking` });
      invalidate();
    },
    onError: (e: any) => toast({ title: 'Could not seed suppliers', description: e?.message, variant: 'destructive' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: SupplierBookingStatusValue }) =>
      bookingApi.updateSupplier(bookingId, id, { status }),
    onSuccess: invalidate,
    onError: (e: any) => toast({ title: 'Could not update status', description: e?.message, variant: 'destructive' }),
  });

  const confirmed = suppliers.filter((s) => s.status === 'confirmed').length;

  return (
    <Shell
      title="Supplier Booking Status"
      icon={<Hotel className="w-4 h-4" />}
      action={
        <div className="flex items-center gap-2">
          {suppliers.length > 0 && (
            <span className="text-[11px] text-slate-400">{confirmed}/{suppliers.length} confirmed</span>
          )}
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-xs"
            disabled={seedMutation.isPending}
            onClick={() => seedMutation.mutate()}
          >
            <RefreshCw className={`w-3 h-3 ${seedMutation.isPending ? 'animate-spin' : ''}`} />
            {suppliers.length === 0 ? 'Load from itinerary' : 'Re-sync'}
          </Button>
        </div>
      }
    >
      {isLoading ? (
        <div className="py-8 text-center text-sm text-slate-400">Loading suppliers…</div>
      ) : suppliers.length === 0 ? (
        <div className="py-8 text-center">
          <Hotel className="w-8 h-8 text-slate-200 mx-auto mb-2" />
          <p className="text-sm text-slate-400 mb-3">No supplier lines yet.</p>
          <Button size="sm" variant="outline" onClick={() => seedMutation.mutate()} disabled={seedMutation.isPending}>
            Load from itinerary
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {suppliers.map((s: BookingSupplierStatus) => {
            const st = STATUS_STYLE[s.status];
            return (
              <div key={s.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-50 text-slate-500 flex items-center justify-center shrink-0">
                    {SUPPLIER_ICON[s.supplierType]}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{s.supplierName}</p>
                    <p className="text-[11px] text-slate-400 capitalize">
                      {s.supplierType}{s.dayNumber ? ` · Day ${s.dayNumber}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${st.className}`}>
                    {st.icon}{st.label}
                  </span>
                  {s.status !== 'confirmed' && (
                    <Button
                      size="sm" variant="ghost" className="h-6 px-2 text-[11px] text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                      onClick={() => updateMutation.mutate({ id: s.id, status: 'confirmed' })}
                    >
                      Confirm
                    </Button>
                  )}
                  {s.status !== 'cancelled' && (
                    <Button
                      size="sm" variant="ghost" className="h-6 px-2 text-[11px] text-rose-500 hover:text-rose-600 hover:bg-rose-50"
                      onClick={() => updateMutation.mutate({ id: s.id, status: 'cancelled' })}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Shell>
  );
}

// ── 3. Voucher generation ────────────────────────────────────────────────────

export function VouchersPanel({ bookingId }: { bookingId: string }) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: vouchers = [], isLoading } = useQuery({
    queryKey: ['booking-vouchers', bookingId],
    queryFn: () => bookingApi.listVouchers(bookingId),
  });

  const generateMutation = useMutation({
    mutationFn: () => bookingApi.generateVouchers(bookingId),
    onSuccess: (created) => {
      toast({ title: `${created.length} voucher(s) generated` });
      qc.invalidateQueries({ queryKey: ['booking-vouchers', bookingId] });
    },
    onError: (e: any) => toast({ title: 'Could not generate vouchers', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' }),
  });

  return (
    <Shell
      title="Vouchers"
      icon={<FileText className="w-4 h-4" />}
      action={
        <Button
          size="sm" variant="outline" className="h-7 gap-1.5 text-xs"
          disabled={generateMutation.isPending}
          onClick={() => generateMutation.mutate()}
        >
          <Plus className="w-3 h-3" />
          Generate from itinerary
        </Button>
      }
    >
      {isLoading ? (
        <div className="py-8 text-center text-sm text-slate-400">Loading vouchers…</div>
      ) : vouchers.length === 0 ? (
        <div className="py-8 text-center">
          <FileText className="w-8 h-8 text-slate-200 mx-auto mb-2" />
          <p className="text-sm text-slate-400">No vouchers generated yet — hotel and transfer vouchers are built automatically from the itinerary.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {vouchers.map((v) => (
            <div key={v.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{v.voucherNumber}</p>
                <p className="text-[11px] text-slate-400 capitalize">
                  {v.voucherType} voucher{v.details?.vendorName ? ` · ${v.details.vendorName}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                  v.status === 'sent' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-slate-100 text-slate-500'
                }`}>
                  {v.status}
                </span>
                <Button
                  size="sm" variant="ghost" className="h-6 px-2 text-[11px] gap-1"
                  onClick={() => bookingApi.downloadVoucherPdf(bookingId, v.id, `${v.voucherNumber}.pdf`)}
                >
                  <Download className="w-3 h-3" /> PDF
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}

// ── 4. Amendment workflow (date/pax change with version history) ────────────

export function AmendmentsPanel({ booking }: { booking: Booking }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [mode, setMode] = useState<'date' | 'pax' | null>(null);
  const [departureDate, setDepartureDate] = useState(booking.departureDate?.slice(0, 10) ?? '');
  const [returnDate, setReturnDate] = useState(booking.returnDate?.slice(0, 10) ?? '');
  const [adultsCount, setAdultsCount] = useState(booking.adultsCount);
  const [childrenCount, setChildrenCount] = useState(booking.childrenCount);
  const [reason, setReason] = useState('');

  const { data: history = [] } = useQuery({
    queryKey: ['booking-amendments', booking.id],
    queryFn: () => bookingApi.listAmendments(booking.id),
  });

  const mutation = useMutation({
    mutationFn: () =>
      mode === 'date'
        ? bookingApi.createAmendment(booking.id, { amendmentType: 'date_change', departureDate, returnDate, reason: reason || undefined })
        : bookingApi.createAmendment(booking.id, { amendmentType: 'pax_change', adultsCount, childrenCount, reason: reason || undefined }),
    onSuccess: () => {
      toast({ title: 'Amendment applied', description: 'The booking and its version history have been updated.' });
      qc.invalidateQueries({ queryKey: ['booking-amendments', booking.id] });
      qc.invalidateQueries({ queryKey: ['booking', booking.id] });
      setMode(null);
      setReason('');
    },
    onError: (e: any) => toast({ title: 'Could not apply amendment', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' }),
  });

  return (
    <Shell
      title={`Amendments · v${booking.version ?? 1}`}
      icon={<History className="w-4 h-4" />}
      action={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => setMode(mode === 'date' ? null : 'date')}>
            <CalendarClock className="w-3 h-3" /> Change dates
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => setMode(mode === 'pax' ? null : 'pax')}>
            <Users2 className="w-3 h-3" /> Change pax
          </Button>
        </div>
      }
    >
      {mode && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
          {mode === 'date' ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-500">
                Departure
                <input type="date" value={departureDate} onChange={(e) => setDepartureDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
              </label>
              <label className="text-xs text-slate-500">
                Return
                <input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-500">
                Adults
                <input type="number" min={0} value={adultsCount} onChange={(e) => setAdultsCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
              </label>
              <label className="text-xs text-slate-500">
                Children
                <input type="number" min={0} value={childrenCount} onChange={(e) => setChildrenCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
              </label>
            </div>
          )}
          <label className="text-xs text-slate-500 block">
            Reason (optional)
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. customer requested later travel"
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
          </label>
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
              Apply amendment
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {history.length === 0 ? (
        <p className="text-sm text-slate-400 py-2">No amendments recorded yet.</p>
      ) : (
        <div className="space-y-3">
          {history.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-100 px-3.5 py-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-semibold text-slate-700 capitalize">{a.amendmentType.replace('_', ' ')}</span>
                <span className="text-[10px] text-slate-400">v{a.versionFrom} → v{a.versionTo} · {new Date(a.createdAt).toLocaleDateString()}</span>
              </div>
              <div className="space-y-1">
                {a.changes.map((c) => (
                  <div key={c.field} className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-400">{c.label}</span>
                    <span className="text-slate-700 font-medium">{c.oldValue ?? '—'} → {c.newValue ?? '—'}</span>
                  </div>
                ))}
              </div>
              {a.reason && <p className="mt-1.5 text-[11px] text-slate-400 italic">"{a.reason}"</p>}
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}