'use client';

/**
 * ActivityTab
 * ───────────
 * Detail-page tab for "Activities" vendors — shows the saved activity rates table.
 */

import { Activity, DollarSign } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ActivityVendorRate } from './ActivityStep4';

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

  // Group by groupName for display
  const grouped: Record<string, ActivityVendorRate[]> = {};
  for (const r of rates) {
    if (!grouped[r.groupName]) grouped[r.groupName] = [];
    grouped[r.groupName].push(r);
  }

  const totalUsd = rates.reduce((s, r) => s + r.totalUsd, 0);

  return (
    <div className="space-y-5">
      {/* Summary banner */}
      <div className="flex items-center gap-4 px-4 py-3 bg-violet-50 border border-violet-100 rounded-xl">
        <div className="w-9 h-9 rounded-xl bg-violet-100 border border-violet-200 flex items-center justify-center shrink-0">
          <Activity className="w-4 h-4 text-violet-600" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-violet-900">{rates.length} activity service{rates.length !== 1 ? 's' : ''} contracted</p>
          <p className="text-xs text-violet-600 mt-0.5">{Object.keys(grouped).length} group{Object.keys(grouped).length !== 1 ? 's' : ''}</p>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
          <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
          <span className="text-sm font-bold text-emerald-700 tabular-nums">${totalUsd.toLocaleString()}</span>
          <span className="text-[10px] text-emerald-600">total USD</span>
        </div>
      </div>

      {/* Per-group tables */}
      {Object.entries(grouped).map(([groupName, groupRates]) => (
        <div key={groupName} className="border border-stone-200 rounded-xl overflow-hidden">
          {/* Group header */}
          <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-100">
            <Activity className="w-3.5 h-3.5 text-violet-500" />
            <span className="text-xs font-semibold text-stone-700">{groupName}</span>
            <span className="ml-auto text-[10px] text-stone-400">
              {groupRates.length} service{groupRates.length !== 1 ? 's' : ''}
            </span>
          </div>

          {/* Column headers */}
          <div className="grid grid-cols-[1fr_130px_120px] gap-0 px-4 py-2 bg-white border-b border-stone-100">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Service</span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Base Rate</span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">USD</span>
          </div>

          {/* Rows */}
          {groupRates.map((row, idx) => (
            <div
              key={row.serviceId}
              className={cn(
                'grid grid-cols-[1fr_130px_120px] gap-0 px-4 py-3 items-center',
                idx < groupRates.length - 1 && 'border-b border-stone-100',
                idx % 2 === 1 && 'bg-stone-50/40',
              )}
            >
              <div className="min-w-0 pr-4">
                <p className="text-sm font-medium text-stone-800 truncate">{row.serviceName}</p>
                {row.markup > 0 && (
                  <p className="text-[10px] text-stone-400 mt-0.5">+{row.markup}% markup applied</p>
                )}
              </div>

              {/* Base rate */}
              <div className="flex items-center justify-end gap-1">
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
        </div>
      ))}
    </div>
  );
}