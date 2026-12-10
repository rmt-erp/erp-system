// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers for the "Edit Logs" of a booking.
//
// Every save of the booking Edit page (PATCH bookings/:id) compares the booking right BEFORE the save with the
// booking right AFTER it and stores the differences as readable before → after rows (same shape as the
// Amendment Logs, so the booking page renders both the same way).
//
// No Nest / TypeORM imports on purpose, so this stays unit-testable in isolation.
// ─────────────────────────────────────────────────────────────────────────────

import { daysEqual } from './booking-revision.util';
import {
  AREA_LABEL,
  AREA_ORDER,
  AmendmentLogChange,
  AmendmentLogGroup,
  AmendmentLogSection,
  clip,
  dayChanges,
  fmt,
  headlineFor,
  money,
  pairByLabel,
  travellerGroups,
} from './booking-amendment-log.util';

/** The booking fields the Edit page can change, frozen at one moment. */
export interface BookingEditSnapshot {
  itinerarySnapshot: any[];
  packages: any[];
  itineraryTitle: string | null;
  destination: string | null;
  departureDate: string | null;
  returnDate: string | null;
  adultsCount: number | null;
  childrenCount: number | null;
  infantsCount: number | null;
  paxSize: number | null;
  paxDetails: any[];
  roomAssignments: any[];
  costing: any | null;
  currency: string | null;
  totalAmount: number | null;
  agentId: string | null;
  agentName: string | null;
  bookingFileName: string | null;
  bookingType: string | null;
  blockSingleRooms: number | null;
  blockDoubleTwinRooms: number | null;
  blockTourLeaderRooms: number | null;
  status: string | null;
}

const SNAPSHOT_KEYS: (keyof BookingEditSnapshot)[] = [
  'itinerarySnapshot', 'packages', 'itineraryTitle', 'destination', 'departureDate', 'returnDate',
  'adultsCount', 'childrenCount', 'infantsCount', 'paxSize', 'paxDetails', 'roomAssignments',
  'costing', 'currency', 'totalAmount', 'agentId', 'agentName', 'bookingFileName', 'bookingType',
  'blockSingleRooms', 'blockDoubleTwinRooms', 'blockTourLeaderRooms', 'status',
];

/**
 * A deep, detached copy of the editable fields of a booking. Taken BEFORE the save mutates the entity, so later
 * changes to the entity object never leak into the "before" side.
 */
export function editSnapshotOf(booking: any): BookingEditSnapshot {
  const picked: Record<string, unknown> = {};
  for (const k of SNAPSHOT_KEYS) picked[k] = booking?.[k] ?? null;
  return JSON.parse(JSON.stringify(picked)) as BookingEditSnapshot;
}

// ── Small helpers ───────────────────────────────────────────────────────────

const dateText = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  return String(v).slice(0, 10);
};

const numText = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? String(n) : fmt(v);
};

const humanStatus = (v: unknown): string | null => {
  const s = fmt(v);
  if (!s) return null;
  const spaced = s.replace(/[_-]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

function pushIfChanged(rows: AmendmentLogChange[], label: string, before: string | null, after: string | null) {
  if (before !== after) rows.push({ label, before, after });
}

// ── Itinerary ───────────────────────────────────────────────────────────────

const dayTitle = (d: any): string => (typeof d?.title === 'string' && d.title.trim() ? d.title.trim() : '');

/** A day without its number and editor plumbing (`_…` keys, images): what the office would call its content. */
function dayContent(d: any): any {
  if (!d || typeof d !== 'object') return d;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (k === 'dayNumber' || k === 'images' || k.startsWith('_')) continue;
    out[k] = v;
  }
  return out;
}

const sortDays = (days: any[]) => [...days].sort((a, b) => Number(a?.dayNumber ?? 0) - Number(b?.dayNumber ?? 0));

function itinerarySection(before: BookingEditSnapshot, after: BookingEditSnapshot): AmendmentLogSection | null {
  const beforeDays = sortDays(Array.isArray(before.itinerarySnapshot) ? before.itinerarySnapshot : []);
  const afterDays = sortDays(Array.isArray(after.itinerarySnapshot) ? after.itinerarySnapshot : []);
  const groups: { order: number; group: AmendmentLogGroup }[] = [];

  // Packages / itinerary title.
  const pkgRows: AmendmentLogChange[] = [];
  const pkgList = (s: BookingEditSnapshot) => {
    const titles = (Array.isArray(s.packages) ? s.packages : []).map((p: any) => fmt(p?.title)).filter(Boolean);
    return titles.length ? titles.join(' + ') : null;
  };
  pushIfChanged(pkgRows, 'Itinerary packages', pkgList(before), pkgList(after));
  if (!pkgRows.length) pushIfChanged(pkgRows, 'Itinerary title', fmt(before.itineraryTitle), fmt(after.itineraryTitle));
  pushIfChanged(pkgRows, 'Destination', fmt(before.destination), fmt(after.destination));
  pushIfChanged(pkgRows, 'Number of days', beforeDays.length ? String(beforeDays.length) : null, afterDays.length ? String(afterDays.length) : null);
  if (pkgRows.length) groups.push({ order: -1, group: { title: 'Overview', changes: pkgRows } });

  if (!daysEqual(beforeDays, afterDays)) {
    // 1) Pair days by their title (so a day that only MOVED is still recognised as the same day).
    const byTitle = pairByLabel(beforeDays, afterDays, dayTitle);
    const pairs: { before: any; after: any }[] = byTitle.pairs.map((p) => ({ before: p.before, after: p.after }));

    // 2) Of what is left, a removed + added day with the same number is the same day with a new title.
    const removedLeft = byTitle.removed.map((r) => r.item);
    const addedLeft: any[] = [];
    for (const a of byTitle.added.map((x) => x.item)) {
      const i = removedLeft.findIndex((r) => Number(r?.dayNumber) === Number(a?.dayNumber));
      if (i >= 0) {
        pairs.push({ before: removedLeft[i], after: a });
        removedLeft.splice(i, 1);
      } else {
        addedLeft.push(a);
      }
    }

    for (const p of pairs) {
      const rows: AmendmentLogChange[] = [];
      const bn = Number(p.before?.dayNumber);
      const an = Number(p.after?.dayNumber);
      if (bn !== an) rows.push({ label: 'Day position', before: `Day ${bn}`, after: `Day ${an}` });
      if (!daysEqual(dayContent(p.before), dayContent(p.after))) rows.push(...dayChanges(p.before, p.after));
      if (!rows.length) continue;
      const t = dayTitle(p.after);
      groups.push({ order: an, group: { title: `Day ${an}${t ? ` · ${clip(t, 60)}` : ''}`, changes: rows } });
    }

    for (const d of addedLeft) {
      const n = Number(d?.dayNumber);
      const t = dayTitle(d);
      const rows = dayChanges(undefined, d).filter((r) => r.label !== 'Day title');
      groups.push({
        order: n,
        group: { title: `Day ${n} added`, changes: [{ label: 'Day added', before: null, after: t ? clip(t) : `Day ${n}` }, ...rows] },
      });
    }

    for (const d of removedLeft) {
      const n = Number(d?.dayNumber);
      const t = dayTitle(d);
      groups.push({
        order: n + 0.5,
        group: { title: `Day ${n} removed`, changes: [{ label: 'Day removed', before: t ? clip(t) : `Day ${n}`, after: null }] },
      });
    }
  }

  groups.sort((a, b) => a.order - b.order);
  return groups.length ? { area: 'itinerary', title: AREA_LABEL.itinerary, groups: groups.map((g) => g.group) } : null;
}

// ── Travel dates ────────────────────────────────────────────────────────────

function datesSection(before: BookingEditSnapshot, after: BookingEditSnapshot): AmendmentLogSection | null {
  const rows: AmendmentLogChange[] = [];
  pushIfChanged(rows, 'Departure date', dateText(before.departureDate), dateText(after.departureDate));
  pushIfChanged(rows, 'Return date', dateText(before.returnDate), dateText(after.returnDate));
  return rows.length ? { area: 'dates', title: AREA_LABEL.dates, groups: [{ title: 'Travel dates', changes: rows }] } : null;
}

// ── Pax details ─────────────────────────────────────────────────────────────

function roomSharingText(s: BookingEditSnapshot): string | null {
  const rooms: any[] = Array.isArray(s.roomAssignments) ? s.roomAssignments : [];
  const pax: any[] = Array.isArray(s.paxDetails) ? s.paxDetails : [];
  const nameOf = (id: unknown) => {
    const p = pax.find((x) => String(x?.id) === String(id));
    return p ? (fmt(p.paxName) ?? fmt(p.label) ?? 'Pax') : 'Pax';
  };
  const lines = rooms
    .filter((r) => Array.isArray(r?.paxIds) && r.paxIds.length > 0)
    .map((r) => `${fmt(r?.roomTypeName) ?? 'Room'}: ${r.paxIds.map(nameOf).sort().join(', ')}`)
    .sort();
  return lines.length ? lines.join(' | ') : null;
}

function paxSection(before: BookingEditSnapshot, after: BookingEditSnapshot): AmendmentLogSection | null {
  const groups: AmendmentLogGroup[] = [];

  const size: AmendmentLogChange[] = [];
  pushIfChanged(size, 'Pax size', numText(before.paxSize), numText(after.paxSize));
  // The Edit page keeps adults = pax size; only show adults when it moved differently.
  const adultsB = numText(before.adultsCount);
  const adultsA = numText(after.adultsCount);
  const sameAsPax = adultsB === numText(before.paxSize) && adultsA === numText(after.paxSize);
  if (!sameAsPax) pushIfChanged(size, 'Adults', adultsB, adultsA);
  pushIfChanged(size, 'Children', numText(before.childrenCount), numText(after.childrenCount));
  pushIfChanged(size, 'Infants', numText(before.infantsCount), numText(after.infantsCount));
  if (size.length) groups.push({ title: 'Group size', changes: size });

  groups.push(...travellerGroups(before, after));

  const rooms: AmendmentLogChange[] = [];
  pushIfChanged(rooms, 'Room sharing', roomSharingText(before), roomSharingText(after));
  if (before.bookingType === 'block' || after.bookingType === 'block') {
    pushIfChanged(rooms, 'Single rooms', numText(before.blockSingleRooms), numText(after.blockSingleRooms));
    pushIfChanged(rooms, 'Double / twin rooms', numText(before.blockDoubleTwinRooms), numText(after.blockDoubleTwinRooms));
    pushIfChanged(rooms, 'Tour leader rooms', numText(before.blockTourLeaderRooms), numText(after.blockTourLeaderRooms));
  }
  if (rooms.length) groups.push({ title: 'Rooms', changes: rooms });

  return groups.length ? { area: 'pax', title: AREA_LABEL.pax, groups } : null;
}

// ── Pricing ─────────────────────────────────────────────────────────────────

function totalsOf(costing: any): Record<string, number> {
  if (costing?.totalsByCurrency && typeof costing.totalsByCurrency === 'object') return costing.totalsByCurrency;
  const lines: any[] = Array.isArray(costing?.lines) ? costing.lines : [];
  return lines.reduce<Record<string, number>>((acc, l) => {
    const c = String(l?.currency ?? '');
    acc[c] = (acc[c] ?? 0) + Number(l?.total || 0);
    return acc;
  }, {});
}

function pricingSection(before: BookingEditSnapshot, after: BookingEditSnapshot): AmendmentLogSection | null {
  const groups: AmendmentLogGroup[] = [];

  const totals: AmendmentLogChange[] = [];
  pushIfChanged(totals, 'Currency', fmt(before.currency), fmt(after.currency));
  const oldBy = totalsOf(before.costing);
  const newBy = totalsOf(after.costing);
  for (const c of new Set<string>([...Object.keys(oldBy), ...Object.keys(newBy)])) {
    if (Number(oldBy[c] ?? 0) !== Number(newBy[c] ?? 0)) {
      totals.push({ label: `Total${c ? ` (${c})` : ''}`, before: money(oldBy[c] ?? 0, c || undefined), after: money(newBy[c] ?? 0, c || undefined) });
    }
  }
  // The booking total normally equals the costing total above; only show it on its own when that did not move.
  const currencyTotalShown = totals.some((t) => t.label.startsWith('Total'));
  if (!currencyTotalShown && Number(before.totalAmount ?? 0) !== Number(after.totalAmount ?? 0)) {
    totals.push({
      label: 'Booking total',
      before: money(before.totalAmount ?? 0, before.currency ?? undefined),
      after: money(after.totalAmount ?? 0, after.currency ?? undefined),
    });
  }
  if (totals.length) groups.push({ title: 'Totals', changes: totals });

  const lines = (s: BookingEditSnapshot): any[] => (Array.isArray(s.costing?.lines) ? s.costing.lines : []);
  const key = (l: any) => `${l?.category ? `${l.category} · ` : ''}${l?.dayNumber ? `Day ${l.dayNumber} · ` : ''}${clip(l?.label, 70)}`;
  const show = (l: any) => `${money(l?.total, l?.currency) ?? '—'} (${money(l?.unitPrice) ?? '—'} × ${l?.quantity ?? '—'})`;
  const pairs = pairByLabel(lines(before), lines(after), key);
  const rows: AmendmentLogChange[] = [];
  pairs.added.forEach((x) => rows.push({ label: `Line added · ${x.label}`, before: null, after: show(x.item) }));
  pairs.removed.forEach((x) => rows.push({ label: `Line removed · ${x.label}`, before: show(x.item), after: null }));
  for (const p of pairs.pairs) {
    if (
      Number(p.before?.total) !== Number(p.after?.total) ||
      Number(p.before?.unitPrice) !== Number(p.after?.unitPrice) ||
      Number(p.before?.quantity) !== Number(p.after?.quantity) ||
      String(p.before?.currency ?? '') !== String(p.after?.currency ?? '')
    ) {
      rows.push({ label: p.label, before: show(p.before), after: show(p.after) });
    }
  }
  if (rows.length) {
    const kept = rows.slice(0, 40);
    if (rows.length > 40) kept.push({ label: '…', before: null, after: `+${rows.length - 40} more line change${rows.length - 40 === 1 ? '' : 's'}` });
    groups.push({ title: 'Invoice lines', changes: kept });
  }

  return groups.length ? { area: 'pricing', title: AREA_LABEL.pricing, groups } : null;
}

// ── Other booking details ───────────────────────────────────────────────────

function otherSection(before: BookingEditSnapshot, after: BookingEditSnapshot): AmendmentLogSection | null {
  const rows: AmendmentLogChange[] = [];
  const agentB = fmt(before.agentName);
  const agentA = fmt(after.agentName);
  if (agentB !== agentA) rows.push({ label: 'Agent', before: agentB, after: agentA });
  else if ((before.agentId ?? null) !== (after.agentId ?? null)) rows.push({ label: 'Agent', before: agentB ?? 'Previous agent', after: agentA ?? 'Changed' });
  pushIfChanged(rows, 'Booking file name', fmt(before.bookingFileName), fmt(after.bookingFileName));
  pushIfChanged(rows, 'Status', humanStatus(before.status), humanStatus(after.status));
  return rows.length ? { area: 'other', title: AREA_LABEL.other, groups: [{ title: 'Booking', changes: rows }] } : null;
}

// ── Public entry point ──────────────────────────────────────────────────────

/** Everything one save changed, as readable sections. Empty when the save changed nothing a person would see. */
export function buildEditLogSections(before: BookingEditSnapshot, after: BookingEditSnapshot): AmendmentLogSection[] {
  const sections = [
    itinerarySection(before, after),
    datesSection(before, after),
    paxSection(before, after),
    pricingSection(before, after),
    otherSection(before, after),
  ].filter((s): s is AmendmentLogSection => !!s);
  sections.sort((a, b) => AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area));
  return sections;
}

export function editLogHeadline(sections: AmendmentLogSection[]): string {
  return headlineFor(sections.map((s) => s.area));
}

/** One Edit Logs entry as the API returns it. */
export interface EditLogEntry {
  id: string;
  createdAt: string;
  createdByName: string | null;
  headline: string;
  sections: AmendmentLogSection[];
}