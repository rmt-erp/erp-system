'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bookingApi, Booking } from '@/lib/api/bookingApi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Can } from '@/components/can';
import { EmailSignatureOption, useEmailSignatureChoice } from '@/components/email-signature-option';

/** The default greeting — always worked out from the booking as it is NOW (name / destination can be edited or amended). */
const defaultMessage = (b: Pick<Booking, 'customerName' | 'destination'>) =>
  `Dear ${b.customerName ?? 'Guest'},\n\nPlease find attached your itinerary for ${b.destination}. Let us know if you have any questions.`;

export function SendBookingEmailDialog({ booking }: { booking: Booking }) {
  const [open, setOpen] = useState(false);
  const [toEmails, setToEmails] = useState(booking.customerEmail ?? '');
  const [ccEmails, setCcEmails] = useState('');
  const [message, setMessage] = useState(defaultMessage(booking));
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const signature = useEmailSignatureChoice(open);

  // The dialog stays mounted on the booking page, so its fields would otherwise keep the booking's details from when
  // the page first loaded (customer name / email, destination …). Every time it opens, the latest booking is fetched
  // and the draft is rebuilt from it — once, so nothing the sender types afterwards is overwritten.
  const draftKey = ['booking-email-draft', booking.id];
  const { data: latest, isFetching } = useQuery({
    queryKey: draftKey,
    queryFn: () => bookingApi.getOne(booking.id),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const seededFrom = useRef<'none' | 'page' | 'fresh'>('none');
  useEffect(() => {
    if (!open) {
      seededFrom.current = 'none';
      queryClient.removeQueries({ queryKey: draftKey });
      return;
    }
    const seed = (b: Booking) => {
      setToEmails(b.customerEmail ?? '');
      setCcEmails('');
      setMessage(defaultMessage(b));
    };
    if (latest && !isFetching) {
      if (seededFrom.current !== 'fresh') {
        seed(latest);
        seededFrom.current = 'fresh';
      }
    } else if (seededFrom.current === 'none') {
      // Fetch still running: show what the page has meanwhile.
      seed(booking);
      seededFrom.current = 'page';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, latest, isFetching]);

  const sendMutation = useMutation({
    mutationFn: () =>
      bookingApi.sendEmail(booking.id, {
        toEmails: toEmails.split(',').map((e) => e.trim()).filter(Boolean),
        ccEmails: ccEmails ? ccEmails.split(',').map((e) => e.trim()).filter(Boolean) : undefined,
        message,
        includeSignature: signature.include,
      }),
    onSuccess: () => {
      toast({ title: 'Itinerary sent', description: `PDF emailed to ${toEmails}` });
      queryClient.invalidateQueries({ queryKey: ['booking', booking.id] });
      setOpen(false);
    },
    onError: (err: any) => {
      toast({ title: 'Send failed', description: err?.response?.data?.message ?? 'Please try again.', variant: 'destructive' });
    },
  });

  return (
    <Can permission="bookings.edit">
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Send to Customer</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send Itinerary PDF</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>To</Label>
            <Input value={toEmails} onChange={(e) => setToEmails(e.target.value)} placeholder="customer@example.com" />
          </div>
          <div>
            <Label>CC (optional)</Label>
            <Input value={ccEmails} onChange={(e) => setCcEmails(e.target.value)} placeholder="agent@example.com" />
          </div>
          <div>
            <Label>Message</Label>
            <Textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <EmailSignatureOption signature={signature} disabled={sendMutation.isPending} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => sendMutation.mutate()} disabled={sendMutation.isPending || !toEmails}>
            {sendMutation.isPending ? 'Sending…' : 'Send PDF'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </Can>
  );
}