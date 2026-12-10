"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { extraSalesApi, type ExtraSale, type ExtraSaleBrandOption } from "@/lib/api/extraSalesApi";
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
 * Step 3: every detail for a last look, then "Generate extra sales and book" saves it and the server hands out
 * the next EX number (e.g. 027EX0001).
 */
export function StepThreeReview({
  form,
  brands,
  onEditStep,
  onBack,
}: {
  form: ExtraSaleFormState;
  brands: ExtraSaleBrandOption[];
  onEditStep: (step: number) => void;
  onBack: () => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [saved, setSaved] = useState<ExtraSale | null>(null);

  const brand = brands.find((b) => b.id === form.brandId);
  const names = useMemo(() => servedPaxNames(form), [form]);
  const count = paxServedCount(form);
  const total = computeTotal(form);
  const price = Number(form.price) || 0;
  const warning = serviceDateWarning(form.serviceDate, form.booking);

  const save = useMutation({
    mutationFn: () => extraSalesApi.create(buildCreatePayload(form)),
    onSuccess: (row) => {
      setSaved(row);
      qc.invalidateQueries({ queryKey: ["extra-sales"] });
      setTimeout(() => router.push("/extra-sales"), 1800);
    },
  });

  if (saved) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-8 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        <p className="mt-3 text-sm text-emerald-800">Extra sale booked</p>
        <p className="mt-1 text-2xl font-bold tracking-wide text-slate-900">{saved.exNumber}</p>
        <p className="mt-3 text-xs text-slate-500">Taking you to the Extra Sales list…</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 md:p-6">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Review</h2>
        <p className="text-xs text-slate-500">Check everything, then book. The EX number is given when you book.</p>
      </div>

      <Section title="Details" onEdit={() => onEditStep(0)}>
        <dl>
          <Row label="Year" value={form.year} />
          <Row label="QT No" value={form.booking?.bookingNumber} />
          <Row label="Company" value={brand ? `${brand.name}${brand.companyName ? ` (${brand.companyName})` : ""}` : ""} />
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
          <Row
            label="Allowance payable"
            value={form.allowancePayable.trim() ? money(Number(form.allowancePayable), form.currency) : null}
          />
          <Row label="Allowance date paid" value={form.allowancePaidDate ? fmtDate(form.allowancePaidDate) : null} />
          <Row
            label="Commission payable"
            value={form.commissionPayable.trim() ? money(Number(form.commissionPayable), form.currency) : null}
          />
          <Row
            label="Commission payable date"
            value={form.commissionPayableDate ? fmtDate(form.commissionPayableDate) : null}
          />
          <Row label="Commission payable TL" value={form.commissionTourLeader} />
        </dl>
      </Section>

      {save.isError && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorText(save.error)}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={onBack}
          disabled={save.isPending}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <button
          type="button"
          onClick={() => save.mutate()}
          disabled={save.isPending}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
        >
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Generate extra sales and book
        </button>
      </div>
    </div>
  );
}