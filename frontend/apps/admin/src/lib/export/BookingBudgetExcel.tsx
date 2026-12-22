// Preliminary budget workbook ("PRE TRIP BUDGET") for one booking.
//
// Same split as the other files in lib/export: the model builder is pure (no React, no network); only the writer
// touches ExcelJS and the browser. The Preliminary and the Final budget are two separate files.
//
// Layout (from the company's budget workbook):
//   [Final only: black "fill as per actuals" banner + blank row] → 6-row header block → column-header row
//   (DAY · DATE · ITINERARY · CEO/TL/GUIDE · ASST. GUIDE/CLIMBING SHERPA · PORTER · TEAHOUSE · BREAKFAST · LUNCH · DINNER —
//   a price column is only printed when at least one day has an amount in it; the ITINERARY column stretches over the
//   columns that are left out and lists the items selected in the budget for that day)
//   → day-by-day rows → A. Trip expense details → B. Permit & entrance fees → C. Special area permits
//   → Total A+B+C → prepared / payable / printed dates.
// All amounts are NPR, at base prices. Values are real numbers with live formulas, so the sheet can be edited afterwards.

import type { Booking } from '@/lib/api/bookingApi';
import { formatDateForDisplay } from '@/lib/date-format';
import {
  BUDGET_KINDS, BUDGET_SECTIONS, TDS_MODES, categoryLabel, computeItem, effectiveQty, budgetSectionOfItem,
  type BudgetHeaderFields, type BudgetItem, type BudgetKind, type BudgetSection, isTourLeaderKey,
} from '@/lib/booking-budget';

export type BudgetHeaderInput = BudgetHeaderFields;

export interface BudgetDayInfo {
  dayNumber: number;
  title: string;
}

/** The price columns of the day-by-day table (after DAY · DATE · ITINERARY). */
export type DayColKey = 'guide' | 'assistant' | 'porter' | 'teahouse' | 'breakfast' | 'lunch' | 'dinner';

export const DAY_PRICE_COLS: { key: DayColKey; title: string; size: number }[] = [
  { key: 'guide', title: 'CEO/ TL/ GUIDE', size: 8 },
  { key: 'assistant', title: 'ASST. GUIDE/ CLIMBING SHERPA', size: 8 },
  { key: 'porter', title: 'PORTER', size: 10 },
  { key: 'teahouse', title: 'TEAHOUSE', size: 10 },
  { key: 'breakfast', title: 'BREAKFAST', size: 10 },
  { key: 'lunch', title: 'LUNCH', size: 10 },
  { key: 'dinner', title: 'DINNER', size: 10 },
];

export interface BudgetExcelModel {
  kind: BudgetKind;
  statusLabel: string;
  tripCode: string;
  agent: string;
  pax: number;
  header: BudgetHeaderInput;
  departureDate: string;
  days: {
    day: number; date: string; itinerary: string;
    /** CEO / TL / GUIDE, ASST. GUIDE / CLIMBING SHERPA, PORTER, TEAHOUSE, BREAKFAST, LUNCH, DINNER — payable per day. */
    guide: number; assistant: number; porter: number; teahouse: number; breakfast: number; lunch: number; dinner: number;
    /** Number of tour leaders on this day (0 when the day has no tour leader line) — printed in the CEO/ TL/ GUIDE column. */
    tourLeaders: number;
    /** The items selected in the budget for this day, one line each (printed in the ITINERARY column). */
    items: string[];
  }[];
  /** The price columns that have an amount on at least one day — only these are printed, in this order. */
  priceCols: DayColKey[];
  sections: Record<BudgetSection, BudgetItem[]>;
  preparedOn: string;
  /** Final budget only: the preliminary payable amount per item key (the unedited base-price figure). */
  prelim: Record<string, number>;
}

const isPorter = (i: BudgetItem) => /porter/i.test(`${i.label} ${i.detail}`);
const isAssistant = (i: BudgetItem) => /assist|\basst\b|sherpa|climbing/i.test(`${i.label} ${i.detail}`);
/** Meal extras are named after the meal ("Hotel – Breakfast"); anything that is not breakfast / lunch is put under DINNER. */
const isBreakfast = (i: BudgetItem) => /breakfast/i.test(`${i.label} ${i.detail}`);
const isLunch = (i: BudgetItem) => /lunch/i.test(`${i.label} ${i.detail}`);

/** True when the item belongs to that day (a hotel stay merged over several days belongs to each of them). */
const onDay = (i: BudgetItem, day: number) => (i.dayNumbers && i.dayNumbers.length > 0 ? i.dayNumbers.includes(day) : i.dayNumber === day);

/** One selected item as a short line for the ITINERARY column: its name, plus its detail without the "per person" style unit. */
export function budgetItemLine(it: BudgetItem): string {
  const detail = (it.detail ?? '')
    .replace(/\s*·?\s*\b(per room per night|per pax per night|per night|per person|per day)\s*$/i, '')
    .replace(/[\s·]+$/, '')
    .trim();
  return detail ? `${it.label} (${detail})` : it.label;
}

/**
 * ITINERARY-column lines of one day: the items selected for that day. A tour leader line (hotel / permit / supplier the
 * tour leaders use) is listed by its plain name — without "Tour leader –" and "× N", the number of tour leaders is shown in
 * the CEO/ TL/ GUIDE column — and only once, when the day already lists that item for the group.
 */
function itineraryLinesOfDay(items: BudgetItem[], day: number): string[] {
  const own = items.filter((i) => onDay(i, day) && !isTourLeaderKey(i.key));
  const lines = own.map(budgetItemLine);
  const seen = new Set(own.map((i) => i.label.trim().toLowerCase()));
  for (const i of items) {
    if (i.dayNumber !== day || !isTourLeaderKey(i.key)) continue;
    const label = i.label.replace(/^\s*tour leader\s*[–-]\s*/i, '').trim();
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    const detail = (i.detail ?? '').replace(/^\s*×\s*\d+\s*·?\s*/, '');
    lines.push(budgetItemLine({ ...i, label, detail }));
  }
  return lines;
}

function addDays(iso: string, n: number): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + n);
  return formatDateForDisplay(d);
}

/**
 * Same item on several days = ONE row (like the costing sheet and the editor's "Cost breakdown items" list, which group by
 * the sheet's own row name). Only lines that are identical in everything that prices them — same sheet row, detail,
 * quantity, rate, TDS — and that sit on DIFFERENT days are joined: their days are added up, so every amount, subtotal and
 * total stays exactly as it was. Two identical lines on the SAME day stay two rows. Custom and removed lines are never joined.
 * `mergedKeys` lists the budget lines a joined row stands for (the final budget adds their preliminary figures).
 */
export function mergeSheetItems(list: BudgetItem[]): (BudgetItem & { mergedKeys: string[] })[] {
  type Bucket = { item: BudgetItem & { mergedKeys: string[] }; days: Set<number> };
  const buckets: Bucket[] = [];
  const byGroup = new Map<string, Bucket[]>();
  for (const it of list) {
    const own = it.dayNumbers && it.dayNumbers.length > 0 ? it.dayNumbers : it.dayNumber ? [it.dayNumber] : [];
    const joinable = own.length > 0 && !it.key.startsWith('custom:') && !/ \(removed\)$/.test(it.label);
    const base = { ...it, mergedKeys: [it.key] };
    if (!joinable) { buckets.push({ item: base, days: new Set() }); continue; }
    const group = [
      budgetSectionOfItem(it), it.sheetTl ? 1 : 0, it.sheetLabel ?? it.label, it.label, it.category,
      (it.detail ?? '').replace(/^\s*×\s*\d+\s*·?\s*/, ''), effectiveQty(it), it.rate, it.tdsMode, it.tdsRate,
    ].join('|');
    const list2 = byGroup.get(group) ?? [];
    const hit = list2.find((b) => own.every((d) => !b.days.has(d)));
    if (hit) {
      hit.item.days += it.days;
      hit.item.dayNumbers = [...(hit.item.dayNumbers ?? (hit.item.dayNumber ? [hit.item.dayNumber] : [])), ...own];
      hit.item.dayNumber = Math.min(...hit.item.dayNumbers);
      hit.item.mergedKeys.push(it.key);
      own.forEach((d) => hit.days.add(d));
    } else {
      const b: Bucket = { item: { ...base, dayNumbers: [...own] }, days: new Set(own) };
      list2.push(b);
      byGroup.set(group, list2);
      buckets.push(b);
    }
  }
  return buckets.map((b) => b.item);
}

export function buildBudgetExcelModel(
  kind: BudgetKind,
  booking: Booking,
  items: BudgetItem[],
  days: BudgetDayInfo[],
  header: BudgetHeaderInput,
  /** Final budget: the items as first priced at base, before any edit — the preliminary side of the reconciliation. */
  baseline: BudgetItem[] = [],
  /** Final budget: lines that were in the preliminary budget but are not in the final one — listed with a zero final amount. */
  removed: BudgetItem[] = [],
  /** The itinerary's number of tour leaders (shown in the CEO/ TL/ GUIDE column on days that have tour leader lines). */
  tourLeaderCount = 0,
): BudgetExcelModel {
  const statusLabel = BUDGET_KINDS.find((k) => k.kind === kind)?.statusLabel ?? 'BUDGET';
  const perDay = (day: number, pred: (i: BudgetItem) => boolean) =>
    items
      .filter((i) => onDay(i, day) && pred(i))
      // A stay merged over several days is spread evenly: each day carries its own night's share.
      .reduce((s, i) => s + computeItem(i).payable * (i.dayNumbers?.includes(day) ? i.dayNumbers.filter((d) => d === day).length / i.dayNumbers.length : 1), 0);

  // Removed lines (final budget) are listed after the live ones with quantity 0, so their final amount is 0 and the
  // reconciliation shows the whole preliminary figure as a saving.
  const removedRows: BudgetItem[] = kind === 'final'
    ? removed.map((b) => ({ ...b, quantity: 0, label: `${b.label} (removed)` }))
    : [];
  const prelimByKey: Record<string, number> = kind === 'final' ? Object.fromEntries(baseline.map((b) => [b.key, computeItem(b).payable])) : {};
  const inSection = (sec: BudgetSection) => {
    const merged = mergeSheetItems([...items, ...removedRows].filter((i) => budgetSectionOfItem(i) === sec));
    // A joined row's preliminary figure = the sum of the lines it stands for.
    for (const m of merged) if (m.mergedKeys.length > 1) prelimByKey[m.key] = m.mergedKeys.reduce((n, k) => n + (prelimByKey[k] ?? 0), 0);
    return merged;
  };

  // Tour leader lines show their number in the CEO/ TL/ GUIDE column; their item names are listed in the ITINERARY column without the "Tour leader" wording.
  const tlOnDay = (day: number) => {
    const tl = items.filter((i) => i.dayNumber === day && isTourLeaderKey(i.key));
    if (!tl.length) return 0;
    const n = Math.max(0, Math.floor(Number(tourLeaderCount) || 0));
    if (n > 0) return n;
    // No count given: the permit / activity supplier lines carry the number of tour leaders as their quantity.
    return Math.max(0, ...tl.filter((i) => !i.key.startsWith('tl-hotel')).map((i) => i.quantity));
  };

  const dayRows = days.map((d) => ({
    day: d.dayNumber,
    date: addDays(booking.departureDate, d.dayNumber - 1),
    itinerary: d.title,
    guide: perDay(d.dayNumber, (i) => i.category === 'guide' && !isPorter(i) && !isAssistant(i)),
    assistant: perDay(d.dayNumber, (i) => i.category === 'guide' && !isPorter(i) && isAssistant(i)),
    porter: perDay(d.dayNumber, (i) => i.category === 'guide' && isPorter(i)),
    teahouse: perDay(d.dayNumber, (i) => i.category === 'hotel'),
    breakfast: perDay(d.dayNumber, (i) => i.category === 'meal' && isBreakfast(i)),
    lunch: perDay(d.dayNumber, (i) => i.category === 'meal' && !isBreakfast(i) && isLunch(i)),
    dinner: perDay(d.dayNumber, (i) => i.category === 'meal' && !isBreakfast(i) && !isLunch(i)),
    tourLeaders: tlOnDay(d.dayNumber),
    items: itineraryLinesOfDay(items, d.dayNumber),
  }));
  // Only the price columns that have an amount somewhere.
  // (the CEO/ TL/ GUIDE column is also printed when a day has tour leaders, as it shows their number)
  const priceCols = DAY_PRICE_COLS.filter((c) => dayRows.some((d) => d[c.key] > 0 || (c.key === 'guide' && d.tourLeaders > 0))).map((c) => c.key);

  return {
    kind, statusLabel,
    tripCode: booking.bookingNumber || booking.bookingFileName || '',
    agent: booking.agentName ?? '',
    pax: booking.paxSize ?? booking.adultsCount ?? 0,
    header,
    departureDate: booking.departureDate,
    days: dayRows,
    priceCols,
    sections: Object.fromEntries(BUDGET_SECTIONS.map((x) => [x.key, inSection(x.key)])) as unknown as Record<BudgetSection, BudgetItem[]>,
    preparedOn: formatDateForDisplay(new Date()),
    prelim: prelimByKey,
  };
}

export const itemDescription = (it: BudgetItem) =>
  `${it.label}${it.detail ? ` — ${it.detail}` : ''}${it.dayNumbers && new Set(it.dayNumbers).size > 1 ? ` (Days ${[...new Set(it.dayNumbers)].sort((a, b) => a - b).join(', ')})` : it.dayNumber ? ` (Day ${it.dayNumber})` : ''} [${categoryLabel(it.category)}]`;

export interface SheetRow {
  sn: number;
  description: string;
  quantity: number;
  days: number;
  rate: number;
  /** quantity × days × rate — the sheet's "Amount" column. */
  amount: number;
  tdsMode: string;
  tdsPct: number;
  tds: number;
  payable: number;
  /** Final budget only. */
  prelim: number;
  diff: number;
  removed: boolean;
}
export interface SheetTotals { amount: number; tds: number; payable: number; prelim: number; diff: number }
export interface SheetSection { key: BudgetSection; heading: string; rows: SheetRow[]; sub: SheetTotals }
export interface BudgetSheet { sections: SheetSection[]; total: SheetTotals }

const r2 = (n: number) => Math.round(n);

/**
 * The numbers of the workbook, worked out in code (the file itself holds live formulas that give the same values).
 * The on-page preview reads this, so what you see is what the file contains.
 */
export function computeSheet(model: BudgetExcelModel): BudgetSheet {
  const lists = model.sections;
  const isFinal = model.kind === 'final';
  const zero = (): SheetTotals => ({ amount: 0, tds: 0, payable: 0, prelim: 0, diff: 0 });
  const add = (a: SheetTotals, b: SheetTotals): SheetTotals => ({
    amount: r2(a.amount + b.amount), tds: r2(a.tds + b.tds), payable: r2(a.payable + b.payable),
    prelim: r2(a.prelim + b.prelim), diff: r2(a.diff + b.diff),
  });
  let total = zero();
  const sections = BUDGET_SECTIONS.map(({ key, title }) => {
    let sub = zero();
    const rows: SheetRow[] = lists[key].map((it, idx) => {
      const amt = computeItem(it);
      const amount = r2(effectiveQty(it) * it.days * it.rate);
      const prelim = isFinal ? model.prelim[it.key] ?? 0 : 0;
      const row: SheetRow = {
        sn: idx + 1, description: itemDescription(it), quantity: effectiveQty(it), days: it.days, rate: it.rate,
        amount, tdsMode: TDS_MODES.find((m) => m.mode === it.tdsMode)?.label ?? '',
        tdsPct: it.tdsMode === 'none' ? 0 : it.tdsRate, tds: it.tdsMode === 'none' ? 0 : amt.tds, payable: amt.payable,
        prelim, diff: isFinal ? r2(amt.payable - prelim) : 0, removed: / \(removed\)$/.test(it.label),
      };
      sub = add(sub, row);
      return row;
    });
    total = add(total, sub);
    return { key, heading: `${key}. ${title}`, rows, sub };
  });
  return { sections, total };
}

// ── Header block (shared by the Excel file and the on-page preview) ──────────

/** Width of each of the 10 grid columns (DAY … DINNER) in pixels, measured from the company's sheet. */
export const GRID_PX = [50, 125, 293, 59, 58, 55, 105, 123, 62, 56];
export const GRID_COLS = GRID_PX.length;

export const DAY_COLUMNS = [
  'DAY', 'DATE', 'ITINERARY', 'CEO/ TL/ GUIDE', 'ASST. GUIDE/ CLIMBING SHERPA', 'PORTER', 'TEAHOUSE', 'BREAKFAST', 'LUNCH', 'DINNER',
];

/** Last grid column of the ITINERARY cell: it takes every column the price columns do not use (they sit at the right edge). */
export const itineraryLastCol = (model: Pick<BudgetExcelModel, 'priceCols'>) => GRID_COLS - model.priceCols.length;

/** Text of the ITINERARY cell of one day: only the items selected in the budget for that day (empty when none is). */
export const dayItineraryText = (d: BudgetExcelModel['days'][number]) => d.items.join('\n');

/**
 * Content of one price cell of a day. CEO/ TL/ GUIDE shows the number of tour leaders ("2 TL"), followed by the
 * guide amount on a second line when the day has one as well; the other columns show their amount.
 */
export function dayPriceCell(d: BudgetExcelModel['days'][number], k: DayColKey, fmt: (n: number) => string): string | number | null {
  if (k === 'guide' && d.tourLeaders > 0) return d.guide > 0 ? `${d.tourLeaders} TL\n${fmt(d.guide)}` : `${d.tourLeaders} TL`;
  return d[k] || null;
}

/** Label boxes are light yellow on the Preliminary budget and golden yellow on the Final; filled-in boxes are grey or white. */
export const HEADER_FILL = { labelPre: 'FFF2CC', labelFinal: 'FFD966', gray: 'CCCCCC', white: 'FFFFFF', black: '000000' };

export type HeaderTone = 'label' | 'gray' | 'white';
export interface HeaderCell {
  /** First / last grid column (1-based, merged when different). */
  c1: number;
  c2: number;
  text: string | number;
  tone: HeaderTone;
  align: 'left' | 'center' | 'right';
  /** Font size in points. */
  size: number;
}
export interface HeaderRow { height: number; cells: HeaderCell[] }
export interface HeaderLayout {
  /** Final budget only: the black banner above the header block. */
  banner: { lead: string; emphasis: string } | null;
  /** The 6 header rows followed by the column-header row (DAY … DINNER). */
  rows: HeaderRow[];
}

/** Width of each worksheet column A…M (Excel character units). Shared by the file and the row-height maths below. */
const COL_WIDTHS = [8, 18, 44, 12, 11, 14, 16, 18, 11, 14, 16, 18, 16];
const widthOfCols = (c1: number, c2: number) => COL_WIDTHS.slice(c1 - 1, c2).reduce((a, b) => a + b, 0);
/**
 * Lines a text needs in a cell `widthChars` wide at `size` pt (wrapped text, a little spare for word breaks / bold).
 * Merged cells are NOT auto-fitted by Excel, so every row height is worked out here — nothing may run out of its cell.
 */
const linesNeeded = (text: string, widthChars: number, size = 10) => {
  const perLine = Math.max(4, Math.floor(widthChars * (11 / Math.max(6, size)) * 0.8));
  return String(text).split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
};

const up = (v: string | null | undefined) => (v ?? '').trim().toUpperCase();
/** A plain whole number is written as a number (so it is a real cell value in the sheet); anything else stays text. */
const numish = (v: string): string | number => (/^(0|[1-9]\d{0,8})$/.test(v.trim()) ? Number(v.trim()) : v.trim());

export function budgetHeaderLayout(model: BudgetExcelModel): HeaderLayout {
  const isFinal = model.kind === 'final';
  const h = model.header;
  const label = (c1: number, c2: number, text: string, align: HeaderCell['align'] = 'right', size = 10): HeaderCell =>
    ({ c1, c2, text, tone: 'label', align, size });
  const box = (c1: number, c2: number, text: string | number, tone: 'gray' | 'white', size = 10): HeaderCell =>
    ({ c1, c2, text, tone, align: 'center', size });

  // The assistant guide prints as "NAME / PAN NO / PHONE" (only the parts that are filled).
  const assistantText = [up(h.assistantGuide), h.assistantPan.trim(), h.assistantPhone.trim()].filter(Boolean).join(' / ');
  // The CEO / leader / guide's "PAN NO / MOBILE NUMBER" box.
  const ceoContact = [h.ceoPan.trim(), h.ceoPhone.trim()].filter(Boolean).join(' / ');
  // The banking-details box starts with the CEO / leader / guide's name (unless the details already begin with it).
  const bankText = (() => {
    const bank = h.bankDetails.trim();
    const name = h.ceoLeader.trim();
    if (!name) return bank;
    if (!bank) return name;
    return bank.toLowerCase().startsWith(name.toLowerCase()) ? bank : `${name} – ${bank}`;
  })();
  // Several tour leaders are listed in one box: make the row taller so the names are not cut off.
  const tourLeaderRowHeight = Math.max(21, Math.min(60, Math.ceil(h.tourLeader.length / 28) * 14 + 7));

  const rows: HeaderRow[] = [
    {
      height: 26,
      cells: [
        label(1, 2, 'BUDGET FOR', 'right', 16), box(3, 3, up(h.company), 'gray', 11),
        label(4, 5, 'PAYMENT TERMS', 'center', 11), box(6, 7, up(h.paymentTerms), 'gray', 9),
        label(8, 8, 'RECEIPT NO', 'center', 11),
        box(9, 10, isFinal ? numish(h.receiptNo || '0') : numish(h.receiptNo), 'white', isFinal ? 16 : 11),
      ],
    },
    {
      // Grows when "Room required" lists several room types, so the wrapped text is not cut off.
      height: Math.max(21, Math.ceil(h.roomRequired.trim().length / 13) * 14),
      cells: [
        label(1, 2, 'BOOKING FILE NO/ TRIP CODE', 'right', 9), box(3, 3, model.tripCode, 'white', 12),
        label(4, 5, 'ROOM REQUIRED'), box(6, 6, numish(h.roomRequired || '0'), 'gray'),
        label(7, 8, 'BUDGET STATUS'), box(9, 10, model.statusLabel, 'white'),
      ],
    },
    {
      height: 21,
      cells: [
        label(1, 2, 'SUPPLIER AGENCY'), box(3, 3, up(h.supplierAgency), 'gray'),
        label(4, 5, 'PORTER REQUIRED'), box(6, 6, numish(h.porterRequired || '0'), 'gray'),
        label(7, 8, 'BUDGET PREPARED BY'), box(9, 10, up(h.preparedBy), 'white'),
      ],
    },
    {
      height: 24,
      cells: [
        label(1, 2, 'NO OF PAX BOOKED (INCLUDING FOREIGN TL)', 'right', 8), box(3, 3, model.pax || '', 'white'),
        label(4, 5, 'QT REFERENCE NUMBER', 'right', 9), box(6, 6, h.qtNumber.trim(), 'gray'),
        label(7, 8, 'BUDGET FINALIZED BY'), box(9, 10, up(h.finalizedBy), 'white'),
      ],
    },
    {
      height: tourLeaderRowHeight,
      cells: [
        label(1, 2, 'NAME OF THE TOURLEADER', 'right', 9), box(3, 3, up(h.tourLeader), 'white', h.tourLeader.length > 40 ? 8 : 10),
        label(4, 7, 'NAME OF THE ASSISTANT GUIDE & PAN NO'), box(8, 10, assistantText || 'NOT REQUIRED', 'white', assistantText.length > 45 ? 8 : 10),
      ],
    },
    {
      height: 32,
      cells: [
        label(1, 2, 'PAN NO / MOBILE NUMBER', 'right', 9), box(3, 3, ceoContact, 'gray'),
        label(4, 6, 'CEO/ LEADER/ GUIDE BANKING DETAILS', 'center'), box(7, 10, bankText, 'gray', 8),
      ],
    },
    {
      height: 38,
      cells: [
        label(1, 1, 'DAY', 'center'), label(2, 2, 'DATE', 'center'),
        label(3, itineraryLastCol(model), 'ITINERARY', 'center'),
        ...model.priceCols.map((k, i) => {
          const col = DAY_PRICE_COLS.find((c) => c.key === k)!;
          return label(itineraryLastCol(model) + 1 + i, itineraryLastCol(model) + 1 + i, col.title, 'center', col.size);
        }),
      ],
    },
  ];

  // A row is as tall as its fullest cell needs (long names, bank details, labels…), never shorter than designed.
  for (const row of rows) {
    for (const c of row.cells) {
      const text = String(c.text ?? '');
      if (!text) continue;
      const need = linesNeeded(text, widthOfCols(c.c1, c.c2), c.size) * c.size * 1.4 + 6;
      if (need > row.height) row.height = Math.ceil(need);
    }
  }

  return {
    banner: isFinal
      ? {
          lead: 'BELOW SHEET TO BE FILLED AS PER ACTUALS DURING FINAL BILLS PRESENTED BY CEOs/ TOURLEADERS & GUIDES - ',
          emphasis: 'MUST BE DONE WITHIN THE DUE DATE MENTIONED IN PRELIMINARY BUDGET',
        }
      : null,
    rows,
  };
}

export function budgetFileName(model: BudgetExcelModel): string {
  const code = (model.tripCode || 'booking').replace(/[^\w.-]+/g, '_');
  return `${code}_${model.kind === 'final' ? 'Final' : 'Preliminary'}_Budget.xlsx`;
}

export async function buildBudgetWorkbook(model: BudgetExcelModel): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(model.statusLabel.slice(0, 31), { views: [{ showGridLines: false }] });
  const isFinal = model.kind === 'final';

  // Columns A…J are the sheet's grid (DAY … DINNER). The section tables below it need one more column for
  // "Payable" (K), and the Final budget two more for the reconciliation (L, M).
  const LAST = isFinal ? 13 : 11;
  const WIDTHS = COL_WIDTHS;
  ws.columns = WIDTHS.slice(0, LAST).map((width) => ({ width }));

  const thin = { style: 'thin' as const, color: { argb: 'FF000000' } };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  const black = { style: 'thin' as const, color: { argb: 'FF000000' } };
  const blackBox = { top: black, left: black, bottom: black, right: black };
  const money = '#,##0';
  const solid = (rgb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: `FF${rgb}` } });
  const toneFill = (tone: HeaderCell['tone']) =>
    solid(tone === 'label' ? (isFinal ? HEADER_FILL.labelFinal : HEADER_FILL.labelPre) : tone === 'gray' ? HEADER_FILL.gray : HEADER_FILL.white);

  let r = 1;

  // ── Final budget: black banner + one blank row ──
  const layout = budgetHeaderLayout(model);
  if (layout.banner) {
    ws.mergeCells(r, 1, r, GRID_COLS);
    const b = ws.getCell(r, 1);
    const white = { name: 'Arial', size: 8, bold: true, color: { argb: 'FFFFFFFF' } };
    b.value = { richText: [{ text: layout.banner.lead, font: white }, { text: layout.banner.emphasis, font: { ...white, italic: true } }] };
    b.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 1; c <= GRID_COLS; c++) ws.getCell(r, c).fill = solid(HEADER_FILL.black);
    ws.getRow(r).height = 24;
    r++;
    ws.getRow(r).height = 22;
    r++;
  }

  // ── Header block + column-header row ──
  for (const row of layout.rows) {
    ws.getRow(r).height = row.height;
    for (const cell of row.cells) {
      if (cell.c2 > cell.c1) ws.mergeCells(r, cell.c1, r, cell.c2);
      ws.getCell(r, cell.c1).value = cell.text === '' ? null : cell.text;
      for (let c = cell.c1; c <= cell.c2; c++) {
        const x = ws.getCell(r, c);
        x.border = blackBox;
        x.fill = toneFill(cell.tone);
        x.font = { name: 'Arial', size: cell.size, bold: true };
        x.alignment = { horizontal: cell.align, vertical: 'middle', wrapText: true };
      }
    }
    r++;
  }

  // ── Day-by-day rows (the grid columns DAY … DINNER) ──
  // The ITINERARY cell spans every column the printed price columns do not use; the price columns sit at the right edge.
  const itLast = itineraryLastCol(model);
  const itChars = WIDTHS.slice(2, itLast).reduce((a, b) => a + b, 0);
  for (const d of model.days) {
    const row = ws.getRow(r);
    const text = dayItineraryText(d);
    if (itLast > 3) ws.mergeCells(r, 3, r, itLast);
    row.getCell(1).value = d.day; row.getCell(2).value = d.date; row.getCell(3).value = text;
    model.priceCols.forEach((k, i) => {
      const cell = row.getCell(itLast + 1 + i);
      cell.value = dayPriceCell(d, k, (n) => n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }));
      cell.numFmt = money;
    });
    for (let c = 1; c <= GRID_COLS; c++) row.getCell(c).border = box;
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'top' };
    row.getCell(2).alignment = { horizontal: 'center', vertical: 'top' };
    row.getCell(3).alignment = { wrapText: true, vertical: 'top' };
    for (let c = itLast + 1; c <= GRID_COLS; c++) row.getCell(c).alignment = { vertical: 'top', wrapText: true };
    // Merged cells are not auto-fitted: give every line (and its wrapping) the height it needs.
    const lines = linesNeeded(text, itChars, 11);
    // The price columns may hold two lines too (e.g. the tour leader count above the amount).
    const priceLines = Math.max(1, ...model.priceCols.map((k) => String(dayPriceCell(d, k, (n) => n.toLocaleString('en-US', { maximumFractionDigits: 0 })) ?? '').split('\n').length));
    row.height = Math.max(16, lines * 15 + 2, priceLines * 15 + 2, d.tourLeaders > 0 && d.guide > 0 ? 30 : 0);
    r++;
  }
  r++;

  // ── Sections ──
  // Columns: A S.N · B:C Description · D Quantity · E Days · F Rate · G Amount · H TDS mode · I TDS % · J TDS · K Payable
  //          (Final: L Preliminary payable · M Difference)
  const head = (rowNo: number) => {
    const row = ws.getRow(rowNo);
    for (let c = 1; c <= LAST; c++) {
      const x = row.getCell(c);
      x.font = { bold: true };
      x.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      x.border = box;
      x.fill = toneFill('label');
    }
  };
  const cols: [number, string][] = [
    [1, 'S.N'], [2, 'Description'], [4, 'Quantity'], [5, 'Days'], [6, 'Rate (NPR)'], [7, 'Amount'],
    [8, 'TDS mode'], [9, 'TDS %'], [10, 'TDS'], [11, 'Payable'],
  ];
  if (isFinal) cols.push([12, 'Preliminary payable'], [13, 'Difference (final − prelim.)']);
  const moneyCols = isFinal ? [6, 7, 10, 11, 12, 13] : [6, 7, 10, 11];
  const sumCols = isFinal ? ['G', 'J', 'K', 'L', 'M'] : ['G', 'J', 'K'];
  const subtotalCells: string[] = [];
  const section = (heading: string, list: BudgetItem[]) => {
    ws.mergeCells(r, 1, r, LAST);
    const h = ws.getCell(r, 1); h.value = heading; h.font = { bold: true, size: 12 }; r++;
    const hr = ws.getRow(r); cols.forEach(([c, v]) => (hr.getCell(c).value = v));
    ws.mergeCells(r, 2, r, 3);
    head(r); hr.height = isFinal ? 46 : 32; r++;
    const first = r;
    if (!list.length) {
      ws.mergeCells(r, 1, r, LAST);
      ws.getCell(r, 1).value = 'None'; ws.getCell(r, 1).font = { italic: true, color: { argb: 'FF64748B' } };
      r++;
    }
    list.forEach((it, idx) => {
      const row = ws.getRow(r);
      const modeLabel = TDS_MODES.find((m) => m.mode === it.tdsMode)?.label ?? '';
      const desc = itemDescription(it);
      ws.mergeCells(r, 2, r, 3);
      row.getCell(1).value = idx + 1;
      row.getCell(2).value = desc;
      row.getCell(4).value = effectiveQty(it); row.getCell(5).value = it.days; row.getCell(6).value = it.rate;
      row.getCell(7).value = { formula: `ROUND(D${r}*E${r}*F${r},0)`, result: r2(effectiveQty(it) * it.days * it.rate) };
      row.getCell(8).value = modeLabel; row.getCell(9).value = it.tdsMode === 'none' ? 0 : it.tdsRate;
      const amt = computeItem(it);
      // Mirrors computeItem(): "deduct" takes TDS out of the amount; "add on top" grosses the amount up.
      if (it.tdsMode === 'deduct') {
        row.getCell(10).value = { formula: `ROUND(G${r}*I${r}/100,0)`, result: amt.tds };
        row.getCell(11).value = { formula: `G${r}-J${r}`, result: amt.payable };
      } else if (it.tdsMode === 'add_on') {
        row.getCell(10).value = { formula: `ROUND(G${r}/(1-I${r}/100)-G${r},0)`, result: amt.tds };
        row.getCell(11).value = { formula: `G${r}`, result: amt.payable };
      } else {
        row.getCell(10).value = 0; row.getCell(11).value = { formula: `G${r}`, result: amt.payable };
      }
      if (isFinal) {
        row.getCell(12).value = model.prelim[it.key] ?? 0;
        row.getCell(13).value = { formula: `K${r}-L${r}`, result: amt.payable - (model.prelim[it.key] ?? 0) };
      }
      for (let c = 1; c <= LAST; c++) row.getCell(c).border = box;
      for (const c of moneyCols) row.getCell(c).numFmt = money;
      row.getCell(1).alignment = { horizontal: 'center', vertical: 'top' };
      row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
      row.getCell(8).alignment = { wrapText: true, vertical: 'top' };
      for (const c of [4, 5, 6, 7, 9, 10, 11, 12, 13]) row.getCell(c).alignment = { vertical: 'top', horizontal: 'right' };
      // Merged cells are not auto-fitted: the row is as tall as the description (B:C) or the TDS mode (H) needs.
      row.height = Math.max(16, linesNeeded(desc, widthOfCols(2, 3), 11) * 15 + 2, linesNeeded(modeLabel, WIDTHS[7], 11) * 15 + 2);
      r++;
    });
    const last = r - 1;
    const sub = ws.getRow(r);
    ws.mergeCells(r, 2, r, 3);
    sub.getCell(2).value = `Sub total ${heading.charAt(0)}`;
    const has = list.length > 0;
    for (const col of sumCols) sub.getCell(col.charCodeAt(0) - 64).value = has ? { formula: `SUM(${col}${first}:${col}${last})` } : 0;
    sub.font = { bold: true };
    for (let c = 1; c <= LAST; c++) { sub.getCell(c).border = box; sub.getCell(c).fill = solid(HEADER_FILL.gray); }
    for (const c of moneyCols) sub.getCell(c).numFmt = money;
    subtotalCells.push(String(r));
    r += 2;
  };
  for (const { key, title } of BUDGET_SECTIONS) section(`${key}. ${title}`, model.sections[key]);

  // ── Grand total + dates ──
  const tot = ws.getRow(r);
  ws.mergeCells(r, 2, r, 3);
  tot.getCell(2).value = 'Total A to H';
  for (const col of sumCols) {
    tot.getCell(col.charCodeAt(0) - 64).value = { formula: subtotalCells.map((s) => `${col}${s}`).join('+') };
  }
  tot.font = { bold: true, size: 12 };
  for (let c = 1; c <= LAST; c++) { tot.getCell(c).border = box; tot.getCell(c).fill = toneFill('label'); }
  for (const c of moneyCols) tot.getCell(c).numFmt = money;
  const totalRow = r;
  r += 2;

  // ── Reconciliation (Final budget) ──
  if (isFinal) {
    ws.mergeCells(r, 1, r, LAST);
    const rh = ws.getCell(r, 1); rh.value = 'Reconciliation'; rh.font = { bold: true, size: 12 }; r++;
    const lines: [string, string][] = [
      ['Preliminary budget (payable)', `L${totalRow}`],
      ['Final budget (payable)', `K${totalRow}`],
      ['Difference (final − preliminary)', `K${totalRow}-L${totalRow}`],
    ];
    for (const [label, f] of lines) {
      ws.mergeCells(r, 2, r, 6);
      ws.getCell(r, 2).value = label; ws.getCell(r, 7).value = { formula: f }; ws.getCell(r, 7).numFmt = money;
      for (let c = 2; c <= 7; c++) ws.getCell(r, c).border = box;
      ws.getCell(r, 2).font = { bold: true };
      r++;
    }
    r++;
  }

  ws.getCell(r, 2).value = 'Prepared on'; ws.getCell(r, 3).value = model.preparedOn; r++;
  ws.getCell(r, 2).value = 'Payable on'; ws.getCell(r, 3).value = ''; r++;
  ws.getCell(r, 2).value = 'Printed on'; ws.getCell(r, 3).value = formatDateForDisplay(new Date());
  for (let k = r - 2; k <= r; k++) ws.getCell(k, 2).font = { bold: true };

  // One typeface for the whole sheet (the company's sheet is Arial); sizes / bold set above are kept.
  ws.eachRow((row: any) => row.eachCell({ includeEmpty: false }, (c: any) => { c.font = { size: 10, ...(c.font ?? {}), name: 'Arial' }; }));

  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/** Builds the workbook and hands it to the browser as a download. */
export async function downloadBudgetExcel(model: BudgetExcelModel): Promise<void> {
  const buffer = await buildBudgetWorkbook(model);
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = budgetFileName(model);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}