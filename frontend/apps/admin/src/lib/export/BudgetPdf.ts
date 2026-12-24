// Preliminary / Final budget → PDF (A4 landscape), generated in the browser with no extra dependency.
// Reads the same model as the on-page preview and the Excel file (header block, day table, sections, totals).

import { pdfEscape, textWidth, toWinAnsi, wrapText, type FontKey } from './InvoicePdf';
import {
  GRID_PX, HEADER_FILL, budgetHeaderLayout, computeSheet, dayItineraryText, dayMarkCell, itineraryLastCol,
  type BudgetExcelModel, type SheetTotals,
} from './BookingBudgetExcel';

const PAGE_W = 841.89;
const PAGE_H = 595.28;
const MARGIN = 24;
const WIDTH = PAGE_W - MARGIN * 2;
const PAD = 3;

type Align = 'left' | 'center' | 'right';
interface Cell { w: number; text: string; align?: Align; fill?: string; size?: number; bold?: boolean; color?: string }

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const rgb = (hex: string) => [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const money = (v: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(v || 0));
/** The standard PDF fonts have no tick or minus sign. */
const plain = (s: string) => s.replace(/✓/g, 'Yes').replace(/−/g, '-');
/** Scales relative column weights to the printable width. */
const fit = (weights: number[]) => {
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => (w / sum) * WIDTH);
};

function assemble(pages: string[][], title: string): Uint8Array {
  const objects: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
  const add = (body: string) => objects.push(body);
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = pages.map((ops) => {
    const content = ops.join('\n');
    const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(PAGE_W)} ${n(PAGE_H)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title (${pdfEscape(toWinAnsi(title))}) /Producer (Booking system) >>`);

  let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

export function buildBudgetPdf(model: BudgetExcelModel): Uint8Array {
  const pages: string[][] = [[]];
  let y = MARGIN;
  const ops = () => pages[pages.length - 1];
  const isFinal = model.kind === 'final';
  const labelFill = isFinal ? HEADER_FILL.labelFinal : HEADER_FILL.labelPre;

  const text = (s: string, x: number, baseline: number, size: number, font: FontKey, color = '000000') => {
    if (s) ops().push(`BT ${rgb(color)} rg /${font} ${n(size)} Tf ${n(x)} ${n(PAGE_H - baseline)} Td (${pdfEscape(s)}) Tj ET`);
  };

  /** One table row. `onBreak` repeats the column headings on a new page. */
  const row = (cells: Cell[], opts: { minH?: number; onBreak?: () => void } = {}) => {
    const laid = cells.map((c) => {
      const size = c.size ?? 7.5;
      const font: FontKey = c.bold ? 'F2' : 'F1';
      return { ...c, size, font, lines: wrapText(plain(c.text), c.w - PAD * 2, size, font) };
    });
    // A single row taller than a page is cut short rather than drawn off the page.
    for (const c of laid) c.lines = c.lines.slice(0, Math.floor((PAGE_H - MARGIN * 2 - 40) / (c.size * 1.25)));
    const h = Math.max(opts.minH ?? 0, ...laid.map((c) => c.lines.length * c.size * 1.25 + PAD * 2));
    if (y + h > PAGE_H - MARGIN) {
      pages.push([]);
      y = MARGIN;
      opts.onBreak?.();
    }
    let x = MARGIN;
    for (const c of laid) {
      const box = `${n(x)} ${n(PAGE_H - y - h)} ${n(c.w)} ${n(h)} re`;
      if (c.fill) ops().push(`${rgb(c.fill)} rg ${box} f`);
      ops().push(`0 0 0 RG 0.5 w ${box} S`);
      let baseline = y + (h - c.lines.length * c.size * 1.25) / 2 + c.size;
      for (const line of c.lines) {
        const tw = textWidth(line, c.size, c.font);
        const tx = c.align === 'right' ? x + c.w - PAD - tw : c.align === 'center' ? x + (c.w - tw) / 2 : x + PAD;
        text(line, tx, baseline, c.size, c.font, c.color);
        baseline += c.size * 1.25;
      }
      x += c.w;
    }
    y += h;
  };

  const heading = (s: string, keepWith = 60) => {
    if (y + keepWith > PAGE_H - MARGIN) {
      pages.push([]);
      y = MARGIN;
    }
    text(toWinAnsi(plain(s)), MARGIN, y + 10, 10, 'F2');
    y += 15;
  };

  // ── Header block + day table ──
  const layout = budgetHeaderLayout(model);
  const grid = fit(GRID_PX);
  const span = (c1: number, c2: number) => grid.slice(c1 - 1, c2).reduce((a, b) => a + b, 0);

  if (layout.banner) {
    row([{ w: WIDTH, text: `${layout.banner.lead}${layout.banner.emphasis}`, align: 'center', bold: true, size: 7, fill: HEADER_FILL.black, color: 'FFFFFF' }]);
    y += 8;
  }
  const headerCells = (r: (typeof layout.rows)[number]): Cell[] =>
    r.cells.map((c) => ({
      w: span(c.c1, c.c2),
      text: String(c.text),
      align: c.align,
      bold: true,
      size: Math.max(6.5, c.size * 0.75),
      fill: c.tone === 'label' ? labelFill : c.tone === 'gray' ? HEADER_FILL.gray : undefined,
    }));
  layout.rows.forEach((r) => row(headerCells(r), { minH: r.height * 0.75 }));

  const itLast = itineraryLastCol(model);
  const columnRow = layout.rows[layout.rows.length - 1];
  for (const d of model.days) {
    row(
      [
        { w: grid[0], text: String(d.day), align: 'center' },
        { w: grid[1], text: d.date, align: 'center' },
        { w: span(3, itLast), text: dayItineraryText(d) },
        ...model.priceCols.map((k, i): Cell => ({ w: grid[itLast + i], text: dayMarkCell(d, k) ?? '', align: 'center' })),
      ],
      { onBreak: () => row(headerCells(columnRow)) },
    );
  }
  y += 14;

  // ── Sections ──
  const sheet = computeSheet(model);
  const titles = ['S.N', 'Description', 'Quantity', 'Days', 'Rate (NPR)', 'Amount', 'TDS mode', 'TDS %', 'TDS', 'Payable',
    ...(isFinal ? ['Preliminary payable', 'Difference (final - prelim.)'] : [])];
  const w = fit([26, 200, 42, 32, 54, 58, 62, 34, 46, 60, ...(isFinal ? [60, 62] : [])]);
  const right = (i: number, s: string | number, extra: Partial<Cell> = {}): Cell => ({ w: w[i], text: String(s), align: 'right', ...extra });
  const columnTitles = () => row(titles.map((t, i): Cell => ({ w: w[i], text: t, align: 'center', bold: true, fill: labelFill })));
  const totalRow = (label: string, t: SheetTotals, fill: string) => {
    const b = { bold: true, fill };
    row(
      [
        { w: w[0], text: '', ...b }, { w: w[1], text: label, ...b },
        right(2, '', b), right(3, '', b), right(4, '', b), right(5, money(t.amount), b), right(6, '', b), right(7, '', b),
        right(8, money(t.tds), b), right(9, money(t.payable), b),
        ...(isFinal ? [right(10, money(t.prelim), b), right(11, money(t.diff), b)] : []),
      ],
      { onBreak: columnTitles },
    );
  };

  for (const sec of sheet.sections) {
    if (!sec.rows.length) continue;
    heading(sec.heading);
    columnTitles();
    for (const r of sec.rows) {
      const fill = r.removed ? 'FFF1F2' : undefined;
      row(
        [
          { w: w[0], text: String(r.sn), align: 'center', fill }, { w: w[1], text: r.description, fill },
          right(2, r.quantity, { fill }), right(3, r.days, { fill }), right(4, money(r.rate), { fill }), right(5, money(r.amount), { fill }),
          { w: w[6], text: r.tdsMode, fill }, right(7, r.tdsPct, { fill }), right(8, money(r.tds), { fill }), right(9, money(r.payable), { fill }),
          ...(isFinal ? [right(10, money(r.prelim), { fill }), right(11, money(r.diff), { fill })] : []),
        ],
        { onBreak: columnTitles },
      );
    }
    totalRow(`Sub total ${sec.key}`, sec.sub, HEADER_FILL.gray);
    y += 12;
  }
  totalRow('Total A to H', sheet.total, labelFill);
  y += 14;

  const pairs = (list: [string, string][]) =>
    list.forEach(([label, value]) => row([{ w: 180, text: label, bold: true }, { w: 120, text: value, align: 'right' }]));
  if (isFinal) {
    heading('Reconciliation');
    pairs([
      ['Preliminary budget (payable)', money(sheet.total.prelim)],
      ['Final budget (payable)', money(sheet.total.payable)],
      ['Difference (final - preliminary)', money(sheet.total.diff)],
    ]);
    y += 12;
  }
  pairs([['Prepared on', model.preparedOn], ['Payable on', model.payableOn]]);

  pages.forEach((p, i) => {
    const s = `${toWinAnsi(model.statusLabel)} - ${toWinAnsi(model.tripCode)} - Page ${i + 1} of ${pages.length}`;
    p.push(`BT ${rgb('64748B')} rg /F1 7 Tf ${n(PAGE_W - MARGIN - textWidth(s, 7, 'F1'))} 10 Td (${pdfEscape(s)}) Tj ET`);
  });

  return assemble(pages, `${model.statusLabel} ${model.tripCode}`.trim());
}

const fileName = (model: BudgetExcelModel) =>
  `${(model.tripCode || 'booking').replace(/[^\w.-]+/g, '_')}_${model.kind === 'final' ? 'Final' : 'Preliminary'}_Budget.pdf`;

/** Hands the PDF to a temporary link: `download` saves the file, otherwise it opens in a new tab. */
function handOver(model: BudgetExcelModel, download: boolean) {
  const bytes = new Uint8Array(buildBudgetPdf(model));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  if (download) a.download = fileName(model);
  else {
    a.target = '_blank';
    a.rel = 'noopener';
  }
  document.body.appendChild(a);
  a.click();
  a.remove();
  // An opened tab needs the address for longer than a download does.
  setTimeout(() => URL.revokeObjectURL(url), download ? 1000 : 5 * 60_000);
}

export const downloadBudgetPdf = (model: BudgetExcelModel) => handOver(model, true);
export const openBudgetPdf = (model: BudgetExcelModel) => handOver(model, false);