'use client';

import React from 'react';
import { Bus, Copy, PlaneLanding, PlaneTakeoff, X } from 'lucide-react';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import {
  applyFlightToAll,
  buildPaxFlightList,
  cleanFlightNumber,
  flightText,
  formatIsoDate,
  groupPaxByFlight,
  includedPaxIds,
  paxFlightOf,
  setPaxFlight,
  setPaxOnTransfer,
  stripFlightFields,
  transferLabel,
  type AdditionalKind,
  type ExistingTransfer,
  type PaxFlightEntry,
  type PaxFlights,
} from '@/lib/booking-additional';
import { FlightFields } from './FlightFields';

// ─────────────────────────────────────────────────────────────────────────────
// Airport arrival / departure, seen from the PAX (same card style as the pre / post night stays).
//
//   PaxTransportStays → the bottom of ONE pax card: every airport transfer — the ones ALREADY in the booking and the
//                       ones being added — with a tick for "this pax takes it" and, when ticked, this pax's own flight
//                       number, flight date and flight time. Nobody is ticked for the user. "Select all" / "Clear" tick
//                       or untick this pax on every transfer of a kind. A "Custom transport" form can sit below.
//   TransferOverview  → one compact card per transfer being added in the Additions list: who is on it, on which flight.
//   ExistingTransfersList → the same, read-only, for the transfers that are already in the booking.
//
// A transfer being added keeps its pax in `paxFlights` (the old transfer card did too, so the save is unchanged). A saved
// transfer is never edited in the browser: what was changed on it lives in `existingEdits` (day number → the transfer with
// its pax as edited) and is sent as `transferUpdates` (who takes it, which flight; the transfer itself does not change).
// ─────────────────────────────────────────────────────────────────────────────

/** The part of an addition these components need. The modal's own PendingAddition fits it. */
export interface TransferAddition {
  uid: string;
  kind: AdditionalKind;
  /** '' for an airport transfer (it has no date of its own: each pax enters their flight date); the chosen date for other transport. */
  date: string;
  /** True for "Other transport" (a transport service that is not an airport arrival / departure one): no flight is entered. */
  other?: boolean;
  service?: { id: string; name: string };
  paxFlights: PaxFlights;
}

export const isTransfer = (k: AdditionalKind): k is 'airport_arrival' | 'airport_departure' => k === 'airport_arrival' || k === 'airport_departure';

type TransferKind = 'airport_arrival' | 'airport_departure';

const paxLabel = (p: BookingPaxDetail) => (p.paxName?.trim() ? `${p.paxName.trim()} (Pax ${p.label})` : `Pax ${p.label}`);

const icon = (k: AdditionalKind, other?: boolean) =>
  other ? <Bus className="h-3.5 w-3.5" /> : k === 'airport_departure' ? <PlaneTakeoff className="h-3.5 w-3.5" /> : <PlaneLanding className="h-3.5 w-3.5" />;

const Pill = ({ children, tone = 'slate' }: { children: React.ReactNode; tone?: 'slate' | 'amber' }) => (
  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{children}</span>
);

// ── Transfers that are already in the booking, and what was changed on them ──

/** A saved transfer with its pax as edited so far. */
export interface EditableTransfer {
  dayNumber: number;
  kind: TransferKind;
  date: string | null;
  paxFlights: PaxFlights;
}

/** The transfer as saved, or as edited when the user ticked / unticked a pax or changed a flight on it. */
export const currentTransfer = (t: ExistingTransfer, edits?: Record<number, EditableTransfer>): EditableTransfer =>
  edits?.[t.dayNumber] ?? { dayNumber: t.dayNumber, kind: t.kind, date: t.date, paxFlights: t.paxFlights };

const listKey = (flights: PaxFlights, paxIds: string[]): string => JSON.stringify(buildPaxFlightList(flights, paxIds));

/** True when who takes the transfer, or any flight on it, differs from what is saved. */
export const transferIsChanged = (t: ExistingTransfer, edits: Record<number, EditableTransfer> | undefined, paxIds: string[]): boolean =>
  !!edits?.[t.dayNumber] && listKey(edits[t.dayNumber].paxFlights, paxIds) !== listKey(t.paxFlights, paxIds);

/** What is sent for one changed saved transfer: the day and EVERY pax on it after the change (empty = nobody). */
export interface TransferUpdatePayload {
  dayNumber: number;
  paxFlights: { paxId: string; flightNumber?: string; flightDate?: string; flightTime?: string }[];
}

/** The `transferUpdates` of the request: only the saved transfers whose pax or flights were changed. */
export function transferUpdatePayload(
  transfers: ExistingTransfer[],
  edits: Record<number, EditableTransfer>,
  paxIds: string[],
): TransferUpdatePayload[] {
  return transfers
    .filter((t) => transferIsChanged(t, edits, paxIds))
    // Other transport carries no flight, so only who takes it is sent.
    .map((t) => ({
      dayNumber: t.dayNumber,
      paxFlights: buildPaxFlightList(t.other ? stripFlightFields(edits[t.dayNumber].paxFlights) : edits[t.dayNumber].paxFlights, paxIds),
    }));
}

// ── One transfer, one pax ────────────────────────────────────────────────────

/** What a row needs, whether the transfer is being added or is already in the booking. */
interface RowModel {
  key: string;
  kind: TransferKind;
  /** yyyy-MM-dd, '' when unknown. */
  date: string;
  serviceName: string;
  flights: PaxFlights;
  saved: boolean;
  changed: boolean;
  /** Other transport: only the tick — no flight number / date / time and no "Use for all pax". */
  other?: boolean;
}

function TransferRow({
  model,
  pax,
  allPax,
  disabled,
  onChange,
}: {
  model: RowModel;
  pax: BookingPaxDetail;
  allPax: BookingPaxDetail[];
  disabled: boolean;
  onChange: (next: PaxFlights) => void;
}) {
  const ids = allPax.map((p) => p.id);
  const flights = model.flights;
  const entry = paxFlightOf(flights, pax.id, model.date);
  const title = model.serviceName || 'Transport';
  const patch = (next: Partial<PaxFlightEntry>) => onChange(setPaxFlight(flights, pax.id, { ...entry, ...next }));
  const others = includedPaxIds(flights, ids).filter((id) => id !== pax.id);
  const badge = model.saved ? model.changed ? <Pill tone="amber">Changed</Pill> : <Pill>In booking</Pill> : undefined;

  return (
    <div className={`rounded-lg border ${entry.included ? 'border-slate-300 bg-white' : 'border-slate-200 bg-slate-50/60'}`}>
      <div className="flex items-start gap-2 px-2.5 py-2">
        <input
          type="checkbox"
          checked={entry.included}
          disabled={disabled}
          aria-label={`Pax ${pax.label} takes ${title}`}
          onChange={(e) => onChange(setPaxOnTransfer(flights, pax, model.kind, model.date, e.target.checked))}
          className="mt-1 h-3.5 w-3.5 rounded border-slate-300"
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <span className="text-slate-400">{icon(model.kind, model.other)}</span>
            {title}
          </p>
          <p className="truncate text-[11px] text-slate-500">
            {transferLabel(model.kind, model.other)}
            {model.other && model.date ? ` · ${formatIsoDate(model.date)}` : ''}
            {entry.included ? '' : model.other ? ' · Not on this transport' : ' · Not on this transfer'}
          </p>
        </div>
        {badge}
        {entry.included && !model.other && others.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            title="Give every pax on this transfer this same flight number, date and time"
            onClick={() => onChange(applyFlightToAll(flights, ids, entry))}
            className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
          >
            <Copy className="h-3 w-3" />
            Use for all pax
          </button>
        )}
      </div>
      {entry.included && !model.other && (
        <div className="space-y-1.5 border-t border-slate-100 px-3 py-2.5">
          <FlightFields
            idPrefix={`${model.key}-${pax.id}`}
            flight={entry}
            disabled={disabled}
            onChange={(f) => patch({ number: f.number, date: f.date, time: f.time })}
          />
          {!cleanFlightNumber(entry.number) && <p className="text-[11px] text-amber-700">No flight number yet — you can still save and add it later.</p>}
        </div>
      )}
    </div>
  );
}

// ── The bottom of one pax card ───────────────────────────────────────────────

/**
 * The bottom of one pax card: every airport transfer — saved and new — each with a tick for whether this pax takes it,
 * and, when ticked, their flight. Nothing is ticked for the user. Nothing at all when there is no transfer and no
 * `customSlot`.
 */
export function PaxTransportStays<T extends TransferAddition>({
  pax,
  allPax,
  transfers,
  existing = [],
  existingEdits,
  onExistingChange,
  disabled,
  onChange,
  onlyKind,
  onlyOther = null,
  compact = false,
  customSlot,
}: {
  pax: BookingPaxDetail;
  allPax: BookingPaxDetail[];
  /** The transfers being added now. */
  transfers: T[];
  /** The transfers already in the booking — listed next to the new ones and editable (who takes them, which flight). */
  existing?: ExistingTransfer[];
  /** What was changed on the saved transfers so far (day number → the transfer as edited). */
  existingEdits?: Record<number, EditableTransfer>;
  /** A pax was ticked / unticked, or a flight was changed, on a saved transfer. */
  onExistingChange?: (next: EditableTransfer) => void;
  disabled: boolean;
  onChange: (next: T) => void;
  /** The kind the user came here to work on. When set, ONLY that kind is listed (saved and new). */
  onlyKind?: TransferKind | null;
  /** true = ONLY "Other transport" is listed, false = ONLY airport transfers, null/undefined = both. */
  onlyOther?: boolean | null;
  /** Opened straight from the Transport step: no "nothing yet" text, the form below is all there is. */
  compact?: boolean;
  /** The "Custom transport" form of this pax (see PaxCustomTransport.tsx). */
  customSlot?: React.ReactNode;
}) {
  const sameFamily = (t: { other?: boolean }) => (onlyOther === null ? true : !!t.other === onlyOther);
  const added = transfers.filter((t) => (onlyKind ? t.kind === onlyKind : true) && sameFamily(t));
  const saved = existing.filter((t) => (onlyKind ? t.kind === onlyKind : true) && sameFamily(t));
  if (added.length === 0 && saved.length === 0 && !customSlot) return null;

  const takes = (flights: PaxFlights, date: string) => paxFlightOf(flights, pax.id, date).included;
  const newSelected = added.filter((t) => takes(t.paxFlights, t.date)).length;

  const groups = (
    [
      { kind: 'airport_arrival', other: false, label: 'Airport arrival' },
      { kind: 'airport_departure', other: false, label: 'Airport departure' },
      { kind: 'airport_arrival', other: true, label: transferLabel('airport_arrival', true) },
      { kind: 'airport_departure', other: true, label: transferLabel('airport_departure', true) },
    ] as const
  )
    .filter((g) => (onlyKind ? g.kind === onlyKind : true) && (onlyOther === null ? true : g.other === onlyOther))
    .map((g) => ({
      ...g,
      added: added.filter((t) => t.kind === g.kind && !!t.other === g.other),
      before: saved.filter((t) => t.kind === g.kind && !!t.other === g.other),
    }))
    .filter((g) => g.added.length > 0 || g.before.length > 0);

  /** Ticks / unticks this pax on EVERY transfer of the group (saved and new), as the user asked — never on its own. */
  const setGroup = (g: (typeof groups)[number], on: boolean) => {
    for (const t of g.added) onChange({ ...t, paxFlights: setPaxOnTransfer(t.paxFlights, pax, g.kind, t.date, on) });
    for (const e of g.before) {
      const cur = currentTransfer(e, existingEdits);
      onExistingChange?.({ ...cur, paxFlights: setPaxOnTransfer(cur.paxFlights, pax, e.kind, e.date ?? '', on) });
    }
  };

  const paxIds = allPax.map((p) => p.id);

  return (
    <div className="space-y-2 border-t border-dashed border-slate-300 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        {onlyOther === true ? <Bus className="h-3 w-3 text-slate-500" /> : <PlaneLanding className="h-3 w-3 text-slate-500" />}
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {onlyOther === true
            ? 'Other transport'
            : groups.some((g) => g.other)
              ? 'Transport'
              : groups.length === 1
                ? `${groups[0].label} transport`
                : onlyKind
                  ? `${onlyKind === 'airport_arrival' ? 'Airport arrival' : 'Airport departure'} transport`
                  : 'Airport arrival & departure transport'}
        </p>
        {added.length > 0 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            {newSelected} of {added.length} new {added.length === 1 ? (onlyOther === true ? 'transport' : 'transfer') : onlyOther === true ? 'transports' : 'transfers'} selected
          </span>
        )}
      </div>
      {groups.length === 0 && !compact && (
        <p className="text-[11px] text-slate-400">
          {onlyOther === true
            ? 'There is no other transport in this booking and none is being added yet. Press Back to add one.'
            : `${
                onlyKind === 'airport_arrival'
                  ? 'There is no airport arrival in this booking and none is being added yet.'
                  : onlyKind === 'airport_departure'
                    ? 'There is no airport departure in this booking and none is being added yet.'
                    : 'No airport transfer is being added yet.'
              } Use the button below to add one for this pax.`}
        </p>
      )}
      {groups.map((g) => {
        // Earlier transfers first, then the new ones.
        const rows = [
          ...g.before.map((e) => {
            const cur = currentTransfer(e, existingEdits);
            return {
              date: e.date ?? '9999-12-31',
              order: 0,
              key: `e-${e.dayNumber}`,
              node: (
                <TransferRow
                  model={{
                    key: `saved-${e.dayNumber}`,
                    kind: e.kind,
                    date: e.date ?? '',
                    serviceName: e.service.name,
                    flights: cur.paxFlights,
                    saved: true,
                    changed: transferIsChanged(e, existingEdits, paxIds),
                    other: !!e.other,
                  }}
                  pax={pax}
                  allPax={allPax}
                  disabled={disabled}
                  onChange={(flights) => onExistingChange?.({ ...cur, paxFlights: flights })}
                />
              ),
            };
          }),
          ...g.added.map((t) => ({
            date: t.date,
            order: 1,
            key: t.uid,
            node: (
              <TransferRow
                model={{
                  key: t.uid,
                  kind: g.kind,
                  date: t.date,
                  serviceName: t.service?.name ?? '',
                  flights: t.paxFlights,
                  saved: false,
                  changed: false,
                  other: !!t.other,
                }}
                pax={pax}
                allPax={allPax}
                disabled={disabled}
                onChange={(flights) => onChange({ ...t, paxFlights: flights })}
              />
            ),
          })),
        ].sort((a, b) => a.order - b.order);

        const savedSelected = g.before.filter((e) => takes(currentTransfer(e, existingEdits).paxFlights, e.date ?? '')).length;
        const groupNew = g.added.filter((t) => takes(t.paxFlights, t.date)).length;
        const counts = [
          g.before.length > 0 ? `${savedSelected} of ${g.before.length} saved` : '',
          g.added.length > 0 ? `${groupNew} of ${g.added.length} new` : '',
        ].filter(Boolean);

        return (
          <div key={`${g.kind}-${g.other ? 'other' : 'airport'}`} className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold text-slate-700">
                {g.other ? g.label : `${g.label}s`}<span className="ml-1.5 font-normal text-slate-400">{counts.length > 0 ? `${counts.join(' · ')} selected` : ''}</span>
              </p>
              <span className="flex-1" />
              {rows.length > 1 && (
                <>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setGroup(g, true)}
                    className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setGroup(g, false)}
                    className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
                  >
                    Clear
                  </button>
                </>
              )}
            </div>
            {rows.map((r) => (
              <React.Fragment key={r.key}>{r.node}</React.Fragment>
            ))}
          </div>
        );
      })}
      {customSlot}
    </div>
  );
}

// ── The transfers as a whole (Additions list) ────────────────────────────────

/** Who is on a transfer and on which flight, as a compact list (shared by the new and the saved transfer cards). */
function FlightList({ flights, pax, plain = false }: { flights: PaxFlights; pax: BookingPaxDetail[]; plain?: boolean }) {
  const ids = pax.map((p) => p.id);
  const list = buildPaxFlightList(flights, ids);
  const nameOf = (id: string) => {
    const p = pax.find((x) => x.id === id);
    return p ? paxLabel(p) : id;
  };
  const on = new Set(list.map((e) => e.paxId));
  const off = pax.filter((p) => !on.has(p.id));
  return (
    <>
      {list.length === 0 ? (
        <p className="text-[11px] text-red-700">Nobody takes this {plain ? 'transport' : 'transfer'} yet. Tick it in a pax card above.</p>
      ) : plain ? (
        // Other transport carries no flight: just who takes it.
        <p className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-600">{list.map((e) => nameOf(e.paxId)).join(', ')}</p>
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
      {list.length > 0 && off.length > 0 && (
        <p className="text-[11px] text-slate-500">
          Not on this {plain ? 'transport' : 'transfer'}: {off.map(paxLabel).join(', ')}
        </p>
      )}
    </>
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
  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 px-4 py-3">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-slate-400">{icon(item.kind, item.other)}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{item.service?.name || transferLabel(item.kind, item.other)}</p>
          <p className="text-[11px] text-slate-500">
            {transferLabel(item.kind, item.other)}
            {item.other && item.date ? ` · ${formatIsoDate(item.date)}` : ''}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Remove ${transferLabel(item.kind, item.other)} ${item.service?.name ?? ''}`}
          onClick={() => onRemove(item.uid)}
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <FlightList flights={item.paxFlights} pax={pax} plain={!!item.other} />
    </div>
  );
}

/**
 * The transfers already in the booking, read-only, with who takes each one as it stands now (saved, or as changed in the
 * pax cards). A transfer that was changed says so; it is saved together with the additions.
 */
export function ExistingTransfersList({
  transfers,
  pax,
  edits,
}: {
  transfers: ExistingTransfer[];
  pax: BookingPaxDetail[];
  edits?: Record<number, EditableTransfer>;
}) {
  if (transfers.length === 0) return null;
  const paxIds = pax.map((p) => p.id);
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-slate-700">Already in this booking</p>
      {transfers.map((t) => {
        const cur = currentTransfer(t, edits);
        const changed = transferIsChanged(t, edits, paxIds);
        return (
          <div key={t.dayNumber} className="space-y-2.5 rounded-xl border border-slate-200 px-4 py-3">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 text-slate-400">{icon(t.kind, t.other)}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{t.service.name}</p>
                <p className="text-[11px] text-slate-500">
                  {transferLabel(t.kind, t.other)}
                  {t.other && t.date ? ` · ${formatIsoDate(t.date)}` : ''}
                </p>
              </div>
              {changed ? <Pill tone="amber">Changed — saved with the additions</Pill> : <Pill>In booking</Pill>}
            </div>
            <FlightList flights={cur.paxFlights} pax={pax} plain={!!t.other} />
          </div>
        );
      })}
    </div>
  );
}