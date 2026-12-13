"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { extraSaleAmendmentsApi, type ExtraSaleAmendment } from "@/lib/api/extraSaleAmendmentsApi";
import {
  approvalStatusOf,
  extraSalesApi,
  type ExtraSale,
  type ExtraSaleBrandOption,
} from "@/lib/api/extraSalesApi";
import {
  buildCreatePayload,
  computeTotal,
  fmtDate,
  money,
  paxServedCount,
  serviceDateWarning,
  servedPaxNames,
  type ExtraSaleFormState,
} from "./form-types";
import { SHOW_HIDDEN_PAYMENT_FIELDS } from "./payment-fields";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-b border-slate-100 py-2 text-sm last:border-0">
      <dt className="w-40 shrink-0 text-xs font-semibold text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-slate-900">{value || <span className="text-slate-300">—</span>}</dd>
    </div>
  );
}

function Section({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200">
      <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2">
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        <button type="button" onClick={onEdit} className="text-xs font-medium text-orange-600 hover:underline">
          Edit
        </button>
      </header>
      <div className="px-4 py-1">{children}</div>
    </section>
  );
}

function errorText(e: any): string {
  const m = e?.response?.data?.message ?? e?.message;
  return Array.isArray(m) ? m.join(" ") : typeof m === "string" ? m : "Could not save the extra sale. Try again.";
}

/**
 * Step 3: every detail for a last look.
 *  - Creating: "Generate extra sales and verify" saves it, the server hands out the next EX number (e.g. 027EX0001) and
 *    sends the Super Admin a verification task + notification. Until it is verified the extra sale shows in red in the list.
 *  - Verifying (`verifySale` is the saved extra sale, Super Admin only): the same review, ending with two buttons —
 *    "Decline" (optionally with a reason) and "Approve". An approved extra sale becomes clickable in the list; a declined
 *    one leaves the main list.
 */
export function StepThreeReview({
  form,
  brands,
  onEditStep,
  onBack,
  verifySale = null,
  amendment = null,
}: {
  form: ExtraSaleFormState;
  brands: ExtraSaleBrandOption[];
  onEditStep: (step: number) => void;
  onBack: () => void;
  verifySale?: ExtraSale | null;
  /** Amending an approved extra sale: the last button sends the edited form to the Super Admin for verification instead of creating a new one. */
  amendment?: ExtraSaleAmendment | null;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [saved, setSaved] = useState<{ row: ExtraSale; outcome: "created" | "approved" | "declined" } | null>(null);
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState("");

  const brand = brands.find((b) => b.id === form.brandId);
  const names = useMemo(() => servedPaxNames(form), [form]);
  const count = paxServedCount(form);
  const total = computeTotal(form);
  const price = Number(form.price) || 0;
  const warning = serviceDateWarning(form.serviceDate, form.booking);

  const save = useMutation({
    mutationFn: async (): Promise<ExtraSale> => {
      if (amendment) {
        // Nothing on the extra sale changes yet: the edit goes to the Super Admin, who approves or declines it.
        await extraSaleAmendmentsApi.submit(amendment.id, buildCreatePayload(form));
        return { exNumber: amendment.exNumber } as ExtraSale;
      }
      return extraSalesApi.create(buildCreatePayload(form));
    },
    onSuccess: (row) => {
      setSaved({ row, outcome: "created" });
      qc.invalidateQueries({ queryKey: ["extra-sales"] });
      qc.invalidateQueries({ queryKey: ["extra-sale-amendments"] });
      // The creator's own task list now holds the verification request too.
      qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("my-task") });
      setTimeout(() => router.push("/extra-sales"), 1800);
    },
  });

  const afterDecision = () => {
    qc.invalidateQueries({ queryKey: ["extra-sales"] });
    qc.invalidateQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith("my-task") || q.queryKey[0] === "booking-tasks",
    });
    setTimeout(() => router.push("/extra-sales"), 1800);
  };

  // "Approve" (Super Admin) — marks the extra sale approved and closes its verification task.
  const verify = useMutation({
    mutationFn: () => extraSalesApi.verify(verifySale!.id),
    onSuccess: (row) => {
      setSaved({ row, outcome: "approved" });
      afterDecision();
    },
  });

  // "Decline" (Super Admin) — hides the extra sale from the main list and closes its verification task.
  const decline = useMutation({
    mutationFn: () => extraSalesApi.decline(verifySale!.id, declineReason),
    onSuccess: (row) => {
      setSaved({ row, outcome: "declined" });
      afterDecision();
    },
  });

  if (saved) {
    const isDeclined = saved.outcome === "declined";
    return (
      <div
        className={`rounded-xl border p-8 text-center ${
          isDeclined ? "border-slate-200 bg-slate-50" : "border-emerald-200 bg-emerald-50"
        }`}
      >
        {isDeclined ? (
          <XCircle className="mx-auto h-10 w-10 text-slate-500" />
        ) : (
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        )}
        <p className={`mt-3 text-sm ${isDeclined ? "text-slate-700" : "text-emerald-800"}`}>
          {saved.outcome === "approved"
            ? "Extra sale approved"
            : isDeclined
              ? "Extra sale declined"
              : amendment
                ? "Amended extra sale sent to the Super Admin for verification"
                : "Extra sale created — sent to the Super Admin for approval"}
        </p>
        <p className="mt-1 text-2xl font-bold tracking-wide text-slate-900">{saved.row.exNumber}</p>
        <p className="mt-3 text-xs text-slate-500">Taking you to the Extra Sales list…</p>
      </div>
    );
  }

  const verifying = !!verifySale;
  const pending = save.isPending || verify.isPending || decline.isPending;
  const failed = verifying ? (decline.isError ? decline : verify) : save;
  const decided = verifySale ? approvalStatusOf(verifySale) : "pending";

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 md:p-6">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Review</h2>
        <p className="text-xs text-slate-500">
          {verifying
            ? "Check everything, then press Approve or Decline."
            : amendment
              ? "Check everything, then send it for verification. The extra sale only changes once the Super Admin approves."
              : "Check everything, then generate. The EX number is given when you generate, and the Super Admin is asked to approve it."}
        </p>
      </div>

      <Section title="Details" onEdit={() => onEditStep(0)}>
        <dl>
          <Row label="Year" value={form.year} />
          <Row label="QT No" value={form.booking?.bookingNumber} />
          <Row label="Company" value={brand ? `${brand.name}${brand.companyName && brand.companyName !== brand.name ? ` (${brand.companyName})` : ""}` : ""} />
          <Row label="Service date" value={fmtDate(form.serviceDate)} />
          <Row label="Pax / group member" value={form.paxGroupName} />
          <Row label="File" value={form.fileNumber} />
          <Row label="Agent" value={form.agentName} />
          <Row label="Group / tour leader" value={form.tourLeader} />
          <Row label="Pax count" value={form.paxCount} />
          <Row label="Review" value={form.review.trim() ? <span className="whitespace-pre-wrap">{form.review.trim()}</span> : null} />
        </dl>
        {warning && (
          <div className="mb-2 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{warning}</span>
          </div>
        )}
      </Section>

      <Section title="Services" onEdit={() => onEditStep(0)}>
        <ul className="divide-y divide-slate-100">
          {form.serviceItems.map((it, i) => (
            <li key={String(it.key ?? it.id ?? i)} className="flex items-center gap-2 py-2 text-sm">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
                {it.category ?? "Service"}
              </span>
              <span className="text-slate-900">{it.name}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={`Pax (${count})`} onEdit={() => onEditStep(1)}>
        {names.length > 0 ? (
          <ol className="list-decimal py-2 pl-5 text-sm text-slate-900">
            {names.map((n, i) => (
              <li key={`${n}-${i}`}>{n}</li>
            ))}
          </ol>
        ) : (
          <p className="py-2 text-sm text-slate-500">The whole group ({count} pax).</p>
        )}
      </Section>

      <Section title="Price" onEdit={() => onEditStep(0)}>
        <dl>
          <Row label="Price basis" value={form.priceBasis === "per_person" ? "Per person" : "Per total"} />
          <Row
            label={form.priceBasis === "per_person" ? "Price per person" : "Price"}
            value={money(price, form.currency)}
          />
          {form.priceBasis === "per_person" && <Row label="Pax" value={count} />}
          <Row label="Total" value={<span className="font-bold">{money(total, form.currency)}</span>} />
        </dl>
      </Section>

      <Section title="Payment" onEdit={() => onEditStep(1)}>
        <dl>
          <Row label="Payment collection by" value={form.paymentCollectionBy.trim()} />
          {/* Allowance payable (a person's name), its date and the commission date are hidden for now. */}
          {SHOW_HIDDEN_PAYMENT_FIELDS && <Row label="Allowance payable" value={form.allowancePayable.trim()} />}
          {SHOW_HIDDEN_PAYMENT_FIELDS && (
            <Row label="Allowance date paid" value={form.allowancePaidDate ? fmtDate(form.allowancePaidDate) : null} />
          )}
          <Row
            label="Commission payable"
            value={form.commissionPayable.trim() ? money(Number(form.commissionPayable), form.currency) : null}
          />
          {SHOW_HIDDEN_PAYMENT_FIELDS && (
            <Row
              label="Commission payable date"
              value={form.commissionPayableDate ? fmtDate(form.commissionPayableDate) : null}
            />
          )}
          <Row label="Commission payable TL" value={form.commissionTourLeader} />
        </dl>
      </Section>

      {failed.isError && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorText(failed.error)}
        </p>
      )}

      {/* Decline asks for an (optional) reason first, so a click can never decline by accident. */}
      {verifying && declining && decided === "pending" && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-800">Decline extra sale {verifySale?.exNumber}?</p>
          <p className="mt-0.5 text-xs text-red-700">
            It will leave the main Extra Sales list (it stays under the “Declined” filter) and can no longer be opened.
          </p>
          <label className="mt-3 block text-xs font-semibold text-red-800">
            Reason <span className="font-normal text-red-600">(optional — shown to whoever created it)</span>
          </label>
          <textarea
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
            rows={2}
            maxLength={2000}
            disabled={pending}
            className="mt-1 w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-red-400"
          />
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeclining(false)}
              disabled={pending}
              className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => decline.mutate()}
              disabled={pending}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {decline.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
              Yes, decline
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={onBack}
          disabled={pending}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        {verifying && decided === "approved" ? (
          <span className="inline-flex h-10 items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-5 text-sm font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            Already approved
          </span>
        ) : verifying && decided === "declined" ? (
          <span className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-5 text-sm font-semibold text-slate-600">
            <Ban className="h-4 w-4" />
            Already declined
          </span>
        ) : verifying ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDeclining(true)}
              disabled={pending || declining}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-red-300 bg-white px-5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
            >
              <Ban className="h-4 w-4" />
              Decline
            </button>
            <button
              type="button"
              onClick={() => verify.mutate()}
              disabled={pending}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {verify.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Approve
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => save.mutate()}
            disabled={pending}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
          >
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {amendment ? "Send for verification" : "Generate extra sales and verify"}
          </button>
        )}
      </div>
    </div>
  );
}