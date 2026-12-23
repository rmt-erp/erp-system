'use client';

import { useQuery } from '@tanstack/react-query';
import { bookingApi, type Booking } from '@/lib/api/bookingApi';
import { resolveStaticUrl } from '@/lib/api/companyApi';
import { inventoryApi } from '@/lib/api/vendorApi';
import { buildInvoicePdf, loadLogoForPdf, type InvoicePdfModel, type PdfLogo } from '@/lib/export/InvoicePdf';
import { useBookingLatestPricing } from './useBookingLatestPricing';
import {
  BANK,
  COMPANY,
  buildTotalInvoiceRows,
  getSingleSupplementCharges,
  totalInvoiceAmountInWords,
} from './BookingTotalInvoiceDocument';
import {
  DEFAULT_BANK,
  DEFAULT_COMPANY,
  formatDate,
  marginAmounts,
  money,
  numberToWords,
  sectionRows,
  type InvoiceMargin,
  type InvoiceTableLine,
} from './BookingInvoiceTableView';
import { MARGIN_OPTIONS } from './InvoiceMarginCard';

/**
 * PDF versions of the two invoices on the booking's Invoice tab, used by its "Download PDF" button and by the
 * Final booking vendor email. The data and calculations are the ones the on-screen documents use
 * (BookingTotalInvoiceDocument / BookingInvoiceTableView) — keep the column layout here in step with them.
 */

export type InvoiceKind = 'total' | 'product';

export const INVOICE_LABEL: Record<InvoiceKind, string> = {
  total: 'Total Invoice',
  product: 'Product Wise Invoice',
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const slug = (s: string) => s.replace(/[^\w-]+/g, '-').slice(0, 40) || 'booking';

/** The margins saved for this booking in this browser (see InvoiceMarginCard), read at the moment of building. */
function savedMargins(booking: Booking): InvoiceMargin[] {
  if (!booking.agentId) return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(`booking-invoice-margins:${booking.id}`) || '{}');
    return MARGIN_OPTIONS.filter((o) => saved?.[o.key]?.on && Number(saved[o.key].percent) > 0).map((o) => ({
      label: o.label,
      percent: Number(saved[o.key].percent),
    }));
  } catch {
    return [];
  }
}

export function useInvoicePdf({
  booking,
  enabled = true,
  readOnly = false,
  margins,
}: {
  booking: Booking | null | undefined;
  enabled?: boolean;
  /** A saved revision: use the costing stored with it instead of the latest pricing sheet. */
  readOnly?: boolean;
  /** Pass the margins shown on screen; omitted = the ones saved in this browser. */
  margins?: InvoiceMargin[];
}) {
  const latest = useBookingLatestPricing(booking ?? null, enabled && !readOnly && !!booking);

  // Same query keys as the Invoice tab, so these are usually served from the cache.
  const logoQuery = useQuery({
    queryKey: ['booking-invoice-logo', booking?.id, booking?.agentId],
    queryFn: () => bookingApi.getInvoiceLogo(booking!.id),
    enabled: enabled && !!booking?.id,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const agentQuery = useQuery({
    queryKey: ['booking-invoice-agent', booking?.agentId],
    queryFn: () => inventoryApi.getAgent(booking!.agentId as string),
    enabled: enabled && !!booking?.agentId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const useLatest = !readOnly && latest.ready;
  const loading =
    enabled && (!booking || latest.isLoading || logoQuery.isLoading || agentQuery.isLoading);

  async function buildPdf(kind: InvoiceKind) {
    if (!booking || loading) throw new Error('The invoice is still loading.');

    let logo: PdfLogo | null = null;
    let logoError: string | null = null;
    try {
      const url = logoQuery.data?.logoUrl ? resolveStaticUrl(logoQuery.data.logoUrl) : undefined;
      logo = await loadLogoForPdf(url);
    } catch (e: any) {
      logoError = e?.message ?? 'The company logo could not be loaded.';
    }

    const currency = useLatest ? latest.currency : booking.currency;
    const itinerary = useLatest ? latest.itinerary : null;
    const appliedMargins = margins ?? savedMargins(booking);
    const paxSize = Math.max(1, booking.paxSize ?? booking.adultsCount ?? 1);
    const bookingNo = booking.bookingNumber || 'booking';
    const meta = (invoiceDate: string): [string, string][] => [
      ['Invoice No', booking.bookingNumber || '-'],
      ['Invoice Date', invoiceDate || '-'],
      ['Arrival Date', formatDate(booking.departureDate) || '-'],
      ['Departure Date', formatDate(booking.returnDate) || '-'],
      ['Currency', currency],
    ];

    let model: InvoicePdfModel;
    if (kind === 'total') {
      const total = buildTotalInvoiceRows({
        booking,
        lines: (useLatest ? latest.tripLines : (booking.costing?.lines ?? [])) as InvoiceTableLine[],
        additionalLines: useLatest ? latest.additionalLines : undefined,
        itinerary,
        nprPerUsd: latest.nprPerUsd,
        agentNames: latest.agentNames,
        margins: appliedMargins,
      });
      model = {
        title: `Invoice ${bookingNo}`,
        company: COMPANY,
        bank: BANK,
        logo,
        theme: { border: '#2F5597', labelBg: '#B7DEE8', banner: '#ED1C24', invoiceNoAccent: true },
        layout: { metaFraction: 0.36, spacerRow: true },
        client: {
          name: booking.agentName || booking.customerName || '',
          address: agentQuery.data?.agencyAddress ?? '',
        },
        infoRows: [
          ['Trip Code:', booking.bookingFileName || ''],
          ['Number of Pax:', String(total.paxSize)],
          ['Name of Group', booking.bookingFileName || booking.itineraryTitle || ''],
        ],
        metaRows: meta(formatDate(booking.invoiceDate || booking.createdAt)),
        columns: [
          { header: 'S.No.', weight: 7, align: 'center' },
          { header: 'Description', weight: 16, align: 'center' },
          { header: 'Particulars', weight: 22 },
          { header: 'Invoice Description', weight: 20 },
          { header: 'Qty / Pax', weight: 9, align: 'center' },
          { header: 'Unit Price', weight: 13, align: 'right' },
          { header: 'Total', weight: 13, align: 'right' },
        ],
        rows: total.rows.map((r, i) => [
          String(i + 1),
          r.description,
          r.particulars,
          r.invoiceDescription,
          String(r.qty),
          fmt(r.unitPrice),
          fmt(r.total),
        ]),
        totalLabel: 'Total Amount',
        totalText: fmt(total.grandTotal),
        inWords: totalInvoiceAmountInWords(total.grandTotal, currency),
      };
    } else {
      const lines = (useLatest ? latest.lines : (booking.costing?.lines ?? [])) as InvoiceTableLine[];
      const supplement = useLatest
        ? getSingleSupplementCharges({
            booking,
            itinerary,
            nprPerUsd: latest.nprPerUsd,
            agentNames: latest.agentNames,
          }).total
        : 0;
      const sections = sectionRows(lines, paxSize, supplement);
      const base = round2(((useLatest ? latest.total : booking.totalAmount) ?? 0) + supplement);
      const marginRows = marginAmounts(base, appliedMargins);
      const grandTotal = round2(base + marginRows.reduce((s, m) => s + m.amount, 0));
      const rows = sections.length
        ? sections.map((r, i) => [String(i + 1), '', r.label, 'Per pax', String(paxSize), money(r.perPax), money(r.total)])
        : [['1', '', 'Trip Cost', '', '', '', '-']];
      marginRows.forEach((m) =>
        rows.push([
          String(rows.length + 1),
          '',
          m.label,
          `Markup ${m.percent}%`,
          String(paxSize),
          money(m.amount / paxSize),
          money(m.amount),
        ]),
      );
      const contact = [booking.customerEmail, booking.customerPhone].filter(Boolean).join(' · ');
      model = {
        title: `Invoice ${bookingNo}`,
        company: DEFAULT_COMPANY,
        bank: DEFAULT_BANK,
        logo,
        theme: { border: '#8DB4E2', labelBg: '#DCE6F1', banner: '#FF0000' },
        layout: {
          infoAlign: 'left',
          valueAlign: 'left',
          headerFill: false,
          headerFollowsColumn: true,
          italicWords: true,
          bankLabelFill: true,
          bankValueAlign: 'left',
        },
        clientLine: `${booking.customerName || ''}${booking.customerName && contact ? ' — ' : ''}${contact}`,
        infoRows: [
          ['Trip Code:', booking.bookingNumber ?? booking.itineraryId?.slice(0, 8).toUpperCase() ?? ''],
          ['Number of Pax:', String(paxSize)],
        ],
        metaRows: meta(formatDate(booking.createdAt)),
        columns: [
          { header: 'S.No.', weight: 7 },
          { header: 'Invoice Ref.No.', weight: 14 },
          { header: 'Particulars', weight: 28 },
          { header: 'Invoice Description', weight: 18 },
          { header: 'Qty / Pax', weight: 9, align: 'right' },
          { header: 'Per Pax', weight: 12, align: 'right' },
          { header: 'Total', weight: 13, align: 'right' },
        ],
        rows,
        totalLabel: 'Total Amount',
        totalText: money(grandTotal),
        inWords: `${currency} ${numberToWords(grandTotal)} Only`,
      };
    }

    const suffix = kind === 'total' ? 'Total' : 'Product-Wise';
    return { filename: `Invoice-${slug(bookingNo)}-${suffix}.pdf`, bytes: buildInvoicePdf(model), logoError };
  }

  return { loading, buildPdf };
}