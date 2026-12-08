'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Pencil, Trash2, AlertCircle,
  BarChart2, Plane, Truck, Users, FileText, Loader2, History,
  AlertTriangle, Clock, Activity,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  serviceApi,
  serviceInventoryApi,
  servicePartnerGroupApi,
  type Service,
  type GuideStaffRateRecord,
  type PermitRateRecord,
} from '@/lib/api/serviceApi';
import { TransportPricingTab } from './components/TransportPricingTab';
import type { AirlineV2 } from './components/Servicesharedairlinev2';
import { AirlineV2RatesTab } from './components/Airlinev2ratestab';
import { ServiceHistoryTab } from './components/ServiceHistoryTab';
import { ActivitiesTab } from './components/ActivitiesTab';
import { fmtDateDisplay, getValidityStatus } from './components/ServiceShared';
import { ServiceAgentTab } from './components/ServiceAgentTab';
import { Can } from '@/components/can';
import { usePermission } from '@/hooks/use-permission';
import { useIsSales } from '@/hooks/use-is-sales';
import { useAuthStore } from '@/store/auth.store';

interface PartnerGroup {
  id:               string;
  name:             string;
  color:            string | null;
  fitMargin:        number;
  gitMargin:        number;
  commissionMargin: number;
  baseCommPct:      number;
  markupPercentage: number;
  partnerType:      string | null;
  code:             string | null;
  serviceType?:     string | null;
  /** Permit-specific: price is already in USD, no NPR→USD conversion */
  isUsd?:           boolean | null;
}

function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return d; }
}

const CAT_BADGE: Record<string, string> = {
  Transport:       'bg-teal-50 text-teal-700 border-teal-200',
  Airline:         'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Guide / Staff': 'bg-amber-50 text-amber-700 border-amber-200',
  Permit:          'bg-rose-50 text-rose-700 border-rose-200',
  Activities:      'bg-violet-50 text-violet-700 border-violet-200',
};

const CAT_ICON: Record<string, React.ElementType> = {
  Transport:       Truck,
  Airline:         Plane,
  'Guide / Staff': Users,
  Permit:          FileText,
  Activities:      Activity,
};

const CAT_ICON_COLOR: Record<string, string> = {
  Transport:       'text-teal-600',
  Airline:         'text-indigo-600',
  'Guide / Staff': 'text-amber-600',
  Permit:          'text-rose-600',
  Activities:      'text-violet-600',
};

function LoadingSkeleton() {
  return (
    <div className="flex flex-col h-full animate-pulse">
      <div className="h-[120px] bg-white border-b border-stone-100 shrink-0" />
      <div className="flex-1 p-6 space-y-4">
        {[80, 140, 200].map((h, i) => (
          <div key={i} className="rounded-xl bg-stone-100" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-stone-100 last:border-0">
      <span className="text-xs text-stone-400">{label}</span>
      <span className="text-xs text-stone-700 font-medium">{value}</span>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">{label}</p>
      <p className="text-2xl font-semibold text-stone-900 tabular-nums">{value}</p>
      {sub && <p className="text-[10px] text-stone-400 mt-0.5">{sub}</p>}
    </div>
  );
}

function GuideStaffTab({ rates, usdRate, vatRate }: { rates: GuideStaffRateRecord[]; usdRate: number | null; vatRate: number | null }) {
  // Sales dept: no Base / day, Markup, Rate w/ markup or VAT columns
  const isSales = useIsSales();
  if (!rates || rates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <div className="w-10 h-10 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-3">
          <Users className="w-5 h-5 text-stone-300" />
        </div>
        <p className="text-sm font-medium text-stone-500">No guide / staff rates configured</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to add pricing.</p>
      </div>
    );
  }

  // Rows saved before VAT support carry no vatRateSnapshot/vatAmount — fall
  // back to the current Financial Policy VAT rate so they display correctly
  // too, without needing any data migration. Rows saved after this change
  // already have an accurate snapshot, which we use as-is.
  const enriched = rates.map(r => {
    const baseRateWithMarkup = (r as any).baseRateWithMarkup ?? 0;
    const effectiveVatPct    = (r as any).vatRateSnapshot ?? vatRate ?? 13;
    const vatAmount          = (r as any).vatAmount ?? (baseRateWithMarkup * effectiveVatPct / 100);
    const totalNprWithVat    = baseRateWithMarkup + vatAmount;
    const totalUsdWithVat    = usdRate && usdRate > 0 ? Math.ceil(totalNprWithVat / usdRate) : (r.totalUsd ?? 0);
    return {
      ...r,
      validityStatus: getValidityStatus((r as any).validUntil),
      effectiveVatPct,
      vatAmount,
      totalNprWithVat,
      totalUsdWithVat,
    };
  });

  const expiredRows      = enriched.filter(r => r.validityStatus === 'expired');
  const expiringSoonRows = enriched.filter(r => r.validityStatus === 'expiring-soon');

  const totalNpr = enriched.reduce((s, r) => s + r.totalNprWithVat, 0);
  const totalUsd = enriched.reduce((s, r) => s + r.totalUsdWithVat, 0);

  return (
    <div className="space-y-5">

      {expiredRows.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-red-50 border border-red-200 rounded-xl">
          <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-red-700 mb-1">
              {expiredRows.length === 1
                ? '1 staff rate has expired'
                : `${expiredRows.length} staff rates have expired`}
            </p>
            <p className="text-[11px] text-red-500 leading-relaxed">
              The following role{expiredRows.length !== 1 ? 's are' : ' is'} past their validity date and{' '}
              <span className="font-semibold">should not be used for new bookings</span> until updated:{' '}
              <span className="font-mono font-semibold">
                {expiredRows.map(r => (r as any).roleName || 'Unnamed').join(', ')}
              </span>
            </p>
          </div>
        </div>
      )}

      {expiringSoonRows.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-amber-700 mb-1">
              {expiringSoonRows.length === 1
                ? '1 staff rate expires within 14 days'
                : `${expiringSoonRows.length} staff rates expire within 14 days`}
            </p>
            <p className="text-[11px] text-amber-600 leading-relaxed">
              <span className="font-mono font-semibold">
                {expiringSoonRows.map(r => (r as any).roleName || 'Unnamed').join(', ')}
              </span>
              {' — '}consider updating these rates before they lapse.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Roles" value={rates.length} sub="Configured" />
        <StatCard label="Total NPR" value={`NPR ${Math.round(totalNpr).toLocaleString()}`} />
        <StatCard
          label="Total USD"
          value={`$${totalUsd.toLocaleString()}`}
          sub={usdRate ? `@ NPR ${usdRate.toLocaleString()} / USD` : undefined}
        />
      </div>

      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex items-center px-4 py-3 bg-stone-50 border-b border-stone-200">
          <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">Rate table</span>
          {usdRate && (
            <span className="ml-auto text-[10px] text-stone-400 font-mono">
              1 USD = NPR {usdRate.toLocaleString()}
            </span>
          )}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-100 bg-white">
              <th className="text-left  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Role</th>
              <th className="text-center px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Pax</th>
              <th className="text-left  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Validity</th>
              {!isSales && (
                <>
                  <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base / day</th>
                  <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Markup</th>
                  <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Rate w/ markup</th>
                  <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-sky-600 uppercase">VAT</th>
                </>
              )}
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Total USD</th>
            </tr>
          </thead>
          <tbody>
            {enriched.map((row, idx) => {
              const isExpired      = row.validityStatus === 'expired';
              const isExpiringSoon = row.validityStatus === 'expiring-soon';
              const hasDate        = !!(row as any).validFrom || !!(row as any).validUntil;
              return (
                <tr
                  key={idx}
                  className={cn(
                    'border-b border-stone-50 last:border-0 transition-colors',
                    isExpired      ? 'bg-red-50/60 hover:bg-red-50'        :
                    isExpiringSoon ? 'bg-amber-50/40 hover:bg-amber-50/60' :
                    idx % 2        ? 'bg-stone-50/40'                      : 'bg-white',
                  )}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className={cn('text-sm font-medium', isExpired ? 'text-red-700' : 'text-stone-800')}>
                        {(row as any).roleName || <span className="text-stone-300">—</span>}
                      </span>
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
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {(row as any).pax ? (
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-stone-100 text-xs font-semibold text-stone-700 border border-stone-200">
                        {(row as any).pax}
                      </span>
                    ) : (
                      <span className="text-stone-300 text-xs">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {hasDate ? (
                      <div className="flex flex-col gap-0.5">
                        <span className={cn(
                          'text-[11px] font-mono',
                          isExpired ? 'text-red-400' : isExpiringSoon ? 'text-amber-500' : 'text-stone-400',
                        )}>
                          {fmtDateDisplay((row as any).validFrom)} → {fmtDateDisplay((row as any).validUntil)}
                        </span>
                        {isExpired && (
                          <span className="text-[9px] font-semibold text-red-500 uppercase">· expired</span>
                        )}
                      </div>
                    ) : (
                      <span className="text-stone-300 text-[11px]">—</span>
                    )}
                  </td>
                  {!isSales && (
                    <>
                      <td className="px-4 py-3 text-right text-xs text-stone-500 tabular-nums font-mono">
                        NPR {Number(row.paymentPerDay).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">
                          {row.markupPercentage ?? 0}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-medium text-stone-700 tabular-nums font-mono">
                        <span className={cn(isExpired ? 'text-red-400 line-through' : '')}>
                          NPR {Math.round(row.baseRateWithMarkup ?? 0).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-sky-600 tabular-nums font-mono">
                        <span className={cn(isExpired ? 'text-red-400 line-through' : '')}>
                          + NPR {Math.round(row.vatAmount).toLocaleString()} ({row.effectiveVatPct}%)
                        </span>
                      </td>
                    </>
                  )}
                  <td className="px-4 py-3 text-right">
                    <span className={cn(
                      'text-xs font-semibold tabular-nums',
                      isExpired ? 'text-red-400 line-through' : 'text-emerald-700',
                    )}>
                      ${row.totalUsdWithVat.toLocaleString()}
                    </span>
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

// ── Permit rates tab ──────────────────────────────────────────────────────────
// Base price is ALWAYS in USD for permits. totalUsd = ceil(base × (1 + markup%)).
// No NPR column is shown; the "isUsd" group flag is now irrelevant for display.

function PermitRatesTab({ rates, usdRate }: { rates: PermitRateRecord[]; usdRate: number | null }) {
  // Sales dept: no Base and Markup columns
  const isSales = useIsSales();
  if (!rates || rates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <div className="w-10 h-10 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-3">
          <FileText className="w-5 h-5 text-stone-300" />
        </div>
        <p className="text-sm font-medium text-stone-500">No permit rates configured</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to add pricing.</p>
      </div>
    );
  }

  const enriched = rates.map(r => ({
    ...r,
    validityStatus: getValidityStatus((r as any).validUntil),
  }));

  const expiredRows      = enriched.filter(r => r.validityStatus === 'expired');
  const expiringSoonRows = enriched.filter(r => r.validityStatus === 'expiring-soon');
  const grandTotal       = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);

  return (
    <div className="space-y-5">

      {/* Expiry banners */}
      {expiredRows.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-red-50 border border-red-200 rounded-xl">
          <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-red-700 mb-1">
              {expiredRows.length === 1
                ? '1 permit rate has expired'
                : `${expiredRows.length} permit rates have expired`}
            </p>
            <p className="text-[11px] text-red-500 leading-relaxed">
              The following permit{expiredRows.length !== 1 ? 's are' : ' is'} past their validity date and{' '}
              <span className="font-semibold">should not be used for new bookings</span> until updated:{' '}
              <span className="font-mono font-semibold">
                {expiredRows.map(r => r.name || 'Unnamed').join(', ')}
              </span>
            </p>
          </div>
        </div>
      )}

      {expiringSoonRows.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-amber-700 mb-1">
              {expiringSoonRows.length === 1
                ? '1 permit rate expires within 14 days'
                : `${expiringSoonRows.length} permit rates expire within 14 days`}
            </p>
            <p className="text-[11px] text-amber-600 leading-relaxed">
              <span className="font-mono font-semibold">
                {expiringSoonRows.map(r => r.name || 'Unnamed').join(', ')}
              </span>
              {' — '}consider updating these rates before they lapse.
            </p>
          </div>
        </div>
      )}

      {/* Stat cards — 2 col, both in USD */}
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Permits" value={rates.length} />
        <StatCard
          label="Grand total (USD)"
          value={`$${grandTotal.toLocaleString()}`}
          sub="All selling prices in USD"
        />
      </div>

      {/* Rate table */}
      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex items-center px-4 py-3 bg-stone-50 border-b border-stone-200">
          <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">Permit rate table</span>
          <span className="ml-auto text-[10px] text-stone-400">
            {rates.length} permit{rates.length !== 1 ? 's' : ''} · prices in USD
          </span>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-100 bg-white">
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Name</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Description</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Validity</th>
              {!isSales && (
                <>
                  <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base</th>
                  <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-amber-600 uppercase">Markup</th>
                </>
              )}
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Selling (USD)</th>
            </tr>
          </thead>
          <tbody>
            {enriched.map((row, idx) => {
              const isExpired      = row.validityStatus === 'expired';
              const isExpiringSoon = row.validityStatus === 'expiring-soon';
              const hasDate        = !!(row as any).validFrom || !!(row as any).validUntil;

              return (
                <tr
                  key={idx}
                  className={cn(
                    'border-b border-stone-50 last:border-0 transition-colors',
                    isExpired      ? 'bg-red-50/60 hover:bg-red-50'        :
                    isExpiringSoon ? 'bg-amber-50/40 hover:bg-amber-50/60' :
                    idx % 2        ? 'bg-stone-50/40'                      : 'bg-white',
                  )}
                >
                  {/* Name + badge */}
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={cn('text-sm font-medium', isExpired ? 'text-red-700' : 'text-stone-800')}>
                        {row.name}
                      </span>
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
                    </div>
                  </td>

                  {/* Description */}
                  <td className="px-4 py-3 text-xs text-stone-400">
                    {row.shortDescription || <span className="text-stone-200">—</span>}
                  </td>

                  {/* Validity dates */}
                  <td className="px-4 py-3">
                    {hasDate ? (
                      <div className="flex flex-col gap-0.5">
                        <span className={cn(
                          'text-[11px] font-mono',
                          isExpired ? 'text-red-400' : isExpiringSoon ? 'text-amber-500' : 'text-stone-400',
                        )}>
                          {fmtDateDisplay((row as any).validFrom)} → {fmtDateDisplay((row as any).validUntil)}
                        </span>
                        {isExpired && (
                          <span className="text-[9px] font-semibold text-red-500 uppercase">· expired</span>
                        )}
                      </div>
                    ) : (
                      <span className="text-stone-300 text-[11px]">—</span>
                    )}
                  </td>

                  {!isSales && (
                    <>
                      {/* Base price — shown in whichever currency it was actually entered in (group-dependent) */}
                      <td className="px-4 py-3 text-right text-xs font-medium tabular-nums font-mono">
                        <span className={cn(isExpired ? 'text-red-400 line-through' : 'text-stone-600')}>
                          {(row as any).isUsd === false ? 'रू ' : '$'}{Number(row.basePrice).toLocaleString()}
                        </span>
                      </td>

                      {/* Markup */}
                      <td className="px-4 py-3 text-right">
                        <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">
                          {row.markupPercentage}%
                        </span>
                      </td>
                    </>
                  )}

                  {/* Selling USD — directly from stored totalUsd */}
                  <td className="px-4 py-3 text-right">
                    <span className={cn(
                      'text-xs font-semibold tabular-nums',
                      isExpired ? 'text-red-400 line-through' : 'text-emerald-700',
                    )}>
                      ${(row.totalUsd ?? 0).toLocaleString()}
                    </span>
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

function MarginTab({ group, catName }: { group: PartnerGroup | null; catName: string }) {
  if (!group) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <div className="w-10 h-10 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-3">
          <BarChart2 className="w-5 h-5 text-stone-300" />
        </div>
        <p className="text-sm font-medium text-stone-500">No partner group assigned</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to assign a partner group.</p>
      </div>
    );
  }

  const isAirline    = catName === 'Airline';
  const isMarkupType = catName === 'Permit' || catName === 'Guide / Staff' || catName === 'Transport';

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 p-4 bg-white border border-stone-200 rounded-xl">
        <div
          className="w-9 h-9 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
          style={{ background: group.color || '#78716c' }}
        >
          {group.code?.slice(0, 2) ?? group.name.slice(0, 2).toUpperCase()}
        </div>
        <div>
          <p className="text-sm font-medium text-stone-800">{group.name}</p>
          <p className="text-xs text-stone-400 mt-0.5">{catName} · Partner group</p>
        </div>
      </div>

      {isAirline && (
        <div className="grid grid-cols-1 gap-3">
          <StatCard
            label="Service type"
            value={group.serviceType === 'international' ? 'International' : group.serviceType === 'national' ? 'National' : '—'}
            sub={group.serviceType === 'international'
              ? 'Fares calculated in USD'
              : group.serviceType === 'national'
                ? 'Fares calculated in NPR'
                : undefined
            }
          />
        </div>
      )}

      {isMarkupType && (
        <div className="grid grid-cols-1 gap-3">
          <StatCard
            label="Markup percentage"
            value={`${group.markupPercentage}%`}
            sub="Applied to all rates in this service"
          />
        </div>
      )}

      {!isAirline && !isMarkupType && (
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="FIT margin" value={`${group.fitMargin}%`} sub="Individual traveller" />
          <StatCard label="GIT margin" value={`${group.gitMargin}%`} sub="Group inclusive tour" />
        </div>
      )}
    </div>
  );
}

type AnyTabId = 'transport_pricing' | 'airline_v2_rates' | 'guide_staff' | 'permit_rates' | 'activities' | 'margin' | 'history' | 'agents';

// Super Admin only (History tab). Same normalisation as the auth store / other hooks.
const isSuperAdminRole = (role: string) => {
  const k = (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return k === 'superadmin' || k === 'superadministrator';
};

function getTabsForCategory(name: string): { id: AnyTabId; label: string; icon: React.ElementType }[] {
  const historyTab = { id: 'history' as const, label: 'History', icon: History };
  const agentsTab  = { id: 'agents'  as const, label: 'Agents',  icon: Users   };

  if (name === 'Airline') return [
    { id: 'airline_v2_rates', label: 'Sector fares',      icon: Plane    },
    { id: 'margin',           label: 'Partner & margins', icon: BarChart2 },
    agentsTab,
    historyTab,
  ];
  if (name === 'Guide / Staff') return [
    { id: 'guide_staff', label: 'Staff rates',       icon: Users    },
    { id: 'margin',      label: 'Partner & margins', icon: BarChart2 },
    agentsTab,
    historyTab,
  ];
  if (name === 'Permit') return [
    { id: 'permit_rates', label: 'Permit rates',      icon: FileText  },
    { id: 'margin',       label: 'Partner & margins', icon: BarChart2 },
    agentsTab,
    historyTab,
  ];
  if (name === 'Activities') return [
    { id: 'activities', label: 'Activities', icon: Activity },
    agentsTab,
    historyTab,
  ];
  return [
    { id: 'transport_pricing', label: 'Pricing matrix',    icon: Truck    },
    { id: 'margin',            label: 'Partner & margins', icon: BarChart2 },
    agentsTab,
    historyTab,
  ];
}

export default function ServiceDetailPage({
  serviceId,
  onDeleted,
}: {
  serviceId: string;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const canEdit = usePermission('services.edit');
  // Sales department: view-only, no Partner & margins tab, no History tab.
  const isSales = useIsSales();
  // History is visible to Super Admin only. False until the auth store hydrates (no flash for others).
  const authHydrated = useAuthStore((s) => s._hasHydrated);
  const authRoles    = useAuthStore((s) => s.user?.roles);
  const isSuperAdmin = authHydrated && (authRoles ?? []).some(isSuperAdminRole);
  const canDelete = usePermission('services.delete') && !isSales;

  const [service,       setService]       = useState<Service | null>(null);
  const [group,         setGroup]         = useState<PartnerGroup | null>(null);
  const [usdRate,       setUsdRate]       = useState<number | null>(null);
  const [vatRate,       setVatRate]       = useState<number | null>(null);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting,      setDeleting]      = useState(false);
  const [activeTab,     setActiveTab]     = useState<AnyTabId>('transport_pricing');

  const load = useCallback(async () => {
    if (!serviceId) return;
    setLoading(true); setError(null);
    try {
      const [svc, usd, fp] = await Promise.all([
        serviceApi.get(serviceId),
        serviceInventoryApi.getUSDRate().catch(() => null),
        fetch('/api/settings/financial-policy').then(r => r.json()).catch(() => null),
      ]);
      setService(svc);
      setUsdRate(usd as number | null);
      setVatRate(fp?.vatRate ? Number(fp.vatRate) : null);
      if (svc.partnerGroupId) {
        const groups = await servicePartnerGroupApi.listByCat(svc.categoryId).catch(() => []);
        setGroup((groups as PartnerGroup[]).find(g => g.id === svc.partnerGroupId) ?? null);
      } else {
        setGroup(null);
      }
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load service.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!service) return;
    const name = service.category?.name ?? '';
    if (name === 'Airline')            setActiveTab('airline_v2_rates');
    else if (name === 'Guide / Staff') setActiveTab('guide_staff');
    else if (name === 'Permit')        setActiveTab('permit_rates');
    else if (name === 'Activities')    setActiveTab('activities');
    else                               setActiveTab('transport_pricing');
  }, [service?.id]);

  const handleDelete = async () => {
    if (!canDelete) return;
    if (!deleteConfirm) { setDeleteConfirm(true); return; }
    setDeleting(true);
    try {
      await serviceApi.remove(serviceId);
      onDeleted?.();
    } catch (e: any) {
      setError(e?.message ?? 'Failed to delete.');
      setDeleting(false);
      setDeleteConfirm(false);
    }
  };

  if (loading) return <LoadingSkeleton />;

  if (error || !service) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="bg-white rounded-xl border border-red-200 px-8 py-8 text-center max-w-sm">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-stone-800 mb-1">Failed to load service</p>
          <p className="text-xs text-stone-500 mb-5">{error ?? 'Service not found.'}</p>
          <button
            onClick={load}
            className="px-5 py-2 bg-stone-900 text-white text-sm rounded-lg hover:bg-stone-700 transition-colors"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const catName   = service.category?.name ?? '';
  const CatIcon   = CAT_ICON[catName] ?? Truck;
  const allTabs   = getTabsForCategory(catName);
  const tabs      = allTabs.filter(t =>
    !(t.id === 'history' && !isSuperAdmin) &&   // History: Super Admin only
    !(t.id === 'margin'  && isSales),           // Partner & margins: hidden for Sales
  );
  // Always render a tab the user is allowed to see.
  const currentTab: AnyTabId = tabs.some(t => t.id === activeTab)
    ? activeTab
    : (tabs[0]?.id ?? activeTab);
  const airlineV2 = (service as any).airlineV2 as AirlineV2 | null | undefined;

  return (
    <div className="flex flex-col h-full w-full bg-white">

      {/* Header */}
      <div className="shrink-0 border-b border-stone-200">
        <div className="flex items-start gap-3 px-5 py-4">
          <div className="w-10 h-10 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center shrink-0">
            <CatIcon className={cn('w-5 h-5', CAT_ICON_COLOR[catName] ?? 'text-stone-400')} />
          </div>

          <div className="flex-1 min-w-0">
            <h1 className="text-base font-semibold text-stone-900 leading-tight">{service.name}</h1>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              <span className="text-[10px] font-mono text-stone-400 bg-stone-50 px-1.5 py-0.5 rounded border border-stone-200">
                {service.code}
              </span>
              <span className={cn(
                'text-[10px] font-semibold px-2 py-0.5 rounded border',
                CAT_BADGE[catName] ?? 'bg-stone-50 text-stone-500 border-stone-200',
              )}>
                {catName}
              </span>
              <span className={cn(
                'flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded border',
                service.status === 'active'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-red-50 text-red-600 border-red-200',
              )}>
                <span className={cn(
                  'w-1.5 h-1.5 rounded-full',
                  service.status === 'active' ? 'bg-emerald-500' : 'bg-red-400',
                )} />
                {service.status}
              </span>
              {group && (
                <span className="text-[10px] font-medium text-stone-500 bg-stone-50 border border-stone-200 px-1.5 py-0.5 rounded">
                  {group.name}
                </span>
              )}
            </div>
          </div>

          {/* Sales department: view-only — no Edit / Delete */}
          {!isSales && (
          <div className="flex items-center gap-2 shrink-0">
            <Can permission="services.edit">
              <button
                onClick={() => router.push(`/services/edit/${serviceId}`)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-700 transition-colors"
              >
                <Pencil className="w-3 h-3" />
                Edit
              </button>
            </Can>
            <Can permission="services.delete">
              <button
                onClick={handleDelete}
                disabled={deleting}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                  deleteConfirm
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'border border-stone-200 text-stone-500 hover:border-red-300 hover:text-red-600',
                )}
              >
                {deleting
                  ? <Loader2 className="w-3 h-3 animate-spin" />
                  : <Trash2 className="w-3 h-3" />
                }
                {deleteConfirm ? 'Confirm delete' : 'Delete'}
              </button>
            </Can>
          </div>
          )}
        </div>

        {/* Tab bar */}
        <div className="flex border-t border-stone-100 px-1">
          {tabs.map(tab => {
            const Icon   = tab.icon;
            const active = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-all border-b-2 -mb-px',
                  active
                    ? 'text-stone-900 border-stone-900'
                    : 'text-stone-400 border-transparent hover:text-stone-700',
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 max-w-5xl">

        {/* Transport: pick-up time, shown first above the tab content */}
        {catName === 'Transport' && (
          <div className="mb-5 flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
            <Clock className="w-4 h-4 text-teal-600 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Pick-up time</p>
              {service.pickupTime
                ? <p className="text-sm font-semibold text-stone-900 tabular-nums">{service.pickupTime}</p>
                : <p className="text-xs text-stone-400">Not set</p>}
            </div>
          </div>
        )}

        {currentTab === 'transport_pricing' && (
          <TransportPricingTab rates={(service.transportVendorRates ?? []) as any[]} />
        )}

        {currentTab === 'airline_v2_rates' && (
          airlineV2
            ? <AirlineV2RatesTab airlineV2={airlineV2} usdRate={usdRate} />
            : (
              <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
                <div className="w-10 h-10 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-3">
                  <Plane className="w-5 h-5 text-stone-300" />
                </div>
                <p className="text-sm font-medium text-stone-500">No airline pricing found</p>
                <p className="text-xs text-stone-400 mt-1">Edit this service to add sectors.</p>
              </div>
            )
        )}

        {currentTab === 'guide_staff' && (
          <GuideStaffTab
            rates={(service.guideStaffRates ?? []) as GuideStaffRateRecord[]}
            usdRate={usdRate}
            vatRate={vatRate}
          />
        )}

        {currentTab === 'permit_rates' && (
          // isUsd prop removed — permits always display in USD regardless of group flag
          <PermitRatesTab
            rates={(service.permitRates ?? []) as PermitRateRecord[]}
            usdRate={usdRate}
          />
        )}

        {currentTab === 'activities' && (
          <ActivitiesTab
            activities={(service as any).serviceActivities ?? []}
          />
        )}

        {currentTab === 'margin' && (
          <MarginTab group={group} catName={catName} />
        )}

        {currentTab === 'agents' && (
          <ServiceAgentTab service={service} usdRate={usdRate} vatRate={vatRate} />
        )}

        {currentTab === 'history' && isSuperAdmin && (
          <ServiceHistoryTab
            serviceId={serviceId}
            catName={catName}
            usdRate={usdRate}
          />
        )}

        <div className="flex items-center justify-between text-[10px] text-stone-300 mt-8 pt-4 border-t border-stone-100">
          <span>Created {fmtDate(service.createdAt)}</span>
          <span>Updated {fmtDate(service.updatedAt)}</span>
        </div>
      </div>
    </div>
  );
}