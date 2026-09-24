'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  History, ChevronDown, ChevronUp, Loader2,
  AlertCircle, Plane, Truck, Users, FileText,
  Calendar, Clock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiClient } from '@/lib/api/client';
import type { AirlineV2, AirlineSectorV2 } from './Servicesharedairlinev2';
import type { GuideStaffRateRecord, PermitRateRecord } from '@/lib/api/serviceApi';

// ── Types ─────────────────────────────────────────────────────────────────────

interface HistorySnapshot {
  name:              string;
  categoryName:      string | null;
  partnerGroupName:  string | null;
  status:            string;
  transportVendorRates?: any[] | null;
  airlineServices?:  any[] | null;
  additionalProducts?: any[] | null;
  guideStaffRates?:  GuideStaffRateRecord[] | null;
  permitRates?:      PermitRateRecord[] | null;
  airlineV2?:        AirlineV2 | null;
  notes?:            string | null;
  updatedAt:         string;
}

interface HistoryEntry {
  id:        string;
  serviceId: string;
  snapshot:  HistorySnapshot;
  changedBy: string | null;
  createdAt: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return d; }
}

function fmtDateTime(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return d; }
}

function timeAgo(d: string): string {
  const diff = Date.now() - new Date(d).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)   return 'just now';
  if (mins < 60)  return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)   return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30)  return `${days}d ago`;
  const mos = Math.floor(days / 30);
  if (mos < 12)   return `${mos}mo ago`;
  return `${Math.floor(mos / 12)}y ago`;
}

type ValidityStatus = 'expired' | 'expiring-soon' | 'valid' | 'no-date';

function getValidityStatus(validUntil: string | null | undefined): ValidityStatus {
  if (!validUntil) return 'no-date';
  const end = new Date(validUntil);
  const now = new Date();
  if (isNaN(end.getTime())) return 'no-date';
  if (end < now) return 'expired';
  if (end.getTime() - now.getTime() <= 14 * 24 * 60 * 60 * 1000) return 'expiring-soon';
  return 'valid';
}

// ── Shared validity date cell ─────────────────────────────────────────────────

function ValidityDateCell({
  validFrom,
  validUntil,
  status,
}: {
  validFrom:  string | null | undefined;
  validUntil: string | null | undefined;
  status:     ValidityStatus;
}) {
  if (!validFrom && !validUntil) {
    return <span className="text-[10px] text-stone-300">—</span>;
  }
  const isExpired = status === 'expired';
  const isSoon    = status === 'expiring-soon';
  return (
    <div className="flex flex-col items-center gap-0.5">
      {validFrom && (
        <span className={cn(
          'text-[10px]',
          isExpired ? 'text-red-400' : isSoon ? 'text-amber-500' : 'text-stone-500',
        )}>
          {fmtDate(validFrom)}
        </span>
      )}
      {validUntil && (
        <span className={cn(
          'text-[10px]',
          isExpired ? 'text-red-400' : isSoon ? 'text-amber-500' : 'text-stone-400',
        )}>
          → {fmtDate(validUntil)}
        </span>
      )}
    </div>
  );
}

// ── Airline sector rows ───────────────────────────────────────────────────────

function AirlineSectorRows({
  sectors, serviceType, airlineType,
}: {
  sectors:     AirlineSectorV2[];
  serviceType: string;
  airlineType: string;
}) {
  const isCommission = serviceType === 'commission';
  const isForeigner  = airlineType === 'foreigner';
  const currency     = isForeigner || airlineType === 'international' || airlineType === 'charter' ? 'USD' : 'NPR';

  const sorted = [...sectors].sort((a, b) => {
    if (!a.validFrom && !b.validFrom) return 0;
    if (!a.validFrom) return 1;
    if (!b.validFrom) return -1;
    return new Date(b.validFrom).getTime() - new Date(a.validFrom).getTime();
  });

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
        <Plane className="w-3.5 h-3.5 text-indigo-500" />
        <span className="text-[10px] font-semibold text-stone-600 uppercase tracking-wider">
          Sector fares · {airlineType === 'local' ? 'Domestic' : airlineType === 'charter' ? 'Charter' : airlineType === 'international' ? 'International' : 'Foreigner'} · {isCommission ? 'Commission' : 'Non-commission'}
        </span>
        <span className="ml-auto text-[10px] text-stone-400 font-mono">{currency}</span>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-stone-100 bg-white">
            <th className="text-left px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Sector</th>
            <th className="text-right px-3 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base fare</th>
            <th className="text-right px-3 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Fuel</th>
            <th className="text-right px-3 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Airport</th>
            <th className="text-right px-3 py-2 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Selling price</th>
            <th className="text-right px-3 py-2 text-[10px] font-semibold tracking-widest text-sky-600 uppercase">Agent price</th>
            <th className="text-center px-3 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Valid</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((sec, idx) => {
            const hasValidDate = sec.validFrom || sec.validUntil;
            const sellingAmt = isForeigner
              ? `$${(sec.economySellingUSD ?? 0).toLocaleString()}`
              : `NPR ${Math.round(sec.economySellingNPR ?? 0).toLocaleString()}`;
            const agentAmt = isForeigner
              ? `$${(sec.commissionSellingUSD ?? 0).toLocaleString()}`
              : `NPR ${Math.round(sec.commissionSellingNPR ?? 0).toLocaleString()}`;

            return (
              <tr key={sec.id ?? idx} className={cn(
                'border-b border-stone-50 last:border-0',
                idx % 2 ? 'bg-stone-50/40' : 'bg-white',
              )}>
                <td className="px-4 py-2.5">
                  <span className="font-semibold text-stone-800 font-mono text-[11px]">
                    {sec.sectorName || '—'}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right text-stone-600 tabular-nums font-mono">
                  {sec.baseFareRate?.toLocaleString() ?? '—'}
                </td>
                <td className="px-3 py-2.5 text-right text-stone-500 tabular-nums font-mono">
                  {sec.fuelSurchargeRate?.toLocaleString() ?? '—'}
                </td>
                <td className="px-3 py-2.5 text-right text-stone-500 tabular-nums font-mono">
                  {sec.airportTaxRate?.toLocaleString() ?? '—'}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <span className="font-semibold text-emerald-700 tabular-nums">{sellingAmt}</span>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <span className="font-semibold text-sky-700 tabular-nums">{agentAmt}</span>
                </td>
                <td className="px-3 py-2.5 text-center">
                  {hasValidDate ? (
                    <div className="flex flex-col items-center gap-0.5">
                      {sec.validFrom && (
                        <span className="text-[10px] text-stone-500">{fmtDate(sec.validFrom)}</span>
                      )}
                      {sec.validUntil && (
                        <span className="text-[10px] text-stone-400">→ {fmtDate(sec.validUntil)}</span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[10px] text-stone-300">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Transport rows ────────────────────────────────────────────────────────────

function TransportRows({ rates }: { rates: any[] }) {
  if (!rates?.length) return (
    <p className="text-xs text-stone-400 italic">No transport rates in this snapshot.</p>
  );

  // Compute overall date range for header summary
  const dateRange = (() => {
    const dates = rates
      .flatMap((r: any) => [r.validFrom, r.validUntil])
      .filter(Boolean) as string[];
    if (!dates.length) return null;
    const sorted = [...dates].sort();
    return { from: sorted[0], to: sorted[sorted.length - 1] };
  })();

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
        <Truck className="w-3.5 h-3.5 text-teal-500" />
        <span className="text-[10px] font-semibold text-stone-600 uppercase tracking-wider">
          Transport rates · {rates.length} {rates.length === 1 ? 'entry' : 'entries'}
        </span>
        {dateRange && (
          <span className="ml-auto flex items-center gap-1 text-[10px] text-teal-600">
            <Calendar className="w-3 h-3" />
            {fmtDate(dateRange.from)}
            {dateRange.to !== dateRange.from && <> → {fmtDate(dateRange.to)}</>}
          </span>
        )}
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-stone-100 bg-white">
            <th className="text-left px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Vehicle</th>
            <th className="text-left px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Service</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base rate</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-amber-600 uppercase">Markup</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Total USD</th>
            <th className="text-center px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Validity</th>
          </tr>
        </thead>
        <tbody>
          {rates.map((r: any, idx: number) => {
            const validFrom  = r.validFrom  as string | null | undefined;
            const validUntil = r.validUntil as string | null | undefined;
            const vs         = getValidityStatus(validUntil);
            const isExpired  = vs === 'expired';
            const isSoon     = vs === 'expiring-soon';

            return (
              <tr
                key={idx}
                className={cn(
                  'border-b border-stone-50 last:border-0',
                  isExpired ? 'bg-red-50/50'   :
                  isSoon    ? 'bg-amber-50/40' :
                  idx % 2   ? 'bg-stone-50/40' : 'bg-white',
                )}
              >
                {/* Vehicle + badge */}
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={cn(
                      'font-medium',
                      isExpired ? 'text-red-700' : 'text-stone-800',
                    )}>
                      {r.vehicleTypeName ?? '—'}
                    </span>
                    {isExpired && (
                      <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
                        <AlertCircle className="w-2.5 h-2.5" />Expired
                      </span>
                    )}
                    {isSoon && (
                      <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
                        <Clock className="w-2.5 h-2.5" />Expiring soon
                      </span>
                    )}
                  </div>
                </td>

                {/* Service */}
                <td className="px-4 py-2.5 text-stone-500">{r.serviceName ?? '—'}</td>

                {/* Base rate */}
                <td className="px-4 py-2.5 text-right tabular-nums font-mono text-stone-600">
                  {Number(r.baseRate ?? 0).toLocaleString()}
                </td>

                {/* Markup */}
                <td className="px-4 py-2.5 text-right">
                  {r.markupPercentage != null ? (
                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                      {r.markupPercentage}%
                    </span>
                  ) : (
                    <span className="text-stone-300 text-[10px]">—</span>
                  )}
                </td>

                {/* Total USD */}
                <td className="px-4 py-2.5 text-right">
                  <span className={cn(
                    'font-semibold tabular-nums',
                    isExpired ? 'text-red-400 line-through' : 'text-emerald-700',
                  )}>
                    ${Number(r.totalUsd ?? 0).toLocaleString()}
                  </span>
                </td>

                {/* Validity dates */}
                <td className="px-4 py-2.5 text-center">
                  <ValidityDateCell validFrom={validFrom} validUntil={validUntil} status={vs} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Guide / Staff rows ────────────────────────────────────────────────────────

function GuideStaffRows({ rates, usdRate }: { rates: GuideStaffRateRecord[]; usdRate: number | null }) {
  if (!rates?.length) return (
    <p className="text-xs text-stone-400 italic">No guide/staff rates in this snapshot.</p>
  );
  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
        <Users className="w-3.5 h-3.5 text-amber-500" />
        <span className="text-[10px] font-semibold text-stone-600 uppercase tracking-wider">
          Staff rates · {rates.length} {rates.length === 1 ? 'role' : 'roles'}
        </span>
        {usdRate && (
          <span className="ml-auto text-[10px] text-stone-400 font-mono">
            1 USD = NPR {usdRate.toLocaleString()}
          </span>
        )}
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-stone-100 bg-white">
            <th className="text-left  px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Role</th>
            <th className="text-center px-3 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Validity</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base / day</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Markup</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Rate w/ markup</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Total USD</th>
          </tr>
        </thead>
        <tbody>
          {rates.map((r, idx) => {
            const validFrom  = (r as any).validFrom  as string | null | undefined;
            const validUntil = (r as any).validUntil as string | null | undefined;
            const vs         = getValidityStatus(validUntil);
            const isExpired  = vs === 'expired';
            const isSoon     = vs === 'expiring-soon';

            return (
              <tr
                key={idx}
                className={cn(
                  'border-b border-stone-50 last:border-0',
                  isExpired ? 'bg-red-50/50'   :
                  isSoon    ? 'bg-amber-50/40' :
                  idx % 2   ? 'bg-stone-50/40' : 'bg-white',
                )}
              >
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className={cn('font-medium', isExpired ? 'text-red-700' : 'text-stone-800')}>
                      {(r as any).roleName ?? '—'}
                    </span>
                    {isExpired && (
                      <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
                        <AlertCircle className="w-2.5 h-2.5" />Expired
                      </span>
                    )}
                    {isSoon && (
                      <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
                        <Clock className="w-2.5 h-2.5" />Expiring soon
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-center">
                  <ValidityDateCell validFrom={validFrom} validUntil={validUntil} status={vs} />
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums font-mono text-stone-500">
                  NPR {Number(r.paymentPerDay).toLocaleString()}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                    {r.markupPercentage ?? 0}%
                  </span>
                </td>
                <td className={cn(
                  'px-4 py-2.5 text-right tabular-nums font-mono',
                  isExpired ? 'text-red-400 line-through' : 'text-stone-600',
                )}>
                  NPR {Math.round(r.baseRateWithMarkup ?? 0).toLocaleString()}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <span className={cn(
                    'font-semibold tabular-nums',
                    isExpired ? 'text-red-400 line-through' : 'text-emerald-700',
                  )}>
                    ${(r.totalUsd ?? 0).toLocaleString()}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Permit rows ───────────────────────────────────────────────────────────────

function PermitRows({ rates, usdRate }: { rates: PermitRateRecord[]; usdRate: number | null }) {
  if (!rates?.length) return (
    <p className="text-xs text-stone-400 italic">No permit rates in this snapshot.</p>
  );

  // Compute overall date range for header summary
  const dateRange = (() => {
    const dates = (rates as any[])
      .flatMap(r => [r.validFrom, r.validUntil])
      .filter(Boolean) as string[];
    if (!dates.length) return null;
    const sorted = [...dates].sort();
    return { from: sorted[0], to: sorted[sorted.length - 1] };
  })();

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
        <FileText className="w-3.5 h-3.5 text-rose-500" />
        <span className="text-[10px] font-semibold text-stone-600 uppercase tracking-wider">
          Permit rates · {rates.length} {rates.length === 1 ? 'entry' : 'entries'}
        </span>
        {dateRange ? (
          <span className="ml-auto flex items-center gap-1 text-[10px] text-rose-500">
            <Calendar className="w-3 h-3" />
            {fmtDate(dateRange.from)}
            {dateRange.to !== dateRange.from && <> → {fmtDate(dateRange.to)}</>}
          </span>
        ) : usdRate ? (
          <span className="ml-auto text-[10px] text-stone-400 font-mono">
            1 USD = NPR {usdRate.toLocaleString()}
          </span>
        ) : null}
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-stone-100 bg-white">
            <th className="text-left px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Name</th>
            <th className="text-left px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Description</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base (NPR)</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-amber-600 uppercase">Markup</th>
            <th className="text-right px-4 py-2 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Selling (USD)</th>
            <th className="text-center px-4 py-2 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Validity</th>
          </tr>
        </thead>
        <tbody>
          {rates.map((r, idx) => {
            const validFrom  = (r as any).validFrom  as string | null | undefined;
            const validUntil = (r as any).validUntil as string | null | undefined;
            const vs         = getValidityStatus(validUntil);
            const isExpired  = vs === 'expired';
            const isSoon     = vs === 'expiring-soon';

            return (
              <tr
                key={idx}
                className={cn(
                  'border-b border-stone-50 last:border-0',
                  isExpired ? 'bg-red-50/50'   :
                  isSoon    ? 'bg-amber-50/40' :
                  idx % 2   ? 'bg-stone-50/40' : 'bg-white',
                )}
              >
                {/* Name + badge */}
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={cn('font-medium', isExpired ? 'text-red-700' : 'text-stone-800')}>
                      {r.name}
                    </span>
                    {isExpired && (
                      <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
                        <AlertCircle className="w-2.5 h-2.5" />Expired
                      </span>
                    )}
                    {isSoon && (
                      <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
                        <Clock className="w-2.5 h-2.5" />Expiring soon
                      </span>
                    )}
                  </div>
                </td>

                {/* Description */}
                <td className="px-4 py-2.5 text-stone-400">{r.shortDescription ?? '—'}</td>

                {/* Base price */}
                <td className="px-4 py-2.5 text-right tabular-nums font-mono text-stone-600">
                  {Number(r.basePrice).toLocaleString()}
                </td>

                {/* Markup */}
                <td className="px-4 py-2.5 text-right">
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                    {r.markupPercentage}%
                  </span>
                </td>

                {/* Selling USD */}
                <td className="px-4 py-2.5 text-right">
                  <span className={cn(
                    'font-semibold tabular-nums',
                    isExpired ? 'text-red-400 line-through' : 'text-emerald-700',
                  )}>
                    ${(r.totalUsd ?? 0).toLocaleString()}
                  </span>
                </td>

                {/* Validity dates */}
                <td className="px-4 py-2.5 text-center">
                  <ValidityDateCell validFrom={validFrom} validUntil={validUntil} status={vs} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Single history entry card ─────────────────────────────────────────────────

function HistoryCard({
  entry, index, usdRate,
}: {
  entry:   HistoryEntry;
  index:   number;
  usdRate: number | null;
}) {
  const [expanded, setExpanded] = useState(index === 0);
  const snap    = entry.snapshot;
  const catName = snap.categoryName ?? '';
  const av2     = snap.airlineV2;

  // Airline sector date range summary
  const sectorDateRange = (() => {
    if (catName !== 'Airline' || !av2?.sectors?.length) return null;
    const dates = av2.sectors
      .flatMap(s => [s.validFrom, s.validUntil])
      .filter(Boolean) as string[];
    if (!dates.length) return null;
    const sorted = [...dates].sort();
    return { from: sorted[0], to: sorted[sorted.length - 1] };
  })();

  // Guide/Staff date range
  const guideStaffDateRange = (() => {
    if (catName !== 'Guide / Staff' || !snap.guideStaffRates?.length) return null;
    const dates = (snap.guideStaffRates as any[])
      .flatMap(r => [r.validFrom, r.validUntil])
      .filter(Boolean) as string[];
    if (!dates.length) return null;
    const sorted = [...dates].sort();
    return { from: sorted[0], to: sorted[sorted.length - 1] };
  })();

  // Transport date range — NEW
  const transportDateRange = (() => {
    if (catName !== 'Transport' || !snap.transportVendorRates?.length) return null;
    const dates = (snap.transportVendorRates as any[])
      .flatMap(r => [r.validFrom, r.validUntil])
      .filter(Boolean) as string[];
    if (!dates.length) return null;
    const sorted = [...dates].sort();
    return { from: sorted[0], to: sorted[sorted.length - 1] };
  })();

  // Permit date range — NEW
  const permitDateRange = (() => {
    if (catName !== 'Permit' || !snap.permitRates?.length) return null;
    const dates = (snap.permitRates as any[])
      .flatMap(r => [r.validFrom, r.validUntil])
      .filter(Boolean) as string[];
    if (!dates.length) return null;
    const sorted = [...dates].sort();
    return { from: sorted[0], to: sorted[sorted.length - 1] };
  })();

  return (
    <div className={cn(
      'border rounded-xl overflow-hidden transition-all',
      expanded ? 'border-stone-300' : 'border-stone-200',
    )}>
      {/* Card header */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center gap-3 px-4 py-3 bg-white hover:bg-stone-50 transition-colors text-left"
      >
        {/* Version badge */}
        <div className="shrink-0 w-7 h-7 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center">
          <span className="text-[10px] font-semibold text-stone-500">v{index + 1}</span>
        </div>

        {/* Meta */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-stone-800">{snap.name}</span>
            {snap.partnerGroupName && (
              <span className="text-[10px] font-medium text-stone-500 bg-stone-100 border border-stone-200 px-1.5 py-0.5 rounded">
                {snap.partnerGroupName}
              </span>
            )}
            {snap.status && (
              <span className={cn(
                'text-[10px] font-semibold px-1.5 py-0.5 rounded border',
                snap.status === 'active'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-red-50 text-red-600 border-red-200',
              )}>
                {snap.status}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-0.5 flex-wrap">

            {/* Airline date range */}
            {sectorDateRange && (
              <span className="flex items-center gap-1 text-[10px] text-indigo-600">
                <Calendar className="w-3 h-3" />
                {fmtDate(sectorDateRange.from)}
                {sectorDateRange.to !== sectorDateRange.from && <> → {fmtDate(sectorDateRange.to)}</>}
              </span>
            )}

            {/* Guide/Staff date range */}
            {guideStaffDateRange && (
              <span className="flex items-center gap-1 text-[10px] text-amber-600">
                <Calendar className="w-3 h-3" />
                {fmtDate(guideStaffDateRange.from)}
                {guideStaffDateRange.to !== guideStaffDateRange.from && <> → {fmtDate(guideStaffDateRange.to)}</>}
              </span>
            )}

            {/* Transport date range — NEW */}
            {transportDateRange && (
              <span className="flex items-center gap-1 text-[10px] text-teal-600">
                <Calendar className="w-3 h-3" />
                {fmtDate(transportDateRange.from)}
                {transportDateRange.to !== transportDateRange.from && <> → {fmtDate(transportDateRange.to)}</>}
              </span>
            )}

            {/* Permit date range — NEW */}
            {permitDateRange && (
              <span className="flex items-center gap-1 text-[10px] text-rose-500">
                <Calendar className="w-3 h-3" />
                {fmtDate(permitDateRange.from)}
                {permitDateRange.to !== permitDateRange.from && <> → {fmtDate(permitDateRange.to)}</>}
              </span>
            )}

            {/* Saved at */}
            <span className="flex items-center gap-1 text-[10px] text-stone-400">
              <Clock className="w-3 h-3" />
              Saved {timeAgo(entry.createdAt)} · {fmtDateTime(entry.createdAt)}
            </span>
            {snap.updatedAt && (
              <span className="text-[10px] text-stone-300">
                (was updated {fmtDateTime(snap.updatedAt)})
              </span>
            )}
          </div>
        </div>

        {/* Expand chevron */}
        <div className="shrink-0 text-stone-400">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </button>

      {/* Expanded content */}
      {expanded && (
        <div className="border-t border-stone-100 px-4 py-4 bg-white space-y-4">
          {catName === 'Airline' && av2 && (
            <>
              {(() => {
                const sortedSectors = [...(av2.sectors ?? [])].sort((a, b) => {
                  if (!a.validFrom && !b.validFrom) return 0;
                  if (!a.validFrom) return 1;
                  if (!b.validFrom) return -1;
                  return new Date(b.validFrom).getTime() - new Date(a.validFrom).getTime();
                });
                return (
                  <AirlineSectorRows
                    sectors={sortedSectors}
                    serviceType={av2.serviceType}
                    airlineType={av2.airlineType}
                  />
                );
              })()}
            </>
          )}

          {catName === 'Transport' && (
            <TransportRows rates={snap.transportVendorRates ?? []} />
          )}

          {catName === 'Guide / Staff' && (
            <GuideStaffRows
              rates={(snap.guideStaffRates ?? []) as GuideStaffRateRecord[]}
              usdRate={usdRate}
            />
          )}

          {catName === 'Permit' && (
            <PermitRows
              rates={(snap.permitRates ?? []) as PermitRateRecord[]}
              usdRate={usdRate}
            />
          )}

          {snap.notes && (
            <div className="text-xs text-stone-500 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">
              <span className="font-semibold text-stone-600">Notes: </span>
              {snap.notes}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main tab ──────────────────────────────────────────────────────────────────

export function ServiceHistoryTab({
  serviceId,
  catName,
  usdRate,
}: {
  serviceId: string;
  catName:   string;
  usdRate:   number | null;
}) {
  const [entries,  setEntries]  = useState<HistoryEntry[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiClient.get<HistoryEntry[]>(`/services/${serviceId}/history`);
      const sorted = [...res.data].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      setEntries(sorted);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load history.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-5 h-5 text-stone-400 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center">
        <AlertCircle className="w-6 h-6 text-red-400" />
        <p className="text-sm text-stone-500">{error}</p>
        <button
          onClick={load}
          className="text-xs text-stone-600 underline hover:text-stone-900"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!entries.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <div className="w-10 h-10 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-3">
          <History className="w-5 h-5 text-stone-300" />
        </div>
        <p className="text-sm font-medium text-stone-500">No history yet</p>
        <p className="text-xs text-stone-400 mt-1">
          A snapshot is saved each time this service is updated.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 px-1">
        <History className="w-3.5 h-3.5 text-stone-400" />
        <span className="text-xs text-stone-500">
          {entries.length} {entries.length === 1 ? 'version' : 'versions'} saved
          {catName === 'Airline' && ' · Airline sectors sorted by validity date'}
        </span>
      </div>

      {entries.map((entry, idx) => (
        <HistoryCard
          key={entry.id}
          entry={entry}
          index={idx}
          usdRate={usdRate}
        />
      ))}
    </div>
  );
}