'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Loader2, AlertTriangle } from 'lucide-react';
import { bookingApi } from '@/lib/api/bookingApi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useIsSuperAdmin } from '@/hooks/use-is-super-admin';

interface EditBookingNumberDialogProps {
  bookingId: string;
  /** The booking's current number (QT), e.g. 026QT0001. */
  bookingNumber: string;
}

// Mirrors UpdateBookingNumberDto on the API.
const BOOKING_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;

/**
 * Pencil button + dialog that lets a SUPER ADMIN change a booking's number (QT).
 * Renders nothing for anyone else, and nothing for a booking that has no number yet
 * (a block booking gets its number from QT Generate).
 *
 * Booking numbers are unique: if the typed number already belongs to another booking
 * (trashed ones included) the API answers 409 and the Super Admin is told so — in the
 * dialog and in a toast — and nothing is changed.
 */
export function EditBookingNumberDialog({ bookingId, bookingNumber }: EditBookingNumberDialogProps) {
  const isSuperAdmin = useIsSuperAdmin();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(bookingNumber);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (next: string) => bookingApi.updateBookingNumber(bookingId, next),
    onSuccess: (saved) => {
      toast({ title: 'Booking number updated', description: `${bookingNumber} → ${saved.bookingNumber}` });
      queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      setOpen(false);
    },
    onError: (err: any) => {
      const status = err?.response?.status;
      const raw = err?.response?.data?.message;
      const message = Array.isArray(raw) ? raw.join(' ') : raw ?? 'Please try again.';
      setError(message);
      toast({
        title: status === 409 ? 'Booking number already in use' : 'Could not update booking number',
        description: message,
        variant: 'destructive',
      });
    },
  });

  if (!isSuperAdmin || !bookingNumber) return null;

  const next = value.trim().toUpperCase();
  const unchanged = next === bookingNumber;
  const invalid = !BOOKING_NUMBER_PATTERN.test(next);

  const submit = () => {
    if (invalid) {
      setError('Use letters, numbers, "-" and "_" only (3–40 characters), e.g. 026QT0123.');
      return;
    }
    if (unchanged) {
      setOpen(false);
      return;
    }
    setError(null);
    mutation.mutate(next);
  };

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-slate-400 hover:text-slate-700 hover:bg-slate-100"
        title="Change booking number (Super Admin)"
        onClick={() => {
          setValue(bookingNumber);
          setError(null);
          setOpen(true);
        }}
      >
        <Pencil className="w-3.5 h-3.5" />
      </Button>

      <Dialog open={open} onOpenChange={(o) => { if (!mutation.isPending) setOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change booking number</DialogTitle>
            <DialogDescription>
              Current number: <span className="font-semibold text-slate-800">{bookingNumber}</span>. Every booking number
              must be unique — you will be warned if the one you enter is already used.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="new-booking-number">New booking number</Label>
            <Input
              id="new-booking-number"
              value={value}
              autoFocus
              maxLength={40}
              placeholder="026QT0123"
              onChange={(e) => { setValue(e.target.value.toUpperCase()); setError(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
              aria-invalid={!!error}
              disabled={mutation.isPending}
            />
            {error && (
              <p className="flex items-start gap-1.5 text-xs text-rose-600">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{error}</span>
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={mutation.isPending || unchanged || !next}>
              {mutation.isPending ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : 'Save number'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}