'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { bookingApi } from '@/lib/api/bookingApi';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Can } from '@/components/can';

interface DeleteBookingDialogProps {
  bookingId: string;
  bookingNumber: string;
  /** 'icon' for a compact trash icon (table rows), 'button' for a full labeled button (detail page header). */
  variant?: 'icon' | 'button';
  /** Called after a successful delete — e.g. to navigate away from the detail page. */
  onDeleted?: () => void;
}

/**
 * Confirms, then permanently deletes a booking. Invalidates the bookings list
 * and this booking's detail query so both surfaces stay in sync.
 */
export function DeleteBookingDialog({ bookingId, bookingNumber, variant = 'icon', onDeleted }: DeleteBookingDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const deleteMutation = useMutation({
    mutationFn: () => bookingApi.remove(bookingId),
    onSuccess: () => {
      toast({ title: 'Booking deleted', description: `${bookingNumber} has been permanently removed.` });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.removeQueries({ queryKey: ['booking', bookingId] });
      setOpen(false);
      onDeleted?.();
    },
    onError: (err: any) => {
      toast({
        title: 'Delete failed',
        description: err?.response?.data?.message ?? 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  return (
    <Can permission="bookings.delete">
    <Dialog open={open} onOpenChange={setOpen}>
      {variant === 'icon' ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-slate-400 hover:text-rose-600 hover:bg-rose-50"
          title="Delete booking"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      ) : (
        <Button
          variant="outline"
          className="gap-1.5 text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          onClick={() => setOpen(true)}
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete
        </Button>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete booking {bookingNumber}?</DialogTitle>
          <DialogDescription>
            This permanently removes the booking, its pax details, and its PDF images. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={deleteMutation.isPending}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending}
          >
            {deleteMutation.isPending ? 'Deleting…' : 'Delete Booking'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </Can>
  );
}