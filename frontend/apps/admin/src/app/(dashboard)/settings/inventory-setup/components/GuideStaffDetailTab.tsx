'use client';

// ── TAB: Guide / Staff rates (simplified table) ───────────────────────────────
// Replace the GuideStaffTab in service-detail page with this component

import { Users } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface GuideStaffRateRecord {
  guideName:          string;
  roleId?:            string | null;
  roleName?:          string | null;
  paymentPerDay:      number;
  numberOGuideDays:       number;
  markupPercentage:   number;
  baseRateWithMarkup: number;
  totalNpr:           number;
  totalUsd:           number;
  guideLicenseUrl?:   string | null;
}

export function GuideStaffTab({
  rates,
  usdRate,
}: {
  rates:   GuideStaffRateRecord[];
  usdRate: number | null;
}) {
  if (!rates || rates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
        <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center mb-4">
          <Users className="w-6 h-6 text-orange-300" />
        </div>
        <p className="text-sm font-semibold text-stone-500 mb-1">No guide / staff rates configured</p>
        <p className="text-xs text-stone-400">Edit this service to add guide pricing.</p>
      </div>
    );
  }

  const totalNpr = rates.reduce((s, r) => s + (r.totalNpr ?? 0), 0);
  const totalUsd = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);

  return (
    <div className="space-y-4">
      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-stone-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Total Roles</p>
          <p className="text-3xl font-bold text-stone-900 tabular-nums">{rates.length}</p>
          <p className="text-[10px] text-stone-400">rate entries</p>
        </div>
        <div className="bg-gradient-to-br from-orange-50 to-amber-50 border border-orange-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-orange-400">Total (NPR)</p>
          <p className="text-3xl font-bold text-orange-700 tabular-nums">
            {Math.round(totalNpr).toLocaleString()}
          </p>
          <p className="text-[10px] text-orange-400">Nepali Rupees</p>
        </div>
        <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-500">Total (USD)</p>
          <p className="text-3xl font-bold text-emerald-700 tabular-nums">
            $ {totalUsd.toLocaleString()}
          </p>
          {usdRate && <p className="text-[10px] text-emerald-400">@ NPR {usdRate.toLocaleString()} / USD</p>}
        </div>
      </div>

      {/* Table */}
      <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Rate Table</span>
          {usdRate && (
            <span className="ml-auto text-[10px] font-semibold text-stone-400">
              1 USD = NPR {usdRate.toLocaleString()}
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[420px]">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-100">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Role</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Base Rate / Day</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">w/ Markup</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Markup %</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Total (USD)</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((row, idx) => {
                const displayRole = row.roleName || row.guideName || '—';
                return (
                  <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                    <td className="px-4 py-3 text-sm font-semibold text-stone-800">{displayRole}</td>
                    <td className="px-3 py-3 text-right text-xs text-stone-600 tabular-nums">
                      NPR {Number(row.paymentPerDay).toLocaleString()}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 tabular-nums">
                        NPR {Math.round(row.baseRateWithMarkup ?? 0).toLocaleString()}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right text-xs text-stone-500 tabular-nums">
                      {row.markupPercentage ?? 0}%
                    </td>
                    <td className="px-3 py-3 text-right">
                      {usdRate ? (
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 tabular-nums">
                          $ {(row.totalUsd ?? 0).toLocaleString()}
                        </span>
                      ) : <span className="text-xs text-stone-400">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer totals */}
        {rates.length > 1 && (
          <div className="flex items-center justify-between px-5 py-3.5 bg-stone-900">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Grand Total · {rates.length} rates
            </span>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-[10px] text-stone-400 font-medium">NPR</p>
                <p className="text-sm font-bold tabular-nums text-orange-300">
                  {Math.round(totalNpr).toLocaleString()}
                </p>
              </div>
              <div className="w-px h-8 bg-stone-700" />
              <div className="text-right">
                <p className="text-[10px] text-stone-400 font-medium">USD</p>
                <p className="text-sm font-bold tabular-nums text-emerald-300">
                  $ {totalUsd.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}