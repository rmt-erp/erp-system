import { TaskSection } from './task-section.util';

/**
 * Block-booking workflow.
 *
 *   created ──► departure_confirmed ──► qt_generated ──► handed_over
 *      │
 *      └──────► cancelled
 *
 *   created             Block booking saved. Sales decides first: confirm or cancel the departure.
 *   tasks_assigned      LEGACY — older bookings that were assigned under the previous flow. Treated exactly like
 *                       "created" (confirm / cancel is still open).
 *   departure_confirmed Sales confirmed the departure date. Next: QT Generate (pax + room types).
 *   qt_generated        QT ref number generated and pax / room types saved.
 *   handed_over         Final tasks sent to every department for further process.
 *   cancelled           Sales cancelled the departure; every department that had been given a task was told to cancel.
 *
 * Giving a department a task is NOT a step: Sales does it from All Bookings → Block Booking → itinerary →
 * "Assign Task" (an ordinary section task per block booking, same as the Itinerary table's Assign Task) and it
 * never changes the stage.
 */
export const BLOCK_STAGES = [
  'created',
  'tasks_assigned',
  'departure_confirmed',
  'qt_generated',
  'handed_over',
  'cancelled',
] as const;

export type BlockStage = (typeof BLOCK_STAGES)[number];

export const isBlockStage = (v: unknown): v is BlockStage =>
  typeof v === 'string' && (BLOCK_STAGES as readonly string[]).includes(v);

export const BLOCK_STAGE_LABEL: Record<BlockStage, string> = {
  created: 'Created',
  tasks_assigned: 'Tasks assigned',
  departure_confirmed: 'Departure confirmed',
  qt_generated: 'QT generated',
  handed_over: 'Handed over',
  cancelled: 'Departure cancelled',
};

/**
 * Who gets told about a block booking.
 *   action = true   → a real task the department must work on (Reservation: hotels, Ticketing: flights).
 *   action = false  → information only: the department is notified, nothing to do
 *                     (Transport, Permit). Still created as a task row — and closed straight away —
 *                     because that row is what lets those department users open the booking.
 *
 * `section` is the Itinerary-table band whose owning department receives it (see task-section.util.ts).
 */
export interface BlockDepartmentTarget {
  section: Exclude<TaskSection, 'suppliers'>;
  label: string;
  action: boolean;
}

export const BLOCK_DEPARTMENT_TARGETS: readonly BlockDepartmentTarget[] = [
  { section: 'stay', label: 'Reservation', action: true },
  { section: 'flight', label: 'Ticketing', action: true },
  { section: 'transport', label: 'Transport', action: false },
  { section: 'permit', label: 'Permit', action: false },
];

/** What a booking is called in notifications when it has no ref number yet (block bookings before QT Generate). */
export const bookingDisplayRef = (b: {
  bookingNumber?: string | null;
  bookingFileName?: string | null;
}): string => b.bookingNumber || b.bookingFileName || 'Block booking';

// ─────────────────────────────────────────────────────────────────────────────
// Phase 3 — QT Generate and the final hand-over to the departments
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Who is told once the QT is generated, and what the e-mail / task is headed.
 *   required = true   → the QT cannot be generated while no active department owns the section
 *                       (Reservation, Ticketing: real work would be lost).
 *   required = false  → the department is simply skipped when it does not exist yet.
 * The `headline` is the first line of the task and the start of the e-mail subject.
 */
export interface BlockFinalTarget {
  section: BlockDepartmentTarget['section'];
  label: string;
  headline: string;
  required: boolean;
}

export const BLOCK_FINAL_TARGETS: readonly BlockFinalTarget[] = [
  { section: 'stay', label: 'Reservation', headline: 'Hotels confirmed', required: true },
  { section: 'flight', label: 'Ticketing', headline: 'Flights confirmed', required: true },
  { section: 'transport', label: 'Transport', headline: 'Transport confirmed', required: false },
  { section: 'permit', label: 'Permit', headline: 'Permits confirmed', required: false },
];

/** First line of a final task. Also how an earlier send is recognised, so a retry never duplicates a task. */
export const finalTaskMark = (t: Pick<BlockFinalTarget, 'headline'>): string => `✔ ${t.headline}`;

export interface QtPax {
  id: string;
  label?: string | null;
  paxName?: string | null;
  nationality?: string | null;
  dob?: string | null;
  passportNo?: string | null;
  passportExpiry?: string | null;
  dietaryRestriction?: string | null;
  /** Pre-night / post-night stay (block bookings). Optional — a pax with none simply does not stay. */
  preNight?: QtNightStay | null;
  postNight?: QtNightStay | null;
}

export interface QtNightStay {
  stay?: boolean | null;
  roomNo?: number | null;
  roomTypeId?: string | null;
  roomTypeName?: string | null;
}

export interface QtRoom {
  id?: string;
  roomTypeId?: string | null;
  roomTypeName?: string | null;
  paxIds: string[];
}

/**
 * What must be filled in before the QT can be generated. The frontend runs the same rules
 * (BlockQtGenerateDialog → qtProblems) so the button can explain itself before the server refuses.
 */
export function qtCompletenessProblems(pax: QtPax[], rooms: QtRoom[], paxSize: number): string[] {
  if (paxSize < 1) return ['A booking needs at least one adult or child.'];
  if (!pax.length) return ['Add at least one traveller.'];
  const out: string[] = [];
  const numbered = pax.map((p, i) => ({ p, no: (p.label ?? '').toString().trim() || String(i + 1) }));
  const unnamed = numbered.filter(({ p }) => !(p.paxName ?? '').trim()).map(({ no }) => no);
  if (unnamed.length) out.push(`Enter the name (as on the passport) for pax ${unnamed.join(', ')}.`);
  const inRoom = new Set(rooms.flatMap((r) => r.paxIds ?? []));
  const roomless = numbered.filter(({ p }) => !inRoom.has(p.id)).map(({ no }) => no);
  if (roomless.length) out.push(`Put pax ${roomless.join(', ')} in a room (Room types).`);
  const typeless = rooms.map((r, i) => (r.roomTypeId ? null : i + 1)).filter((n): n is number => n !== null);
  if (typeless.length) out.push(`Choose a room type for room ${typeless.join(', ')}.`);
  const empty = rooms.map((r, i) => ((r.paxIds ?? []).length ? null : i + 1)).filter((n): n is number => n !== null);
  if (empty.length) out.push(`Room ${empty.join(', ')} has nobody in it — tick its pax or remove the room.`);
  out.push(...nightStayProblems(pax));
  return out;
}

/**
 * Pre-night / post-night rules. A pax that stays the night needs a room type and a room number, and every pax who
 * shares a room number on the same night must have been given the same room type. Nobody staying = no problem.
 */
export function nightStayProblems(pax: QtPax[]): string[] {
  const out: string[] = [];
  const numbered = pax.map((p, i) => ({ p, no: (p.label ?? '').toString().trim() || String(i + 1) }));
  for (const [key, title] of [['preNight', 'pre-night'], ['postNight', 'post-night']] as const) {
    const staying = numbered.filter(({ p }) => p[key]?.stay === true);
    if (!staying.length) continue;
    const noType = staying.filter(({ p }) => !p[key]?.roomTypeId).map(({ no }) => no);
    if (noType.length) out.push(`Choose a ${title} room type for pax ${noType.join(', ')}.`);
    const noRoom = staying.filter(({ p }) => !(Number(p[key]?.roomNo) >= 1)).map(({ no }) => no);
    if (noRoom.length) out.push(`Choose a ${title} room number for pax ${noRoom.join(', ')}.`);
    const typeByRoom = new Map<number, Set<string>>();
    for (const { p } of staying) {
      const n = Number(p[key]?.roomNo);
      const t = p[key]?.roomTypeId;
      if (!(n >= 1) || !t) continue;
      if (!typeByRoom.has(n)) typeByRoom.set(n, new Set());
      typeByRoom.get(n)!.add(t);
    }
    const mixed = [...typeByRoom.entries()].filter(([, types]) => types.size > 1).map(([n]) => n);
    if (mixed.length) out.push(`${title[0].toUpperCase()}${title.slice(1)} room ${mixed.join(', ')} has pax with different room types — a room has one type.`);
  }
  return out;
}

/** "2 × Twin, 1 × Single" — biggest group first, ties alphabetical, so the text is stable. */
export function summariseRooms(rooms: QtRoom[]): string {
  const counts = new Map<string, number>();
  for (const r of rooms) {
    const name = (r.roomTypeName ?? '').trim() || 'Room type not set';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, n]) => `${n} × ${name}`)
    .join(', ');
}

const paxTitle = (p: QtPax, i: number): string => (p.paxName ?? '').trim() || `Pax ${(p.label ?? '').toString().trim() || i + 1}`;

/** One line per room: "Room 1 · Twin: Asha Rai, Binod Rai". */
export function roomingList(pax: QtPax[], rooms: QtRoom[]): string[] {
  const byId = new Map(pax.map((p, i) => [p.id, paxTitle(p, i)] as const));
  return rooms.map((r, i) => {
    const names = (r.paxIds ?? []).map((id) => byId.get(id) ?? 'Unknown pax').join(', ');
    return `Room ${i + 1} · ${(r.roomTypeName ?? '').trim() || 'Room type not set'}: ${names || '—'}`;
  });
}

/** dd Mon yyyy from a yyyy-MM-dd string or a Date; '—' when missing. */
export function fmtBlockDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const s = typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);
  const [y, m, day] = s.split('-').map(Number);
  if (!y || !m || !day) return s;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${months[m - 1]} ${y}`;
}

export interface FinalNoteInput {
  target: BlockFinalTarget;
  bookingNumber: string;
  agentName?: string | null;
  departureDate: Date | string | null;
  returnDate: Date | string | null;
  adults: number;
  children: number;
  infants: number;
  pax: QtPax[];
  rooms: QtRoom[];
  extra?: string | null;
}

const TASK_NOTE_LIMIT = 4000;

/**
 * The text each department reads once the QT is generated. Line 1 is the headline
 * ("✔ Hotels confirmed"), then a booking summary, then only what THAT department needs:
 *   Reservation → room mix, rooming list, dietary needs
 *   Ticketing / Permit → traveller names with passport details
 *   Transport → pax count and names
 */
export function buildFinalNote(i: FinalNoteInput): string {
  const t = i.target;
  const paxSize = i.adults + i.children;
  const summary =
    `Block booking ${i.bookingNumber}` +
    `${i.agentName ? ` · Agent: ${i.agentName}` : ''}` +
    ` · ${fmtBlockDate(i.departureDate)} → ${fmtBlockDate(i.returnDate)}` +
    ` · ${paxSize} pax (${i.adults} adult${i.adults === 1 ? '' : 's'}, ${i.children} child${i.children === 1 ? '' : 'ren'}` +
    `${i.infants ? `, ${i.infants} infant${i.infants === 1 ? '' : 's'}` : ''}).`;

  const lines: string[] = [finalTaskMark(t), summary];

  if (t.section === 'stay') {
    lines.push('The departure is confirmed. Please proceed with the hotel bookings for the rooms below.');
    lines.push(`Rooms: ${summariseRooms(i.rooms) || '—'}`);
    lines.push(...roomingList(i.pax, i.rooms));
    const diet = i.pax
      .map((p, idx) => ((p.dietaryRestriction ?? '').trim() ? `${paxTitle(p, idx)}: ${(p.dietaryRestriction ?? '').trim()}` : ''))
      .filter(Boolean);
    if (diet.length) lines.push(`Dietary: ${diet.join('; ')}`);
  } else if (t.section === 'flight') {
    lines.push('The departure is confirmed. Please proceed with the flight bookings for these travellers (names as on the passport).');
    lines.push(...i.pax.map((p, idx) => passportLine(p, idx)));
  } else if (t.section === 'permit') {
    lines.push('The departure is confirmed. Please proceed with the permits for these travellers.');
    lines.push(...i.pax.map((p, idx) => passportLine(p, idx)));
  } else {
    lines.push('The departure is confirmed. Please proceed with the transport arrangements for this group.');
    lines.push(`Travellers: ${i.pax.map((p, idx) => paxTitle(p, idx)).join(', ')}`);
  }

  if (i.extra?.trim()) lines.push(`Note: ${i.extra.trim()}`);
  const text = lines.join('\n');
  return text.length > TASK_NOTE_LIMIT ? `${text.slice(0, TASK_NOTE_LIMIT - 1)}…` : text;
}

function passportLine(p: QtPax, i: number): string {
  const bits = [
    (p.nationality ?? '').trim() || null,
    (p.dob ?? '').trim() ? `DOB ${fmtBlockDate(p.dob)}` : null,
    (p.passportNo ?? '').trim() ? `Passport ${(p.passportNo ?? '').trim()}` : null,
    (p.passportExpiry ?? '').trim() ? `exp. ${fmtBlockDate(p.passportExpiry)}` : null,
  ].filter(Boolean);
  return `${i + 1}. ${paxTitle(p, i)}${bits.length ? ` — ${bits.join(' · ')}` : ''}`;
}