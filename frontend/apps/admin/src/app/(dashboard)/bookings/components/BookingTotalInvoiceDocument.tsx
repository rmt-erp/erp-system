'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Booking } from '@/lib/api/bookingApi';
import { buildSingleSupplementBreakdown } from '@/app/(dashboard)/itinerary/components/ResolvePricing';
import type { GitFitType } from '@/app/(dashboard)/itinerary/components/ResolvePricing';
import type { InvoiceTableLine, InvoiceMargin } from './BookingInvoiceTableView';
import { numberToWords, formatDate, marginAmounts } from './BookingInvoiceTableView';

/**
 * "Total Invoice" document — shown under the Total Price / Pax Size card on the booking's
 * Invoice tab. Mirrors the company's group invoice sheet (Royal Mountain Travel):
 *
 *   letterhead (agent's company logo + address) → red "Invoice" banner → client box + invoice meta →
 *   trip code / pax / group name → line items (Trip Cost, Single supplementary per single-room pax,
 *   then one row per Additional Costing item, if any) → Total Amount → In Words → vendor banking details.
 *
 * Everything is derived from the same latest pricing sheet the rest of the Invoice tab uses.
 * Nothing here writes anything.
 */

const BLUE = '#2F5597';
const OUTER = `2px solid ${BLUE}`;
const THIN = `1px solid ${BLUE}`;
const LABEL_BG = '#B7DEE8';
const BANNER = '#ED1C24';

// Letterhead + banking details exactly as printed on the invoice format.
export const COMPANY = {
  name: 'Royal Mountain Travel',
  poBox: 'P.O. Box: 2490',
  address: 'Lal Durbar Marg, Kathmandu, NEPAL',
  tel: '4544-378/ 4544-379',
  emails: ['info@royalmt.com.np', 'accounts@royalmt.com.np'],
};

export const BANK = {
  accountName: 'Royal Mountain Travel Pvt. Ltd.',
  bankName: 'Nepal Investment Mega Bank Ltd',
  bankAddressLines: ['Durbar Marg, Kathmandu', 'Nepal'],
  accountNumber: '00101010037007 (USD)',
  swiftCode: 'NIBLNPKT',
  vatNumber: '301790338',
};

function fmt(n: number) {
  return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export interface InvoiceRow {
  description: string;
  particulars: string;
  invoiceDescription: string;
  qty: number;
  unitPrice: number;
  total: number;
}

/**
 * The single supplement of a booking: the price one single-room traveller pays, the names of those travellers
 * (one entry each) and the sum charged for all of them. Shared by the Total Invoice (one row per traveller) and the
 * Product Wise Invoice (added to Total Accommodation Charge), so both always charge the same amount.
 */
export function getSingleSupplementCharges({
  booking,
  itinerary,
  nprPerUsd,
  agentNames,
}: {
  booking: Booking;
  /** Latest-pricing itinerary. Without it (saved version) there is no single supplement. */
  itinerary?: any | null;
  nprPerUsd?: number;
  agentNames?: string[];
}): { singleSupplement: number; singlePax: string[]; total: number } {
  const paxSize = Math.max(1, booking.paxSize ?? booking.adultsCount ?? 1);

  // Single supplement, per single-room traveller — the same figure the pricing sheet shows on its "Single Supplement" row.
  let singleSupplement = 0;
  if (itinerary?.days?.length) {
    const stored = String(itinerary.gitFitType ?? '').toLowerCase();
    const gitFitType: GitFitType =
      stored === 'git' || stored === 'fit' || stored === 'nett' ? (stored as GitFitType) : paxSize > 6 ? 'git' : 'fit';
    try {
      singleSupplement = round2(buildSingleSupplementBreakdown(itinerary.days, nprPerUsd ?? 135, gitFitType, agentNames ?? []).total || 0);
    } catch {
      singleSupplement = 0;
    }
  }

  // Pax who are alone in a "Single" room.
  const isSingle = (name?: string | null) => /single/i.test(name ?? '');
  const nameOf = (id: string) => booking.paxDetails?.find((p) => p.id === id)?.paxName?.trim() || '';
  const singleIds: string[] = [];
  for (const r of booking.roomAssignments ?? []) {
    if (r.paxIds?.length === 1 && isSingle(r.roomTypeName)) singleIds.push(r.paxIds[0]);
  }
  if (!singleIds.length && !(booking.roomAssignments ?? []).length) {
    for (const p of booking.paxDetails ?? []) if (isSingle(p.roomTypeName)) singleIds.push(p.id);
  }
  const singlePax = singleIds.map(nameOf);

  const total = singleSupplement > 0 ? round2(singleSupplement * singlePax.length) : 0;
  return { singleSupplement, singlePax, total };
}

/**
 * The pure maths behind the Total Invoice. Trip Cost already covers every priced item of the trip (hotels, transport,
 * flights, guides …), so nothing of that is listed again. The only extra rows are:
 *   • one "Single supplementary" row per single-room traveller, and
 *   • one row per item of the Cost Breakdown's "Additional Costing" block (the pricing that sits after the total).
 * Shared by the on-screen document below and by the PDF the Email vendor dialog attaches, so both show the same figures.
 */
export function buildTotalInvoiceRows({
  booking,
  lines,
  additionalLines,
  itinerary,
  nprPerUsd,
  agentNames,
  margins,
}: {
  booking: Booking;
  /** Everything the Trip Total covers. Becomes the single "Trip Cost" row. */
  lines: InvoiceTableLine[];
  /** Additional Costing items (after the total on the Cost Breakdown). Each becomes its own row. Omitted = none. */
  additionalLines?: InvoiceTableLine[];
  itinerary?: any | null;
  nprPerUsd?: number;
  agentNames?: string[];
  /** RMT margins (percent of the invoice's total) to add as rows right after Trip Cost. Omitted = none (e.g. vendor PDFs). */
  margins?: InvoiceMargin[];
}): { rows: InvoiceRow[]; grandTotal: number; paxSize: number } {
  const paxSize = Math.max(1, booking.paxSize ?? booking.adultsCount ?? 1);

  const { singleSupplement, singlePax } = getSingleSupplementCharges({ booking, itinerary, nprPerUsd, agentNames });

  const out: InvoiceRow[] = [];

  // Trip Cost = every line of the trip, in one row.
  const tripCost = round2(lines.reduce((s, l) => s + (l.total || 0), 0));
  out.push({
    description: '',
    particulars: 'Trip Cost',
    invoiceDescription: 'Trip Cost',
    qty: paxSize,
    unitPrice: round2(tripCost / paxSize),
    total: tripCost,
  });

  if (singleSupplement > 0) {
    singlePax.forEach((name) => {
      out.push({
        description: name,
        particulars: 'Single supplementary',
        invoiceDescription: 'Single room',
        qty: 1,
        unitPrice: singleSupplement,
        total: singleSupplement,
      });
    });
  }

  // Additional Costing items — only when there are any; each with its own price.
  for (const l of additionalLines ?? []) {
    if (!l.total) continue;
    out.push({
      description: '',
      particulars: l.label,
      invoiceDescription: 'Additional',
      qty: Math.max(1, l.quantity || 1),
      unitPrice: round2(l.unitPrice || 0),
      total: round2(l.total || 0),
    });
  }

  // RMT margins: a percent of everything already on the invoice, added as rows right after Trip Cost and on top of the total.
  const base = round2(out.reduce((s, r) => s + r.total, 0));
  const marginRows: InvoiceRow[] = marginAmounts(base, margins).map((m) => ({
    description: '',
    particulars: m.label,
    invoiceDescription: `Markup ${m.percent}%`,
    qty: 1,
    unitPrice: m.amount,
    total: m.amount,
  }));
  out.splice(1, 0, ...marginRows);

  return { rows: out, grandTotal: round2(base + marginRows.reduce((s, r) => s + r.total, 0)), paxSize };
}

/** "One Thousand Dollars and 50/100 Only." — the In Words line of the Total Invoice. */
export function totalInvoiceAmountInWords(grandTotal: number, currency: string): string {
  const wholeUnits = Math.floor(grandTotal);
  const cents = String(Math.round((grandTotal - wholeUnits) * 100)).padStart(2, '0');
  return `${numberToWords(wholeUnits)} ${currency === 'USD' ? 'Dollars' : currency} and ${cents}/100 Only.`;
}

const labelCell: React.CSSProperties = {
  border: THIN, background: LABEL_BG, fontSize: 11, fontWeight: 700,
  padding: '4px 8px', color: '#0F172A', whiteSpace: 'nowrap',
};
const valueCell: React.CSSProperties = {
  border: THIN, background: '#fff', fontSize: 11, fontWeight: 600,
  padding: '4px 8px', color: '#0F172A', textAlign: 'center',
};
const bodyCell: React.CSSProperties = { border: THIN, padding: '5px 8px', fontSize: 11, color: '#0F172A' };

export function BookingTotalInvoiceDocument({
  booking,
  lines,
  additionalLines,
  currency,
  logoUrl,
  clientAddress,
  itinerary,
  nprPerUsd,
  agentNames,
  margins,
}: {
  booking: Booking;
  /** Group-total costing lines (latest pricing sheet, or the booking's stored costing on a saved version). */
  lines: InvoiceTableLine[];
  /** Additional Costing items (shown after the total on the Cost Breakdown) — one extra row each. Omit when none. */
  additionalLines?: InvoiceTableLine[];
  currency: string;
  /** Letterhead logo (the booking agent's company logo). Only this dynamic logo is shown; no static fallback. */
  logoUrl?: string;
  /** Agent's address, shown in the client box. */
  clientAddress?: string | null;
  /** Latest-pricing itinerary — used to price the single supplement. Omit on a saved version. */
  itinerary?: any | null;
  nprPerUsd?: number;
  agentNames?: string[];
  /** RMT margins switched on for the agent (rows after Trip Cost, added to the total). */
  margins?: InvoiceMargin[];
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => setLogoFailed(false), [logoUrl]);

  const { rows, grandTotal, paxSize } = useMemo(
    () => buildTotalInvoiceRows({ booking, lines, additionalLines, itinerary, nprPerUsd, agentNames, margins }),
    [booking, lines, additionalLines, itinerary, nprPerUsd, agentNames, margins],
  );
  const amountInWords = totalInvoiceAmountInWords(grandTotal, currency);

  const clientName = booking.agentName || booking.customerName || '';
  const groupName = booking.bookingFileName || booking.itineraryTitle || '';
  // Trip Code shows the booking file name (not the QT / booking number).
  const tripCode = booking.bookingFileName || '';

  const metaRows: [string, string, boolean?][] = [
    ['Invoice No', booking.bookingNumber || '-', true],
    ['Invoice Date', formatDate(booking.invoiceDate || booking.createdAt) || '-'],
    ['Arrival Date', formatDate(booking.departureDate) || '-'],
    ['Departure Date', formatDate(booking.returnDate) || '-'],
    ['Currency', currency],
  ];

  const headers = ['S.No.', 'Description', 'Particulars', 'Invoice Description', 'Qty / Pax', 'Unit Price', 'Total'];

  return (
    <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 8, padding: 24, fontFamily: 'Arial, Helvetica, sans-serif', color: '#0F172A' }}>
      {/* Letterhead */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
        {logoUrl && !logoFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt={COMPANY.name} onError={() => setLogoFailed(true)} style={{ height: 64, objectFit: 'contain' }} />
        ) : null}
      </div>
      <div style={{ fontSize: 10, lineHeight: 1.5, marginBottom: 10 }}>
        <div>{COMPANY.poBox}, {COMPANY.address}</div>
        <div>TEL: {COMPANY.tel}</div>
        <div>EMAIL: {COMPANY.emails.join(', ')}</div>
      </div>

      {/* Banner */}
      <div style={{ background: BANNER, color: '#fff', textAlign: 'center', fontSize: 18, fontWeight: 800, padding: '5px 0', marginBottom: 14 }}>
        Invoice
      </div>

      <div style={{ overflowX: 'auto' }}>
        {/* Client box + invoice meta */}
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', minWidth: 640 }}>
          <div style={{ flex: '1 1 60%' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', border: OUTER }}>
              <tbody>
                <tr>
                  <td style={{ ...labelCell, background: '#fff', textAlign: 'center', width: '40%' }}>Name of the Client</td>
                  <td style={valueCell}>{clientName}</td>
                </tr>
                <tr>
                  <td style={{ ...labelCell, background: '#fff', textAlign: 'center' }}>Address</td>
                  <td style={{ ...valueCell, whiteSpace: 'pre-line', fontWeight: 500 }}>{clientAddress || ''}</td>
                </tr>
              </tbody>
            </table>

            <table style={{ borderCollapse: 'collapse', width: '100%', border: OUTER, marginTop: 14 }}>
              <tbody>
                <tr>
                  <td style={{ ...labelCell, textAlign: 'right', width: '40%' }}>Trip Code:</td>
                  <td style={valueCell}>{tripCode}</td>
                </tr>
                <tr>
                  <td style={{ ...labelCell, textAlign: 'right' }}>Number of Pax:</td>
                  <td style={valueCell}>{paxSize}</td>
                </tr>
                <tr>
                  <td style={{ ...labelCell, textAlign: 'right' }}>Name of Group</td>
                  <td style={valueCell}>{groupName}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div style={{ flex: '0 0 34%' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', border: OUTER }}>
              <tbody>
                {metaRows.map(([label, value, accent]) => (
                  <tr key={label}>
                    <td style={{ ...labelCell, textAlign: 'right', width: '50%' }}>{label}</td>
                    <td style={{ ...valueCell, ...(accent ? { color: '#E11D1D', fontWeight: 700 } : {}) }}>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Line items */}
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 640, marginTop: 14, border: OUTER }}>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h} style={{ ...labelCell, textAlign: 'center' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td style={{ ...bodyCell, textAlign: 'center' }}>{i + 1}</td>
                <td style={{ ...bodyCell, textAlign: 'center' }}>{r.description}</td>
                <td style={bodyCell}>{r.particulars}</td>
                <td style={bodyCell}>{r.invoiceDescription}</td>
                <td style={{ ...bodyCell, textAlign: 'center' }}>{r.qty}</td>
                <td style={{ ...bodyCell, textAlign: 'right' }}>{fmt(r.unitPrice)}</td>
                <td style={{ ...bodyCell, textAlign: 'right' }}>{fmt(r.total)}</td>
              </tr>
            ))}
            <tr>
              {headers.map((h) => (
                <td key={h} style={{ ...bodyCell, height: 22 }} />
              ))}
            </tr>
            <tr>
              <td colSpan={6} style={{ ...bodyCell, textAlign: 'right', fontWeight: 700, fontSize: 10.5 }}>Total Amount</td>
              <td style={{ ...bodyCell, textAlign: 'right', fontWeight: 700 }}>{fmt(grandTotal)}</td>
            </tr>
          </tbody>
        </table>

        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 640, marginTop: 0, border: OUTER, borderTop: 'none' }}>
          <tbody>
            <tr>
              <td style={{ ...labelCell, textAlign: 'right', width: '22%' }}>In Words:</td>
              <td style={{ ...bodyCell, fontWeight: 700 }}>{amountInWords}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Vendor payment banking details */}
      <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 480, marginTop: 18, border: OUTER }}>
        <tbody>
          <tr>
            <td colSpan={2} style={{ ...labelCell, textAlign: 'center' }}>Vendor Payment Banking Details</td>
          </tr>
          <tr>
            <td style={{ ...bodyCell, width: '42%' }}>Bank Account Name</td>
            <td style={{ ...bodyCell, fontWeight: 700, textAlign: 'center' }}>{BANK.accountName}</td>
          </tr>
          <tr>
            <td style={bodyCell}>Bank Name and Address</td>
            <td style={{ ...bodyCell, fontWeight: 700, textAlign: 'center' }}>
              <div>{BANK.bankName}</div>
              {BANK.bankAddressLines.map((l) => <div key={l}>{l}</div>)}
            </td>
          </tr>
          <tr>
            <td style={bodyCell}>Bank Account Number</td>
            <td style={{ ...bodyCell, fontWeight: 700, textAlign: 'center' }}>{BANK.accountNumber}</td>
          </tr>
          <tr>
            <td style={bodyCell}>Swift Code</td>
            <td style={{ ...bodyCell, textAlign: 'center' }}>{BANK.swiftCode}</td>
          </tr>
          <tr>
            <td style={bodyCell}>VAT number</td>
            <td style={{ ...bodyCell, textAlign: 'center' }}>{BANK.vatNumber}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}