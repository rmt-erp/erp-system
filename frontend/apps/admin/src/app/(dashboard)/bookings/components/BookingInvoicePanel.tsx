'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Receipt, CreditCard, Plus, CheckCircle2, Clock, Package, Table2, Users, Trash2, Download, Loader2 } from 'lucide-react';
import { Booking, bookingApi } from '@/lib/api/bookingApi';
import { paymentsApi, type BookingPayment } from '@/lib/api/paymentsApi';
import { ConfirmDialog } from '@/components/confirm-model';
import { RecordPaymentForm } from './RecordPaymentForm';
import { resolveStaticUrl } from '@/lib/api/companyApi';
import { Can } from '@/components/can';
import { useToast } from '@/hooks/use-toast';
import { BookingInvoiceTableView } from './BookingInvoiceTableView';
import { InvoiceMarginsCard, useInvoiceMargins } from './InvoiceMarginCard';
import { BookingTotalInvoiceDocument, getSingleSupplementCharges } from './BookingTotalInvoiceDocument';
import { inventoryApi } from '@/lib/api/vendorApi';
import { useBookingLatestPricing } from './useBookingLatestPricing';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { INVOICE_LABEL, useInvoicePdf, type InvoiceKind } from './useInvoicePdf';
import { pdfBytesToBlobUrl } from '@/lib/export/InvoicePdf';

function money(amount: number, currency: string) {
  return `${currency} ${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Invoice tab on the booking detail page — the booking's LATEST pricing sheet
 * (the same one the Cost Breakdown tab and the Edit page's "Updated Pricing
 * Sheet" show, see useBookingLatestPricing) plus the running payment history
 * recorded against it. Two views: "Total Invoice" (total + pax size) and
 * "Product Wise Invoice" (the invoice table, one row per pricing-sheet item). A saved
 * version (readOnly) has no live sheet, so it shows the costing stored with
 * that version instead. Payments are backed by PaymentsController (payments.view/collect
 * permissions) via paymentsApi (listing — already used by the CRM funnel
 * timeline) RecordPaymentForm (recording a new one) and paymentsApi.remove.
 */
export function BookingInvoicePanel({ booking, readOnly = false }: { booking: Booking; readOnly?: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [view, setView] = useState<'package' | 'breakdown'>('package');
  const [showForm, setShowForm] = useState(false);
  const [toDelete, setToDelete] = useState<BookingPayment | null>(null);
  const [deleting, setDeleting] = useState(false);

  // RMT margins (agent bookings only): saved in this browser per booking, they stay on until the user switches them off.
  const hasAgent = !!booking.agentId;
  const { state: marginState, update: updateMargin, margins } = useInvoiceMargins(booking.id, hasAgent);

  // Invoice letterhead logo = logo of the company assigned to the booking's agent (null → default logo).
  const { data: invoiceLogo } = useQuery({
    queryKey: ['booking-invoice-logo', booking.id, booking.agentId],
    queryFn: () => bookingApi.getInvoiceLogo(booking.id),
    enabled: !!booking.id,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // Client address for the Total Invoice document = the booking agent's agency address.
  const { data: invoiceAgent } = useQuery({
    queryKey: ['booking-invoice-agent', booking.agentId],
    queryFn: () => inventoryApi.getAgent(booking.agentId as string),
    enabled: !!booking.agentId && view === 'package',
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const queryKey = ['booking-payments', booking.id];
  const { data: payments = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => paymentsApi.list({ bookingId: booking.id }),
    enabled: !!booking.id,
  });

  // Latest pricing sheet. Skipped on a saved version (readOnly), which keeps its own stored costing.
  const latest = useBookingLatestPricing(booking, !readOnly);
  const useLatest = !readOnly && latest.ready;
  const currency = useLatest ? latest.currency : booking.currency;
  const invoiceTotal = useLatest ? latest.total : booking.totalAmount;
  const invoicePax = useLatest ? latest.paxSize : (booking.paxSize ?? booking.adultsCount);
  const pricingLoading = !readOnly && latest.isLoading;

  // Single supplements of all single-room travellers: the Product Wise Invoice adds them to the accommodation charge.
  const singleSupplementTotal = useLatest
    ? getSingleSupplementCharges({
        booking,
        itinerary: latest.itinerary,
        nprPerUsd: latest.nprPerUsd,
        agentNames: latest.agentNames,
      }).total
    : 0;

  // Download as PDF — same data (and margins) as the invoices shown on this tab.
  const invoicePdf = useInvoicePdf({ booking, readOnly, margins });
  const [downloading, setDownloading] = useState(false);

  async function downloadInvoice(kind: InvoiceKind) {
    setDownloading(true);
    try {
      const { filename, bytes, logoError } = await invoicePdf.buildPdf(kind);
      const url = pdfBytesToBlobUrl(bytes);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (logoError) toast({ title: 'Downloaded without the logo', description: logoError });
    } catch (e: any) {
      toast({ title: 'Could not create the invoice PDF', description: e?.message, variant: 'destructive' });
    } finally {
      setDownloading(false);
    }
  }

  async function handleDeletePayment() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      const res = await paymentsApi.remove(toDelete.id);
      qc.invalidateQueries({ queryKey });
      qc.invalidateQueries({ queryKey: ['booking', booking.id] });
      toast(
        res.revenue?.status === 'failed'
          ? { title: 'Payment deleted', description: `Booking revenue still has to be posted in Finance: ${res.revenue.reason}`, variant: 'destructive' }
          : { title: 'Payment deleted' },
      );
      setToDelete(null);
    } catch (e: any) {
      toast({ title: 'Could not delete the payment', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Total Invoice / Product Wise Invoice toggle */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5 text-xs" disabled={invoicePdf.loading || downloading}>
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Download PDF
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(['total', 'product'] as const).map((kind) => (
              <DropdownMenuItem key={kind} onClick={() => downloadInvoice(kind)}>
                {INVOICE_LABEL[kind]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium">
          <button
            onClick={() => setView('package')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors ${
              view === 'package' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Total Invoice
          </button>
          <button
            onClick={() => setView('breakdown')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors ${
              view === 'breakdown' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Product Wise Invoice
          </button>
        </div>
      </div>

      {/* RMT margins — only when the booking has an agent. Added to both the Total Invoice and the Product Wise Invoice. */}
      {hasAgent && <InvoiceMarginsCard state={marginState} onChange={updateMargin} />}

      {pricingLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm py-12 text-center">
          <div className="w-6 h-6 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-400">Loading latest pricing sheet…</p>
        </div>
      ) : view === 'breakdown' ? (
        <BookingInvoiceTableView
          booking={booking}
          logoUrl={invoiceLogo?.logoUrl ? resolveStaticUrl(invoiceLogo.logoUrl) : undefined}
          margins={margins}
          singleSupplementTotal={singleSupplementTotal}
          {...(useLatest ? { lines: latest.lines, totalAmount: latest.total, currency: latest.currency } : {})}
        />
      ) : (
        /* Total Invoice — total from the latest costing sheet + pax size */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
            <Receipt className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Total Invoice</span>
          </div>

          <div className="px-5 py-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-1">Total Price</p>
              <p className="text-2xl font-bold text-slate-900">{money(invoiceTotal, currency)}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-1">Pax Size</p>
              <p className="flex items-center gap-2 text-2xl font-bold text-slate-900">
                <Users className="w-5 h-5 text-slate-400" />
                {invoicePax}
                <span className="text-sm font-medium text-slate-400">pax</span>
              </p>
            </div>
          </div>

          {/* Invoice — shown right after the total */}
          <div className="border-t border-slate-100 px-5 py-5">
            <BookingTotalInvoiceDocument
              booking={booking}
              lines={useLatest ? latest.tripLines : (booking.costing?.lines ?? [])}
              additionalLines={useLatest ? latest.additionalLines : undefined}
              currency={currency}
              logoUrl={invoiceLogo?.logoUrl ? resolveStaticUrl(invoiceLogo.logoUrl) : undefined}
              clientAddress={invoiceAgent?.agencyAddress}
              itinerary={useLatest ? latest.itinerary : null}
              nprPerUsd={latest.nprPerUsd}
              agentNames={latest.agentNames}
              margins={margins}
            />
          </div>
        </div>
      )}

      {/* Payment history */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Payment History</span>
          </div>
          {!readOnly && (
          <Can permission="payments.collect">
            <button
              onClick={() => setShowForm((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-2.5 py-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Payment
            </button>
          </Can>
          )}
        </div>

        {showForm && !readOnly && (
          <Can permission="payments.collect">
            <RecordPaymentForm booking={booking} onSaved={() => setShowForm(false)} />
          </Can>
        )}

        {isLoading ? (
          <div className="px-5 py-8 text-center text-sm text-slate-400">Loading payment history…</div>
        ) : payments.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <CreditCard className="w-8 h-8 text-slate-200 mx-auto mb-2" />
            <p className="text-sm text-slate-400">No payments recorded yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-50">
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    {p.status === 'completed' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{p.paymentNumber}</p>
                    <p className="text-[11px] text-slate-400">
                      {p.paymentMethod} · {new Date(p.paymentDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                      {p.referenceNumber ? ` · Receipt no: ${p.referenceNumber}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-bold text-slate-900">{money(p.amount, p.currency)}</span>
                  {!readOnly && (
                    <Can permission="payments.collect">
                      <button
                        type="button" onClick={() => setToDelete(p)} title="Delete payment" aria-label={`Delete payment ${p.paymentNumber}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </Can>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!toDelete}
        variant="danger"
        title="Delete this payment?"
        description={toDelete ? `${toDelete.paymentNumber}, ${money(toDelete.amount, toDelete.currency)}. This cannot be undone.` : undefined}
        confirmLabel="Delete"
        isLoading={deleting}
        onConfirm={handleDeletePayment}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}