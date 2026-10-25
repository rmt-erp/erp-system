'use client';

import Link from 'next/link';
import { AlertTriangle, ExternalLink, Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Can } from '@/components/can';
import { useBookingFinance, usePostBookingPending } from '@/hooks/use-finance';
import {
  JournalStatusBadge,
  SOURCE_LABEL,
  fmtDate,
  fmtMoney,
  humanize,
} from '@/app/(dashboard)/finance/_components/finance-shared';

function Stat({ label, value, hint, currency }: { label: string; value: number; hint: string; currency: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
        <span className="mr-1 text-xs font-normal text-slate-400">{currency}</span>
        {fmtMoney(value)}
      </p>
      <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

/**
 * What the books say about THIS booking: money received, vendor costs booked,
 * what is still owed to vendors, every journal entry written for it, and
 * anything that happened on the booking but has not reached the ledger yet.
 */
export function BookingFinancePanel({ bookingId }: { bookingId: string }) {
  const { data, isLoading, isError, error } = useBookingFinance(bookingId);
  const postPending = usePostBookingPending(bookingId);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-slate-400">
        <Loader2 className="size-4 animate-spin" /> Loading ledger…
      </div>
    );
  }
  if (isError || !data) {
    return (
      <p className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        Could not load the ledger for this booking{error instanceof Error ? `: ${error.message}` : '.'}
      </p>
    );
  }

  const { totals, entries, pending, baseCurrency: cur } = data;
  const pendingCount = pending.payments.length + pending.vendorInvoices.length + pending.revenue.length;

  return (
    <div className="space-y-5">
      {pendingCount > 0 && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <div className="flex gap-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <div className="text-sm text-amber-900">
              <p className="font-medium">
                {pendingCount} item{pendingCount === 1 ? '' : 's'} on this booking not in the ledger yet
              </p>
              <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
                {pending.payments.map((p) => (
                  <li key={p.id}>
                    Payment {p.label} · {p.currency} {fmtMoney(p.amount)}
                  </li>
                ))}
                {pending.vendorInvoices.map((i) => (
                  <li key={i.id}>
                    Vendor invoice {i.label} · {i.currency} {fmtMoney(i.amount)}
                  </li>
                ))}
                {pending.revenue.map((r) => (
                  <li key={r.id}>
                    Revenue for booking {r.label} · {r.currency} {fmtMoney(r.amount)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <Can permission="finance.journal.post">
            <Button size="sm" variant="outline" disabled={postPending.isPending} onClick={() => postPending.mutate()}>
              {postPending.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              Post now
            </Button>
          </Can>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Received" currency={cur} value={totals.cashAndBank} hint="Landed in cash / bank" />
        <Stat label="Customer advances" currency={cur} value={totals.customerAdvances} hint="Held, not yet earned" />
        <Stat label="Customer owes" currency={cur} value={totals.receivable} hint="Receivable after the trip" />
        <Stat label="Revenue" currency={cur} value={totals.revenue} hint="Booked once the trip is over" />
        <Stat label="Vendor costs" currency={cur} value={totals.vendorCosts} hint="From approved invoices" />
        <Stat label="Owed to vendors" currency={cur} value={totals.payableToVendors} hint="Accounts payable" />
        <Stat label="Gross profit" currency={cur} value={totals.grossProfit} hint="Revenue − vendor costs" />
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Margin</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
            {totals.revenue > 0 ? `${((totals.grossProfit / totals.revenue) * 100).toFixed(1)}%` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Of revenue</p>
        </div>
      </div>
      <p className="text-xs text-slate-400">
        All figures in {cur}, from posted journal entries. Revenue and profit appear once the trip has ended; costs
        count only vendor invoices that have been approved so far.
      </p>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-2.5 text-sm font-medium text-slate-700">Journal entries</div>
        {entries.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-400">Nothing has been posted for this booking yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="w-28">Date</TableHead>
                <TableHead className="w-36">Entry</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="w-32">Source</TableHead>
                <TableHead className="w-24">Status</TableHead>
                <TableHead className="w-36 text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="text-sm text-slate-600">{fmtDate(e.entryDate)}</TableCell>
                  <TableCell>
                    <Link
                      href={`/finance/journal/${e.id}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-[#1e3a5f] hover:underline"
                    >
                      {e.entryNumber} <ExternalLink className="size-3 opacity-60" />
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm text-slate-700">{e.description}</TableCell>
                  <TableCell className="text-xs text-slate-500">
                    {e.sourceType && e.source !== 'reversal' ? humanize(e.sourceType) : SOURCE_LABEL[e.source]}
                  </TableCell>
                  <TableCell>
                    <JournalStatusBadge status={e.status} />
                  </TableCell>
                  <TableCell className="text-right text-sm tabular-nums text-slate-800">
                    {e.currency} {fmtMoney(e.totalDebit)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
