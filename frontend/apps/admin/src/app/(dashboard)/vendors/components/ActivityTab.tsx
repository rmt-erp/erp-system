'use client';

/**
 * ActivityTab
 * ───────────
 * Detail-page tab for "Activity Supplier" vendors.
 * Displays the saved activity rates table.
 */

import { Activity, DollarSign, Calendar, Package, Clock, Check, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ActivityVendorRate } from './ActivityStep4';
import { EmptyState, NetCell } from './vendorDetail/Shared';
import { PriceCell, calcFIT } from './vendorShared';
import { useIsSales } from '@/hooks/use-is-sales';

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
  const isSales = useIsSales();   // Sales dept: no Base Price column, no markup %
  const rates: ActivityVendorRate[] = (vendor as any).activityVendorRates ?? [];
  const gridCols = isSales ? '1fr 170px 110px 110px' : '1fr 170px 110px 110px 110px';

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
          {!isSales && (
            <p className="text-xs text-violet-600 mt-0.5">Selling prices include partner group markup</p>
          )}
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
          style={{ gridTemplateColumns: gridCols }}
        >
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Activity</span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-center">Valid From – To</span>
          {!isSales && (
            <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Base Price</span>
          )}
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
            style={{ gridTemplateColumns: gridCols }}
          >
            {/* Name + markup */}
            <div className="min-w-0 pr-4">
              <p className="text-sm font-medium text-stone-800 truncate">{row.name}</p>
              {row.description && (
                <p className="text-[11px] text-stone-400 mt-0.5 truncate" title={row.description}>{row.description}</p>
              )}
              {!isSales && row.markup > 0 && (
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

            {/* Base rate — hidden for Sales */}
            {!isSales && (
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
            )}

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
          style={{ gridTemplateColumns: gridCols }}
        >
          <span className="text-[10px] font-semibold text-stone-500 uppercase tracking-widest">
            {rates.length} activit{rates.length !== 1 ? 'ies' : 'y'}
          </span>
          <span />
          <span />
          {!isSales && <span />}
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

// ── Packages Tab (Activity Supplier) ───────────────────────────────────────────
// Mirrors the hotel Packages tab, but with ONE selling price (nett + partner-group markup)
// plus the USD-converted value, instead of FIT / GIT.
export function ActivityPackagesTab({
  vendor, markupPct, toUsd, currency,
}: {
  vendor: any; markupPct: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const isSales = useIsSales();   // Sales dept: no Net column, no markup %
  const pkgs = ((vendor.additionalProducts ?? []) as any[]).filter((p: any) => p.unit === '__package__');

  if (pkgs.length === 0) {
    return <EmptyState icon={<Package className="w-8 h-8" />} text="No packages configured." />;
  }

  function getPkgValidityStatus(validUntil: string | null | undefined): 'expired' | 'expiring-soon' | 'valid' | 'no-date' {
    if (!validUntil) return 'no-date';
    const end = new Date(validUntil);
    const now = new Date();
    if (isNaN(end.getTime())) return 'no-date';
    if (end < now) return 'expired';
    if (end.getTime() - now.getTime() <= 14 * 24 * 60 * 60 * 1000) return 'expiring-soon';
    return 'valid';
  }

  function fmtValidityDate(d: string | null | undefined) {
    if (!d) return '—';
    try {
      return new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch { return d; }
  }

  const expiredPkgs      = pkgs.filter((p: any) => getPkgValidityStatus(p.validUntil) === 'expired');
  const expiringSoonPkgs = pkgs.filter((p: any) => getPkgValidityStatus(p.validUntil) === 'expiring-soon');

  return (
    <div className="space-y-5">
      {expiredPkgs.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-red-50 border border-red-200 rounded-xl">
          <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-red-700 mb-1">
              {expiredPkgs.length === 1 ? '1 package has expired' : `${expiredPkgs.length} packages have expired`}
            </p>
            <p className="text-[11px] text-red-500 leading-relaxed">
              The following package{expiredPkgs.length !== 1 ? 's are' : ' is'} past their validity date and{' '}
              <span className="font-semibold">should not be used for new bookings</span> until updated:{' '}
              <span className="font-mono font-semibold">{expiredPkgs.map((p: any) => p.name || 'Unnamed').join(', ')}</span>
            </p>
          </div>
        </div>
      )}

      {expiringSoonPkgs.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-amber-700 mb-1">
              {expiringSoonPkgs.length === 1 ? '1 package expires within 14 days' : `${expiringSoonPkgs.length} packages expire within 14 days`}
            </p>
            <p className="text-[11px] text-amber-600 leading-relaxed">
              <span className="font-mono font-semibold">{expiringSoonPkgs.map((p: any) => p.name || 'Unnamed').join(', ')}</span>
              {' — '}consider updating these packages before they lapse.
            </p>
          </div>
        </div>
      )}

      {pkgs.map((pkg: any, pIdx: number) => {
        const validityStatus = getPkgValidityStatus(pkg.validUntil);
        const isExpired      = validityStatus === 'expired';
        const isExpiringSoon = validityStatus === 'expiring-soon';
        const hasDate        = pkg.validFrom || pkg.validUntil;

        return (
          <div
            key={pIdx}
            className={cn(
              'border rounded-xl overflow-hidden bg-white',
              isExpired ? 'border-red-200' : isExpiringSoon ? 'border-amber-200' : 'border-slate-200',
            )}
          >
            {/* Header */}
            <div className={cn(
              'flex flex-wrap items-center gap-2.5 px-5 py-3.5 border-b',
              isExpired ? 'bg-red-50 border-red-100' : isExpiringSoon ? 'bg-amber-50 border-amber-100' : 'bg-slate-50 border-slate-200',
            )}>
              <Package className={cn('w-4 h-4 shrink-0', isExpired ? 'text-red-400' : 'text-slate-400')} />
              <span className={cn('text-sm font-semibold flex-1', isExpired ? 'text-red-800' : 'text-slate-800')}>
                {pkg.name}
              </span>

              {hasDate && (
                <span className={cn(
                  'inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded border',
                  isExpired ? 'bg-red-100 border-red-200 text-red-700'
                    : isExpiringSoon ? 'bg-amber-100 border-amber-200 text-amber-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700',
                )}>
                  <Calendar className="w-2.5 h-2.5" />
                  {pkg.validFrom && pkg.validUntil
                    ? `${fmtValidityDate(pkg.validFrom)} → ${fmtValidityDate(pkg.validUntil)}`
                    : pkg.validFrom
                    ? `From ${fmtValidityDate(pkg.validFrom)}`
                    : isExpired
                    ? `Expired ${fmtValidityDate(pkg.validUntil)}`
                    : `Until ${fmtValidityDate(pkg.validUntil)}`}
                </span>
              )}

              {isExpired && (
                <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
                  <AlertTriangle className="w-2.5 h-2.5" />Expired
                </span>
              )}
              {isExpiringSoon && (
                <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
                  <Clock className="w-2.5 h-2.5" />Expiring soon
                </span>
              )}

              {pkg.duration && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                  {pkg.duration}
                </span>
              )}
              <span className="text-[10px] text-slate-400">{(pkg.days ?? []).length} days</span>
            </div>

            {pkg.description && (
              <p className="px-5 py-3 text-xs text-slate-500 border-b border-slate-100">{pkg.description}</p>
            )}

            {/* Pricing table — single selling price + USD */}
            {Array.isArray(pkg.pricing) && pkg.pricing.length > 0 && (
              <div className={cn('px-5 py-4 border-b border-slate-100', isExpired && 'opacity-60')}>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[360px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Basis</th>
                        {!isSales && (
                          <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Net ({currency})</th>
                        )}
                        <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-violet-600 uppercase text-center">
                          Selling{!isSales && markupPct > 0 ? ` (+${markupPct}%)` : ''}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pkg.pricing.map((row: any, idx: number) => {
                        const nett    = Number(row.nett ?? 0);
                        const selling = Number(row.fit ?? 0) || (nett ? calcFIT(nett, markupPct) : 0);
                        return (
                          <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40')}>
                            <td className={cn('px-4 py-2.5 font-medium', isExpired ? 'text-red-400 line-through' : 'text-slate-700')}>{row.label || '—'}</td>
                            {!isSales && (
                              <td className="px-2 py-1.5 min-w-[80px]"><NetCell value={nett || null} currency={currency} /></td>
                            )}
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <PriceCell amount={selling} currency={currency} toUsd={toUsd} colorCls="text-violet-700" borderCls="border-violet-200" bgCls="bg-violet-50" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Inclusions */}
            {Array.isArray(pkg.inclusions) && pkg.inclusions.length > 0 && (
              <div className="px-5 py-4 border-b border-slate-100">
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-3">What's Included</p>
                <div className="flex flex-wrap gap-1.5">
                  {pkg.inclusions.map((inc: string, idx: number) => (
                    <span key={idx} className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-700">
                      <Check className="w-3 h-3" />{inc}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Itinerary */}
            <div className="divide-y divide-slate-100">
              {(pkg.days ?? []).map((day: any, dIdx: number) => (
                <div key={dIdx} className="px-5 py-4">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-semibold shrink-0">
                      {day.dayNumber}
                    </div>
                    <span className="text-sm font-medium text-slate-800">{day.title || `Day ${day.dayNumber}`}</span>
                  </div>
                  <ul className="ml-10 space-y-1.5">
                    {(day.activities ?? []).filter(Boolean).map((act: string, aIdx: number) => (
                      <li key={aIdx} className="flex items-start gap-2 text-sm text-slate-600">
                        <span className="text-slate-300 font-bold mt-0.5 shrink-0">·</span>
                        <span>{act}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}