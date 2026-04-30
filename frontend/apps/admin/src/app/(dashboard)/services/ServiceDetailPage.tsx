'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Edit3, Trash2, AlertCircle,
  BadgePercent, Plane, Truck, Users, FileText,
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
import {
  useCurrencyConverter, getCurrSymbol, PriceCell, calcFIT, calcGIT,
} from '@/app/(dashboard)/vendors/components/vendorShared';
import { TransportPricingTab } from './components/TransportPricingTab';
import type { AirlineV2 } from './components/Servicesharedairlinev2';
import { AirlineV2RatesTab } from './components/Airlinev2ratestab';

// ── Types ─────────────────────────────────────────────────────────────────────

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
  fuelSurcharge?:   number;
  airportTax?:      number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

const STATUS_CFG: Record<string, { bar: string; badge: string; dot: string }> = {
  active:   { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  inactive: { bar: 'bg-stone-300',   badge: 'bg-stone-100 text-stone-500 border-stone-200',      dot: 'bg-stone-400'  },
  pending:  { bar: 'bg-amber-400',   badge: 'bg-amber-50 text-amber-700 border-amber-200',        dot: 'bg-amber-400'  },
};

const CATEGORY_EMOJI: Record<string, string> = {
  Transport:       '🚐',
  Airline:         '✈️',
  'Guide / Staff': '🧭',
  Permit:          '📋',
};

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md border', className)}>
      {children}
    </span>
  );
}

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
      <div className="text-stone-200 mb-3">{icon}</div>
      <p className="text-xs text-stone-400 font-medium">{text}</p>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col h-full animate-pulse bg-stone-50">
      <div className="h-[140px] bg-white border-b border-stone-200 shrink-0" />
      <div className="flex-1 p-5 space-y-4">
        {[80, 140, 220, 160].map((h, i) => (
          <div key={i} className="rounded-2xl bg-stone-100" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}

function NetCell({ value, currency }: { value: number | null | undefined; currency: string }) {
  const sym = getCurrSymbol(currency);
  if (!value) return <div className="rounded-lg px-2 py-1.5 text-xs text-center bg-stone-50 text-stone-300 border border-stone-100">—</div>;
  return (
    <div className="rounded-lg px-2 py-1.5 text-xs text-center bg-stone-50 text-stone-600 border border-stone-200 font-semibold tabular-nums">
      {sym} {value.toLocaleString()}
    </div>
  );
}

// ── Guide Staff Tab ───────────────────────────────────────────────────────────

function GuideStaffTab({ rates, usdRate }: { rates: GuideStaffRateRecord[]; usdRate: number | null }) {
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
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-stone-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Total Roles</p>
          <p className="text-3xl font-bold text-stone-900 tabular-nums">{rates.length}</p>
          <p className="text-[10px] text-stone-400">configured</p>
        </div>
        <div className="bg-gradient-to-br from-orange-50 to-amber-50 border border-orange-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-orange-400">Total (NPR)</p>
          <p className="text-3xl font-bold text-orange-700 tabular-nums">{Math.round(totalNpr).toLocaleString()}</p>
          <p className="text-[10px] text-orange-400">Nepali Rupees</p>
        </div>
        <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-500">Total (USD)</p>
          <p className="text-3xl font-bold text-emerald-700 tabular-nums">$ {totalUsd.toLocaleString()}</p>
          {usdRate && <p className="text-[10px] text-emerald-400">@ NPR {usdRate.toLocaleString()} / USD</p>}
        </div>
      </div>
      <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Role Rate Table</span>
          {usdRate && <span className="ml-auto text-[10px] font-semibold text-stone-400">1 USD = NPR {usdRate.toLocaleString()}</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[500px]">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-100">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Role</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Base Rate / Day</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">Markup</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">Rate w/ Markup</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-orange-600 uppercase">Total (NPR)</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Total (USD)</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((row, idx) => (
                <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                  <td className="px-4 py-2.5"><span className="text-sm font-semibold text-stone-800">{(row as any).roleName || <span className="text-stone-300">—</span>}</span></td>
                  <td className="px-3 py-2.5 text-right text-xs text-stone-600 tabular-nums">NPR {Number(row.paymentPerDay).toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right">
                    <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">{row.markupPercentage ?? 0}%</span>
                  </td>
                  <td className="px-3 py-2.5 text-right"><span className="text-xs font-semibold text-amber-700 tabular-nums">NPR {Math.round(row.baseRateWithMarkup ?? 0).toLocaleString()}</span></td>
                  <td className="px-3 py-2.5 text-right"><span className="text-xs font-bold text-orange-700 tabular-nums">{Math.round(row.totalNpr ?? 0).toLocaleString()}</span></td>
                  <td className="px-3 py-2.5 text-right">
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 tabular-nums">$ {(row.totalUsd ?? 0).toLocaleString()}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {rates.length > 1 && (
        <div className="flex items-center justify-between px-5 py-3.5 bg-stone-900 rounded-2xl text-white">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-400">Grand Total · {rates.length} roles</span>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-[10px] text-stone-400 font-medium">NPR</p>
              <p className="text-sm font-bold tabular-nums text-orange-300">{Math.round(totalNpr).toLocaleString()}</p>
            </div>
            <div className="w-px h-8 bg-stone-700" />
            <div className="text-right">
              <p className="text-[10px] text-stone-400 font-medium">USD</p>
              <p className="text-sm font-bold tabular-nums text-emerald-300">$ {totalUsd.toLocaleString()}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Permit Rates Tab ──────────────────────────────────────────────────────────

function PermitRatesTab({ rates, usdRate }: { rates: PermitRateRecord[]; usdRate: number | null }) {
  if (!rates || rates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center mb-4">
          <FileText className="w-6 h-6 text-rose-300" />
        </div>
        <p className="text-sm font-semibold text-stone-500 mb-1">No permit rates configured</p>
        <p className="text-xs text-stone-400">Edit this service to add permit pricing.</p>
      </div>
    );
  }
  const grandTotalUsd = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white border border-stone-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Total Permits</p>
          <p className="text-3xl font-bold text-stone-900 tabular-nums">{rates.length}</p>
        </div>
        <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-500">Grand Total (USD)</p>
          <p className="text-3xl font-bold text-emerald-700 tabular-nums">$ {grandTotalUsd.toLocaleString()}</p>
          {usdRate && <p className="text-[10px] text-emerald-400">@ NPR {usdRate.toLocaleString()} / USD</p>}
        </div>
      </div>
      <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Permit Rate Table</span>
          {usdRate && <span className="ml-auto text-[10px] font-semibold text-stone-400">1 USD = NPR {usdRate.toLocaleString()}</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[500px]">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-100">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Name</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Description</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Base (NPR)</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">Markup</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Selling (USD)</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((row, idx) => (
                <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                  <td className="px-4 py-2.5"><span className="text-sm font-semibold text-stone-800">{row.name}</span></td>
                  <td className="px-3 py-2.5"><span className="text-xs text-stone-400">{row.shortDescription || <span className="text-stone-200">—</span>}</span></td>
                  <td className="px-3 py-2.5 text-right"><span className="text-xs font-semibold text-stone-600 tabular-nums">{Number(row.basePrice).toLocaleString()}</span></td>
                  <td className="px-3 py-2.5 text-right">
                    <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-0.5">{row.markupPercentage}%</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 tabular-nums">$ {(row.totalUsd ?? 0).toLocaleString()}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Margin Tab ────────────────────────────────────────────────────────────────

function MarginTab({ group, catName }: { group: PartnerGroup | null; catName: string }) {
  if (!group) return <Empty icon={<BadgePercent className="w-8 h-8" />} text="No partner group assigned." />;
  const isMarkupOnly = catName === 'Permit' || catName === 'Guide / Staff' || catName === 'Transport';
  const isAirline    = catName === 'Airline';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {isAirline ? (
          <>
            <div className="rounded-2xl border bg-gradient-to-br from-violet-50 to-white border-violet-200 px-4 py-3 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-violet-400 opacity-60 mb-2">Service Type</p>
              <p className="text-xl font-bold text-violet-700">
                {group.serviceType === 'international' ? '🌐 International' : '📍 National'}
              </p>
            </div>
            <div className="rounded-2xl border bg-gradient-to-br from-amber-50 to-white border-amber-200 px-4 py-3 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-amber-400 opacity-60 mb-2">Fuel Surcharge</p>
              <p className="text-2xl font-bold text-amber-700 tabular-nums">{group.fuelSurcharge ?? 0}</p>
            </div>
            <div className="rounded-2xl border bg-gradient-to-br from-blue-50 to-white border-blue-200 px-4 py-3 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-blue-400 opacity-60 mb-2">Airport Tax</p>
              <p className="text-2xl font-bold text-blue-700 tabular-nums">{group.airportTax ?? 0}</p>
            </div>
          </>
        ) : isMarkupOnly ? (
          <div className="col-span-2 rounded-2xl border bg-gradient-to-br from-rose-50 to-white border-rose-200 text-rose-700 px-4 py-3 shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-widest opacity-60 mb-2">Markup %</p>
            <p className="text-2xl font-bold tabular-nums">{group.markupPercentage}%</p>
          </div>
        ) : (
          <>
            {[
              { label: 'FIT Margin', value: `${group.fitMargin}%`, sub: 'Individual traveller', cls: 'from-amber-50 border-amber-200 text-amber-700' },
              { label: 'GIT Margin', value: `${group.gitMargin}%`, sub: 'Group inclusive tour',  cls: 'from-blue-50 border-blue-200 text-blue-700'   },
            ].map(c => (
              <div key={c.label} className={cn('rounded-2xl border bg-gradient-to-br to-white px-4 py-3 shadow-sm', c.cls)}>
                <p className="text-[10px] font-bold uppercase tracking-widest opacity-60 mb-2">{c.label}</p>
                <p className="text-2xl font-bold tabular-nums">{c.value}</p>
                <p className="text-[10px] opacity-50 mt-0.5">{c.sub}</p>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

// ── Tab config ────────────────────────────────────────────────────────────────

type AnyTabId = 'transport_pricing' | 'airline_v2_rates' | 'guide_staff' | 'permit_rates' | 'margin';

function getTabsForCategory(name: string): { id: AnyTabId; label: string; icon: any }[] {
  if (name === 'Airline') return [
    { id: 'airline_v2_rates', label: 'Sector Fares',      icon: Plane        },
    { id: 'margin',           label: 'Partner & Margins',  icon: BadgePercent },
  ];
  if (name === 'Guide / Staff') return [
    { id: 'guide_staff', label: 'Guide / Staff Rates', icon: Users        },
    { id: 'margin',      label: 'Partner & Margins',   icon: BadgePercent },
  ];
  if (name === 'Permit') return [
    { id: 'permit_rates', label: 'Permit Rates',      icon: FileText     },
    { id: 'margin',       label: 'Partner & Margins', icon: BadgePercent },
  ];
  return [
    { id: 'transport_pricing', label: 'Transport Pricing', icon: Truck        },
    { id: 'margin',            label: 'Partner & Margins', icon: BadgePercent },
  ];
}

// ── Main component ────────────────────────────────────────────────────────────

interface ServiceDetailPageProps {
  serviceId: string;
  onDeleted?: () => void;
}

export default function ServiceDetailPage({ serviceId, onDeleted }: ServiceDetailPageProps) {
  const router = useRouter();

  const [service,       setService]       = useState<Service | null>(null);
  const [group,         setGroup]         = useState<PartnerGroup | null>(null);
  const [usdRate,       setUsdRate]       = useState<number | null>(null);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting,      setDeleting]      = useState(false);
  const [activeTab,     setActiveTab]     = useState<AnyTabId>('transport_pricing');

  const load = useCallback(async () => {
    if (!serviceId) return;
    setLoading(true); setError(null);
    try {
      const [svc, usd] = await Promise.all([
        serviceApi.get(serviceId),
        serviceInventoryApi.getUSDRate().catch(() => null),
      ]);
      setService(svc);
      setUsdRate(usd as number | null);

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
    if (name === 'Airline')        setActiveTab('airline_v2_rates');
    else if (name === 'Guide / Staff') setActiveTab('guide_staff');
    else if (name === 'Permit')    setActiveTab('permit_rates');
    else                           setActiveTab('transport_pricing');
  }, [service?.id]);

  const handleDelete = async () => {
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

  const currency  = 'USD';
  const fitMargin = Number(group?.fitMargin ?? 0);
  const gitMargin = Number(group?.gitMargin ?? 0);
  const { toUsd } = useCurrencyConverter(currency, usdRate);

  if (loading) return <LoadingSkeleton />;

  if (error || !service) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="bg-white rounded-2xl border border-red-200 px-8 py-10 text-center max-w-sm shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-stone-800 mb-1">Failed to load service</p>
          <p className="text-xs text-stone-500 mb-5">{error ?? 'Service not found.'}</p>
          <button onClick={load} className="px-5 py-2 bg-slate-900 text-white text-sm rounded-xl hover:bg-slate-700 transition-colors">Try again</button>
        </div>
      </div>
    );
  }

  const catName   = service.category?.name ?? '';
  const catEmoji  = CATEGORY_EMOJI[catName] ?? '🚐';
  const statusCfg = STATUS_CFG[service.status] ?? STATUS_CFG.pending;
  const tabs      = getTabsForCategory(catName);

  // Pull airlineV2 from the service response
  const airlineV2 = (service as any).airlineV2 as AirlineV2 | null | undefined;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-stone-50">

      {/* Header */}
      <div className="shrink-0 bg-white border-b border-stone-200 shadow-sm">
        <div className={cn('h-0.5 w-full', statusCfg.bar)} />
        <div className="flex items-start gap-3 px-4 sm:px-5 py-3.5">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-stone-100 to-stone-200 border border-stone-200 flex items-center justify-center text-xl shrink-0 shadow-sm">
            {catEmoji}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <h1 className="text-sm sm:text-base font-bold text-stone-900 leading-tight">{service.name}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span className="text-[10px] font-mono text-stone-400 bg-stone-50 px-1.5 py-0.5 rounded border border-stone-200">{service.code}</span>
              <Chip className={
                catName === 'Transport'     ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                catName === 'Airline'       ? 'bg-violet-50 text-violet-700 border-violet-200'    :
                catName === 'Permit'        ? 'bg-rose-50 text-rose-700 border-rose-200'          :
                                              'bg-orange-50 text-orange-700 border-orange-200'
              }>
                {catName}
              </Chip>
              <span className={cn('inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize', statusCfg.badge)}>
                <span className={cn('w-1.5 h-1.5 rounded-full', statusCfg.dot)} />
                {service.status}
              </span>
              {group && (
                <span className="text-[10px] font-medium text-stone-500 bg-stone-50 border border-stone-200 px-1.5 py-0.5 rounded">{group.name}</span>
              )}
              {/* Show airline V2 service type badge */}
              {catName === 'Airline' && airlineV2?.serviceType && (
                <span className={cn(
                  'text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-full border',
                  airlineV2.serviceType === 'international'
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200',
                )}>
                  {airlineV2.serviceType === 'international' ? '🌐 Intl' : '📍 National'}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => router.push(`/services/edit/${serviceId}`)}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-700 transition-all shadow-sm">
              <Edit3 className="w-3 h-3" /><span className="hidden sm:inline">Edit</span>
            </button>
            <button onClick={handleDelete} disabled={deleting}
              className={cn(
                'flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-semibold transition-all shadow-sm',
                deleteConfirm
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'border border-stone-200 text-stone-500 hover:border-red-300 hover:text-red-600 hover:bg-red-50',
              )}>
              {deleting
                ? <span className="w-3 h-3 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                : <Trash2 className="w-3 h-3" />}
              <span className="hidden sm:inline">{deleteConfirm ? 'Confirm' : 'Delete'}</span>
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex overflow-x-auto border-t border-stone-100" style={{ scrollbarWidth: 'none' }}>
          {tabs.map(tab => {
            const Icon   = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-1.5 px-3 sm:px-4 py-3 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all border-b-2 -mb-px shrink-0',
                  active ? 'text-slate-900 border-slate-900' : 'text-stone-500 border-transparent hover:text-stone-700 hover:bg-stone-50/80',
                )}>
                <Icon className="w-3.5 h-3.5 shrink-0" />{tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-5 w-full max-w-5xl mx-auto">

          {activeTab === 'transport_pricing' && (
            <TransportPricingTab rates={(service.transportVendorRates ?? []) as any[]} />
          )}

          {/* Airline V2 rates tab — uses the new AirlineV2RatesTab component */}
          {activeTab === 'airline_v2_rates' && (
            airlineV2
              ? <AirlineV2RatesTab airlineV2={airlineV2} />
              : <Empty icon={<Plane className="w-8 h-8" />} text="No airline V2 pricing found. Edit this service to add sectors." />
          )}

          {activeTab === 'guide_staff' && (
            <GuideStaffTab rates={(service.guideStaffRates ?? []) as GuideStaffRateRecord[]} usdRate={usdRate} />
          )}

          {activeTab === 'permit_rates' && (
            <PermitRatesTab rates={(service.permitRates ?? []) as PermitRateRecord[]} usdRate={usdRate} />
          )}

          {activeTab === 'margin' && (
            <MarginTab group={group} catName={catName} />
          )}

          <div className="flex items-center justify-between text-[10px] text-stone-400 mt-6 pt-4 border-t border-stone-200">
            <span>Created {fmtDate(service.createdAt)}</span>
            <span>Updated {fmtDate(service.updatedAt)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}