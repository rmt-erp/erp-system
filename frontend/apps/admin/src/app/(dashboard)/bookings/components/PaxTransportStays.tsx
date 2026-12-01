'use client';

import React from 'react';
import { Copy, PlaneLanding, PlaneTakeoff, X } from 'lucide-react';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import {
  KIND_LABEL,
  applyFlightToAll,
  buildPaxFlightList,
  cleanFlightNumber,
  flightText,
  formatIsoDate,
  groupPaxByFlight,
  includedPaxIds,
  paxFlightOf,
  setPaxFlight,
  type AdditionalKind,
  type PaxFlightEntry,
  type PaxFlights,
} from '@/lib/booking-additional';
import { FlightFields } from './FlightFields';

// ─────────────────────────────────────────────────────────────────────────────
// Airport arrival / departure, seen from the PAX (same card style as the pre / post night stays).
//
//   PaxTransportStays → the bottom of ONE pax card: every airport transfer being added, with a tick for "this pax
//                       takes it" and, when ticked, this pax's own flight number, flight date and flight time.
//   TransferOverview  → one compact card per transfer in the Additions list: who is on it, on which flight.
//
// They read and write the same `paxFlights` the old transfer card used, so the save is unchanged.
// ─────────────────────────────────────────────────────────────────────────────

/** The part of an addition these components need. The modal's own PendingAddition fits it. */
export interface TransferAddition {
  uid: string;
  kind: AdditionalKind;
  /** yyyy-MM-dd of the transfer. */
  date: string;
  service?: { id: string; name: string };
  paxFlights: PaxFlights;
}

export const isTransfer = (k: AdditionalKind): k is 'airport_arrival' | 'airport_departure' => k === 'airport_arrival' || k === 'airport_departure';

const paxLabel = (p: BookingPaxDetail) => (p.paxName?.trim() ? `${p.paxName.trim()} (Pax ${p.label})` : `Pax ${p.label}`);

const sortTransfers = <T extends TransferAddition>(list: T[]): T[] =>
  [...list].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'airport_arrival' ? -1 : 1;
    return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  });

const icon = (k: AdditionalKind) => (k === 'airport_departure' ? <PlaneTakeoff className="h-3.5 w-3.5" /> : <PlaneLanding className="h-3.5 w-3.5" />);

function TransferRow<T extends TransferAddition>({
  item,
  pax,
  allPax,
  disabled,
  onChange,
}: {
  item: T;
  pax: BookingPaxDetail;
  allPax: BookingPaxDetail[];
  disabled: boolean;
  onChange: (next: T) => void;
}) {
  const ids = allPax.map((p) => p.id);
  const flights = item.paxFlights;
  const entry = paxFlightOf(flights, pax.id, item.date);
  const title = `${KIND_LABEL[item.kind]} · ${formatIsoDate(item.date)}`;
  const patch = (next: Partial<PaxFlightEntry>) => onChange({ ...item, paxFlights: setPaxFlight(flights, pax.id, { ...entry, ...next }) });
  const others = includedPaxIds(flights, ids).filter((id) => id !== pax.id);

  return (
    <div className={`rounded-lg border ${entry.included ? 'border-slate-300 bg-white' : 'border-slate-200 bg-slate-50/60'}`}>
      <div className="flex items-start gap-2 px-2.5 py-2">
        <input
          type="checkbox"
          checked={entry.included}
          disabled={disabled}
          aria-label={`Pax ${pax.label} takes ${title}`}
          onChange={(e) => patch({ included: e.target.checked })}
          className="mt-1 h-3.5 w-3.5 rounded border-slate-300"
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <span className="text-slate-400">{icon(item.kind)}</span>
            {title}
          </p>
          <p className="truncate text-[11px] text-slate-500">
            {item.service?.name ?? 'Transport'}
            {entry.included ? '' : ' · Not on this transfer'}
          </p>
        </div>
        {entry.included && others.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            title="Give every pax on this transfer this same flight number, date and time"
            onClick={() => onChange({ ...item, paxFlights: applyFlightToAll(flights, ids, entry) })}
            className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
          >
            <Copy className="h-3 w-3" />
            Use for all pax
          </button>
        )}
      </div>
      {entry.included && (
        <div className="space-y-1.5 border-t border-slate-100 px-3 py-2.5">
          <FlightFields
            idPrefix={`${item.uid}-${pax.id}`}
            flight={entry}
            disabled={disabled}
            onChange={(f) => patch({ number: f.number, date: f.date, time: f.time })}
          />
          {!cleanFlightNumber(entry.number) && (
            <p className="text-[11px] text-amber-700">No flight number yet — you can still save and add it later.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** The bottom of one pax card: every airport transfer being added, with this pax's tick and flight. Nothing when none. */
export function PaxTransportStays<T extends TransferAddition>({
  pax,
  allPax,
  transfers,
  disabled,
  onChange,
}: {
  pax: BookingPaxDetail;
  allPax: BookingPaxDetail[];
  transfers: T[];
  disabled: boolean;
  onChange: (next: T) => void;
}) {
  if (transfers.length === 0) return null;
  const sorted = sortTransfers(transfers);
  const onCount = sorted.filter((t) => paxFlightOf(t.paxFlights, pax.id, t.date).included).length;
  return (
    <div className="space-y-2 border-t border-dashed border-slate-300 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <PlaneLanding className="h-3 w-3 text-slate-500" />
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Airport arrival &amp; departure</p>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
          {onCount} of {sorted.length} {sorted.length === 1 ? 'transfer' : 'transfers'}
        </span>
      </div>
      <div className="space-y-1.5">
        {sorted.map((t) => (
          <TransferRow key={t.uid} item={t} pax={pax} allPax={allPax} disabled={disabled} onChange={onChange} />
        ))}
      </div>
    </div>
  );
}

/** One transfer in the Additions list: who takes it and on which flight. Flights are entered in the pax cards. */
export function TransferOverview<T extends TransferAddition>({
  item,
  pax,
  disabled,
  onRemove,
}: {
  item: T;
  pax: BookingPaxDetail[];
  disabled: boolean;
  onRemove: (uid: string) => void;
}) {
  const ids = pax.map((p) => p.id);
  const list = buildPaxFlightList(item.paxFlights, ids);
  const nameOf = (id: string) => {
    const p = pax.find((x) => x.id === id);
    return p ? paxLabel(p) : id;
  };
  const on = new Set(list.map((e) => e.paxId));
  const off = pax.filter((p) => !on.has(p.id));
  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 px-4 py-3">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-slate-400">{icon(item.kind)}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{KIND_LABEL[item.kind]}</p>
          <p className="text-[11px] text-slate-500">
            {formatIsoDate(item.date)}
            {item.service ? ` · ${item.service.name}` : ''}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Remove ${KIND_LABEL[item.kind]} ${formatIsoDate(item.date)}`}
          onClick={() => onRemove(item.uid)}
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {list.length === 0 ? (
        <p className="text-[11px] text-red-700">Nobody takes this transfer yet. Tick it in a pax card above.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[11px]">
          {groupPaxByFlight(list).map((g) => (
            <li key={`${g.flightNumber}|${g.flightDate}|${g.flightTime}`} className="flex items-start gap-2 px-2.5 py-1.5">
              <span className="shrink-0 font-medium text-slate-800">{flightText(g)}</span>
              <span className="min-w-0 flex-1 text-slate-600">{g.paxIds.map(nameOf).join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && off.length > 0 && <p className="text-[11px] text-slate-500">Not on this transfer: {off.map(paxLabel).join(', ')}</p>}
    </div>
  );
}