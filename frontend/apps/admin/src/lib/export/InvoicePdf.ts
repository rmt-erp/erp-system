// Invoice → PDF, generated in the browser with NO extra dependency (no jsPDF / html2canvas / Puppeteer round-trip).
//
// Used by the "Email vendor" dialog on the booking's Stay band: the Final booking email can carry
//   • the Product Wise Invoice limited to the selected hotel, and/or
//   • the Total Invoice of the whole booking.
// The very same bytes are used for the preview (blob URL in an <iframe>) and for the attachment (base64), so what
// the user previews is exactly what the hotel receives.
//
// Layout mirrors the on-screen invoices (BookingTotalInvoiceDocument / BookingInvoiceTableView): letterhead,
// red "Invoice" banner, client box + invoice meta, line-item grid, total, amount in words, banking details.
// Only the 14 standard PDF fonts are used (Helvetica / Helvetica-Bold, WinAnsi) so nothing has to be embedded.

// ── Helvetica advance widths (1/1000 em) for WinAnsi codes 32…255 ─────────────────────────────────────────────

const W_REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];

export type FontKey = 'F1' | 'F2' | 'F3'; // regular, bold, italic (same widths as regular)

/** Unicode → WinAnsi (cp1252) byte. Unknown characters become "?". */
const CP1252_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

export function toWinAnsi(input: string): string {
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

export function textWidth(s: string, size: number, font: FontKey): number {
  const table = font === 'F2' ? W_BOLD : W_REGULAR;
  let w = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    w += code >= 32 && code <= 255 ? table[code - 32] : 0;
  }
  return (w * size) / 1000;
}

export function pdfEscape(s: string): string {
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

export function wrapText(raw: string, maxWidth: number, size: number, font: FontKey): string[] {
  const out: string[] = [];
  // Split on line breaks BEFORE the WinAnsi pass (which flattens \n to a space).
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

// ── Low-level page + document writer ──────────────────────────────────────────────────────────────────────────

const PAGE_W = 595.28;
const PAGE_H = 841.89;

export interface PdfLogo {
  /** Base64 of a baseline JPEG. */
  jpegBase64: string;
  width: number;
  height: number;
}

class PdfPage {
  ops: string[] = [];
  usesLogo = false;

  fillRect(x: number, yTop: number, w: number, h: number, color: string) {
    this.ops.push(`${rg(color)} rg ${num(x)} ${num(PAGE_H - yTop - h)} ${num(w)} ${num(h)} re f`);
  }

  strokeRect(x: number, yTop: number, w: number, h: number, color: string, lineWidth: number) {
    this.ops.push(`${rg(color)} RG ${num(lineWidth)} w ${num(x)} ${num(PAGE_H - yTop - h)} ${num(w)} ${num(h)} re S`);
  }

  /** `yBaseline` is measured from the top of the page. */
  text(s: string, x: number, yBaseline: number, size: number, font: FontKey, color = '#0F172A') {
    if (!s) return;
    this.ops.push(`BT ${rg(color)} rg /${font} ${num(size)} Tf ${num(x)} ${num(PAGE_H - yBaseline)} Td (${pdfEscape(s)}) Tj ET`);
  }

  image(x: number, yTop: number, w: number, h: number) {
    this.usesLogo = true;
    this.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(PAGE_H - yTop - h)} cm /Im1 Do Q`);
  }
}

function assemblePdf(pages: PdfPage[], logo: PdfLogo | null, title: string): Uint8Array {
  const objects: string[] = []; // 1-based object numbers = index + 1
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalog = add('<< /Type /Catalog /Pages 2 0 R >>'); // 1
  add('PAGES_PLACEHOLDER'); // 2
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); // 3
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'); // 4

  let logoObj = 0;
  if (logo) {
    const bin = atob(logo.jpegBase64);
    logoObj = add(
      `<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bin.length} >>\nstream\n${bin}\nendstream`,
    );
  }

  const pageObjs: number[] = [];
  for (const page of pages) {
    const content = page.ops.join('\n');
    const contentObj = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const xobj = logoObj && page.usesLogo ? ` /XObject << /Im1 ${logoObj} 0 R >>` : '';
    const pageObj = add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xobj} >> /Contents ${contentObj} 0 R >>`,
    );
    pageObjs.push(pageObj);
  }
  objects[1] = `<< /Type /Pages /Kids [${pageObjs.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjs.length} >>`;
  const f3 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
  // Pages were written before F3 existed, so add it to their font resources now.
  for (const n of pageObjs) objects[n - 1] = objects[n - 1].replace('/F2 ', `/F3 ${f3} 0 R /F2 `);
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

// ── Invoice layout ────────────────────────────────────────────────────────────────────────────────────────────

export interface InvoicePdfColumn {
  header: string;
  /** Relative width (columns are scaled to fill the table). */
  weight: number;
  align?: 'left' | 'center' | 'right';
}

export interface InvoicePdfModel {
  /** File title (PDF metadata only). */
  title: string;
  company: { name: string; poBox: string; address: string; tel: string; fax?: string; emails: string[] };
  bank: { accountName: string; bankName: string; bankAddressLines: string[]; accountNumber: string; swiftCode: string; vatNumber?: string };
  logo?: PdfLogo | null;
  theme: { border: string; labelBg: string; banner: string; invoiceNoAccent?: boolean };
  /** "Name of the Client" / "Address" box. Omitted rows are skipped. */
  client?: { name: string; address?: string | null };
  /** Left info box rows (Trip Code, Number of Pax, …). */
  infoRows: [string, string][];
  /** Right meta box rows (Invoice No, Invoice Date, …). */
  metaRows: [string, string][];
  columns: InvoicePdfColumn[];
  rows: string[][];
  totalLabel: string;
  totalText: string;
  inWords: string;
  /** Free-text bill-to box (Product Wise Invoice), used instead of `client`. */
  clientLine?: string;
  /** Layout differences between the two on-screen invoices. Defaults = Total Invoice. */
  layout?: {
    metaFraction?: number;
    infoAlign?: 'left' | 'right';
    valueAlign?: 'left' | 'center';
    headerFill?: boolean;
    /** Header cells follow their column's alignment instead of being centred. */
    headerFollowsColumn?: boolean;
    spacerRow?: boolean;
    italicWords?: boolean;
    bankLabelFill?: boolean;
    bankValueAlign?: 'left' | 'center';
  };
}

const MARGIN = 36;
const CONTENT_W = PAGE_W - MARGIN * 2;
const PAD_X = 5;
const PAD_Y = 3.5;

export function buildInvoicePdf(model: InvoicePdfModel): Uint8Array {
  const pages: PdfPage[] = [];
  let page = new PdfPage();
  pages.push(page);
  let y = MARGIN;
  const { theme } = model;
  const ink = '#0F172A';
  const layout = model.layout ?? {};
  const valueAlign = layout.valueAlign ?? 'center';

  const newPage = () => {
    page = new PdfPage();
    pages.push(page);
    y = MARGIN;
  };
  const ensure = (h: number) => {
    if (y + h > PAGE_H - MARGIN) newPage();
  };

  /** One bordered cell with wrapped text. Returns nothing; caller advances y. */
  const cell = (
    x: number,
    top: number,
    w: number,
    h: number,
    lines: string[],
    opts: { size: number; font: FontKey; align?: 'left' | 'center' | 'right'; fill?: string; color?: string },
  ) => {
    if (opts.fill) page.fillRect(x, top, w, h, opts.fill);
    page.strokeRect(x, top, w, h, theme.border, 0.75);
    const lineH = opts.size * 1.28;
    const blockH = lines.length * lineH;
    let by = top + (h - blockH) / 2 + opts.size * 0.98;
    for (const ln of lines) {
      const tw = textWidth(ln, opts.size, opts.font);
      const tx = opts.align === 'right' ? x + w - PAD_X - tw : opts.align === 'center' ? x + (w - tw) / 2 : x + PAD_X;
      page.text(ln, tx, by, opts.size, opts.font, opts.color ?? ink);
      by += lineH;
    }
  };

  const measure = (text: string, w: number, size: number, font: FontKey) => wrapText(text, w - PAD_X * 2, size, font);

  // Two-column key/value table. Returns its height.
  const kvTable = (
    x: number,
    top: number,
    w: number,
    rows: [string, string][],
    labelFrac: number,
    opts: { labelFill: boolean; labelAlign: 'left' | 'right' | 'center'; accentFirst?: boolean },
  ) => {
    let cy = top;
    const lw = w * labelFrac;
    rows.forEach(([label, value], i) => {
      const l = measure(label, lw, 8.5, 'F2');
      const v = measure(value, w - lw, 8.5, 'F2');
      const h = Math.max(l.length, v.length) * 8.5 * 1.28 + PAD_Y * 2;
      cell(x, cy, lw, h, l, { size: 8.5, font: 'F2', align: opts.labelAlign, fill: opts.labelFill ? theme.labelBg : undefined });
      cell(x + lw, cy, w - lw, h, v, {
        size: 8.5,
        font: 'F2',
        align: valueAlign,
        color: opts.accentFirst && i === 0 && theme.invoiceNoAccent ? '#E11D1D' : ink,
      });
      cy += h;
    });
    return cy - top;
  };

  // ── Letterhead ──
  let headerH = 0;
  if (model.logo) {
    const h = 46;
    const w = Math.min(190, (model.logo.width / model.logo.height) * h);
    page.image(MARGIN, y, w, h);
    headerH = h + 6;
  }
  y += headerH;
  const c = model.company;
  const headLines = [
    `${c.poBox}, ${c.address}`,
    `TEL: ${c.tel}${c.fax ? `, FAX: ${c.fax}` : ''}`,
    `EMAIL: ${c.emails.join(', ')}`,
  ];
  for (const ln of headLines) {
    page.text(toWinAnsi(ln), MARGIN, y + 8, 8, 'F1', ink);
    y += 11;
  }
  y += 6;

  // ── Banner ──
  page.fillRect(MARGIN, y, CONTENT_W, 24, theme.banner);
  const bw = textWidth('Invoice', 15, 'F2');
  page.text('Invoice', MARGIN + (CONTENT_W - bw) / 2, y + 17, 15, 'F2', '#FFFFFF');
  y += 24 + 12;

  // ── Client + info (left) · meta (right) ──
  const gap = 14;
  const metaFraction = layout.metaFraction ?? 0.4;
  const leftW = CONTENT_W * (1 - metaFraction) - gap / 2;
  const rightW = CONTENT_W * metaFraction - gap / 2;
  const rightX = MARGIN + leftW + gap;
  let leftH = 0;
  if (model.client) {
    leftH += kvTable(
      MARGIN,
      y,
      leftW,
      [
        ['Name of the Client', model.client.name],
        ['Address', model.client.address ?? ''],
      ],
      0.4,
      { labelFill: false, labelAlign: 'center' },
    );
    leftH += 10;
  }
  if (model.clientLine !== undefined) {
    const lines = measure(model.clientLine, leftW, 8.5, 'F2');
    const h = Math.max(22, lines.length * 8.5 * 1.28 + PAD_Y * 2);
    cell(MARGIN, y + leftH, leftW, h, lines, { size: 8.5, font: 'F2' });
    leftH += h + 6;
  }
  leftH += kvTable(MARGIN, y + leftH, leftW, model.infoRows, 0.4, { labelFill: true, labelAlign: layout.infoAlign ?? 'right' });
  const rightH = kvTable(rightX, y, rightW, model.metaRows, 0.5, { labelFill: true, labelAlign: layout.infoAlign ?? 'right', accentFirst: true });
  y += Math.max(leftH, rightH) + 14;

  // ── Line items ──
  const cols = model.columns;
  const totalWeight = cols.reduce((s, c2) => s + c2.weight, 0);
  const widths = cols.map((c2) => (c2.weight / totalWeight) * CONTENT_W);
  const xs: number[] = [];
  widths.reduce((acc, w, i) => {
    xs[i] = MARGIN + acc;
    return acc + w;
  }, 0);

  const headerRow = () => {
    const lines = cols.map((c2, i) => measure(c2.header, widths[i], 8.5, 'F2'));
    const h = Math.max(...lines.map((l) => l.length)) * 8.5 * 1.28 + PAD_Y * 2;
    ensure(h + 20);
    cols.forEach((c2, i) =>
      cell(xs[i], y, widths[i], h, lines[i], {
        size: 8.5,
        font: 'F2',
        align: layout.headerFollowsColumn ? (c2.align ?? 'left') : 'center',
        fill: layout.headerFill === false ? undefined : theme.labelBg,
      }),
    );
    y += h;
  };
  headerRow();

  const rows = model.rows.length ? model.rows : [cols.map((_, i) => (i === 1 ? 'No billable items' : ''))];
  for (const row of rows) {
    const lines = row.map((t, i) => measure(t, widths[i], 8.5, 'F1'));
    const h = Math.max(...lines.map((l) => l.length), 1) * 8.5 * 1.28 + PAD_Y * 2;
    if (y + h > PAGE_H - MARGIN) {
      newPage();
      headerRow();
    }
    cols.forEach((c2, i) => cell(xs[i], y, widths[i], h, lines[i], { size: 8.5, font: 'F1', align: c2.align ?? 'left' }));
    y += h;
  }

  if (layout.spacerRow) {
    ensure(17);
    cols.forEach((_c, i) => cell(xs[i], y, widths[i], 17, [''], { size: 8.5, font: 'F1' }));
    y += 17;
  }

  // Total row (label spans every column but the last).
  {
    const lastW = widths[widths.length - 1];
    const labelW = CONTENT_W - lastW;
    const h = 8.5 * 1.28 + PAD_Y * 2 + 2;
    ensure(h * 2 + 10);
    cell(MARGIN, y, labelW, h, [toWinAnsi(model.totalLabel)], { size: 9, font: 'F2', align: 'right' });
    cell(MARGIN + labelW, y, lastW, h, [toWinAnsi(model.totalText)], { size: 9, font: 'F2', align: 'right' });
    y += h;

    // In words
    const wordsLabelW = CONTENT_W * 0.18;
    const w = measure(model.inWords, CONTENT_W - wordsLabelW, 8.5, 'F2');
    const hw = w.length * 8.5 * 1.28 + PAD_Y * 2;
    ensure(hw);
    cell(MARGIN, y, wordsLabelW, hw, ['In Words:'], { size: 8.5, font: 'F2', align: 'right', fill: theme.labelBg });
    cell(MARGIN + wordsLabelW, y, CONTENT_W - wordsLabelW, hw, w, { size: 8.5, font: layout.italicWords ? 'F3' : 'F2' });
    y += hw + 18;
  }

  // ── Banking details ──
  {
    const b = model.bank;
    const bankW = Math.min(CONTENT_W, 340);
    const labelW = bankW * 0.42;
    const rowsKv: [string, string][] = [
      ['Bank Account Name', b.accountName],
      ['Bank Name and Address', [b.bankName, ...b.bankAddressLines].join('\n')],
      ['Bank Account Number', b.accountNumber],
      ['Swift Code', b.swiftCode],
    ];
    if (b.vatNumber) rowsKv.push(['VAT number', b.vatNumber]);

    const titleH = 8.5 * 1.28 + PAD_Y * 2;
    const heights = rowsKv.map(([l, v]) => Math.max(measure(l, labelW, 8.5, 'F1').length, measure(v, bankW - labelW, 8.5, 'F2').length) * 8.5 * 1.28 + PAD_Y * 2);
    ensure(titleH + heights.reduce((s, h) => s + h, 0));
    cell(MARGIN, y, bankW, titleH, ['Vendor Payment Banking Details'], { size: 8.5, font: 'F2', align: 'center', fill: theme.labelBg });
    y += titleH;
    rowsKv.forEach(([l, v], i) => {
      const labelFont: FontKey = layout.bankLabelFill ? 'F2' : 'F1';
      cell(MARGIN, y, labelW, heights[i], measure(l, labelW, 8.5, labelFont), {
        size: 8.5,
        font: labelFont,
        fill: layout.bankLabelFill ? theme.labelBg : undefined,
      });
      cell(MARGIN + labelW, y, bankW - labelW, heights[i], measure(v, bankW - labelW, 8.5, 'F2'), { size: 8.5, font: 'F2', align: layout.bankValueAlign ?? 'center' });
      y += heights[i];
    });
  }

  // Page numbers when the invoice spills over.
  if (pages.length > 1) {
    pages.forEach((p, i) => {
      const t = `Page ${i + 1} of ${pages.length}`;
      p.text(t, PAGE_W - MARGIN - textWidth(t, 7.5, 'F1'), PAGE_H - 18, 7.5, 'F1', '#64748B');
    });
  }

  return assemblePdf(pages, model.logo ?? null, model.title);
}

// ── Browser helpers ───────────────────────────────────────────────────────────────────────────────────────────

/** Bytes → base64, in chunks so a larger file does not overflow the call stack. */
export function pdfBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(binary);
}

/** `blob:` URL for an <iframe> preview. The caller must `URL.revokeObjectURL` it when done. */
export function pdfBytesToBlobUrl(bytes: Uint8Array): string {
  // Copy into a plain ArrayBuffer-backed view so the Blob constructor is happy under every TS lib setting.
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return URL.createObjectURL(new Blob([copy], { type: 'application/pdf' }));
}

/**
 * Loads a logo image and re-encodes it as a baseline JPEG (flattened on white) that can be embedded in the PDF.
 *
 * Reading an image's pixels needs a CORS-enabled response (an <img> tag does not), so this tries, in order:
 *   1. fetch() with the cache bypassed (a copy cached by a plain <img> has no CORS headers and would be refused),
 *   2. an <img crossOrigin="anonymous"> load.
 * Throws an Error describing the failure so the UI can tell the user why the logo is missing.
 */
export async function loadLogoForPdf(url: string | undefined | null): Promise<PdfLogo | null> {
  if (!url) return null;
  if (typeof document === 'undefined') return null;

  const decode = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('the image could not be decoded'));
      el.src = src;
    });

  const toJpeg = (img: HTMLImageElement): PdfLogo => {
    const nw = img.naturalWidth || 600; // SVGs without intrinsic size report 0
    const nh = img.naturalHeight || 200;
    const scale = Math.min(1, 600 / nw); // plenty for a ~190pt-wide logo, keeps the attachment small
    const width = Math.max(1, Math.round(nw * scale));
    const height = Math.max(1, Math.round(nh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas is not available');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const jpegBase64 = canvas.toDataURL('image/jpeg', 0.9).split(',')[1]; // throws SecurityError if the canvas is tainted
    if (!jpegBase64) throw new Error('the image could not be converted');
    return { jpegBase64, width, height };
  };

  let firstError = 'unknown error';
  try {
    const res = await fetch(url, { credentials: 'omit', cache: 'reload' });
    if (!res.ok) throw new Error(`the server answered ${res.status}`);
    const objectUrl = URL.createObjectURL(await res.blob());
    try {
      return toJpeg(await decode(objectUrl));
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch (e: any) {
    firstError = e?.message ?? firstError;
  }

  try {
    return toJpeg(await decode(url));
  } catch (e: any) {
    const msg = e?.name === 'SecurityError' ? 'the server does not allow reading the image (CORS)' : (e?.message ?? firstError);
    throw new Error(
      firstError.toLowerCase().includes('failed to fetch')
        ? 'the server does not allow reading the image (CORS)'
        : `${msg}${firstError !== msg ? ` / ${firstError}` : ''}`,
    );
  }
}