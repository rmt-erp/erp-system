"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import type { ExtraSaleBookingDetail, ExtraSaleFormLookups } from "@/lib/api/extraSalesApi";
import { QtBookingPicker } from "./QtBookingPicker";
import { ExtraServiceBuilder } from "./ExtraServiceBuilder";
import {
  AGENT_CHOICES,
  CURRENCIES,
  NO_TOUR_LEADER,
  serviceDateWarning,
  summarizeServiceDays,
  tourLeaderFromBooking,
  validateStepOne,
  yearChoices,
  type ExtraSaleFormState,
} from "./form-types";

const controlClass =
  "h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";

function Field({
  label,
  optional,
  hint,
  className = "",
  children,
}: {
  label: string;
  optional?: boolean;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label className="mb-1 block text-xs font-semibold text-slate-600">
        {label}
        {optional && <span className="ml-1 font-normal text-slate-400">(optional)</span>}
      </label>
      {children}
      {hint && <div className="mt-1 text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}

/**
 * Step 1 of Create Extra Sale: year, QT booking (optional), company, service date, pax / group name, file,
 * agent, tour leader, pax count, service type and the price. "Proceed" is handed to the parent (step 2).
 */
export function StepOneForm({
  form,
  setForm,
  lookups,
  lookupsLoading,
  lookupsError,
  onProceed,
}: {
  form: ExtraSaleFormState;
  setForm: React.Dispatch<React.SetStateAction<ExtraSaleFormState>>;
  lookups: ExtraSaleFormLookups | undefined;
  lookupsLoading: boolean;
  lookupsError: boolean;
  onProceed: () => void;
}) {
  const [attempted, setAttempted] = useState(false);
  const set = <K extends keyof ExtraSaleFormState>(key: K, value: ExtraSaleFormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const booking = form.booking;
  const missing = useMemo(() => validateStepOne(form), [form]);
  const dateWarning = serviceDateWarning(form.serviceDate, booking);

  // Brands grouped under their legal company, like Settings → Company / Brands.
  const brandGroups = useMemo(() => {
    const groups = new Map<string, { label: string; brands: { id: string; name: string }[] }>();
    for (const b of lookups?.brands ?? []) {
      const g = groups.get(b.companyId) ?? { label: b.companyName ?? "Other", brands: [] };
      g.brands.push({ id: b.id, name: b.name });
      groups.set(b.companyId, g);
    }
    return [...groups.values()];
  }, [lookups]);

  const pickBooking = (b: ExtraSaleBookingDetail) =>
    setForm((f) => ({
      ...f,
      booking: b,
      qtQuery: b.bookingNumber,
      fileNumber: b.fileName ?? "",
      agentName: b.agentName ?? "",
      tourLeader: tourLeaderFromBooking(b),
      paxCount: b.paxSize > 0 ? String(b.paxSize) : "",
    }));

  const clearBooking = () =>
    setForm((f) => ({
      ...f,
      booking: null,
      qtQuery: "",
      fileNumber: "",
      agentName: "",
      tourLeader: NO_TOUR_LEADER,
      paxCount: "",
    }));

  const agentLocked = !!booking?.agentName;
  const fileLocked = !!booking?.fileName;
  const tourLeaderOptions = booking
    ? [...new Set([NO_TOUR_LEADER, tourLeaderFromBooking(booking)])]
    : [NO_TOUR_LEADER, ...(lookups?.guides ?? [])];

  const proceed = () => {
    setAttempted(true);
    if (missing.length === 0) onProceed();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-6">
      {lookupsError && (
        <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          Could not load the company and guide lists. Refresh the page and try again.
        </p>
      )}

      <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
        <Field label="Year">
          <select
            value={form.year}
            onChange={(e) => set("year", Number(e.target.value))}
            className={controlClass}
          >
            {yearChoices().map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="QT No"
          optional
          hint={
            booking
              ? "Company, file, agent, tour leader and pax are pulled from this booking."
              : "Pick a booking to pull its details, or leave empty to fill them in yourself."
          }
        >
          <QtBookingPicker
            query={form.qtQuery}
            booking={booking}
            onQueryChange={(q) => set("qtQuery", q)}
            onSelect={pickBooking}
            onClear={clearBooking}
            inputClassName={controlClass}
          />
        </Field>

        <Field label="Company">
          <select
            value={form.brandId}
            onChange={(e) => set("brandId", e.target.value)}
            className={controlClass}
            disabled={lookupsLoading}
          >
            <option value="">{lookupsLoading ? "Loading…" : "Select a company"}</option>
            {brandGroups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>

        <Field label="Service date">
          <DatePickerInput
            value={form.serviceDate}
            onChange={(v) => set("serviceDate", v)}
            className="h-9 text-sm"
          />
        </Field>

        {dateWarning && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 md:col-span-2"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{dateWarning}</span>
          </div>
        )}

        <Field
          label="Pax / group member name"
          hint={
            booking?.customerName && form.paxGroupName.trim() !== booking.customerName ? (
              <button
                type="button"
                onClick={() => set("paxGroupName", booking.customerName ?? "")}
                className="text-orange-600 hover:underline"
              >
                Use “{booking.customerName}” from the booking
              </button>
            ) : undefined
          }
        >
          <input
            value={form.paxGroupName}
            onChange={(e) => set("paxGroupName", e.target.value)}
            className={controlClass}
            maxLength={255}
          />
        </Field>

        <Field label="File" hint={fileLocked ? "Taken from the booking." : undefined}>
          <input
            value={form.fileNumber}
            onChange={(e) => set("fileNumber", e.target.value)}
            readOnly={fileLocked}
            disabled={fileLocked}
            className={controlClass}
            maxLength={120}
            placeholder={booking && !fileLocked ? "The booking has no file number — type one" : undefined}
          />
        </Field>

        <Field
          label="Agent"
          hint={
            agentLocked
              ? "Taken from the booking."
              : booking
                ? "The booking has no agent — choose RMT or FIT."
                : undefined
          }
        >
          {agentLocked ? (
            <input value={form.agentName} disabled readOnly className={controlClass} />
          ) : (
            <select
              value={form.agentName}
              onChange={(e) => set("agentName", e.target.value)}
              className={controlClass}
            >
              <option value="">Select</option>
              {AGENT_CHOICES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}
        </Field>

        <Field
          label="Group / tour leader"
          hint={booking ? "Taken from the booking." : undefined}
        >
          <select
            value={form.tourLeader}
            onChange={(e) => set("tourLeader", e.target.value)}
            disabled={!!booking}
            className={controlClass}
          >
            {tourLeaderOptions.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Pax count" optional hint={booking ? "Taken from the booking." : undefined}>
          <input
            type="number"
            min={1}
            max={500}
            step={1}
            value={form.paxCount}
            onChange={(e) => set("paxCount", e.target.value)}
            readOnly={!!booking}
            disabled={!!booking}
            className={controlClass}
          />
        </Field>

        <Field label="Service type" className="md:col-span-2">
          {/* The itinerary's own Add-item flow. The days are saved (they become the extra sale's itinerary); the
              readable list of services is always re-derived from them. */}
          <ExtraServiceBuilder
            days={form.serviceDays}
            onChange={(days) => setForm((f) => ({ ...f, serviceDays: days, serviceItems: summarizeServiceDays(days) }))}
            groupSize={Number(form.paxCount) || booking?.paxSize || 1}
            currency={form.currency}
          />
        </Field>

        <Field label="Amount" className="md:col-span-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px_1fr]">
            <select
              value={form.priceBasis}
              onChange={(e) => set("priceBasis", e.target.value as ExtraSaleFormState["priceBasis"])}
              className={controlClass}
              aria-label="Price is per person or per total"
            >
              <option value="per_person">Per person</option>
              <option value="total">Per total</option>
            </select>
            <select
              value={form.currency}
              onChange={(e) => set("currency", e.target.value as ExtraSaleFormState["currency"])}
              className={controlClass}
              aria-label="Currency"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              value={form.price}
              onChange={(e) => set("price", e.target.value)}
              placeholder={form.priceBasis === "per_person" ? "Price per person" : "Total price"}
              className={controlClass}
              aria-label="Price"
            />
          </div>
        </Field>

        <Field label="Review" optional className="md:col-span-2">
          <textarea
            value={form.review}
            onChange={(e) => set("review", e.target.value)}
            rows={3}
            maxLength={2000}
            className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-slate-400"
          />
        </Field>
      </div>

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

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          onClick={proceed}
          disabled={lookupsLoading}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
        >
          {lookupsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Proceed <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}