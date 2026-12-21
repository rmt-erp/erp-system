// vendor-detail/tabs/HotelTabs.tsx
// Hotel Inventory, Room Rates, Meals & Services, Packages tabs
'use client';

import React, { useState } from 'react';
import {
  Hotel, BedDouble, Utensils, Tag, Package, Clock,
  Check, Calendar, Mail,
  AlertTriangle, Mountain,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Vendor } from '../../../../types/vendor';
import {
  SectionCard, EmptyState, NetCell, RateTableHead, KV, BADGE_COLOURS, fmtDate,
} from './Shared';
import {
  useCurrencyConverter, getCurrSymbol, PriceCell, calcFIT, calcGIT,
  type DetectedInclusion, packageDayHasRoom,
} from '@/app/(dashboard)/vendors/components/vendorShared';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { InventoryRoomTypeItem } from '@/lib/api/vendorApi';
import { useIsSales } from '@/hooks/use-is-sales';

// ── Hotel Inventory Tab ───────────────────────────────────────────────────────
export function HotelInventoryTab({ vendor }: { vendor: Vendor }) {
  const rooms      = ((vendor as any).hotelRooms ?? []) as any[];
  const salesEmail = (vendor as any).salesEmail as string | undefined;
  const isTrekkingLodge = !!(vendor as any).isTrekkingLodge;

  if (rooms.length === 0 && !salesEmail && !isTrekkingLodge) {
    return <EmptyState icon={<Hotel className="w-8 h-8" />} text="No hotel inventory defined yet." />;
  }

  return (
    <div className="space-y-4">
      {(vendor.email || salesEmail) && (
        <SectionCard title="Contact Details" icon={<Mail className="w-3.5 h-3.5" />}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <KV label="Primary Email" value={vendor.email} />
            {salesEmail && <KV label="Sales Email" value={salesEmail} />}
          </div>
        </SectionCard>
      )}

      {(vendor as any).isTrekkingLodge && (
        <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
          <Mountain className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <p className="text-xs font-semibold text-emerald-700">
            Trekking Lodge / Teahouse — excluded from single-supplement costing
          </p>
        </div>
      )}

      {((vendor as any).checkInTime || (vendor as any).checkOutTime) && (
        <SectionCard title="Check-in & Check-out" icon={<Clock className="w-3.5 h-3.5" />}>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-3 p-3 bg-emerald-50 rounded-lg border border-emerald-200">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 border border-emerald-200 flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-500 mb-0.5">Check-in</p>
                <p className="text-sm font-semibold text-emerald-800">
                  {(vendor as any).checkInTime
                    ? new Date(`1970-01-01T${(vendor as any).checkInTime}`).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                    : '—'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 bg-amber-50 rounded-lg border border-amber-200">
              <div className="w-8 h-8 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-500 mb-0.5">Check-out</p>
                <p className="text-sm font-semibold text-amber-800">
                  {(vendor as any).checkOutTime
                    ? new Date(`1970-01-01T${(vendor as any).checkOutTime}`).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                    : '—'}
                </p>
              </div>
            </div>
          </div>
        </SectionCard>
      )}

      {rooms.length > 0 && (
        <SectionCard
          title="Room Inventory"
          icon={<Hotel className="w-3.5 h-3.5" />}
          badge={
            <span className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-500">
              {rooms.length} types
            </span>
          }
        >
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">#</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-600 uppercase">Room Type</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Qty</th>
                </tr>
              </thead>
              <tbody>
                {rooms.map((room: any, idx: number) => (
                  <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40')}>
                    <td className="px-4 py-2.5 text-slate-400 font-medium">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-800">{room.name || '—'}</td>
                    <td className="px-3 py-2.5 text-center">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                        {room.quantity ?? 1}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}

// ── Room Rates Tab ────────────────────────────────────────────────────────────
export function RoomRatesTab({
  vendor, fitMargin, gitMargin, inventoryRoomTypes, toUsd, currency, mealPlanCodes,
}: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  inventoryRoomTypes: InventoryRoomTypeItem[];
  toUsd: (v: number) => number | null; currency: string;
  mealPlanCodes: { code: string; name: string; items?: string[] }[];
}) {
  const isSales = useIsSales();   // Sales dept: no Nett column, no FIT/GIT margin %
  const rooms = vendor.roomTypeRates ?? [];
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  if (rooms.length === 0) {
    return <EmptyState icon={<BedDouble className="w-8 h-8" />} text="No room rates configured." />;
  }

  const resolveMealPlan = (code: string) =>
    mealPlanCodes.find(p => p.code.toUpperCase() === code.toUpperCase());

  return (
    <div className="space-y-4">
      {!isSales && (fitMargin > 0 || gitMargin > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400 font-medium">Margins from partner group:</span>
          <span className="font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
            FIT {fitMargin}%
          </span>
          <span className="font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
            GIT {gitMargin}%
          </span>
        </div>
      )}

      {rooms.map((room: any, rIdx: number) => {
        const roomKey    = room.id ?? `room-${rIdx}`;
        const isExpanded = expanded[roomKey] !== false;
        const seasons: any[] = Array.isArray(room.seasons) && room.seasons.length > 0
          ? room.seasons
          : [{ name: 'Default', dateFrom: '', dateTo: '', nettPayable: room.nettPayable ?? {}, fit: room.fit ?? {}, git: room.git ?? {} }];
        const detectedInclusions: DetectedInclusion[] = room.detectedInclusions ?? [];

        return (
          <div key={roomKey} className="border border-slate-200 rounded-xl overflow-hidden">
            <button
              className="w-full flex items-center gap-2.5 px-4 py-3 bg-slate-50 border-b border-slate-200 hover:bg-slate-100 transition-colors text-left"
              onClick={() => setExpanded(p => ({ ...p, [roomKey]: !isExpanded }))}
            >
              <BedDouble className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-sm font-semibold text-slate-800 flex-1">
                {room.roomTypeName || `Room ${rIdx + 1}`}
              </span>
              <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                {detectedInclusions.map((det: DetectedInclusion) => (
                  <span key={det.code} className={cn(
                    'text-[9px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider',
                    BADGE_COLOURS[det.color] ?? 'bg-slate-100 text-slate-600 border-slate-200',
                  )}>
                    {det.code}
                  </span>
                ))}
                <span className="text-[11px] text-slate-400">
                  {seasons.length} season{seasons.length !== 1 ? 's' : ''}
                </span>
                {isExpanded
                  ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                }
              </div>
            </button>

            {isExpanded && (
              <>
                {detectedInclusions.length > 0 && (
                  <div className="px-4 py-3 bg-emerald-50/60 border-b border-emerald-100 flex flex-wrap items-start gap-2">
                    <Utensils className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="flex flex-wrap gap-2 flex-1">
                      {detectedInclusions.map((det: DetectedInclusion) => {
                        const inv = resolveMealPlan(det.code);
                        const mealsToShow = inv?.items && inv.items.length > 0 ? inv.items : det.meals;
                        return (
                          <div key={det.code} className={cn(
                            'inline-flex items-center gap-1.5 text-[10px] font-medium px-2 py-1 rounded border',
                            BADGE_COLOURS[det.code] ?? BADGE_COLOURS[det.color] ?? 'bg-slate-100 text-slate-600 border-slate-200',
                          )}>
                            <span className="font-bold">{det.code}</span>
                            {inv?.name && <span className="opacity-70">· {inv.name}</span>}
                            {mealsToShow.length > 0 && <span className="opacity-60">· {mealsToShow.join(' + ')}</span>}
                          </div>
                        );
                      })}
                    </div>
                    <span className="text-[10px] text-emerald-600 font-medium whitespace-nowrap">Included in rate</span>
                  </div>
                )}

                {room.description && (
                  <div className="px-4 py-3 bg-white border-b border-slate-100">
                    <p className="text-xs text-slate-500 leading-relaxed whitespace-pre-line">{room.description}</p>
                  </div>
                )}

                {seasons.map((season: any, sIdx: number) => {
                  const nett = season.nettPayable ?? {};
                  const fit  = season.fit ?? {};
                  const git  = season.git ?? {};
                  const hasData = Object.keys(nett).some(t => Number(nett[t]) > 0);
                  const sortedTiers = Object.keys(nett).sort((a, b) => {
                    const ai = inventoryRoomTypes.findIndex(rt => rt.name.toLowerCase() === a.toLowerCase());
                    const bi = inventoryRoomTypes.findIndex(rt => rt.name.toLowerCase() === b.toLowerCase());
                    return (ai === -1 ? 9999 : inventoryRoomTypes[ai].sortOrder) -
                           (bi === -1 ? 9999 : inventoryRoomTypes[bi].sortOrder) ||
                           a.localeCompare(b);
                  });

                  return (
                    <div key={sIdx} className={cn('bg-white', sIdx < seasons.length - 1 && 'border-b border-slate-100')}>
                      {(seasons.length > 1 || season.name !== 'Default') && (
                        <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-slate-50/50 border-b border-slate-50">
                          <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="text-[11px] font-medium text-slate-600">{season.name}</span>
                          {(season.dateFrom || season.dateTo) && (
                            <span className="ml-auto text-[10px] text-slate-400">
                              {fmtDate(season.dateFrom)} → {fmtDate(season.dateTo)}
                            </span>
                          )}
                        </div>
                      )}
                      {!hasData ? (
                        <p className="text-center text-[11px] text-slate-300 py-3 italic">No rates entered</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs min-w-[400px]">
                            <thead><RateTableHead currency={currency} hideNett={isSales} /></thead>
                            <tbody>
                              {sortedTiers.map((tier, tIdx) => {
                                const nv = Number(nett[tier] ?? 0);
                                const fv = Number(fit[tier] ?? 0) || (nv ? calcFIT(nv, fitMargin) : 0);
                                const gv = Number(git[tier] ?? 0) || (nv ? calcGIT(nv, gitMargin) : 0);
                                return (
                                  <tr key={tier} className={cn('border-b border-slate-50 last:border-0', tIdx % 2 ? 'bg-slate-50/40' : 'bg-white')}>
                                    <td className="px-4 py-2 font-medium text-slate-700">{tier}</td>
                                    {!isSales && (
                                      <td className="px-2 py-1.5 min-w-[90px]"><NetCell value={nv || null} currency={currency} /></td>
                                    )}
                                    <td className="px-2 py-1.5 min-w-[100px]">
                                      <PriceCell amount={fv} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                                    </td>
                                    <td className="px-2 py-1.5 min-w-[100px]">
                                      <PriceCell amount={gv} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        );
      })}

      {(vendor.singleSupplementPct || vendor.extraBedRate || vendor.focEveryNRooms) && (
        <div className="flex flex-wrap gap-3">
          {vendor.singleSupplementPct != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-lg border border-slate-200 text-xs">
              <span className="text-slate-500">Single Supplement</span>
              <span className="font-semibold text-slate-700">{vendor.singleSupplementPct}%</span>
            </div>
          )}
          {vendor.extraBedRate != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-lg border border-slate-200 text-xs">
              <span className="text-slate-500">Extra Bed</span>
              <span className="font-semibold text-slate-700">{Number(vendor.extraBedRate).toLocaleString()} {currency}</span>
            </div>
          )}
          {vendor.focEveryNRooms != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 rounded-lg border border-emerald-200 text-xs text-emerald-700">
              FOC every <strong>{vendor.focEveryNRooms}</strong> rooms
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Meals & Services Tab ──────────────────────────────────────────────────────
export function MealsTab({
  vendor, fitMargin, gitMargin, toUsd, currency,
}: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const isSales  = useIsSales();   // Sales dept: no Nett column
  const meals    = (vendor.mealExtraServices ?? []) as any[];
  const extra    = ((vendor.additionalProducts ?? []) as any[]).filter((p: any) => p.unit !== '__package__');
  const mealRows = meals.filter(m => !m.routeType && !m.vehicleType);

  if (mealRows.length === 0 && extra.length === 0) {
    return <EmptyState icon={<Utensils className="w-8 h-8" />} text="No meals or services configured." />;
  }

  return (
    <div className="space-y-4">
      {mealRows.length > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
            <Utensils className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex-1">Meals & Services</span>
            <span className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-500">
              {mealRows.length}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[520px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Service</th>
                  <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Unit</th>
                  {!isSales && (
                    <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Net ({currency})</th>
                  )}
                  <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                  <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                  <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-400 uppercase text-center">Mand.</th>
                </tr>
              </thead>
              <tbody>
                {mealRows.map((m: any, idx: number) => {
                  const nv = Number(m.nettRate ?? 0);
                  const fv = Number(m.fitRate ?? 0) || (nv ? calcFIT(nv, fitMargin) : 0);
                  const gv = Number(m.gitRate ?? 0) || (nv ? calcGIT(nv, gitMargin) : 0);
                  return (
                    <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 ? 'bg-slate-50/40' : 'bg-white')}>
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-slate-800">{m.name}</span>
                      </td>
                      <td className="px-3 py-2 text-center text-slate-500">{m.unit || '—'}</td>
                      {!isSales && (
                        <td className="px-2 py-1.5 min-w-[80px]"><NetCell value={nv || null} currency={currency} /></td>
                      )}
                      <td className="px-2 py-1.5 min-w-[100px]">
                        <PriceCell amount={fv} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                      </td>
                      <td className="px-2 py-1.5 min-w-[100px]">
                        <PriceCell amount={gv} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
                      </td>
                      <td className="px-3 py-2 text-center">
                        {m.mandatory
                          ? <span className="w-5 h-5 rounded bg-emerald-100 inline-flex items-center justify-center"><Check className="w-3 h-3 text-emerald-600" /></span>
                          : <span className="text-slate-200">—</span>
                        }
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {extra.length > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
            <Tag className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Additional Products</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[440px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Product</th>
                  <th className="px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Unit</th>
                  <th className="px-3 py-2 text-[10px] font-semibold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                  <th className="px-3 py-2 text-[10px] font-semibold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                </tr>
              </thead>
              <tbody>
                {extra.map((p: any, idx: number) => (
                  <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 ? 'bg-slate-50/40' : 'bg-white')}>
                    <td className="px-4 py-2.5 font-medium text-slate-800">{p.name}</td>
                    <td className="px-3 py-2 text-center text-slate-500">{p.unit || '—'}</td>
                    <td className="px-2 py-1.5 min-w-[100px]">
                      <PriceCell amount={Number(p.fitRate) || 0} currency={p.currency || currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                    </td>
                    <td className="px-2 py-1.5 min-w-[100px]">
                      <PriceCell amount={Number(p.gitRate) || 0} currency={p.currency || currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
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

// ── Packages Tab ──────────────────────────────────────────────────────────────
// ── Packages Tab ──────────────────────────────────────────────────────────────
export function PackagesTab({
  vendor, fitMargin, gitMargin, toUsd, currency,
}: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const isSales = useIsSales();   // Sales dept: no Nett column
  const pkgs = ((vendor as any).additionalProducts ?? []).filter((p: any) => p.unit === '__package__');

  if (pkgs.length === 0) {
    return <EmptyState icon={<Package className="w-8 h-8" />} text="No packages configured." />;
  }

  // Validity helpers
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

      {/* ── Expiry banners — same pattern as services ── */}
      {expiredPkgs.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-red-50 border border-red-200 rounded-xl">
          <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-red-700 mb-1">
              {expiredPkgs.length === 1
                ? '1 package has expired'
                : `${expiredPkgs.length} packages have expired`}
            </p>
            <p className="text-[11px] text-red-500 leading-relaxed">
              The following package{expiredPkgs.length !== 1 ? 's are' : ' is'} past their validity date and{' '}
              <span className="font-semibold">should not be used for new bookings</span> until updated:{' '}
              <span className="font-mono font-semibold">
                {expiredPkgs.map((p: any) => p.name || 'Unnamed').join(', ')}
              </span>
            </p>
          </div>
        </div>
      )}

      {expiringSoonPkgs.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-amber-700 mb-1">
              {expiringSoonPkgs.length === 1
                ? '1 package expires within 14 days'
                : `${expiringSoonPkgs.length} packages expire within 14 days`}
            </p>
            <p className="text-[11px] text-amber-600 leading-relaxed">
              <span className="font-mono font-semibold">
                {expiringSoonPkgs.map((p: any) => p.name || 'Unnamed').join(', ')}
              </span>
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
              isExpired      ? 'border-red-200'    :
              isExpiringSoon ? 'border-amber-200'   :
              'border-slate-200',
            )}
          >
            {/* Package header */}
            <div className={cn(
              'flex flex-wrap items-center gap-2.5 px-5 py-3.5 border-b',
              isExpired      ? 'bg-red-50 border-red-100'    :
              isExpiringSoon ? 'bg-amber-50 border-amber-100' :
              'bg-slate-50 border-slate-200',
            )}>
              <Package className={cn('w-4 h-4 shrink-0', isExpired ? 'text-red-400' : 'text-slate-400')} />
              <span className={cn('text-sm font-semibold flex-1', isExpired ? 'text-red-800' : 'text-slate-800')}>
                {pkg.name}
              </span>

              {/* Validity badge inline */}
              {hasDate && (
                <span className={cn(
                  'inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded border',
                  isExpired      ? 'bg-red-100 border-red-200 text-red-700'      :
                  isExpiringSoon ? 'bg-amber-100 border-amber-200 text-amber-700' :
                  'bg-emerald-50 border-emerald-200 text-emerald-700',
                )}>
                  <Calendar className="w-2.5 h-2.5" />
                  {pkg.validFrom && pkg.validUntil
                    ? `${fmtValidityDate(pkg.validFrom)} → ${fmtValidityDate(pkg.validUntil)}`
                    : pkg.validFrom
                    ? `From ${fmtValidityDate(pkg.validFrom)}`
                    : isExpired
                    ? `Expired ${fmtValidityDate(pkg.validUntil)}`
                    : `Until ${fmtValidityDate(pkg.validUntil)}`
                  }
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

            {/* Pricing table */}
            {Array.isArray(pkg.pricing) && pkg.pricing.length > 0 && (
              <div className={cn('px-5 py-4 border-b border-slate-100', isExpired && 'opacity-60')}>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[400px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Basis</th>
                        {!isSales && (
                          <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Net ({currency})</th>
                        )}
                        <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                        <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pkg.pricing.map((row: any, idx: number) => {
                        const nett = Number(row.nett ?? 0);
                        const fit  = Number(row.fit  ?? 0) || (nett ? calcFIT(nett, fitMargin) : 0);
                        const git  = Number(row.git  ?? 0) || (nett ? calcGIT(nett, gitMargin) : 0);
                        return (
                          <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40')}>
                            <td className={cn('px-4 py-2.5 font-medium', isExpired ? 'text-red-400 line-through' : 'text-slate-700')}>{row.label || '—'}</td>
                            {!isSales && (
                              <td className="px-2 py-1.5 min-w-[80px]"><NetCell value={nett || null} currency={currency} /></td>
                            )}
                            <td className="px-2 py-1.5 min-w-[100px]">
                              <PriceCell amount={fit} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                            </td>
                            <td className="px-2 py-1.5 min-w-[100px]">
                              <PriceCell amount={git} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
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

            {/* Assigned room */}
            {pkg.assignedRoom?.roomType && (
              <div className="px-5 py-4 border-b border-slate-100">
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-3">Assigned Room · per night</p>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                    <BedDouble className="w-4 h-4 text-slate-400" />
                    {[pkg.assignedRoom.roomName, pkg.assignedRoom.roomType].filter(Boolean).join(' · ')}
                  </span>
                  {!isSales && (
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                      Nett <NetCell value={Number(pkg.assignedRoom.nett) || null} currency={currency} />
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 text-[10px] text-amber-600">
                    FIT <PriceCell amount={Number(pkg.assignedRoom.fit ?? 0)} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-blue-600">
                    GIT <PriceCell amount={Number(pkg.assignedRoom.git ?? 0)} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
                  </div>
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
                    {pkg.assignedRoom?.roomType && packageDayHasRoom(dIdx, pkg.days.length) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-600">
                        <BedDouble className="w-3 h-3" />
                        {[pkg.assignedRoom.roomName, pkg.assignedRoom.roomType].filter(Boolean).join(' · ')}
                      </span>
                    )}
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

// ── Airline Pricing Tab ───────────────────────────────────────────────────────

interface AirlineSectorRow {
  sectorName: string;
  from: string;
  to: string;
  validFrom: string | null;
  validUntil: string | null;
  sellingNPR: number;
  sellingUSD: number;
  agentSellingNPR: number;
  agentSellingUSD: number;
}

function buildSectorsFromAirlineV2(sectors: any[]): AirlineSectorRow[] {
  return sectors.map((s: any) => {
    const parts = (s.sectorName ?? '').split('-');
    return {
      sectorName:     s.sectorName ?? '',
      from:           parts[0]?.trim() ?? '???',
      to:             parts[1]?.trim() ?? '???',
      validFrom:      s.validFrom ?? null,
      validUntil:     s.validUntil ?? null,
      sellingNPR:     Number(s.economySellingNPR ?? 0),
      sellingUSD:     Number(s.economySellingUSD ?? 0),
      agentSellingNPR: Number(s.commissionSellingNPR ?? 0),
      agentSellingUSD: Number(s.commissionSellingUSD ?? 0),
    };
  });
}

function ValidityBadgeInline({ validFrom, validUntil }: { validFrom?: string | null; validUntil?: string | null }) {
  if (!validFrom && !validUntil) return null;
  const now = new Date();
  const end = validUntil ? new Date(validUntil) : null;
  const isExpired = end ? end < now : false;
  const isExpiringSoon = end && !isExpired
    ? (end.getTime() - now.getTime()) < 30 * 24 * 60 * 60 * 1000
    : false;

  const cls = isExpired
    ? 'bg-red-50 text-red-700 border-red-200'
    : isExpiringSoon
    ? 'bg-amber-50 text-amber-700 border-amber-200'
    : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  const label = validFrom && validUntil
    ? `${fmtDate(validFrom)} → ${fmtDate(validUntil)}`
    : validFrom
    ? `From ${fmtDate(validFrom)}`
    : validUntil
    ? (isExpired ? `Expired ${fmtDate(validUntil)}` : `Until ${fmtDate(validUntil)}`)
    : '';

  return (
    <span className={cn('inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded border', cls)}>
      <Calendar className="w-2.5 h-2.5" />
      {label}
    </span>
  );
}

function AirlineAmountCell({ nprAmount, usdAmount, currency }: { nprAmount: number; usdAmount: number; currency: string }) {
  const getCurrSymbol = (c: string) => c === 'USD' ? '$' : c === 'NPR' ? 'Rs.' : c;
  if (!nprAmount && !usdAmount) {
    return <span className="text-slate-300 text-xs">—</span>;
  }
  return (
    <div className="text-right">
      {usdAmount > 0 && (
        <p className="text-xs font-semibold text-slate-800 ">${usdAmount.toLocaleString()}</p>
      )}
      <p className="text-[10px] text-slate-400 font-mono">
        {getCurrSymbol(currency)}{nprAmount.toLocaleString()}
      </p>
    </div>
  );
}

function AirlineServicePricingTable({ svc }: { svc: any }) {
  const v2: any = svc.airlineV2 ?? null;
  const v2Sectors: any[] = v2?.sectors ?? [];

  if (v2Sectors.length === 0) return null;

  const sectors = buildSectorsFromAirlineV2(v2Sectors);
  const isCommission = (v2?.serviceType ?? '') === 'commission';
  const currency: string = v2Sectors[0]?.currency ?? 'NPR';

  const groupCode = svc.partnerGroupCode ?? '';
  const airlineType: string | undefined = groupCode.startsWith('AIR-F')
    ? 'foreigner'
    : groupCode.startsWith('AIR-L')
    ? 'local'
    : (v2?.airlineType ?? undefined);

  const typeBadgeCls = airlineType === 'foreigner'
    ? 'bg-sky-50 text-sky-700 border-sky-200'
    : airlineType === 'local'
    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
    : 'bg-slate-50 text-slate-600 border-slate-200';

  const serviceTypeBadgeCls = isCommission
    ? 'bg-violet-50 text-violet-700 border-violet-200'
    : 'bg-slate-50 text-slate-600 border-slate-200';

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden">
      {/* Service header */}
      <div className="flex items-center gap-3 px-4 py-3 bg-sky-50 border-b border-sky-100">
        <div className="w-7 h-7 rounded-lg bg-sky-600 flex items-center justify-center shrink-0">
          <Package className="w-3.5 h-3.5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-sky-900 truncate">{svc.name}</p>
          {svc.partnerGroupName && (
            <p className="text-[10px] text-sky-600 mt-0.5">{svc.partnerGroupName}</p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          {airlineType && (
            <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded border capitalize', typeBadgeCls)}>
              {airlineType}
            </span>
          )}
          <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded border capitalize', serviceTypeBadgeCls)}>
            {isCommission ? 'Commission' : 'Non-commission'}
          </span>
          <span className="text-[10px] font-mono text-sky-500 bg-sky-100 px-2 py-1 rounded border border-sky-200">
            {svc.code}
          </span>
        </div>
      </div>

      {/* Pricing table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-white border-b border-slate-100">
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">SECTOR</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">VALIDITY</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-600 uppercase">SELLING PRICE</th>
              {isCommission && (
                <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-violet-600 uppercase">AGENT PRICE</th>
              )}
            </tr>
          </thead>
          <tbody>
            {sectors.map((s, idx) => (
              <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 ? 'bg-slate-50/40' : 'bg-white')}>
                <td className="px-4 py-3">
                  <span className="font-semibold font-mono text-slate-800 text-xs">
                    {s.from} → {s.to}
                  </span>
                </td>
                <td className="px-3 py-3">
                  <ValidityBadgeInline validFrom={s.validFrom} validUntil={s.validUntil} />
                </td>
                <td className="px-4 py-3">
                  <AirlineAmountCell nprAmount={s.sellingNPR} usdAmount={s.sellingUSD} currency={currency} />
                </td>
                {isCommission && (
                  <td className="px-4 py-3">
                    <AirlineAmountCell nprAmount={s.agentSellingNPR} usdAmount={s.agentSellingUSD} currency={currency} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AirlinePricingTab({
  vendor, linkedServiceVendor,
}: {
  vendor: Vendor;
  fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
  linkedServiceVendor?: any | null;
}) {
  const services: any[] = linkedServiceVendor?.linkedServices?.length
    ? linkedServiceVendor.linkedServices
    : linkedServiceVendor
    ? [linkedServiceVendor]
    : [];

  const servicesWithData = services.filter(svc => (svc.airlineV2?.sectors ?? []).length > 0);

  if (servicesWithData.length === 0) {
    return (
      <div className="space-y-4">
        {services.length > 0 && (
          <div className="flex items-center gap-3 p-4 bg-sky-50 border border-sky-200 rounded-xl">
            <div className="w-8 h-8 rounded-lg bg-sky-600 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-sky-900">
                {services.length === 1 ? 'Linked Airline Service' : `${services.length} Linked Airline Services`}
              </p>
              <p className="text-sm font-medium text-sky-800 truncate">
                {services.map((s: any) => s.name).join(', ')}
              </p>
            </div>
          </div>
        )}
        <EmptyState icon={<Package className="w-8 h-8" />} text="No sector fares configured." />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 p-4 bg-sky-50 border border-sky-200 rounded-xl">
        <div className="w-8 h-8 rounded-lg bg-sky-600 flex items-center justify-center shrink-0">
          <Package className="w-4 h-4 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-sky-900">
            {services.length === 1 ? 'Linked Airline Service' : `${services.length} Linked Airline Services`}
          </p>
          <p className="text-sm font-medium text-sky-800 truncate">
            {services.map((s: any) => s.name).join(', ')}
          </p>
        </div>
      </div>

      {servicesWithData.map((svc: any, idx: number) => (
        <AirlineServicePricingTable key={svc.id ?? idx} svc={svc} />
      ))}
    </div>
  );
}