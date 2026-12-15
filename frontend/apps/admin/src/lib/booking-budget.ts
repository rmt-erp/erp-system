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

import { pickVehiclesForPax } from '@/app/(dashboard)/itinerary/components/ResolvePricing';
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

/** Which budget section a category is printed in (matches the workbook: A = trip expenses, B = permits & entrance fees). */
export const budgetSectionOf = (c: BudgetCategory): 'A' | 'B' => (c === 'permit' ? 'B' : 'A');

export type BudgetSection = 'A' | 'B' | 'C';

export const BUDGET_SECTIONS: { key: BudgetSection; title: string }[] = [
  { key: 'A', title: 'Trip expense details' },
  { key: 'B', title: 'Permit & entrance fees' },
  { key: 'C', title: 'Special area permits' },
];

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
  if (it.category !== 'permit') return 'A';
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

export type BaseSource = 'service' | 'vendor' | 'manual' | 'missing';

export interface BudgetItem {
  /** Stable id of the cost-breakdown line this came from (or `custom:<n>` for rows the user adds). */
  key: string;
  category: BudgetCategory;
  label: string;
  /** Small grey line under the label (room type, role, vehicle…). */
  detail: string;
  dayNumber: number | null;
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
}

export interface BudgetItemAmounts {
  /** quantity × days × rate */
  gross: number;
  tds: number;
  /** What is actually paid out. */
  payable: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function computeItem(item: Pick<BudgetItem, 'quantity' | 'days' | 'rate' | 'tdsMode' | 'tdsRate'>): BudgetItemAmounts {
  const base = r2(Math.max(0, item.quantity) * Math.max(0, item.days) * Math.max(0, item.rate));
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
  sectionA: BudgetItemAmounts;
  sectionB: BudgetItemAmounts;
  sectionC: BudgetItemAmounts;
  all: BudgetItemAmounts;
}

export function computeTotals(items: BudgetItem[]): BudgetTotals {
  const zero = (): BudgetItemAmounts => ({ gross: 0, tds: 0, payable: 0 });
  const sum = (a: BudgetItemAmounts, b: BudgetItemAmounts): BudgetItemAmounts => ({
    gross: r2(a.gross + b.gross), tds: r2(a.tds + b.tds), payable: r2(a.payable + b.payable),
  });
  let a = zero();
  let b = zero();
  let c = zero();
  for (const it of items) {
    const amt = computeItem(it);
    const sec = budgetSectionOfItem(it);
    if (sec === 'B') b = sum(b, amt);
    else if (sec === 'C') c = sum(c, amt);
    else a = sum(a, amt);
  }
  return { sectionA: a, sectionB: b, sectionC: c, all: sum(sum(a, b), c) };
}

// ── Cost-breakdown → candidates ──────────────────────────────────────────────
// A "candidate" is one line of the booking's cost breakdown, before its base price is looked up.

export interface BudgetCandidate {
  key: string;
  category: BudgetCategory;
  label: string;
  detail: string;
  dayNumber: number;
  quantity: number;
  days: number;
  /** Which module holds the base price. `either` = try the service module first, then the vendor module. */
  recordKind: 'service' | 'vendor' | 'either' | 'none';
  recordId: string | null;
  /** The raw day selection this line came from. */
  sel: any;
}

const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Reads every priced line of the booking's days — the same selections the Cost Breakdown prices. */
export function collectBudgetCandidates(days: any[], paxSize: number): BudgetCandidate[] {
  const pax = Math.max(1, paxSize || 1);
  const out: BudgetCandidate[] = [];

  (days ?? []).forEach((day: any, di: number) => {
    const dayNumber = di + 1;

    (day.hotelSelections ?? []).forEach((h: any, si: number) => {
      if (!h?.vendorId) return;
      const assigned = h._assignedRoomTypes ?? h._assignedRooms;
      // Room names with how many rooms of each. Not assigned at all → the sheet prices one default room.
      const rooms = new Map<string, number>();
      if (Array.isArray(assigned)) {
        for (const r of assigned) {
          const name = String(r?.roomTypeName ?? '').trim();
          if (name) rooms.set(name, (rooms.get(name) ?? 0) + 1);
        }
      } else {
        rooms.set('', 1);
      }
      for (const [roomName, count] of rooms) {
        out.push({
          key: `hotel:${di}:${si}:${roomName}`, category: 'hotel',
          label: String(h.vendorName ?? 'Hotel'), detail: roomName ? `${roomName} · per room per night` : 'Room · per room per night',
          dayNumber, quantity: count, days: 1, recordKind: 'vendor', recordId: h.vendorId, sel: { ...h, _roomName: roomName },
        });
      }
      const selectedIds: string[] = h._selectedMealExtraIds ?? [];
      for (const m of (h._vendorMealExtras ?? []) as any[]) {
        const id = m?.id ?? m?.name;
        if (!selectedIds.includes(id)) continue;
        out.push({
          key: `meal:${di}:${si}:${String(id)}`, category: 'meal',
          label: `${h.vendorName ?? 'Hotel'} – ${m?.name ?? 'Meal / Extra'}`, detail: `${m?.unit ?? 'per person'}`,
          dayNumber, quantity: pax, days: 1, recordKind: 'vendor', recordId: h.vendorId, sel: { ...h, _mealName: m?.name },
        });
      }
    });

    (day.transportSelections ?? []).forEach((t: any, si: number) => {
      if (!t?.vendorId) return;
      out.push({
        key: `transport:${di}:${si}`, category: 'transport',
        label: String(t.vendorName ?? 'Transport'), detail: t.vehicleTypeName ? String(t.vehicleTypeName) : 'Vehicle',
        dayNumber, quantity: 1, days: 1, recordKind: 'either', recordId: t.vendorId, sel: t,
      });
    });

    (day.airlineSelections ?? []).forEach((a: any, si: number) => {
      if (!a?.vendorId) return;
      out.push({
        key: `airline:${di}:${si}`, category: 'airline',
        label: `${a.vendorName ?? 'Flight'}${a.sectorName ? ` – ${a.sectorName}` : ''}`, detail: 'Per person',
        dayNumber, quantity: pax, days: 1, recordKind: 'either', recordId: a.vendorId, sel: a,
      });
    });

    (day.guideSelections ?? []).forEach((g: any, si: number) => {
      if (!g?.serviceId) return;
      out.push({
        key: `guide:${di}:${si}`, category: 'guide',
        label: String(g.serviceName ?? 'Guide / Staff'), detail: g.roleName ? String(g.roleName) : 'Per day',
        dayNumber, quantity: 1, days: 1, recordKind: 'service', recordId: g.serviceId, sel: g,
      });
    });

    (day.permitSelections ?? []).forEach((p: any, si: number) => {
      if (!p?.serviceId) return;
      out.push({
        key: `permit:${di}:${si}`, category: 'permit',
        label: p.permitName ? `${p.serviceName} – ${p.permitName}` : String(p.serviceName ?? 'Permit'), detail: 'Per person',
        dayNumber, quantity: pax, days: 1, recordKind: 'service', recordId: p.serviceId, sel: p,
      });
    });

    (day.activitySelections ?? []).forEach((ac: any, si: number) => {
      if (!ac?.activityId) return;
      out.push({
        key: `activity:${di}:${si}`, category: 'activity',
        label: String(ac.activityName ?? 'Activity'), detail: 'Per person',
        dayNumber, quantity: pax, days: 1,
        recordKind: ac._serviceId ? 'service' : 'none', recordId: ac._serviceId ?? null, sel: ac,
      });
    });

    (day.activitySupplierSelections ?? []).forEach((s: any, si: number) => {
      if (!s?.vendorId) return;
      const inbound = s._isPartnerInbound === true;
      out.push({
        key: `supplier:${di}:${si}`, category: 'activity',
        label: `${s.vendorName ?? 'Activity supplier'}${inbound ? ' – Partner Inbound' : ''}`, detail: 'Per person',
        dayNumber, quantity: pax, days: 1,
        // Partner Inbound prices are typed by hand on the itinerary — there is no base price on a record.
        recordKind: inbound ? 'none' : 'vendor', recordId: inbound ? null : s.vendorId, sel: s,
      });
    });
  });

  return out;
}

// ── Base-price lookup ────────────────────────────────────────────────────────

export interface BaseLookupContext {
  nprPerUsd: number;
  paxSize: number;
  tourLeaderCount: number;
}

interface Priced {
  rate: number;
  source: BaseSource;
  note: string;
  /** Overrides the candidate's quantity when the record decides it (e.g. how many vehicles). */
  quantity?: number;
  detail?: string;
}

const toNpr = (amount: number, currency: string | null | undefined, nprPerUsd: number) =>
  String(currency ?? 'NPR').toUpperCase() === 'USD' ? amount * nprPerUsd : amount;

const pick = (record: Record<string, any> | null | undefined, key: string): number => {
  if (!record) return 0;
  if (key && record[key] != null) return num(record[key]);
  const first = Object.values(record)[0];
  return first != null ? num(first) : 0;
};

const MISSING = (note: string): Priced => ({ rate: 0, source: 'missing', note });

/** Reads the BASE price of a candidate from its service / vendor record. Never uses the selling price. */
function priceFromRecord(c: BudgetCandidate, record: any, ctx: BaseLookupContext, kind: 'service' | 'vendor'): Priced {
  const src: BaseSource = kind;
  const where = kind === 'service' ? 'Service module' : 'Vendor module';

  switch (c.category) {
    case 'hotel': {
      const rates: any[] = record?.roomTypeRates ?? [];
      const wanted = String(c.sel?._roomName ?? '');
      const row = (wanted ? rates.find((r) => r?.roomTypeName === wanted) : null) ?? (wanted ? null : rates[0]);
      if (!row) return MISSING(`${where}: room type${wanted ? ` “${wanted}”` : ''} not found`);
      const inv = String(c.sel?.selectedInventoryName ?? '');
      const nett = pick(row.nettPayable, inv);
      if (!nett) return MISSING(`${where}: no nett rate for ${row.roomTypeName}`);
      return { rate: toNpr(nett, record?.currency ?? c.sel?.vendorCurrency, ctx.nprPerUsd), source: src, note: `${where} · nett rate, ${row.roomTypeName}` };
    }
    case 'meal': {
      const meals: any[] = record?.mealExtraServices ?? [];
      const m = meals.find((x) => x?.name === c.sel?._mealName);
      if (!m || !num(m.nettRate)) return MISSING(`${where}: nett rate for “${c.sel?._mealName ?? 'meal'}” not found`);
      return { rate: toNpr(num(m.nettRate), record?.currency, ctx.nprPerUsd), source: src, note: `${where} · nett rate` };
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
      const count = wantedId ? 1 : Math.max(1, chosen.length);
      return {
        rate, source: src, quantity: count, detail: row.vehicleTypeName,
        note: `${where} · base rate${row.partnerType === 'RATE_WITH_KM' ? ' × km' : ''}`,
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
      const byRole = c.sel?.roleId ? rows.filter((r) => r?.roleId === c.sel.roleId) : rows;
      const pool = byRole.length ? byRole : rows;
      const row = pool.find((r) => num(r?.pax) === ctx.paxSize) ?? pool.find((r) => !r?.pax) ?? pool[0];
      const pay = num(row?.paymentPerDay);
      if (!pay) return MISSING(`${where}: no payment per day`);
      return { rate: pay, source: src, note: `${where} · payment per day` };
    }
    case 'permit': {
      const rows: any[] = record?.permitRates ?? [];
      const row = (c.sel?.permitName ? rows.find((r) => r?.name === c.sel.permitName) : null) ?? rows[0];
      const base = num(row?.basePrice);
      if (!base) return MISSING(`${where}: no base price`);
      return { rate: row?.isUsd ? base * ctx.nprPerUsd : base, source: src, note: `${where} · base price${row?.isUsd ? ' (USD → NPR)' : ''}` };
    }
    case 'activity': {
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
  const tds = defaultTdsFor(c.category);
  return {
    key: c.key, category: c.category, label: c.label,
    detail: priced.detail ?? c.detail, dayNumber: c.dayNumber,
    quantity: priced.quantity ?? c.quantity, days: c.days,
    rate: Math.round(priced.rate * 100) / 100,
    baseSource: priced.source, baseNote: priced.note,
    tdsMode: tds.mode, tdsRate: tds.rate,
    special: c.category === 'permit' ? isSpecialAreaPermit(`${c.label} ${c.detail}`) : undefined,
  };
}

// ── Saved budget (stored on the booking) ─────────────────────────────────────

export interface BudgetHeaderFields {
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
  /** "NAME OF THE ASSISTANT GUIDE & PAN NO" (blank prints NOT REQUIRED). */
  assistantGuide: string;
  /** Tour leader's "PAN NO / MOBILE NUMBER". */
  tourLeaderPan: string;
  /** "CEO/ LEADER/ GUIDE BANKING DETAILS". */
  bankDetails: string;
  /** The CEO / leader / guide picked from the list (its name also starts the banking-details box). */
  ceoLeader: string;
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
  supplierAgency: '', qtNumber: '', tourLeader: '', paymentTerms: '',
  roomRequired: '', porterRequired: '', receiptNo: '', preparedBy: '', finalizedBy: '',
  assistantGuide: '', tourLeaderPan: '', bankDetails: '', ceoLeader: '',
};

// ── Header values taken from the booking ─────────────────────────────────────

const toCount = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));

/**
 * "ROOM REQUIRED": the booking's total rooms — the rooms its travellers are in (Edit / Amend → Room sharing).
 * A block booking that has no room sharing yet uses the rooms it holds (single + double/twin + tour leader).
 */
export function countBookingRooms(
  booking: Pick<Booking, 'roomAssignments' | 'blockSingleRooms' | 'blockDoubleTwinRooms' | 'blockTourLeaderRooms'>,
): number {
  const assigned = Array.isArray(booking.roomAssignments) ? booking.roomAssignments.length : 0;
  if (assigned > 0) return assigned;
  return toCount(booking.blockSingleRooms) + toCount(booking.blockDoubleTwinRooms) + toCount(booking.blockTourLeaderRooms);
}

/**
 * "PORTER REQUIRED": the booking's total porters. Porters are stored as guide selections (same rule as the Guide
 * Planning sheet). The same porter kept over several days is still one person, so this is the most porters needed on
 * any one day (a line with a quantity counts that many).
 */
export function countBudgetPorters(days: any[] | null | undefined): number {
  let most = 0;
  for (const day of days ?? []) {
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
      tourLeaderPan: String(header.tourLeaderPan ?? ''),
      bankDetails: String(header.bankDetails ?? ''),
      ceoLeader: String(header.ceoLeader ?? ''),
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
  `NPR ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n || 0)}`;