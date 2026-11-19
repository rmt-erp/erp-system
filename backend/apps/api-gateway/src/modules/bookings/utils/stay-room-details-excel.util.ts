import * as XLSX from 'xlsx';
import type { Booking } from '../entities/booking.entity';

/**
 * "Room details" Excel attached to the FINAL booking email of a hotel (stay) vendor.
 *
 * One row per pax: pax number, name, passport no., marital status and the room the pax was booked into
 * (the room type picked per pax on the booking, plus the room number / roommates when the booking carries
 * room assignments). A small header block says which booking and hotel the sheet is for.
 */

export interface StayRoomDetailsContext {
  vendorName: string;
  /** QT reference, else the booking's own number. */
  bookingReference: string;
  /** "4 Adults" / "2 Adults + 1 Child" … */
  guests: string;
  /** yyyy-MM-dd */
  checkIn: string | null;
  /** yyyy-MM-dd */
  checkOut: string | null;
}

const dash = (v: unknown): string => (typeof v === 'string' ? v.trim() : '') || '—';

/** "Single" → "Single", "married" → "Married" — the stored value is free-form-ish, so just tidy the case. */
const tidyStatus = (v: unknown): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '—';
};

const niceDate = (iso: string | null): string => {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
};

/** Builds the .xlsx as a Buffer, ready to attach. Never throws on missing pax data — empty cells become "—". */
export function buildStayRoomDetailsXlsx(booking: Booking, ctx: StayRoomDetailsContext): Buffer {
  const pax = (booking.paxDetails ?? []).filter((p) => !!p);
  const assignments = booking.roomAssignments ?? [];

  // pax id → { room no, type, roommates } from the booking's room assignments (when it has any).
  const nameOf = new Map(pax.map((p, i) => [p.id, p.paxName?.trim() || (p.label ? `Pax ${p.label}` : `Pax ${i + 1}`)] as const));
  const roomOf = new Map<string, { no: number; type: string | null; mates: string[] }>();
  assignments.forEach((room, idx) => {
    for (const id of room.paxIds ?? []) {
      roomOf.set(id, {
        no: idx + 1,
        type: room.roomTypeName?.trim() || null,
        mates: (room.paxIds ?? []).filter((x) => x !== id).map((x) => nameOf.get(x) ?? '').filter(Boolean),
      });
    }
  });

  const header: (string | number)[][] = [
    ['Room details'],
    ['Hotel', ctx.vendorName],
    ['Booking reference', ctx.bookingReference || '—'],
    ['Guests', ctx.guests || String(booking.paxSize ?? '')],
    ['Check-in', niceDate(ctx.checkIn)],
    ['Check-out', niceDate(ctx.checkOut)],
    [],
  ];

  const columns = ['Pax No.', 'Pax Name', 'Passport No.', 'Marital Status', 'Room Type', 'Room No.', 'Sharing With'];
  const rows: (string | number)[][] = pax.map((p, i) => {
    const room = roomOf.get(p.id);
    return [
      p.label || String(i + 1),
      nameOf.get(p.id) ?? '—',
      dash(p.passportNo),
      tidyStatus((p as { maritalStatus?: string | null }).maritalStatus),
      // The room type chosen for this pax; falls back to the assignment's type.
      dash(p.roomTypeName ?? room?.type),
      room ? room.no : '—',
      room ? (room.mates.length ? room.mates.join(', ') : 'Solo') : '—',
    ];
  });
  if (rows.length === 0) rows.push(['—', 'No pax details have been entered on this booking yet', '—', '—', '—', '—', '—']);

  const sheet = XLSX.utils.aoa_to_sheet([...header, columns, ...rows]);
  sheet['!cols'] = [{ wch: 18 }, { wch: 32 }, { wch: 20 }, { wch: 16 }, { wch: 24 }, { wch: 10 }, { wch: 32 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Room Details');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/** A safe file name: "Room-Details_<file or booking no>_<hotel>.xlsx". */
export function stayRoomDetailsFilename(bookingLabel: string, vendorName: string): string {
  const clean = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return ['Room-Details', clean(bookingLabel), clean(vendorName)].filter(Boolean).join('_') + '.xlsx';
}