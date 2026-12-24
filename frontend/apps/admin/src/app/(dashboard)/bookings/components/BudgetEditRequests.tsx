'use client';

import { useState, type ReactNode } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { bookingBudgetApi, type BudgetEditRequest, type LockedBudgetField, type LockedHeaderField } from '@/lib/api/bookingBudgetApi';
import { useToast } from '@/hooks/use-toast';

// TDS / TDS % are no longer locked; their names stay for requests made before that.
export const FIELD_LABEL: Record<string, string> = {
  quantity: 'Qty', days: 'Days', rate: 'Base rate', tdsMode: 'TDS', tdsRate: 'TDS %',
  company: 'Company', supplierAgency: 'Supplier agency', qtNumber: 'QT reference number', paymentTerms: 'Payment terms',
  roomRequired: 'Room required', porterRequired: 'Porter required', preparedBy: 'Budget prepared by',
  tourLeader: 'Name of the tour leader', ceoLeader: 'CEO / leader / guide', ceoPhone: 'Phone no (CEO / leader / guide)',
  ceoPan: 'PAN no (CEO / leader / guide)', bankDetails: 'Bank details', assistantGuide: 'Assistant guide',
  assistantPhone: 'Phone no (assistant guide)', assistantPan: 'PAN no (assistant guide)',
};

const errorText = (e: any) => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || 'Please try again.';
};

/** Runs one call at a time and shows why it failed. */
function useAction() {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      return true;
    } catch (e) {
      toast({ title: 'Could not complete that', description: errorText(e), variant: 'destructive' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** An unlocked column: type the new value, then save it. Saving locks the column again. */
export function ApprovedInput({
  bookingId, requestId, field, value, per = 1, className, onSaved,
}: {
  bookingId: string;
  requestId: string;
  field: LockedBudgetField;
  value: number | string;
  /** Permit Qty only: the pax size, since the saved quantity is the shown total ÷ pax. */
  per?: number;
  className: string;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const { busy, run } = useAction();
  const changed = draft !== '' && draft !== String(value);
  const save = async () => {
    if (!changed || busy) return;
    const next = Number(draft) / per;
    if (await run(() => bookingBudgetApi.applyEdit(bookingId, requestId, field, next))) onSaved();
  };
  return (
    <div className="space-y-1">
      <input
        type="number" min={0} className={`${className} border-emerald-400`} value={draft}
        onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }}
      />
      <button
        type="button" onClick={save} disabled={!changed || busy}
        className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white disabled:opacity-40"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Save
      </button>
    </div>
  );
}

/** An unlocked top section box: change it, then save it. Saving locks the box again. */
export function ApprovedHeaderField({
  bookingId, requestId, field, value, onSaved, children,
}: {
  bookingId: string;
  requestId: string;
  field: LockedHeaderField;
  value: string;
  onSaved: () => void;
  /** Draws the box (drop-down or text) for the draft value. */
  children: (draft: string, setDraft: (v: string) => void) => ReactNode;
}) {
  const [draft, setDraft] = useState(value);
  const { busy, run } = useAction();
  const save = async () => {
    if (busy) return;
    if (await run(() => bookingBudgetApi.applyEdit(bookingId, requestId, field, draft))) onSaved();
  };
  return (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">{children(draft, setDraft)}</div>
      <button
        type="button" onClick={save} disabled={busy || draft === value}
        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white disabled:opacity-40"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Save
      </button>
    </div>
  );
}

/** Super Admin / Admin: the requests waiting on this budget. */
export function PendingEditRequests({
  bookingId, requests, onDecided,
}: {
  bookingId: string;
  requests: BudgetEditRequest[];
  onDecided: () => void;
}) {
  const { busy, run } = useAction();
  const pending = requests.filter((r) => r.status === 'pending');
  if (!pending.length) return null;
  const decide = async (id: string, approve: boolean) => {
    if (await run(() => bookingBudgetApi.decideEdit(bookingId, id, approve))) onDecided();
  };
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50">
      <h3 className="border-b border-amber-200 px-4 py-2.5 text-sm font-semibold text-slate-900">Update requests ({pending.length})</h3>
      <div className="divide-y divide-amber-200">
        {pending.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="min-w-0 text-xs text-slate-700">
              <div className="font-semibold text-slate-900">{r.rowLabel}</div>
              <div>{r.requestedByName} asks to update <b>{r.fields.map((f) => FIELD_LABEL[f]).join(', ')}</b></div>
              {r.note && <div className="text-slate-500">Reason: {r.note}</div>}
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => decide(r.id, true)} className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">Approve edit</button>
              <button type="button" disabled={busy} onClick={() => decide(r.id, false)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40">Reject</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}