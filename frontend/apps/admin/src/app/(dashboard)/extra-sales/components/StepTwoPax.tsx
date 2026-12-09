"use client";

import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { PaxDetailsForm } from "../../bookings/new/[itineraryId]/components/PaxDetailsForm";
import {
  computeTotal,
  money,
  paxServedCount,
  validateStepTwo,
  type ExtraSaleFormState,
} from "./form-types";

/** The price block: per person → price × pax = total; per total → just the total. */
function PriceSummary({ form }: { form: ExtraSaleFormState }) {
  const price = Number(form.price) || 0;
  const count = paxServedCount(form);
  const total = computeTotal(form);
  return (
    <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3">
      {form.priceBasis === "per_person" ? (
        <>
          <p className="text-xs text-slate-600">
            {money(price, form.currency)} per person × {count} {count === 1 ? "pax" : "pax"}
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900">Total {money(total, form.currency)}</p>
        </>
      ) : (
        <p className="text-sm font-bold text-slate-900">Total price {money(total, form.currency)}</p>
      )}
    </div>
  );
}

/**
 * Step 2 of Create Extra Sale.
 *  - Booking chosen: the booking's pax names, tick the pax who get this service (not everyone needs it).
 *  - No booking: one pax detail form per pax (the same form the booking screen uses), each with its price at the bottom.
 */
export function StepTwoPax({
  form,
  setForm,
  onBack,
  onProceed,
}: {
  form: ExtraSaleFormState;
  setForm: React.Dispatch<React.SetStateAction<ExtraSaleFormState>>;
  onBack: () => void;
  onProceed: () => void;
}) {
  const [attempted, setAttempted] = useState(false);
  const missing = useMemo(() => validateStepTwo(form), [form]);
  const booking = form.booking;
  const perPerson = form.priceBasis === "per_person";

  const toggle = (id: string) =>
    setForm((f) => ({
      ...f,
      selectedPaxIds: f.selectedPaxIds.includes(id)
        ? f.selectedPaxIds.filter((x) => x !== id)
        : [...f.selectedPaxIds, id],
    }));

  const proceed = () => {
    setAttempted(true);
    if (missing.length === 0) onProceed();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-6">
      {booking ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Pax of {booking.bookingNumber}</h2>
              <p className="text-xs text-slate-500">Tick the pax who get this service.</p>
            </div>
            {booking.pax.length > 0 && (
              <div className="flex gap-3 text-xs">
                <button
                  type="button"
                  className="text-orange-600 hover:underline"
                  onClick={() => setForm((f) => ({ ...f, selectedPaxIds: booking.pax.map((p) => p.id) }))}
                >
                  Select all
                </button>
                <button
                  type="button"
                  className="text-slate-500 hover:underline"
                  onClick={() => setForm((f) => ({ ...f, selectedPaxIds: [] }))}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {booking.pax.length === 0 ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              This booking has no pax names saved yet, so the service applies to the whole group
              ({Math.max(1, booking.paxSize || 1)} pax).
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {booking.pax.map((p) => {
                const on = form.selectedPaxIds.includes(p.id);
                return (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-orange-50/50">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(p.id)}
                        className="h-4 w-4 accent-orange-500"
                      />
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-50 text-[11px] font-bold text-blue-700">
                        {p.label}
                      </span>
                      <span className="flex-1 text-sm text-slate-800">{p.name}</span>
                      {perPerson && on && (
                        <span className="text-xs font-semibold text-slate-600">
                          {money(Number(form.price) || 0, form.currency)}
                        </span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-4">
            <PriceSummary form={form} />
          </div>
        </>
      ) : (
        <>
          <div className="mb-3">
            <h2 className="text-sm font-bold text-slate-900">Pax details</h2>
            <p className="text-xs text-slate-500">
              {form.paxForms.length} {form.paxForms.length === 1 ? "form" : "forms"}, one per pax. Go back to change the pax count.
            </p>
          </div>
          <PaxDetailsForm
            paxList={form.paxForms}
            onChange={(list) => setForm((f) => ({ ...f, paxForms: list }))}
            hideFlights
            hideRoom
            hideDietary
            renderPaxExtra={
              perPerson
                ? () => (
                    <div className="flex items-center justify-between rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-xs">
                      <span className="text-slate-600">Price for this pax</span>
                      <span className="font-bold text-slate-900">{money(Number(form.price) || 0, form.currency)}</span>
                    </div>
                  )
                : undefined
            }
          />
          <div className="mt-4">
            <PriceSummary form={form} />
          </div>
        </>
      )}

      {attempted && missing.length > 0 && (
        <div role="alert" className="mt-5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <p className="font-semibold">Complete these before you proceed:</p>
          <ul className="mt-1 list-disc pl-5">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <button
          type="button"
          onClick={proceed}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-600"
        >
          Proceed <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}