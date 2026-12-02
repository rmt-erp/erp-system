'use client';

import React, { useState } from 'react';
import { Check, PlaneLanding, PlaneTakeoff, Pencil, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import {
  KIND_LABEL,
  buildPaxFlightList,
  flightText,
  formatIsoDate,
  groupPaxByFlight,
  isIsoDate,
  type AirportService,
  type ExistingTransfer,
} from '@/lib/booking-additional';
import { DateField } from './FlightFields';
import { AirportServicePicker } from './AirportServicePicker';

// ─────────────────────────────────────────────────────────────────────────────
// The airport arrivals / departures that are ALREADY in the booking, on the Airport arrival / Airport departure step.
// The same way saved pre / post nights work (see SavedNIghtsEditor.tsx):
//
//   Edit   → the date and the transport service. "Apply" does not touch the saved transfer: it puts a NEW version of
//            it on the "To be added" list (same pax, same flights) and marks the saved one "to be removed". Both are
//            saved together, in ONE version of the booking.
//   Delete → marks the transfer "to be removed". Undo brings it back. Nothing is saved until Save is pressed.
//
// Who takes a saved transfer, and on which flight, is changed in the pax cards (tick / untick, flight fields).
// The server refuses a removal when the transfer has a valid voucher, a confirmed transport line or a price on the
// invoice (it says which).
// ─────────────────────────────────────────────────────────────────────────────

/** What "Apply" hands back for one saved transfer. */
export interface SavedTransferEdit {
  date: string;
  service: AirportService;
}

const icon = (kind: ExistingTransfer['kind']) => (kind === 'airport_departure' ? <PlaneTakeoff className="h-3.5 w-3.5" /> : <PlaneLanding className="h-3.5 w-3.5" />);

const paxName = (pax: BookingPaxDetail[], id: string) => {
  const p = pax.find((x) => x.id === id);
  return p ? (p.paxName?.trim() ? `${p.paxName.trim()} (Pax ${p.label})` : `Pax ${p.label}`) : 'Pax';
};

/** The editor of ONE saved transfer. Starts from the transfer as saved; "Apply" hands the result to the modal. */
function SavedTransferEditPanel({
  transfer,
  disabled,
  onApply,
  onCancel,
}: {
  transfer: ExistingTransfer;
  disabled: boolean;
  onApply: (edit: SavedTransferEdit) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(transfer.date ?? '');
  const [service, setService] = useState<AirportService>(transfer.service);
  const changed = date !== (transfer.date ?? '') || service.id !== transfer.service.id;
  const reason = !isIsoDate(date) ? 'Choose a date first' : !service.id ? 'Choose a transport service' : !changed ? 'Nothing was changed yet' : null;

  return (
    <div className="space-y-3 rounded-lg border border-slate-300 bg-slate-50/60 px-3 py-3">
      <div className="max-w-xs">
        <DateField id={`saved-transfer-${transfer.dayNumber}-date`} label="Date of the transfer" value={date} disabled={disabled} onChange={setDate} />
      </div>
      <div className="space-y-1">
        <p className="text-[11px] font-medium text-slate-600">Transport service</p>
        <AirportServicePicker kind={transfer.kind} value={service} disabled={disabled} onPick={setService} />
      </div>
      <p className="text-[11px] text-slate-500">
        The pax on this transfer and their flights are kept. Nothing is saved until you press Save — the saved transfer is replaced by this one.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {reason && <span className="text-[11px] text-amber-700">{reason}</span>}
        <button
          type="button"
          onClick={onCancel}
          className="ml-auto rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={disabled || !!reason}
          title={reason ?? undefined}
          onClick={() => onApply({ date, service })}
          className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        >
          <Check className="h-3.5 w-3.5" />
          Apply changes
        </button>
      </div>
    </div>
  );
}

/**
 * "Already in this booking" for the Airport arrival / Airport departure step: every saved transfer of that kind, each
 * with Edit and Delete. A transfer that was edited shows as replaced (its new version waits in "To be added"); a
 * deleted one shows as "to be removed". Both can be undone until Save.
 */
export function SavedTransfersEditor({
  kind,
  transfers,
  pax,
  removed,
  replaced,
  disabled,
  onDelete,
  onRestore,
  onApply,
}: {
  kind: 'airport_arrival' | 'airport_departure';
  /** Every saved airport transfer of the booking (this component picks the ones of `kind`). */
  transfers: ExistingTransfer[];
  pax: BookingPaxDetail[];
  /** Day numbers marked "to be removed" (deleted, or replaced by an edited version). */
  removed: number[];
  /** Day numbers whose edited version is on the "To be added" list. */
  replaced: number[];
  disabled: boolean;
  onDelete: (dayNumber: number) => void;
  /** Undo a delete or an edit of this saved transfer. */
  onRestore: (dayNumber: number) => void;
  onApply: (transfer: ExistingTransfer, edit: SavedTransferEdit) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  // A deleted (or replaced) transfer leaves the list at once — it is no longer shown crossed out. It is removed from the
  // booking when Save is pressed; until then "Undo" is on the pax details window ("Saved transfers to be removed").
  const all = transfers.filter((t) => t.kind === kind);
  const list = all.filter((t) => !removed.includes(t.dayNumber));
  const label = KIND_LABEL[kind].toLowerCase();
  const paxIds = pax.map((p) => p.id);

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Already in this booking ({list.length})</p>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
          {all.length > 0 ? `Every saved ${label} was deleted. It is removed from the booking when you save.` : `No ${label} has been added to this booking yet.`}
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((t) => {
            const isRemoved = removed.includes(t.dayNumber);
            const isReplaced = replaced.includes(t.dayNumber);
            const dateKnown = isIsoDate(t.date);
            const title = dateKnown ? formatIsoDate(t.date) : 'Date not recorded';
            const open = editing === t.dayNumber && !isRemoved;
            const flights = groupPaxByFlight(buildPaxFlightList(t.paxFlights, paxIds));
            return (
              <li key={t.dayNumber} className={`rounded-xl border ${isRemoved ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-start gap-2.5 px-4 py-2.5">
                  <span className="mt-0.5 text-slate-400">{icon(t.kind)}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-medium ${isRemoved ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{title}</span>
                    <span className={`block truncate text-xs ${isRemoved ? 'text-slate-400 line-through' : 'text-slate-600'}`}>{t.service.name}</span>
                    {!isRemoved &&
                      flights.map((g) => (
                        <span key={`${g.flightNumber}|${g.flightDate}|${g.flightTime}`} className="block truncate text-[11px] text-slate-500">
                          {flightText(g)} — {g.paxIds.map((id) => paxName(pax, id)).join(', ')}
                        </span>
                      ))}
                    {!isRemoved && flights.length === 0 && <span className="block text-[11px] text-slate-400">No pax are on this transfer yet.</span>}
                    {isReplaced && <span className="block text-[11px] font-medium text-amber-700">Edited — the new version is in “To be added”. This saved transfer is replaced when you save.</span>}
                    {isRemoved && !isReplaced && <span className="block text-[11px] font-medium text-amber-700">Will be removed when you save.</span>}
                  </span>
                  {isRemoved ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onRestore(t.dayNumber)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Undo2 className="h-3 w-3" />
                      {isReplaced ? 'Undo edit' : 'Undo'}
                    </button>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={disabled || !dateKnown}
                        title={dateKnown ? undefined : 'This transfer has no recorded date, so it cannot be edited here — delete it and add it again'}
                        aria-expanded={open}
                        onClick={() => setEditing(open ? null : t.dayNumber)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {open ? <RotateCcw className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                        {open ? 'Close' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        aria-label={`Delete ${label} ${title}`}
                        onClick={() => {
                          setEditing(null);
                          onDelete(t.dayNumber);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </span>
                  )}
                </div>

                {open && (
                  <div className="border-t border-slate-100 px-4 py-3">
                    <SavedTransferEditPanel
                      transfer={t}
                      disabled={disabled}
                      onCancel={() => setEditing(null)}
                      onApply={(edit) => {
                        setEditing(null);
                        onApply(t, edit);
                      }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}