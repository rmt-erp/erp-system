'use client';

import React, { useState } from 'react';
import { Bus, Check, PlaneLanding, PlaneTakeoff, Pencil, RotateCcw, Trash2, Loader2 } from 'lucide-react';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import {
  KIND_LABEL,
  buildPaxFlightList,
  flightText,
  formatIsoDate,
  groupPaxByFlight,
  transferLabel,
  type AirportService,
  type ExistingTransfer,
} from '@/lib/booking-additional';
import { AirportServicePicker } from './AirportServicePicker';

// ─────────────────────────────────────────────────────────────────────────────
// The airport arrivals / departures that are ALREADY in the booking, on the Airport arrival / Airport departure step.
// The same way saved pre / post nights work (see SavedNIghtsEditor.tsx):
//
//   Edit   → the transport service (a transfer has no date of its own). "Save changes" replaces the saved transfer by its edited version
//            (same pax, same flights) in the booking AT ONCE, as ONE version.
//   Delete → asks "Delete?" and then removes the transfer from the booking AT ONCE (one version).
//
// Who takes a saved transfer, and on which flight, is changed in the pax cards (tick / untick, flight fields).
// The server refuses a removal when the transfer has a valid voucher, a confirmed transport line or a price on the
// invoice (it says which).
// ─────────────────────────────────────────────────────────────────────────────

/** What "Apply" hands back for one saved transfer. */
export interface SavedTransferEdit {
  service: AirportService;
}

const icon = (kind: ExistingTransfer['kind'], other?: boolean) =>
  other ? <Bus className="h-3.5 w-3.5" /> : kind === 'airport_departure' ? <PlaneTakeoff className="h-3.5 w-3.5" /> : <PlaneLanding className="h-3.5 w-3.5" />;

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
  const [service, setService] = useState<AirportService>(transfer.service);
  const changed = service.id !== transfer.service.id;
  const reason = !service.id ? 'Choose a transport service' : !changed ? 'Nothing was changed yet' : null;

  return (
    <div className="space-y-3 rounded-lg border border-slate-300 bg-slate-50/60 px-3 py-3">
      <div className="space-y-1">
        <p className="text-[11px] font-medium text-slate-600">Transport service</p>
        <AirportServicePicker kind={transfer.kind} other={!!transfer.other} value={service} disabled={disabled} onPick={setService} />
      </div>
      <p className="text-[11px] text-slate-500">
        {transfer.other
          ? 'The pax on this transport are kept. “Save changes” replaces the saved transport in the booking right away.'
          : 'The pax on this transfer and their flights are kept. “Save changes” replaces the saved transfer in the booking right away.'}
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
          onClick={() => onApply({ service })}
          className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        >
          <Check className="h-3.5 w-3.5" />
          Save changes
        </button>
      </div>
    </div>
  );
}

/**
 * "Already in this booking" for the Airport arrival / Airport departure step: every saved transfer of that kind, each
 * with Edit and Delete. Both are saved at once (the modal sends them as soon as they are confirmed).
 */
export function SavedTransfersEditor({
  kind = 'airport_arrival',
  other = false,
  transfers,
  pax,
  disabled,
  onDelete,
  onApply,
}: {
  /** Airport steps: the kind of transfer listed. Ignored for "Other transport" (both placements are listed together). */
  kind?: 'airport_arrival' | 'airport_departure';
  /** True on the "Other transport" step: lists only the saved other transport; false lists only real airport transfers of `kind`. */
  other?: boolean;
  /** Every saved airport transfer of the booking (this component picks the ones of `kind`). */
  transfers: ExistingTransfer[];
  pax: BookingPaxDetail[];
  disabled: boolean;
  onDelete: (dayNumber: number) => void;
  onApply: (transfer: ExistingTransfer, edit: SavedTransferEdit) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const list = transfers.filter((t) => (other ? !!t.other : !t.other && t.kind === kind));
  const label = other ? 'other transport' : KIND_LABEL[kind].toLowerCase();
  const paxIds = pax.map((p) => p.id);

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Already in this booking ({list.length})</p>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
          {`No ${label} has been added to this booking yet.`}
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((t) => {
            const title = t.service.name;
            const open = editing === t.dayNumber;
            const asking = confirming === t.dayNumber;
            const flights = t.other ? [] : groupPaxByFlight(buildPaxFlightList(t.paxFlights, paxIds));
            // Other transport carries no flight: just who takes it.
            const otherPax = t.other ? buildPaxFlightList(t.paxFlights, paxIds).map((e) => paxName(pax, e.paxId)) : [];
            return (
              <li key={t.dayNumber} className="rounded-xl border border-slate-200 bg-white">
                <div className="flex items-start gap-2.5 px-4 py-2.5">
                  <span className="mt-0.5 text-slate-400">{icon(t.kind, t.other)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-800">{title}</span>
                    <span className="block truncate text-xs text-slate-600">
                      {transferLabel(t.kind, t.other)}
                      {t.other && t.date ? ` · ${formatIsoDate(t.date)}` : ''}
                    </span>
                    {flights.map((g) => (
                        <span key={`${g.flightNumber}|${g.flightDate}|${g.flightTime}`} className="block truncate text-[11px] text-slate-500">
                          {flightText(g)} — {g.paxIds.map((id) => paxName(pax, id)).join(', ')}
                        </span>
                      ))}
                    {t.other && otherPax.length > 0 && <span className="block truncate text-[11px] text-slate-500">{otherPax.join(', ')}</span>}
                    {t.other ? (
                      otherPax.length === 0 && <span className="block text-[11px] text-slate-400">No pax are on this transport yet.</span>
                    ) : (
                      flights.length === 0 && <span className="block text-[11px] text-slate-400">No pax are on this transfer yet.</span>
                    )}
                  </span>
                  {asking ? (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="text-xs font-medium text-red-700">Delete from the booking?</span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => setConfirming(null)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setConfirming(null);
                          onDelete(t.dayNumber);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {disabled && <Loader2 className="h-3 w-3 animate-spin" />}
                        Yes, delete
                      </button>
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={disabled}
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
                          setConfirming(t.dayNumber);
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