// Preliminary budget workbook ("PRE TRIP BUDGET") for one booking.
//
// Same split as the other files in lib/export: the model builder is pure (no React, no network); only the writer
// touches ExcelJS and the browser. The Preliminary and the Final budget are two separate files.
//
// Layout (from the company's budget workbook):
//   header block → day-by-day table → A. Trip expense details → B. Permit & entrance fees → C. Special area permits
//   → Total A+B+C → prepared / payable / printed dates.
// All amounts are NPR, at base prices. Values are real numbers with live formulas, so the sheet can be edited afterwards.

import type { Booking } from '@/lib/api/bookingApi';
import { formatDateForDisplay } from '@/lib/date-format';
import {
  BUDGET_KINDS, BUDGET_SECTIONS, TDS_MODES, categoryLabel, computeItem, budgetSectionOfItem,
  type BudgetHeaderFields, type BudgetItem, type BudgetKind, type BudgetSection,
} from '@/lib/booking-budget';

export type BudgetHeaderInput = BudgetHeaderFields;

export interface BudgetDayInfo {
  dayNumber: number;
  title: string;
}

export interface BudgetExcelModel {
  kind: BudgetKind;
  statusLabel: string;
  tripCode: string;
  agent: string;
  pax: number;
  header: BudgetHeaderInput;
  departureDate: string;
  days: { day: number; date: string; itinerary: string; guide: number; porter: number; teahouse: number; meal: number }[];
  sectionA: BudgetItem[];
  sectionB: BudgetItem[];
  sectionC: BudgetItem[];
  preparedOn: string;
  /** Final budget only: the preliminary payable amount per item key (the unedited base-price figure). */
  prelim: Record<string, number>;
}

const isPorter = (i: BudgetItem) => /porter/i.test(`${i.label} ${i.detail}`);

function addDays(iso: string, n: number): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + n);
  return formatDateForDisplay(d);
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
): BudgetExcelModel {
  const statusLabel = BUDGET_KINDS.find((k) => k.kind === kind)?.statusLabel ?? 'BUDGET';
  const perDay = (day: number, pred: (i: BudgetItem) => boolean) =>
    items.filter((i) => i.dayNumber === day && pred(i)).reduce((s, i) => s + computeItem(i).payable, 0);

  // Removed lines (final budget) are listed after the live ones with quantity 0, so their final amount is 0 and the
  // reconciliation shows the whole preliminary figure as a saving.
  const removedRows: BudgetItem[] = kind === 'final'
    ? removed.map((b) => ({ ...b, quantity: 0, label: `${b.label} (removed)` }))
    : [];
  const inSection = (sec: BudgetSection) =>
    [...items, ...removedRows].filter((i) => budgetSectionOfItem(i) === sec);

  return {
    kind, statusLabel,
    tripCode: booking.bookingNumber || booking.bookingFileName || '',
    agent: booking.agentName ?? '',
    pax: booking.paxSize ?? booking.adultsCount ?? 0,
    header,
    departureDate: booking.departureDate,
    days: days.map((d) => ({
      day: d.dayNumber,
      date: addDays(booking.departureDate, d.dayNumber - 1),
      itinerary: d.title,
      guide: perDay(d.dayNumber, (i) => i.category === 'guide' && !isPorter(i)),
      porter: perDay(d.dayNumber, (i) => i.category === 'guide' && isPorter(i)),
      teahouse: perDay(d.dayNumber, (i) => i.category === 'hotel'),
      meal: perDay(d.dayNumber, (i) => i.category === 'meal'),
    })),
    sectionA: inSection('A'),
    sectionB: inSection('B'),
    sectionC: inSection('C'),
    preparedOn: formatDateForDisplay(new Date()),
    prelim: kind === 'final' ? Object.fromEntries(baseline.map((b) => [b.key, computeItem(b).payable])) : {},
  };
}

export const itemDescription = (it: BudgetItem) =>
  `${it.label}${it.detail ? ` — ${it.detail}` : ''}${it.dayNumber ? ` (Day ${it.dayNumber})` : ''} [${categoryLabel(it.category)}]`;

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

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The numbers of the workbook, worked out in code (the file itself holds live formulas that give the same values).
 * The on-page preview reads this, so what you see is what the file contains.
 */
export function computeSheet(model: BudgetExcelModel): BudgetSheet {
  const lists: Record<BudgetSection, BudgetItem[]> = { A: model.sectionA, B: model.sectionB, C: model.sectionC };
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
      const amount = r2(it.quantity * it.days * it.rate);
      const prelim = isFinal ? model.prelim[it.key] ?? 0 : 0;
      const row: SheetRow = {
        sn: idx + 1, description: itemDescription(it), quantity: it.quantity, days: it.days, rate: it.rate,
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

export function budgetFileName(model: BudgetExcelModel): string {
  const code = (model.tripCode || 'booking').replace(/[^\w.-]+/g, '_');
  return `${code}_${model.kind === 'final' ? 'Final' : 'Preliminary'}_Budget.xlsx`;
}

export async function buildBudgetWorkbook(model: BudgetExcelModel): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(model.statusLabel.slice(0, 31), { views: [{ showGridLines: false }] });
  ws.columns = [
    { width: 7 }, { width: 44 }, { width: 14 }, { width: 11 }, { width: 11 },
    { width: 15 }, { width: 14 }, { width: 10 }, { width: 14 }, { width: 16 },
  ];
  const isFinal = model.kind === 'final';
  // Final budget adds two reconciliation columns: Preliminary payable (K) and Difference (L).
  const LAST = isFinal ? 12 : 10;
  if (isFinal) { ws.getColumn(11).width = 18; ws.getColumn(12).width = 16; }
  const thin = { style: 'thin' as const, color: { argb: 'FF94A3B8' } };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  const money = '#,##0.00';
  const head = (row: any) => {
    row.font = { bold: true };
    row.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    row.eachCell((c: any) => { c.border = box; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }; });
  };

  let r = 1;
  ws.mergeCells(r, 1, r, LAST);
  const title = ws.getCell(r, 1);
  title.value = model.statusLabel;
  title.font = { bold: true, size: 15 };
  title.alignment = { horizontal: 'center' };
  r += 2;

  // ── Header block ──
  const info: [string, string, string, string][] = [
    ['Budget for', model.agent, 'Trip code', model.tripCode],
    ['Supplier agency', model.header.supplierAgency, 'Pax', String(model.pax)],
    ['QT number', model.header.qtNumber, 'Tour leader', model.header.tourLeader],
    ['Payment terms', model.header.paymentTerms, 'Departure', formatDateForDisplay(model.departureDate)],
  ];
  for (const [l1, v1, l2, v2] of info) {
    ws.mergeCells(r, 3, r, 5); ws.mergeCells(r, 8, r, LAST);
    ws.getCell(r, 1).value = l1; ws.mergeCells(r, 1, r, 2);
    ws.getCell(r, 3).value = v1;
    ws.getCell(r, 6).value = l2; ws.mergeCells(r, 6, r, 7);
    ws.getCell(r, 8).value = v2;
    ws.getCell(r, 1).font = { bold: true }; ws.getCell(r, 6).font = { bold: true };
    for (let c = 1; c <= LAST; c++) ws.getCell(r, c).border = box;
    r++;
  }
  r++;

  // ── Day-by-day ──
  const dayHead = ws.getRow(r);
  ['Day', 'Itinerary', 'Date', '', '', 'Guide', 'Porter', '', 'Teahouse', 'Meal'].forEach((v, i) => (dayHead.getCell(i + 1).value = v));
  ws.mergeCells(r, 3, r, 5); ws.mergeCells(r, 7, r, 8);
  head(dayHead); r++;
  for (const d of model.days) {
    const row = ws.getRow(r);
    row.getCell(1).value = d.day; row.getCell(2).value = d.itinerary; row.getCell(3).value = d.date;
    ws.mergeCells(r, 3, r, 5); ws.mergeCells(r, 7, r, 8);
    row.getCell(6).value = d.guide || null; row.getCell(7).value = d.porter || null;
    row.getCell(9).value = d.teahouse || null; row.getCell(10).value = d.meal || null;
    for (let c = 1; c <= LAST; c++) { row.getCell(c).border = box; if (c >= 6) row.getCell(c).numFmt = money; }
    row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
    r++;
  }
  r++;

  // ── Sections ──
  const cols = ['S.N', 'Description', 'Quantity', 'Days', 'Rate (NPR)', 'Amount', 'TDS mode', 'TDS %', 'TDS', 'Payable'];
  if (isFinal) cols.push('Preliminary payable', 'Difference (final − prelim.)');
  const moneyCols = isFinal ? [5, 6, 9, 10, 11, 12] : [5, 6, 9, 10];
  const sumCols = isFinal ? ['F', 'I', 'J', 'K', 'L'] : ['F', 'I', 'J'];
  const subtotalCells: string[] = [];
  const section = (heading: string, list: BudgetItem[]) => {
    ws.mergeCells(r, 1, r, LAST);
    const h = ws.getCell(r, 1); h.value = heading; h.font = { bold: true, size: 12 }; r++;
    const hr = ws.getRow(r); cols.forEach((v, i) => (hr.getCell(i + 1).value = v)); head(hr); r++;
    const first = r;
    if (!list.length) {
      ws.mergeCells(r, 1, r, LAST);
      ws.getCell(r, 1).value = 'None'; ws.getCell(r, 1).font = { italic: true, color: { argb: 'FF64748B' } };
      r++;
    }
    list.forEach((it, idx) => {
      const row = ws.getRow(r);
      const modeLabel = TDS_MODES.find((m) => m.mode === it.tdsMode)?.label ?? '';
      row.getCell(1).value = idx + 1;
      row.getCell(2).value = itemDescription(it);
      row.getCell(3).value = it.quantity; row.getCell(4).value = it.days; row.getCell(5).value = it.rate;
      row.getCell(6).value = { formula: `C${r}*D${r}*E${r}`, result: it.quantity * it.days * it.rate };
      row.getCell(7).value = modeLabel; row.getCell(8).value = it.tdsMode === 'none' ? 0 : it.tdsRate;
      const amt = computeItem(it);
      // Mirrors computeItem(): "deduct" takes TDS out of the amount; "add on top" grosses the amount up.
      if (it.tdsMode === 'deduct') {
        row.getCell(9).value = { formula: `ROUND(F${r}*H${r}/100,2)`, result: amt.tds };
        row.getCell(10).value = { formula: `F${r}-I${r}`, result: amt.payable };
      } else if (it.tdsMode === 'add_on') {
        row.getCell(9).value = { formula: `ROUND(F${r}/(1-H${r}/100)-F${r},2)`, result: amt.tds };
        row.getCell(10).value = { formula: `F${r}`, result: amt.payable };
      } else {
        row.getCell(9).value = 0; row.getCell(10).value = { formula: `F${r}`, result: amt.payable };
      }
      if (isFinal) {
        row.getCell(11).value = model.prelim[it.key] ?? 0;
        row.getCell(12).value = { formula: `J${r}-K${r}`, result: amt.payable - (model.prelim[it.key] ?? 0) };
      }
      for (let c = 1; c <= LAST; c++) row.getCell(c).border = box;
      for (const c of moneyCols) row.getCell(c).numFmt = money;
      row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
      r++;
    });
    const last = r - 1;
    const sub = ws.getRow(r);
    sub.getCell(2).value = `Sub total ${heading.charAt(0)}`;
    const has = list.length > 0;
    for (const col of sumCols) sub.getCell(col.charCodeAt(0) - 64).value = has ? { formula: `SUM(${col}${first}:${col}${last})` } : 0;
    sub.font = { bold: true };
    for (let c = 1; c <= LAST; c++) sub.getCell(c).border = box;
    for (const c of moneyCols) sub.getCell(c).numFmt = money;
    subtotalCells.push(String(r));
    r += 2;
  };
  section('A. Trip expense details', model.sectionA);
  section('B. Permit & entrance fees', model.sectionB);
  section('C. Special area permits', model.sectionC);

  // ── Grand total + dates ──
  const tot = ws.getRow(r);
  tot.getCell(2).value = 'Total A + B + C';
  for (const col of sumCols) {
    tot.getCell(col.charCodeAt(0) - 64).value = { formula: subtotalCells.map((s) => `${col}${s}`).join('+') };
  }
  tot.font = { bold: true, size: 12 };
  for (let c = 1; c <= LAST; c++) { tot.getCell(c).border = box; tot.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }; }
  for (const c of moneyCols) tot.getCell(c).numFmt = money;
  const totalRow = r;
  r += 2;

  // ── Reconciliation (Final budget) ──
  if (isFinal) {
    ws.mergeCells(r, 1, r, LAST);
    const rh = ws.getCell(r, 1); rh.value = 'Reconciliation'; rh.font = { bold: true, size: 12 }; r++;
    const lines: [string, string][] = [
      ['Preliminary budget (payable)', `K${totalRow}`],
      ['Final budget (payable)', `J${totalRow}`],
      ['Difference (final − preliminary)', `J${totalRow}-K${totalRow}`],
    ];
    for (const [label, f] of lines) {
      ws.mergeCells(r, 2, r, 5);
      ws.getCell(r, 2).value = label; ws.getCell(r, 6).value = { formula: f }; ws.getCell(r, 6).numFmt = money;
      for (let c = 2; c <= 6; c++) ws.getCell(r, c).border = box;
      ws.getCell(r, 2).font = { bold: true };
      r++;
    }
    r++;
  }

  ws.getCell(r, 2).value = 'Prepared on'; ws.getCell(r, 3).value = model.preparedOn; r++;
  ws.getCell(r, 2).value = 'Payable on'; ws.getCell(r, 3).value = ''; r++;
  ws.getCell(r, 2).value = 'Printed on'; ws.getCell(r, 3).value = formatDateForDisplay(new Date());
  for (let k = r - 2; k <= r; k++) ws.getCell(k, 2).font = { bold: true };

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