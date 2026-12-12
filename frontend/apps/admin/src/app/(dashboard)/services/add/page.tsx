'use client';

import { useFiscalYear } from '@/hooks/use-fiscal-year';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, Check, ChevronRight, ChevronLeft,
  AlertCircle, Truck, Plane, Users, FileText, Activity,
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
  type S4GuideStaff,
  EMPTY_S4_GUIDE_STAFF,
  scrollToTop,
  buildTransportServicePayload,
  buildGuideStaffServicePayload,
  type S4Permit, EMPTY_S4_PERMIT, buildPermitServicePayload,
} from '../components/ServiceShared';

import {
  type AirlineSectorV2,
  type AirlineServiceType,
  type AirlineType,
  type InventoryAirlineSector,
  buildAirlineV2ServicePayload,
  isFlatUsdAirline,
  isAirlineSectorFilled,
} from '../components/Servicesharedairlinev2';

import { Step4Transport } from '../../vendors/components/TransportStep4';
import { PickupTimeField } from '../components/PIckupTimeField';
import { GuideStaffStep } from '../components/GuideStaffStep';
import { PermitStep }     from '../components/PermitStep';
import { AirlineV2Step }  from '../components/Airlinev2step';
import { ActivitiesStep } from '../components/ActivitiesStep';
import { ServiceAgentPricingSection } from '../components/ServiceAgentPricingSection';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { usePermission } from '@/hooks/use-permission';

// ── Constants ─────────────────────────────────────────────────────────────────

const SERVICE_CAT_NAMES = ['Transport', 'Airline', 'Guide / Staff', 'Permit', 'Activities'];

const CAT_META: Record<string, {
  icon: React.ElementType;
  desc: string;
  accent: string;
  activeBorder: string;
  activeBg: string;
}> = {
  Transport:       { icon: Truck,     desc: 'Ground transportation — vehicles, routes, transfers.',    accent: 'text-teal-600',   activeBorder: 'border-teal-300',   activeBg: 'bg-teal-50'   },
  Airline:         { icon: Plane,     desc: 'Air travel services — sector fares with selling price.',  accent: 'text-indigo-600', activeBorder: 'border-indigo-300', activeBg: 'bg-indigo-50' },
  'Guide / Staff': { icon: Users,     desc: 'Trekking guides, tour staff and support personnel.',      accent: 'text-amber-600',  activeBorder: 'border-amber-300',  activeBg: 'bg-amber-50'  },
  Permit:          { icon: FileText,  desc: 'Entry permits, national park fees and trekking permits.', accent: 'text-rose-600',   activeBorder: 'border-rose-300',   activeBg: 'bg-rose-50'   },
  Activities:      { icon: Activity,  desc: 'Tours, excursions and curated experiences.',              accent: 'text-violet-600', activeBorder: 'border-violet-300', activeBg: 'bg-violet-50' },
};

interface AirlinePartnerGroup extends ServicePartnerGroup {
  serviceType?: AirlineServiceType | null;
  airlineType?: AirlineType | null;
  markupPercentage?: number;
}

function sortByCode<T extends { code?: string; name: string }>(arr: T[]): T[] {
  return [...arr].sort((a, b) =>
    (a.code ?? a.name).localeCompare(b.code ?? b.name, undefined, {
      numeric: true, sensitivity: 'base',
    })
  );
}

// ── Step indicator ────────────────────────────────────────────────────────────

function StepIndicator({ step, labels }: { step: number; labels: string[] }) {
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

// ── Airline type selector ─────────────────────────────────────────────────────

function AirlineTypeSelector({
  value, onChange,
}: { value: AirlineType | null; onChange: (t: AirlineType) => void }) {
  const options: { label: string; sub: string; value: AirlineType }[] = [
    { label: 'NPR Fare',      sub: 'Domestic routes in Nepal, priced in NPR',     value: 'local'      },
    { label: 'USD Fare',  sub: 'Nepal routes for foreign nationals (NPR/USD)', value: 'foreigner'  },
    { label: 'International',      sub: 'International sectors — no partner group',     value: 'international' as AirlineType },
    { label: 'Charter Flight',     sub: 'Helicopter / charter — custom route & price, 10% margin by default', value: 'charter' as AirlineType },
  ];
  return (
    <div>
      <h2 className="text-sm font-semibold text-stone-900 mb-1">Airline type</h2>
      <p className="text-xs text-stone-500 mb-4">Select the pricing context for this airline service.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {options.map(opt => (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className={cn(
              'p-3.5 rounded-xl border text-left transition-all',
              value === opt.value
                ? 'border-indigo-300 bg-indigo-50 border-2'
                : 'border-stone-200 bg-white hover:border-stone-300',
            )}
          >
            <p className="text-xs font-semibold text-stone-900">{opt.label}</p>
            <p className="text-[10px] text-stone-500 mt-0.5 leading-relaxed">{opt.sub}</p>
            {value === opt.value && (
              <div className="mt-2 w-4 h-4 rounded-full bg-indigo-600 flex items-center justify-center ml-auto">
                <Check className="w-2.5 h-2.5 text-white" />
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Classification step ───────────────────────────────────────────────────────

interface InventoryActivityOption {
  id:          string;
  productName: string;
  isActive:    boolean;
}

function ClassificationStep({
  categories, catId, onCatSelect,
  airlineType, onAirlineTypeSelect,
  partnerGroups, partnerGrpId, onGroupSelect,
  isAirline, isPermit, isActivities, groupsLoading,
  inventoryActivities, defaultActivityId, onDefaultActivitySelect,
}: {
  categories:                { id: string; name: string; isActive: boolean }[];
  catId:               string;
  onCatSelect:         (id: string) => void;
  airlineType:         AirlineType | null;
  onAirlineTypeSelect: (t: AirlineType) => void;
  partnerGroups:       AirlinePartnerGroup[];
  partnerGrpId:        string;
  onGroupSelect:       (id: string) => void;
  isAirline:           boolean;
  isPermit:            boolean;
  isActivities:        boolean;
  groupsLoading:       boolean;
  inventoryActivities:       InventoryActivityOption[];
  defaultActivityId:         string;
  onDefaultActivitySelect:   (id: string) => void;
}) {
  const serviceCats      = categories.filter(c => SERVICE_CAT_NAMES.includes(c.name));
  const showGroupSection = catId && !isActivities && (!isAirline || (airlineType !== null && !isFlatUsdAirline(airlineType)));

  const visibleGroups = sortByCode(
    isAirline && airlineType
      ? partnerGroups.filter(g => g.airlineType === airlineType)
      : partnerGroups
  );

  return (
    <div className="space-y-8">
      {/* Service type */}
      <div>
        <h2 className="text-sm font-semibold text-stone-900 mb-1">Service type</h2>
        <p className="text-xs text-stone-500 mb-4">Choose the category for this service.</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {serviceCats.map(cat => {
            const meta     = CAT_META[cat.name];
            const Icon     = meta?.icon ?? Truck;
            const selected = catId === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => onCatSelect(cat.id)}
                className={cn(
                  'relative p-4 rounded-xl border text-left transition-all hover:shadow-sm',
                  selected ? `${meta?.activeBorder} ${meta?.activeBg} border-2` : 'border-stone-200 bg-white hover:border-stone-300',
                )}
              >
                <div className="w-8 h-8 rounded-lg border border-stone-200 bg-white flex items-center justify-center mb-3">
                  <Icon className={cn('w-4 h-4', selected ? meta?.accent : 'text-stone-400')} />
                </div>
                <p className="text-xs font-semibold text-stone-900 mb-1">{cat.name}</p>
                <p className="text-[10px] text-stone-500 leading-relaxed">{meta?.desc}</p>
                {selected && (
                  <div className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-stone-900 flex items-center justify-center">
                    <Check className="w-2.5 h-2.5 text-white" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Airline type */}
      {isAirline && catId && (
        <AirlineTypeSelector value={airlineType} onChange={onAirlineTypeSelect} />
      )}

      {/* Activities group pre-select */}
      {isActivities && catId && (
        <div>
          <h2 className="text-sm font-semibold text-stone-900 mb-1">Activity group</h2>
          <p className="text-xs text-stone-500 mb-4">
            Optionally pre-select a group from inventory. All activities added in the next step will default to this group.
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

      {/* Partner group */}
      {showGroupSection && (
        <div>
          <h2 className="text-sm font-semibold text-stone-900 mb-1">Partner group</h2>
          <p className="text-xs text-stone-500 mb-4">
            {isAirline
              ? `Pricing group for ${airlineType === 'local' ? 'local' : 'foreigner'} airline — controls commission type and markup.`
              : 'Assign to a pricing group that controls margins and markup.'
            }
          </p>
          {groupsLoading ? (
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-400 text-center">
              Loading groups…
            </div>
          ) : visibleGroups.length === 0 ? (
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-400 text-center">
              {isAirline
                ? `No ${airlineType} airline groups available. Create one via the Groups button.`
                : 'No partner groups available. Create one via the Groups button.'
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
                        {isAirline && (grp.markupPercentage ?? 0) > 0 && (
                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-stone-100 text-stone-600 border-stone-200">
                            {grp.markupPercentage}% markup
                          </span>
                        )}
                        {isPermit && (grp as any).isUsd && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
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
                        {grp.markupPercentage ?? 0}% markup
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

export default function AddServicePage() {
  const router = useRouter();
  const canCreate = usePermission('services.create');

  const { selectedFyId } = useFiscalYear();
  const [step,              setStep]              = useState(1);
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
  const [serviceActivities,    setServiceActivities]    = useState<ServiceActivityRecord[]>([]);
  const [inventoryActivities,  setInventoryActivities]  = useState<InventoryActivityOption[]>([]);
  const [defaultActivityId,    setDefaultActivityId]    = useState('');
  // ── Agent pricing ─────────────────────────────────────────────────────────
  const [inventoryAgents,   setInventoryAgents]   = useState<InventoryAgentItem[]>([]);
  const [agentPricing,      setAgentPricing]      = useState<ServiceAgentPricingRecord[]>([]);

  const selectedCat         = categories.find(c => c.id === catId);
  const selectedGroup       = partnerGroups.find(g => g.id === partnerGrpId) as AirlinePartnerGroup | undefined;
  const isTransport         = selectedCat?.name === 'Transport';
  const isAirline           = selectedCat?.name === 'Airline';
  const isGuideStaff        = selectedCat?.name === 'Guide / Staff';
  const isPermit            = selectedCat?.name === 'Permit';
  const isActivities        = selectedCat?.name === 'Activities';
  const markupPct           = selectedGroup?.markupPercentage ?? 0;
  const isUsdGroup          = isPermit ? ((selectedGroup as any)?.isUsd ?? false) : false;
  const transportPartnerType = ((selectedGroup as any)?.partnerType ?? 'FLAT_RATE') as any;
  const airlineServiceType: AirlineServiceType = (selectedGroup?.serviceType as AirlineServiceType) ?? 'non-commission';
  const catName             = selectedCat?.name ?? '';

  const stepLabels = [
    'Classification',
    isGuideStaff   ? 'Staff pricing'   :
    isPermit       ? 'Permit pricing'  :
    isAirline      ? 'Sector pricing'  :
    isActivities   ? 'Activities'      :
                     'Transport pricing',
  ];

  // Load static inventory once (including agents)
  useEffect(() => {
    Promise.all([
      fetchServiceCategories().catch(() => []),
      serviceInventoryApi.getUSDRate().catch(() => null),
      serviceInventoryApi.getVehicleTypes().catch(() => []),
      serviceInventoryApi.getTransportServices().catch(() => []),
      serviceInventoryApi.getAirlineSectors().catch(() => []),
      fetch('/api/settings/financial-policy').then(r => r.json()).catch(() => null),
      serviceInventoryApi.getAgents().catch(() => []),
      serviceInventoryApi.getActivities().catch(() => []),
    ]).then(([cats, usd, vts, tsvcs, airSectors, fp, agents, invActivities]) => {
      setCategories((cats as any[]).filter(c => c.isActive));
      setUsdRate(usd as number | null);
      setInventoryVehicleTypes((vts as any[]).filter((v: any) => v.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter((s: any) => s.isActive !== false));
      setInventorySectors(airSectors as InventoryAirlineSector[]);
      if (fp?.vatRate) setVatRate(Number(fp.vatRate));
      setInventoryAgents((agents as InventoryAgentItem[]).filter(a => a.isActive !== false));
      setInventoryActivities((invActivities as InventoryActivityOption[]).filter(a => a.isActive !== false));
    });
  }, []);

  // ── Fetch partner groups ──────────────────────────────────────────────────
  useEffect(() => {
    if (!catId || isActivities) {
      setPartnerGroups([]);
      setPartnerGrpId('');
      return;
    }

    const currentCatName = categories.find(c => c.id === catId)?.name;
    const isAirlineCat   = currentCatName === 'Airline';

    // Charter flights (like international) never use a partner group
    if (isAirlineCat && (!airlineType || airlineType === 'charter')) {
      setPartnerGroups([]);
      setPartnerGrpId('');
      return;
    }

    setGroupsLoading(true);
    servicePartnerGroupApi
      .listByCat(catId, isAirlineCat ? airlineType : null)
      .then(data => {
        setPartnerGroups(data as AirlinePartnerGroup[]);
        setPartnerGrpId(prev => {
          const stillThere = (data as AirlinePartnerGroup[]).some(g => g.id === prev);
          return stillThere ? prev : '';
        });
      })
      .catch(() => setPartnerGroups([]))
      .finally(() => setGroupsLoading(false));
  }, [catId, airlineType, categories, isActivities]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCatSelect = (id: string) => {
    setCatId(id);
    setPartnerGrpId('');
    setAirlineSectors([]);
    setAirlineType(null);
    setServiceActivities([]);
    setAgentPricing([]);
    setDefaultActivityId('');
  };

  const handleAirlineTypeSelect = (t: AirlineType) => {
    setAirlineType(t);
    setPartnerGrpId('');
  };

  const canNext = () => {
    if (!catId) return false;
    if (isActivities) return true;
    if (isAirline && !airlineType) return false;
    if (isAirline && isFlatUsdAirline(airlineType)) return true;
    if (!partnerGrpId) return false;
    return true;
  };

  const goNext = () => {
    if (!canNext()) {
      setError(
        isAirline && !airlineType
          ? 'Please select an airline type.'
          : 'Please select a service type and partner group.',
      );
      return;
    }
    setError(null);
    if (step < 2) {
      // Pre-populate activities with the selected default group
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

  const handleSubmit = async () => {
    if (!canCreate) { setError('You do not have permission to create services.'); return; }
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
        await serviceApi.create({
          ...(selectedFyId ? { fiscalYearId: selectedFyId } : {}),
          categoryId:        catId,
          // Unique names only — the same activity can be entered for several validity periods.
          name:              [...new Set(valid.map(a => a.name))].join(', '),
          serviceActivities: valid,
          agentPricing:      agentPricingPayload,
        });
      } else if (isAirline) {
        const validSectors = airlineSectors.filter(s => isAirlineSectorFilled(s, airlineType));
        if (!validSectors.length) {
          setError(airlineType === 'charter' ? 'Please add at least one charter flight with a route.' : 'Please add at least one sector.');
          setSaving(false); return;
        }
        await serviceApi.create({
          ...(selectedFyId ? { fiscalYearId: selectedFyId } : {}),
          ...buildAirlineV2ServicePayload({
            catId,
            partnerGroupId:   isFlatUsdAirline(airlineType) ? '' : partnerGrpId,
            partnerGroupName: airlineType === 'charter' ? 'Charter' : airlineType === 'international' ? 'International' : (selectedGroup?.name ?? ''),
            serviceName:
              airlineSectors.filter(s => s.sectorName).map(s => s.sectorName.trim()).join(' / ')
              || (airlineType === 'charter' ? 'Charter Flight' : airlineType === 'international' ? 'International Sector' : selectedGroup?.name)
              || 'Airline Service',
            airlineType: airlineType!,
            serviceType: isFlatUsdAirline(airlineType) ? 'non-commission' : airlineServiceType,
            sectors:     airlineSectors,
            vatRate:     vatRate ?? 13,
            markupPct:   markupPct,
            usdRate,
          }) as any,
          agentPricing: agentPricingPayload,
        });
      } else if (isTransport) {
        const transportServiceName = transportRates.length > 0
          ? [...new Set(transportRates.map((r: any) => r.serviceName).filter(Boolean))].join(', ')
          : 'Transport Service';
        await serviceApi.create({
          ...(selectedFyId ? { fiscalYearId: selectedFyId } : {}),
          ...buildTransportServicePayload({ catId, partnerGroups: partnerGroups as any[], partnerGrpId, transportRates, serviceName: transportServiceName }),
          pickupTime: pickupTime || null,
          agentPricing: agentPricingPayload,
        });
      } else if (isGuideStaff) {
        if (!s4Guide.rows.filter(r => r.roleId && r.paymentPerDay > 0).length) { setError('Please add at least one guide role.'); setSaving(false); return; }
        await serviceApi.create({
          ...(selectedFyId ? { fiscalYearId: selectedFyId } : {}),
          ...buildGuideStaffServicePayload({ catId, partnerGroups: partnerGroups as any[], partnerGrpId, s4Guide, usdRate: usdRate ?? 0, vatRate: vatRate ?? 13 }),
          agentPricing: agentPricingPayload,
        });
      } else if (isPermit) {
        if (!s4Permit.rows.filter(r => r.name && r.basePrice > 0).length) { setError('Please add at least one permit entry.'); setSaving(false); return; }
        await serviceApi.create({
          ...(selectedFyId ? { fiscalYearId: selectedFyId } : {}),
          ...buildPermitServicePayload({ catId, partnerGroups: partnerGroups as any[], partnerGrpId, s4Permit, usdRate: usdRate ?? 0 }),
          agentPricing: agentPricingPayload,
        });
      }
      router.push('/services');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to create service.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Can
      permission="services.create"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-stone-50">
          <AccessDeniedFallback mode="inline" action="add a new service" />
        </div>
      }
    >
    <div className="min-h-screen bg-stone-50">
      {/* Top bar */}
      <div className="bg-white border-b border-stone-200 px-6 py-3 flex items-center gap-4 sticky top-0 z-10">
        <button onClick={() => router.back()} className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium">
          <ArrowLeft className="w-4 h-4" />Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div>
          <h1 className="text-sm font-semibold text-stone-900">Add service</h1>
          <p className="text-[11px] text-stone-400">Step {step} of 2 — {stepLabels[step - 1]}</p>
        </div>
        {selectedGroup && (
          <div className="flex items-center gap-2 px-2.5 py-1 bg-stone-50 rounded-lg border border-stone-200 ml-2">
            <div className="w-2 h-2 rounded-full" style={{ background: (selectedGroup as any).color || '#78716c' }} />
            <span className="text-xs font-medium text-stone-600">{selectedGroup.name}</span>
          </div>
        )}
        {catName && (
          <div className="ml-auto flex items-center gap-2">
            {isAirline && airlineType && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded border bg-indigo-50 text-indigo-700 border-indigo-200">
                {airlineType === 'local'
                  ? 'NPR FARE'
                  : airlineType === 'foreigner'
                    ? 'USD Fare'
                    : airlineType === 'charter'
                      ? 'Charter Flight'
                      : 'International Sector'}
              </span>
            )}
            <span className={cn(
              'text-[10px] font-semibold px-2 py-0.5 rounded border',
              catName === 'Transport'     ? 'bg-teal-50 text-teal-700 border-teal-200' :
              catName === 'Airline'       ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
              catName === 'Guide / Staff' ? 'bg-amber-50 text-amber-700 border-amber-200' :
              catName === 'Permit'        ? 'bg-rose-50 text-rose-700 border-rose-200' :
              catName === 'Activities'    ? 'bg-violet-50 text-violet-700 border-violet-200' :
                                            'bg-stone-50 text-stone-600 border-stone-200',
            )}>
              {catName}
            </span>
          </div>
        )}
      </div>

      <div className="max-w-3xl mx-auto px-6 py-8">
        <StepIndicator step={step} labels={stepLabels} />

        {error && (
          <div className="mb-5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />{error}
          </div>
        )}

        {step === 1 && (
          <ClassificationStep
            categories={categories}
            catId={catId}
            onCatSelect={handleCatSelect}
            airlineType={airlineType}
            onAirlineTypeSelect={handleAirlineTypeSelect}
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
          />
        )}

        {step === 2 && isTransport && (
          <>
          <PickupTimeField value={pickupTime} onChange={setPickupTime} />
          <Step4Transport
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
          <GuideStaffStep data={s4Guide} onChange={setS4Guide} markupPercentage={markupPct} usdRate={usdRate} vatPercentage={vatRate ?? 13} />
        )}

        {step === 2 && isPermit && (
          <PermitStep data={s4Permit} onChange={setS4Permit} markupPercentage={markupPct} usdRate={usdRate} isUsd={isUsdGroup} />
        )}

        {/* ── Agent pricing section (all non-Activities categories, step 2) ── */}
        {step === 2 && (
          <div className="mt-6">
            <ServiceAgentPricingSection
              data={agentPricing}
              onChange={setAgentPricing}
              inventoryAgents={inventoryAgents}
            />
          </div>
        )}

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
              {saving
                ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
                : <><Check className="w-4 h-4" /> Add service</>
              }
            </button>
          )}
        </div>
      </div>
    </div>
    </Can>
  );
}