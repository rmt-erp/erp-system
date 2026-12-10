// Guest Name List exports for one booking: the Rooming List and the Guest Activity List.
//
// Both are built from the booking's pax details. The model builder is pure (no React, no network); only the
// writer touches ExcelJS / the browser — same split as the other files in lib/export.
//
//  • Rooming List        — S. No | First Name / Last Name | Nationality | Room Type | Room No. | Date of Birth |
//                          Passport No. | Dietary Restrictions
//  • Guest Activity List — the same, without the Room Type and Room No. columns.
//
// Pax who share a room are kept next to each other (rooms in the booking's room-sharing order), and the Room Type
// and Room No. cells of that room are merged into one. Room No. is always left blank for the office to fill in.

import type { Booking, BookingPaxDetail } from '@/lib/api/bookingApi';

export type GuestListKind = 'rooming' | 'activity';

export interface GuestListRow {
  sn: number;
  name: string;
  nationality: string;
  dob: string | null; // yyyy-MM-dd
  passportNo: string;
  dietary: string;
}

/** One room: the pax sharing it, in order. `roomType` is merged across all of them. */
export interface GuestListRoomGroup {
  roomType: string;
  rows: GuestListRow[];
}

export interface GuestListModel {
  tripCode: string;
  /** "Name of the TL (If Applicable)" — the booking's tour leader ('' when none). */
  tourLeaderName: string;
  /** "TL Contact Detail" — the tour leader's phone number ('' when unknown). */
  tourLeaderContact: string;
  groups: GuestListRoomGroup[];
}

/** The booking's tour leader, as the Rooming List shows it (both optional). */
export interface GuestListTourLeader {
  name?: string | null;
  contact?: string | null;
}

// ── Model ────────────────────────────────────────────────────────────────────

const HAS_TITLE = /^(mr|mrs|ms|miss|mx|dr|prof|master|mstr)\.?\s/i;

/** "Mr. / Ms." prefix from the pax's gender, unless the name already starts with a title. */
function displayName(p: BookingPaxDetail): string {
  const name = (p.paxName ?? '').trim();
  if (!name) return `Pax ${p.label}`;
  if (HAS_TITLE.test(name)) return name;
  if (p.gender === 'male') return `Mr. ${name}`;
  if (p.gender === 'female') return `Ms. ${name}`;
  return name;
}

const isoDay = (v?: string | null): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

/**
 * Builds the sheet model from a booking. Rooms come first, in the booking's room-sharing order with their pax
 * side by side; pax who are not in any room follow, one group each, so nobody is dropped from the list.
 */
export function buildGuestListModel(booking: Booking, tourLeader?: GuestListTourLeader | null): GuestListModel {
  const pax = booking.paxDetails ?? [];
  const byId = new Map(pax.map((p) => [p.id, p]));
  const placed = new Set<string>();
  let sn = 0;

  const toRow = (p: BookingPaxDetail): GuestListRow => ({
    sn: ++sn,
    name: displayName(p),
    nationality: (p.nationality ?? '').trim(),
    dob: isoDay(p.dob),
    passportNo: (p.passportNo ?? '').trim(),
    dietary: (p.dietaryRestriction ?? '').trim(),
  });

  const groups: GuestListRoomGroup[] = [];

  for (const room of booking.roomAssignments ?? []) {
    const members: BookingPaxDetail[] = [];
    for (const id of room.paxIds ?? []) {
      const p = byId.get(id);
      if (p && !placed.has(p.id)) {
        placed.add(p.id);
        members.push(p);
      }
    }
    if (!members.length) continue;
    groups.push({ roomType: (room.roomTypeName ?? '').trim(), rows: members.map(toRow) });
  }

  for (const p of pax) {
    if (placed.has(p.id)) continue;
    groups.push({ roomType: (p.roomTypeName ?? '').trim(), rows: [toRow(p)] });
  }

  return {
    tripCode: booking.bookingFileName?.trim() || booking.bookingNumber?.trim() || '',
    tourLeaderName: (tourLeader?.name ?? '').trim(),
    tourLeaderContact: (tourLeader?.contact ?? '').trim(),
    groups,
  };
}

export function guestListFileName(kind: GuestListKind, model: GuestListModel): string {
  const slug = model.tripCode.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const base = kind === 'rooming' ? 'rooming-list' : 'guest-activity-list';
  return slug ? `${slug}-${base}.xlsx` : `${base}.xlsx`;
}

// ── Writing the .xlsx ────────────────────────────────────────────────────────

const toExcelDate = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const HEADER_BLUE = 'FFDCE6F5';
const WHITE = 'FFFFFFFF';

/** Renders the model into an .xlsx file (returned as bytes). */
export async function buildGuestListWorkbook(kind: GuestListKind, model: GuestListModel): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const withRooms = kind === 'rooming';
  const ws = wb.addWorksheet(withRooms ? 'Rooming List' : 'Guest Activity List', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const black = { argb: 'FF000000' };
  const thin = { style: 'thin' as const, color: black };
  const border: any = { top: thin, left: thin, bottom: thin, right: thin };
  const fill = (argb: string): any => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const font = (bold: boolean, size = 10): any => ({ name: 'Arial', size, bold, color: black });

  // Column layout. Keys let the two lists share one writer.
  type Col = { key: 'sn' | 'name' | 'nationality' | 'roomType' | 'roomNo' | 'dob' | 'passport' | 'dietary'; header: string; width: number; align: 'center' | 'left' };
  const cols: Col[] = [
    { key: 'sn', header: 'S. No.', width: 8, align: 'center' },
    { key: 'name', header: 'First Name / Last Name', width: 32, align: 'left' },
    { key: 'nationality', header: 'Nationality', width: 16, align: 'left' },
    ...(withRooms
      ? ([
          { key: 'roomType', header: 'Room Type', width: 14, align: 'left' },
          { key: 'roomNo', header: 'Room No.', width: 12, align: 'center' },
        ] as Col[])
      : []),
    { key: 'dob', header: 'Date of Birth', width: 17, align: 'center' },
    { key: 'passport', header: 'Passport No.', width: 17, align: 'left' },
    { key: 'dietary', header: 'Dietary Restrictions', width: 24, align: 'left' },
  ];
  const n = cols.length;
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });

  // Row 1 — title
  ws.mergeCells(1, 1, 1, n);
  const title = ws.getCell(1, 1);
  title.value = 'GUEST NAME LIST';
  title.font = font(true, 14);
  title.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 30;

  // Rows 3–4 — Trip Code / Group Name | Name of the TL | TL Contact Detail (split across the table's width)
  const first = 2; // Trip Code spans S. No. + Name
  const third = withRooms ? 3 : 2; // TL Contact spans the last 3 columns (the last 2 on the shorter activity list)
  const tlEnd = n - third; // last column of the "Name of the TL" block
  const blocks: [string, number, number, string][] = [
    ['Trip Code / Group Name', 1, first, model.tripCode],
    ['Name of the TL (If Applicable)', first + 1, tlEnd, model.tourLeaderName ?? ''],
    ['TL Contact Detail', tlEnd + 1, n, model.tourLeaderContact ?? ''],
  ];
  for (const [label, from, to, value] of blocks) {
    if (to > from) {
      ws.mergeCells(3, from, 3, to);
      ws.mergeCells(4, from, 4, to);
    }
    for (let c = from; c <= to; c++) {
      ws.getCell(3, c).fill = fill(HEADER_BLUE);
      ws.getCell(3, c).border = border;
      ws.getCell(4, c).border = border;
    }
    const h = ws.getCell(3, from);
    h.value = label;
    h.font = font(true);
    h.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    const v = ws.getCell(4, from);
    v.value = value;
    v.font = font(false);
    v.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  }
  ws.getRow(3).height = 20;
  ws.getRow(4).height = 24;

  // Row 6 — table header
  const HEAD = 6;
  cols.forEach((c, i) => {
    const cell = ws.getCell(HEAD, i + 1);
    cell.value = c.header;
    cell.fill = fill(HEADER_BLUE);
    cell.font = font(true, 11);
    cell.border = border;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  ws.getRow(HEAD).height = 26;

  // Data rows — one block per room; Room Type / Room No. merged down the block
  let r = HEAD + 1;
  for (const group of model.groups) {
    const start = r;
    for (const row of group.rows) {
      ws.getRow(r).height = 20;
      cols.forEach((c, i) => {
        const cell = ws.getCell(r, i + 1);
        cell.fill = fill(WHITE);
        cell.font = font(false, 11);
        cell.border = border;
        cell.alignment = { vertical: 'middle', horizontal: c.align, wrapText: true };
        switch (c.key) {
          case 'sn': cell.value = row.sn; break;
          case 'name': cell.value = row.name; break;
          case 'nationality': cell.value = row.nationality; break;
          case 'dob':
            if (row.dob) { cell.value = toExcelDate(row.dob); cell.numFmt = 'dd-mmm-yyyy'; }
            break;
          case 'passport': cell.value = row.passportNo; break;
          case 'dietary': cell.value = row.dietary; break;
          default: break; // roomType / roomNo are set below, once per room
        }
      });
      r++;
    }
    const end = r - 1;

    if (withRooms) {
      const typeCol = cols.findIndex((c) => c.key === 'roomType') + 1;
      const noCol = cols.findIndex((c) => c.key === 'roomNo') + 1;
      if (end > start) {
        ws.mergeCells(start, typeCol, end, typeCol);
        ws.mergeCells(start, noCol, end, noCol);
      }
      const t = ws.getCell(start, typeCol);
      t.value = group.roomType;
      t.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      // Room No. stays blank on purpose — the office fills it in.
    }
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/** Builds the workbook for a booking and hands it to the browser as a download. */
export async function downloadGuestListExcel(
  kind: GuestListKind,
  booking: Booking,
  tourLeader?: GuestListTourLeader | null,
): Promise<void> {
  const model = buildGuestListModel(booking, tourLeader);
  const buffer = await buildGuestListWorkbook(kind, model);
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = guestListFileName(kind, model);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}