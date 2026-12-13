"use client";

import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { PaxDetailsForm } from "../../bookings/new/[itineraryId]/components/PaxDetailsForm";
import {
  computeTotal,
  money,
  paxServedCount,
  validateStepTwo,
  type ExtraSaleFormState,
} from "./form-types";
import { SHOW_HIDDEN_PAYMENT_FIELDS } from "./payment-fields";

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

const controlClass =
  "h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-slate-600">{label}</label>
      {children}
    </div>
  );
}

/** Payment details of the sale. Every field is optional. */
function PaymentSection({
  form,
  setForm,
  tourLeaders,
  tourLeadersLoading,
}: {
  form: ExtraSaleFormState;
  setForm: React.Dispatch<React.SetStateAction<ExtraSaleFormState>>;
  tourLeaders: string[];
  tourLeadersLoading: boolean;
}) {
  const set = (key: keyof ExtraSaleFormState, value: string) => setForm((f) => ({ ...f, [key]: value }));

  // "Commission payable TL" starts as the tour leader picked in step 1. Choosing one by hand (even the empty choice) is kept.
  const setCommissionTourLeader = (value: string) =>
    setForm((f) => ({ ...f, commissionTourLeader: value, commissionTourLeaderTouched: true }));

  // The selected tour leader must always be one of the options, even when Inventory does not list that person as a leader.
  const tlOptions = [...new Set([...(form.booking?.tourLeaderNames ?? []), ...tourLeaders, form.commissionTourLeader].map((n) => (n ?? "").trim()).filter(Boolean))];

  return (
    <section className="mt-6 border-t border-slate-100 pt-5">
      <h2 className="mb-3 text-sm font-bold text-slate-900">Payment</h2>
      <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
        <Field label="Payment collection by">
          <input
            value={form.paymentCollectionBy}
            onChange={(e) => set("paymentCollectionBy", e.target.value)}
            maxLength={255}
            className={controlClass}
          />
        </Field>
        <div className="hidden md:block" />

        {/* Hidden for now (see SHOW_HIDDEN_PAYMENT_FIELDS): allowance payable is a person's NAME, not an amount. */}
        {SHOW_HIDDEN_PAYMENT_FIELDS && (
          <>
            <Field label="Allowance payable">
              <input
                value={form.allowancePayable}
                onChange={(e) => set("allowancePayable", e.target.value)}
                maxLength={255}
                placeholder="Person name"
                className={controlClass}
              />
            </Field>
            <Field label="Allowance date paid">
              <DatePickerInput
                value={form.allowancePaidDate}
                onChange={(v) => set("allowancePaidDate", v)}
                className="h-9 text-sm"
              />
            </Field>
          </>
        )}

        <Field label={`Commission payable (${form.currency})`}>
          <input
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            value={form.commissionPayable}
            onChange={(e) => set("commissionPayable", e.target.value)}
            className={controlClass}
          />
        </Field>
        {SHOW_HIDDEN_PAYMENT_FIELDS && (
          <Field label="Commission payable date">
            <DatePickerInput
              value={form.commissionPayableDate}
              onChange={(v) => set("commissionPayableDate", v)}
              className="h-9 text-sm"
            />
          </Field>
        )}
        <Field label="Commission payable TL">
          <select
            value={form.commissionTourLeader}
            onChange={(e) => setCommissionTourLeader(e.target.value)}
            disabled={tourLeadersLoading && tlOptions.length === 0}
            className={controlClass}
          >
            <option value="">{tourLeadersLoading && tlOptions.length === 0 ? "Loading…" : "Select a tour leader"}</option>
            {tlOptions.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          {!tourLeadersLoading && tlOptions.length === 0 && (
            <p className="mt-1 text-[11px] text-slate-500">No tour leaders found in Inventory.</p>
          )}
        </Field>
      </div>
    </section>
  );
}

/**
 * Step 2 of Create Extra Sale.
 *  - Booking chosen: one card per booking pax; assign the pax who get this service (nobody is assigned up front).
 *  - No booking: one pax detail form per pax (the same form the booking screen uses), each with its price at the bottom.
 *
 * `readOnly` is the Super Admin's verification view: everything is shown as saved and cannot be changed, and Proceed
 * is never blocked by the "complete these" checks.
 */
export function StepTwoPax({
  form,
  setForm,
  onBack,
  onProceed,
  tourLeaders,
  tourLeadersLoading,
  readOnly = false,
}: {
  form: ExtraSaleFormState;
  setForm: React.Dispatch<React.SetStateAction<ExtraSaleFormState>>;
  onBack: () => void;
  onProceed: () => void;
  tourLeaders: string[];
  tourLeadersLoading: boolean;
  readOnly?: boolean;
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
    if (readOnly || missing.length === 0) onProceed();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-6">
      {/* A disabled fieldset switches off every input and button inside it — the read-only (verification) view. */}
      <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
      {booking ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Pax of {booking.bookingNumber}</h2>
              <p className="text-xs text-slate-500">
                Assign the pax who get this service.
                {booking.pax.length > 0 && ` ${form.selectedPaxIds.length} of ${booking.pax.length} assigned.`}
              </p>
            </div>
            {booking.pax.length > 0 && (
              <div className="flex gap-3 text-xs">
                <button
                  type="button"
                  className="text-orange-600 hover:underline"
                  onClick={() => setForm((f) => ({ ...f, selectedPaxIds: booking.pax.map((p) => p.id) }))}
                >
                  Assign all
                </button>
                <button
                  type="button"
                  className="text-slate-500 hover:underline"
                  onClick={() => setForm((f) => ({ ...f, selectedPaxIds: [] }))}
                >
                  Clear all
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
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {booking.pax.map((p) => {
                const on = form.selectedPaxIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    className={`rounded-lg border p-3 ${on ? "border-orange-400 bg-orange-50/60" : "border-slate-200 bg-white"}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-50 text-[11px] font-bold text-blue-700">
                        {p.label}
                      </span>
                      <span className="min-w-0 flex-1 break-words text-sm text-slate-800">{p.name}</span>
                      {perPerson && on && (
                        <span className="text-xs font-semibold text-slate-600">
                          {money(Number(form.price) || 0, form.currency)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggle(p.id)}
                      aria-pressed={on}
                      className={`mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border text-xs font-semibold ${
                        on
                          ? "border-orange-500 bg-orange-500 text-white hover:bg-orange-600"
                          : "border-orange-300 text-orange-600 hover:bg-orange-50"
                      }`}
                    >
                      {on ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      {on ? "Assigned (click to remove)" : "Assign to this pax"}
                    </button>
                  </div>
                );
              })}
            </div>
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

      <PaymentSection
        form={form}
        setForm={setForm}
        tourLeaders={tourLeaders}
        tourLeadersLoading={tourLeadersLoading}
      />
      </fieldset>

      {!readOnly && attempted && missing.length > 0 && (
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