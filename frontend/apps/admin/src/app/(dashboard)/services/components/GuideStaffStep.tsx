'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { calcGuideRate, uid } from './ServiceShared';
import { apiClient } from '@/lib/api/client';

interface SelectOption { id: string; name: string; }

export interface SimpleGuideRow {
  id:            string;
  roleId:        string;
  roleName:      string;
  paymentPerDay: number;
}

function emptyRow(): SimpleGuideRow {
  return { id: uid(), roleId: '', roleName: '', paymentPerDay: 0 };
}

// ── Pricing preview table ─────────────────────────────────────────────────────

function PricingTable({
  rows, markupPercentage, usdRate,
}: {
  rows: SimpleGuideRow[]; markupPercentage: number; usdRate: number | null;
}) {
  const validRows = rows.filter(r => r.roleId && r.paymentPerDay > 0);
  if (validRows.length === 0) return null;

  return (
    <div className="mt-6 border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-orange-50 to-white border-b border-stone-200">
        <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Pricing Summary</span>
        {usdRate && (
          <span className="ml-auto text-[10px] font-semibold text-stone-400">
            1 USD = NPR {usdRate.toLocaleString()}
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[400px]">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-100">
              <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Role</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Base Rate / Day</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">Rate w/ Markup</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Total (USD)</th>
            </tr>
          </thead>
          <tbody>
            {validRows.map((row, idx) => {
              const { baseRateWithMarkup, totalUsd } = calcGuideRate({
                paymentPerDay:    row.paymentPerDay,
                numberOfDays:     1,
                markupPercentage,
                usdRate:          usdRate ?? 0,
              });
              return (
                <tr
                  key={row.id}
                  className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}
                >
                  <td className="px-4 py-2.5 text-sm font-semibold text-stone-800">
                    {row.roleName || <span className="text-stone-300">—</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs text-stone-600 tabular-nums">
                    NPR {row.paymentPerDay.toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 tabular-nums">
                      NPR {Math.round(baseRateWithMarkup).toLocaleString()}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {usdRate ? (
                      <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 tabular-nums">
                        $ {totalUsd.toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-xs text-stone-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Individual row ────────────────────────────────────────────────────────────

function GuideRow({
  row, onChange, onChangeBatch, onRemove, guideRoles,
}: {
  row:           SimpleGuideRow;
  onChange:      (id: string, field: keyof SimpleGuideRow, value: any) => void;
  onChangeBatch: (id: string, fields: Partial<SimpleGuideRow>) => void;
  onRemove:      (id: string) => void;
  guideRoles:    SelectOption[];
}) {
  const inputCls  = 'w-full text-sm font-medium text-stone-800 placeholder:text-stone-300 placeholder:font-normal bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 rounded-lg px-3 py-2 transition-all';
  const selectCls = 'w-full text-sm text-stone-800 bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 rounded-lg px-3 py-2 transition-all appearance-none';
  const labelCls  = 'text-[10px] font-bold text-stone-400 uppercase tracking-widest block mb-1';

  const chevronSvg = (
    <div className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
      <svg className="w-3.5 h-3.5 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    </div>
  );

  return (
    <div className="border border-stone-200 rounded-xl bg-white overflow-hidden shadow-sm hover:border-stone-300 transition-all">
      <div className="h-1 w-full bg-gradient-to-r from-orange-400 to-amber-400" />
      <div className="p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">Guide / Staff Rate</span>
          <button
            type="button"
            onClick={() => onRemove(row.id)}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-all"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Role + Payment — 2 columns only */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Role in RMT *</label>
            <div className="relative">
              <select
                value={row.roleId}
                onChange={e => {
                  const opt = guideRoles.find(r => r.id === e.target.value);
                  onChangeBatch(row.id, { roleId: e.target.value, roleName: opt?.name ?? '' });
                }}
                className={selectCls}
              >
                <option value="">— Select role —</option>
                {guideRoles.map(r => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
              {chevronSvg}
            </div>
          </div>

          <div>
            <label className={labelCls}>Payment / Day (NPR) *</label>
            <input
              type="number"
              min={0}
              value={row.paymentPerDay === 0 ? '' : row.paymentPerDay}
              onChange={e => onChange(row.id, 'paymentPerDay', e.target.value === '' ? 0 : +e.target.value)}
              placeholder="e.g. 3500"
              className={cn(inputCls, 'tabular-nums')}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export interface SimpleS4GuideStaff {
  rows: SimpleGuideRow[];
}

export const EMPTY_SIMPLE_GUIDE_STAFF: SimpleS4GuideStaff = { rows: [] };

export function GuideStaffStep({
  data, onChange, markupPercentage, usdRate,
}: {
  data:             SimpleS4GuideStaff;
  onChange:         (next: SimpleS4GuideStaff) => void;
  markupPercentage: number;
  usdRate:          number | null;
}) {
  const [guideRoles, setGuideRoles] = useState<SelectOption[]>([]);

  useEffect(() => {
    apiClient
      .get<SelectOption[]>('/inventory/guide-roles')
      .then(r => setGuideRoles(r.data ?? []))
      .catch(() => {});
  }, []);

  const addRow    = () => onChange({ ...data, rows: [...data.rows, emptyRow()] });
  const removeRow = (id: string) => onChange({ ...data, rows: data.rows.filter(r => r.id !== id) });

  const updateRow = (id: string, field: keyof SimpleGuideRow, value: any) =>
    onChange({ ...data, rows: data.rows.map(r => r.id === id ? { ...r, [field]: value } : r) });

  const updateRowBatch = (id: string, fields: Partial<SimpleGuideRow>) =>
    onChange({ ...data, rows: data.rows.map(r => r.id === id ? { ...r, ...fields } : r) });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-bold text-stone-900">Guide / Staff Pricing</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Add role-based rates. Rate = Payment/Day × (1 + {markupPercentage}% markup).
          </p>
        </div>
        <button
          type="button"
          onClick={addRow}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Add Rate
        </button>
      </div>

      {markupPercentage > 0 && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-700 font-medium">
          <span className="font-bold">Markup: {markupPercentage}%</span>
          <span className="text-amber-500">·</span>
          <span>Applied from partner group · Rate with markup = Payment/Day + {markupPercentage}%</span>
        </div>
      )}

      {data.rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
          <div className="text-4xl mb-3">🧭</div>
          <p className="text-sm font-semibold text-stone-500 mb-1">No rates added yet</p>
          <p className="text-xs text-stone-400 mb-4">Add at least one role-based rate</p>
          <button
            type="button"
            onClick={addRow}
            className="flex items-center gap-1.5 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add First Rate
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {data.rows.map(row => (
            <GuideRow
              key={row.id}
              row={row}
              onChange={updateRow}
              onChangeBatch={updateRowBatch}
              onRemove={removeRow}
              guideRoles={guideRoles}
            />
          ))}
        </div>
      )}

      <PricingTable rows={data.rows} markupPercentage={markupPercentage} usdRate={usdRate} />
    </div>
  );
}