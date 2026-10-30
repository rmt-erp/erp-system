// ─────────────────────────────────────────────────────────────────────────────
// activitiesBookingsExcel — "Export to Excel → Activities → All bookings → pick an activity".
//
// One row per booking that includes the chosen activity:
//
//   S.NO | TRIP CODE | ACTIVITY DATE | PAX GROUP SIZE
//
//   • TRIP CODE       — the booking's FILE name (falls back to the booking number).
//   • ACTIVITY DATE   — the day's date: departureDate + (dayNumber − 1), the same rule the
//                       Flight and Hotel sheets use. If the activity happens on more than one
//                       day of the trip, the dates are listed together, e.g. "05 Nov 2026, 07 Nov 2026".
//   • PAX GROUP SIZE  — pax, plus " + n" when the package has n tour leaders (see GroupSize.ts).
//
// A booking's days are read exactly like the booking Edit page reads them (workingDaysOf).
// Nothing is written back — this is read-only. The model builder is pure; only the writer
// touches ExcelJS.
// ─────────────────────────────────────────────────────────────────────────────

import type { Booking } from '@/lib/api/bookingApi';
import { shiftIsoDate } from '@/app/(dashboard)/bookings/[id]/edit/components/booking-days';
import { workingDaysOf } from '@/lib/export/HotelBookingsExcel';
import { groupSizeOf, type TourLeaderMap } from '@/lib/export/GroupSize';

// ── Types ────────────────────────────────────────────────────────────────────

export interface ActivityOption {
  /** Stable key — the activity name, trimmed and lower-cased. */
  key: string;
  name: string;
  bookingCount: number;
  /** How many times it occurs across the bookings (an activity on two days counts twice). */
  occurrenceCount: number;
}

export interface ActivitySheetRow {
  sn: number;
  tripCode: string;
  /** yyyy-MM-dd, oldest first */
  dates: string[];
  groupSize: string;
}

export interface ActivitySheetModel {
  activityName: string;
  rows: ActivitySheetRow[];
}

// ── Reading activities out of a booking ──────────────────────────────────────

const ymd = (d?: string | null): string => (d ? String(d).slice(0, 10) : '');
const isExportable = (b: Booking) => b.status !== 'cancelled';
const clean = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim();
const keyOf = (name: string): string => name.toLowerCase();

interface Occurrence { key: string; name: string; date: string }

/** Every activity of `b`, oldest first. Covers both activity picks and activity-supplier picks. */
function activitiesOf(b: Booking): Occurrence[] {
  const dep = ymd(b.departureDate);
  if (!dep) return [];
  const out: Occurrence[] = [];
  for (const day of workingDaysOf(b)) {
    const date = shiftIsoDate(dep, day.dayNumber - 1);
    const names: string[] = [];
    for (const a of (day as any).activitySelections ?? []) {
      const name = clean(a?.activityName);
      if (name) names.push(name);
    }
    for (const s of (day as any).activitySupplierSelections ?? []) {
      const name = clean(s?.activityName);
      if (name) names.push(name);
    }
    for (const name of names) out.push({ key: keyOf(name), name, date });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

const byDeparture = (a: Booking, b: Booking) => ymd(a.departureDate).localeCompare(ymd(b.departureDate));

// ── The activity picker's list ───────────────────────────────────────────────

/** Every activity used by these bookings, most-booked first. */
export function collectActivities(bookings: Booking[]): ActivityOption[] {
  const map = new Map<string, ActivityOption>();
  for (const b of bookings) {
    if (!isExportable(b)) continue;
    const seen = new Set<string>();
    for (const o of activitiesOf(b)) {
      let opt = map.get(o.key);
      if (!opt) {
        opt = { key: o.key, name: o.name, bookingCount: 0, occurrenceCount: 0 };
        map.set(o.key, opt);
      }
      if (!seen.has(o.key)) {
        seen.add(o.key);
        opt.bookingCount += 1;
      }
      opt.occurrenceCount += 1;
    }
  }
  return Array.from(map.values()).sort((a, b) => b.bookingCount - a.bookingCount || a.name.localeCompare(b.name));
}

// ── Building the sheet ───────────────────────────────────────────────────────

/** Builds the sheet for one activity. Returns null when no booking includes it. */
export function buildActivitySheetModel(
  bookings: Booking[],
  activityKey: string,
  tourLeaders?: TourLeaderMap,
): ActivitySheetModel | null {
  let activityName = '';
  const rows: ActivitySheetRow[] = [];
  for (const b of bookings.filter(isExportable).sort(byDeparture)) {
    const dates: string[] = [];
    for (const o of activitiesOf(b)) {
      if (o.key !== activityKey) continue;
      if (!activityName) activityName = o.name;
      if (!dates.includes(o.date)) dates.push(o.date);
    }
    if (!dates.length) continue;
    rows.push({
      sn: rows.length + 1,
      tripCode: b.bookingFileName?.trim() || b.bookingNumber || '',
      dates,
      groupSize: groupSizeOf(b, tourLeaders),
    });
  }
  return rows.length ? { activityName: activityName || 'Activity', rows } : null;
}

// ── Writing the .xlsx ────────────────────────────────────────────────────────

const toExcelDate = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const formatDisplay = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
};

const COLORS = { header: 'FF00FF00', idCols: 'FFC6D9F5', white: 'FFFFFFFF' };

function safeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31);
  return cleaned || 'Activity';
}

export function activityExportFileName(activityName: string, now = new Date()): string {
  const slug = activityName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'activity';
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `${slug}-activity-bookings-${stamp}.xlsx`;
}

/** Renders the model into an .xlsx file (returned as bytes). */
export async function buildActivityWorkbook(model: ActivitySheetModel): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(safeSheetName(model.activityName), {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const black = { argb: 'FF000000' };
  const border = (style: 'thin' | 'medium'): any => ({ top: { style, color: black }, left: { style, color: black }, bottom: { style, color: black }, right: { style, color: black } });
  const fill = (argb: string): any => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const style = (cell: any, bg: string, bold: boolean, kind: 'thin' | 'medium') => {
    cell.fill = fill(bg);
    cell.font = { name: 'Arial', size: 10, bold, color: black };
    cell.border = border(kind);
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  };

  // Columns: S.NO | TRIP CODE | ACTIVITY DATE | PAX GROUP SIZE
  const headers = ['S.NO', 'TRIP CODE', 'ACTIVITY DATE', 'PAX GROUP SIZE'];
  [8, 26, 24, 16].forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  headers.forEach((text, i) => {
    const cell = ws.getCell(1, i + 1);
    cell.value = text;
    style(cell, COLORS.header, true, 'medium');
  });
  ws.getRow(1).height = 32;

  model.rows.forEach((row, idx) => {
    const r = idx + 2;
    ws.getRow(r).height = 18;

    const sn = ws.getCell(r, 1);
    sn.value = row.sn;
    style(sn, COLORS.idCols, false, 'thin');

    const trip = ws.getCell(r, 2);
    trip.value = row.tripCode;
    style(trip, COLORS.idCols, false, 'thin');

    const date = ws.getCell(r, 3);
    if (row.dates.length === 1) {
      date.value = toExcelDate(row.dates[0]);
      date.numFmt = 'dd mmm yyyy';
    } else {
      date.value = row.dates.map(formatDisplay).join(', ');
    }
    style(date, COLORS.white, false, 'thin');

    const group = ws.getCell(r, 4);
    group.value = row.groupSize;
    style(group, COLORS.white, false, 'thin');
  });

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/** Builds the workbook and hands it to the browser as a download. */
export async function downloadActivityBookingsExcel(model: ActivitySheetModel): Promise<void> {
  const buffer = await buildActivityWorkbook(model);
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = activityExportFileName(model.activityName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}