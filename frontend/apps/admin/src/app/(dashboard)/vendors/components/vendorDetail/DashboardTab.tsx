// vendor-detail/tabs/DashboardTab.tsx
'use client';

import React from 'react';
import {
  Hotel, Truck, Utensils, Package, Calendar, MapPin, Users,
  FileText, ShieldCheck, BadgePercent, Ban, TrendingUp,
  History, ChevronRight, RotateCcw, Clock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Vendor, VendorChangeLog } from '../../../../types/vendor';
import {
  SectionCard, StatCard, ProgressBar, KV, fmtDate, fmtRelative,
  CHANGE_TYPE_CFG, VEHICLE_TYPES, ROUTE_TYPES, parseTransportGrid,
} from './Shared';
import { getCurrSymbol } from '@/app/(dashboard)/vendors/components/vendorShared';

interface Props {
  vendor: Vendor;
  fitMargin: number;
  gitMargin: number;
  toUsd: (v: number) => number | null;
  currency: string;
  recentLogs: VendorChangeLog[];
  onViewAllLogs: () => void;
  /** Recent Activity is a change-log view — Super Admin only. */
  showRecentActivity?: boolean;
  linkedServiceVendor?: any | null;
}

export function DashboardTab({
  vendor, fitMargin, gitMargin, toUsd, currency, recentLogs, onViewAllLogs, linkedServiceVendor,
  showRecentActivity = true,
}: Props) {
  const catName     = vendor.category?.name ?? '';
  const isHotel     = catName === 'Hotel / Lodge';
  const isTransport = catName === 'Transport';
  const isAirline   = catName === 'Airline';

  const hotelRooms    = ((vendor as any).hotelRooms ?? []) as any[];
  const roomTypes     = (vendor.roomTypeRates ?? []) as any[];
  const meals         = (vendor.mealExtraServices ?? []) as any[];
  const mealRows      = meals.filter((m: any) => !m.routeType && !m.vehicleType);
  const extra         = ((vendor as any).additionalProducts ?? []) as any[];
  const pkgs          = extra.filter((p: any) => p.unit === '__package__');
  const childPolicies = ((vendor as any).childPricing ?? []) as any[];
  const cancelPols    = (vendor.cancellationPolicy ?? []) as any[];
  const agentPricing  = (vendor.agentPricing ?? []) as any[];
  const docs          = [
    vendor.docPanVat, vendor.docCompanyReg, vendor.docTaxClearance,
    vendor.docMasterAgreement, vendor.docBusinessLicense, (vendor as any).docInsurance,
  ].filter(Boolean);

  const vehicleDetails = {
    vehicleNumber:    (vendor as any).vehicleNumber,
    vehicleTypeName:  (vendor as any).vehicleTypeName,
    roadCaptainName:  (vendor as any).roadCaptainName,
    roadCaptainPhone: (vendor as any).roadCaptainPhone,
  };

  // Transport grid
  const transportVendorRates: any[] = (
    ((vendor as any).transportVendorRates?.length > 0
      ? (vendor as any).transportVendorRates
      : linkedServiceVendor?.transportVendorRates) ?? []
  );

  const transportGrid = isTransport
    ? (transportVendorRates.length > 0
        ? (() => {
            const grid: Record<string, Record<string, { nett: number; fit: number; git: number }>> = {};
            for (const r of transportVendorRates) {
              const routeKey   = r.serviceName   ?? r.routeType   ?? '';
              const vehicleKey = r.vehicleTypeName ?? r.vehicleType ?? '';
              if (!routeKey || !vehicleKey) continue;
              if (!grid[routeKey]) grid[routeKey] = {};
              grid[routeKey][vehicleKey] = {
                nett: Number(r.totalUsd ?? r.nettUsd ?? 0), fit: 0, git: 0,
              };
            }
            return grid;
          })()
        : parseTransportGrid(meals))
    : {};

  const configuredRoutes = Object.values(transportGrid).reduce(
    (acc, vmap) => acc + Object.values(vmap).filter(r => r.nett > 0).length, 0,
  );

  // Airline sectors
  const sectorMap: Record<string, boolean> = {};
  if (isAirline) {
    for (const row of meals) {
      const m = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})/i);
      if (m) sectorMap[`${m[1]}-${m[2]}`] = true;
    }
  }

  const pricedRooms = roomTypes.filter((r: any) => {
    const seasons = Array.isArray(r.seasons) ? r.seasons : [{ nettPayable: r.nettPayable ?? {} }];
    return seasons.some((s: any) => Object.values(s.nettPayable ?? {}).some((v: any) => Number(v) > 0));
  });

  let maxFit = 0, minFit = Infinity;
  for (const room of roomTypes) {
    const seasons = Array.isArray(room.seasons) ? room.seasons : [{ fit: room.fit ?? {} }];
    for (const s of seasons) {
      for (const v of Object.values(s.fit ?? {})) {
        const n = Number(v);
        if (n > maxFit) maxFit = n;
        if (n > 0 && n < minFit) minFit = n;
      }
    }
  }
  if (minFit === Infinity) minFit = 0;

  let contractDaysRemaining: number | null = null;
  if (vendor.contractEnd) {
    contractDaysRemaining = Math.round(
      (new Date(vendor.contractEnd).getTime() - Date.now()) / 86400000,
    );
  }

  const fmtMoney = (v: number) => {
    if (!v) return '—';
    const usd = toUsd(v);
    if (usd !== null) return `$${Math.ceil(usd).toLocaleString()}`;
    return `${getCurrSymbol(currency)} ${v.toLocaleString()}`;
  };

  return (
    <div className="space-y-4">

      {/* ── Hotel stats ── */}
      {isHotel && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Room Types"     value={hotelRooms.length}  sub={`${pricedRooms.length} priced`}
              icon={<Hotel className="w-4 h-4" />}    colorCls="text-sky-700"     bgCls="bg-sky-50"     borderCls="border-sky-200" />
            <StatCard label="Rate Entries"   value={roomTypes.length}   sub="Across all seasons"
              icon={<Calendar className="w-4 h-4" />}  colorCls="text-violet-700"  bgCls="bg-violet-50"  borderCls="border-violet-200" />
            <StatCard label="Meals & Extras" value={mealRows.length}
              sub={mealRows.filter((m: any) => m.mandatory).length > 0 ? `${mealRows.filter((m: any) => m.mandatory).length} mandatory` : 'None mandatory'}
              icon={<Utensils className="w-4 h-4" />}  colorCls="text-amber-700"   bgCls="bg-amber-50"   borderCls="border-amber-200" />
            <StatCard label="Packages"       value={pkgs.length}
              sub={pkgs.filter((p: any) => p.days?.length > 0).length > 0 ? `${pkgs.filter((p: any) => p.days?.length > 0).length} with itinerary` : 'None added'}
              icon={<Package className="w-4 h-4" />}   colorCls="text-emerald-700" bgCls="bg-emerald-50" borderCls="border-emerald-200" />
          </div>

          {maxFit > 0 && (
            <SectionCard title="FIT Pricing Range" icon={<TrendingUp className="w-3.5 h-3.5" />}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-500 font-medium">Min FIT</span>
                <span className="text-xs text-slate-500 font-medium">Max FIT</span>
              </div>
              <div className="flex items-center gap-3 mb-1.5">
                <span className="text-sm font-bold text-amber-700 tabular-nums">{fmtMoney(minFit)}</span>
                <div className="flex-1 h-2 bg-amber-100 rounded-full overflow-hidden">
                  <div className="h-full w-full bg-amber-400 rounded-full" />
                </div>
                <span className="text-sm font-bold text-amber-700 tabular-nums">{fmtMoney(maxFit)}</span>
              </div>
              {currency !== 'USD' && maxFit > 0 && (
                <p className="text-[10px] text-slate-400">
                  {getCurrSymbol(currency)} {minFit.toLocaleString()} – {getCurrSymbol(currency)} {maxFit.toLocaleString()} ({currency})
                </p>
              )}
            </SectionCard>
          )}
        </>
      )}

      {/* ── Transport stats ── */}
      {isTransport && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <StatCard label="Route Combos"   value={configuredRoutes}
            sub={`Of ${ROUTE_TYPES.length * VEHICLE_TYPES.length} possible`}
            icon={<Truck className="w-4 h-4" />}   colorCls="text-emerald-700" bgCls="bg-emerald-50" borderCls="border-emerald-200" />
          <StatCard label="Route Types"    value={Object.keys(transportGrid).length}
            sub="With at least one rate"
            icon={<MapPin className="w-4 h-4" />}   colorCls="text-sky-700"     bgCls="bg-sky-50"     borderCls="border-sky-200" />
          <StatCard label="Child Brackets" value={childPolicies.length}
            sub={childPolicies.length > 0 ? `Ages ${Math.min(...childPolicies.map((b: any) => b.ageFrom ?? 0))}–${Math.max(...childPolicies.map((b: any) => b.ageTo ?? 0))}` : 'None'}
            icon={<Users className="w-4 h-4" />}   colorCls="text-violet-700"  bgCls="bg-violet-50"  borderCls="border-violet-200" />
        </div>
      )}

      {/* ── Airline stats ── */}
      {isAirline && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Sectors"         value={Object.keys(sectorMap).length} sub="Route pairs"
            icon={<Package className="w-4 h-4" />} colorCls="text-violet-700" bgCls="bg-violet-50" borderCls="border-violet-200" />
          <StatCard label="Add-on Products" value={extra.length}                  sub="Ancillaries"
            icon={<Package className="w-4 h-4" />} colorCls="text-amber-700"  bgCls="bg-amber-50"  borderCls="border-amber-200" />
          <StatCard label="Child Brackets"  value={childPolicies.length}
            icon={<Users className="w-4 h-4" />}   colorCls="text-sky-700"    bgCls="bg-sky-50"    borderCls="border-sky-200" />
          <StatCard label="Cancel Tiers"    value={cancelPols.length}
            icon={<Ban className="w-4 h-4" />}     colorCls="text-red-700"    bgCls="bg-red-50"    borderCls="border-red-200" />
        </div>
      )}

      {/* ── Default (other categories) stats ── */}
      {!isHotel && !isTransport && !isAirline && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Services"       value={mealRows.length}
            icon={<Utensils className="w-4 h-4" />}  colorCls="text-amber-700"   bgCls="bg-amber-50"   borderCls="border-amber-200" />
          <StatCard label="Child Brackets" value={childPolicies.length}
            icon={<Users className="w-4 h-4" />}     colorCls="text-sky-700"     bgCls="bg-sky-50"     borderCls="border-sky-200" />
          <StatCard label="Cancel Tiers"   value={cancelPols.length}
            icon={<Ban className="w-4 h-4" />}       colorCls="text-red-700"     bgCls="bg-red-50"     borderCls="border-red-200" />
          <StatCard label="Documents"      value={`${docs.length}/6`}
            icon={<FileText className="w-4 h-4" />}  colorCls="text-emerald-700" bgCls="bg-emerald-50" borderCls="border-emerald-200" />
        </div>
      )}

      {/* ── Policies + Compliance ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SectionCard title="Policies" icon={<ShieldCheck className="w-3.5 h-3.5" />}>
          <div className="space-y-4">
            {[
              { label: 'Child brackets',      value: childPolicies.length, max: 5,  bar: 'bg-sky-500' },
              { label: 'Cancellation tiers',  value: cancelPols.length,    max: 5,  bar: 'bg-red-500' },
              { label: 'Agent pricing rules', value: agentPricing.length,  max: 10, bar: 'bg-violet-500', hide: agentPricing.length === 0 },
            ].filter(r => !r.hide).map(r => (
              <div key={r.label}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-slate-500">{r.label}</span>
                  <span className="text-xs font-semibold text-slate-700">{r.value}</span>
                </div>
                <ProgressBar value={r.value} max={r.max} colorCls={r.bar} />
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Compliance & Contract" icon={<FileText className="w-3.5 h-3.5" />}>
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-slate-500">KYC documents</span>
                <span className={cn('text-xs font-semibold', docs.length === 6 ? 'text-emerald-600' : 'text-amber-600')}>
                  {docs.length}/6
                </span>
              </div>
              <ProgressBar value={docs.length} max={6} colorCls={docs.length === 6 ? 'bg-emerald-500' : 'bg-amber-500'} />
            </div>
            {contractDaysRemaining !== null && (
              <div className={cn(
                'flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium',
                contractDaysRemaining < 0
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : contractDaysRemaining < 30
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700',
              )}>
                <span>Contract</span>
                <span className="font-semibold">
                  {contractDaysRemaining < 0
                    ? `Expired ${Math.abs(contractDaysRemaining)}d ago`
                    : `${contractDaysRemaining}d remaining`}
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <KV label="Start" value={fmtDate(vendor.contractStart)} />
              <KV label="End"   value={fmtDate(vendor.contractEnd)} />
            </div>
          </div>
        </SectionCard>
      </div>

      {/* ── Vehicle details (transport only) ── */}
      {isTransport && (vehicleDetails.vehicleNumber || vehicleDetails.vehicleTypeName || vehicleDetails.roadCaptainName) && (
        <SectionCard title="Vehicle Details" icon={<Truck className="w-3.5 h-3.5" />}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {vehicleDetails.vehicleNumber && (
              <KV label="Vehicle Number" value={vehicleDetails.vehicleNumber} mono />
            )}
            {vehicleDetails.vehicleTypeName && (
              <KV label="Vehicle Type" value={vehicleDetails.vehicleTypeName} />
            )}
            {vehicleDetails.roadCaptainName && (
              <KV label="Road Captain" value={vehicleDetails.roadCaptainName} />
            )}
            {vehicleDetails.roadCaptainPhone && (
              <KV label="RC Phone" value={vehicleDetails.roadCaptainPhone} />
            )}
          </div>
        </SectionCard>
      )}

      {/* ── Applied margins ── */}
      {(fitMargin > 0 || gitMargin > 0) && (
        <SectionCard title="Applied Margins" icon={<BadgePercent className="w-3.5 h-3.5" />}>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-500 mb-1">FIT Margin</p>
              <p className="text-2xl font-bold text-amber-700">{fitMargin}%</p>
              <p className="text-[10px] text-amber-400 mt-0.5">Individual traveller markup</p>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-blue-500 mb-1">GIT Margin</p>
              <p className="text-2xl font-bold text-blue-700">{gitMargin}%</p>
              <p className="text-[10px] text-blue-400 mt-0.5">Group inclusive tour markup</p>
            </div>
          </div>
        </SectionCard>
      )}

      {/* ── Recent activity (Super Admin only) ── */}
      {showRecentActivity && (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 bg-slate-50 border-b border-slate-100">
          <History className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex-1">Recent Activity</span>
          {recentLogs.length > 0 && (
            <button
              onClick={onViewAllLogs}
              className="flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              View All <ChevronRight className="w-3 h-3" />
            </button>
          )}
        </div>

        {recentLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-slate-400">
            <History className="w-6 h-6 mb-2 opacity-30" />
            <p className="text-xs font-medium">No activity recorded yet</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-50">
            {recentLogs.map(log => {
              const cfg      = CHANGE_TYPE_CFG[log.changeType];
              const LogIcon  = cfg.icon;
              const isRevert = !!(log as any).newData?.__revertOf;

              const buildDesc = (): string => {
                if (isRevert) return 'Reverted to earlier state';
                if (log.changeType === 'CREATE') return 'Vendor created';
                if (log.changeType === 'DELETE') return 'Vendor deleted';
                if (!log.changes?.length) return 'No changes recorded';
                const labels = log.changes.slice(0, 3).map((c: any) => c.field.replace(/([A-Z])/g, ' $1').toLowerCase());
                const suffix = log.changes.length > 3 ? ` +${log.changes.length - 3} more` : '';
                return `Updated ${labels.join(', ')}${suffix}`;
              };

              const userDisplay = log.changedByUser
                ? `${log.changedByUser.firstName} ${log.changedByUser.lastName}`.trim()
                : 'System';

              return (
                <div key={log.id} className="flex items-start gap-3 px-4 py-3.5 hover:bg-slate-50/60 transition-colors">
                  <div className={cn(
                    'w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 border',
                    isRevert ? 'bg-violet-50 border-violet-200' : cfg.badge,
                  )}>
                    {isRevert
                      ? <RotateCcw className="w-3 h-3 text-violet-600" />
                      : <LogIcon className="w-3 h-3" />
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cn(
                        'text-[10px] font-semibold px-1.5 py-0.5 rounded border uppercase tracking-wide',
                        isRevert ? 'bg-violet-50 text-violet-700 border-violet-200' : cfg.badge,
                      )}>
                        {isRevert ? 'Reverted' : cfg.label}
                      </span>
                      <span className="text-xs text-slate-700 font-medium leading-snug">{buildDesc()}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[11px] text-slate-500">{userDisplay}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-[11px] text-slate-400">{fmtRelative(log.createdAt as any)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {recentLogs.length > 0 && (
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/40">
            <button
              onClick={onViewAllLogs}
              className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors py-0.5"
            >
              View all logs →
            </button>
          </div>
        )}
      </div>
      )}
    </div>
  );
}