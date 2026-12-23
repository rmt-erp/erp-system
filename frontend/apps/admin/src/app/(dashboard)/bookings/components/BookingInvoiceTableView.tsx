'use client';

import { useEffect, useState } from 'react';
import { Booking } from '@/lib/api/bookingApi';

/**
 * Pixel-faithful replica of the company's "invoice_format" letterhead
 * (Royal Mountain Travel) rendered as an on-screen/printable table, wired
 * to live booking data instead of blank template cells.
 *
 * Layout intentionally mirrors the original spreadsheet-style document:
 * logo + address block, red "Invoice" banner, a bill-to box next to an
 * invoice-meta box, trip code / pax row, the line-items grid, a bold total
 * row, an amount-in-words row, and the vendor payment banking details box.
 */

export const BORDER = '1px solid #8DB4E2';
export const LABEL_BG = '#DCE6F1';
export const BANNER_RED = '#FF0000';

export interface InvoiceCompanyInfo {
  name: string;
  poBox: string;
  address: string;
  tel: string;
  fax: string;
  emails: string[];
  logoUrl?: string;
}

export interface InvoiceBankInfo {
  accountName: string;
  bankName: string;
  bankAddressLines: string[];
  accountNumber: string;
  swiftCode: string;
}

// Static letterhead + banking details straight off the company's invoice
// format. Pass `company` / `bank` props to override once these live in
// brand/company settings instead.
export const DEFAULT_COMPANY: InvoiceCompanyInfo = {
  name: 'ROYAL MOUNTAIN TRAVEL',
  poBox: 'P.O. Box: 2490',
  address: 'Lal Durbar Marg, Kathmandu, NEPAL',
  tel: '4444-378/ 4444-379',
  fax: '977-1-4444-380',
  emails: ['accounts@royalmt.com.np', 'info@royalmt.com.np'],
};

export const DEFAULT_BANK: InvoiceBankInfo = {
  accountName: 'Royal Mountain Travel Pvt. Ltd.',
  bankName: 'Nepal Investment Mega Bank Ltd',
  bankAddressLines: ['Durbar Marg, Kathmandu', 'Nepal.'],
  accountNumber: '00101010037007 (USD)',
  swiftCode: 'NIBLNPKT',
};

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function threeDigitsToWords(n: number): string {
  let str = '';
  if (n >= 100) {
    str += `${ONES[Math.floor(n / 100)]} Hundred `;
    n %= 100;
  }
  if (n >= 20) {
    str += `${TENS[Math.floor(n / 10)]} `;
    n %= 10;
  }
  if (n > 0) str += `${ONES[n]} `;
  return str.trim();
}

/** Converts a positive number (up to 999,999,999.99) into English words, e.g. "One Thousand Two Hundred Fifty". */
export function numberToWords(amount: number): string {
  const whole = Math.floor(Math.abs(amount));
  const cents = Math.round((Math.abs(amount) - whole) * 100);

  if (whole === 0 && cents === 0) return 'Zero';

  const parts: string[] = [];
  let n = whole;
  const scales: [number, string][] = [[1_000_000_000, 'Billion'], [1_000_000, 'Million'], [1_000, 'Thousand'], [1, '']];
  for (const [scale, label] of scales) {
    if (n >= scale) {
      const chunk = Math.floor(n / scale);
      parts.push(`${threeDigitsToWords(chunk)}${label ? ` ${label}` : ''}`);
      n %= scale;
    }
  }
  let words = parts.join(' ').trim();
  if (cents > 0) {
    words += ` and ${threeDigitsToWords(cents)}/100`;
  }
  return words;
}

export function money(amount: number | null | undefined) {
  const n = Number(amount ?? 0);
  if (!n) return '-';
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDate(value: string | null | undefined) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

const labelCell: React.CSSProperties = {
  border: BORDER, background: LABEL_BG, fontSize: 11, fontWeight: 700,
  padding: '4px 8px', color: '#0F172A', whiteSpace: 'nowrap',
};
const valueCell: React.CSSProperties = {
  border: BORDER, background: '#fff', fontSize: 11, fontWeight: 600,
  padding: '4px 8px', color: '#0F172A',
};

/**
 * An RMT margin the user switched on for an agent's invoice: a markup (percent) on the invoice's total. The margin
 * amount = total of what is already in the invoice × percent, and it is added on top of that total
 * (100 with a 12 % margin → 12 → new total 112). Several margins each take their percent of the same base.
 */
export interface InvoiceMargin {
  label: string;
  percent: number;
}

/** The margin amounts for a base total (2 decimals each). Margins with no / invalid percent are left out. */
export function marginAmounts(base: number, margins: InvoiceMargin[] | undefined): { label: string; percent: number; amount: number }[] {
  return (margins ?? [])
    .filter((m) => Number.isFinite(m.percent) && m.percent > 0)
    .map((m) => ({ label: m.label, percent: m.percent, amount: Math.round(Number(base || 0) * m.percent) / 100 }));
}

/** One invoice row. Matches both the saved booking costing lines and the latest pricing-sheet lines. */
export interface InvoiceTableLine {
  category?: string;
  label: string;
  dayNumber?: number | null;
  quantity: number;
  unitPrice: number;
  total: number;
}

/** The costing sheet's section totals, in the sheet's order. */
const SECTIONS: { category: string; label: string }[] = [
  { category: 'transport', label: 'Total Transportation Charge' },
  { category: 'airline', label: 'Total Flight Charge' },
  { category: 'hotel', label: 'Total Accommodation Charge' },
  { category: 'guide', label: 'Total Staff Charge' },
  { category: 'permit', label: 'Total Permits' },
  { category: 'activity', label: 'Total Activities Charge' },
  { category: 'custom', label: 'Total Tour Leader Cost' },
];

/**
 * One row per section instead of one per item. Per pax = the section's total shared across the group.
 * `accommodationExtra` (the single supplements) is added to the accommodation section.
 */
export function sectionRows(lines: InvoiceTableLine[], pax: number, accommodationExtra = 0) {
  const known = new Set(SECTIONS.map((s) => s.category));
  return [...SECTIONS, { category: 'other', label: 'Other Charges' }].flatMap(({ category, label }) => {
    const own = lines.filter((l) => (l.category && known.has(l.category) ? l.category : 'other') === category);
    const extra = category === 'hotel' ? accommodationExtra : 0;
    const total = Math.round((own.reduce((sum, l) => sum + Number(l.total || 0), 0) + extra) * 100) / 100;
    return total ? [{ label, perPax: total / pax, total }] : [];
  });
}

export function BookingInvoiceTableView({
  booking,
  company = DEFAULT_COMPANY,
  bank = DEFAULT_BANK,
  lines: linesProp,
  totalAmount: totalAmountProp,
  currency: currencyProp,
  logoUrl: logoUrlProp,
  margins,
  singleSupplementTotal = 0,
}: {
  booking: Booking;
  company?: InvoiceCompanyInfo;
  bank?: InvoiceBankInfo;
  /** Latest pricing-sheet lines. When omitted (e.g. a saved revision) the booking's stored costing is shown. */
  lines?: InvoiceTableLine[];
  /** Total matching `lines`. Defaults to the booking's stored total. */
  totalAmount?: number;
  currency?: string;
  /** Letterhead logo (the booking agent's company logo). Only this dynamic logo is shown; nothing static is used as a fallback. */
  logoUrl?: string;
  /** RMT margins switched on for the agent: each is added as a row just above the Total Amount and counted in the total. */
  margins?: InvoiceMargin[];
  /** Single supplements of all single-room travellers. Counted in Total Accommodation Charge and the total. */
  singleSupplementTotal?: number;
}) {
  const logoSrc = logoUrlProp;
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => setLogoFailed(false), [logoSrc]);
  const currency = currencyProp ?? booking.currency;
  const lines: InvoiceTableLine[] = linesProp ?? booking.costing?.lines ?? [];
  const paxCount = Math.max(1, booking.paxSize ?? booking.adultsCount ?? 1);
  const rows = sectionRows(lines, paxCount, singleSupplementTotal);
  const tripCode = booking.bookingNumber ?? booking.itineraryId?.slice(0, 8).toUpperCase();
  const invoiceNo = booking.bookingNumber;
  const invoiceDate = formatDate(booking.createdAt);
  const arrivalDate = formatDate(booking.departureDate);
  const departureDate = formatDate(booking.returnDate);
  const baseAmount = Math.round(((totalAmountProp ?? booking.totalAmount ?? 0) + singleSupplementTotal) * 100) / 100;
  const marginRows = marginAmounts(baseAmount, margins);
  const totalAmount = Math.round((baseAmount + marginRows.reduce((s, m) => s + m.amount, 0)) * 100) / 100;
  const amountInWords = `${currency} ${numberToWords(totalAmount)} Only`;

  const metaRows: [string, string][] = [
    ['Invoice No', invoiceNo || '-'],
    ['Invoice Date', invoiceDate || '-'],
    ['Arrival Date', arrivalDate || '-'],
    ['Departure Date', departureDate || '-'],
    ['Currency', currency],
  ];

  return (
    <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 8, padding: 24, fontFamily: 'Arial, Helvetica, sans-serif', color: '#0F172A' }}>
      {/* Logo + company address */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
        {logoSrc && !logoFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoSrc} alt={company.name} onError={() => setLogoFailed(true)} style={{ height: 56, objectFit: 'contain' }} />
        ) : null}
      </div>
      <div style={{ fontSize: 10, color: '#0F172A', lineHeight: 1.5, marginBottom: 12 }}>
        <div>{company.poBox}, {company.address}</div>
        <div>TEL: {company.tel}, FAX: {company.fax}</div>
        <div>EMAIL: {company.emails.join(', ')}</div>
      </div>

      {/* Banner */}
      <div style={{ background: BANNER_RED, color: '#fff', textAlign: 'center', fontSize: 18, fontWeight: 800, padding: '6px 0', marginBottom: 12 }}>
        Invoice
      </div>

      {/* Bill-to + meta */}
      <div style={{ display: 'flex', gap: 16, marginBottom: 0, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 60%' }}>
          <div style={{ border: BORDER, minHeight: 30, padding: '4px 8px', fontSize: 11, fontWeight: 600, marginBottom: 8 }}>
            {booking.customerName || ''}
            {booking.customerName && (booking.customerEmail || booking.customerPhone) ? ' — ' : ''}
            {[booking.customerEmail, booking.customerPhone].filter(Boolean).join(' · ')}
          </div>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <tbody>
              <tr>
                <td style={{ ...labelCell, width: '35%' }}>Trip Code:</td>
                <td style={valueCell}>{tripCode}</td>
              </tr>
              <tr>
                <td style={labelCell}>Number of Pax:</td>
                <td style={valueCell}>{paxCount}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ flex: '0 0 40%' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <tbody>
              {metaRows.map(([label, value]) => (
                <tr key={label}>
                  <td style={{ ...labelCell, width: '55%' }}>{label}</td>
                  <td style={valueCell}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Line items */}
      <div style={{ overflowX: 'auto', marginTop: 16 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              {['S.No.', 'Invoice Ref.No.', 'Particulars', 'Invoice Description', 'Qty / Pax', 'Per Pax', 'Total'].map((h, i) => (
                <th
                  key={h}
                  style={{
                    border: BORDER, padding: '6px 8px', fontSize: 11, fontWeight: 700,
                    textAlign: i >= 4 ? 'right' : 'left', whiteSpace: 'nowrap',
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}>1</td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}></td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}>Trip Cost</td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}></td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}></td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}></td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}>-</td>
              </tr>
            ) : (
              rows.map((r, i) => (
                <tr key={r.label}>
                  <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}>{i + 1}</td>
                  <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}></td>
                  <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}>{r.label}</td>
                  <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}>Per pax</td>
                  <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}>{paxCount}</td>
                  <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}>{money(r.perPax)}</td>
                  <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}>{money(r.total)}</td>
                </tr>
              ))
            )}
            {marginRows.map((m, i) => (
              <tr key={m.label}>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}>{Math.max(rows.length, 1) + i + 1}</td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}></td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}>{m.label}</td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11 }}>Markup {m.percent}%</td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}>{paxCount}</td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}>{money(m.amount / paxCount)}</td>
                <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, textAlign: 'right' }}>{money(m.amount)}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={6} style={{ border: BORDER, padding: '6px 8px', fontSize: 11, fontWeight: 700, textAlign: 'right' }}>Total Amount</td>
              <td style={{ border: BORDER, padding: '6px 8px', fontSize: 11, fontWeight: 700, textAlign: 'right' }}>{money(totalAmount)}</td>
            </tr>
            <tr>
              <td style={{ ...labelCell, whiteSpace: 'nowrap' }}>In Words:</td>
              <td colSpan={6} style={{ border: BORDER, padding: '6px 8px', fontSize: 11, fontStyle: 'italic' }}>{amountInWords}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Vendor payment banking details */}
      <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 480, marginTop: 16 }}>
        <tbody>
          <tr>
            <td colSpan={2} style={{ border: BORDER, background: LABEL_BG, padding: '6px 8px', fontSize: 11, fontWeight: 700, textAlign: 'center' }}>
              Vendor Payment Banking Details
            </td>
          </tr>
          <tr>
            <td style={{ ...labelCell, width: '45%' }}>Bank Account Name</td>
            <td style={{ ...valueCell, fontWeight: 700 }}>{bank.accountName}</td>
          </tr>
          <tr>
            <td style={labelCell}>Bank Name and Address</td>
            <td style={{ ...valueCell, fontWeight: 700 }}>
              <div>{bank.bankName}</div>
              {bank.bankAddressLines.map((line) => <div key={line}>{line}</div>)}
            </td>
          </tr>
          <tr>
            <td style={labelCell}>Bank Account Number</td>
            <td style={{ ...valueCell, fontWeight: 700 }}>{bank.accountNumber}</td>
          </tr>
          <tr>
            <td style={labelCell}>Swift Code</td>
            <td style={{ ...valueCell, fontWeight: 700 }}>{bank.swiftCode}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}