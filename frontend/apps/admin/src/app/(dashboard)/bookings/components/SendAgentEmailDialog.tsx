'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { bookingApi, Booking } from '@/lib/api/bookingApi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Mail, Loader2 } from 'lucide-react';
import { EmailSignatureOption, useEmailSignatureChoice } from '@/components/email-signature-option';

const splitEmails = (v: string) => v.split(',').map((e) => e.trim()).filter(Boolean);

/**
 * "Send Email" cell of the Bookings table: a button that opens a small compose dialog and
 * emails the booking's AGENT the itinerary (PDF attached) and the price.
 * `priceLabel` is the total exactly as the table shows it, so the email never disagrees with the screen.
 */
export function SendAgentEmailButton({ booking, priceLabel }: { booking: Booking; priceLabel: string }) {
  const [open, setOpen] = useState(false);

  // No agent on the booking → nothing to send to.
  if (!booking.agentId) return <span className="text-slate-300 text-xs" title="This booking has no agent">—</span>;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 gap-1.5 px-2.5 text-[11px] border-slate-200 text-slate-600 hover:text-sky-700 hover:bg-sky-50"
        title={`Email the itinerary and price to ${booking.agentName ?? 'the agent'}`}
        onClick={() => setOpen(true)}
      >
        <Mail className="w-3.5 h-3.5" />
        Send
      </Button>
      {open && <SendAgentEmailDialog booking={booking} priceLabel={priceLabel} onClose={() => setOpen(false)} />}
    </>
  );
}

function SendAgentEmailDialog({
  booking, priceLabel, onClose,
}: {
  booking: Booking;
  priceLabel: string;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const signature = useEmailSignatureChoice();

  const { data: contact, isLoading } = useQuery({
    queryKey: ['booking-agent-contact', booking.id],
    queryFn: () => bookingApi.getAgentContact(booking.id),
    staleTime: 60 * 1000,
    retry: false,
  });

  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState(
    `Itinerary & price: ${booking.itineraryTitle ?? booking.destination ?? 'Trip'} (${booking.bookingNumber})`,
  );
  const [message, setMessage] = useState('');

  // Fill the recipient and greeting once the agent's contact details arrive.
  useEffect(() => {
    if (!contact) return;
    setTo(contact.email ?? '');
    const name = contact.contactPerson || contact.agentName || booking.agentName || 'Partner';
    setMessage(
      `Dear ${name},\n\nPlease find attached the itinerary and price for ${booking.customerName ?? 'your client'}'s trip. Let us know if you have any questions.`,
    );
  }, [contact, booking.agentName, booking.customerName]);

  const mutation = useMutation({
    mutationFn: () =>
      bookingApi.sendAgentEmail(booking.id, {
        toEmails: splitEmails(to),
        ccEmails: cc.trim() ? splitEmails(cc) : undefined,
        subject: subject.trim() || undefined,
        message,
        priceLabel,
        includeSignature: signature.include,
      }),
    onSuccess: (res) => {
      toast({ title: 'Email sent', description: `Itinerary and price sent to ${res.sentTo.join(', ')}` });
      onClose();
    },
    onError: (e: any) => {
      toast({
        title: 'Could not send email',
        description: e?.response?.data?.message ?? 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !mutation.isPending) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Email the agent</DialogTitle>
          <DialogDescription>
            {booking.bookingNumber} · {contact?.agentName ?? booking.agentName ?? 'Agent'} — the itinerary is attached as a PDF
            {priceLabel ? <> and the total price <span className="font-semibold text-slate-700">{priceLabel}</span> is included</> : null}.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
        ) : (
          <div className="space-y-3">
            <div>
              <Label>To</Label>
              <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="agent@example.com" />
              {!to.trim() && (
                <p className="text-[11px] text-amber-600 mt-1">
                  No email on file for this agent — enter one here, or add it on the agent&apos;s profile.
                </p>
              )}
            </div>
            <div>
              <Label>CC (optional)</Label>
              <Input value={cc} onChange={(e) => setCc(e.target.value)} placeholder="Separate several with commas" />
            </div>
            <div>
              <Label>Subject</Label>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
            </div>
            <div>
              <Label>Message</Label>
              <Textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} />
            </div>
            <EmailSignatureOption signature={signature} disabled={mutation.isPending} />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>Cancel</Button>
          <Button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || isLoading || !to.trim() || !message.trim()}
            className="gap-1.5"
          >
            {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            {mutation.isPending ? 'Sending…' : 'Send email'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}