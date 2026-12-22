'use client';

import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { bookingBudgetApi, type BudgetEditRequest, type LockedBudgetField } from '@/lib/api/bookingBudgetApi';
import { TDS_MODES, type BudgetKind } from '@/lib/booking-budget';
import { useToast } from '@/hooks/use-toast';

export const FIELD_LABEL: Record<LockedBudgetField, string> = {
  quantity: 'Qty', days: 'Days', rate: 'Base rate', tdsMode: 'TDS', tdsRate: 'TDS %',
};
const FIELDS = Object.keys(FIELD_LABEL) as LockedBudgetField[];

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
  bookingId, requestId, field, value, className, onSaved,
}: {
  bookingId: string;
  requestId: string;
  field: LockedBudgetField;
  value: number | string;
  className: string;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const { busy, run } = useAction();
  const changed = draft !== '' && draft !== String(value);
  const save = async () => {
    if (!changed || busy) return;
    const next = field === 'tdsMode' ? draft : Number(draft);
    if (await run(() => bookingBudgetApi.applyEdit(bookingId, requestId, field, next))) onSaved();
  };
  return (
    <div className="space-y-1">
      {field === 'tdsMode' ? (
        <select className={`${className} border-emerald-400`} value={draft} onChange={(e) => setDraft(e.target.value)}>
          {TDS_MODES.map((m) => <option key={m.mode} value={m.mode}>{m.label}</option>)}
        </select>
      ) : (
        <input
          type="number" min={0} className={`${className} border-emerald-400`} value={draft}
          onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }}
        />
      )}
      <button
        type="button" onClick={save} disabled={!changed || busy}
        className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white disabled:opacity-40"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Save
      </button>
    </div>
  );
}

export function EditRequestDialog({
  bookingId, kind, rowKey, rowLabel, beforeSend, onClose, onSent,
}: {
  bookingId: string;
  kind: BudgetKind;
  rowKey: string;
  rowLabel: string;
  beforeSend: () => Promise<void>;
  onClose: () => void;
  onSent: () => void;
}) {
  const [fields, setFields] = useState<LockedBudgetField[]>([]);
  const [note, setNote] = useState('');
  const { busy, run } = useAction();
  const { toast } = useToast();
  const send = async () => {
    const ok = await run(async () => {
      await beforeSend();
      await bookingBudgetApi.requestEdit(bookingId, { kind, rowKey, rowLabel, fields, note });
    });
    if (!ok) return;
    toast({ title: 'Request sent', description: 'Super Admin / Admin have been notified.' });
    onSent();
    onClose();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div role="dialog" aria-modal="true" aria-label="Request update" className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-xl">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Request update</h3>
          <p className="mt-0.5 text-xs text-slate-500">{rowLabel}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {FIELDS.map((f) => (
            <label key={f} className="inline-flex items-center gap-1.5 text-sm text-slate-700">
              <input
                type="checkbox" checked={fields.includes(f)}
                onChange={(e) => setFields((cur) => (e.target.checked ? [...cur, f] : cur.filter((x) => x !== f)))}
              />
              {FIELD_LABEL[f]}
            </label>
          ))}
        </div>
        <textarea
          className="w-full rounded-md border border-slate-300 p-2 text-sm" rows={3} maxLength={500}
          placeholder="Reason (optional)" value={note} onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700">Cancel</button>
          <button type="button" onClick={send} disabled={!fields.length || busy} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">
            {busy ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </div>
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
              <button type="button" disabled={busy} onClick={() => decide(r.id, true)} className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">Approve</button>
              <button type="button" disabled={busy} onClick={() => decide(r.id, false)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40">Reject</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}