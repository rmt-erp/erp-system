// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers for the "Amendment Logs" of a booking.
//
// Every amendment is stored as an immutable revision with a full snapshot of the booking right after it was
// applied. The log of an amendment is simply: snapshot of the PREVIOUS revision (before) vs snapshot of THIS
// revision (after), turned into readable before → after rows.
//
// No Nest / TypeORM imports on purpose, so this stays unit-testable in isolation.
// ─────────────────────────────────────────────────────────────────────────────

import { REVISION_DAY_SELECTION_KEYS, daysEqual } from './booking-revision.util';

export type AmendmentLogArea = 'itinerary' | 'dates' | 'pax' | 'pricing' | 'other';

/** One row of the log: what it is, what it was, what it is now. `null` = nothing (added / removed). */
export interface AmendmentLogChange {
  label: string;
  before: string | null;
  after: string | null;
}

/** A set of rows under one heading, e.g. "Day 2" or "Traveller: Ram Sharma". */
export interface AmendmentLogGroup {
  title: string;
  changes: AmendmentLogChange[];
}

export interface AmendmentLogSection {
  area: AmendmentLogArea;
  title: string;
  groups: AmendmentLogGroup[];
}

export interface AmendmentLogEntry {
  id: string;
  revisionNumber: number;
  /** The version this amendment was made on top of. */
  previousRevisionNumber: number | null;
  createdAt: string;
  createdByName: string | null;
  reason: string | null;
  /** "Itinerary updated", "Pax details and travel dates updated" … */
  headline: string;
  sections: AmendmentLogSection[];
}

/** The slice of a stored revision this util reads. */
export interface RevisionLike {
  id: string;
  revisionNumber: number;
  kind: 'original' | 'amendment';
  scope: string | null;
  changes: any;
  reason: string | null;
  createdByName: string | null;
  createdAt: Date | string;
  snapshot: any;
}

export const AREA_LABEL: Record<AmendmentLogArea, string> = {
  itinerary: 'Itinerary',
  dates: 'Travel dates',
  pax: 'Pax details',
  pricing: 'Pricing',
  other: 'Booking details',
};

export const AREA_ORDER: AmendmentLogArea[] = ['itinerary', 'dates', 'pax', 'pricing', 'other'];

const KEY_LABEL: Record<string, string> = {
  hotelSelections: 'Hotel',
  transportSelections: 'Transport',
  airlineSelections: 'Flight',
  guideSelections: 'Guide',
  permitSelections: 'Permit',
  activitySelections: 'Activity',
  activitySupplierSelections: 'Activity supplier',
};

const NAME_KEYS = [
  'hotelName', 'vendorName', 'supplierName', 'activityName', 'name', 'title',
  'vehicleTypeName', 'airlineName', 'guideName', 'permitName', 'label', 'refName',
];

const MAX_CHANGES_PER_ITEM = 12;

// ── Small helpers ───────────────────────────────────────────────────────────

export const clip = (s: unknown, n = 160): string => {
  const t = String(s ?? '').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** Primitive → display string, or null for "empty". */
export function fmt(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  const s = clip(v);
  return s === '' ? null : s;
}

function labelOf(item: any): string {
  for (const k of NAME_KEYS) {
    const v = item?.[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return 'item';
}

/** Keys that are plumbing, not something a person would recognise as a detail of the booking. */
const SKIP_KEY = /^(_.*|id|.*Id|.*_id|createdAt|updatedAt|selectionData|raw|images?|imageUrl|photos?|photoUrl|thumbnail.*)$/;
/**
 * The log is visible to every user of the booking, so vendor cost / margin plumbing inside an item is never
 * printed. (The selling price of the booking is shown in the Pricing section, same as the Invoice tab.)
 */
const PRIVATE_KEY = /(cost|margin|markup|commission|netrate|net_rate|vendorrate|buyingrate)/i;

function humanize(seg: string): string {
  if (/^\d+$/.test(seg)) return `#${Number(seg) + 1}`;
  const spaced = seg.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/** Flattens an object into `path → primitive`. Arrays are walked by index; depth and size are bounded. */
function flatten(value: any, path: string[], out: Map<string, string | null>, depth = 0): void {
  if (value === null || value === undefined || typeof value !== 'object') {
    out.set(path.join('.'), fmt(value));
    return;
  }
  if (depth >= 4) return;
  if (Array.isArray(value)) {
    value.slice(0, 40).forEach((v, i) => flatten(v, [...path, String(i)], out, depth + 1));
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    if (SKIP_KEY.test(k) || PRIVATE_KEY.test(k) || v === undefined) continue;
    flatten(v, [...path, k], out, depth + 1);
  }
}

/** Field-by-field before → after of two versions of the same object. Only fields that really differ. */
export function objectChanges(before: any, after: any, prefix = ''): AmendmentLogChange[] {
  const b = new Map<string, string | null>();
  const a = new Map<string, string | null>();
  flatten(before ?? {}, [], b);
  flatten(after ?? {}, [], a);
  const paths = new Set<string>([...b.keys(), ...a.keys()]);
  const rows: AmendmentLogChange[] = [];
  for (const p of paths) {
    if (!p) continue;
    const bv = b.get(p) ?? null;
    const av = a.get(p) ?? null;
    if (bv === av) continue;
    const name = p.split('.').map(humanize).join(' › ');
    rows.push({ label: prefix ? `${prefix} · ${name}` : name, before: bv, after: av });
  }
  if (rows.length > MAX_CHANGES_PER_ITEM) {
    const extra = rows.length - MAX_CHANGES_PER_ITEM;
    const kept = rows.slice(0, MAX_CHANGES_PER_ITEM);
    kept.push({ label: prefix ? `${prefix} · …` : '…', before: null, after: `+${extra} more change${extra === 1 ? '' : 's'}` });
    return kept;
  }
  return rows;
}

// ── Itinerary ───────────────────────────────────────────────────────────────

/** Pairs the items of two lists by name (in order for duplicates): matched pairs, plus what was added / removed. */
export function pairByLabel(before: any[], after: any[], labeler: (x: any) => string) {
  const pool = new Map<string, any[]>();
  for (const b of before) {
    const l = labeler(b);
    pool.set(l, [...(pool.get(l) ?? []), b]);
  }
  const pairs: { label: string; before: any; after: any }[] = [];
  const added: { label: string; item: any }[] = [];
  for (const a of after) {
    const l = labeler(a);
    const list = pool.get(l);
    if (list && list.length) pairs.push({ label: l, before: list.shift(), after: a });
    else added.push({ label: l, item: a });
  }
  const removed: { label: string; item: any }[] = [];
  for (const [l, list] of pool) for (const item of list) removed.push({ label: l, item });
  return { pairs, added, removed };
}

export function dayChanges(before: any, after: any): AmendmentLogChange[] {
  const rows: AmendmentLogChange[] = [];

  if ((before?.title ?? '') !== (after?.title ?? '')) {
    rows.push({ label: 'Day title', before: fmt(before?.title), after: fmt(after?.title) });
  }
  if ((before?.notes ?? '') !== (after?.notes ?? '')) {
    rows.push({ label: 'Notes', before: fmt(before?.notes), after: fmt(after?.notes) });
  }

  // Program items of the day.
  const prog = pairByLabel(
    Array.isArray(before?.activities) ? before.activities : [],
    Array.isArray(after?.activities) ? after.activities : [],
    (x) => (typeof x?.title === 'string' && x.title.trim() ? x.title.trim() : 'Program item'),
  );
  prog.added.forEach((x) => rows.push({ label: 'Program item added', before: null, after: clip(x.label) }));
  prog.removed.forEach((x) => rows.push({ label: 'Program item removed', before: clip(x.label), after: null }));
  for (const p of prog.pairs) {
    if (!daysEqual(p.before, p.after)) rows.push(...objectChanges(p.before, p.after, `Program · ${clip(p.label, 50)}`));
  }

  // Hotels, transport, flights, guides, permits, activities, activity suppliers.
  for (const key of REVISION_DAY_SELECTION_KEYS) {
    const noun = KEY_LABEL[key];
    const sel = pairByLabel(
      Array.isArray(before?.[key]) ? before[key] : [],
      Array.isArray(after?.[key]) ? after[key] : [],
      labelOf,
    );
    sel.added.forEach((x) => rows.push({ label: `${noun} added`, before: null, after: clip(x.label) }));
    sel.removed.forEach((x) => rows.push({ label: `${noun} removed`, before: clip(x.label), after: null }));
    for (const p of sel.pairs) {
      if (daysEqual(p.before, p.after)) continue;
      const detail = objectChanges(p.before, p.after, `${noun} · ${clip(p.label, 50)}`);
      // Changed only in fields we deliberately do not print (ids, costs …): still say the item was edited.
      rows.push(...(detail.length ? detail : [{ label: `${noun} · ${clip(p.label, 50)}`, before: null, after: 'Details edited' }]));
    }
  }

  if (rows.length === 0 && !daysEqual(before, after)) {
    rows.push({ label: 'Day details', before: null, after: 'Edited' });
  }
  return rows;
}

function itinerarySection(prev: any, cur: any, changedDayNumbers: number[]): AmendmentLogSection | null {
  const beforeDays: any[] = Array.isArray(prev?.itinerarySnapshot) ? prev.itinerarySnapshot : [];
  const afterDays: any[] = Array.isArray(cur?.itinerarySnapshot) ? cur.itinerarySnapshot : [];
  const groups: AmendmentLogGroup[] = [];

  for (const n of changedDayNumbers) {
    const b = beforeDays.find((d) => Number(d?.dayNumber) === n);
    const a = afterDays.find((d) => Number(d?.dayNumber) === n);
    if (!b && !a) continue;
    const changes = dayChanges(b, a);
    if (changes.length) groups.push({ title: `Day ${n}`, changes });
  }
  return groups.length ? { area: 'itinerary', title: AREA_LABEL.itinerary, groups } : null;
}

// ── Trip details: dates, pax size, travellers ───────────────────────────────

const PAX_FIELDS: { key: string; label: string }[] = [
  { key: 'paxName', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'nationality', label: 'Nationality' },
  { key: 'gender', label: 'Gender' },
  { key: 'dob', label: 'Date of birth' },
  { key: 'passportNo', label: 'Passport no.' },
  { key: 'passportExpiry', label: 'Passport expiry' },
  { key: 'dietaryRestriction', label: 'Dietary restriction' },
  { key: 'maritalStatus', label: 'Marital status' },
  { key: 'flightDate', label: 'Arrival flight date' },
  { key: 'flightTime', label: 'Arrival flight time' },
  { key: 'flightNumber', label: 'Arrival flight number' },
  { key: 'departureFlightDate', label: 'Departure flight date' },
  { key: 'departureFlightTime', label: 'Departure flight time' },
  { key: 'departureFlightNumber', label: 'Departure flight number' },
  { key: 'roomTypeName', label: 'Room type' },
];

const nightText = (n: any): string | null =>
  n && n.stay ? `Stays${n.roomNo ? ` (room ${n.roomNo})` : ''}${n.roomTypeName ? ` · ${n.roomTypeName}` : ''}` : n ? 'Not staying' : null;

const flightsText = (v: any): string | null =>
  Array.isArray(v) && v.length ? `${v.length} flight${v.length === 1 ? '' : 's'}` : null;

const paxTitle = (p: any) => (typeof p?.paxName === 'string' && p.paxName.trim() ? p.paxName.trim() : `Pax ${p?.label ?? ''}`.trim());

export function travellerGroups(prev: any, cur: any): AmendmentLogGroup[] {
  const before: any[] = Array.isArray(prev?.paxDetails) ? prev.paxDetails : [];
  const after: any[] = Array.isArray(cur?.paxDetails) ? cur.paxDetails : [];
  const byId = new Map(before.map((p) => [p?.id, p]));
  const groups: AmendmentLogGroup[] = [];

  for (const p of after) {
    const old = byId.get(p?.id);
    if (!old) {
      groups.push({ title: `Traveller added: ${paxTitle(p)}`, changes: [{ label: 'Traveller', before: null, after: paxTitle(p) }] });
      continue;
    }
    const rows: AmendmentLogChange[] = [];
    for (const f of PAX_FIELDS) {
      const bv = fmt(old?.[f.key]);
      const av = fmt(p?.[f.key]);
      if (bv !== av) rows.push({ label: f.label, before: bv, after: av });
    }
    const flB = flightsText(old?.assignedFlights);
    const flA = flightsText(p?.assignedFlights);
    if (flB !== flA) rows.push({ label: 'Itinerary flights assigned', before: flB, after: flA });
    const preB = nightText(old?.preNight);
    const preA = nightText(p?.preNight);
    if (preB !== preA) rows.push({ label: 'Pre-night', before: preB, after: preA });
    const postB = nightText(old?.postNight);
    const postA = nightText(p?.postNight);
    if (postB !== postA) rows.push({ label: 'Post-night', before: postB, after: postA });
    if (rows.length) groups.push({ title: `Traveller: ${paxTitle(p)}`, changes: rows });
  }
  const keep = new Set(after.map((p) => p?.id));
  for (const p of before) {
    if (!keep.has(p?.id)) {
      groups.push({ title: `Traveller removed: ${paxTitle(p)}`, changes: [{ label: 'Traveller', before: paxTitle(p), after: null }] });
    }
  }
  return groups;
}

interface TripLine {
  field: string;
  label: string;
  oldValue: string | number | null;
  newValue: string | number | null;
}

function tripSections(prev: any, cur: any, trip: TripLine[]): AmendmentLogSection[] {
  const asChange = (t: TripLine): AmendmentLogChange => ({ label: t.label, before: fmt(t.oldValue), after: fmt(t.newValue) });
  const dateRows = trip.filter((t) => t.field === 'departureDate' || t.field === 'returnDate').map(asChange);
  const sizeRows = trip.filter((t) => ['adultsCount', 'childrenCount', 'infantsCount', 'paxSize'].includes(t.field)).map(asChange);
  const roomRows = trip.filter((t) => t.field === 'roomAssignments').map(asChange);
  const otherRows = trip
    .filter((t) => !['departureDate', 'returnDate', 'adultsCount', 'childrenCount', 'infantsCount', 'paxSize', 'roomAssignments', 'paxAdded', 'paxRemoved', 'paxEdited'].includes(t.field))
    .map(asChange);

  const out: AmendmentLogSection[] = [];
  if (dateRows.length) out.push({ area: 'dates', title: AREA_LABEL.dates, groups: [{ title: 'Departure / return', changes: dateRows }] });

  const paxGroups: AmendmentLogGroup[] = [];
  if (sizeRows.length) paxGroups.push({ title: 'Group size', changes: sizeRows });
  if (prev && cur) {
    paxGroups.push(...travellerGroups(prev, cur));
  } else {
    // No snapshot to compare (very old version): fall back to the one-line summaries that were stored.
    const lines = trip.filter((t) => ['paxAdded', 'paxRemoved', 'paxEdited'].includes(t.field)).map(asChange);
    if (lines.length) paxGroups.push({ title: 'Travellers', changes: lines });
  }
  if (roomRows.length) paxGroups.push({ title: 'Rooms', changes: roomRows });
  if (paxGroups.length) out.push({ area: 'pax', title: AREA_LABEL.pax, groups: paxGroups });

  if (otherRows.length) out.push({ area: 'other', title: AREA_LABEL.other, groups: [{ title: 'Booking', changes: otherRows }] });
  return out;
}

// ── Pricing ─────────────────────────────────────────────────────────────────

export const money = (n: unknown, currency?: string) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return null;
  return `${currency ? `${currency} ` : ''}${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
};

function pricingSection(prev: any, cur: any, costing: any): AmendmentLogSection | null {
  if (!costing?.changed) return null;
  const groups: AmendmentLogGroup[] = [];

  const totals: AmendmentLogChange[] = [];
  const oldBy = costing.oldTotalsByCurrency ?? {};
  const newBy = costing.newTotalsByCurrency ?? {};
  const currencies = new Set<string>([...Object.keys(oldBy), ...Object.keys(newBy)]);
  if (currencies.size) {
    for (const c of currencies) {
      if (Number(oldBy[c] ?? 0) !== Number(newBy[c] ?? 0)) {
        totals.push({ label: `Total (${c})`, before: money(oldBy[c] ?? 0, c), after: money(newBy[c] ?? 0, c) });
      }
    }
  }
  if (!totals.length && Number(costing.oldTotal) !== Number(costing.newTotal)) {
    totals.push({ label: 'Total', before: money(costing.oldTotal, costing.currency), after: money(costing.newTotal, costing.currency) });
  }
  if (totals.length) groups.push({ title: 'Totals', changes: totals });

  // Line by line, from the two snapshots.
  const lines = (s: any): any[] => (Array.isArray(s?.costing?.lines) ? s.costing.lines : []);
  const key = (l: any) => `${l?.category ?? ''} · ${l?.dayNumber ? `Day ${l.dayNumber} · ` : ''}${clip(l?.label, 70)}`;
  if (prev || cur) {
    const pairs = pairByLabel(lines(prev), lines(cur), key);
    const rows: AmendmentLogChange[] = [];
    const show = (l: any) => `${money(l?.total, l?.currency) ?? '—'} (${money(l?.unitPrice) ?? '—'} × ${l?.quantity ?? '—'})`;
    pairs.added.forEach((x) => rows.push({ label: `Line added · ${x.label}`, before: null, after: show(x.item) }));
    pairs.removed.forEach((x) => rows.push({ label: `Line removed · ${x.label}`, before: show(x.item), after: null }));
    for (const p of pairs.pairs) {
      if (Number(p.before?.total) !== Number(p.after?.total) || Number(p.before?.unitPrice) !== Number(p.after?.unitPrice) || Number(p.before?.quantity) !== Number(p.after?.quantity)) {
        rows.push({ label: p.label, before: show(p.before), after: show(p.after) });
      }
    }
    if (rows.length) groups.push({ title: 'Invoice lines', changes: rows.slice(0, 40) });
  }
  return groups.length ? { area: 'pricing', title: AREA_LABEL.pricing, groups } : null;
}

// ── Additional booking: pre night, post night, airport arrival / departure ──

const ADDITIONAL_LABEL: Record<string, string> = {
  pre_night: 'Pre night',
  post_night: 'Post night',
  airport_arrival: 'Airport arrival',
  airport_departure: 'Airport departure',
};

/**
 * The days an "additional booking" added. They are listed from the stored `changes.additional`, NOT by comparing
 * day numbers between the two snapshots: adding a day in front renumbers the days after it, so the same number
 * can mean a different day before and after.
 */
function additionalSection(cur: any, added: any[]): AmendmentLogSection | null {
  const afterDays: any[] = Array.isArray(cur?.itinerarySnapshot) ? cur.itinerarySnapshot : [];
  const groups: AmendmentLogGroup[] = [];
  for (const a of added) {
    const n = Number(a?.dayNumber);
    const day = afterDays.find((d) => Number(d?.dayNumber) === n);
    const kind = ADDITIONAL_LABEL[String(a?.kind)] ?? 'Day';
    const rows = day ? dayChanges(undefined, day).filter((r) => r.label !== 'Day title') : [];
    groups.push({
      title: `Day ${n} · ${kind}`,
      changes: [{ label: `${kind} added`, before: null, after: fmt(a?.title) ?? kind }, ...rows],
    });
  }
  return groups.length ? { area: 'itinerary', title: AREA_LABEL.itinerary, groups } : null;
}

/** Departure / return date before → after, from the two snapshots. */
function datesSection(prev: any, cur: any): AmendmentLogSection | null {
  const rows: AmendmentLogChange[] = [];
  const pick = (s: any, k: string) => (s?.[k] ? String(s[k]).slice(0, 10) : null);
  for (const [key, label] of [['departureDate', 'Departure date'], ['returnDate', 'Return date']] as const) {
    const b = pick(prev, key);
    const a = pick(cur, key);
    if (b !== a) rows.push({ label, before: b, after: a });
  }
  return rows.length ? { area: 'dates', title: AREA_LABEL.dates, groups: [{ title: 'Travel dates', changes: rows }] } : null;
}

// ── Public entry point ──────────────────────────────────────────────────────

export function headlineFor(areas: AmendmentLogArea[]): string {
  const names = AREA_ORDER.filter((a) => areas.includes(a)).map((a) => AREA_LABEL[a]);
  if (names.length === 0) return 'Booking updated';
  if (names.length === 1) return `${names[0]} updated`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1].toLowerCase()} updated`;
}

/**
 * The log entry of one amendment. `prev` is the revision right before it (null only if it is missing, in which
 * case the stored summary lines are used instead of a snapshot comparison).
 */
export function buildAmendmentLog(rev: RevisionLike, prev: RevisionLike | null): AmendmentLogEntry {
  const changes = rev.changes ?? {};
  const prevSnap = prev?.snapshot ?? null;
  const curSnap = rev.snapshot ?? null;
  const sections: AmendmentLogSection[] = [];

  // Itinerary — a trip-details amendment also moves hotel dates inside the itinerary; those show as "Travel dates".
  if (rev.scope === 'additional') {
    if (Array.isArray(changes.additional) && changes.additional.length) {
      const a = additionalSection(curSnap, changes.additional);
      if (a) sections.push(a);
    }
    const d = datesSection(prevSnap, curSnap);
    if (d) sections.push(d);
  } else if (rev.scope !== 'trip') {
    const dayNumbers: number[] = (Array.isArray(changes.days) ? changes.days : [])
      .map((d: any) => Number(d?.dayNumber))
      .filter((n: number) => Number.isInteger(n))
      .sort((a: number, b: number) => a - b);
    if (prevSnap && curSnap) {
      const s = itinerarySection(prevSnap, curSnap, dayNumbers);
      if (s) sections.push(s);
    } else if (dayNumbers.length) {
      sections.push({
        area: 'itinerary',
        title: AREA_LABEL.itinerary,
        groups: (changes.days as any[]).map((d) => ({
          title: `Day ${d.dayNumber}`,
          changes: (d.lines ?? []).map((line: string) => ({ label: line, before: null, after: null })),
        })),
      });
    }
  }

  if (Array.isArray(changes.trip) && changes.trip.length) {
    sections.push(...tripSections(prevSnap, curSnap, changes.trip as TripLine[]));
  }

  const pricing = pricingSection(prevSnap, curSnap, changes.costing);
  if (pricing) sections.push(pricing);

  sections.sort((a, b) => AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area));

  return {
    id: rev.id,
    revisionNumber: rev.revisionNumber,
    previousRevisionNumber: prev ? prev.revisionNumber : null,
    createdAt: rev.createdAt instanceof Date ? rev.createdAt.toISOString() : String(rev.createdAt),
    createdByName: rev.createdByName ?? null,
    reason: rev.reason ?? null,
    headline: headlineFor(sections.map((s) => s.area)),
    sections,
  };
}