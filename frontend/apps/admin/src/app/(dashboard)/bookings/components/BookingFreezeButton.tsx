'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, Unlock } from 'lucide-react';
import { bookingApi, type Booking } from '@/lib/api/bookingApi';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ConfirmDialog } from '@/components/confirm-model';
import { useCanFreezeBooking } from '@/hooks/use-can-freeze-booking';

/**
 * Freeze / Unfreeze toggle for the booking detail header. Only rendered for
 * Super Admin / Admin / Administrator / Sales Admin (see useCanFreezeBooking —
 * the API enforces the same rule). While frozen the booking is read-only for
 * everyone, admins included, until it is unfrozen here.
 */
export function BookingFreezeButton({ booking }: { booking: Booking }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const canFreeze = useCanFreezeBooking();
  const [open, setOpen] = useState(false);
  const frozen = !!booking.isFrozen;

  const mutation = useMutation({
    mutationFn: () => (frozen ? bookingApi.unfreeze(booking.id) : bookingApi.freeze(booking.id)),
    onSuccess: () => {
      toast({
        title: frozen ? 'Booking unfrozen' : 'Booking frozen',
        description: frozen
          ? `${booking.bookingNumber} can be edited again.`
          : `${booking.bookingNumber} is now read-only until it is unfrozen.`,
      });
      qc.invalidateQueries({ queryKey: ['booking', booking.id] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      setOpen(false);
    },
    onError: (e: any) => {
      toast({
        title: frozen ? 'Could not unfreeze booking' : 'Could not freeze booking',
        description: e?.response?.data?.message ?? e?.message,
        variant: 'destructive',
      });
      setOpen(false);
    },
  });

  if (!canFreeze) return null;

  return (
    <>
      <Button
        size="sm"
        variant={frozen ? 'default' : 'outline'}
        onClick={() => setOpen(true)}
        className="gap-1.5"
        title={frozen ? 'Allow this booking to be edited again' : 'Make this booking read-only'}
      >
        {frozen ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
        {frozen ? 'Unfreeze' : 'Freeze'}
      </Button>
      <ConfirmDialog
        open={open}
        title={frozen ? 'Unfreeze this booking?' : 'Freeze this booking?'}
        description={
          frozen
            ? 'The booking can be edited again — including its itinerary, supplier statuses and PDF.'
            : 'Nobody (including admins) will be able to edit this booking, its itinerary, supplier statuses or PDF until it is unfrozen.'
        }
        confirmLabel={frozen ? 'Unfreeze' : 'Freeze'}
        variant="info"
        isLoading={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

/** Banner shown to everyone while a booking is frozen. */
export function BookingFrozenBanner({ booking }: { booking: Booking }) {
  if (!booking.isFrozen) return null;
  return (
    <div className="bg-sky-50 border-b border-sky-200 px-6 py-2.5">
      <div className="max-w-7xl mx-auto flex items-center gap-2 text-sm text-sky-800">
        <Lock className="w-4 h-4 shrink-0" />
        <span>
          <span className="font-semibold">This booking is frozen</span> — it&apos;s read-only until a Super Admin, Admin or
          Sales Admin unfreezes it.
          {booking.frozenByName || booking.frozenAt ? (
            <span className="text-sky-600">
              {' '}
              Frozen{booking.frozenByName ? ` by ${booking.frozenByName}` : ''}
              {booking.frozenAt ? ` on ${new Date(booking.frozenAt).toLocaleString()}` : ''}.
            </span>
          ) : null}
        </span>
      </div>
    </div>
  );
}
