// ─────────────────────────────────────────────────────────────────────────────
// flightBookingsExcel — "Export to Excel → Flight → All bookings → pick sectors".
//
// One row per booking that flies at least one of the picked sectors:
//
//   SN | TRIP CODE | <SECTOR 1> FLIGHT | <SECTOR 2> FLIGHT … | GROUP SIZE
//
// Each sector column holds that booking's flight date for the sector. The flight date is the
// day's date: departureDate + (dayNumber − 1) — the same rule the Ticketing tab and the vendor
// emails use. A booking's days are read exactly like the booking Edit page reads them
// (see workingDaysOf). Nothing is written back — this is read-only.
//
// The model builder is pure (no React, no network); only the writer touches ExcelJS.
// ─────────────────────────────────────────────────────────────────────────────

import type { Booking } from '@/lib/api/bookingApi';
import { shiftIsoDate } from '@/app/(dashboard)/bookings/[id]/edit/components/booking-days';
import { workingDaysOf } from '@/lib/export/HotelBookingsExcel';
import { groupSizeOf, type TourLeaderMap } from '@/lib/export/GroupSize';

// ── Types ────────────────────────────────────────────────────────────────────

export interface SectorOption {
  /** Stable key — the sector name, trimmed and lower-cased. */
  key: string;
  /** The sector as written on the itinerary, e.g. "KTM - LUA". */
  name: string;
  bookingCount: number;
  flightCount: number;
}

export interface FlightSheetRow {
  sn: number;
  tripCode: string;
  /** sector key → flight dates (yyyy-MM-dd), oldest first */
  dates: Map<string, string[]>;
  groupSize: string;
}

export interface FlightSheetModel {
  sectors: { key: string; name: string }[];
  rows: FlightSheetRow[];
}

// ── Reading flights out of a booking ─────────────────────────────────────────

const ymd = (d?: string | null): string => (d ? String(d).slice(0, 10) : '');
const isExportable = (b: Booking) => b.status !== 'cancelled';

const sectorKeyOf = (name: string): string => name.replace(/\s+/g, ' ').trim().toLowerCase();

/** The sector shown for a flight selection — falls back to the airline when no sector was picked. */
function sectorNameOf(a: any): string {
  const sector = String(a?.sectorName ?? '').replace(/\s+/g, ' ').trim();
  if (sector) return sector;
  return String(a?.vendorName ?? '').trim() || 'Unnamed sector';
}

interface Flight { key: string; name: string; date: string }

/** Every flight of `b`, oldest first. */
function flightsOf(b: Booking): Flight[] {
  const dep = ymd(b.departureDate);
  if (!dep) return [];
  const out: Flight[] = [];
  for (const day of workingDaysOf(b)) {
    for (const a of (day as any).airlineSelections ?? []) {
      const name = sectorNameOf(a);
      out.push({ key: sectorKeyOf(name), name, date: shiftIsoDate(dep, day.dayNumber - 1) });
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

const byDeparture = (a: Booking, b: Booking) => ymd(a.departureDate).localeCompare(ymd(b.departureDate));

// ── The sector picker's list ─────────────────────────────────────────────────

/**
 * Every sector flown by these bookings. Listed in the order they first occur in a trip
 * (earliest booking first, flights oldest first), so "KTM - LUA" comes before "LUA - KTM".
 */
export function collectSectors(bookings: Booking[]): SectorOption[] {
  const map = new Map<string, SectorOption>();
  for (const b of bookings.filter(isExportable).sort(byDeparture)) {
    const seen = new Set<string>();
    for (const f of flightsOf(b)) {
      let opt = map.get(f.key);
      if (!opt) {
        opt = { key: f.key, name: f.name, bookingCount: 0, flightCount: 0 };
        map.set(f.key, opt);
      }
      if (!seen.has(f.key)) {
        seen.add(f.key);
        opt.bookingCount += 1;
      }
      opt.flightCount += 1;
    }
  }
  return Array.from(map.values());
}

// ── Building the sheet ───────────────────────────────────────────────────────

/** Builds the sheet for the picked sectors. Returns null when no booking flies any of them. */
export function buildFlightSheetModel(bookings: Booking[], sectorKeys: string[], tourLeaders?: TourLeaderMap): FlightSheetModel | null {
  if (!sectorKeys.length) return null;
  const wanted = new Set(sectorKeys);
  // Column order = the picker's order, not the order the boxes were ticked.
  const sectors = collectSectors(bookings)
    .filter((s) => wanted.has(s.key))
    .map((s) => ({ key: s.key, name: s.name }));
  if (!sectors.length) return null;

  const rows: FlightSheetRow[] = [];
  for (const b of bookings.filter(isExportable).sort(byDeparture)) {
    const dates = new Map<string, string[]>();
    for (const f of flightsOf(b)) {
      if (!wanted.has(f.key)) continue;
      const list = dates.get(f.key) ?? [];
      if (!list.includes(f.date)) list.push(f.date);
      dates.set(f.key, list);
    }
    if (!dates.size) continue;
    rows.push({
      sn: rows.length + 1,
      tripCode: b.bookingFileName?.trim() || b.bookingNumber || '',
      dates,
      groupSize: groupSizeOf(b, tourLeaders),
    });
  }
  return rows.length ? { sectors, rows } : null;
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

export function flightExportFileName(now = new Date()): string {
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `flight-bookings-${stamp}.xlsx`;
}

/** Renders the model into an .xlsx file (returned as bytes). */
export async function buildFlightWorkbook(model: FlightSheetModel): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Flights', {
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

  // Columns: SN | TRIP CODE | one per sector | GROUP SIZE
  const headers = ['SN', 'TRIP CODE', ...model.sectors.map((s) => `${s.name.toUpperCase()} FLIGHT`), 'GROUP SIZE'];
  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 26;
  model.sectors.forEach((_, i) => { ws.getColumn(3 + i).width = 20; });
  ws.getColumn(headers.length).width = 14;

  headers.forEach((text, i) => {
    const cell = ws.getCell(1, i + 1);
    cell.value = text;
    style(cell, COLORS.header, true, 'medium');
  });
  ws.getRow(1).height = 42;

  model.rows.forEach((row, idx) => {
    const r = idx + 2;
    ws.getRow(r).height = 18;

    const sn = ws.getCell(r, 1);
    sn.value = row.sn;
    style(sn, COLORS.idCols, false, 'thin');

    const trip = ws.getCell(r, 2);
    trip.value = row.tripCode;
    style(trip, COLORS.idCols, false, 'thin');

    model.sectors.forEach((s, i) => {
      const cell = ws.getCell(r, 3 + i);
      const dates = row.dates.get(s.key);
      if (dates?.length === 1) {
        cell.value = toExcelDate(dates[0]);
        cell.numFmt = 'dd mmm yyyy';
      } else if (dates?.length) {
        cell.value = dates.map(formatDisplay).join(', ');
      }
      style(cell, COLORS.white, false, 'thin');
    });

    const group = ws.getCell(r, headers.length);
    group.value = row.groupSize;
    style(group, COLORS.white, false, 'thin');
  });

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/** Builds the workbook and hands it to the browser as a download. */
export async function downloadFlightBookingsExcel(model: FlightSheetModel): Promise<void> {
  const buffer = await buildFlightWorkbook(model);
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = flightExportFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}