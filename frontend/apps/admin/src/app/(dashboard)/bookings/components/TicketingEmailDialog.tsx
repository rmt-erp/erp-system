"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { format } from "date-fns";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2, Mail, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { bookingTicketingApi, SECTOR_CLASS_CHIP, SECTOR_CLASS_LABEL } from "@/lib/api/bookingTicketingApi";
import { EmailSignatureOption, useEmailSignatureChoice } from "@/components/email-signature-option";

// CKEditor touches `window` on mount — client-only, same editor as every other compose surface.
const RichTextEditor = dynamic(
  () => import("@/app/(dashboard)/bookings/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center text-xs text-muted-foreground" style={{ minHeight: 260 }}>
        Loading editor…
      </div>
    ),
  },
);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const stripHtml = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

const fmtWhen = (iso: string) => {
  try {
    return format(new Date(iso), "d MMM, HH:mm");
  } catch {
    return iso;
  }
};

const fmtDay = (iso: string | null) => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return format(new Date(y, m - 1, d), "d MMM yyyy");
};

// ── To / CC / BCC chips (same behaviour as the Reservation vendor email) ─────────

function EmailChips({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");

  const commit = () => {
    const parts = draft
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...values];
    for (const p of parts) if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setDraft("");
  };

  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5">
        {values.map((v) => {
          const ok = EMAIL_RE.test(v);
          return (
            <span
              key={v}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                ok ? "border-slate-200 bg-slate-50 text-slate-700" : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
              title={ok ? undefined : "This doesn't look like an email address"}
            >
              {v}
              <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} className="text-slate-400 hover:text-slate-600">
                <X size={10} />
              </button>
            </span>
          );
        })}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "," || e.key === ";") {
              e.preventDefault();
              commit();
            } else if (e.key === "Backspace" && !draft && values.length) {
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={commit}
          placeholder={values.length ? "" : placeholder}
          className="min-w-[160px] flex-1 border-none bg-transparent text-xs outline-none placeholder:text-muted-foreground/80"
        />
      </div>
    </div>
  );
}

// ── The dialog ────────────────────────────────────────────────────────────────

interface TicketingEmailDialogProps {
  bookingId: string;
  bookingNumber?: string | null;
  airlineName: string;
  /** STOL / International line keys of ONE airline to put in the email. */
  lineKeys: string[];
  onClose: () => void;
}

/**
 * Compose + send the airline email for STOL / International sectors. Same layout and the same letter as the
 * Reservation "Final booking" email, with PNR, the ACTUAL fare and the ticketing time limit of every sector.
 * Sending is blocked until all three are filled in on each sector.
 */
export function TicketingEmailDialog({ bookingId, bookingNumber, airlineName, lineKeys, onClose }: TicketingEmailDialogProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const signature = useEmailSignatureChoice();

  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");

  const composeQuery = useQuery({
    queryKey: ["ticketing-email-compose", bookingId, lineKeys.join(",")],
    queryFn: () => bookingTicketingApi.compose(bookingId, lineKeys),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const compose = composeQuery.data;

  useEffect(() => {
    if (!compose) return;
    setTo(compose.to);
    setCc(compose.cc);
    setBcc(compose.bcc ?? []);
    setSubject(compose.subject);
    setBodyHtml(compose.bodyHtml);
  }, [compose]);

  const sendMutation = useMutation({
    mutationFn: () =>
      bookingTicketingApi.send(bookingId, {
        lineKeys,
        to,
        cc: cc.length ? cc : undefined,
        bcc: bcc.length ? bcc : undefined,
        subject: subject.trim(),
        bodyHtml,
        includeSignature: signature.include,
      }),
    onSuccess: (res) => {
      toast({ title: `Email sent to ${airlineName}`, description: res.sentTo.join(", ") });
      qc.invalidateQueries({ queryKey: ["booking-ticketing", bookingId] });
      qc.invalidateQueries({ queryKey: ["booking-ticketing-summary"] });
      onClose();
    },
    onError: (e: any) =>
      toast({ title: "Could not send the email", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
  });

  const invalidAddresses = [...to, ...cc, ...bcc].filter((e) => !EMAIL_RE.test(e));
  const blocked = (compose?.missing.length ?? 0) > 0;
  const canSend =
    !!compose &&
    !blocked &&
    !sendMutation.isPending &&
    to.length > 0 &&
    invalidAddresses.length === 0 &&
    subject.trim().length > 0 &&
    stripHtml(bodyHtml).length > 0;

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (sendMutation.isPending) return;
        if (!v) onClose();
      }}
    >
      <DialogContent className="flex max-h-[92vh] flex-col overflow-hidden sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Mail className="h-4 w-4 text-primary" />
            Email airline — {airlineName}
            {bookingNumber && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">{bookingNumber}</span>
            )}
          </DialogTitle>
          <DialogDescription className="text-xs">
            One email goes to one airline about this booking. It carries the PNR, the actual fare and the ticketing time limit of each sector.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {composeQuery.isLoading && (
            <div className="space-y-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          )}

          {composeQuery.isError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{(composeQuery.error as any)?.response?.data?.message ?? "Couldn't build the draft."}</span>
            </div>
          )}

          {compose && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {compose.sectors.map((s) => (
                  <span
                    key={s.lineKey}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${SECTOR_CLASS_CHIP[s.sectorClass]}`}
                  >
                    {SECTOR_CLASS_LABEL[s.sectorClass]} · {s.sectorName ?? s.lineKey} · {fmtDay(s.travelDate)}
                  </span>
                ))}
              </div>

              {blocked && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div>
                    <p className="font-semibold">Fill these in on the Ticketing tab before emailing the airline:</p>
                    <ul className="mt-1 list-disc pl-4">
                      {compose.missing.map((m) => (
                        <li key={m.lineKey}>
                          {m.sector}: {m.fields.join(", ")}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {compose.alreadySent.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {compose.alreadySent.length === 1 ? "A sector in this email was" : "Some sectors in this email were"} already emailed to {airlineName} (
                    {compose.alreadySent
                      .map((a) => `${compose.sectors.find((s) => s.lineKey === a.lineKey)?.sectorName ?? a.lineKey}${a.sentAt ? ` · ${fmtWhen(a.sentAt)}` : ""}`)
                      .join("; ")}
                    ). Sending again emails them again.
                  </span>
                </div>
              )}

              {to.length === 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>No email address on file for this airline — type one below (and add it to the airline so it&apos;s filled in next time).</span>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Subject</Label>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} className="h-9 text-sm" />
              </div>

              <div className="space-y-3">
                <EmailChips label="To" values={to} onChange={setTo} placeholder="Airline email is added automatically — type to add more, press Enter" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <EmailChips label="CC" values={cc} onChange={setCc} placeholder="optional" />
                  <EmailChips label="BCC" values={bcc} onChange={setBcc} placeholder="optional" />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Message</Label>
                <div className="overflow-hidden rounded-lg border border-input">
                  <RichTextEditor value={bodyHtml} onChange={setBodyHtml} placeholder="Write your message…" minHeight={260} compact />
                </div>
                <p className="text-[11px] text-slate-400">
                  Covers {compose.sectors.length} sector{compose.sectors.length === 1 ? "" : "s"}. The fares are the actual ticketed fares you entered — not the costing.
                </p>
              </div>

              <EmailSignatureOption signature={signature} disabled={sendMutation.isPending} />
            </>
          )}
        </div>

        <DialogFooter className="mt-1 border-t border-border/60 pt-3">
          <Button variant="outline" size="sm" onClick={onClose} disabled={sendMutation.isPending}>
            Close
          </Button>
          <Button size="sm" onClick={() => sendMutation.mutate()} disabled={!canSend} className="gap-1.5">
            {sendMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {sendMutation.isPending ? "Sending…" : "Send airline email"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}