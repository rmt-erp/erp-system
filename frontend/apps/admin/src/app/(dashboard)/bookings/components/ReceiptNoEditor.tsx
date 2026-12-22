'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { bookingBudgetApi } from '@/lib/api/bookingBudgetApi';
import { useToast } from '@/hooks/use-toast';

/** The receipt number box with its own Save button, for Super Admin / Admin. */
export function ReceiptNoEditor({ bookingId, value, className }: { bookingId: string; value: string; className: string }) {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();
  const number = draft.trim();
  const canSave = !saving && !/^0*$/.test(number) && number !== value;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      await bookingBudgetApi.setReceiptNumber(bookingId, number);
      await qc.invalidateQueries({ queryKey: ['booking-budget', bookingId] });
      toast({ title: 'Receipt number saved' });
    } catch (e: any) {
      toast({ title: 'Could not save the receipt number', description: e?.response?.data?.message ?? 'Please try again.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <span className="flex gap-2">
      <input
        className={className} value={draft} maxLength={60} placeholder="Enter receipt number" aria-label="Receipt number"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
      />
      <button
        type="button" onClick={save} disabled={!canSave}
        className="shrink-0 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
    </span>
  );
}