'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Receipt, CreditCard, Plus, CheckCircle2, Clock, LayoutList, Table2 } from 'lucide-react';
import { Booking, bookingApi } from '@/lib/api/bookingApi';
import { paymentsApi } from '@/lib/api/paymentsApi';
import { Can } from '@/components/can';
import { useToast } from '@/hooks/use-toast';
import { BookingInvoiceTableView } from './BookingInvoiceTableView';

const PAYMENT_METHODS = ['Bank Transfer', 'Credit Card', 'Cash', 'Cheque', 'Online Gateway'] as const;

function money(amount: number, currency: string) {
  return `${currency} ${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Invoice tab on the booking detail page — the costing this booking was
 * quoted at (booking.costing, frozen at creation the same way
 * itinerarySnapshot is) plus the running payment history recorded against
 * it. Payments are backed by PaymentsController (payments.view/collect
 * permissions) via paymentsApi (listing — already used by the CRM funnel
 * timeline) and bookingApi.createPayment (recording a new one).
 */
export function BookingInvoicePanel({ booking }: { booking: Booking }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [view, setView] = useState<'short' | 'table'>('short');
  const [showForm, setShowForm] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [referenceNumber, setReferenceNumber] = useState('');
  const [saving, setSaving] = useState(false);

  const queryKey = ['booking-payments', booking.id];
  const { data: payments = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => paymentsApi.list({ bookingId: booking.id }),
    enabled: !!booking.id,
  });

  const lines = booking.costing?.lines ?? [];
  const currency = booking.currency;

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
        currency,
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
      {/* Short / Table view toggle */}
      <div className="flex items-center justify-end">
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium">
          <button
            onClick={() => setView('short')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors ${
              view === 'short' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <LayoutList className="w-3.5 h-3.5" />
            Short View
          </button>
          <button
            onClick={() => setView('table')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors ${
              view === 'table' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Table View
          </button>
        </div>
      </div>

      {view === 'table' ? (
        <BookingInvoiceTableView booking={booking} />
      ) : (
        /* Totals */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
            <Receipt className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Costing Summary</span>
          </div>

          {lines.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-slate-400">No costing lines were captured for this booking.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
                    <th className="px-5 py-2.5 font-medium">Day</th>
                    <th className="px-5 py-2.5 font-medium">Item</th>
                    <th className="px-5 py-2.5 font-medium text-right">Qty</th>
                    <th className="px-5 py-2.5 font-medium text-right">Unit Price</th>
                    <th className="px-5 py-2.5 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i} className="border-b border-slate-50 last:border-0">
                      <td className="px-5 py-2.5 text-slate-400">{l.dayNumber ?? '—'}</td>
                      <td className="px-5 py-2.5 text-slate-700 font-medium">{l.label}</td>
                      <td className="px-5 py-2.5 text-right text-slate-500">{l.quantity}</td>
                      <td className="px-5 py-2.5 text-right text-slate-500">{money(l.unitPrice, l.currency)}</td>
                      <td className="px-5 py-2.5 text-right text-slate-800 font-semibold">{money(l.total, l.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 px-5 py-4 border-t border-slate-100 bg-slate-50">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">Total</p>
              <p className="text-sm font-bold text-slate-900">{money(booking.totalAmount, currency)}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">Paid</p>
              <p className="text-sm font-bold text-emerald-600">{money(booking.paidAmount, currency)}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">Balance Due</p>
              <p className={`text-sm font-bold ${booking.balanceAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {money(booking.balanceAmount, currency)}
              </p>
            </div>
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
          <Can permission="payments.collect">
            <button
              onClick={() => setShowForm((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-2.5 py-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Payment
            </button>
          </Can>
        </div>

        {showForm && (
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="text-[10px] text-slate-400 uppercase tracking-wide">Amount ({currency})</label>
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