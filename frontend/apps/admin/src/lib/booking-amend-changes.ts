import type { BookingPaxDetail, BookingRoomAssignment } from '@/lib/api/bookingApi';

/**
 * Turns "what the user changed in Amend → Trip details" into a readable list.
 * Used by the "New task" window that opens after an amendment is saved, so the
 * task sent to the departments carries every amended detail.
 *
 * Pure functions only — no React, no network.
 */

/** One line of the summary. With both `from` and `to` it reads "label: from → to"; with one it reads "label: value"; with neither it is just the label. */
export interface AmendChangeLine {
  label: string;
  from?: string;
  to?: string;
}

export interface AmendChangeGroup {
  title: string;
  lines: AmendChangeLine[];
  /** 'info' groups (reason, impact notes) are shown and sent but are not counted as changes. Default 'change'. */
  kind?: 'change' | 'info';
}

/** The parts of the trip that the Trip details amendment can change. */
export interface TripSnapshot {
  departure: string; // yyyy-MM-dd
  ret: string; // yyyy-MM-dd
  adults: number;
  children: number;
  infants: number;
  pax: BookingPaxDetail[];
  rooms: BookingRoomAssignment[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-03" → "3 Dec 2026" (no timezone maths, so the day never drifts). Anything else is returned as typed. */
function fmtDate(iso: string | null | undefined): string {
  const s = (iso ?? '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return s || '—';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

const show = (v: unknown): string => {
  const s = v == null ? '' : String(v).trim();
  return s === '' ? '—' : s;
};

/** [field on the pax, label shown]. Room fields are left out on purpose — the Rooms group covers them. */
const PAX_FIELDS: [keyof BookingPaxDetail, string][] = [
  ['paxName', 'Name'],
  ['email', 'Email'],
  ['nationality', 'Nationality'],
  ['gender', 'Gender'],
  ['dob', 'Date of birth'],
  ['maritalStatus', 'Marital status'],
  ['passportNo', 'Passport no.'],
  ['passportExpiry', 'Passport expiry'],
  ['dietaryRestriction', 'Dietary restriction'],
  ['flightDate', 'Arrival flight date'],
  ['flightTime', 'Arrival flight time'],
  ['flightNumber', 'Arrival flight no.'],
  ['departureFlightDate', 'Departure flight date'],
  ['departureFlightTime', 'Departure flight time'],
  ['departureFlightNumber', 'Departure flight no.'],
];

const DATE_FIELDS = new Set<keyof BookingPaxDetail>(['dob', 'passportExpiry', 'flightDate', 'departureFlightDate']);

const paxTitle = (p: BookingPaxDetail): string => (p.paxName || '').trim() || `Pax ${p.label}`;

/** Every detail the user amended, grouped (dates, pax size, travellers, rooms). Empty groups are left out. */
export function buildTripChangeGroups(before: TripSnapshot, after: TripSnapshot): AmendChangeGroup[] {
  const groups: AmendChangeGroup[] = [];

  // ── Travel dates ──────────────────────────────────────────────────────────
  const dates: AmendChangeLine[] = [];
  if (before.departure !== after.departure) {
    dates.push({ label: 'Departure', from: fmtDate(before.departure), to: fmtDate(after.departure) });
  }
  if (before.ret !== after.ret) {
    dates.push({ label: 'Return', from: fmtDate(before.ret), to: fmtDate(after.ret) });
  }
  if (dates.length) groups.push({ title: 'Travel dates', lines: dates });

  // ── Pax size ──────────────────────────────────────────────────────────────
  const size: AmendChangeLine[] = [];
  if (before.adults !== after.adults) size.push({ label: 'Adults', from: String(before.adults), to: String(after.adults) });
  if (before.children !== after.children) size.push({ label: 'Children', from: String(before.children), to: String(after.children) });
  if (before.infants !== after.infants) size.push({ label: 'Infants', from: String(before.infants), to: String(after.infants) });
  if (size.length) {
    const b = before.adults + before.children;
    const a = after.adults + after.children;
    if (b !== a) size.push({ label: 'Total pax', from: String(b), to: String(a) });
    groups.push({ title: 'Pax size', lines: size });
  }

  // ── Travellers ────────────────────────────────────────────────────────────
  const beforeById = new Map(before.pax.map((p) => [p.id, p]));
  const afterById = new Map(after.pax.map((p) => [p.id, p]));
  const people: AmendChangeLine[] = [];

  for (const p of after.pax) {
    if (!beforeById.has(p.id)) {
      const named = (p.paxName || '').trim();
      people.push({ label: 'Traveller added', to: named || `Pax ${p.label} (no details yet)` });
    }
  }
  for (const p of before.pax) {
    if (!afterById.has(p.id)) people.push({ label: 'Traveller removed', from: paxTitle(p) });
  }
  for (const oldP of before.pax) {
    const newP = afterById.get(oldP.id);
    if (!newP) continue;
    for (const [key, name] of PAX_FIELDS) {
      const was = (oldP[key] as string | null | undefined) ?? '';
      const now = (newP[key] as string | null | undefined) ?? '';
      if (String(was).trim() === String(now).trim()) continue;
      const fmt = DATE_FIELDS.has(key) ? fmtDate : show;
      people.push({
        label: `${paxTitle(oldP)} · ${name}`,
        from: String(was).trim() ? fmt(was) : '—',
        to: String(now).trim() ? fmt(now) : '—',
      });
    }
    const flightsWas = oldP.assignedFlights ?? [];
    const flightsNow = newP.assignedFlights ?? [];
    if (JSON.stringify(flightsWas) !== JSON.stringify(flightsNow)) {
      const count = (n: number) => (n ? `${n} flight${n === 1 ? '' : 's'}` : '—');
      people.push({
        label: `${paxTitle(oldP)} · Itinerary flights assigned`,
        from: count(flightsWas.length),
        to: count(flightsNow.length),
      });
    }
  }
  if (people.length) groups.push({ title: 'Traveller details', lines: people });

  // ── Rooms ─────────────────────────────────────────────────────────────────
  const nameOf = (id: string): string => {
    const p = afterById.get(id) ?? beforeById.get(id);
    return p ? paxTitle(p) : id;
  };
  const describeRoom = (r: BookingRoomAssignment): string => {
    const names = r.paxIds.map(nameOf);
    return `${(r.roomTypeName || '').trim() || 'Room (no type yet)'}: ${names.length ? names.join(', ') : 'nobody yet'}`;
  };
  const beforeRooms = new Map(before.rooms.map((r) => [r.id, r]));
  const afterRooms = new Map(after.rooms.map((r) => [r.id, r]));
  const rooms: AmendChangeLine[] = [];
  for (const r of after.rooms) {
    const old = beforeRooms.get(r.id);
    if (!old) {
      rooms.push({ label: 'Room added', to: describeRoom(r) });
      continue;
    }
    const sameType = (old.roomTypeId ?? null) === (r.roomTypeId ?? null) && (old.roomTypeName ?? null) === (r.roomTypeName ?? null);
    const samePax = JSON.stringify([...old.paxIds].sort()) === JSON.stringify([...r.paxIds].sort());
    if (!sameType || !samePax) rooms.push({ label: 'Room changed', from: describeRoom(old), to: describeRoom(r) });
  }
  for (const r of before.rooms) {
    if (!afterRooms.has(r.id)) rooms.push({ label: 'Room removed', from: describeRoom(r) });
  }
  if (rooms.length) groups.push({ title: 'Room sharing', lines: rooms });

  return groups;
}

/** Number of individual changes across all groups ('info' groups are not changes). */
export function countAmendChanges(groups: AmendChangeGroup[]): number {
  return groups.reduce((n, g) => n + (g.kind === 'info' ? 0 : g.lines.length), 0);
}

export function formatAmendLine(line: AmendChangeLine): string {
  const hasFrom = line.from !== undefined;
  const hasTo = line.to !== undefined;
  if (hasFrom && hasTo) return `• ${line.label}: ${line.from} → ${line.to}`;
  if (hasFrom || hasTo) return `• ${line.label}: ${hasFrom ? line.from : line.to}`;
  return `• ${line.label}`;
}

/**
 * Plain-text version of the summary — this is what gets stored in the task's description,
 * so it shows in the Communication tab as written. Cut at a whole line when it would pass `maxChars`.
 */
export function formatAmendChangesText(groups: AmendChangeGroup[], maxChars: number): string {
  const out: string[] = [];
  let used = 0;
  let dropped = 0;
  let full = false;
  const total = countAmendChanges(groups);
  // Keep room for the "more changes" footer.
  const budget = maxChars - 120;
  const push = (line: string, isChange: boolean): void => {
    if (full || used + line.length + 1 > budget) {
      full = true;
      if (isChange) dropped += 1;
      return;
    }
    out.push(line);
    used += line.length + 1;
  };

  for (const g of groups) {
    if (g.lines.length === 0) continue;
    const isChange = g.kind !== 'info';
    if (out.length) push('', false);
    push(g.title.toUpperCase(), false);
    for (const l of g.lines) push(formatAmendLine(l), isChange);
  }
  if (dropped > 0) {
    out.push('', `… and ${dropped} more of ${total} change${total === 1 ? '' : 's'} — see the booking's version history for the full list.`);
  }
  return out.join('\n');
}