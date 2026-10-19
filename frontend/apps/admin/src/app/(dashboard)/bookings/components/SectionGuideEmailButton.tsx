"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { format } from "date-fns";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Mail, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { bookingGuideEmailApi, type GuideEmailGuideRow } from "@/lib/api/BookingGuideEmailApi";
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

const stripHtml = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

const fmtDay = (iso: string | null) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  return format(new Date(y, m - 1, d), "d MMM");
};

// ── To / CC / BCC chips ───────────────────────────────────────────────────────────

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
              <button
                type="button"
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="text-slate-400 hover:text-slate-600"
              >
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

// ── The button on the Guide band + the compose dialog ───────────────────────

interface SectionGuideEmailButtonProps {
  bookingId: string;
  /** The QT / booking number — shown in the dialog. */
  bookingNumber?: string | null;
}

/**
 * "Email guide" on the Guide band of the booking's Itinerary table. The dialog lists the guides
 * picked on this booking (like the vendor list on the other bands); pick one and the draft holds
 * ONLY that guide's own days — date, role, program of the day with its activities and activity
 * suppliers — plus the pax details and dates. The rest of the itinerary is never sent.
 */
export function SectionGuideEmailButton({ bookingId, bookingNumber }: SectionGuideEmailButtonProps) {
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const signature = useEmailSignatureChoice(open);
  const [guideId, setGuideId] = useState<string | null>(null);
  /** Bumped on open / after a send so a draft is always built fresh from the server. */
  const [nonce, setNonce] = useState(0);

  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");

  const guidesQuery = useQuery({
    queryKey: ["booking-guide-email-guides", bookingId, nonce],
    queryFn: () => bookingGuideEmailApi.guides(bookingId),
    enabled: open,
    refetchOnWindowFocus: false,
  });
  const guides = useMemo<GuideEmailGuideRow[]>(() => guidesQuery.data?.guides ?? [], [guidesQuery.data]);
  const selectedGuide = guides.find((g) => g.guideId === guideId) ?? null;

  const composeQuery = useQuery({
    queryKey: ["booking-guide-email-compose", bookingId, guideId, nonce],
    queryFn: () => bookingGuideEmailApi.compose(bookingId, guideId as string),
    enabled: open && !!guideId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const compose = composeQuery.data;

  // A fresh draft arrived → load it into the form.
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
      bookingGuideEmailApi.send(bookingId, {
        guideId: guideId as string,
        to,
        cc: cc.length ? cc : undefined,
        bcc: bcc.length ? bcc : undefined,
        subject: subject.trim(),
        bodyHtml,
        includeSignature: signature.include,
      }),
    onSuccess: (res) => {
      toast({
        title: `Email sent to ${selectedGuide?.guideName ?? "the guide"}`,
        description: res.sentTo.join(", "),
      });
      // Back to the guide list so the next guide is one click away.
      setGuideId(null);
      setNonce((n) => n + 1);
    },
    onError: (e: any) =>
      toast({
        title: "Could not send the email",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      }),
  });

  function openDialog() {
    setGuideId(null);
    setNonce((n) => n + 1);
    setOpen(true);
  }

  const invalidAddresses = [...to, ...cc, ...bcc].filter((e) => !EMAIL_RE.test(e));
  const canSend =
    !!compose &&
    !sendMutation.isPending &&
    to.length > 0 &&
    invalidAddresses.length === 0 &&
    subject.trim().length > 0 &&
    stripHtml(bodyHtml).length > 0;

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        title={`Email a guide about their days on this booking${bookingNumber ? ` (${bookingNumber})` : ""}`}
        className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-white shadow-sm ring-1 ring-white/30 transition-colors hover:bg-white/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <Mail className="h-3 w-3" />
        Email guide
      </button>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (sendMutation.isPending) return;
          setOpen(v);
        }}
      >
        <DialogContent className="flex max-h-[92vh] flex-col overflow-hidden sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-primary" />
              Email guide
              {bookingNumber && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                  {bookingNumber}
                </span>
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              One email goes to one guide. It contains only the days that guide is on, plus the pax details and dates —
              not the whole itinerary.
            </DialogDescription>
          </DialogHeader>

          <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[300px_minmax(0,1fr)]">
            {/* ── Left: which guide ─────────────────────────────────────── */}
            <div className="min-h-0 space-y-1.5 overflow-y-auto pr-1">
              <Label className="text-xs">Which guide?</Label>
              {guidesQuery.isLoading && (
                <div className="space-y-2">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              )}
              {guidesQuery.isError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Couldn&apos;t load the guides of this booking.
                </div>
              )}
              {guidesQuery.data && !guidesQuery.data.canSend && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                  Your department can&apos;t email guides. Reservation, the Guide department, or an admin can.
                </div>
              )}
              {guidesQuery.data?.canSend && guides.length === 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
                  No guide has been selected on this booking yet. Pick a guide in the Guide column first.
                </div>
              )}
              <div className="space-y-1.5">
                {guides.map((g) => {
                  const on = g.guideId === guideId;
                  const first = fmtDay(g.firstDate);
                  const last = fmtDay(g.lastDate);
                  return (
                    <button
                      key={g.guideId}
                      type="button"
                      onClick={() => setGuideId(g.guideId)}
                      className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                        on ? "border-primary bg-primary/5" : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">{g.guideName}</span>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {g.dayNumbers.length} day{g.dayNumbers.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {g.email ? g.email : "No email on file"}
                        {g.dayNumbers.length > 0 && ` · Day ${g.dayNumbers.join(", ")}`}
                      </p>
                      {(g.roleNames.length > 0 || first) && (
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
                          {g.roleNames.join(", ")}
                          {g.roleNames.length > 0 && first ? " · " : ""}
                          {first ? (last && last !== first ? `${first} – ${last}` : first) : ""}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── Right: the draft ──────────────────────────────────────── */}
            <div className="min-h-0 overflow-y-auto pr-1">
              {!guideId && (
                <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
                  <Mail className="mb-2 h-6 w-6 text-slate-300" />
                  <p className="text-sm font-medium text-slate-600">Pick a guide to see the draft</p>
                  <p className="mt-1 max-w-xs text-xs text-slate-400">
                    The email is pre-filled with only that guide&apos;s days, the program of each day and the pax details.
                    You can edit anything before sending.
                  </p>
                </div>
              )}

              {guideId && composeQuery.isLoading && (
                <div className="space-y-3">
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-64 w-full" />
                </div>
              )}

              {guideId && composeQuery.isError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{(composeQuery.error as any)?.response?.data?.message ?? "Couldn't build the draft."}</span>
                </div>
              )}

              {guideId && compose && (
                <div className="space-y-3">
                  {!compose.guide.email && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        This guide has no email address on file — type one below (and add it under Inventory → Guide Staff so
                        it&apos;s filled in next time).
                      </span>
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label className="text-xs">Subject</Label>
                    <Input value={subject} onChange={(e) => setSubject(e.target.value)} className="h-9 text-sm" />
                  </div>

                  <div className="space-y-3">
                    <EmailChips
                      label="To"
                      values={to}
                      onChange={setTo}
                      placeholder="Guide email is added automatically — type to add more, press Enter"
                    />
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
                      Covers {compose.dayNumbers.length} day{compose.dayNumbers.length === 1 ? "" : "s"}
                      {compose.dayNumbers.length > 0 ? ` (Day ${compose.dayNumbers.join(", ")})` : ""} — only this guide&apos;s
                      days are included.
                    </p>
                  </div>

                  <EmailSignatureOption signature={signature} disabled={sendMutation.isPending} />
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="mt-1 border-t border-border/60 pt-3">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={sendMutation.isPending}>
              Close
            </Button>
            <Button size="sm" onClick={() => sendMutation.mutate()} disabled={!canSend} className="gap-1.5">
              {sendMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {sendMutation.isPending ? "Sending…" : "Send email"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}