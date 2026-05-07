'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Pencil, Trash2, AlertCircle,
  BarChart2, Plane, Truck, Users, FileText, Loader2,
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
};

const CAT_ICON: Record<string, React.ElementType> = {
  Transport:       Truck,
  Airline:         Plane,
  'Guide / Staff': Users,
  Permit:          FileText,
};

const CAT_ICON_COLOR: Record<string, string> = {
  Transport:       'text-teal-600',
  Airline:         'text-indigo-600',
  'Guide / Staff': 'text-amber-600',
  Permit:          'text-rose-600',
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

function GuideStaffTab({ rates, usdRate }: { rates: GuideStaffRateRecord[]; usdRate: number | null }) {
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

  const totalNpr = rates.reduce((s, r) => s + (r.totalNpr ?? 0), 0);
  const totalUsd = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);

  return (
    <div className="space-y-5">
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
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Role</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base / day</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Markup</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Rate w/ markup</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Total USD</th>
            </tr>
          </thead>
          <tbody>
            {rates.map((row, idx) => (
              <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                <td className="px-4 py-3 text-sm font-medium text-stone-800">
                  {(row as any).roleName || <span className="text-stone-300">—</span>}
                </td>
                <td className="px-4 py-3 text-right text-xs text-stone-500 tabular-nums font-mono">
                  NPR {Number(row.paymentPerDay).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">
                    {row.markupPercentage ?? 0}%
                  </span>
                </td>
                <td className="px-4 py-3 text-right text-xs font-medium text-stone-700 tabular-nums font-mono">
                  NPR {Math.round(row.baseRateWithMarkup ?? 0).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                    ${(row.totalUsd ?? 0).toLocaleString()}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PermitRatesTab({ rates, usdRate }: { rates: PermitRateRecord[]; usdRate: number | null }) {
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

  const grandTotal = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Permits" value={rates.length} />
        <StatCard
          label="Grand total"
          value={`$${grandTotal.toLocaleString()}`}
          sub={usdRate ? `@ NPR ${usdRate.toLocaleString()} / USD` : undefined}
        />
      </div>
      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex items-center px-4 py-3 bg-stone-50 border-b border-stone-200">
          <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">Permit rate table</span>
          {usdRate && (
            <span className="ml-auto text-[10px] text-stone-400 font-mono">
              1 USD = NPR {usdRate.toLocaleString()}
            </span>
          )}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-100 bg-white">
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Name</th>
              <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Description</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base (NPR)</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Markup</th>
              <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Selling (USD)</th>
            </tr>
          </thead>
          <tbody>
            {rates.map((row, idx) => (
              <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                <td className="px-4 py-3 text-sm font-medium text-stone-800">{row.name}</td>
                <td className="px-4 py-3 text-xs text-stone-400">
                  {row.shortDescription || <span className="text-stone-200">—</span>}
                </td>
                <td className="px-4 py-3 text-right text-xs font-medium text-stone-600 tabular-nums font-mono">
                  {Number(row.basePrice).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">
                    {row.markupPercentage}%
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                    ${(row.totalUsd ?? 0).toLocaleString()}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * MarginTab — shows partner group info and relevant margins.
 *
 * Airline: shows service type (international / national) only.
 *          Fuel surcharge and airport tax are per-sector inventory values,
 *          not partner group properties — so they are NOT shown here.
 *
 * Guide / Staff, Permit, Transport: shows markup percentage.
 */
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
      {/* Group identity card */}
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

      {/* Airline: service type only */}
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

      {/* Markup-based types */}
      {isMarkupType && (
        <div className="grid grid-cols-1 gap-3">
          <StatCard
            label="Markup percentage"
            value={`${group.markupPercentage}%`}
            sub="Applied to all rates in this service"
          />
        </div>
      )}

      {/* Other types (legacy FIT/GIT) */}
      {!isAirline && !isMarkupType && (
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="FIT margin" value={`${group.fitMargin}%`} sub="Individual traveller" />
          <StatCard label="GIT margin" value={`${group.gitMargin}%`} sub="Group inclusive tour" />
        </div>
      )}
    </div>
  );
}

type AnyTabId = 'transport_pricing' | 'airline_v2_rates' | 'guide_staff' | 'permit_rates' | 'margin';

function getTabsForCategory(name: string): { id: AnyTabId; label: string; icon: React.ElementType }[] {
  if (name === 'Airline') return [
    { id: 'airline_v2_rates', label: 'Sector fares',       icon: Plane    },
    { id: 'margin',           label: 'Partner & margins',  icon: BarChart2 },
  ];
  if (name === 'Guide / Staff') return [
    { id: 'guide_staff', label: 'Staff rates',        icon: Users    },
    { id: 'margin',      label: 'Partner & margins',  icon: BarChart2 },
  ];
  if (name === 'Permit') return [
    { id: 'permit_rates', label: 'Permit rates',       icon: FileText  },
    { id: 'margin',       label: 'Partner & margins',  icon: BarChart2 },
  ];
  return [
    { id: 'transport_pricing', label: 'Pricing matrix',    icon: Truck    },
    { id: 'margin',            label: 'Partner & margins',  icon: BarChart2 },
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

  const catName  = service.category?.name ?? '';
  const CatIcon  = CAT_ICON[catName] ?? Truck;
  const tabs     = getTabsForCategory(catName);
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

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => router.push(`/services/edit/${serviceId}`)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-700 transition-colors"
            >
              <Pencil className="w-3 h-3" />
              Edit
            </button>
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
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex border-t border-stone-100 px-1">
          {tabs.map(tab => {
            const Icon   = tab.icon;
            const active = activeTab === tab.id;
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

        {activeTab === 'transport_pricing' && (
          <TransportPricingTab rates={(service.transportVendorRates ?? []) as any[]} />
        )}

        {activeTab === 'airline_v2_rates' && (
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

        {activeTab === 'guide_staff' && (
          <GuideStaffTab
            rates={(service.guideStaffRates ?? []) as GuideStaffRateRecord[]}
            usdRate={usdRate}
          />
        )}

        {activeTab === 'permit_rates' && (
          <PermitRatesTab
            rates={(service.permitRates ?? []) as PermitRateRecord[]}
            usdRate={usdRate}
          />
        )}

        {activeTab === 'margin' && (
          <MarginTab group={group} catName={catName} />
        )}

        <div className="flex items-center justify-between text-[10px] text-stone-300 mt-8 pt-4 border-t border-stone-100">
          <span>Created {fmtDate(service.createdAt)}</span>
          <span>Updated {fmtDate(service.updatedAt)}</span>
        </div>
      </div>
    </div>
  );
}