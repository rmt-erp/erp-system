'use client';

import { useMemo } from 'react';
import { ArrowLeft, Download, ExternalLink } from 'lucide-react';
import {
  computeSheet, budgetHeaderLayout, dayItineraryText, dayMarkCell, itineraryLastCol, GRID_PX, HEADER_FILL, type BudgetExcelModel, type HeaderCell,
} from '@/lib/export/BookingBudgetExcel';
import { downloadBudgetPdf, openBudgetPdf } from '@/lib/export/BudgetPdf';
import { BudgetCommentButton } from './BudgetComments';

const money = (n: number) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.round(n || 0));

const cell = 'border border-black px-2 py-1 text-xs text-slate-900 align-top break-words';
const headCell = `${cell} text-center font-bold`;
const num = `${cell} text-right tabular-nums`;
/** Screen-only column beside each table that holds the comment bubble. */
const gutter = 'w-9 px-1 text-center align-middle';

/**
 * On-page preview of the Excel file: the same header block, day-by-day table, sections A to H, totals and (final
 * budget) reconciliation that "Generate Excel" writes — read from the same model, so nothing differs from the file.
 */
export function BudgetPreview({
  bookingId, model, onBack, onDownload, downloading,
}: {
  bookingId: string;
  model: BudgetExcelModel;
  /** Omitted for a view-only user: there is no editor to go back to. */
  onBack?: () => void;
  /** Omitted while downloading is not allowed (the preliminary budget): no button is shown. */
  onDownload?: () => void;
  downloading: boolean;
}) {
  const sheet = useMemo(() => computeSheet(model), [model]);
  const isFinal = model.kind === 'final';

  const layout = useMemo(() => budgetHeaderLayout(model), [model]);
  const toneBg = (tone: HeaderCell['tone']) =>
    `#${tone === 'label' ? (isFinal ? HEADER_FILL.labelFinal : HEADER_FILL.labelPre) : tone === 'gray' ? HEADER_FILL.gray : HEADER_FILL.white}`;
  // Same sizes as the file: points → CSS pixels.
  const px = (pt: number) => Math.round(pt * 1.33);
  const gridCell = 'border border-black px-1.5 font-bold leading-tight text-black break-words';

  const note = (key: string, label: string) => (
    <BudgetCommentButton bookingId={bookingId} kind={model.kind} rowKeys={[key]} label={label} />
  );

  const totalLine = (label: string, t: { amount: number; tds: number; payable: number; prelim: number; diff: number }, strong = false) => (
    <tr className={strong ? 'font-bold' : 'font-semibold'} style={{ backgroundColor: strong ? toneBg('label') : toneBg('gray') }}>
      <td className={cell} />
      <td className={cell}>{label}</td>
      <td className={cell} /><td className={cell} /><td className={cell} />
      <td className={num}>{money(t.amount)}</td>
      <td className={cell} /><td className={cell} />
      <td className={num}>{money(t.tds)}</td>
      <td className={num}>{money(t.payable)}</td>
      {isFinal && <><td className={num}>{money(t.prelim)}</td><td className={num}>{money(t.diff)}</td></>}
      <td className={`${gutter} bg-white`}>{note(`total:${label}`, label)}</td>
    </tr>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onBack ? (
          <button
            type="button" onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to editing
          </button>
        ) : <span />}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[11px] text-slate-500">Budget preview — {model.statusLabel}</span>
          <button
            type="button" onClick={() => openBudgetPdf(model)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open PDF
          </button>
          <button
            type="button" onClick={() => downloadBudgetPdf(model)}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Download PDF
          </button>
          {onDownload && (
            <button
              type="button" onClick={onDownload} disabled={downloading}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" /> {downloading ? 'Creating…' : 'Download Excel'}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white shadow-sm">
        <div className="min-w-[980px] p-4">
          {/* Final budget: black banner + blank row */}
          {layout.banner && (
            <>
              <div
                className="px-2 py-1.5 text-center text-[10px] font-bold"
                style={{ backgroundColor: `#${HEADER_FILL.black}`, color: '#FFFFFF' }}
              >
                {layout.banner.lead}<em>{layout.banner.emphasis}</em>
              </div>
              <div className="h-[29px] bg-white" />
            </>
          )}

          {/* Header block, column-header row and day rows — one grid, like the sheet */}
          <table className="mb-5 w-full table-fixed border-collapse font-[Arial,Helvetica,sans-serif]">
            <colgroup>
              {GRID_PX.map((w, i) => <col key={i} style={{ width: w }} />)}
              <col style={{ width: 36 }} />
            </colgroup>
            <tbody>
              {layout.rows.map((row, ri) => (
                <tr key={ri} style={{ height: px(row.height) }}>
                  {row.cells.map((c) => (
                    <td
                      key={c.c1}
                      colSpan={c.c2 - c.c1 + 1}
                      className={gridCell}
                      style={{ backgroundColor: toneBg(c.tone), textAlign: c.align, fontSize: px(c.size), verticalAlign: 'middle', fontWeight: 700, color: '#000', border: '1px solid #000' }}
                    >
                      {c.text === '' ? '\u00A0' : c.text}
                    </td>
                  ))}
                  {/* No comments on the header block; the empty cell keeps the columns lined up with the day rows. */}
                  <td className={gutter} />
                </tr>
              ))}
              {model.days.map((d) => (
                <tr key={d.day}>
                  <td className={`${cell} text-center`}>{d.day}</td>
                  <td className={`${cell} text-center whitespace-nowrap`}>{d.date}</td>
                  <td colSpan={itineraryLastCol(model) - 2} className={`${cell} whitespace-pre-line`}>{dayItineraryText(d) || '\u00A0'}</td>
                  {model.priceCols.map((k) => (
                    <td key={k} className={`${cell} text-center whitespace-pre-line`}>{dayMarkCell(d, k) ?? ''}</td>
                  ))}
                  <td className={gutter}>{note(`day:${d.day}`, `Day ${d.day}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Sections A to H — only those with at least one row */}
          {sheet.sections.filter((sec) => sec.rows.length > 0).map((sec) => (
            <div key={sec.key} className="mb-5">
              <h3 className="mb-1 text-sm font-bold text-slate-900">{sec.heading}</h3>
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    {['S.N', 'Description', 'Quantity', 'Days', 'Rate (NPR)', 'Amount', 'TDS mode', 'TDS %', 'TDS', 'Payable',
                      ...(isFinal ? ['Preliminary payable', 'Difference (final − prelim.)'] : [])].map((h) => (
                      <th key={h} className={headCell} style={{ backgroundColor: toneBg('label') }}>{h}</th>
                    ))}
                    <th className={gutter} aria-label="Comments" />
                  </tr>
                </thead>
                <tbody>
                  {sec.rows.map((r) => (
                    <tr key={r.sn} className={r.removed ? 'bg-rose-50 text-slate-500' : ''}>
                      <td className={`${cell} text-center`}>{r.sn}</td>
                      <td className={cell}>{r.description}</td>
                      <td className={num}>{r.quantity}</td>
                      <td className={num}>{r.days}</td>
                      <td className={num}>{money(r.rate)}</td>
                      <td className={num}>{money(r.amount)}</td>
                      <td className={cell}>{r.tdsMode}</td>
                      <td className={num}>{r.tdsPct}</td>
                      <td className={num}>{money(r.tds)}</td>
                      <td className={num}>{money(r.payable)}</td>
                      {isFinal && <><td className={num}>{money(r.prelim)}</td><td className={num}>{money(r.diff)}</td></>}
                      <td className={`${gutter} bg-white`}>
                        <BudgetCommentButton bookingId={bookingId} kind={model.kind} rowKeys={r.keys} label={r.description} />
                      </td>
                    </tr>
                  ))}
                  {totalLine(`Sub total ${sec.key}`, sec.sub)}
                </tbody>
              </table>
            </div>
          ))}

          <table className="mb-5 w-full border-collapse">
            <tbody>{totalLine('Total A to H', sheet.total, true)}</tbody>
          </table>

          {isFinal && (
            <div className="mb-5">
              <h3 className="mb-1 text-sm font-bold text-slate-900">Reconciliation</h3>
              <table className="border-collapse">
                <tbody>
                  {([
                    ['Preliminary budget (payable)', sheet.total.prelim],
                    ['Final budget (payable)', sheet.total.payable],
                    ['Difference (final − preliminary)', sheet.total.diff],
                  ] as const).map(([l, v]) => (
                    <tr key={l}>
                      <td className={`${cell} w-72 font-semibold`}>{l}</td>
                      <td className={`${num} w-40`}>{money(v)}</td>
                      <td className={gutter}>{note(`reconciliation:${l}`, l)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <table className="border-collapse">
            <tbody>
              <tr><td className={`${cell} font-semibold`}>Prepared on</td><td className={`${cell} w-40`}>{model.preparedOn}</td><td className={gutter}>{note('date:prepared', 'Prepared on')}</td></tr>
              <tr><td className={`${cell} font-semibold`}>Payable on</td><td className={cell}>{model.payableOn || '\u00A0'}</td><td className={gutter}>{note('date:payable', 'Payable on')}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-300 bg-slate-100 px-3 py-1.5">
          <span className="rounded-t border border-b-0 border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700">
            {model.statusLabel}
          </span>
        </div>
      </div>
    </div>
  );
}