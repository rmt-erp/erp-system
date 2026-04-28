'use client';

import React, { useState } from 'react';
import { Plus, X, FileText } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { type S4Permit, type PermitRow, calcPermitTotals, uid } from './ServiceShared';

interface PermitStepProps {
  data:             S4Permit;
  onChange:         (data: S4Permit) => void;
  markupPercentage: number;   // from partner group
  usdRate:          number | null;
}

const EMPTY_ROW = (): PermitRow => ({
  id:               uid(),
  name:             '',
  shortDescription: '',
  basePrice:        0,
  markupPercentage: 0,
  totalNpr:         0,
  totalUsd:         0,
});

export function PermitStep({ data, onChange, markupPercentage, usdRate }: PermitStepProps) {
  const [form, setForm] = useState<Omit<PermitRow, 'id' | 'totalNpr' | 'totalUsd'>>({
    name:             '',
    shortDescription: '',
    basePrice:        0,
    markupPercentage: markupPercentage,
  });

  const updateForm = (key: string, value: any) =>
    setForm(f => ({ ...f, [key]: value }));

  const derived = calcPermitTotals({
    basePrice:        form.basePrice,
    markupPercentage: form.markupPercentage,
    usdRate:          usdRate ?? 0,
  });

  const addRow = () => {
    if (!form.name.trim() || form.basePrice <= 0) return;
    const newRow: PermitRow = {
      id:               uid(),
      ...form,
      name:             form.name.trim(),
      shortDescription: form.shortDescription.trim(),
      ...derived,
    };
    onChange({ rows: [...data.rows, newRow] });
    setForm({ name: '', shortDescription: '', basePrice: 0, markupPercentage: markupPercentage });
  };

  const removeRow = (id: string) =>
    onChange({ rows: data.rows.filter(r => r.id !== id) });

  const inputCls = 'h-9 text-sm border-stone-200 bg-white focus:bg-white';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Permit Pricing</h2>
        <p className="text-sm text-stone-500">
          Add permits with base price and markup. Selling price = base + markup%, converted to USD.
        </p>
      </div>

      {/* ── Add form ── */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
        <p className="text-xs font-bold text-stone-500 uppercase tracking-wider">+ Add Permit Entry</p>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Permit Name <span className="text-red-400">*</span>
            </label>
            <Input
              placeholder="e.g. Sagarmatha National Park Entry"
              value={form.name}
              onChange={e => updateForm('name', e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Short Description
            </label>
            <Input
              placeholder="e.g. Per person, valid for 7 days"
              value={form.shortDescription}
              onChange={e => updateForm('shortDescription', e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Base Price (NPR) <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <Input
                type="number" min={0}
                value={form.basePrice || ''}
                onChange={e => updateForm('basePrice', parseFloat(e.target.value) || 0)}
                className={cn(inputCls, 'pr-14')}
                placeholder="0"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400">NPR</span>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
              Markup % <span className="text-stone-300">(from group)</span>
            </label>
            <div className="relative">
              <Input
                type="number" min={0}
                value={form.markupPercentage || ''}
                onChange={e => updateForm('markupPercentage', parseFloat(e.target.value) || 0)}
                className={cn(inputCls, 'pr-8')}
                placeholder={String(markupPercentage)}
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-stone-400">%</span>
            </div>
          </div>
        </div>

        {/* Live preview */}
        {form.basePrice > 0 && (
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-center">
              <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1">Base</p>
              <p className="text-sm font-bold text-stone-700 tabular-nums">
                NPR {form.basePrice.toLocaleString()}
              </p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-center">
              <p className="text-[9px] font-bold uppercase tracking-widest text-amber-500 mb-1">Total (NPR)</p>
              <p className="text-sm font-bold text-amber-700 tabular-nums">
                NPR {derived.totalNpr.toLocaleString()}
              </p>
              <p className="text-[9px] text-amber-400">+{form.markupPercentage}% markup</p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5 text-center">
              <p className="text-[9px] font-bold uppercase tracking-widest text-emerald-500 mb-1">Selling (USD)</p>
              <p className="text-sm font-bold text-emerald-700 tabular-nums">
                $ {derived.totalUsd.toLocaleString()}
              </p>
              {usdRate && <p className="text-[9px] text-emerald-400">@ {usdRate.toLocaleString()}</p>}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={addRow}
          disabled={!form.name.trim() || form.basePrice <= 0}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Add to Table
        </button>
      </div>

      {/* ── Pricing table ── */}
      {data.rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
          <FileText className="w-8 h-8 text-stone-200 mb-3" />
          <p className="text-xs text-stone-400 font-medium">No permits added yet.</p>
          <p className="text-[10px] text-stone-300 mt-1">Fill in the form above and click "Add to Table".</p>
        </div>
      ) : (
        <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
            <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Permit Rate Table</span>
            <span className="ml-auto text-[10px] font-semibold text-stone-400">
              {data.rows.length} permit{data.rows.length > 1 ? 's' : ''}
              {usdRate && ` · 1 USD = NPR ${usdRate.toLocaleString()}`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-100">
                  <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Name</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Description</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Base (NPR)</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">Markup</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Selling (USD)</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, idx) => (
                  <tr key={row.id} className={cn(
                    'border-b border-stone-50 last:border-0',
                    idx % 2 ? 'bg-stone-50/40' : 'bg-white',
                  )}>
                    <td className="px-4 py-2.5">
                      <span className="text-sm font-semibold text-stone-800">{row.name}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="text-xs text-stone-400 truncate max-w-[160px] block">
                        {row.shortDescription || <span className="text-stone-200">—</span>}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className="text-xs font-semibold text-stone-600 tabular-nums">
                        {row.basePrice.toLocaleString()}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-0.5">
                        {row.markupPercentage}%
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 tabular-nums">
                        $ {row.totalUsd.toLocaleString()}
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <button
                        onClick={() => removeRow(row.id)}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-stone-300 hover:text-red-400 hover:bg-red-50 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}