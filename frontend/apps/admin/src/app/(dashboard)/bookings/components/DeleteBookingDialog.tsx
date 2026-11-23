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
  /** True when the booking is confirmed (or beyond) — adds a heads-up line to the confirmation. */
  locked?: boolean;
}

/**
 * Confirms, then moves a booking to the Trash (soft delete — it can be restored
 * or permanently deleted from the Trash page). Invalidates the bookings list
 * and this booking's detail query so both surfaces stay in sync.
 */
export function DeleteBookingDialog({ bookingId, bookingNumber, variant = 'icon', onDeleted, locked = false }: DeleteBookingDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  // A block booking has no number until its QT is generated.
  const label = bookingNumber || 'This booking';

  const deleteMutation = useMutation({
    mutationFn: () => bookingApi.remove(bookingId),
    onSuccess: () => {
      toast({ title: 'Moved to Trash', description: `${label} was moved to the Trash. You can restore it from there.` });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.removeQueries({ queryKey: ['booking', bookingId] });
      setOpen(false);
      onDeleted?.();
    },
    onError: (err: any) => {
      toast({
        title: 'Could not move to Trash',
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
          title="Move booking to Trash"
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
          Move to Trash
        </Button>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move {bookingNumber ? `booking ${bookingNumber}` : 'this booking'} to the Trash?</DialogTitle>
          <DialogDescription>
            The booking is hidden from All Bookings and moved to the Trash. Nothing is lost — you can restore it
            from the Trash at any time, or delete it permanently from there.
            {locked && (
              <span className="block mt-2 font-medium text-amber-700">
                This booking is confirmed. Moving it to the Trash hides it everywhere until it is restored.
              </span>
            )}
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
            {deleteMutation.isPending ? 'Moving…' : 'Move to Trash'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </Can>
  );
}