"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, CheckCircle2, Clock, ExternalLink, Loader2, ShieldAlert } from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { extraSalesApi } from "@/lib/api/extraSalesApi";
import { extraSaleAmendmentsApi, isOpenAmendment, type ExtraSaleAmendment } from "@/lib/api/extraSaleAmendmentsApi";
import { AmendmentChangesView } from "../components/AmendmentChangesView";
import { fmtDate } from "../components/form-types";

// ─────────────────────────────────────────────────────────────────────────────
// Extra Sale amendment — the Super Admin's page.
//   /extra-sales/amendment?id=<amendmentId>        (notification link)
//   /extra-sales/amendment?booking=<bookingId>     (task button — the task lives on the extra sale's own booking)
//
//   pending   → the Super Admin confirms or declines the REQUEST to amend ("Confirm request" / "Decline")
//   approved  → confirmed; waiting for the requester to edit the extra sale
//   submitted → the edited extra sale is waiting for verification: the before → after list is shown and the Super Admin
//               presses "Approve changes" (applies them) or "Decline" (the extra sale stays as it was)
//   other     → read-only history of what happened
// ─────────────────────────────────────────────────────────────────────────────

const errorText = (e: any): string => {
  const m = e?.response?.data?.message ?? e?.message;
  return Array.isArray(m) ? m.join(" ") : typeof m === "string" ? m : "Something went wrong. Try again.";
};

const when = (iso: string | null | undefined) => (iso ? fmtDate(iso) : "");

const STATUS_LABEL: Record<ExtraSaleAmendment["status"], { text: string; tone: string }> = {
  pending: { text: "Waiting for your confirmation", tone: "border-amber-200 bg-amber-50 text-amber-800" },
  approved: { text: "Confirmed — waiting for the requester to edit", tone: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  declined: { text: "Request declined", tone: "border-slate-200 bg-slate-50 text-slate-700" },
  submitted: { text: "Edited — waiting for verification", tone: "border-sky-200 bg-sky-50 text-sky-800" },
  completed: { text: "Approved and applied", tone: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  rejected: { text: "Edit declined", tone: "border-slate-200 bg-slate-50 text-slate-700" },
  cancelled: { text: "Withdrawn", tone: "border-slate-200 bg-slate-50 text-slate-700" },
};

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-b border-slate-100 py-2 text-sm last:border-0">
      <dt className="w-40 shrink-0 text-xs font-semibold text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-slate-900">{value || <span className="text-slate-300">—</span>}</dd>
    </div>
  );
}

function AmendmentView({ amendment }: { amendment: ExtraSaleAmendment }) {
  const qc = useQueryClient();
  const isSuperAdmin = useIsSuperAdmin();
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const a = amendment;

  const saleQ = useQuery({
    queryKey: ["extra-sales", "by-extra-booking", a.extraBookingId],
    queryFn: () => extraSalesApi.byExtraBooking(a.extraBookingId as string),
    enabled: !!a.extraBookingId,
    staleTime: 30_000,
    retry: false,
  });
  const sale = saleQ.data ?? null;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["extra-sale-amendments"] });
    // An approved edit changes the extra sale and its itinerary booking — refresh everything that shows them.
    qc.invalidateQueries({ queryKey: ["extra-sales"] });
    qc.invalidateQueries({ queryKey: ["booking"] });
    qc.invalidateQueries({ queryKey: ["bookings"] });
    qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("my-task") || q.queryKey[0] === "booking-tasks" });
  };
  const approve = useMutation({
    mutationFn: () => extraSaleAmendmentsApi.approve(a.id),
    onSuccess: refresh,
  });
  const decline = useMutation({
    mutationFn: () => extraSaleAmendmentsApi.decline(a.id, note),
    onSuccess: () => {
      setDeclining(false);
      refresh();
    },
  });
  // The edited extra sale (status "submitted"): approve = apply it, decline = leave the extra sale as it was.
  const approveChanges = useMutation({
    mutationFn: () => extraSaleAmendmentsApi.approveChanges(a.id),
    onSuccess: refresh,
  });
  const declineChanges = useMutation({
    mutationFn: () => extraSaleAmendmentsApi.declineChanges(a.id, note),
    onSuccess: () => {
      setDeclining(false);
      refresh();
    },
  });
  const busy = approve.isPending || decline.isPending || approveChanges.isPending || declineChanges.isPending;
  const failed = [declineChanges, approveChanges, decline, approve].find((m) => m.isError) ?? approve;
  const status = STATUS_LABEL[a.status];
  const openHref = sale ? (sale.bookingId ? `/bookings/${sale.bookingId}?tab=itinerary&scope=extra` : `/bookings/${sale.extraBookingId}`) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <Link href="/extra-sales" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Back to Extra Sales
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">Amendment of extra sale {a.exNumber}</h1>
        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${status.tone}`}>{status.text}</span>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white px-4 py-1">
        <dl>
          <Info label="Extra sale" value={a.exNumber} />
          <Info label="QT No" value={sale?.qtNumber} />
          <Info label="Company" value={sale?.companyName} />
          <Info label="Pax / group" value={sale?.paxGroupName} />
          <Info label="Service date" value={sale?.serviceDate ? fmtDate(sale.serviceDate) : null} />
          <Info label="Requested by" value={a.requestedByName ? `${a.requestedByName}${a.createdAt ? ` · ${when(a.createdAt)}` : ""}` : null} />
          <Info label="Reason" value={a.reason ? <span className="whitespace-pre-wrap">{a.reason}</span> : null} />
          {a.decidedAt && (
            <Info
              label={a.status === "declined" ? "Declined by" : "Confirmed by"}
              value={`${a.decidedByName ?? "Super Admin"} · ${when(a.decidedAt)}${a.decisionNote ? ` — ${a.decisionNote}` : ""}`}
            />
          )}
          {a.submittedAt && <Info label="Edited by" value={`${a.submittedByName ?? "—"} · ${when(a.submittedAt)}`} />}
          {a.reviewedAt && (
            <Info
              label={a.status === "rejected" ? "Edit declined by" : "Edit approved by"}
              value={`${a.reviewedByName ?? "Super Admin"} · ${when(a.reviewedAt)}${a.reviewNote ? ` — ${a.reviewNote}` : ""}`}
            />
          )}
        </dl>
        {openHref && (
          <div className="pb-3 pt-1">
            <Link href={openHref} className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-600 hover:underline">
              <ExternalLink className="h-3.5 w-3.5" /> Open extra sale {a.exNumber}
            </Link>
          </div>
        )}
      </section>

      {/* Edited extra sale: what it would change (or, once decided, what it changed). */}
      {(a.status === "submitted" || a.status === "completed" || a.status === "rejected") && (
        <section>
          <h2 className="mb-2 text-sm font-bold text-slate-900">
            {a.headline ?? "Changes"}
          </h2>
          <AmendmentChangesView sections={a.sections} />
        </section>
      )}

      {a.status === "pending" && !isSuperAdmin && (
        <p className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <Clock className="h-4 w-4 shrink-0" /> Waiting for the Super Admin to confirm this request.
        </p>
      )}

      {a.status === "pending" && isSuperAdmin && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-700">
            Confirming lets <strong>{a.requestedByName ?? "the requester"}</strong> edit extra sale {a.exNumber}. Their changes come back to you for
            verification — nothing changes on the extra sale until you approve them.
          </p>

          {failed.isError && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorText(failed.error)}
            </p>
          )}

          {declining && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3">
              <label className="block text-xs font-semibold text-red-800">
                Reason <span className="font-normal text-red-600">(optional — shown to {a.requestedByName ?? "the requester"})</span>
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                maxLength={2000}
                disabled={busy}
                className="mt-1 w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-red-400"
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeclining(false)}
                  disabled={busy}
                  className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => decline.mutate()}
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {decline.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />} Yes, decline
                </button>
              </div>
            </div>
          )}

          {!declining && (
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclining(true)}
                disabled={busy}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-red-300 bg-white px-5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
              >
                <Ban className="h-4 w-4" /> Decline
              </button>
              <button
                type="button"
                onClick={() => approve.mutate()}
                disabled={busy}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {approve.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Confirm request
              </button>
            </div>
          )}
        </div>
      )}

      {a.status === "submitted" && !isSuperAdmin && (
        <p className="flex items-center gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <ShieldAlert className="h-4 w-4 shrink-0" /> The edited extra sale is waiting for the Super Admin to verify it. Nothing has changed on the extra sale yet.
        </p>
      )}

      {a.status === "submitted" && isSuperAdmin && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-700">
            <strong>{a.submittedByName ?? "The requester"}</strong> edited extra sale {a.exNumber}. Nothing has changed on it yet — <strong>Approve
            changes</strong> applies the changes above to the extra sale and its itinerary; <strong>Decline</strong> leaves it exactly as it was.
          </p>

          {failed.isError && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorText(failed.error)}
            </p>
          )}

          {declining && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3">
              <label className="block text-xs font-semibold text-red-800">
                Reason <span className="font-normal text-red-600">(optional — shown to {a.submittedByName ?? "the requester"})</span>
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                maxLength={2000}
                disabled={busy}
                className="mt-1 w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-red-400"
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeclining(false)}
                  disabled={busy}
                  className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => declineChanges.mutate()}
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {declineChanges.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />} Yes, decline the changes
                </button>
              </div>
            </div>
          )}

          {!declining && (
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclining(true)}
                disabled={busy}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-red-300 bg-white px-5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
              >
                <Ban className="h-4 w-4" /> Decline
              </button>
              <button
                type="button"
                onClick={() => approveChanges.mutate()}
                disabled={busy}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {approveChanges.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Approve changes
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AmendmentPageInner() {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const params = useSearchParams();
  const id = params?.get("id") ?? null;
  const bookingId = params?.get("booking") ?? null;

  const q = useQuery({
    queryKey: ["extra-sale-amendments", "page", id ?? bookingId],
    enabled: hasHydrated && !!(id || bookingId),
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async (): Promise<ExtraSaleAmendment | null> => {
      if (id) return extraSaleAmendmentsApi.getOne(id);
      // From a task: the open amendment of this extra sale's booking (the newest one when none is open any more).
      const list = await extraSaleAmendmentsApi.byBooking(bookingId as string);
      return list.find((x) => isOpenAmendment(x)) ?? list[0] ?? null;
    },
  });

  if (!hasHydrated || q.isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading the amendment…
      </div>
    );
  }
  if (!id && !bookingId) {
    return <p className="p-6 text-sm text-slate-500">No amendment was chosen.</p>;
  }
  if (q.isError || !q.data) {
    return (
      <div className="p-4 md:p-6">
        <Link href="/extra-sales" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> Back to Extra Sales
        </Link>
        <p className="text-sm text-rose-600">Could not find this amendment. It may have been removed.</p>
      </div>
    );
  }
  return <AmendmentView key={q.data.id} amendment={q.data} />;
}

export default function ExtraSaleAmendmentPage() {
  // useSearchParams needs a Suspense boundary so the page can still be built statically.
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      }
    >
      <AmendmentPageInner />
    </Suspense>
  );
}