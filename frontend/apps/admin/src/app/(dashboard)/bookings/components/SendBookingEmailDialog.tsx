'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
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

export function SendBookingEmailDialog({ booking }: { booking: Booking }) {
  const [open, setOpen] = useState(false);
  const [toEmails, setToEmails] = useState(booking.customerEmail ?? '');
  const [ccEmails, setCcEmails] = useState('');
  const [message, setMessage] = useState(
    `Dear ${booking.customerName ?? 'Guest'},\n\nPlease find attached your itinerary for ${booking.destination}. Let us know if you have any questions.`,
  );
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const signature = useEmailSignatureChoice(open);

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