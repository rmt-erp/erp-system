'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { accountsCommentApi, accountsDashboardApi, type AccountsBudgetRow, type AccountsBudgetStatus } from '@/lib/api/accountsDashboardApi';
import type { BudgetExcelModel } from '@/lib/export/BookingBudgetExcel';
import { canViewAccountsDashboard } from '@/lib/route-permissions';
import { useAuthStore } from '@/store/auth.store';
import { BudgetCommentApiContext } from '../bookings/components/BudgetComments';
import { BudgetPreview } from '../bookings/components/BudgetPreview';

// Same labels and colours as the Guide Planning sheet's Budget Status.
const STATUS: Record<AccountsBudgetStatus, { label: string; bg: string; color: string }> = {
  prepared: { label: 'Prepared', bg: '#DBEAFE', color: '#1E40AF' },
  approval_request: { label: 'Approval Request', bg: '#FEF3C7', color: '#92400E' },
  approved: { label: 'Approved', bg: '#D1FAE5', color: '#065F46' },
  denied: { label: 'Denied', bg: '#FFE4E6', color: '#9F1239' },
};
const KIND = { preliminary: 'Preliminary', final: 'Final' } as const;
const when = (v: string | null) => (v ? new Date(v).toLocaleString() : '—');
const field = 'rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700';

function Preview({ row }: { row: AccountsBudgetRow }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['accounts-budget', row.bookingId],
    queryFn: () => accountsDashboardApi.budget(row.bookingId),
  });
  if (isLoading) return <p className="p-6 text-sm text-slate-500">Loading the budget…</p>;
  if (isError || !data) return <p className="p-6 text-sm text-rose-700">Could not load this budget.</p>;
  const review = row.kind === 'preliminary' ? data.prelimReview : null;
  // An approved preliminary budget shows the approved document.
  const model = (review?.status === 'approved' && review.model) || (data[row.kind]?.model as BudgetExcelModel | undefined);
  if (!model) {
    return (
      <p className="p-6 text-sm text-slate-600">
        This budget was saved without a preview. Open it once on the booking’s budget page and save it to create one.
      </p>
    );
  }
  return (
    <BudgetCommentApiContext.Provider value={accountsCommentApi}>
      <BudgetPreview bookingId={row.bookingId} model={model} downloading={false} />
    </BudgetCommentApiContext.Provider>
  );
}

export default function AccountsDashboardPage() {
  const hydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  const allowed = hydrated && canViewAccountsDashboard(user?.roles, user?.department);
  const [kind, setKind] = useState<'all' | AccountsBudgetRow['kind']>('all');
  const [status, setStatus] = useState<'all' | AccountsBudgetStatus>('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<AccountsBudgetRow | null>(null);
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ['accounts-dashboard'],
    queryFn: accountsDashboardApi.list,
    enabled: allowed,
    refetchInterval: 60_000,
  });

  if (!hydrated) return <p className="p-6 text-sm text-slate-500">Loading…</p>;
  if (!allowed) return <p className="p-6 text-sm text-slate-600">Only the Accounts department or an admin can open this page.</p>;

  const q = search.trim().toLowerCase();
  const rows = data.filter(
    (r) =>
      (kind === 'all' || r.kind === kind) &&
      (status === 'all' || r.status === status) &&
      (!q || [r.bookingNumber, r.bookingFileName, r.agencyName, r.createdBy, r.approvedBy].some((v) => v?.toLowerCase().includes(q))),
  );

  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="text-lg font-semibold text-slate-900">Accounts dashboard</h1>

      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'preliminary', 'final'] as const).map((k) => (
          <button
            key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
            className={kind === k ? 'rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white' : field}
          >
            {k === 'all' ? 'All budgets' : KIND[k]} ({k === 'all' ? data.length : data.filter((r) => r.kind === k).length})
          </button>
        ))}
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={field} aria-label="Budget status">
          <option value="all">All statuses</option>
          {Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
        </select>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ref, agency, person…" className={`${field} min-w-56`} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[900px] text-left text-sm text-slate-700">
          <thead className="bg-slate-100 text-xs uppercase text-slate-500">
            <tr>
              {['Booking', 'Agency', 'Budget', 'Created on', 'Created by', 'Approved by', 'Budget status'].map((h) => (
                <th key={h} className="px-3 py-2 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.bookingId}-${r.kind}`} onClick={() => setOpen(r)} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-2">
                  <button type="button" className="font-medium text-blue-700 hover:underline">{r.bookingNumber || 'No ref'}</button>
                  <div className="text-xs text-slate-500">{r.bookingFileName}</div>
                </td>
                <td className="px-3 py-2">{r.agencyName || '—'}</td>
                <td className="px-3 py-2">{KIND[r.kind]}</td>
                <td className="px-3 py-2">
                  {when(r.createdAt ?? r.savedAt)}
                  {!r.createdAt && r.savedAt && <div className="text-xs text-slate-400">last saved</div>}
                </td>
                <td className="px-3 py-2">{r.createdBy || '—'}</td>
                <td className="px-3 py-2">
                  {r.approvedBy || '—'}
                  {r.approvedAt && <div className="text-xs text-slate-400">{r.kind === 'final' ? 'preliminary, ' : ''}{when(r.approvedAt)}</div>}
                </td>
                <td className="px-3 py-2">
                  <span className="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: STATUS[r.status].bg, color: STATUS[r.status].color }}>
                    {STATUS[r.status].label}
                  </span>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">
                {isLoading ? 'Loading budgets…' : isError ? 'Could not load the budgets.' : 'No budgets found.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={!!open} onOpenChange={(v: boolean) => !v && setOpen(null)}>
        <DialogContent className="max-h-[92vh] w-[96vw] max-w-[96vw] overflow-y-auto sm:max-w-[96vw]">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>{KIND[open.kind]} budget — {open.bookingNumber || open.bookingFileName}</DialogTitle>
              </DialogHeader>
              <div className="min-w-0"><Preview row={open} /></div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
