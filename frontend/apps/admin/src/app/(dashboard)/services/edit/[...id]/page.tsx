'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import {
  ArrowLeft, Check, ChevronRight, ChevronLeft,
  AlertCircle, Loader2, Lock, Truck, Plane, Users, FileText, Activity,
} from 'lucide-react';
import { cn } from '@/lib/utils';

import {
  serviceApi,
  fetchServiceCategories,
  servicePartnerGroupApi,
  serviceInventoryApi,
  type ServiceActivityRecord,
  type InventoryAgentItem,
  type ServiceAgentPricingRecord,
} from '@/lib/api/serviceApi';

import {
  type ServicePartnerGroup,
  type S4GuideStaff, EMPTY_S4_GUIDE_STAFF, scrollToTop,
  hydrateGuideStaffRows, hydrateGuideTransportFlag, buildTransportServicePayload, buildGuideStaffServicePayload,
  type S4Permit, EMPTY_S4_PERMIT, buildPermitServicePayload, hydratePermitRows,
} from '../../components/ServiceShared';

import {
  type AirlineSectorV2, type AirlineServiceType, type AirlineV2, type AirlineType,
  type InventoryAirlineSector,
  buildAirlineV2ServicePayload, hydrateAirlineV2Sectors,
  isFlatUsdAirline, isAirlineSectorFilled,
} from '../../components/Servicesharedairlinev2';

import { Step4Transport }  from '../../../vendors/components/TransportStep4';
import { PickupTimeField } from '../../components/PIckupTimeField';
import { GuideStaffStep }  from '../../components/GuideStaffStep';
import { PermitStep }      from '../../components/PermitStep';
import { AirlineV2Step }   from '../../components/Airlinev2step';
import { ActivitiesStep }  from '../../components/ActivitiesStep';
import { ServiceAgentPricingSection } from '../../components/ServiceAgentPricingSection';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { usePermission } from '@/hooks/use-permission';

interface AirlinePartnerGroup extends ServicePartnerGroup {
  serviceType?: AirlineServiceType | null;
  airlineType?: AirlineType | null;
  markupPercentage?: number;
}

const CAT_META: Record<string, { icon: React.ElementType; badge: string; border: string }> = {
  Transport:       { icon: Truck,     badge: 'bg-teal-50 text-teal-700 border-teal-200',         border: 'border-teal-200'   },
  Airline:         { icon: Plane,     badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',   border: 'border-indigo-200' },
  'Guide / Staff': { icon: Users,     badge: 'bg-amber-50 text-amber-700 border-amber-200',      border: 'border-amber-200'  },
  Permit:          { icon: FileText,  badge: 'bg-rose-50 text-rose-700 border-rose-200',         border: 'border-rose-200'   },
  Activities:      { icon: Activity,  badge: 'bg-violet-50 text-violet-700 border-violet-200',   border: 'border-violet-200' },
};

function sortByCode<T extends { code?: string; name: string }>(arr: T[]): T[] {
  return [...arr].sort((a, b) =>
    (a.code ?? a.name).localeCompare(b.code ?? b.name, undefined, {
      numeric: true, sensitivity: 'base',
    })
  );
}

// ── Step indicator ────────────────────────────────────────────────────────────

function StepIndicator({ step, catName }: { step: number; catName: string }) {
  const labels = [
    'Classification',
    catName === 'Guide / Staff' ? 'Staff pricing'  :
    catName === 'Permit'        ? 'Permit pricing' :
    catName === 'Airline'       ? 'Sector pricing' :
    catName === 'Activities'    ? 'Activities'     : 'Pricing',
  ];
  return (
    <div className="flex items-center gap-0 mb-8">
      {labels.map((label, i) => (
        <div key={i} className="flex items-center">
          <div className="flex items-center gap-2">
            <div className={cn(
              'w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold border transition-all',
              step === i + 1 ? 'bg-stone-900 text-white border-stone-900' :
              step > i + 1   ? 'bg-emerald-500 text-white border-emerald-500' :
                               'bg-white text-stone-400 border-stone-200',
            )}>
              {step > i + 1 ? <Check className="w-3 h-3" /> : i + 1}
            </div>
            <span className={cn('text-xs font-medium', step === i + 1 ? 'text-stone-800' : 'text-stone-400')}>
              {label}
            </span>
          </div>
          {i < labels.length - 1 && (
            <div className={cn('w-12 h-px mx-3', step > i + 1 ? 'bg-emerald-400' : 'bg-stone-200')} />
          )}
        </div>
      ))}
    </div>
  );
}

// ── Classification review ─────────────────────────────────────────────────────

interface InventoryActivityOption {
  id:          string;
  productName: string;
  isActive:    boolean;
}

function ClassificationReview({
  catName, airlineType, partnerGroups, partnerGrpId, onGroupSelect,
  isAirline, isPermit, isActivities, groupsLoading,
  inventoryActivities, defaultActivityId, onDefaultActivitySelect,
}: {
  catName:       string;
  airlineType:   AirlineType | null;
  partnerGroups: AirlinePartnerGroup[];
  partnerGrpId:  string;
  onGroupSelect: (id: string) => void;
  isAirline:     boolean;
  isPermit:      boolean;
  isActivities:  boolean;
  groupsLoading: boolean;
  inventoryActivities:       InventoryActivityOption[];
  defaultActivityId:         string;
  onDefaultActivitySelect:   (id: string) => void;
}) {
  const meta            = CAT_META[catName];
  const Icon            = meta?.icon ?? Truck;
  const isInternational = isAirline && airlineType === 'international';
  const isCharter       = isAirline && airlineType === 'charter';
  const noGroup         = isInternational || isCharter;

  const visibleGroups = sortByCode(
    isAirline && airlineType && !noGroup
      ? partnerGroups.filter(g => g.airlineType === airlineType)
      : partnerGroups
  );

  const airlineTypeLabel = airlineType === 'charter'
    ? 'Charter Flight'
    : airlineType === 'international'
    ? 'International Sector'
    : airlineType === 'local'
      ? 'NPR Fare'
      : airlineType === 'foreigner'
        ? 'USD Fare'
        : null;

  return (
    <div className="space-y-8">

      {/* ── Locked category ── */}
      <div>
        <h2 className="text-sm font-semibold text-stone-900 mb-1">Service type</h2>
        <p className="text-xs text-stone-500 mb-3">The service type is fixed for existing records.</p>
        <div className={cn('flex items-center gap-3 p-4 rounded-xl border-2 bg-stone-50', meta?.border ?? 'border-stone-200')}>
          <div className="w-8 h-8 rounded-lg border border-stone-200 bg-white flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4 text-stone-400" />
          </div>
          <div className="flex-1">
            <span className="text-sm font-medium text-stone-700">{catName}</span>
            {isAirline && airlineTypeLabel && (
              <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-indigo-50 text-indigo-700 border-indigo-200">
                {airlineTypeLabel}
              </span>
            )}
          </div>
          <div className="ml-auto flex items-center gap-1.5 text-[10px] font-semibold text-stone-400">
            <Lock className="w-3 h-3" />Locked
          </div>
        </div>

        {noGroup && (
          <p className="mt-3 text-[11px] text-sky-600 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
            {isCharter ? 'Charter flight' : 'International sector'} services do not use a partner group. Markup % and terms &amp; conditions are configured per {isCharter ? 'flight' : 'sector'}.
          </p>
        )}
      </div>

      {/* ── Activities group pre-select ── */}
      {isActivities && (
        <div>
          <h2 className="text-sm font-semibold text-stone-900 mb-1">Activity group</h2>
          <p className="text-xs text-stone-500 mb-4">
            Optionally pre-select a group. Any unassigned activities in the next step will default to this group.
          </p>
          {inventoryActivities.length === 0 ? (
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-400 text-center">
              No activity groups found. Add them under Settings → Inventory → Activities.
            </div>
          ) : (
            <div className="space-y-2">
              {inventoryActivities.map(act => {
                const selected = defaultActivityId === act.id;
                return (
                  <button
                    key={act.id}
                    onClick={() => onDefaultActivitySelect(selected ? '' : act.id)}
                    className={cn(
                      'w-full flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all',
                      selected ? 'border-violet-400 bg-violet-50' : 'border-stone-200 bg-white hover:border-stone-300',
                    )}
                  >
                    <div className="w-8 h-8 rounded-lg bg-violet-100 border border-violet-200 flex items-center justify-center shrink-0">
                      <Activity className="w-4 h-4 text-violet-600" />
                    </div>
                    <p className="flex-1 text-sm font-medium text-stone-900">{act.productName}</p>
                    {selected && (
                      <div className="w-5 h-5 rounded-full bg-violet-600 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 text-white" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {!defaultActivityId && (
            <p className="text-[11px] text-stone-400 mt-2">
              No group selected — you can assign groups per activity in the next step.
            </p>
          )}
        </div>
      )}

      {/* ── Partner group selector ── */}
      {!noGroup && !isActivities && (
        <div>
          <h2 className="text-sm font-semibold text-stone-900 mb-1">Partner group</h2>
          <p className="text-xs text-stone-500 mb-4">
            {isAirline
              ? `Select a ${airlineType === 'local' ? 'domestic' : 'foreigner'} airline pricing group.`
              : 'Change the pricing group to update margins and markup.'
            }
          </p>

          {groupsLoading ? (
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-400 text-center">
              Loading groups…
            </div>
          ) : visibleGroups.length === 0 ? (
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-400 text-center">
              {isAirline
                ? `No ${airlineType} airline partner groups found.`
                : 'No partner groups available for this category.'
              }
            </div>
          ) : (
            <div className="space-y-2">
              {visibleGroups.map(grp => {
                const selected = partnerGrpId === grp.id;
                return (
                  <button
                    key={grp.id}
                    onClick={() => onGroupSelect(grp.id)}
                    className={cn(
                      'w-full flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all',
                      selected ? 'border-stone-900 bg-stone-50' : 'border-stone-200 bg-white hover:border-stone-300',
                    )}
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                      style={{ background: (grp as any).color || '#78716c' }}
                    >
                      {grp.code?.slice(0, 2) ?? grp.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-stone-900">{grp.name}</p>
                        {isAirline && grp.serviceType && (
                          <span className={cn(
                            'text-[9px] font-semibold px-1.5 py-0.5 rounded border',
                            grp.serviceType === 'commission'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200',
                          )}>
                            {grp.serviceType === 'commission' ? 'Commission' : 'Non-Commission'}
                          </span>
                        )}
                        {isAirline && grp.markupPercentage != null && grp.markupPercentage > 0 && (
                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-stone-100 text-stone-600 border-stone-200">
                            {grp.markupPercentage}% markup
                          </span>
                        )}
                        {isPermit && (grp as any).isUsd && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                            <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                            USD
                          </span>
                        )}
                        {isPermit && !(grp as any).isUsd && (
                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-stone-50 text-stone-500 border-stone-200">
                            NPR
                          </span>
                        )}
                      </div>
                      {!isAirline && (
                        <p className="text-xs text-stone-400 mt-0.5 truncate">{(grp as any).description}</p>
                      )}
                    </div>
                    {!isAirline && (
                      <span className="text-[10px] font-medium px-2 py-1 rounded-md bg-stone-100 text-stone-600 border border-stone-200 shrink-0">
                        {(grp as any).markupPercentage ?? 0}% markup
                      </span>
                    )}
                    {selected && (
                      <div className="w-5 h-5 rounded-full bg-stone-900 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 text-white" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function EditServicePage() {
  const router    = useRouter();
  const params    = useParams();
  const serviceId = Array.isArray(params.id) ? params.id[0] : (params.id as string);
  const canEdit   = usePermission('services.edit');

  const [step,              setStep]              = useState(1);
  const [loading,           setLoading]           = useState(true);
  const [loadError,         setLoadError]         = useState<string | null>(null);
  const [serviceCode,       setServiceCode]       = useState('');
  const [categories,        setCategories]        = useState<{ id: string; name: string; isActive: boolean }[]>([]);
  const [partnerGroups,     setPartnerGroups]     = useState<AirlinePartnerGroup[]>([]);
  const [groupsLoading,     setGroupsLoading]     = useState(false);
  const [catId,             setCatId]             = useState('');
  const [partnerGrpId,      setPartnerGrpId]      = useState('');
  const [airlineType,       setAirlineType]       = useState<AirlineType | null>(null);
  const [airlineSectors,    setAirlineSectors]    = useState<AirlineSectorV2[]>([]);
  const [inventorySectors,  setInventorySectors]  = useState<InventoryAirlineSector[]>([]);
  const [s4Guide,           setS4Guide]           = useState<S4GuideStaff>({ ...EMPTY_S4_GUIDE_STAFF });
  const [s4Permit,          setS4Permit]          = useState<S4Permit>({ ...EMPTY_S4_PERMIT });
  const [transportRates,    setTransportRates]    = useState<any[]>([]);
  const [pickupTime,        setPickupTime]        = useState('');
  const [inventoryVehicleTypes,      setInventoryVehicleTypes]      = useState<any[]>([]);
  const [inventoryTransportServices, setInventoryTransportServices] = useState<any[]>([]);
  const [usdRate,           setUsdRate]           = useState<number | null>(null);
  const [vatRate,           setVatRate]           = useState<number | null>(null);
  const [saving,            setSaving]            = useState(false);
  const [error,             setError]             = useState<string | null>(null);
  const [serviceActivities, setServiceActivities] = useState<ServiceActivityRecord[]>([]);
  const [inventoryActivities,  setInventoryActivities]  = useState<InventoryActivityOption[]>([]);
  const [defaultActivityId,    setDefaultActivityId]    = useState('');
  const [initialLoadDone,   setInitialLoadDone]   = useState(false);
  // ── Agent pricing ─────────────────────────────────────────────────────────
  const [inventoryAgents,   setInventoryAgents]   = useState<InventoryAgentItem[]>([]);
  const [agentPricing,      setAgentPricing]      = useState<ServiceAgentPricingRecord[]>([]);

  const selectedCat   = categories.find(c => c.id === catId);
  const selectedGroup = partnerGroups.find(g => g.id === partnerGrpId) as AirlinePartnerGroup | undefined;
  const isTransport   = selectedCat?.name === 'Transport';
  const isAirline     = selectedCat?.name === 'Airline';
  const isGuideStaff  = selectedCat?.name === 'Guide / Staff';
  const isPermit      = selectedCat?.name === 'Permit';
  const isActivities  = selectedCat?.name === 'Activities';

  const isInternational  = isAirline && airlineType === 'international';
  const isCharter        = isAirline && airlineType === 'charter';
  const isFlatUsd        = isInternational || isCharter;   // no partner group, per-sector markup
  const markupPct        = isFlatUsd ? 0 : (selectedGroup?.markupPercentage ?? 0);
  const isUsdGroup       = isPermit ? ((selectedGroup as any)?.isUsd ?? false) : false;
  const transportPartnerType = ((selectedGroup as any)?.partnerType ?? 'FLAT_RATE') as any;
  const airlineServiceType: AirlineServiceType = isFlatUsd
    ? 'non-commission'
    : ((selectedGroup?.serviceType as AirlineServiceType) ?? 'non-commission');
  const catName = selectedCat?.name ?? '';

  const airlineTypeBadgeLabel = airlineType === 'charter'
    ? 'Charter Flight'
    : airlineType === 'international'
    ? 'International Sector'
    : airlineType === 'local'
      ? 'Domestic Fare Base'
      : airlineType === 'foreigner'
        ? 'Foreigner Fare Base'
        : null;

  // ── Initial load ──────────────────────────────────────────────────────────
  const loadAll = useCallback(async () => {
    if (!serviceId) return;
    setLoading(true); setLoadError(null);
    try {
      const [cats, svc, usd, vts, tsvcs, airSectors, fp, agents, invActivities] = await Promise.all([
        fetchServiceCategories().catch(() => []),
        serviceApi.get(serviceId),
        serviceInventoryApi.getUSDRate().catch(() => null),
        serviceInventoryApi.getVehicleTypes().catch(() => []),
        serviceInventoryApi.getTransportServices().catch(() => []),
        serviceInventoryApi.getAirlineSectors().catch(() => []),
        fetch('/api/settings/financial-policy').then(r => r.json()).catch(() => null),
        serviceInventoryApi.getAgents().catch(() => []),
        serviceInventoryApi.getActivities().catch(() => []),
      ]);

      const allCats = (cats as { id: string; name: string; isActive: boolean }[]).filter(c => c.isActive);
      setCategories(allCats);
      setUsdRate(usd as number | null);
      setInventoryVehicleTypes((vts as any[]).filter((x: any) => x.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter((x: any) => x.isActive !== false));
      setInventorySectors(airSectors as InventoryAirlineSector[]);
      if (fp?.vatRate) setVatRate(Number(fp.vatRate));
      setInventoryAgents((agents as InventoryAgentItem[]).filter(a => a.isActive !== false));
      setInventoryActivities((invActivities as InventoryActivityOption[]).filter(a => a.isActive !== false));

      // Hydrate saved agent pricing
      if (Array.isArray((svc as any).agentPricing) && (svc as any).agentPricing.length > 0) {
        setAgentPricing((svc as any).agentPricing);
      }

      const svcCatName = svc.category?.name ?? '';
      const catObj     = allCats.find(c => c.name === svcCatName);
      if (catObj) setCatId(catObj.id);
      setServiceCode(svc.code ?? '');

      let resolvedAirlineType: AirlineType | null = null;
      if (svcCatName === 'Airline') {
        const av2 = (svc as any).airlineV2 as AirlineV2 | null;
        resolvedAirlineType = av2?.airlineType ?? null;
        setAirlineType(resolvedAirlineType);
        setAirlineSectors(hydrateAirlineV2Sectors(av2));
      }

      if (svcCatName === 'Transport')     setTransportRates((svc.transportVendorRates ?? []) as any[]);
      if (svcCatName === 'Transport')     setPickupTime((svc as any).pickupTime ?? '');
      if (svcCatName === 'Guide / Staff') setS4Guide({ rows: hydrateGuideStaffRows((svc as any).guideStaffRates ?? []), isGuideTransport: hydrateGuideTransportFlag((svc as any).guideStaffRates ?? []) });
      if (svcCatName === 'Permit')        setS4Permit({ rows: hydratePermitRows((svc as any).permitRates ?? []) });
      if (svcCatName === 'Activities') {
        const existing = (svc as any).serviceActivities;
        setServiceActivities(Array.isArray(existing) ? existing : []);
      }

      // Activities — no partner group needed
      if (svcCatName === 'Activities') {
        setPartnerGroups([]);
        setPartnerGrpId('');
      } else if (catObj && !isFlatUsdAirline(resolvedAirlineType)) {
        setGroupsLoading(true);
        const typeParam = svcCatName === 'Airline' ? resolvedAirlineType : null;
        const grps = await servicePartnerGroupApi.listByCat(catObj.id, typeParam).catch(() => []);
        setPartnerGroups(grps as AirlinePartnerGroup[]);
        if (svc.partnerGroupId) setPartnerGrpId(svc.partnerGroupId);
        setGroupsLoading(false);
      } else if (catObj && isFlatUsdAirline(resolvedAirlineType)) {
        setPartnerGroups([]);
        setPartnerGrpId('');
      } else if (catObj) {
        setGroupsLoading(true);
        const grps = await servicePartnerGroupApi.listByCat(catObj.id, null).catch(() => []);
        setPartnerGroups(grps as AirlinePartnerGroup[]);
        if (svc.partnerGroupId) setPartnerGrpId(svc.partnerGroupId);
        setGroupsLoading(false);
      }

      setInitialLoadDone(true);
    } catch (e: any) {
      setLoadError(e?.message ?? 'Failed to load service data.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // ── Reactive partner-group refetch ────────────────────────────────────────
  const [lastFetchedKey, setLastFetchedKey] = useState<string>('');

  useEffect(() => {
    if (!initialLoadDone) return;
    if (!catId) return;

    const currentCatName  = categories.find(c => c.id === catId)?.name;
    const isAirlineCat    = currentCatName === 'Airline';
    const isActivitiesCat = currentCatName === 'Activities';

    if (isActivitiesCat) {
      setPartnerGroups([]);
      setPartnerGrpId('');
      return;
    }

    if (isAirlineCat && isFlatUsdAirline(airlineType)) {
      setPartnerGroups([]);
      setPartnerGrpId('');
      return;
    }

    if (isAirlineCat && !airlineType) {
      setPartnerGroups([]);
      setPartnerGrpId('');
      return;
    }

    const fetchKey = `${catId}::${isAirlineCat ? (airlineType ?? '') : 'all'}`;
    if (fetchKey === lastFetchedKey) return;

    setGroupsLoading(true);
    servicePartnerGroupApi
      .listByCat(catId, isAirlineCat ? airlineType : null)
      .then(data => {
        setPartnerGroups(data as AirlinePartnerGroup[]);
        setLastFetchedKey(fetchKey);
        setPartnerGrpId(prev => {
          const stillThere = (data as AirlinePartnerGroup[]).some(g => g.id === prev);
          return stillThere ? prev : '';
        });
      })
      .catch(() => setPartnerGroups([]))
      .finally(() => setGroupsLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catId, airlineType, initialLoadDone]);

  useEffect(() => {
    if (!initialLoadDone || !catId) return;
    const currentCatName = categories.find(c => c.id === catId)?.name;
    const isAirlineCat   = currentCatName === 'Airline';
    const fetchKey = `${catId}::${isAirlineCat ? (airlineType ?? '') : 'all'}`;
    setLastFetchedKey(fetchKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLoadDone]);

  // ── Navigation guards ─────────────────────────────────────────────────────
  const canNext = () => {
    if (step === 1) {
      if (!catId) return false;
      if (isActivities) return true;
      if (isAirline && isFlatUsdAirline(airlineType)) return true;
      return !!partnerGrpId;
    }
    return true;
  };

  const goNext = () => {
    if (!canNext()) { setError('Please select a partner group.'); return; }
    setError(null);
    if (step < 2) {
      // Pre-populate unassigned activities with the selected default group
      if (isActivities && defaultActivityId) {
        const inv = inventoryActivities.find(a => a.id === defaultActivityId);
        if (inv) {
          setServiceActivities(prev => {
            const rows = prev.length ? prev : [{ activityId: '', activityName: '', name: '', description: null, group: '' }];
            return rows.map(row =>
              row.activityId ? row : { ...row, activityId: inv.id, activityName: inv.productName, group: inv.productName }
            );
          });
        }
      }
      setStep(s => s + 1); scrollToTop();
    }
    else handleSubmit();
  };

  const goBack = () => {
    setError(null);
    if (step > 1) { setStep(s => s - 1); scrollToTop(); }
  };

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!canEdit) { setError('You do not have permission to edit services.'); return; }
    setSaving(true); setError(null);
    const agentPricingPayload = agentPricing.length ? agentPricing : undefined;
    try {
      if (isActivities) {
        const valid = serviceActivities.filter(a => a.name.trim() && a.activityId);
        if (!valid.length) {
          setError('Please add at least one activity with a name and group.');
          setSaving(false);
          return;
        }
        await serviceApi.update(serviceId, {
          categoryId:        catId,
          // Unique names only — an activity with several validity periods has several rows.
          name:              [...new Set(valid.map(a => a.name))].join(', '),
          serviceActivities: valid,
          agentPricing:      agentPricingPayload,
        } as any);
      } else if (isAirline) {
        const validSectors = airlineSectors.filter(s => isAirlineSectorFilled(s, airlineType));
        if (!validSectors.length) {
          setError(isCharter ? 'Please add at least one charter flight with a route.' : 'Please add at least one sector.');
          setSaving(false); return;
        }
        await serviceApi.update(serviceId, {
          ...buildAirlineV2ServicePayload({
            catId,
            partnerGroupId:   isFlatUsd ? '' : partnerGrpId,
            partnerGroupName: isCharter ? 'Charter' : isInternational ? 'International' : (selectedGroup?.name ?? ''),
            serviceName:
              airlineSectors.filter(s => s.sectorName).map(s => s.sectorName.trim()).join(' / ')
              || (isCharter ? 'Charter Flight' : isInternational ? 'International Sector' : selectedGroup?.name)
              || 'Airline Service',
            airlineType:  airlineType!,
            serviceType:  airlineServiceType,
            sectors:      airlineSectors,
            vatRate:      vatRate ?? 13,
            markupPct,
            usdRate,
          }) as any,
          agentPricing: agentPricingPayload,
        });
      } else if (isTransport) {
        const transportServiceName = transportRates.length > 0
          ? [...new Set(transportRates.map((r: any) => r.serviceName).filter(Boolean))].join(', ')
          : 'Transport Service';
        await serviceApi.update(serviceId, {
          ...buildTransportServicePayload({
            catId, partnerGroups: partnerGroups as any[], partnerGrpId, transportRates, serviceName: transportServiceName,
          }),
          pickupTime: pickupTime || null,
          agentPricing: agentPricingPayload,
        });
      } else if (isGuideStaff) {
        if (!s4Guide.rows.filter(r => r.roleId && r.paymentPerDay > 0).length) {
          setError('Please add at least one guide role.'); setSaving(false); return;
        }
        await serviceApi.update(serviceId, {
          ...buildGuideStaffServicePayload({
            catId, partnerGroups: partnerGroups as any[], partnerGrpId, s4Guide, usdRate: usdRate ?? 0, vatRate: vatRate ?? 13,
          }),
          agentPricing: agentPricingPayload,
        });
      } else if (isPermit) {
        if (!s4Permit.rows.filter(r => r.name && r.basePrice > 0).length) {
          setError('Please add at least one permit entry.'); setSaving(false); return;
        }
        await serviceApi.update(serviceId, {
          ...buildPermitServicePayload({
            catId, partnerGroups: partnerGroups as any[], partnerGrpId, s4Permit, usdRate: usdRate ?? 0,
          }),
          agentPricing: agentPricingPayload,
        });
      }
      router.push('/services');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to save service.');
    } finally {
      setSaving(false);
    }
  };

  // ── Loading / error states ────────────────────────────────────────────────
  if (loading) {
    return (
      <Can
        permission="services.edit"
        fallback={
          <div className="flex min-h-screen items-center justify-center p-8 bg-stone-50">
            <AccessDeniedFallback mode="inline" action="edit services" />
          </div>
        }
      >
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 text-stone-400 animate-spin" />
          <p className="text-sm text-stone-500">Loading service…</p>
        </div>
      </div>
      </Can>
    );
  }

  if (loadError) {
    return (
      <Can
        permission="services.edit"
        fallback={
          <div className="flex min-h-screen items-center justify-center p-8 bg-stone-50">
            <AccessDeniedFallback mode="inline" action="edit services" />
          </div>
        }
      >
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-8">
        <div className="bg-white rounded-xl border border-red-200 px-8 py-8 flex flex-col items-center gap-4 max-w-sm text-center">
          <AlertCircle className="w-8 h-8 text-red-400" />
          <div>
            <p className="text-sm font-semibold text-stone-900 mb-1">Failed to load</p>
            <p className="text-xs text-stone-500">{loadError}</p>
          </div>
          <button onClick={() => router.back()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />Go back
          </button>
        </div>
      </div>
      </Can>
    );
  }

  const meta = catName ? CAT_META[catName] : null;

  return (
    <Can
      permission="services.edit"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-stone-50">
          <AccessDeniedFallback mode="inline" action="edit services" />
        </div>
      }
    >
    <div className="min-h-screen bg-stone-50">

      {/* ── Top bar ── */}
      <div className="bg-white border-b border-stone-200 px-6 py-3 flex items-center gap-4 sticky top-0 z-10">
        <button onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium"
        >
          <ArrowLeft className="w-4 h-4" />Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div>
          <h1 className="text-sm font-semibold text-stone-900">Edit service</h1>
          <p className="text-[11px] text-stone-400">
            {serviceCode && (
              <span className="font-mono font-semibold text-stone-600 mr-1">{serviceCode} ·</span>
            )}
            Step {step} of 2
          </p>
        </div>

        {selectedGroup && !isFlatUsd && !isActivities && (
          <div className="flex items-center gap-2 px-2.5 py-1 bg-stone-50 rounded-lg border border-stone-200 ml-2">
            <div className="w-2 h-2 rounded-full" style={{ background: (selectedGroup as any).color || '#78716c' }} />
            <span className="text-xs font-medium text-stone-600">{selectedGroup.name}</span>
          </div>
        )}

        {catName && meta && (
          <div className="ml-auto flex items-center gap-2">
            {isAirline && airlineTypeBadgeLabel && (
              <span className={cn(
                'text-[10px] font-semibold px-2 py-0.5 rounded border',
                airlineType === 'charter'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : airlineType === 'international'
                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200',
              )}>
                {airlineTypeBadgeLabel}
              </span>
            )}
            <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded border', meta.badge)}>
              {catName}
            </span>
          </div>
        )}
      </div>

      {/* ── Body ── */}
      <div className="max-w-3xl mx-auto px-6 py-8">
        <StepIndicator step={step} catName={catName} />

        {error && (
          <div className="mb-5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        {step === 1 && (
          <ClassificationReview
            catName={catName}
            airlineType={airlineType}
            partnerGroups={partnerGroups}
            partnerGrpId={partnerGrpId}
            onGroupSelect={setPartnerGrpId}
            isAirline={isAirline}
            isPermit={isPermit}
            isActivities={isActivities}
            groupsLoading={groupsLoading}
            inventoryActivities={inventoryActivities}
            defaultActivityId={defaultActivityId}
            onDefaultActivitySelect={setDefaultActivityId}
          />
        )}

        {step === 2 && isActivities && (
          <ActivitiesStep
            activities={serviceActivities}
            onChange={setServiceActivities}
            allowAddValidity
          />
        )}

        {step === 2 && isAirline && (
          <AirlineV2Step
            airlineType={airlineType!}
            serviceType={airlineServiceType}
            vatRate={vatRate}
            usdRate={usdRate}
            markupPct={markupPct}
            sectors={airlineSectors}
            inventorySectors={inventorySectors}
            onChange={setAirlineSectors}
            allowAddValidity
          />
        )}

        {step === 2 && isTransport && (
          <>
          <PickupTimeField value={pickupTime} onChange={setPickupTime} />
          <Step4Transport
            editable
            data={{ rates: transportRates }}
            onChange={next => setTransportRates(next.rates)}
            partnerType={transportPartnerType}
            vehicleTypes={inventoryVehicleTypes}
            transportServices={inventoryTransportServices}
            defaultPartnerMargin={markupPct}
            usdRate={usdRate}
          />
          </>
        )}

        {step === 2 && isGuideStaff && (
          <GuideStaffStep
            data={s4Guide}
            onChange={setS4Guide}
            markupPercentage={markupPct}
            usdRate={usdRate}
            vatPercentage={vatRate ?? 13}
            allowAddValidity
          />
        )}

        {step === 2 && isPermit && (
          <PermitStep
            data={s4Permit}
            onChange={setS4Permit}
            markupPercentage={markupPct}
            usdRate={usdRate}
            isUsd={isUsdGroup}
            allowAddValidity
          />
        )}

        {/* ── Agent pricing section (all categories, step 2) ── */}
        {step === 2 && (
          <div className="mt-6">
            <ServiceAgentPricingSection
              data={agentPricing}
              onChange={setAgentPricing}
              inventoryAgents={inventoryAgents}
            />
          </div>
        )}

        {/* ── Footer navigation ── */}
        <div className="flex items-center justify-between mt-8 pt-6 border-t border-stone-200">
          {step > 1 ? (
            <button type="button" onClick={goBack}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />Back
            </button>
          ) : <div />}

          {step < 2 ? (
            <button type="button" onClick={goNext} disabled={!canNext()}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Continue<ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 transition-colors"
            >
              {saving ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Saving…
                </>
              ) : (
                <><Check className="w-4 h-4" />Save changes</>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
    </Can>
  );
}