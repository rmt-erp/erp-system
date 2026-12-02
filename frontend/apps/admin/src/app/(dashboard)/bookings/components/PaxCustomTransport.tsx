'use client';

import React, { useState } from 'react';
import { Bus, Plus, X } from 'lucide-react';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import { toast } from '@/hooks/use-toast';
import {
  KIND_LABEL,
  cleanFlightNumber,
  formatIsoDate,
  isIsoDate,
  paxStartFlight,
  setPaxFlight,
  type AirportService,
  type PaxFlightEntry,
} from '@/lib/booking-additional';
import { DateField, FlightFields } from './FlightFields';
import { AirportServicePicker } from './AirportServicePicker';
import type { TransferAddition } from './PaxTransportStays';

// ─────────────────────────────────────────────────────────────────────────────
// "Custom transport" — an airport transfer added from the card of ONE pax.
//
//   Kind (airport arrival / airport departure) · transport service · date · this pax's flight
//
// It is the transport twin of "Custom pre / post night". Adding puts an ordinary transfer on the "To be added" list with
// THIS pax on it (nobody else is). When the SAME transfer (same kind, date and service) is already on the list, this pax
// is put on it instead, so two pax who enter the same date and service end up on one transfer, each with their own
// flight. Add as many as you need.
// ─────────────────────────────────────────────────────────────────────────────

type TransferKindOption = 'airport_arrival' | 'airport_departure';

/** What the modal needs to make a new transfer out of the form. */
export interface CustomTransferSpec {
  kind: TransferKindOption;
  date: string;
  service: AirportService;
  /** The flight of the pax who made it (they are the only one on the new transfer). */
  paxId: string;
  flight: PaxFlightEntry;
}

const paxLabel = (p: BookingPaxDetail) => (p.paxName?.trim() ? `${p.paxName.trim()} (Pax ${p.label})` : `Pax ${p.label}`);

export function PaxCustomTransport<T extends TransferAddition>({
  defaultKind = 'airport_arrival',
  lockKind = false,
  alwaysOpen = false,
  pax,
  transfers,
  daysLeft,
  disabled,
  onCreate,
  onUpdate,
}: {
  /** The kind the form starts with (the kind the user is working on). */
  defaultKind?: TransferKindOption;
  /** The kind cannot be switched (airport arrival opened from the Transport step shows only arrival fields). */
  lockKind?: boolean;
  /** The form is always open (no "Custom transport" button, no Cancel) and clears itself after each add. */
  alwaysOpen?: boolean;
  pax: BookingPaxDetail;
  /** Every transfer already on the "To be added" list. */
  transfers: T[];
  /** How many more days the list can take. */
  daysLeft: number;
  disabled: boolean;
  onCreate: (spec: CustomTransferSpec) => void;
  onUpdate: (next: T) => void;
}) {
  const [open, setOpen] = useState(alwaysOpen);
  const [kind, setKind] = useState<TransferKindOption>(defaultKind);
  const [date, setDate] = useState('');
  const [service, setService] = useState<AirportService | null>(null);
  // null = not touched yet: the flight starts with the flight this pax already has saved, else the transfer's date.
  const [flightEdit, setFlightEdit] = useState<PaxFlightEntry | null>(null);

  const label = KIND_LABEL[kind].toLowerCase();
  const dateOk = isIsoDate(date);

  // The same transfer, when another pax (or an earlier add) already has it on the list.
  const match = dateOk && service ? transfers.find((t) => t.kind === kind && t.date === date && t.service?.id === service.id) : undefined;
  // The flight has no date of its own: it is the date of the transfer.
  const flight: PaxFlightEntry = { ...(flightEdit ?? match?.paxFlights?.[pax.id] ?? paxStartFlight(pax, kind, date)), date };

  const reason = !service ? 'Choose a transport service' : !dateOk ? 'Choose a date first' : !match && daysLeft < 1 ? 'No more days can be added' : null;

  const close = () => {
    setOpen(alwaysOpen);
    setDate('');
    setService(null);
    setFlightEdit(null);
  };

  const add = () => {
    if (reason || disabled || !service) return;
    const entry: PaxFlightEntry = { ...flight, date, number: cleanFlightNumber(flight.number), included: true };
    if (match) onUpdate({ ...match, paxFlights: setPaxFlight(match.paxFlights, pax.id, entry) });
    else onCreate({ kind, date, service, paxId: pax.id, flight: entry });
    toast({
      title: match ? `${paxLabel(pax)} added to a ${label} that was already on the list` : `${KIND_LABEL[kind]} added for ${paxLabel(pax)}`,
      description: `${formatIsoDate(date)} · ${service.name}`,
    });
    close();
  };

  if (!open && !alwaysOpen) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Bus className="h-3 w-3" />
        <Plus className="h-3 w-3" />
        Custom transport
      </button>
    );
  }

  const idBase = `custom-transport-${pax.id}`;

  return (
    <div className="space-y-3 rounded-xl border border-slate-300 bg-slate-50/60 px-3 py-3" role="group" aria-label={`Custom transport for ${paxLabel(pax)}`}>
      <div className="flex items-center gap-2">
        <Bus className="h-3.5 w-3.5 text-slate-500" />
        <p className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800">{alwaysOpen ? `${KIND_LABEL[kind]} for ${paxLabel(pax)}` : `Custom transport for ${paxLabel(pax)}`}</p>
        {!alwaysOpen && (
          <button type="button" onClick={close} aria-label="Cancel custom transport" className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {!lockKind && (
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label="Airport arrival or airport departure">
        {(['airport_arrival', 'airport_departure'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            disabled={disabled}
            onClick={() => {
              setKind(k);
              setService(null); // each kind has its own transport services
              setFlightEdit(null);
            }}
            className={`rounded-md px-3 py-1 text-[11px] font-semibold transition-colors ${kind === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      )}

      <div className="space-y-1">
        <p className="text-[11px] font-medium text-slate-600">Transport service</p>
        <AirportServicePicker kind={kind} value={service} disabled={disabled} onPick={setService} />
      </div>

      <div className="max-w-xs">
        <DateField id={`${idBase}-date`} label="Date" value={date} disabled={disabled} onChange={setDate} />
      </div>

      {match && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-800">
          This transfer is already on the list ({KIND_LABEL[match.kind]} · {formatIsoDate(match.date)} · {match.service?.name}). {paxLabel(pax)} joins it with the flight below.
        </p>
      )}

      <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Flight of {paxLabel(pax)}</p>
        <FlightFields idPrefix={idBase} flight={flight} disabled={disabled} hideDate onChange={(f) => setFlightEdit({ ...flight, number: f.number, date, time: f.time })} />
        <p className="text-[11px] text-slate-400">The flight can be left empty and added later.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {reason && <span className="text-[11px] text-amber-700">{reason}</span>}
        {!alwaysOpen && (
          <button
            type="button"
            onClick={close}
            className="ml-auto rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={!!reason || disabled}
          title={reason ?? undefined}
          onClick={add}
          className={`${alwaysOpen ? 'ml-auto ' : ''}flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400`}
        >
          <Plus className="h-3.5 w-3.5" />
          {match ? `Put ${paxLabel(pax)} on this transfer` : `Add ${label}`}
        </button>
      </div>
    </div>
  );
}