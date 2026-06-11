'use client';

/**
 * ActivityStep4
 * ─────────────
 * Step 4 for Activities vendor type.
 *
 * Layout:
 *  - Left panel: inventory groups (from /inventory/activities).
 *    Clicking a group expands its services (pulled from /services?categoryId=<activitiesCatId>).
 *  - When a service is checked, a price row appears in the right-hand table.
 *  - Price is entered in NPR (or USD if currency=USD), converted to USD live using usdRate.
 *  - The resulting table (activityVendorRates) is passed up via onChange.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Activity, ChevronDown, ChevronUp, Check, X, Search, DollarSign, AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiClient } from '@/lib/api/client';
import { serviceApi } from '@/lib/api/serviceApi';
import { Sec } from './vendorShared';

// ── Types ──────────────────────────────────────────────────────────────────────

export interface ActivityVendorRate {
  /** UUID of the service record */
  serviceId:   string;
  serviceName: string;
  /** Inventory activity group */
  groupId:     string;
  groupName:   string;
  /** Entered price (in vendor's currency, usually NPR) */
  baseRate:    number;
  /** Converted USD (ceil) */
  totalUsd:    number;
  /** Markup % from partner group */
  markup:      number;
}

interface InventoryActivity {
  id:          string;
  productName: string;
  description: string | null;
  isActive:    boolean;
}

interface ActivityService {
  id:   string;
  name: string;
  code: string;
}

// ── Component ──────────────────────────────────────────────────────────────────

export function Step4Activity({
  rates,
  onChange,
  usdRate,
  currency,
  markupPct,
}: {
  rates:     ActivityVendorRate[];
  onChange:  (next: ActivityVendorRate[]) => void;
  usdRate:   number | null;
  currency:  string;
  markupPct: number;
}) {
  const [groups,           setGroups]           = useState<InventoryActivity[]>([]);
  const [servicesByGroup,  setServicesByGroup]  = useState<Record<string, ActivityService[]>>({});
  const [loadingGroups,    setLoadingGroups]    = useState(true);
  const [loadingServices,  setLoadingServices]  = useState<Record<string, boolean>>({});
  const [expandedGroup,    setExpandedGroup]    = useState<string | null>(null);
  const [search,           setSearch]           = useState('');

  // ── Fetch inventory activity groups ───────────────────────────────────────

  useEffect(() => {
    setLoadingGroups(true);
    apiClient.get<InventoryActivity[]>('/inventory/activities')
      .then(r => setGroups((Array.isArray(r.data) ? r.data : []).filter(a => a.isActive !== false)))
      .catch(() => setGroups([]))
      .finally(() => setLoadingGroups(false));
  }, []);

  // ── Fetch services for a group when expanded ──────────────────────────────

  const handleExpandGroup = async (groupId: string) => {
    if (expandedGroup === groupId) { setExpandedGroup(null); return; }
    setExpandedGroup(groupId);
    if (servicesByGroup[groupId]) return; // already loaded

    setLoadingServices(prev => ({ ...prev, [groupId]: true }));
    try {
      // Services category for activities — filter by group via partnerGroupId or fetch all
      // and filter client-side by activityId matching this group
      const result = await serviceApi.list({});
      const svcs = result.data.filter(
        s => (s as any).serviceActivities?.some((a: any) => a.activityId === groupId),
      );
      setServicesByGroup(prev => ({
        ...prev,
        [groupId]: svcs.map(s => ({ id: s.id, name: s.name, code: s.code })),
      }));
    } catch {
      setServicesByGroup(prev => ({ ...prev, [groupId]: [] }));
    } finally {
      setLoadingServices(prev => ({ ...prev, [groupId]: false }));
    }
  };

  // ── Selection helpers ─────────────────────────────────────────────────────

  const selectedIds = useMemo(() => new Set(rates.map(r => r.serviceId)), [rates]);

  const toggleService = (svc: ActivityService, group: InventoryActivity) => {
    if (selectedIds.has(svc.id)) {
      onChange(rates.filter(r => r.serviceId !== svc.id));
    } else {
      const newRate: ActivityVendorRate = {
        serviceId:   svc.id,
        serviceName: svc.name,
        groupId:     group.id,
        groupName:   group.productName,
        baseRate:    0,
        totalUsd:    0,
        markup:      markupPct,
      };
      onChange([...rates, newRate]);
    }
  };

  const updateRate = (serviceId: string, baseRate: number) => {
    onChange(rates.map(r => {
      if (r.serviceId !== serviceId) return r;
      const withMarkup = baseRate * (1 + (markupPct / 100));
      const usd = usdRate && usdRate > 0 && currency !== 'USD'
        ? Math.ceil(withMarkup / usdRate)
        : Math.ceil(withMarkup);
      return { ...r, baseRate, totalUsd: usd, markup: markupPct };
    }));
  };

  // ── Filtered groups ───────────────────────────────────────────────────────

  const filteredGroups = useMemo(() => {
    if (!search.trim()) return groups;
    const q = search.toLowerCase();
    return groups.filter(g =>
      g.productName.toLowerCase().includes(q) ||
      (servicesByGroup[g.id] ?? []).some(s => s.name.toLowerCase().includes(q)),
    );
  }, [groups, search, servicesByGroup]);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Inventory picker */}
      <Sec
        title="Activity Inventory"
        subtitle="Select services from inventory activity groups. Set the vendor's price per service."
        icon={<Activity className="w-4 h-4" />}
      >
        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400" />
          <input
            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-stone-200 bg-white text-sm placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
            placeholder="Search groups or services…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {loadingGroups ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-12 rounded-xl bg-stone-100 animate-pulse" />
            ))}
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 border border-dashed border-stone-200 rounded-xl gap-3">
            <Activity className="w-7 h-7 text-stone-200" />
            <p className="text-sm font-medium text-stone-400">No activity groups found</p>
            <p className="text-xs text-stone-400 text-center max-w-xs">
              Add activity groups under Settings → Inventory → Activities first.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredGroups.map(group => {
              const isOpen     = expandedGroup === group.id;
              const isLoading  = loadingServices[group.id];
              const services   = servicesByGroup[group.id] ?? [];
              const selected   = services.filter(s => selectedIds.has(s.id)).length;

              return (
                <div key={group.id} className="rounded-xl border border-stone-200 overflow-hidden">
                  {/* Group header */}
                  <button
                    type="button"
                    onClick={() => handleExpandGroup(group.id)}
                    className="w-full flex items-center gap-3 px-4 py-3 bg-stone-50 hover:bg-stone-100/80 transition-colors text-left"
                  >
                    <div className="w-7 h-7 rounded-lg bg-violet-100 border border-violet-200 flex items-center justify-center shrink-0">
                      <Activity className="w-3.5 h-3.5 text-violet-600" />
                    </div>
                    <span className="text-sm font-semibold text-stone-800 flex-1">{group.productName}</span>
                    {selected > 0 && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-violet-900 text-white">
                        {selected} selected
                      </span>
                    )}
                    {isOpen
                      ? <ChevronUp className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      : <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    }
                  </button>

                  {/* Services list */}
                  {isOpen && (
                    <div className="divide-y divide-stone-100 bg-white">
                      {isLoading ? (
                        <div className="px-4 py-3">
                          <div className="h-8 bg-stone-100 rounded animate-pulse" />
                        </div>
                      ) : services.length === 0 ? (
                        <p className="px-4 py-3 text-xs text-stone-400 text-center">
                          No services linked to this activity group
                        </p>
                      ) : services.map(svc => {
                        const checked = selectedIds.has(svc.id);
                        return (
                          <div
                            key={svc.id}
                            role="button"
                            onClick={() => toggleService(svc, group)}
                            className={cn(
                              'flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors',
                              checked ? 'bg-slate-900 hover:bg-slate-800' : 'hover:bg-stone-50',
                            )}
                          >
                            <div className={cn(
                              'w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-all',
                              checked ? 'bg-white border-white' : 'border-stone-300 bg-white',
                            )}>
                              {checked && <Check className="w-3 h-3 text-slate-900" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className={cn('text-sm font-medium truncate', checked ? 'text-white' : 'text-stone-800')}>
                                {svc.name}
                              </p>
                              <p className={cn('text-[10px] font-mono', checked ? 'text-white/50' : 'text-stone-400')}>
                                {svc.code}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Sec>

      {/* Price table */}
      {rates.length > 0 && (
        <Sec
          title="Selected Services & Pricing"
          subtitle={`Enter the vendor's price in ${currency}. USD conversion is calculated automatically.`}
          icon={<DollarSign className="w-4 h-4" />}
        >
          {!usdRate && currency !== 'USD' && (
            <div className="mb-3 flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700">
                No USD exchange rate found. USD column will be 0. Set the rate under Settings → Currency.
              </p>
            </div>
          )}

          <div className="border border-stone-200 rounded-xl overflow-hidden">
            {/* Header */}
            <div className="grid grid-cols-[1fr_140px_120px_32px] gap-0 px-4 py-2.5 bg-stone-50 border-b border-stone-100">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Service</span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">
                Price ({currency})
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">
                USD (incl. {markupPct}%)
              </span>
              <span />
            </div>

            {/* Rows */}
            {rates.map((row, idx) => (
              <div
                key={row.serviceId}
                className={cn(
                  'grid grid-cols-[1fr_140px_120px_32px] gap-0 px-4 py-3 items-center',
                  idx < rates.length - 1 && 'border-b border-stone-100',
                )}
              >
                {/* Name */}
                <div className="min-w-0 pr-4">
                  <p className="text-sm font-medium text-stone-800 truncate">{row.serviceName}</p>
                  <p className="text-[10px] text-stone-400 truncate">{row.groupName}</p>
                </div>

                {/* Base rate input */}
                <div className="flex items-center justify-end gap-1">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={row.baseRate === 0 ? '' : row.baseRate}
                    placeholder="0"
                    onChange={e => {
                      const raw = e.target.value.replace(/[^0-9.]/g, '');
                      updateRate(row.serviceId, raw === '' ? 0 : parseFloat(raw) || 0);
                    }}
                    className="w-24 text-right text-sm font-medium text-stone-800 bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 tabular-nums placeholder:text-stone-300"
                  />
                  <span className="text-xs text-stone-400 shrink-0">{currency}</span>
                </div>

                {/* USD display */}
                <div className="flex items-center justify-end">
                  <div className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-sm font-bold tabular-nums',
                    row.totalUsd > 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-stone-50 border-stone-200 text-stone-300',
                  )}>
                    <span className="text-[10px] font-semibold opacity-70">$</span>
                    {row.totalUsd > 0 ? row.totalUsd.toLocaleString() : '—'}
                  </div>
                </div>

                {/* Remove */}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => onChange(rates.filter(r => r.serviceId !== row.serviceId))}
                    className="w-6 h-6 rounded flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-all"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {/* Totals footer */}
            <div className="grid grid-cols-[1fr_140px_120px_32px] gap-0 px-4 py-2.5 bg-stone-50 border-t border-stone-100">
              <span className="text-[10px] font-semibold text-stone-500 uppercase tracking-widest">
                {rates.length} service{rates.length !== 1 ? 's' : ''}
              </span>
              <span />
              <div className="flex items-center justify-end">
                <span className="text-xs font-bold text-emerald-700 tabular-nums">
                  ${rates.reduce((s, r) => s + r.totalUsd, 0).toLocaleString()} total
                </span>
              </div>
              <span />
            </div>
          </div>
        </Sec>
      )}
    </div>
  );
}