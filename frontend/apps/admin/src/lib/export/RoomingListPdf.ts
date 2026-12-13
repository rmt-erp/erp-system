// Rooming List → PDF, generated in the browser with NO extra dependency (same approach as InvoicePdf.ts / the
// Service Order Voucher: a hand-written PDF using the standard Helvetica fonts).
//
// It is the PDF twin of "Guest Lists → Rooming List (Excel)" on the booking detail page:
//   • the rows come from the very same model (`buildGuestListModel` in RoomingListExcel.ts), so the content,
//     the order, the room sharing and the Mr. / Ms. titles are identical to the Excel;
//   • the layout copies the sheet: GUEST NAME LIST title, the Trip Code / Name of the TL / TL Contact Detail block,
//     then the bordered table (S. No. | First Name / Last Name | Nationality | Room Type | Room No. | Date of Birth |
//     Passport No. | Dietary Restrictions) with the Room Type / Room No. cells merged down each room.
//
// A4 landscape. A room is never split across two pages, and the table header repeats on every page.

import { buildGuestListModel, type GuestListKind, type GuestListModel, type GuestListTourLeader } from './RoomingListExcel';
import type { Booking } from '@/lib/api/bookingApi';

// ── Helvetica advance widths (1/1000 em) for WinAnsi codes 32…255 ─────────────────────────────────────────────

const W_REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];

type FontKey = 'F1' | 'F2';

/** Unicode → WinAnsi (cp1252) byte. Unknown characters become "?". */
const CP1252_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

function toWinAnsi(input: string): string {
  let out = '';
  for (const ch of input.normalize('NFC')) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x09 || cp === 0x0a || cp === 0x0d) out += ' ';
    else if (cp >= 32 && cp <= 126) out += ch;
    else if (cp >= 0xa0 && cp <= 0xff) out += String.fromCharCode(cp);
    else if (CP1252_EXTRA[cp] !== undefined) out += String.fromCharCode(CP1252_EXTRA[cp]);
    else if (cp === 0x202f || cp === 0x2009 || cp === 0x2007) out += ' ';
    else out += '?';
  }
  return out;
}

function textWidth(s: string, size: number, font: FontKey): number {
  const table = font === 'F2' ? W_BOLD : W_REGULAR;
  let w = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    w += code >= 32 && code <= 255 ? table[code - 32] : 0;
  }
  return (w * size) / 1000;
}

function pdfEscape(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x5c || c === 0x28 || c === 0x29) out += `\\${s[i]}`;
    else if (c < 32 || c > 126) out += `\\${c.toString(8).padStart(3, '0')}`;
    else out += s[i];
  }
  return out;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}
const num = (n: number) => (Math.round(n * 100) / 100).toString();
const rg = (hex: string) => hexToRgb(hex).map((n) => n.toFixed(3)).join(' ');

function wrapText(raw: string, maxWidth: number, size: number, font: FontKey): string[] {
  const out: string[] = [];
  for (const rawPara of String(raw ?? '').split(/\r?\n/)) {
    const para = toWinAnsi(rawPara);
    const words = para.split(' ').filter((w) => w.length > 0);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = '';
    const flush = () => {
      if (line) out.push(line);
      line = '';
    };
    for (let word of words) {
      // A single word wider than the cell: hard-break it by characters.
      while (textWidth(word, size, font) > maxWidth && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && textWidth(word.slice(0, cut), size, font) > maxWidth) cut--;
        flush();
        out.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, font) <= maxWidth) line = candidate;
      else {
        flush();
        line = word;
      }
    }
    flush();
  }
  return out.length ? out : [''];
}

// ── Low-level page + document writer (A4 landscape) ───────────────────────────────────────────────────────────

const PAGE_W = 841.89;
const PAGE_H = 595.28;

class PdfPage {
  ops: string[] = [];

  fillRect(x: number, yTop: number, w: number, h: number, color: string) {
    this.ops.push(`${rg(color)} rg ${num(x)} ${num(PAGE_H - yTop - h)} ${num(w)} ${num(h)} re f`);
  }

  strokeRect(x: number, yTop: number, w: number, h: number, color: string, lineWidth: number) {
    this.ops.push(`${rg(color)} RG ${num(lineWidth)} w ${num(x)} ${num(PAGE_H - yTop - h)} ${num(w)} ${num(h)} re S`);
  }

  /** `yBaseline` is measured from the top of the page. */
  text(s: string, x: number, yBaseline: number, size: number, font: FontKey, color = '#000000') {
    if (!s) return;
    this.ops.push(`BT ${rg(color)} rg /${font} ${num(size)} Tf ${num(x)} ${num(PAGE_H - yBaseline)} Td (${pdfEscape(s)}) Tj ET`);
  }
}

function assemblePdf(pages: PdfPage[], title: string): Uint8Array {
  const objects: string[] = []; // 1-based object numbers = index + 1
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalog = add('<< /Type /Catalog /Pages 2 0 R >>'); // 1
  add('PAGES_PLACEHOLDER'); // 2
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); // 3
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'); // 4

  const pageObjs: number[] = [];
  for (const page of pages) {
    const content = page.ops.join('\n');
    const contentObj = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const pageObj = add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${contentObj} 0 R >>`,
    );
    pageObjs.push(pageObj);
  }
  objects[1] = `<< /Type /Pages /Kids [${pageObjs.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjs.length} >>`;
  const info = add(`<< /Title (${pdfEscape(toWinAnsi(title))}) /Producer (Booking system) >>`);

  let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;

  // Every character is < 256, so string length === byte length.
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

// ── Rooming List layout (mirrors buildGuestListWorkbook in RoomingListExcel.ts) ──────────────────────────────

const HEADER_BLUE = '#DCE6F5';
const WHITE = '#FFFFFF';
const BLACK = '#000000';
const MARGIN_X = 28;
const MARGIN_TOP = 28;
const MARGIN_BOTTOM = 28;
const LINE = 0.6; // thin black border
const PAD_X = 4;
const PAD_Y = 3.5;

type ColKey = 'sn' | 'name' | 'nationality' | 'roomType' | 'roomNo' | 'dob' | 'passport' | 'dietary';
interface Col {
  key: ColKey;
  header: string;
  /** Same relative widths as the Excel sheet's columns. */
  weight: number;
  align: 'center' | 'left';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** yyyy-MM-dd → dd-Mmm-yyyy (the Excel's `dd-mmm-yyyy`). */
function fmtDob(iso: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return m ? `${m[3]}-${MONTHS[Number(m[2]) - 1] ?? m[2]}-${m[1]}` : '';
}

export function guestListPdfFileName(kind: GuestListKind, model: GuestListModel): string {
  const slug = model.tripCode.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const base = kind === 'rooming' ? 'rooming-list' : 'guest-activity-list';
  return slug ? `${slug}-${base}.pdf` : `${base}.pdf`;
}

/** Renders the same model the Excel uses into a PDF (returned as bytes). */
export function buildGuestListPdf(kind: GuestListKind, model: GuestListModel): Uint8Array {
  const withRooms = kind === 'rooming';
  const cols: Col[] = [
    { key: 'sn', header: 'S. No.', weight: 8, align: 'center' },
    { key: 'name', header: 'First Name / Last Name', weight: 32, align: 'left' },
    { key: 'nationality', header: 'Nationality', weight: 16, align: 'left' },
    ...(withRooms
      ? ([
          { key: 'roomType', header: 'Room Type', weight: 14, align: 'left' },
          { key: 'roomNo', header: 'Room No.', weight: 12, align: 'center' },
        ] as Col[])
      : []),
    { key: 'dob', header: 'Date of Birth', weight: 17, align: 'center' },
    { key: 'passport', header: 'Passport No.', weight: 17, align: 'left' },
    { key: 'dietary', header: 'Dietary Restrictions', weight: 24, align: 'left' },
  ];
  const n = cols.length;
  const tableW = PAGE_W - MARGIN_X * 2;
  const totalWeight = cols.reduce((s, c) => s + c.weight, 0);
  const widths = cols.map((c) => (c.weight / totalWeight) * tableW);
  const xs: number[] = []; // left edge of each column; xs[n] = right edge of the table
  let edge = MARGIN_X;
  for (let i = 0; i < n; i++) {
    xs[i] = edge;
    edge += widths[i];
  }
  xs[n] = MARGIN_X + tableW;

  const pages: PdfPage[] = [];
  let page = new PdfPage();
  pages.push(page);
  let y = MARGIN_TOP;

  /** A bordered, filled cell with its text vertically centred. */
  const cell = (
    x: number, top: number, w: number, h: number, lines: string[], size: number, font: FontKey,
    align: 'center' | 'left', fill: string, border = true,
  ) => {
    page.fillRect(x, top, w, h, fill);
    if (border) page.strokeRect(x, top, w, h, BLACK, LINE);
    const lh = size * 1.25;
    const blockH = lines.length * lh;
    let base = top + (h - blockH) / 2 + size * 0.95;
    for (const ln of lines) {
      const tw = textWidth(ln, size, font);
      const tx = align === 'center' ? x + (w - tw) / 2 : x + PAD_X;
      page.text(ln, tx, base, size, font, BLACK);
      base += lh;
    }
  };
  const linesH = (count: number, size: number) => count * size * 1.25 + PAD_Y * 2;

  // Title — row 1 (merged, centred, bold 14)
  {
    const size = 14;
    const t = 'GUEST NAME LIST';
    page.text(t, MARGIN_X + (tableW - textWidth(t, size, 'F2')) / 2, y + 30 / 2 + size * 0.35, size, 'F2', BLACK);
    y += 30;
  }
  y += 14; // row 2 — empty

  // Rows 3–4 — Trip Code / Group Name | Name of the TL | TL Contact Detail
  {
    const first = 2; // Trip Code spans S. No. + Name
    const third = withRooms ? 3 : 2; // TL Contact spans the last 3 columns (2 on the shorter activity list)
    const tlEnd = n - third;
    const blocks: [string, number, number, string][] = [
      ['Trip Code / Group Name', 1, first, model.tripCode],
      ['Name of the TL (If Applicable)', first + 1, tlEnd, model.tourLeaderName ?? ''],
      ['TL Contact Detail', tlEnd + 1, n, model.tourLeaderContact ?? ''],
    ];
    const labelH = 20;
    const valueH = 24;
    for (const [label, from, to, value] of blocks) {
      const x = xs[from - 1];
      const w = xs[to] - x;
      cell(x, y, w, labelH, wrapText(label, w - PAD_X * 2, 10, 'F2'), 10, 'F2', 'center', HEADER_BLUE);
      cell(x, y + labelH, w, valueH, wrapText(value, w - PAD_X * 2, 10, 'F1'), 10, 'F1', 'center', WHITE);
    }
    y += labelH + valueH;
  }
  y += 14; // row 5 — empty

  // Row 6 — table header (repeated at the top of every page)
  const HEAD_H = 26;
  const drawTableHeader = () => {
    cols.forEach((c, i) => {
      cell(xs[i], y, widths[i], HEAD_H, wrapText(c.header, widths[i] - PAD_X * 2, 11, 'F2'), 11, 'F2', 'center', HEADER_BLUE);
    });
    y += HEAD_H;
  };
  drawTableHeader();

  const DATA = 11;
  const textOf = (c: Col, row: { sn: number; name: string; nationality: string; dob: string | null; passportNo: string; dietary: string }) => {
    switch (c.key) {
      case 'sn': return String(row.sn);
      case 'name': return row.name;
      case 'nationality': return row.nationality;
      case 'dob': return fmtDob(row.dob);
      case 'passport': return row.passportNo;
      case 'dietary': return row.dietary;
      default: return '';
    }
  };
  const typeIdx = cols.findIndex((c) => c.key === 'roomType');
  const noIdx = cols.findIndex((c) => c.key === 'roomNo');
  const pageBottom = PAGE_H - MARGIN_BOTTOM;

  const newPage = () => {
    page = new PdfPage();
    pages.push(page);
    y = MARGIN_TOP;
    drawTableHeader();
  };

  // Data rows — one block per room; Room Type / Room No. are one merged cell down the block.
  for (const group of model.groups) {
    // Height of each pax row = tallest wrapped cell in it (minimum 20, like the sheet).
    const heights = group.rows.map((row) => {
      let maxLines = 1;
      cols.forEach((c, i) => {
        if (c.key === 'roomType' || c.key === 'roomNo') return;
        maxLines = Math.max(maxLines, wrapText(textOf(c, row), widths[i] - PAD_X * 2, DATA, 'F1').length);
      });
      return Math.max(20, linesH(maxLines, DATA));
    });
    // The merged Room Type cell must fit too — grow the last row if it needs more than the block gives.
    const typeLines = withRooms ? wrapText(group.roomType, widths[typeIdx] - PAD_X * 2, DATA, 'F1') : [];
    const need = withRooms ? linesH(typeLines.length, DATA) : 0;
    const have = heights.reduce((s, h) => s + h, 0);
    if (need > have) heights[heights.length - 1] += need - have;
    const blockH = heights.reduce((s, h) => s + h, 0);

    // Keep a room together: move it to a new page unless it can never fit on one.
    const bodyH = pageBottom - MARGIN_TOP - HEAD_H;
    if (y + blockH > pageBottom && blockH <= bodyH) newPage();

    let start = 0; // first row of the chunk being drawn on the current page
    while (start < group.rows.length) {
      // Take as many rows as fit on this page (always at least one).
      let end = start;
      let chunkH = 0;
      while (end < group.rows.length && (end === start || y + chunkH + heights[end] <= pageBottom)) {
        chunkH += heights[end];
        end++;
      }
      let ry = y;
      for (let r = start; r < end; r++) {
        const row = group.rows[r];
        cols.forEach((c, i) => {
          if (c.key === 'roomType' || c.key === 'roomNo') return;
          cell(xs[i], ry, widths[i], heights[r], wrapText(textOf(c, row), widths[i] - PAD_X * 2, DATA, 'F1'), DATA, 'F1', c.align, WHITE);
        });
        ry += heights[r];
      }
      if (withRooms) {
        cell(xs[typeIdx], y, widths[typeIdx], chunkH, typeLines, DATA, 'F1', 'left', WHITE);
        cell(xs[noIdx], y, widths[noIdx], chunkH, [], DATA, 'F1', 'center', WHITE); // Room No. stays blank — the office fills it in.
      }
      y += chunkH;
      start = end;
      if (start < group.rows.length) newPage();
    }
  }

  return assemblePdf(pages, withRooms ? 'Rooming List' : 'Guest Activity List');
}

/** Builds the PDF for a booking — the same content as the Excel Rooming List. */
export function buildRoomingListPdfForBooking(
  booking: Booking,
  tourLeader?: GuestListTourLeader | null,
): { filename: string; bytes: Uint8Array } {
  const model = buildGuestListModel(booking, tourLeader);
  return { filename: guestListPdfFileName('rooming', model), bytes: buildGuestListPdf('rooming', model) };
}
/** Builds the PDF for a booking — the same content as the Excel Guest Activity List (no Room Type / Room No.). */
export function buildActivityListPdfForBooking(
  booking: Booking,
  tourLeader?: GuestListTourLeader | null,
): { filename: string; bytes: Uint8Array } {
  const model = buildGuestListModel(booking, tourLeader);
  return { filename: guestListPdfFileName('activity', model), bytes: buildGuestListPdf('activity', model) };
}