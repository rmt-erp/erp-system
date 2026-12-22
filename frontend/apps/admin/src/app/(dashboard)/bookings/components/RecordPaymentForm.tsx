'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Booking, bookingApi } from '@/lib/api/bookingApi';
import { useToast } from '@/hooks/use-toast';
import { useBudgetTotal } from './useBudgetTotal';

const PAYMENT_METHODS = ['Bank Transfer', 'Credit Card', 'Cash', 'Cheque', 'Online Gateway'] as const;
const label = 'text-[10px] text-slate-400 uppercase tracking-wide';
const input = 'mt-1 w-full text-sm rounded-lg border border-slate-200 px-2.5 py-1.5';

/**
 * "Record Payment". Amount and Receipt no start from the booking's budget and can be changed. It is mounted only
 * while the form is open, so the budget is only read then.
 */
export function RecordPaymentForm({ booking, onSaved }: { booking: Booking; onSaved: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { isLoading, receiptNo, budget, nprPerUsd } = useBudgetTotal(booking);
  // null = not typed in yet, so the value from the budget shows.
  const [typedAmount, setAmount] = useState<string | null>(null);
  const [typedReceipt, setReceipt] = useState<string | null>(null);
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  // The budget is in NPR; the payment is in the booking's currency. Other currencies are left to be typed.
  const rate = booking.currency === 'NPR' ? 1 : booking.currency === 'USD' ? nprPerUsd : 0;
  const budgetAmount = !isLoading && budget && rate > 0 ? (budget.totalNpr / rate).toFixed(2) : '';
  const amount = typedAmount ?? budgetAmount;
  const receipt = typedReceipt ?? receiptNo;

  const note = isLoading
    ? 'Reading the budget…'
    : !budget
      ? 'No budget total is available. Enter the amount.'
      : !rate
        ? `The budget is in NPR. Enter the amount in ${booking.currency}.`
        : `${budget.kind === 'final' ? 'Final' : 'Preliminary'} budget total: NPR ${budget.totalNpr.toLocaleString()}${rate === 1 ? '' : `, converted at ${rate} NPR per ${booking.currency}`}.`;

  async function save() {
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      toast({ title: 'Enter a valid amount', variant: 'destructive' });
      return;
    }
    if (!receipt.trim()) {
      toast({ title: 'Enter the receipt no', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      await bookingApi.createPayment({
        bookingId: booking.id,
        // No backend "next payment number" endpoint exists; this only needs to be unique.
        paymentNumber: `PMT-${Date.now().toString(36).toUpperCase()}`,
        amount: amt,
        currency: booking.currency,
        paymentMethod: method,
        paymentDate,
        referenceNumber: receipt.trim(),
      });
      qc.invalidateQueries({ queryKey: ['booking-payments', booking.id] });
      qc.invalidateQueries({ queryKey: ['booking', booking.id] });
      toast({ title: 'Payment recorded' });
      onSaved();
    } catch (e: any) {
      toast({ title: 'Failed to record payment', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="px-5 py-4 border-b border-slate-100 bg-slate-50">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <label className="block">
          <span className={label}>Amount ({booking.currency})</span>
          <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} placeholder="0.00" />
        </label>
        <label className="block">
          <span className={label}>Method</span>
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={label}>Date</span>
          <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={input} />
        </label>
        <label className="block">
          <span className={label}>Receipt No. *</span>
          <input type="text" required value={receipt} onChange={(e) => setReceipt(e.target.value)} className={input} placeholder="Required" />
        </label>
        <button
          type="button" onClick={save} disabled={saving}
          className="text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg px-3 py-1.5 transition-colors"
        >
          {saving ? 'Saving…' : 'Save Payment'}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">{note}</p>
    </div>
  );
}