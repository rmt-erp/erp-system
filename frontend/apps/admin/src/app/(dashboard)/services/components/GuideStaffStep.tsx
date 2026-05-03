'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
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

function PricingTable({
  rows, markupPercentage, usdRate,
}: {
  rows: SimpleGuideRow[];
  markupPercentage: number;
  usdRate: number | null;
}) {
  const valid = rows.filter(r => r.roleId && r.paymentPerDay > 0);
  if (!valid.length) return null;

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
        <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">Pricing summary</span>
        {usdRate && (
          <span className="ml-auto text-[10px] text-stone-400 font-mono">
            1 USD = NPR {usdRate.toLocaleString()}
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[440px]">
          <thead>
            <tr className="border-b border-stone-100 bg-white">
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Role</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base / day</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-amber-600 uppercase">With markup</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Total USD</th>
            </tr>
          </thead>
          <tbody>
            {valid.map((row, idx) => {
              const { baseRateWithMarkup, totalUsd } = calcGuideRate({
                paymentPerDay:    row.paymentPerDay,
                numberOfDays:     1,
                markupPercentage,
                usdRate:          usdRate ?? 0,
              });
              return (
                <tr
                  key={row.id}
                  className={cn(
                    'border-b border-stone-50 last:border-0',
                    idx % 2 ? 'bg-stone-50/40' : 'bg-white',
                  )}
                >
                  <td className="px-4 py-3 text-sm font-medium text-stone-800">
                    {row.roleName || <span className="text-stone-300">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-stone-500 tabular-nums font-mono">
                    NPR {row.paymentPerDay.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5 tabular-nums">
                      NPR {Math.round(baseRateWithMarkup).toLocaleString()}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {usdRate ? (
                      <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5 tabular-nums">
                        ${totalUsd.toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-stone-300 text-xs">—</span>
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

function GuideRow({
  row, onChange, onChangeBatch, onRemove, guideRoles,
}: {
  row:           SimpleGuideRow;
  onChange:      (id: string, field: keyof SimpleGuideRow, value: any) => void;
  onChangeBatch: (id: string, fields: Partial<SimpleGuideRow>) => void;
  onRemove:      (id: string) => void;
  guideRoles:    SelectOption[];
}) {
  const inputCls = cn(
    'w-full h-9 text-sm text-stone-800 bg-white border border-stone-200',
    'rounded-lg px-3 transition-colors placeholder:text-stone-300',
    'hover:border-stone-300 focus:border-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-100',
  );

  return (
    <div className="border border-stone-200 rounded-xl bg-white overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100 bg-stone-50/60">
        <span className="text-[10px] font-semibold text-stone-400 uppercase tracking-widest">
          Staff rate
        </span>
        <button
          type="button"
          onClick={() => onRemove(row.id)}
          className="w-6 h-6 rounded-md flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-4 grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
            Role <span className="text-red-400 normal-case font-normal">*</span>
          </label>
          <div className="relative">
            <select
              value={row.roleId}
              onChange={e => {
                const opt = guideRoles.find(r => r.id === e.target.value);
                onChangeBatch(row.id, { roleId: e.target.value, roleName: opt?.name ?? '' });
              }}
              className={cn(inputCls, 'appearance-none pr-8 cursor-pointer')}
            >
              <option value="">Select role…</option>
              {guideRoles.map(r => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
              <svg className="w-3.5 h-3.5 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
            Payment / day (NPR) <span className="text-red-400 normal-case font-normal">*</span>
          </label>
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
  );
}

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

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">Guide / staff pricing</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Add role-based daily rates.
            {markupPercentage > 0 && (
              <span className="ml-1 text-amber-600 font-medium">{markupPercentage}% markup applied from partner group.</span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={addRow}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-stone-900 hover:bg-stone-700 text-white text-xs font-medium rounded-lg transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add rate
        </button>
      </div>

      {/* Markup info */}
      {markupPercentage > 0 && (
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
          <div className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
          <span className="text-xs text-amber-700">
            <span className="font-semibold">{markupPercentage}% markup</span> from partner group — rate with markup = payment/day × {(1 + markupPercentage / 100).toFixed(2)}
          </span>
        </div>
      )}

      {/* Rows */}
      {data.rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 border border-dashed border-stone-200 rounded-xl bg-stone-50/50">
          <div className="w-10 h-10 rounded-xl border border-stone-200 bg-white flex items-center justify-center mb-3">
            <Users className="w-5 h-5 text-stone-400" />
          </div>
          <p className="text-sm font-medium text-stone-600 mb-1">No rates added</p>
          <p className="text-xs text-stone-400 mb-4 text-center max-w-xs">
            Add at least one role-based daily rate to continue.
          </p>
          <button
            type="button"
            onClick={addRow}
            className="flex items-center gap-1.5 px-4 py-2 bg-stone-900 hover:bg-stone-700 text-white text-xs font-medium rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add first rate
          </button>
        </div>
      ) : (
        <div className="space-y-3">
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

      {/* Pricing table */}
      <PricingTable rows={data.rows} markupPercentage={markupPercentage} usdRate={usdRate} />
    </div>
  );
}