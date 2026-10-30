// ─────────────────────────────────────────────────────────────────────────────
// hotelBookingsExcel — "Export to Excel → Hotel → All bookings → Single hotel".
//
// One row per booking that stays at the chosen hotel:
//
//   SN | TRIP CODE | PRE NIGHT (n ROOMS …) | 1st Visit · 1st Visit Departure |
//   2nd Visit · 2nd Visit Departure … | POST NIGHT (n ROOMS …) | GROUP SIZE | ROOM REQUIRED
//
// How a booking's stay is read (nothing is written back — this is read-only):
//   • The booking's CURRENT day list is rebuilt exactly like the booking Edit page does
//     (new shape = itinerarySnapshot, older shape = snapshot + added items + deleted days).
//   • Day N falls on departureDate + (N − 1). Every day that carries the hotel is one night,
//     checked in on that day's date.
//   • Nights flagged as a pre / post night (see lib/booking-nights.ts) go to the PRE / POST
//     NIGHT columns, grouped by how many rooms that night holds ("3 ROOMS", "4 ROOMS" …).
//   • The remaining nights are the visits: a run of consecutive nights is ONE visit
//     (check-in = first night, departure = the morning after the last night). A gap starts
//     the next visit, so a hotel used twice shows as "1st Visit" and "2nd Visit".
//
// The model builder is pure (no React, no network) so it can be unit-tested; only
// `downloadHotelBookingsExcel` touches ExcelJS / the browser.
// ─────────────────────────────────────────────────────────────────────────────

import type { Booking } from '@/lib/api/bookingApi';
import type { ItineraryDay } from '@/lib/api/itineraryApi';
import { buildLegacyWorkingDays, normalizeDays, shiftIsoDate } from '@/app/(dashboard)/bookings/[id]/edit/components/booking-days';
import { groupSizeOf, type TourLeaderMap } from '@/lib/export/GroupSize';

/** How the tour leader's room is named in the "ROOM REQUIRED" column (e.g. "1 SGL (TL)"). */
export const TOUR_LEADER_LABEL = 'TL';

const EDITOR_KEY = '_editor';
const INSERTED_DAYS_KEY = '_insertedDayNumbers';

// ── Types ────────────────────────────────────────────────────────────────────

export interface HotelOption {
  /** Stable key — the hotel's vendor id (or its lower-cased name when a selection has no id). */
  key: string;
  name: string;
  bookingCount: number;
  nightCount: number;
}

interface Night {
  date: string; // yyyy-MM-dd — the check-in date of this night
  rooms: number;
  kind: 'pre' | 'main' | 'post';
}

interface Visit {
  checkIn: string;
  departure: string;
}

export interface HotelSheetRow {
  sn: number;
  tripCode: string;
  /** rooms count → dates of the pre nights holding that many rooms */
  pre: Map<number, string[]>;
  visits: Visit[];
  post: Map<number, string[]>;
  groupSize: string;
  roomRequired: string;
}

export interface HotelSheetModel {
  hotelName: string;
  /** Two/three letter short name used in the group headers, e.g. "TC". */
  shortName: string;
  preRoomColumns: number[];
  postRoomColumns: number[];
  visitCount: number;
  rows: HotelSheetRow[];
}

// ── Reading a booking's current days ─────────────────────────────────────────

const ymd = (d?: string | null): string => (d ? String(d).slice(0, 10) : '');

/** The booking's CURRENT day list — the same one the booking Edit page works on. */
export function workingDaysOf(b: Booking): ItineraryDay[] {
  const snapshot: any[] = Array.isArray(b.itinerarySnapshot) ? (b.itinerarySnapshot as any[]) : [];
  const rawAdded: Record<string, any> = (b.addedItems as any) ?? {};
  const editor = rawAdded[EDITOR_KEY];
  const isNewShape = editor?.version === 2 && Array.isArray(b.itinerarySnapshot);

  if (isNewShape) {
    const corrupt = snapshot.some((d) => !d || typeof d !== 'object' || Array.isArray(d));
    const source = corrupt && Array.isArray(editor?.originalDays) ? editor.originalDays : snapshot;
    return normalizeDays(source as ItineraryDay[]);
  }

  const addedDays: Record<number, ItineraryDay> = {};
  for (const [k, v] of Object.entries(rawAdded)) {
    if (k === INSERTED_DAYS_KEY || k === EDITOR_KEY) continue;
    const n = Number(k);
    if (!Number.isNaN(n) && v) addedDays[n] = v as ItineraryDay;
  }
  const rawInserted = rawAdded[INSERTED_DAYS_KEY];
  const insertedDayNumbers: number[] = Array.isArray(rawInserted)
    ? Array.from(new Set<number>(rawInserted.map(Number).filter((n) => Number.isInteger(n) && n >= 1))).sort((a, b) => a - b)
    : [];

  return buildLegacyWorkingDays({
    frozenDays: snapshot as ItineraryDay[],
    deletedDayNumbers: b.deletedDayNumbers ?? [],
    insertedDayNumbers,
    addedDays,
    departureDate: ymd(b.departureDate) || null,
    returnDate: ymd(b.returnDate) || null,
  });
}

/** Blank days the office inserted in front of an older-shape booking are its pre nights. */
function leadingInsertedDayNumbers(b: Booking): Set<number> {
  const raw = (b.addedItems as any)?.[INSERTED_DAYS_KEY];
  const out = new Set<number>();
  if (!Array.isArray(raw)) return out;
  const sorted: number[] = Array.from(new Set<number>(raw.map(Number).filter((n) => Number.isInteger(n) && n >= 1))).sort((a, b) => a - b);
  let expected = 1;
  for (const n of sorted) {
    if (n !== expected) break;
    out.add(n);
    expected += 1;
  }
  return out;
}

function nightKindOf(day: any, legacyPre: Set<number>): Night['kind'] {
  const flag = day?._nightExtension;
  if (flag === 'pre' || flag === 'post') return flag;
  const title = String(day?.title ?? '').trim().toLowerCase();
  if (title.startsWith('pre-night') || title.startsWith('pre night')) return 'pre';
  if (title.startsWith('post-night') || title.startsWith('post night')) return 'post';
  if (day?._insertedBlank || legacyPre.has(day?.dayNumber)) return 'pre';
  return 'main';
}

const hotelKeyOf = (h: any): string => String(h?.vendorId ?? '').trim();
const hotelNameOf = (h: any): string => String(h?.vendorName ?? '').trim();

function roomsOfSelection(h: any): number | null {
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  if (Array.isArray(explicit) && explicit.length) {
    const n = explicit.reduce((s: number, r: any) => s + (Number(r?._quantity ?? 1) || 0), 0);
    return n > 0 ? n : null;
  }
  return null;
}

/** Rooms a booking holds in total — used when a night carries no explicit room assignment. */
function bookingRoomTotal(b: Booking): number {
  if (b.bookingType === 'block') {
    const t = (Number(b.blockSingleRooms) || 0) + (Number(b.blockDoubleTwinRooms) || 0) + (Number(b.blockTourLeaderRooms) || 0);
    if (t > 0) return t;
  }
  if (Array.isArray(b.roomAssignments) && b.roomAssignments.length > 0) return b.roomAssignments.length;
  return 1;
}

/** Every night of `b` spent at the hotel `key`, oldest first. */
function nightsAtHotel(b: Booking, key: string): Night[] {
  const dep = ymd(b.departureDate);
  if (!dep) return [];
  const legacyPre = leadingInsertedDayNumbers(b);
  const nights: Night[] = [];

  for (const day of workingDaysOf(b)) {
    const here = ((day as any).hotelSelections ?? []).filter((h: any) => hotelKeyOf(h) === key);
    if (!here.length) continue;
    let rooms = 0;
    let known = false;
    for (const h of here) {
      const r = roomsOfSelection(h);
      if (r != null) { rooms += r; known = true; }
    }
    nights.push({
      date: shiftIsoDate(dep, day.dayNumber - 1),
      rooms: known ? rooms : bookingRoomTotal(b),
      kind: nightKindOf(day, legacyPre),
    });
  }
  return nights.sort((a, b) => a.date.localeCompare(b.date));
}

// ── The hotel picker's list ──────────────────────────────────────────────────

const isExportable = (b: Booking) => b.status !== 'cancelled';

/** Every hotel used by these bookings, most-booked first. */
export function collectHotels(bookings: Booking[]): HotelOption[] {
  const map = new Map<string, HotelOption>();
  for (const b of bookings) {
    if (!isExportable(b)) continue;
    const seenInBooking = new Set<string>();
    for (const day of workingDaysOf(b)) {
      for (const h of (day as any).hotelSelections ?? []) {
        const key = hotelKeyOf(h);
        if (!key) continue;
        let opt = map.get(key);
        if (!opt) {
          opt = { key, name: hotelNameOf(h) || 'Unnamed hotel', bookingCount: 0, nightCount: 0 };
          map.set(key, opt);
        }
        if (!opt.name || opt.name === 'Unnamed hotel') opt.name = hotelNameOf(h) || opt.name;
        if (!seenInBooking.has(key)) {
          seenInBooking.add(key);
          opt.bookingCount += 1;
        }
        opt.nightCount += 1;
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.bookingCount - a.bookingCount || a.name.localeCompare(b.name));
}

// ── Building the sheet ───────────────────────────────────────────────────────

function shortNameOf(name: string): string {
  const letters = name
    .split(/[\s\-–&/]+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, ''))
    .filter(Boolean)
    .map((w) => w[0].toUpperCase())
    .join('');
  return (letters || name).slice(0, 4);
}

function pushTo(map: Map<number, string[]>, rooms: number, date: string) {
  const list = map.get(rooms) ?? [];
  list.push(date);
  map.set(rooms, list);
}

function roomRequiredOf(b: Booking): string {
  if (b.bookingType === 'block') {
    const parts: string[] = [];
    const dbl = Number(b.blockDoubleTwinRooms) || 0;
    const sgl = Number(b.blockSingleRooms) || 0;
    const tl = Number(b.blockTourLeaderRooms) || 0;
    if (dbl > 0) parts.push(`${dbl} DBL/ TWIN`);
    if (sgl > 0) parts.push(`${sgl} SGL`);
    if (tl > 0) parts.push(`${tl} SGL (${TOUR_LEADER_LABEL})`);
    return parts.join(' + ');
  }
  const counts = new Map<string, number>();
  for (const r of b.roomAssignments ?? []) {
    const name = (r.roomTypeName || 'Room').trim();
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([n, c]) => `${c} ${n}`).join(' + ');
}

/** Builds the sheet's content for one hotel. Returns null when no booking stays there. */
export function buildHotelSheetModel(bookings: Booking[], hotelKey: string, tourLeaders?: TourLeaderMap): HotelSheetModel | null {
  const sorted = bookings
    .filter(isExportable)
    .slice()
    .sort((a, b) => ymd(a.departureDate).localeCompare(ymd(b.departureDate)));

  let hotelName = '';
  const preRoomColumns: number[] = [];
  const postRoomColumns: number[] = [];
  let visitCount = 0;
  const rows: HotelSheetRow[] = [];

  for (const b of sorted) {
    const nights = nightsAtHotel(b, hotelKey);
    if (!nights.length) continue;

    if (!hotelName) {
      for (const day of workingDaysOf(b)) {
        const h = ((day as any).hotelSelections ?? []).find((x: any) => hotelKeyOf(x) === hotelKey);
        if (h && hotelNameOf(h)) { hotelName = hotelNameOf(h); break; }
      }
    }

    const pre = new Map<number, string[]>();
    const post = new Map<number, string[]>();
    const mainDates: string[] = [];
    for (const n of nights) {
      if (n.kind === 'pre') {
        pushTo(pre, n.rooms, n.date);
        if (!preRoomColumns.includes(n.rooms)) preRoomColumns.push(n.rooms);
      } else if (n.kind === 'post') {
        pushTo(post, n.rooms, n.date);
        if (!postRoomColumns.includes(n.rooms)) postRoomColumns.push(n.rooms);
      } else {
        mainDates.push(n.date);
      }
    }

    // A run of consecutive nights = one visit.
    const visits: Visit[] = [];
    for (const date of mainDates) {
      const last = visits[visits.length - 1];
      if (last && last.departure === date) {
        last.departure = shiftIsoDate(date, 1);
      } else {
        visits.push({ checkIn: date, departure: shiftIsoDate(date, 1) });
      }
    }
    visitCount = Math.max(visitCount, visits.length);

    rows.push({
      sn: rows.length + 1,
      tripCode: b.bookingFileName?.trim() || b.bookingNumber || '',
      pre,
      visits,
      post,
      groupSize: groupSizeOf(b, tourLeaders),
      roomRequired: roomRequiredOf(b),
    });
  }

  if (!rows.length) return null;
  hotelName = hotelName || 'Hotel';
  return { hotelName, shortName: shortNameOf(hotelName), preRoomColumns, postRoomColumns, visitCount, rows };
}

// ── Writing the .xlsx ────────────────────────────────────────────────────────

const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const toExcelDate = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const DATE_FMT = 'dd mmm yyyy';

const COLORS = {
  header: 'FF00FF00',
  idCols: 'FFCFE0F4',
  night: 'FFD9EAD3',
  white: 'FFFFFFFF',
  // 1st, 2nd, 3rd … visit (repeats after five)
  visits: ['FFEAD1DC', 'FFD9D2E9', 'FFFFF2CC', 'FFFCE5CD', 'FFD0E0E3'],
};

function safeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31);
  return cleaned || 'Hotel';
}

export function hotelExportFileName(hotelName: string, now = new Date()): string {
  const slug = hotelName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'hotel';
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `${slug}-bookings-${stamp}.xlsx`;
}

/** Renders the model into an .xlsx file (returned as bytes). */
export async function buildHotelWorkbook(model: HotelSheetModel): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(safeSheetName(model.hotelName), {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const black = { argb: 'FF000000' };
  const border = (style: 'thin' | 'medium'): any => ({ top: { style, color: black }, left: { style, color: black }, bottom: { style, color: black }, right: { style, color: black } });
  const font = (bold: boolean) => ({ name: 'Arial', size: 10, bold, color: black });
  const fill = (argb: string): any => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

  // Column plan, left → right
  type Col = { kind: 'sn' | 'trip' | 'pre' | 'visitIn' | 'visitOut' | 'post' | 'group' | 'rooms'; rooms?: number; visit?: number; width: number };
  const cols: Col[] = [{ kind: 'sn', width: 6 }, { kind: 'trip', width: 26 }];
  model.preRoomColumns.forEach((r) => cols.push({ kind: 'pre', rooms: r, width: 15 }));
  for (let v = 0; v < model.visitCount; v++) {
    cols.push({ kind: 'visitIn', visit: v, width: 18 });
    cols.push({ kind: 'visitOut', visit: v, width: 16 });
  }
  model.postRoomColumns.forEach((r) => cols.push({ kind: 'post', rooms: r, width: 15 }));
  cols.push({ kind: 'group', width: 13 }, { kind: 'rooms', width: 36 });

  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });

  // ── Header (2 rows) ──
  const style = (cell: any, bg: string, bold: boolean, kind: 'thin' | 'medium', align: 'center' | 'left' = 'center') => {
    cell.fill = fill(bg);
    cell.font = font(bold);
    cell.border = border(kind);
    cell.alignment = { vertical: 'middle', horizontal: align, wrapText: true };
  };
  const head = (c: number, r: number, text: string) => {
    const cell = ws.getCell(r, c);
    cell.value = text;
    style(cell, COLORS.header, true, 'medium');
  };
  const mergeHead = (c1: number, r1: number, c2: number, r2: number, text: string) => {
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) style(ws.getCell(r, c), COLORS.header, true, 'medium');
    if (c1 !== c2 || r1 !== r2) ws.mergeCells(r1, c1, r2, c2);
    ws.getCell(r1, c1).value = text;
  };

  const firstOf = (kind: Col['kind']) => cols.findIndex((c) => c.kind === kind) + 1;

  mergeHead(1, 1, 1, 2, 'SN');
  mergeHead(2, 1, 2, 2, 'TRIP CODE');
  if (model.preRoomColumns.length) {
    const c1 = firstOf('pre');
    mergeHead(c1, 1, c1 + model.preRoomColumns.length - 1, 1, `PRE NIGHT (${model.shortName})`);
  }
  if (model.postRoomColumns.length) {
    const c1 = firstOf('post');
    mergeHead(c1, 1, c1 + model.postRoomColumns.length - 1, 1, `POST NIGHT (${model.shortName})`);
  }
  cols.forEach((c, i) => {
    const col = i + 1;
    if (c.kind === 'pre' || c.kind === 'post') head(col, 2, `${c.rooms} ${c.rooms === 1 ? 'ROOM' : 'ROOMS'}`);
    else if (c.kind === 'visitIn') {
      head(col, 1, `${ordinal((c.visit ?? 0) + 1)} Visit`);
      head(col, 2, model.hotelName.toUpperCase());
    } else if (c.kind === 'visitOut') mergeHead(col, 1, col, 2, `${ordinal((c.visit ?? 0) + 1)} Visit Departure`);
    else if (c.kind === 'group') mergeHead(col, 1, col, 2, 'GROUP SIZE');
    else if (c.kind === 'rooms') mergeHead(col, 1, col, 2, 'ROOM REQUIRED');
  });
  ws.getRow(1).height = 20;
  ws.getRow(2).height = 30;

  // ── Data rows ──
  model.rows.forEach((row, idx) => {
    const r = idx + 3;
    ws.getRow(r).height = 18;
    cols.forEach((c, i) => {
      const cell = ws.getCell(r, i + 1);
      let value: any = null;
      let bg = COLORS.white;
      let isDate = false;

      switch (c.kind) {
        case 'sn': value = row.sn; bg = COLORS.idCols; break;
        case 'trip': value = row.tripCode; bg = COLORS.idCols; break;
        case 'pre': case 'post': {
          const dates = (c.kind === 'pre' ? row.pre : row.post).get(c.rooms ?? 0);
          bg = COLORS.night;
          if (dates?.length === 1) { value = toExcelDate(dates[0]); isDate = true; }
          else if (dates?.length) value = dates.map((d) => formatDisplay(d)).join(', ');
          break;
        }
        case 'visitIn': case 'visitOut': {
          bg = COLORS.visits[(c.visit ?? 0) % COLORS.visits.length];
          const v = row.visits[c.visit ?? 0];
          if (v) { value = toExcelDate(c.kind === 'visitIn' ? v.checkIn : v.departure); isDate = true; }
          break;
        }
        case 'group': value = row.groupSize; break;
        case 'rooms': value = row.roomRequired; break;
      }

      cell.value = value;
      if (isDate) cell.numFmt = DATE_FMT;
      style(cell, bg, false, 'thin');
    });
  });

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function formatDisplay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}

/** Builds the workbook and hands it to the browser as a download. */
export async function downloadHotelBookingsExcel(model: HotelSheetModel): Promise<void> {
  const buffer = await buildHotelWorkbook(model);
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = hotelExportFileName(model.hotelName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}