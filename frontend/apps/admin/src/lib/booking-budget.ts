// ─────────────────────────────────────────────────────────────────────────────
// booking-budget — shared types + pure logic for the booking's "Generate budget" feature.
//
// Two budgets can be generated from a booking (same layout as the company's budget workbook):
//   • Preliminary budget — "PRE TRIP BUDGET": prepared before the trip starts.
//   • Final budget       — "FINAL": the budget submitted after the trip, with the actual amounts.
//
// Phase 1: the kinds + labels.
// Phase 2 (this file): budget items taken from the booking's cost breakdown, priced at their BASE price
//   (service module / vendor module — never the selling price), plus TDS maths. All amounts are in NPR.
// Phase 3/4: the two Excel files.
//
// Everything here is pure (no React, no network) so it can be reused by the Excel writers.
// ─────────────────────────────────────────────────────────────────────────────

import { pickVehiclesForPax, packageCostPerPax, packageCoversRoom } from '@/app/(dashboard)/itinerary/components/ResolvePricing';
import { applyRateValidity } from '@/app/(dashboard)/itinerary/components/vendorValidity';
import { uniqueSeasons } from '@/app/(dashboard)/itinerary/components/HotelSeasons';
import type { VehicleRate } from '@/app/(dashboard)/itinerary/components/ResolvePricing';
import { isPorterGuideSelection } from '@/app/(dashboard)/bookings/components/booking-confirm-readiness';
import type { Booking } from '@/lib/api/bookingApi';

export type BudgetKind = 'preliminary' | 'final';

export const BUDGET_KINDS: { kind: BudgetKind; label: string; statusLabel: string; description: string }[] = [
  {
    kind: 'preliminary',
    label: 'Preliminary budget',
    statusLabel: 'PRE TRIP BUDGET',
    description: 'Prepared before the trip: the expected costs for the group, based on the booking\'s base prices.',
  },
  {
    kind: 'final',
    label: 'Final budget',
    statusLabel: 'FINAL',
    description: 'Submitted after the trip: the final costs of the trip, ready for the accounts team.',
  },
];

// ── Categories ───────────────────────────────────────────────────────────────

export type BudgetCategory =
  | 'guide' | 'hotel' | 'meal' | 'transport' | 'airline' | 'activity' | 'permit' | 'other';

export const BUDGET_CATEGORIES: { key: BudgetCategory; label: string }[] = [
  { key: 'guide', label: 'Guide / Staff' },
  { key: 'hotel', label: 'Hotels' },
  { key: 'meal', label: 'Meals & extras' },
  { key: 'transport', label: 'Transport' },
  { key: 'airline', label: 'Flights' },
  { key: 'activity', label: 'Activities' },
  { key: 'permit', label: 'Permits & entrance fees' },
  { key: 'other', label: 'Other' },
];

export const categoryLabel = (c: BudgetCategory) => BUDGET_CATEGORIES.find((x) => x.key === c)?.label ?? c;

/** The budget's sections, one per kind of cost, in the order they are printed. */
export type BudgetSection = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export const BUDGET_SECTIONS: { key: BudgetSection; title: string }[] = [
  { key: 'A', title: 'Guide / Staff' },
  { key: 'B', title: 'Permit & entrance fees' },
  { key: 'C', title: 'Special area permits' },
  { key: 'D', title: 'Accommodation' },
  { key: 'E', title: 'Activity suppliers & activities' },
  { key: 'F', title: 'Other expenses' },
  { key: 'G', title: 'Transport' },
  { key: 'H', title: 'Flights' },
];

/** Which section each category is printed in (special area permits move from B to C). */
const CATEGORY_SECTION: Record<BudgetCategory, BudgetSection> = {
  guide: 'A', permit: 'B', hotel: 'D', meal: 'D', activity: 'E', other: 'F', transport: 'G', airline: 'H',
};

/**
 * Special (restricted) area permits — printed in section C instead of B. A permit has no field that marks it, so the
 * rule is the name: any permit whose name mentions one of Nepal's restricted / special areas. The user can override
 * it on any permit row with the "Special area" tick (stored on the item as `special`).
 */
const SPECIAL_AREA_RE =
  /mustang|dolpo|manaslu|tsum|nar[\s-]?phu|kanchenjunga|humla|limi\b|rolwaling|gauri\s?shankar|gaurishankar|restricted|special\s+(area|permit)|\bRAP\b/i;

export const isSpecialAreaPermit = (text: string) => SPECIAL_AREA_RE.test(text);

/** Section of one budget row: A (trip expenses), B (permits & entrance fees) or C (special area permits). */
export function budgetSectionOfItem(it: Pick<BudgetItem, 'category' | 'label' | 'detail' | 'special'>): BudgetSection {
  if (it.category !== 'permit') return CATEGORY_SECTION[it.category] ?? 'F';
  const special = it.special ?? isSpecialAreaPermit(`${it.label} ${it.detail}`);
  return special ? 'C' : 'B';
}

// ── TDS ──────────────────────────────────────────────────────────────────────

/**
 *  none    — no TDS on this row (the workbook has none on permits).
 *  deduct  — TDS is taken OUT of the amount:  TDS = amount × rate,  payable = amount − TDS   (workbook: guide salary).
 *  add_on  — the amount is what the person must RECEIVE; TDS is added on top so the net equals it:
 *            gross = amount ÷ (1 − rate),  TDS = gross − amount,  payable = amount.
 */
export type TdsMode = 'none' | 'deduct' | 'add_on';

export const TDS_MODES: { mode: TdsMode; label: string; hint: string }[] = [
  { mode: 'none', label: 'No TDS', hint: 'No tax is withheld on this row.' },
  { mode: 'deduct', label: 'Deduct from amount', hint: 'TDS = amount × rate. Payable = amount − TDS.' },
  { mode: 'add_on', label: 'Add on top', hint: 'The amount is the net the person receives; the gross is raised so TDS is covered.' },
];

export const DEFAULT_TDS_RATE = 15;

/** Starting TDS per category — the workbook deducts 15% on guide salary / allowance and nothing on permits. */
export function defaultTdsFor(category: BudgetCategory): { mode: TdsMode; rate: number } {
  return category === 'guide' ? { mode: 'deduct', rate: DEFAULT_TDS_RATE } : { mode: 'none', rate: DEFAULT_TDS_RATE };
}

// ── Items ────────────────────────────────────────────────────────────────────

/** "YYYY-MM-DD" of a booking date string (a plain date or an ISO timestamp), read as the calendar day it names. */
function calendarDay(v: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? '').trim());
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = v ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The Final budget opens only once the trip is over: from the day AFTER the booking's departure (the last day of travel —
 * the return / departure date). Returns that first open day as "YYYY-MM-DD", or null when the booking has no travel dates
 * (then nothing can be judged and the budget stays locked).
 */
export function finalBudgetUnlockDay(booking: Pick<Booking, 'departureDate' | 'returnDate'>): string | null {
  const last = calendarDay(booking.returnDate) ?? calendarDay(booking.departureDate);
  if (!last) return null;
  const [y, m, d] = last.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
}

/** True from the day after the travel ends (today, on the user's clock, is that day or later). */
export function isFinalBudgetUnlocked(booking: Pick<Booking, 'departureDate' | 'returnDate'>, now: Date = new Date()): boolean {
  const unlock = finalBudgetUnlockDay(booking);
  // Today on the user's own clock (the calendar day they are in), not UTC.
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return !!unlock && today >= unlock;
}

/** The sections of the budget's "Cost breakdown items" list (same names as the Pricing Sheet), in the budget's order. */
export type SheetSection = 'transport' | 'airline' | 'hotel' | 'guide' | 'permit' | 'activity' | 'supplier' | 'inbound';

export const SHEET_SECTIONS: { key: SheetSection; title: string }[] = [
  { key: 'guide', title: 'Guide & Staff' },
  { key: 'permit', title: 'Permits & Fees' },
  { key: 'hotel', title: 'Accommodation' },
  { key: 'supplier', title: 'Activity Suppliers' },
  { key: 'activity', title: 'Activities' },
  { key: 'inbound', title: 'Partner Inbound' },
  { key: 'transport', title: 'Transportation' },
  { key: 'airline', title: 'Flights' },
];

export const sheetSectionTitle = (k: SheetSection | undefined) => SHEET_SECTIONS.find((x) => x.key === k)?.title ?? 'Other';

/**
 * Puts the lines in the order of SHEET_SECTIONS, and inside a section in the order the Pricing Sheet meets
 * them (day by day), with lines that carry the same name next to each other (the sheet merges those into one row).
 * Tour leader lines follow the group's lines of their section. Lines without sheet info keep their place at the end.
 */
export function sortLikePricingSheet<T extends BudgetItem>(items: T[]): T[] {
  const sec = (it: T) => {
    const i = SHEET_SECTIONS.findIndex((x) => x.key === it.sheetSection);
    return i < 0 ? SHEET_SECTIONS.length : i;
  };
  const seq = (it: T) => it.sheetSeq ?? Number.MAX_SAFE_INTEGER;
  const bySeq = items.map((it, i) => ({ it, i })).sort((a, b) => seq(a.it) - seq(b.it) || a.i - b.i);
  const firstSeen = new Map<string, number>();
  bySeq.forEach(({ it }, n) => {
    const k = `${sec(it)}|${it.sheetTl ? 1 : 0}|${it.sheetLabel ?? it.label}`;
    if (!firstSeen.has(k)) firstSeen.set(k, n);
  });
  const first = (it: T) => firstSeen.get(`${sec(it)}|${it.sheetTl ? 1 : 0}|${it.sheetLabel ?? it.label}`) ?? 0;
  return bySeq
    .map((x, n) => ({ ...x, n }))
    .sort((a, b) => sec(a.it) - sec(b.it) || Number(!!a.it.sheetTl) - Number(!!b.it.sheetTl) || first(a.it) - first(b.it) || a.n - b.n)
    .map((x) => x.it);
}

export type BaseSource = 'service' | 'vendor' | 'manual' | 'missing';

/** One room type of a hotel stay: how many rooms and the nett price of one room (NPR, per night). */
export interface BudgetRoomLine {
  name: string;
  qty: number;
  nett: number;
}

export interface BudgetItem {
  /** Stable id of the cost-breakdown line this came from (or `custom:<n>` for rows the user adds). */
  key: string;
  category: BudgetCategory;
  label: string;
  /** Small grey line under the label (room type, role, vehicle…). */
  detail: string;
  dayNumber: number | null;
  /** Hotel stays only: every day this same stay (same hotel + same rooms) was booked on. `days` = how many. */
  dayNumbers?: number[];
  /** Permits only: the group's pax size, a multiplier outside the quantity (amount = quantity × days × rate × pax). */
  paxMult?: number;
  /** Hotel stays only: the rooms of the stay with their nett price — shown under the quantity (not saved). */
  roomLines?: BudgetRoomLine[];
  /** Hotel rooms only: the room inventory / category the rooms belong to (shown as a tag; not saved). */
  roomCategory?: string;
  /** Persons / rooms / vehicles. */
  quantity: number;
  /** Days / nights the quantity is charged for. */
  days: number;
  /** BASE unit price in NPR (service or vendor base price — not the selling price). */
  rate: number;
  baseSource: BaseSource;
  /** Where the base price was read from, shown to the user. */
  baseNote: string;
  tdsMode: TdsMode;
  tdsRate: number;
  /** Permits only: true = section C (special area permit), false = section B. Unset = decided by the name. */
  special?: boolean;
  /**
   * How the Pricing Sheet lists this line (left column): its section, its name, whether it is an add-on under the
   * stay (meals / extras) and its position. Only used to list the "Cost breakdown items" like the sheet — never saved.
   */
  sheetSection?: SheetSection;
  sheetLabel?: string;
  sheetAddOn?: boolean;
  sheetSeq?: number;
  /** A tour leader line (listed after the group's lines of the same section). */
  sheetTl?: boolean;
  /** Guide lines only: the itinerary guide slot of every day in this line, to look up who was assigned. Never saved. */
  guideSlots?: GuideSlot[];
  /** Guide lines only: who is assigned (see guideAssignees). Never saved. */
  assignees?: string[];
}

/** One guide line of one day: the day's number on the booking and the line's position among that day's guides. */
export interface GuideSlot {
  dayNumber: number;
  index: number;
}

export const UNASSIGNED_GUIDE = 'Unassigned';

/**
 * Who is on a guide line, day by day: the guide picked on the Itinerary table (Guide column). A CEO / leader / escort line
 * with nobody picked takes the tour leader name typed for that day. Days with neither add "Unassigned" (listed last).
 */
export function guideAssignees(
  item: Pick<BudgetItem, 'label' | 'detail' | 'guideSlots'>,
  suppliers: { supplierType: string; dayNumber: number | null; supplierName: string; status?: string }[],
  /** Day number (as text) → the tour leader names typed for that day. */
  tourLeaderNames: Record<string, string[]> = {},
): string[] {
  const service = item.label.trim();
  const isLeader = /leader|ceo|escort/i.test(`${service} ${item.detail}`);
  const names: string[] = [];
  let unassigned = false;
  for (const { dayNumber, index } of item.guideSlots ?? []) {
    // Same pairing as the Itinerary table: the Nth guide of a day ↔ the Nth guide status row of that day.
    const row = suppliers.filter((r) => r.supplierType === 'guide' && r.dayNumber === dayNumber)[index];
    const saved = row && row.status !== 'cancelled' ? String(row.supplierName ?? '').trim() : '';
    // The row starts out with the service's own name — that is not a chosen person.
    let found = saved && saved.toLowerCase() !== service.toLowerCase() ? [saved] : [];
    if (!found.length && isLeader) found = (tourLeaderNames[String(dayNumber)] ?? []).map((n) => n.trim()).filter(Boolean);
    if (!found.length) unassigned = true;
    names.push(...found);
  }
  return uniqueAssignees(unassigned || !names.length ? [...names, UNASSIGNED_GUIDE] : names);
}

/** Each person once (whatever the letter case), "Unassigned" at the end. */
function uniqueAssignees(names: string[]): string[] {
  const byKey = new Map(names.map((n) => [n.toLowerCase(), n]));
  const unassigned = byKey.delete(UNASSIGNED_GUIDE.toLowerCase());
  return [...byKey.values(), ...(unassigned ? [UNASSIGNED_GUIDE] : [])];
}

/**
 * The name a guide line is shown under: "CEO – <who>" instead of "CEO – CEO". Takes one line, or several shown as one
 * row. null = not a guide line with known assignees (porters, other categories, still loading): show it as usual.
 */
export function guideTitle(items: Pick<BudgetItem, 'label' | 'detail' | 'assignees'>[]): string | null {
  if (!items[0]?.assignees) return null;
  const service = items[0].label.replace(/ \(removed\)$/, '').trim();
  const role = items[0].detail === 'Per day' ? '' : items[0].detail.trim();
  const prefix = !role || role.toLowerCase() === service.toLowerCase() ? service : `${service} – ${role}`;
  const removed = / \(removed\)$/.test(items[0].label) ? ' (removed)' : '';
  return `${prefix} – ${uniqueAssignees(items.flatMap((i) => i.assignees ?? [])).join(', ')}${removed}`;
}

/**
 * Qty and Base rate as shown on the page and in Excel. The saved `quantity` / `rate` are not changed by this.
 *  • Hotel rooms: Qty = the number of rooms; Base rate = one of each room type added up (double + single).
 *    The amount is still rooms × their own nett (saved rate = all rooms together).
 *  • Permits: Qty = the pax total.
 * `qtyPer` / `ratePer` turn a typed value back into the saved one: saved = typed ÷ per.
 */
export function shownFigures(item: Pick<BudgetItem, 'quantity' | 'paxMult' | 'rate' | 'roomLines'>) {
  const lines = item.roomLines ?? [];
  const rooms = lines.reduce((n, l) => n + l.qty, 0);
  if (!rooms) return { quantity: effectiveQty(item), rate: item.rate, qtyPer: Math.max(1, item.paxMult ?? 1), ratePer: 1 };
  const oneOfEach = lines.reduce((n, l) => n + l.nett, 0);
  const allRooms = lines.reduce((n, l) => n + l.qty * l.nett, 0);
  // No nett price at all: a typed rate is a price per room.
  const ratePer = allRooms > 0 ? oneOfEach / allRooms : 1 / rooms;
  return {
    quantity: Math.round(effectiveQty(item) * rooms * 1e6) / 1e6,
    rate: Math.round(item.rate * ratePer * 100) / 100,
    qtyPer: rooms,
    ratePer,
  };
}

export interface BudgetItemAmounts {
  /** quantity × days × rate */
  gross: number;
  tds: number;
  /** What is actually paid out. */
  payable: number;
}

/** Whole numbers only — the budget never shows decimals. */
const r2 = (n: number) => Math.round(n);

/** Quantity as it multiplies the rate: the quantity × the pax multiplier (permits). Everything else = its quantity. */
export const effectiveQty = (item: Pick<BudgetItem, 'quantity' | 'paxMult'>) =>
  // Rounded so that a typed total (saved as total ÷ pax) reads back as exactly what was typed.
  Math.round(Math.max(0, item.quantity) * Math.max(1, item.paxMult ?? 1) * 1e6) / 1e6;

export function computeItem(item: Pick<BudgetItem, 'quantity' | 'days' | 'rate' | 'tdsMode' | 'tdsRate'> & { paxMult?: number }): BudgetItemAmounts {
  const base = r2(effectiveQty(item) * Math.max(0, item.days) * Math.max(0, item.rate));
  const rate = Math.min(99.99, Math.max(0, item.tdsRate)) / 100;
  if (item.tdsMode === 'deduct') {
    const tds = r2(base * rate);
    return { gross: base, tds, payable: r2(base - tds) };
  }
  if (item.tdsMode === 'add_on') {
    const gross = rate > 0 ? r2(base / (1 - rate)) : base;
    return { gross, tds: r2(gross - base), payable: base };
  }
  return { gross: base, tds: 0, payable: base };
}

export interface BudgetTotals {
  sections: Record<BudgetSection, BudgetItemAmounts>;
  all: BudgetItemAmounts;
}

export function computeTotals(items: BudgetItem[]): BudgetTotals {
  const zero = (): BudgetItemAmounts => ({ gross: 0, tds: 0, payable: 0 });
  const sum = (a: BudgetItemAmounts, b: BudgetItemAmounts): BudgetItemAmounts => ({
    gross: r2(a.gross + b.gross), tds: r2(a.tds + b.tds), payable: r2(a.payable + b.payable),
  });
  const sections = Object.fromEntries(BUDGET_SECTIONS.map((x) => [x.key, zero()])) as Record<BudgetSection, BudgetItemAmounts>;
  let all = zero();
  for (const it of items) {
    const amt = computeItem(it);
    const sec = budgetSectionOfItem(it);
    sections[sec] = sum(sections[sec], amt);
    all = sum(all, amt);
  }
  return { sections, all };
}

// ── Cost-breakdown → candidates ──────────────────────────────────────────────
// A "candidate" is one line of the booking's cost breakdown, before its base price is looked up.

export interface BudgetCandidate {
  key: string;
  category: BudgetCategory;
  label: string;
  detail: string;
  dayNumber: number;
  /** Hotel stays only: the days this same stay was booked on (see BudgetItem.dayNumbers). */
  dayNumbers?: number[];
  /** Permits only: pax multiplier (see BudgetItem.paxMult). */
  paxMult?: number;
  quantity: number;
  days: number;
  /** Hotel rooms only (see BudgetItem.roomCategory). */
  roomCategory?: string;
  /** Which module holds the base price. `either` = try the service module first, then the vendor module. */
  recordKind: 'service' | 'vendor' | 'either' | 'none';
  recordId: string | null;
  /** The raw day selection this line came from. */
  sel: any;
  /** Guide lines only (see BudgetItem.guideSlots). */
  guideSlots?: GuideSlot[];
  /** How the Pricing Sheet lists this line (see BudgetItem.sheet*). */
  sheetSection: SheetSection;
  sheetLabel: string;
  sheetAddOn?: boolean;
  seq: number;
  tl?: boolean;
}

/** A pre / post night or an airport arrival / departure day — an additional booking, not a day of the main itinerary. */
export const isAdditionalDay = (day: any): boolean =>
  !!day && typeof day === 'object' && (day._nightExtension === 'pre' || day._nightExtension === 'post' || !!day._airportTransfer);

/** The room inventory / category of a hotel line (none picked = the first one, as the plan page shows it). */
const roomCategoryName = (h: any): string =>
  String(h?.selectedInventoryName || h?.hotelInventory?.[0]?.name || '').trim();

/** The hotel line's own rooms: room type name → how many. */
function ownRoomCounts(h: any): Map<string, number> {
  const counts = new Map<string, number>();
  const assigned = h?._assignedRoomTypes ?? h?._assignedRooms;
  for (const r of Array.isArray(assigned) ? assigned : []) {
    const name = String(r?.roomTypeName ?? '').trim();
    if (!name) continue;
    const q = Number(r?._quantity);
    counts.set(name, (counts.get(name) ?? 0) + (Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1));
  }
  return counts;
}

const roomKind = (n: string) => n.toLowerCase().match(/single|twin|double|triple|quad|family|suite|dorm/)?.[0] ?? n.toLowerCase();

/**
 * One hotel entered more than once on a day (one line per room category): each line keeps its OWN rooms, so the
 * booking's rooms are never charged once per line. Only booked rooms beyond what the lines hold together are added
 * (to the first line with that kind of room). Returns line index → rooms; hotels with a single line are not listed.
 */
function splitStayRooms(hotels: any[], booked: Map<string, number>): Map<number, Map<string, number>> {
  const byVendor = new Map<string, number[]>();
  hotels.forEach((h, i) => {
    if (!h?.vendorId || h._nightRoomsChosen === true || h._assignedPackages?.length || !ownRoomCounts(h).size) return;
    byVendor.set(String(h.vendorId), [...(byVendor.get(String(h.vendorId)) ?? []), i]);
  });
  const out = new Map<number, Map<string, number>>();
  const total = (m: Map<string, number>) => [...m.values()].reduce((s, n) => s + n, 0);
  for (const lines of byVendor.values()) {
    if (lines.length < 2) continue;
    lines.forEach((i) => out.set(i, ownRoomCounts(hotels[i])));
    let spare = total(booked) - lines.reduce((s, i) => s + total(out.get(i)!), 0);
    const bookedByKind = new Map<string, { name: string; count: number }>();
    for (const [name, count] of booked) {
      const k = roomKind(name);
      bookedByKind.set(k, { name, count: (bookedByKind.get(k)?.count ?? 0) + count });
    }
    for (const [kind, b] of bookedByKind) {
      if (spare <= 0) break;
      let held = 0;
      let target: { line: number; name: string } | null = null;
      for (const i of lines) {
        for (const [name, count] of out.get(i)!) {
          if (roomKind(name) !== kind) continue;
          held += count;
          target ??= { line: i, name };
        }
      }
      const extra = Math.min(spare, b.count - held);
      if (extra <= 0) continue;
      const rooms = out.get(target?.line ?? lines[0])!;
      const name = target?.name ?? b.name;
      rooms.set(name, (rooms.get(name) ?? 0) + extra);
      spare -= extra;
    }
  }
  return out;
}

/** Small stable hash (keeps line keys short and free of odd characters). */
const hashStr = (v: string) => {
  let h = 0;
  for (let i = 0; i < v.length; i++) h = (h * 31 + v.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
};

const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Lines for the itinerary's tour leaders have keys starting with this; they are put into the budget automatically. */
export const TOUR_LEADER_KEY_PREFIX = 'tl-';
export const isTourLeaderKey = (key: string) => key.startsWith(TOUR_LEADER_KEY_PREFIX);

/** The itinerary's tour leaders: how many, and the rooms they stay in (only when the itinerary has tour leaders). */
export interface BudgetTourLeaders {
  count: number;
  rooms: { roomTypeName?: string; capacity?: number; quantity?: number }[];
}

/** Pricing-sheet section + name of an activity supplier line (Partner Inbound / ticked packages / plain supplier). */
function supplierSheet(s: any, inbound: boolean): { sheetSection: SheetSection; sheetLabel: string } {
  if (inbound) return { sheetSection: 'inbound', sheetLabel: `${s.vendorName} – Partner Inbound` };
  const pkgNames: string[] = (Array.isArray(s?._assignedPackages) ? s._assignedPackages : [])
    .filter((p: any) => p && (p.packageId != null || p.packageName))
    .map((p: any) => String(p.packageName ?? 'Package'));
  if (pkgNames.length) return { sheetSection: 'supplier', sheetLabel: `${s.vendorName} – Package: ${pkgNames.join(', ')}` };
  return { sheetSection: 'supplier', sheetLabel: s.activityName ? `${s.vendorName} – ${s.activityName}` : String(s.vendorName ?? 'Activity supplier') };
}

/** One cost-breakdown line the budget asks about: "does the Pricing Sheet price this above 0?" (activities are not asked). */
export interface BudgetLineRef {
  kind: 'room' | 'meal' | 'package' | 'transport' | 'airline' | 'guide' | 'permit' | 'supplier' | 'tl-room' | 'tl-permit' | 'tl-supplier';
  day: any;
  sel: any;
  /** `meal` only: the meal / extra. */
  meal?: any;
  /** `package` only: the hotel package. */
  pkg?: any;
  /** `tl-room` only: the tour leader room. */
  room?: any;
}

// ── Guide groups → TDS ───────────────────────────────────────────────────────

/** TDS % of a guide service's group (Service module): RMT Regular (GDE-G1) 1%, Freelance (GDE-G2) 15%, else null. */
export function guideGroupTdsRate(name?: string | null, code?: string | null): number | null {
  const key = (v?: string | null) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  // The code decides when there is one; the name is for records without a readable code.
  if (key(code) === 'gdeg1') return 1;
  if (key(code) === 'gdeg2') return 15;
  if (key(name).includes('rmtregular')) return 1;
  if (key(name).includes('freelance')) return 15;
  return null;
}

/**
 * Reads every priced line of the booking's days — the same selections the Cost Breakdown prices.
 * When the itinerary has tour leaders, their hotel rooms, permits and activity suppliers are listed as well (one line
 * each, quantity = the number of tour leaders / tour leader rooms), the same items the tour leader costing covers.
 */
export function collectBudgetCandidates(
  days: any[],
  paxSize: number,
  tourLeaders?: BudgetTourLeaders | null,
  /** The agents the pricing sheet is priced for (a hotel row says "Agent Price" when one of them has a markup on it). */
  agentNames: string[] = [],
  /**
   * The rooms the booking's pax were actually put in (Edit / Amend → Room sharing: "3 × Twin Room, 1 × Double Room").
   * When there are any, every hotel stay is priced for THESE rooms — the same rule the booking page's "No. of Rooms"
   * column follows — instead of the itinerary's own default rooms.
   */
  bookedRooms: { roomTypeName?: string | null }[] = [],
  /**
   * Lines the Pricing Sheet shows as 0 for the booking's pax are left out (activities are always listed, so the user can
   * still add them). Not given → every line is listed.
   */
  isPriced: (line: BudgetLineRef) => boolean = () => true,
): BudgetCandidate[] {
  const pax = Math.max(1, paxSize || 1);
  // Booked rooms by type, e.g. [{ name: 'Twin Room', count: 3 }, { name: 'Double Room', count: 1 }].
  const bookedCounts = new Map<string, number>();
  for (const r of bookedRooms ?? []) {
    const n = String(r?.roomTypeName ?? '').trim();
    if (n) bookedCounts.set(n, (bookedCounts.get(n) ?? 0) + 1);
  }
  const out: BudgetCandidate[] = [];
  /** Hotel stays already listed, by stay id — so the same stay on another day is merged into the first line. */
  const stays = new Map<string, BudgetCandidate>();
  /**
   * Lines that repeat over several days (permit, guide, flight, transport, activity supplier) are ONE line: quantity 1,
   * days = how many days it appears on. The same item picked twice on one SAME day stays two lines.
   * The first occurrence keeps its own key, so a budget saved with a single-day line still matches it.
   */
  const merged = new Map<string, BudgetCandidate>();
  const lanes = new Map<string, number>();
  const porterDays = new Set<string>();
  const pushMerged = (idBase: string, cand: BudgetCandidate) => {
    const dayKey = `${idBase}@${cand.dayNumber}`;
    const lane = lanes.get(dayKey) ?? 0;
    lanes.set(dayKey, lane + 1);
    const seen = merged.get(`${idBase}#${lane}`);
    if (seen) {
      seen.days += 1;
      if (cand.guideSlots) seen.guideSlots = [...(seen.guideSlots ?? []), ...cand.guideSlots];
      seen.dayNumbers = [...(seen.dayNumbers ?? []), cand.dayNumber];
      return;
    }
    merged.set(`${idBase}#${lane}`, cand);
    out.push(cand);
  };
  const tlCount = Math.max(0, Math.floor(Number(tourLeaders?.count) || 0));
  const tlRooms = tlCount > 0 && Array.isArray(tourLeaders?.rooms) ? tourLeaders!.rooms : [];

  // Same wording / order as the Pricing Sheet's left column, so the item names read exactly the same.
  const usesAgentPrice = (h: any) =>
    agentNames.length > 0 && !!(h?.agentPricing as Array<{ agent: string }> | null | undefined)?.some((ap) => agentNames.includes(ap.agent));
  const seqOf = (di: number, si: number, part = 0) => (di * 1000 + si) * 1000 + part;

  // Only the trip's own (main itinerary) days are budgeted: pre / post nights and airport arrival / departure days are
  // additional bookings and stay out of this budget (they are costed on their own). Day numbers count the main days only.
  let mainDayCount = 0;
  (days ?? []).forEach((day: any, di: number) => {
    if (isAdditionalDay(day)) return;
    const dayNumber = ++mainDayCount;

    // The day's room lines: one per hotel + room category (+ season / rate), filled below, listed after the loop.
    const dayRooms = new Map<string, { h: any; si: number; rooms: Map<string, number>; category: string; basis: string; hasList: boolean; lines: number }>();
    const splitRooms = splitStayRooms(day.hotelSelections ?? [], bookedCounts);

    (day.hotelSelections ?? []).forEach((h: any, si: number) => {
      if (!h?.vendorId) return;
      const assigned = h._assignedRoomTypes ?? h._assignedRooms;
      // Room names with how many rooms of each. Not assigned at all → the sheet prices one default room.
      const rooms = new Map<string, number>();
      if (Array.isArray(assigned)) {
        for (const r of assigned) {
          const name = String(r?.roomTypeName ?? '').trim();
          if (!name) continue;
          // `_quantity` = how many rooms of this type (the plan page's room picker / the Cost Breakdown use it).
          const q = Number(r?._quantity);
          rooms.set(name, (rooms.get(name) ?? 0) + (Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1));
        }
      } else {
        rooms.set('', 1);
      }
      // Rooms the booking really holds. Follows the booking page's rule: not for a package stay, a pre / post night with
      // its own rooms, a stay whose rooms were deliberately left empty, or a services-only line next to the real stay.
      const assignedNames = (list: unknown): string[] =>
        Array.isArray(list) ? list.map((r: any) => String(r?.roomTypeName ?? '').trim()).filter(Boolean) : [];
      const ownNames = assignedNames(assigned);
      const isPackageStay = Array.isArray(h?._assignedPackages) && h._assignedPackages.length > 0;
      const hasOwnRooms = h?._nightRoomsChosen === true;
      const dayHasRoomStay = ((day.hotelSelections ?? []) as any[]).some((o, oi) => oi !== si && assignedNames(o?._assignedRoomTypes ?? o?._assignedRooms).length > 0);
      const noRoomSelected = !isPackageStay && !hasOwnRooms && Array.isArray(assigned) && ownNames.length === 0;
      const isServicesOnly = dayHasRoomStay && ownNames.length === 0 && !(Array.isArray(h?._nightRooms) && h._nightRooms.length > 0);
      const split = splitRooms.get(si);
      const useBooked = !split && bookedCounts.size > 0 && !isPackageStay && !hasOwnRooms && !noRoomSelected && !isServicesOnly;
      if (useBooked) {
        // The room sharing names rooms by type ("Twin Room"); the rates are by tier ("Twin EP"). Use the tier the stay was
        // costed with for that kind of room (twin / double / single…); when the stay has none, the name is tried as it is.
        const kindOf = (n: string) => n.toLowerCase().match(/single|twin|double|triple|quad|family|suite|dorm/)?.[0] ?? '';
        const ownCounts = new Map<string, number>();
        if (Array.isArray(assigned)) {
          for (const r of assigned) {
            const n = String(r?.roomTypeName ?? '').trim();
            if (!n) continue;
            const q = Number(r?._quantity);
            ownCounts.set(n, (ownCounts.get(n) ?? 0) + (Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1));
          }
        }
        rooms.clear();
        for (const [bookedName, bookedQty] of bookedCounts) {
          const tier =
            ownNames.find((n) => n.toLowerCase() === bookedName.toLowerCase()) ??
            (kindOf(bookedName) ? ownNames.find((n) => kindOf(n) === kindOf(bookedName)) : undefined) ??
            bookedName;
          // Like the booking page: the stay's own quantity wins when it is higher than the room sharing's.
          rooms.set(tier, (rooms.get(tier) ?? 0) + Math.max(bookedQty, ownCounts.get(bookedName) ?? 0));
        }
      }
      if (split) {
        rooms.clear();
        split.forEach((count, name) => rooms.set(name, count));
      }
      // Room category = the hotel's room inventory the rooms were picked from (e.g. "Deluxe 1").
      const category = String(h.selectedInventoryName ?? '').trim();
      const basis = usesAgentPrice(h) ? 'Agent Price' : 'Selling Price';
      const inventoryLabel = String(h.selectedInventoryName ?? h.hotelInventory?.[0]?.name ?? '').trim();
      // A package that names a room category covers the room: the stay's room line is not charged on top of the
      // package's per-person line (same rule as the pricing sheet).
      const roomCoveredByPackage = (Array.isArray(h._assignedPackages) ? h._assignedPackages : []).some((p: any) => packageCoversRoom(p));
      // Left out → the package line carries the stay, or the sheet prices the room at 0.
      if (!roomCoveredByPackage && isPriced({ kind: 'room', day, sel: h })) {
        // Room types of the same category share one line; a different category gets its own line.
        const groupKey = [
          String(h.vendorId), roomCategoryName(h), String(h._selectedSeasonName ?? ''), String(h._rateValidityId ?? ''), basis,
        ].join('|');
        const seen = dayRooms.get(groupKey);
        if (seen) {
          seen.lines += 1;
          rooms.forEach((count, name) => seen.rooms.set(name, (seen.rooms.get(name) ?? 0) + count));
        } else {
          dayRooms.set(groupKey, { h, si, rooms: new Map(rooms), category, basis, hasList: Array.isArray(assigned) || useBooked, lines: 1 });
        }
      }
      const selectedIds: string[] = h._selectedMealExtraIds ?? [];
      let mealRank = 0;
      for (const m of (h._vendorMealExtras ?? []) as any[]) {
        const id = m?.id ?? m?.name;
        if (!selectedIds.includes(id)) continue;
        if (!isPriced({ kind: 'meal', day, sel: h, meal: m })) continue;
        out.push({
          key: `meal:${di}:${si}:${String(id)}`, category: 'meal',
          label: `${h.vendorName ?? 'Hotel'} – ${m?.name ?? 'Meal / Extra'}`, detail: `${m?.unit ?? 'per person'}`,
          dayNumber, quantity: 1, days: 1, recordKind: 'vendor', recordId: h.vendorId, sel: { ...h, _mealName: m?.name },
          sheetSection: 'hotel', sheetLabel: `${h.vendorName ?? 'Hotel'} – ${m?.name ?? 'Meal / Extra'} (Meal/Extra) · ${basis}`,
          sheetAddOn: true, seq: seqOf(di, si, 600 + mealRank++),
        });
      }
      // Packages ticked on the stay (with at least one pricing row selected) — priced per person at the package's nett rate.
      const pkgs: any[] = Array.isArray(h._assignedPackages) ? h._assignedPackages : [];
      pkgs.forEach((pkg: any, pi: number) => {
        if (!(pkg?.selectedPricingRowIds?.length > 0 && pkg?.pricingRows?.length > 0)) return;
        if (!isPriced({ kind: 'package', day, sel: h, pkg })) return;
        out.push({
          key: `package:${di}:${si}:${pi}`, category: 'hotel',
          label: `${h.vendorName ?? 'Hotel'} – ${pkg.packageName ?? 'Package'}`, detail: 'Package · per person',
          dayNumber, quantity: 1, days: 1, recordKind: 'vendor', recordId: h.vendorId, sel: { ...h, _pkg: pkg },
          sheetSection: 'hotel', sheetLabel: `${h.vendorName ?? 'Hotel'} – Package: ${pkg.packageName ?? 'Package'} · ${basis}`,
          seq: seqOf(di, si, 300 + pi),
        });
      });
    });

    // One line per hotel stay + room category: its room types are priced together (rooms × nett, summed).
    // The same stay on several days is merged into one line; its `days` = how many times it was booked.
    for (const { h, si, rooms, category, basis, hasList, lines } of dayRooms.values()) {
      const roomList = [...rooms.entries()].map(([name, count]) => ({ name, count }));
      const stayId = [
        String(h.vendorId), category, String(h._selectedSeasonName ?? ''), String(h._rateValidityId ?? ''), basis,
        roomList.map((r) => `${r.name}x${r.count}`).sort().join('+'),
      ].join('|');
      const existing = stays.get(stayId);
      if (existing) {
        existing.days += 1;
        existing.dayNumbers = [...(existing.dayNumbers ?? []), dayNumber];
        continue;
      }
      const shownCategory = roomCategoryName(h);
      const roomsText = roomList.filter((r) => r.name).map((r) => `${r.count} × ${r.name}`).join(' + ');
      // The sheet's room row names every room type of the stay: "Hotel – Inventory / Double BB, Single BB · Selling Price".
      const roomLabel = hasList ? [...rooms.keys()].filter(Boolean).join(', ') : '';
      const cand: BudgetCandidate = {
        key: `hotel:${di}:${si}:${stayId.length}-${hashStr(stayId)}`, category: 'hotel',
        label: String(h.vendorName ?? 'Hotel'),
        detail: `${[shownCategory, roomsText].filter(Boolean).join(' · ') || 'Room'} · per night`,
        roomCategory: shownCategory || undefined,
        dayNumber, dayNumbers: [dayNumber], quantity: 1, days: 1, recordKind: 'vendor', recordId: h.vendorId,
        // Two lines joined here: name the category, so both are priced from that category's rates.
        sel: { ...h, ...(lines > 1 ? { selectedInventoryName: shownCategory } : {}), _roomGroup: roomList },
        sheetSection: 'hotel',
        sheetLabel: `${h.vendorName ?? 'Hotel'}${roomLabel ? ` – ${shownCategory ? `${shownCategory} / ` : ''}${roomLabel}` : ''} · ${basis}`,
        seq: seqOf(di, si, 0),
      };
      stays.set(stayId, cand);
      out.push(cand);
    }

    (day.transportSelections ?? []).forEach((t: any, si: number) => {
      if (!t?.vendorId || !isPriced({ kind: 'transport', day, sel: t })) return;
      pushMerged(`transport|${String(t.vendorId)}|${String(t.vehicleTypeId ?? '')}|${String(t.vehicleTypeName ?? '')}`, {
        key: `transport:${di}:${si}`, category: 'transport',
        label: String(t.vendorName ?? 'Transport'), detail: t.vehicleTypeName ? String(t.vehicleTypeName) : 'Vehicle',
        dayNumber, dayNumbers: [dayNumber], quantity: 1, days: 1, recordKind: 'either', recordId: t.vendorId, sel: t,
        sheetSection: 'transport', sheetLabel: String(t.vendorName ?? 'Transport'), seq: seqOf(di, si),
      });
    });

    (day.airlineSelections ?? []).forEach((a: any, si: number) => {
      if (!a?.vendorId || !isPriced({ kind: 'airline', day, sel: a })) return;
      pushMerged(`airline|${String(a.vendorId)}|${String(a.sectorId ?? '')}|${String(a.sectorName ?? '')}|${String(a._selectedAirlineType ?? '')}`, {
        key: `airline:${di}:${si}`, category: 'airline',
        label: `${a.vendorName ?? 'Flight'}${a.sectorName ? ` – ${a.sectorName}` : ''}`, detail: 'Per person',
        dayNumber, dayNumbers: [dayNumber], quantity: 1, days: 1, recordKind: 'either', recordId: a.vendorId, sel: a,
        sheetSection: 'airline', sheetLabel: `${a.vendorName}${a.sectorName ? ` – ${a.sectorName}` : ''}`, seq: seqOf(di, si),
      });
    });

    (day.guideSelections ?? []).forEach((g: any, si: number) => {
      if (!g?.serviceId || !isPriced({ kind: 'guide', day, sel: g })) return;
      // Guide: quantity × days × base rate. Porter: one porter per 2 pax (10 pax → 5, 11 pax → 6).
      const porter = isPorterGuideSelection(g);
      const quantity = porter ? Math.ceil(pax / 2) : Math.max(1, Math.floor(Number(g._guideQty) || 1));
      const guideId = `guide|${String(g.serviceId)}|${String(g.roleId ?? '')}|${String(g.roleName ?? '')}|${String(g.serviceName ?? '')}`;
      // The porter quantity already covers the whole group, so the same porter picked twice on a day counts once.
      if (porter) {
        const seenKey = `${guideId}@${dayNumber}`;
        if (porterDays.has(seenKey)) return;
        porterDays.add(seenKey);
      }
      pushMerged(`${guideId}|${quantity}`, {
        key: `guide:${di}:${si}`, category: 'guide',
        label: String(g.serviceName ?? 'Guide / Staff'), detail: g.roleName ? String(g.roleName) : 'Per day',
        dayNumber, dayNumbers: [dayNumber], quantity, days: 1, recordKind: 'service', recordId: g.serviceId, sel: g,
        // The booking's own day number (pre / post nights counted), which the guide status rows are filed under.
        guideSlots: porter ? undefined : [{ dayNumber: Number(day.dayNumber ?? di + 1), index: si }],
        sheetSection: 'guide', sheetLabel: `${g.serviceName}${g.roleName ? ` – ${g.roleName}` : ''}`, seq: seqOf(di, si),
      });
    });

    (day.permitSelections ?? []).forEach((p: any, si: number) => {
      if (!p?.serviceId || !isPriced({ kind: 'permit', day, sel: p })) return;
      // The same permit on several days is ONE line: quantity 1, days = how many days it appears, × pax.
      const cand: BudgetCandidate = {
        key: `permit:${di}:${si}`, category: 'permit',
        label: p.permitName ? `${p.serviceName} – ${p.permitName}` : String(p.serviceName ?? 'Permit'), detail: 'Per person',
        dayNumber, dayNumbers: [dayNumber], paxMult: pax, quantity: 1, days: 1, recordKind: 'service', recordId: p.serviceId, sel: p,
        sheetSection: 'permit', sheetLabel: p.permitName ? `${p.serviceName} – ${p.permitName}` : String(p.serviceName ?? 'Permit'), seq: seqOf(di, si),
      };
      pushMerged(`permit|${String(p.serviceId)}|${String(p.permitName ?? '')}`, cand);
    });

    (day.activitySelections ?? []).forEach((ac: any, si: number) => {
      if (!ac?.activityId) return;
      out.push({
        key: `activity:${di}:${si}`, category: 'activity',
        label: String(ac.activityName ?? 'Activity'), detail: 'Per person',
        dayNumber, quantity: 1, days: 1,
        recordKind: ac._serviceId ? 'service' : 'none', recordId: ac._serviceId ?? null, sel: ac,
        sheetSection: 'activity', sheetLabel: String(ac.activityName ?? 'Activity'), seq: seqOf(di, si),
      });
    });

    (day.activitySupplierSelections ?? []).forEach((s: any, si: number) => {
      if (!s?.vendorId || !isPriced({ kind: 'supplier', day, sel: s })) return;
      const inbound = s._isPartnerInbound === true;
      const pkgIds = (Array.isArray(s?._assignedPackages) ? s._assignedPackages : []).map((x: any) => `${x?.packageId ?? ''}:${x?.packageName ?? ''}`).join(',');
      pushMerged(`supplier|${String(s.vendorId)}|${inbound ? 1 : 0}|${String(s.activityName ?? '')}|${pkgIds}`, {
        key: `supplier:${di}:${si}`, category: 'activity',
        label: `${s.vendorName ?? 'Activity supplier'}${inbound ? ' – Partner Inbound' : ''}`, detail: 'Per person',
        dayNumber, dayNumbers: [dayNumber], quantity: pax, days: 1,
        // Partner Inbound prices are typed by hand on the itinerary — there is no base price on a record.
        recordKind: inbound ? 'none' : 'vendor', recordId: inbound ? null : s.vendorId, sel: s,
        ...supplierSheet(s, inbound), seq: seqOf(di, si),
      });
    });

    // ── Tour leaders (only when the itinerary has them) ──
    if (tlCount > 0) {
      // Tour leader rooms — the hotels of the day, for the rooms the tour leaders stay in.
      (day.hotelSelections ?? []).forEach((h: any, si: number) => {
        if (!h?.vendorId || h._tourLeaderExcluded || h._tourLeaderZeroed) return;
        const category = String(h.selectedInventoryName ?? '').trim();
        tlRooms.forEach((r, ri) => {
          const roomName = String(r?.roomTypeName ?? '').trim();
          const qty = Math.max(1, Math.floor(Number(r?.quantity) || 1));
          if (!isPriced({ kind: 'tl-room', day, sel: h, room: r })) return;
          out.push({
            key: `tl-hotel:${di}:${si}:${ri}`, category: 'hotel',
            label: `Tour leader – ${String(h.vendorName ?? 'Hotel')}`,
            detail: `${[category, roomName].filter(Boolean).join(' · ') || 'Room'} · per room per night`,
            roomCategory: roomCategoryName(h) || undefined,
            dayNumber, quantity: qty, days: 1, recordKind: 'vendor', recordId: h.vendorId, sel: { ...h, _roomName: roomName },
            sheetSection: 'hotel', sheetLabel: `Tour leader – ${String(h.vendorName ?? 'Hotel')}`, tl: true, seq: seqOf(di, si, 900 + ri),
          });
        });
      });

      (day.permitSelections ?? []).forEach((p: any, si: number) => {
        if (!p?.serviceId || p._tourLeaderExcluded || p._tourLeaderZeroed) return;
        if (!isPriced({ kind: 'tl-permit', day, sel: p })) return;
        out.push({
          key: `tl-permit:${di}:${si}`, category: 'permit',
          label: `Tour leader – ${p.permitName ? `${p.serviceName} – ${p.permitName}` : String(p.serviceName ?? 'Permit')}`,
          detail: `× ${tlCount} · per person`,
          dayNumber, quantity: tlCount, days: 1, recordKind: 'service', recordId: p.serviceId, sel: p,
          sheetSection: 'permit', sheetLabel: `Tour leader – ${p.permitName ? `${p.serviceName} – ${p.permitName}` : String(p.serviceName ?? 'Permit')}`,
          tl: true, seq: seqOf(di, si),
        });
      });

      (day.activitySupplierSelections ?? []).forEach((s: any, si: number) => {
        if (!s?.vendorId || s._tourLeaderExcluded || s._tourLeaderZeroed) return;
        if (!isPriced({ kind: 'tl-supplier', day, sel: s })) return;
        const inbound = s._isPartnerInbound === true;
        out.push({
          key: `tl-supplier:${di}:${si}`, category: 'activity',
          label: `Tour leader – ${s.vendorName ?? 'Activity supplier'}${inbound ? ' – Partner Inbound' : ''}`,
          detail: `× ${tlCount} · per person`,
          dayNumber, quantity: tlCount, days: 1,
          recordKind: inbound ? 'none' : 'vendor', recordId: inbound ? null : s.vendorId, sel: s,
          sheetSection: inbound ? 'inbound' : 'supplier', sheetLabel: `Tour leader – ${s.vendorName ?? 'Activity supplier'}${inbound ? ' – Partner Inbound' : ''}`,
          tl: true, seq: seqOf(di, si),
        });
      });
    }
  });

  return out;
}

// ── Base-price lookup ────────────────────────────────────────────────────────

export interface BaseLookupContext {
  nprPerUsd: number;
  paxSize: number;
  tourLeaderCount: number;
  /** The booking's departure date — picks which validity period of a guide rate applies. Unknown = today. */
  departureDate?: string | null;
  /** Partner group id → code, for guide services whose group name alone does not say the TDS. */
  groupCodes?: Map<string, string>;
}

interface Priced {
  rate: number;
  source: BaseSource;
  note: string;
  /** Overrides the candidate's quantity when the record decides it (e.g. how many vehicles). */
  quantity?: number;
  detail?: string;
  /** Hotel stay: the rooms with their nett price (the rate above is their sum). */
  roomLines?: BudgetRoomLine[];
}

const toNpr = (amount: number, currency: string | null | undefined, nprPerUsd: number) =>
  String(currency ?? 'NPR').toUpperCase() === 'USD' ? amount * nprPerUsd : amount;

const MISSING = (note: string): Priced => ({ rate: 0, source: 'missing', note });

const normName = (v: unknown) => String(v ?? '').trim().toLowerCase();
const isExtraBedName = (v: unknown) => normName(v).includes('extra');

/**
 * Hotel room → the NETT price of the room the stay picked, read from the vendor module.
 *
 * How the vendor stores it: `roomTypeRates[]` has one entry per room category (inventory slot, e.g. "Deluxe 1"),
 * each with `seasons[]`, and every season holds `nettPayable { "Single BB": 4000, "Double BB": 6500 … }`.
 * A stay stores the slot (`selectedInventoryName`), the season (`_selectedSeasonName`) and the room type
 * (`_assignedRoomTypes[].roomTypeName` = the tier name, e.g. "Double BB"). So: slot → season → tier → nett.
 * The rate validity the stay was priced on (`_rateValidityId`) is applied first.
 */
function priceHotelRoom(c: BudgetCandidate, record: any, ctx: BaseLookupContext, where: string, src: BaseSource): Priced {
  const vendor = applyRateValidity(record, c.sel?._rateValidityId);
  const entries: any[] = Array.isArray(vendor?.roomTypeRates) ? vendor.roomTypeRates : [];
  if (!entries.length) return MISSING(`${where}: the hotel has no room rates`);

  // Seasons of one rate entry, as {name, dateFrom, dateTo, tiers:{tier → nett}} (same shape the itinerary builds).
  const seasonsOf = (r: any) => {
    const list: any[] = Array.isArray(r?.seasons) && r.seasons.length > 0 ? r.seasons : [{ name: 'Default', nettPayable: r?.nettPayable ?? {} }];
    return list.map((s: any) => ({
      name: s?.name ?? 'Default', dateFrom: s?.dateFrom, dateTo: s?.dateTo,
      roomTypes: Object.keys(s?.nettPayable ?? {}).map((tier) => ({ roomTypeName: tier, nettPayable: { [tier]: num(s.nettPayable[tier]) } })),
    }));
  };

  // Room category: the entries of the chosen inventory slot; no match → every entry (same fallback as the itinerary).
  const slot = normName(c.sel?.selectedInventoryName);
  const slotEntries = slot ? entries.filter((r) => normName(r?.roomTypeName) === slot) : [];
  const pool = slotEntries.length ? slotEntries : entries;
  // uniqueSeasons() = the same de-duplication / renaming the plan page applies, so `_selectedSeasonName` lines up.
  const seasons = uniqueSeasons(pool.flatMap((r) => seasonsOf(r)));

  // Season: the one chosen on the stay, else the first (same as the itinerary costing).
  const seasonName = String(c.sel?._selectedSeasonName ?? '');
  const chosen = (seasonName ? seasons.find((s: any) => s.name === seasonName) : null) ?? seasons[0];
  const ordered = chosen ? [chosen, ...seasons.filter((s: any) => s !== chosen)] : seasons;

  // Room type (tier): exact name; none assigned → the first real room of the season (not an extra bed).
  const tier = normName(c.sel?._roomName);
  for (const season of ordered) {
    const types: any[] = season.roomTypes ?? [];
    const kind = tier.match(/single|twin|double|triple|quad|family|suite|dorm/)?.[0] ?? '';
    const hit = tier
      // Exact tier name; a room-sharing name that is not a tier ("Twin Room") falls back to the tier of the same kind.
      ? (types.find((t) => normName(t.roomTypeName) === tier) ??
          (kind ? types.find((t) => !isExtraBedName(t.roomTypeName) && normName(t.roomTypeName).includes(kind) && num(t.nettPayable?.[t.roomTypeName]) > 0) : undefined))
      : (types.find((t) => !isExtraBedName(t.roomTypeName) && num(t.nettPayable?.[t.roomTypeName]) > 0) ?? types.find((t) => num(t.nettPayable?.[t.roomTypeName]) > 0));
    if (!hit) continue;
    const nett = num(hit.nettPayable?.[hit.roomTypeName]);
    if (!nett) continue;
    const currency = vendor?.currency ?? record?.currency ?? c.sel?.vendorCurrency;
    return {
      rate: toNpr(nett, currency, ctx.nprPerUsd), source: src,
      note: `${where} · nett rate, ${hit.roomTypeName}${seasons.length > 1 ? ` (${season.name})` : ''}`,
    };
  }
  return MISSING(`${where}: no nett rate for ${c.sel?._roomName ? `“${c.sel._roomName}”` : 'the room'}`);
}

/**
 * Hotel stay → the TOTAL base rate of all its rooms: Σ (rooms of a type × that room type's nett price).
 * e.g. 3 twin at 10 + 1 single at 8 = 38. The budget line then charges  38 × days  (quantity = 1).
 * A room type with no nett price is left out of the sum and named in the note (and shown as missing when none is priced).
 */
function priceHotelStay(c: BudgetCandidate, record: any, ctx: BaseLookupContext, where: string, src: BaseSource): Priced {
  const group: { name: string; count: number }[] = c.sel._roomGroup;
  let total = 0;
  const lines: BudgetRoomLine[] = [];
  const unpriced: string[] = [];
  for (const g of group) {
    const p = priceHotelRoom({ ...c, sel: { ...c.sel, _roomName: g.name } }, record, ctx, where, src);
    if (p.source === 'missing') {
      unpriced.push(g.name || 'room');
      lines.push({ name: g.name || 'Room', qty: g.count, nett: 0 });
      continue;
    }
    total += g.count * Math.round(p.rate);
    lines.push({ name: g.name || 'Room', qty: g.count, nett: Math.round(p.rate) });
  }
  if (unpriced.length === group.length) {
    return { ...MISSING(`${where}: no nett rate for ${unpriced.map((n) => `“${n}”`).join(', ')}`), roomLines: lines };
  }
  const sum = lines.map((l) => `${l.qty} × ${l.nett}`).join(' + ');
  return {
    rate: Math.round(total), source: src, roomLines: lines,
    note: `${where} · nett rate: ${sum} = ${Math.round(total)} per night${unpriced.length ? ` — no nett rate for ${unpriced.join(', ')}, not included` : ''}`,
  };
}

/** The vendor's package list, in the order the plan page numbers them (its ids are the index when a package has none). */
const vendorPackagesOf = (vendor: any): any[] =>
  ((vendor?.additionalProducts ?? vendor?.packages ?? []) as any[]).filter(
    (p: any) => p?.unit === '__package__' || (p?.unit == null && p?.pricing),
  );

/**
 * Per-person nett of the rows ticked on a stay's package, picked with the itinerary's own rule
 * (packageCostPerPax: single / twin-double / pax-group rows). `rows` = {id, label, nett}. Returns 0 when none has a nett.
 */
function nettOfTickedRows(pkg: any, rows: { id: string; label: string; nett: number }[], tickedIds: string[], paxSize: number): number {
  const chosen = rows.filter((r) => tickedIds.includes(r.id));
  if (!chosen.length) return 0;
  // Raw nett in the vendor's own currency (isGit = isFit = false, no agent → the row's nett; rate 1 = no conversion).
  const picked = packageCostPerPax(
    {
      vendorCurrency: 'USD',
      _assignedPackages: [{ packageId: pkg?.packageId, selectedPricingRowIds: chosen.map((r) => r.id), pricingRows: rows.map((r) => ({ ...r, fit: 0, git: 0 })) }],
    },
    Math.max(1, paxSize), false, false, 1, null, null,
  );
  // The picked row may be one with no nett typed in — then use the first ticked row that has one.
  return picked > 0 ? picked : (chosen.find((r) => r.nett > 0)?.nett ?? 0);
}

/**
 * Hotel package → the NETT price of the package ticked on the stay, read from the vendor module
 * (vendor.additionalProducts with unit "__package__", each with `pricing[]` rows {label, nett…}). Per person.
 *
 * Looks the package up in the rates the stay was priced on (its rate validity), then in the vendor's base rates —
 * by package id, then by package name — and takes the pricing row(s) ticked on the stay (by id, then by label).
 * Only when the vendor no longer has that package does it use the nett saved on the stay itself.
 */
interface PackageLookupOpts {
  /** Activity suppliers: no pricing row ticked on the package → use all of the package's rows (picked by pax) instead of giving up. */
  allRowsIfNoneTicked?: boolean;
  /** Activity suppliers: also look in the vendor's other rate validities, and never take a package just because it has the same position. */
  supplier?: boolean;
}

function priceHotelPackage(c: BudgetCandidate, record: any, ctx: BaseLookupContext, where: string, src: BaseSource, opts: PackageLookupOpts = {}): Priced {
  const pkg = c.sel?._pkg ?? {};
  const ticked: string[] = (pkg.selectedPricingRowIds ?? []).map(String);
  const savedRows: { id: string; label: string; nett: number }[] = ((pkg.pricingRows ?? []) as any[]).map((r: any) => ({
    id: String(r?.id ?? ''), label: String(r?.label ?? ''), nett: num(r?.nett),
  }));
  const tickedLabels = new Set(savedRows.filter((r) => ticked.includes(r.id)).map((r) => normName(r.label)));
  const currencyOf = (v: any) => v?.currency ?? record?.currency ?? c.sel?.vendorCurrency;

  // The vendor views to try: the validity the stay was priced on first, then the base rates.
  const views: any[] = [applyRateValidity(record, c.sel?._rateValidityId)];
  if (views[0] !== record) views.push(record);
  if (opts.supplier && record) {
    // A supplier's packages can sit in one of its dated rate validities rather than the base rates.
    const extra: any[] = Array.isArray(record.rateValidities) ? record.rateValidities : [];
    for (const v of extra) {
      if (!v?.id) continue;
      const view = applyRateValidity(record, String(v.id));
      if (view && !views.includes(view)) views.push(view);
    }
  }

  let foundPackage = false;
  for (const vendor of views) {
    const products = vendorPackagesOf(vendor);
    let idx = products.findIndex((p, i) => pkg.packageId != null && String(p?.id ?? i) === String(pkg.packageId));
    // The id is just the package's position — if the vendor re-ordered packages, the name is the reliable key.
    if (idx < 0 || (pkg.packageName && normName(products[idx]?.name) !== normName(pkg.packageName))) {
      const byName = products.findIndex((p) => normName(p?.name) === normName(pkg.packageName));
      if (byName >= 0) idx = byName;
      // Suppliers: the id is only a position — a package with a different name at that position is another package.
      else if (opts.supplier && idx >= 0 && pkg.packageName) idx = -1;
    }
    if (idx < 0) continue;
    foundPackage = true;

    // Same synthetic row ids the plan page generates, so the ticked rows can be matched.
    const rows = ((products[idx].pricing ?? []) as any[]).map((r: any, ri: number) => ({
      id: String(r?.id ?? `${idx}-${ri}`), label: String(r?.label ?? ''), nett: num(r?.nett),
    }));
    let ids = rows.filter((r) => ticked.includes(r.id)).map((r) => r.id);
    // Row ids drifted (or the labels were edited on the stay) — match the ticked rows by label.
    if (!ids.length || (tickedLabels.size > 0 && !rows.some((r) => ids.includes(r.id) && tickedLabels.has(normName(r.label))))) {
      const byLabel = rows.filter((r) => tickedLabels.has(normName(r.label))).map((r) => r.id);
      if (byLabel.length) ids = byLabel;
    }
    if (!ids.length && opts.allRowsIfNoneTicked) ids = rows.map((r) => r.id);
    const nett = nettOfTickedRows(pkg, rows, ids, ctx.paxSize);
    if (nett > 0) {
      return { rate: toNpr(nett, currencyOf(vendor), ctx.nprPerUsd), source: src, note: `${where} · package nett price` };
    }
  }

  // The vendor no longer has this package (or its row has no nett) — use the nett saved on the stay.
  const savedIds = !ticked.length && opts.allRowsIfNoneTicked ? savedRows.map((r) => r.id) : ticked;
  const saved = nettOfTickedRows(pkg, savedRows, savedIds, ctx.paxSize);
  if (saved > 0) {
    return {
      rate: toNpr(saved, currencyOf(views[0]), ctx.nprPerUsd), source: src,
      note: `${where} · package nett price saved on the stay (${foundPackage ? 'vendor row has no nett' : 'package not found on the vendor'})`,
    };
  }
  return MISSING(`${where}: no nett price on package “${pkg.packageName ?? ''}”`);
}

/**
 * Activity supplier with package(s) ticked on the itinerary → the package's NETT price (vendor module → Packages), per
 * person. The itinerary prices a supplier row from its ticked packages instead of the single activity rate, and adds
 * them up when several are ticked — the same is done here. Returns null when no package has a pricing row ticked
 * (the supplier is then priced from its activity rate as before). Supplier packages are stored like hotel packages
 * (vendor.additionalProducts, unit "__package__"), so the hotel package lookup is reused.
 */
function priceSupplierPackages(c: BudgetCandidate, record: any, ctx: BaseLookupContext, where: string, src: BaseSource): Priced | null {
  // Every package ticked on the supplier counts — also one whose pricing row was left unticked (its rows are then used, picked by pax).
  const assigned: any[] = Array.isArray(c.sel?._assignedPackages)
    ? c.sel._assignedPackages.filter((p: any) => p && (p.packageId != null || p.packageName))
    : [];
  if (!assigned.length) return null;
  let rate = 0;
  const names: string[] = [];
  const missing: string[] = [];
  for (const pkg of assigned) {
    const p = priceHotelPackage({ ...c, sel: { ...c.sel, _pkg: pkg } }, record, ctx, where, src, { supplier: true, allRowsIfNoneTicked: true });
    if (p.source === 'missing') { missing.push(String(pkg.packageName ?? 'Package')); continue; }
    rate += p.rate;
    names.push(String(pkg.packageName ?? 'Package'));
  }
  // None of the ticked packages has a nett price anywhere — the row shows "Enter price".
  if (!names.length) return MISSING(`${where}: no nett price on package ${missing.map((n) => `“${n}”`).join(', ')}`);
  const base = c.detail.replace(/\s*·?\s*per person\s*$/i, '').trim();
  return {
    rate: Math.round(rate), source: src,
    note: `${where} · package nett price (${names.join(', ')})${missing.length ? ` — no nett price on ${missing.join(', ')}, not included` : ''}`,
    detail: [base, `Package: ${names.join(', ')}${missing.length ? ` (no nett: ${missing.join(', ')})` : ''}`, 'per person'].filter(Boolean).join(' · '),
  };
}

/** Seats of the selected vehicle: saved on the itinerary selection, else on the record's rate. 0 = not known. */
function vehicleSeats(sel: any, rate: any): number {
  const saved = ((sel?.allVehicleRates ?? []) as any[]).find((r) => r?.vehicleTypeId === sel?.vehicleTypeId);
  return Math.max(0, num(saved?._inventoryCap) || num(sel?._vehicleCap) || num(rate?._inventoryCap));
}

/**
 * A guide service keeps one rate row per validity period, and a new period is ADDED next to the old one. So the rows are
 * ordered best first for the travel date: periods that cover it (newest first), then ended ones (newest first), then
 * ones that have not started (soonest first). The pax / role rules below then take the first row that fits them.
 * The stored order is kept between rows of the same period.
 */
export function byRateValidity(rows: any[], date: string): any[] {
  const day = (v: unknown) => String(v ?? '').slice(0, 10);
  const tier = (r: any) => (day(r?.validFrom) > date ? 2 : day(r?.validUntil) && day(r?.validUntil) < date ? 1 : 0);
  const priced = rows.filter((r) => num(r?.paymentPerDay) > 0);
  return (priced.length ? priced : [...rows]).sort((a, b) => {
    const ta = tier(a);
    if (ta !== tier(b)) return ta - tier(b);
    if (ta === 2) return day(a?.validFrom).localeCompare(day(b?.validFrom));
    return day(b?.validFrom).localeCompare(day(a?.validFrom))
      || (day(b?.validUntil) || '9999-12-31').localeCompare(day(a?.validUntil) || '9999-12-31');
  });
}

/** The date a budget line is travelled on (departure date + its day number); today when the booking has no date. */
function travelDay(departureDate: string | null | undefined, dayNumber: number): string {
  const start = calendarDay(departureDate);
  if (!start) return calendarDay(new Date().toISOString())!;
  const [y, m, d] = start.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + Math.max(0, dayNumber - 1))).toISOString().slice(0, 10);
}

/** The 1 pax rate row. Without one: the row with no pax set, else the row for the fewest pax. */
function onePaxGuideRate(rows: any[]): any {
  return (
    rows.find((r) => num(r?.pax) === 1) ??
    rows.find((r) => !r?.pax) ??
    [...rows].sort((a, b) => num(a?.pax) - num(b?.pax))[0]
  );
}

/** Reads the BASE price of a candidate from its service / vendor record. Never uses the selling price. */
function priceFromRecord(c: BudgetCandidate, record: any, ctx: BaseLookupContext, kind: 'service' | 'vendor'): Priced {
  const src: BaseSource = kind;
  const where = kind === 'service' ? 'Service module' : 'Vendor module';

  switch (c.category) {
    case 'hotel': {
      // A package ticked on the stay → the package's nett price (vendor module → Packages).
      if (c.sel?._pkg) return priceHotelPackage(c, record, ctx, where, src);
      if (Array.isArray(c.sel?._roomGroup) && c.sel._roomGroup.length) return priceHotelStay(c, record, ctx, where, src);
      return priceHotelRoom(c, record, ctx, where, src);
    }
    case 'meal': {
      // Meals & Extras → the vendor's nett rate (of the rate validity the stay was priced on).
      const eff = applyRateValidity(record, c.sel?._rateValidityId);
      const meals: any[] = eff?.mealExtraServices ?? [];
      const wanted = String(c.sel?._mealName ?? '').trim().toLowerCase();
      const m = meals.find((x) => String(x?.name ?? '').trim().toLowerCase() === wanted);
      if (!m || !num(m.nettRate)) return MISSING(`${where}: nett rate for “${c.sel?._mealName ?? 'meal'}” not found`);
      return { rate: toNpr(num(m.nettRate), eff?.currency ?? record?.currency ?? c.sel?.vendorCurrency, ctx.nprPerUsd), source: src, note: `${where} · nett rate` };
    }
    case 'transport': {
      const rates: VehicleRate[] = (record?.transportVendorRates ?? []) as VehicleRate[];
      if (!rates.length) return MISSING(`${where}: no vehicle rates`);
      const wantedId = c.sel?.vehicleTypeId ?? null;
      const baseOf = (r: VehicleRate) => {
        const km = r.partnerType === 'RATE_WITH_KM' ? (num(r.km) > 0 ? num(r.km) : 1) : 1;
        return num(r.baseRate) * (num(r.vehicleMarkup, 1) || 1) * km;
      };
      // The sheet fits the smallest vehicle that seats the group (or combines vehicles) — do the same here.
      const sorted = [...rates].sort((a, b) => num(a._inventoryCap) - num(b._inventoryCap));
      const chosen = wantedId
        ? rates.filter((r) => r.vehicleTypeId === wantedId).slice(0, 1)
        : pickVehiclesForPax(sorted, ctx.paxSize);
      const row = chosen[0] ?? rates[0];
      const rate = baseOf(row);
      if (!rate) return MISSING(`${where}: no base rate for ${row?.vehicleTypeName ?? 'the vehicle'}`);
      // A selected vehicle: as many of it as it takes to seat everyone (4 pax in a 2-seat car → 2 cars), tour leaders
      // included as on the Pricing Sheet. Local vehicles are priced per person / reservation, so they are not counted.
      const seats = wantedId && row.partnerType !== 'LOCAL_VEHICLE' ? vehicleSeats(c.sel, row) : 0;
      const travellers = ctx.paxSize + ctx.tourLeaderCount;
      const count = !wantedId
        ? Math.max(1, chosen.length)
        : seats > 0 ? Math.ceil(travellers / seats)
        : row.partnerType === 'LOCAL_VEHICLE' ? 1 : Math.max(1, Math.floor(num(c.sel?._vehicleQty, 1)));
      return {
        rate, source: src, quantity: count,
        detail: seats > 0 ? `${row.vehicleTypeName} · ${seats} seats` : row.vehicleTypeName,
        note: `${where} · base rate${row.partnerType === 'RATE_WITH_KM' ? ' × km' : ''}${seats > 0 ? ` · ${travellers} travellers ÷ ${seats} seats = ${count} vehicle(s)` : ''}`,
      };
    }
    case 'airline': {
      const sectors: any[] = record?.airlineV2?.sectors ?? [];
      const sector = sectors.find((s) => s?.id === c.sel?.sectorId || s?.sectorId === c.sel?.sectorId) ?? sectors[0];
      const base = num(sector?.baseFareRate);
      if (!base) return MISSING(`${where}: no base fare`);
      const type = String(c.sel?._selectedAirlineType ?? record?.airlineV2?.airlineType ?? 'local');
      const usd = type === 'international' || type === 'charter' || type === 'foreigner';
      return { rate: usd ? base * ctx.nprPerUsd : base, source: src, note: `${where} · base fare${usd ? ' (USD → NPR)' : ''}` };
    }
    case 'guide': {
      const rows: any[] = record?.guideStaffRates ?? [];
      // The selected role's own rows: by role id, else by role name (a role id can change when a service is re-made).
      const byId = c.sel?.roleId ? rows.filter((r) => r?.roleId === c.sel.roleId) : [];
      const byName = normName(c.sel?.roleName) ? rows.filter((r) => normName(r?.roleName) === normName(c.sel.roleName)) : [];
      // Of those, the rate valid on the travel date comes first (not simply the oldest one stored).
      const pool = byRateValidity(byId.length ? byId : byName.length ? byName : rows, travelDay(ctx.departureDate, c.dayNumber));
      // Porters are priced on the booking's pax size. Every other guide / staff (CEO guide, leader, assistant …) is
      // budgeted at the role's 1 pax base rate, whatever the group size.
      const porter = isPorterGuideSelection(c.sel);
      const row = porter
        ? pool.find((r) => num(r?.pax) === ctx.paxSize) ?? pool.find((r) => !r?.pax) ?? pool[0]
        // The role's 1 pax row can sit under an older / newer role id, so the same role name is checked before falling back.
        : pool.find((r) => num(r?.pax) === 1)
          ?? byRateValidity(byName, travelDay(ctx.departureDate, c.dayNumber)).find((r) => num(r?.pax) === 1)
          ?? onePaxGuideRate(pool);
      const pay = num(row?.paymentPerDay);
      if (!pay) return MISSING(`${where}: no payment per day`);
      const paxNote = !porter && num(row?.pax) ? ` (${num(row.pax)} pax rate)` : '';
      return { rate: pay, source: src, note: `${where} · payment per day${paxNote}` };
    }
    case 'permit': {
      const rows: any[] = record?.permitRates ?? [];
      const row = (c.sel?.permitName ? rows.find((r) => r?.name === c.sel.permitName) : null) ?? rows[0];
      const base = num(row?.basePrice);
      if (!base) return MISSING(`${where}: no base price`);
      return { rate: row?.isUsd ? base * ctx.nprPerUsd : base, source: src, note: `${where} · base price${row?.isUsd ? ' (USD → NPR)' : ''}` };
    }
    case 'activity': {
      // Activity supplier with a package ticked → the package nett price, not the single activity rate.
      if (kind === 'vendor') {
        const pk = priceSupplierPackages(c, record, ctx, where, src);
        if (pk) return pk;
      }
      if (kind === 'service') {
        const rows: any[] = record?.serviceActivities ?? [];
        const row = rows.find((r) => r?.activityId === c.sel?.activityId) ?? rows[0];
        const rate = num(row?.rate);
        if (!rate) return MISSING(`${where}: no rate on the service activity`);
        return { rate: toNpr(rate, row?.currency ?? 'USD', ctx.nprPerUsd), source: src, note: `${where} · activity rate` };
      }
      const rows: any[] = record?.activityVendorRates ?? [];
      const row = rows.find((r) => r?.activityName === c.sel?.activityName || r?.name === c.sel?.activityName) ?? rows[0];
      const base = num(row?.baseRate);
      if (!base) return MISSING(`${where}: no base rate`);
      return { rate: toNpr(base, record?.currency, ctx.nprPerUsd), source: src, note: `${where} · base rate` };
    }
    default:
      return MISSING('No base price available');
  }
}

/**
 * Turns one candidate into a budget item (transport can fan out to the right number of vehicles — it stays one row
 * with a quantity). `records` holds the fetched service/vendor records by id.
 */
export function resolveBudgetItem(
  c: BudgetCandidate,
  records: { service?: any | null; vendor?: any | null },
  ctx: BaseLookupContext,
): BudgetItem {
  let priced: Priced;
  if (c.recordKind === 'none') {
    priced = MISSING('No service or vendor record — enter the base price');
  } else {
    const order: ('service' | 'vendor')[] =
      c.recordKind === 'either' ? ['service', 'vendor'] : [c.recordKind];
    priced = MISSING('Record not found in the service / vendor module');
    for (const kind of order) {
      const rec = records[kind];
      if (!rec) continue;
      const p = priceFromRecord(c, rec, ctx, kind);
      priced = p;
      if (p.source !== 'missing') break;
    }
  }
  if (priced.source === 'missing' && c.sel?._pkg) {
    // The vendor record could not be read — the package nett saved on the stay is still its vendor nett.
    const p = priceHotelPackage(c, null, ctx, 'Vendor module', 'vendor');
    if (p.source !== 'missing') priced = p;
  }
  if (priced.source === 'missing' && c.category === 'activity' && !c.sel?._pkg) {
    // Supplier packages: the vendor record could not be read — the package nett saved on the itinerary row still counts.
    const p = priceSupplierPackages(c, null, ctx, 'Vendor module', 'vendor');
    if (p && p.source !== 'missing') priced = p;
  }
  const guideRate = c.category === 'guide'
    ? guideGroupTdsRate(records.service?.partnerGroupName, ctx.groupCodes?.get(records.service?.partnerGroupId))
    : null;
  const tds = guideRate === null ? defaultTdsFor(c.category) : { mode: 'deduct' as const, rate: guideRate };
  return {
    key: c.key, category: c.category, label: c.label,
    detail: priced.detail ?? c.detail, dayNumber: c.dayNumber,
    dayNumbers: c.dayNumbers, paxMult: c.paxMult, roomLines: priced.roomLines, roomCategory: c.roomCategory,
    quantity: priced.quantity ?? c.quantity, days: c.days,
    rate: Math.round(priced.rate),
    baseSource: priced.source, baseNote: priced.note,
    tdsMode: tds.mode, tdsRate: tds.rate,
    special: c.category === 'permit' ? isSpecialAreaPermit(`${c.label} ${c.detail}`) : undefined,
    sheetSection: c.sheetSection, sheetLabel: c.sheetLabel, sheetAddOn: c.sheetAddOn, sheetSeq: c.seq, sheetTl: c.tl,
    guideSlots: c.guideSlots,
  };
}

// ── Saved budget (stored on the booking) ─────────────────────────────────────

export interface BudgetHeaderFields {
  /** "BUDGET FOR": the company (Settings → Brand / Company) the budget is for. */
  company: string;
  supplierAgency: string;
  qtNumber: string;
  tourLeader: string;
  paymentTerms: string;
  /** "ROOM REQUIRED" / "PORTER REQUIRED" boxes of the sheet's header (blank prints 0). */
  roomRequired: string;
  porterRequired: string;
  /** "RECEIPT NO" box (the final budget prints 0 while it is blank). */
  receiptNo: string;
  /** "BUDGET PREPARED BY" / "BUDGET FINALIZED BY". */
  preparedBy: string;
  finalizedBy: string;
  /** The assistant guide picked from the booking's assistant guides (blank prints NOT REQUIRED). */
  assistantGuide: string;
  /** The assistant guide's phone number / PAN no (filled from the guide picked above). */
  assistantPhone: string;
  assistantPan: string;
  /** The CEO / leader / guide picked from the booking's guides, with that guide's phone number and PAN no. */
  ceoLeader: string;
  ceoPhone: string;
  ceoPan: string;
  /** The picked CEO / leader / guide's bank details (filled from the guide; "CEO/ LEADER/ GUIDE BANKING DETAILS" in the sheet). */
  bankDetails: string;
}

/**
 * What is stored on the booking (booking_schema.bookings.budget_data → { preliminary, final }).
 * Only the user's choices are stored — never prices — so a saved budget always re-reads the base prices.
 */
export interface SavedBudget {
  /** Keys of the cost-breakdown lines that are in the budget. */
  added: string[];
  /** The user's edits to those lines (quantity, days, rate, TDS, special-area tick…). */
  edits: Record<string, Partial<BudgetItem>>;
  /** Rows typed by hand. */
  custom: BudgetItem[];
  header: BudgetHeaderFields;
  catTds: Record<string, { mode: TdsMode; rate: number }>;
  /** Final budget: lines the user took out (used when there is no saved preliminary budget to compare with). */
  removed: string[];
  /** Set by the server. */
  savedAt?: string;
  savedBy?: string | null;
}

export const EMPTY_HEADER: BudgetHeaderFields = {
  company: '', supplierAgency: '', qtNumber: '', tourLeader: '', paymentTerms: '',
  roomRequired: '', porterRequired: '', receiptNo: '', preparedBy: '', finalizedBy: '',
  assistantGuide: '', assistantPhone: '', assistantPan: '', ceoLeader: '', ceoPhone: '', ceoPan: '', bankDetails: '',
};

// ── Header values taken from the booking ─────────────────────────────────────

const toCount = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));

/**
 * "ROOM REQUIRED": counted the way the booking page counts it.
 *  • A block booking shows "Rooms Blocked": single + double/twin + tour leader rooms — that total is used.
 *  • Any other booking shows "Rooms": the rooms its travellers were put in (Edit / Amend → Room sharing).
 * Whichever of the two is empty falls back to the other, so a booking never reads 0 while it holds rooms.
 */
export function countBookingRooms(
  booking: Pick<Booking, 'bookingType' | 'roomAssignments' | 'blockSingleRooms' | 'blockDoubleTwinRooms' | 'blockTourLeaderRooms'>,
): number {
  const assigned = Array.isArray(booking.roomAssignments) ? booking.roomAssignments.length : 0;
  const blocked = toCount(booking.blockSingleRooms) + toCount(booking.blockDoubleTwinRooms) + toCount(booking.blockTourLeaderRooms);
  if (booking.bookingType === 'block') return blocked > 0 ? blocked : assigned;
  return assigned > 0 ? assigned : blocked;
}

/**
 * "PORTER REQUIRED": the booking's total porters. Porters are stored as guide selections (same rule as the Guide
 * Planning sheet). The same porter kept over several days is still one person, so this is the most porters needed on
 * any one day (a line with a quantity counts that many).
 */
export function countBudgetPorters(days: any[] | null | undefined): number {
  let most = 0;
  for (const day of days ?? []) {
    if (isAdditionalDay(day)) continue;
    let n = 0;
    for (const g of (day?.guideSelections ?? []) as any[]) {
      if (!g || !isPorterGuideSelection(g)) continue;
      n += Math.max(1, Math.floor(Number(g?._guideQty) || 1));
    }
    most = Math.max(most, n);
  }
  return most;
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Makes anything read from the server / browser safe to use: missing or wrong-typed parts become empty. */
export function normaliseSavedBudget(raw: unknown): SavedBudget {
  const r = isObj(raw) ? raw : {};
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const header = isObj(r.header) ? r.header : {};
  return {
    added: strings(r.added),
    edits: isObj(r.edits) ? (r.edits as SavedBudget['edits']) : {},
    custom: Array.isArray(r.custom) ? (r.custom.filter((c) => isObj(c) && typeof c.key === 'string') as BudgetItem[]) : [],
    // Budgets saved before the new header boxes existed simply read them as empty.
    header: {
      company: String(header.company ?? ''),
      supplierAgency: String(header.supplierAgency ?? ''),
      qtNumber: String(header.qtNumber ?? ''),
      tourLeader: String(header.tourLeader ?? ''),
      paymentTerms: String(header.paymentTerms ?? ''),
      roomRequired: String(header.roomRequired ?? ''),
      porterRequired: String(header.porterRequired ?? ''),
      receiptNo: String(header.receiptNo ?? ''),
      preparedBy: String(header.preparedBy ?? ''),
      finalizedBy: String(header.finalizedBy ?? ''),
      assistantGuide: String(header.assistantGuide ?? ''),
      assistantPhone: String(header.assistantPhone ?? ''),
      assistantPan: String(header.assistantPan ?? ''),
      ceoLeader: String(header.ceoLeader ?? ''),
      ceoPhone: String(header.ceoPhone ?? ''),
      ceoPan: String(header.ceoPan ?? ''),
      bankDetails: String(header.bankDetails ?? ''),
    },
    catTds: isObj(r.catTds) ? (r.catTds as SavedBudget['catTds']) : {},
    removed: strings(r.removed),
    savedAt: typeof r.savedAt === 'string' ? r.savedAt : undefined,
    savedBy: typeof r.savedBy === 'string' ? r.savedBy : null,
  };
}

/** Turns a saved budget back into rows: its lines (current base prices + the user's edits) and its custom rows. */
export function resolveSavedItems(saved: SavedBudget, sourceByKey: Map<string, BudgetItem>): BudgetItem[] {
  const fromSource: BudgetItem[] = [];
  for (const k of saved.added) {
    const s = sourceByKey.get(k);
    if (s) fromSource.push({ ...s, ...(saved.edits[k] ?? {}) });
  }
  return [...fromSource, ...saved.custom];
}

export const fmtNpr = (n: number) =>
  `NPR ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.round(n || 0))}`;