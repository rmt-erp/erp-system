'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Mail, Send as SendIcon, AlertTriangle } from 'lucide-react';
import { bookingApi, Booking } from '@/lib/api/bookingApi';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Can } from '@/components/can';
import { EmailSignatureOption, useEmailSignatureChoice } from '@/components/email-signature-option';

/**
 * Every traveller's email captured on the booking's pax details, de-duped
 * case-insensitively. Falls back to the single booking contact email when no
 * pax emails were entered (older bookings, or ones where only the booking
 * contact was on file at the time).
 */
function collectRecipientEmails(booking: Booking): string[] {
  const paxEmails = (booking.paxDetails ?? [])
    .map((p) => p.email?.trim())
    .filter((e): e is string => !!e);

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const email of paxEmails) {
    const key = email.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(email);
    }
  }

  if (unique.length > 0) return unique;
  return booking.customerEmail ? [booking.customerEmail] : [];
}

export function SendItineraryPdfDialog({ booking }: { booking: Booking }) {
  const [open, setOpen] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const signature = useEmailSignatureChoice(open);

  const recipients = collectRecipientEmails(booking);

  // Load the PDF preview only while the dialog is open, and always clean up
  // the object URL when it closes so we don't leak blob memory.
  useEffect(() => {
    if (!open) return;
    let objectUrl: string | null = null;
    let cancelled = false;

    setLoadingPdf(true);
    itineraryApi.getPdfBlobUrl(booking.itineraryId)
      .then((url) => {
        if (cancelled) {
          window.URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setPdfUrl(url);
      })
      .catch(() => {
        if (!cancelled) toast({ title: 'Could not load PDF preview', variant: 'destructive' });
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
      setPdfUrl(null);
    };
  }, [open, booking.itineraryId]);

  const sendMutation = useMutation({
    mutationFn: () => bookingApi.sendEmail(booking.id, { toEmails: recipients, includeSignature: signature.include }),
    onSuccess: () => {
      toast({ title: 'Itinerary sent', description: `PDF emailed to ${recipients.join(', ')}` });
      queryClient.invalidateQueries({ queryKey: ['booking', booking.id] });
      setOpen(false);
    },
    onError: (err: any) => {
      toast({
        title: 'Send failed',
        description: err?.response?.data?.message ?? 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  return (
    <Can permission="bookings.edit">
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-1.5">
          <SendIcon className="w-4 h-4" />
          Send PDF to Customer
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Send Itinerary PDF</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-start gap-2 flex-wrap text-xs">
            <span className="flex items-center gap-1 text-slate-400 shrink-0 mt-0.5">
              <Mail className="w-3.5 h-3.5" /> Sending to:
            </span>
            {recipients.length === 0 ? (
              <span className="flex items-center gap-1 text-rose-500 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                No traveller emails on file — add one under the Overview tab first.
              </span>
            ) : (
              recipients.map((email) => (
                <span key={email} className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                  {email}
                </span>
              ))
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 h-[60vh] overflow-hidden">
            {loadingPdf || !pdfUrl ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center space-y-2">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-400">Loading PDF preview…</p>
                </div>
              </div>
            ) : (
              <iframe src={pdfUrl} title="Itinerary PDF preview" className="w-full h-full" />
            )}
          </div>

          <EmailSignatureOption signature={signature} disabled={sendMutation.isPending} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            onClick={() => sendMutation.mutate()}
            disabled={sendMutation.isPending || recipients.length === 0 || loadingPdf}
          >
            {sendMutation.isPending
              ? 'Sending…'
              : `Send PDF${recipients.length ? ` to ${recipients.length} traveller${recipients.length > 1 ? 's' : ''}` : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </Can>
  );
}