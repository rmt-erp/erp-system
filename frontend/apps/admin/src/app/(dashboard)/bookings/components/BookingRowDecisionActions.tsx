'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { ConfirmDialog } from '@/components/confirm-model';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { useCanEditBooking } from '@/hooks/use-can-edit-booking';
import { bookingApi, type Booking, type BookingSupplierStatus } from '@/lib/api/bookingApi';
import { blockWorkflowApi } from '@/lib/api/blockWorkflowApi';
import { getConfirmBlockers } from './booking-confirm-readiness';

// ─────────────────────────────────────────────────────────────────────────────
// Confirm / Cancel in the Actions column of the All Bookings table (Sales).
//
// It does exactly what the booking detail page does, just from the list:
//   • Confirm booking   → the same bookingApi.confirm call and the same readiness rule as the detail
//                         page's ConfirmBookingButton (every supplier line sorted — see
//                         getConfirmBlockers). Only draft / tentative bookings, and only the booking's
//                         creator / Admin / Sales Admin (useCanEditBooking — the API enforces it too).
//   • Cancel booking    → draft / tentative bookings are cancelled by setting the status to Cancelled
//                         (bookingApi.update — the API refuses a locked booking).
//   • Block bookings    → the same "Confirm departure / Cancel departure" step as the detail page's
//                         Block booking panel, available while the booking is at that step and the
//                         API says this user may decide (state.can.confirmDeparture).
// Nothing else on the page changes.
// ─────────────────────────────────────────────────────────────────────────────

const errMsg = (e: any, fallback: string) =>
  e?.response?.data?.message
    ? Array.isArray(e.response.data.message)
      ? e.response.data.message.join(', ')
      : String(e.response.data.message)
    : e?.message || fallback;

export function BookingRowDecisionActions({
  booking,
  suppliers,
  suppliersLoading,
}: {
  booking: Booking;
  /** Supplier statuses of this booking (the list already loads them for the Pending column). */
  suppliers?: BookingSupplierStatus[];
  suppliersLoading?: boolean;
}) {
  if (booking.bookingType === 'block') return <BlockDepartureActions booking={booking} />;
  return <StandardBookingActions booking={booking} suppliers={suppliers} suppliersLoading={suppliersLoading} />;
}

// ── Standard (confirm) bookings ──────────────────────────────────────────────

function StandardBookingActions({
  booking,
  suppliers,
  suppliersLoading,
}: {
  booking: Booking;
  suppliers?: BookingSupplierStatus[];
  suppliersLoading?: boolean;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const mayDecide = useCanEditBooking(booking);
  // Only a booking that has not been confirmed yet can still be confirmed or cancelled.
  const open = booking.status === 'draft' || booking.status === 'tentative';

  const blockers = useMemo(
    () => (suppliers ? getConfirmBlockers(booking.itinerarySnapshot, suppliers, (booking as any).lineStatuses) : []),
    [booking.itinerarySnapshot, suppliers, (booking as any).lineStatuses],
  );
  const ready = !!suppliers && blockers.length === 0;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['booking', booking.id] });
    qc.invalidateQueries({ queryKey: ['bookings'] });
  };

  const confirm = useMutation({
    mutationFn: () => bookingApi.confirm(booking.id),
    onSuccess: () => {
      toast({ title: 'Booking confirmed', description: `${booking.bookingNumber} is now confirmed and locked.` });
      refresh();
      setConfirmOpen(false);
    },
    onError: (e: any) => {
      toast({ title: 'Could not confirm booking', description: errMsg(e, 'Please try again.'), variant: 'destructive' });
      setConfirmOpen(false);
    },
  });

  const cancel = useMutation({
    mutationFn: () => bookingApi.update(booking.id, { status: 'cancelled' }),
    onSuccess: () => {
      toast({ title: 'Booking cancelled', description: `${booking.bookingNumber} has been cancelled.` });
      refresh();
      setCancelOpen(false);
    },
    onError: (e: any) => {
      toast({ title: 'Could not cancel booking', description: errMsg(e, 'Please try again.'), variant: 'destructive' });
      setCancelOpen(false);
    },
  });

  if (!open || !mayDecide) return null;

  const confirmTitle = suppliersLoading || !suppliers
    ? 'Checking what is left before confirming…'
    : ready
      ? 'Confirm booking'
      : `${blockers.length} item${blockers.length === 1 ? '' : 's'} left before confirming — see the Pending column`;

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 disabled:opacity-40"
        title={confirmTitle}
        disabled={!ready || confirm.isPending}
        onClick={() => setConfirmOpen(true)}
      >
        {confirm.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-slate-400 hover:text-rose-600 hover:bg-rose-50"
        title="Cancel booking"
        disabled={cancel.isPending}
        onClick={() => setCancelOpen(true)}
      >
        {cancel.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
      </Button>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm this booking?"
        description="Everything on the itinerary is in place. Once confirmed, the booking is locked and nothing in it can be changed."
        confirmLabel="Confirm Booking"
        variant="info"
        isLoading={confirm.isPending}
        onConfirm={() => confirm.mutate()}
        onCancel={() => setConfirmOpen(false)}
      />
      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this booking?"
        description={`${booking.bookingNumber || 'This booking'} will be marked as cancelled.`}
        confirmLabel="Cancel Booking"
        cancelLabel="Keep booking"
        variant="danger"
        isLoading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
        onCancel={() => setCancelOpen(false)}
      />
    </>
  );
}

// ── Block bookings: confirm / cancel the departure ───────────────────────────

function BlockDepartureActions({ booking }: { booking: Booking }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');

  // Only at the "Confirm or cancel" step — the FIRST step (a booking never stamped with a step counts as just
  // created; 'tasks_assigned' is the same step on older bookings). The workflow state also tells whether THIS
  // user may decide.
  const atDecisionStep =
    booking.status !== 'cancelled' &&
    (!booking.blockStage || booking.blockStage === 'created' || booking.blockStage === 'tasks_assigned');
  const { data: state } = useQuery({
    queryKey: ['block-workflow', booking.id],
    queryFn: () => blockWorkflowApi.state(booking.id),
    enabled: atDecisionStep,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['block-workflow', booking.id] });
    qc.invalidateQueries({ queryKey: ['booking', booking.id] });
    qc.invalidateQueries({ queryKey: ['bookings'] });
    qc.invalidateQueries({ queryKey: ['booking-tasks', booking.id] });
  };

  const confirm = useMutation({
    mutationFn: () => blockWorkflowApi.confirmDeparture(booking.id),
    onSuccess: () => {
      setConfirmOpen(false);
      refresh();
      toast({ title: 'Departure confirmed', description: 'Next step: QT Generate.' });
    },
    onError: (e) => toast({ title: 'Could not confirm the departure', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const cancel = useMutation({
    mutationFn: () => blockWorkflowApi.cancelDeparture(booking.id, reason),
    onSuccess: () => {
      setCancelOpen(false);
      setReason('');
      refresh();
      toast({ title: 'Departure cancelled', description: 'Any department that had a task for this block booking has been told to cancel.' });
    },
    onError: (e) => toast({ title: 'Could not cancel the departure', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  if (!atDecisionStep || !state?.can.confirmDeparture) return null;

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-slate-400 hover:text-emerald-600 hover:bg-emerald-50"
        title="Confirm departure"
        onClick={() => setConfirmOpen(true)}
      >
        <CheckCircle2 className="w-4 h-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-slate-400 hover:text-rose-600 hover:bg-rose-50"
        title="Cancel departure"
        onClick={() => setCancelOpen(true)}
      >
        <XCircle className="w-4 h-4" />
      </Button>

      <Dialog open={confirmOpen} onOpenChange={(o: boolean) => { if (!confirm.isPending) setConfirmOpen(o); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm this departure?</DialogTitle>
            <DialogDescription>
              The departure date goes ahead. The next step is QT Generate, where you add the pax details and room types.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={confirm.isPending}>Not yet</Button>
            <Button onClick={() => confirm.mutate()} disabled={confirm.isPending}>
              {confirm.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Confirm departure
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={(o: boolean) => { if (!cancel.isPending) setCancelOpen(o); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Cancel this departure?</DialogTitle>
            <DialogDescription>
              Every department that was given a task for this block booking (Reservation, Ticketing, Transport, Permit) will be told to cancel its bookings. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Reason (optional)</label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={2000} placeholder="Why is the departure cancelled?" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)} disabled={cancel.isPending}>Keep departure</Button>
            <Button variant="destructive" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
              {cancel.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Cancel departure
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}