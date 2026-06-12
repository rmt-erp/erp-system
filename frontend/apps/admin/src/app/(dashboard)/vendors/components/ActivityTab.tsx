'use client';

/**
 * ActivityTab
 * ───────────
 * Detail-page tab for "Activity Supplier" vendors.
 * Displays the saved activity rates table.
 */

import { Activity, DollarSign, Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ActivityVendorRate } from './ActivityStep4';

function fmtDate(d?: string) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtValidity(from?: string, to?: string) {
  if (!from && !to) return '—';
  return `${fmtDate(from)} – ${fmtDate(to)}`;
}

export function ActivityRatesTab({ vendor }: { vendor: any }) {
  const rates: ActivityVendorRate[] = (vendor as any).activityVendorRates ?? [];

  if (rates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-4 border border-dashed border-stone-200 rounded-xl bg-white">
        <div className="w-12 h-12 rounded-xl bg-violet-50 border border-violet-100 flex items-center justify-center">
          <Activity className="w-5 h-5 text-violet-400" />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold text-stone-600">No activity rates yet</p>
          <p className="text-xs text-stone-400 mt-1">Edit this vendor and complete Step 4 to add activity pricing.</p>
        </div>
      </div>
    );
  }

  const totalUsd = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);

  return (
    <div className="space-y-5">
      {/* Summary banner */}
      <div className="flex items-center gap-4 px-4 py-3 bg-violet-50 border border-violet-100 rounded-xl">
        <div className="w-9 h-9 rounded-xl bg-violet-100 border border-violet-200 flex items-center justify-center shrink-0">
          <Activity className="w-4 h-4 text-violet-600" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-violet-900">
            {rates.length} activit{rates.length !== 1 ? 'ies' : 'y'} contracted
          </p>
          <p className="text-xs text-violet-600 mt-0.5">Selling prices include partner group markup</p>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
          <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
          <span className="text-sm font-bold text-emerald-700 tabular-nums">${totalUsd.toLocaleString()}</span>
          <span className="text-[10px] text-emerald-600">total USD</span>
        </div>
      </div>

      {/* Table */}
      <div className="border border-stone-200 rounded-xl overflow-hidden">
        {/* Column headers */}
        <div
          className="grid gap-0 px-4 py-2.5 bg-stone-50 border-b border-stone-100"
          style={{ gridTemplateColumns: '1fr 170px 110px 110px 110px' }}
        >
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Activity</span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-center">Valid From – To</span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Base Price</span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Selling Price</span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">USD</span>
        </div>

        {/* Rows */}
        {rates.map((row, idx) => (
          <div
            key={row._key ?? idx}
            className={cn(
              'grid gap-0 px-4 py-3 items-center',
              idx < rates.length - 1 && 'border-b border-stone-100',
              idx % 2 === 1 && 'bg-stone-50/40',
            )}
            style={{ gridTemplateColumns: '1fr 170px 110px 110px 110px' }}
          >
            {/* Name + markup */}
            <div className="min-w-0 pr-4">
              <p className="text-sm font-medium text-stone-800 truncate">{row.name}</p>
              {row.description && (
                <p className="text-[11px] text-stone-400 mt-0.5 truncate" title={row.description}>{row.description}</p>
              )}
              {row.markup > 0 && (
                <p className="text-[10px] text-stone-400 mt-0.5">+{row.markup}% markup applied</p>
              )}
            </div>

            {/* Validity */}
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 bg-stone-100 border border-stone-200 rounded px-2 py-0.5 font-mono whitespace-nowrap">
                <Calendar className="w-3 h-3" />
                {fmtValidity(row.validFrom, row.validTo)}
              </span>
            </div>

            {/* Base rate */}
            <div className="flex items-center justify-end">
              {row.baseRate > 0 ? (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-stone-50 border border-stone-200 rounded-lg">
                  <span className="text-xs font-semibold text-stone-600 tabular-nums">
                    {row.baseRate.toLocaleString()}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-stone-300">—</span>
              )}
            </div>

            {/* Selling rate */}
            <div className="flex items-center justify-end">
              {(row.sellingRate ?? 0) > 0 ? (
                <div className="flex items-center gap-1 px-2.5 py-1.5 bg-violet-50 border border-violet-200 rounded-lg">
                  <span className="text-sm font-bold text-violet-700 tabular-nums">
                    {(row.sellingRate ?? 0).toLocaleString()}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-stone-300">—</span>
              )}
            </div>

            {/* USD */}
            <div className="flex items-center justify-end">
              {row.totalUsd > 0 ? (
                <div className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <span className="text-[10px] font-semibold text-emerald-500">$</span>
                  <span className="text-sm font-bold text-emerald-700 tabular-nums">
                    {row.totalUsd.toLocaleString()}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-stone-300">—</span>
              )}
            </div>
          </div>
        ))}

        {/* Footer */}
        <div
          className="grid gap-0 px-4 py-2.5 bg-stone-50 border-t border-stone-100"
          style={{ gridTemplateColumns: '1fr 170px 110px 110px 110px' }}
        >
          <span className="text-[10px] font-semibold text-stone-500 uppercase tracking-widest">
            {rates.length} activit{rates.length !== 1 ? 'ies' : 'y'}
          </span>
          <span />
          <span />
          <span />
          <div className="flex items-center justify-end">
            <span className="text-xs font-bold text-emerald-700 tabular-nums">
              ${totalUsd.toLocaleString()} total
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}