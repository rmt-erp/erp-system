'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Receipt, CreditCard, Plus, CheckCircle2, Clock, Package, Table2, Users } from 'lucide-react';
import { Booking, bookingApi } from '@/lib/api/bookingApi';
import { paymentsApi } from '@/lib/api/paymentsApi';
import { resolveStaticUrl } from '@/lib/api/companyApi';
import { Can } from '@/components/can';
import { useToast } from '@/hooks/use-toast';
import { BookingInvoiceTableView } from './BookingInvoiceTableView';
import { InvoiceMarginsCard, useInvoiceMargins } from './InvoiceMarginCard';
import { BookingTotalInvoiceDocument } from './BookingTotalInvoiceDocument';
import { inventoryApi } from '@/lib/api/vendorApi';
import { useBookingLatestPricing } from './useBookingLatestPricing';

const PAYMENT_METHODS = ['Bank Transfer', 'Credit Card', 'Cash', 'Cheque', 'Online Gateway'] as const;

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
 * timeline) and bookingApi.createPayment (recording a new one).
 */
export function BookingInvoicePanel({ booking, readOnly = false }: { booking: Booking; readOnly?: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [view, setView] = useState<'package' | 'breakdown'>('package');
  const [showForm, setShowForm] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [referenceNumber, setReferenceNumber] = useState('');
  const [saving, setSaving] = useState(false);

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

  async function handleRecordPayment() {
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      toast({ title: 'Enter a valid amount', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      await bookingApi.createPayment({
        bookingId: booking.id,
        // No backend "next payment number" endpoint exists (unlike booking
        // ref numbers) — a client-generated, sufficiently unique number is
        // fine here since BookingPayment.paymentNumber only needs to be
        // unique, not sequential/human-picked.
        paymentNumber: `PMT-${Date.now().toString(36).toUpperCase()}`,
        amount: amt,
        currency: booking.currency,
        paymentMethod: method,
        paymentDate,
        referenceNumber: referenceNumber.trim() || undefined,
      });
      setAmount('');
      setReferenceNumber('');
      setShowForm(false);
      qc.invalidateQueries({ queryKey });
      // Balance/paidAmount on the booking itself are recalculated server-side
      // when a payment is recorded — refresh the booking so the header stat
      // cards and status badge (draft → partially_paid → fully_paid) reflect it.
      qc.invalidateQueries({ queryKey: ['booking', booking.id] });
      toast({ title: 'Payment recorded' });
    } catch (e: any) {
      toast({ title: 'Failed to record payment', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Total Invoice / Product Wise Invoice toggle */}
      <div className="flex items-center justify-end">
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
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="text-[10px] text-slate-400 uppercase tracking-wide">Amount ({booking.currency})</label>
              <input
                type="number" min="0" step="0.01" value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full text-sm rounded-lg border border-slate-200 px-2.5 py-1.5"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 uppercase tracking-wide">Method</label>
              <select
                value={method} onChange={(e) => setMethod(e.target.value)}
                className="mt-1 w-full text-sm rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 uppercase tracking-wide">Date</label>
              <input
                type="date" value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="mt-1 w-full text-sm rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 uppercase tracking-wide">Reference No.</label>
              <input
                type="text" value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                className="mt-1 w-full text-sm rounded-lg border border-slate-200 px-2.5 py-1.5"
                placeholder="Optional"
              />
            </div>
            <button
              onClick={handleRecordPayment}
              disabled={saving}
              className="text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg px-3 py-1.5 transition-colors"
            >
              {saving ? 'Saving…' : 'Save Payment'}
            </button>
          </div>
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
                      {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold text-slate-900 shrink-0">{money(p.amount, p.currency)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}