'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ChevronRight, ChevronLeft, AlertCircle, Truck, Plane, Users, FileText, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

import {
  serviceApi,
  fetchServiceCategories,
  servicePartnerGroupApi,
  serviceInventoryApi,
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
  type AirlineSectorV2, type AirlineServiceType,
  buildAirlineV2ServicePayload,
  type InventoryAirportTax,
  type InventoryFuelSurcharge,
} from '../components/Servicesharedairlinev2';

import { Step4Transport } from '../../vendors/components/TransportStep4';
import { GuideStaffStep } from '../components/GuideStaffStep';
import { PermitStep }     from '../components/PermitStep';
import { AirlineV2Step }  from '../components/Airlinev2step';

const SERVICE_CAT_NAMES = ['Transport', 'Airline', 'Guide / Staff', 'Permit'];

const CAT_META: Record<string, {
  icon: React.ElementType;
  desc: string;
  accent: string;
  activeBorder: string;
  activeBg: string;
}> = {
  Transport:       {
    icon: Truck,
    desc: 'Ground transportation — vehicles, routes, transfers.',
    accent:       'text-teal-600',
    activeBorder: 'border-teal-300',
    activeBg:     'bg-teal-50',
  },
  Airline:         {
    icon: Plane,
    desc: 'Air travel services — sector fares with selling price.',
    accent:       'text-indigo-600',
    activeBorder: 'border-indigo-300',
    activeBg:     'bg-indigo-50',
  },
  'Guide / Staff': {
    icon: Users,
    desc: 'Trekking guides, tour staff and support personnel.',
    accent:       'text-amber-600',
    activeBorder: 'border-amber-300',
    activeBg:     'bg-amber-50',
  },
  Permit:          {
    icon: FileText,
    desc: 'Entry permits, national park fees and trekking permits.',
    accent:       'text-rose-600',
    activeBorder: 'border-rose-300',
    activeBg:     'bg-rose-50',
  },
};

interface AirlinePartnerGroup extends ServicePartnerGroup {
  serviceType?: AirlineServiceType | null;
}

function StepIndicator({ step, labels }: { step: number; labels: string[] }) {
  return (
    <div className="flex items-center gap-0 mb-8">
      {labels.map((label, i) => (
        <div key={i} className="flex items-center">
          <div className="flex items-center gap-2">
            <div className={cn(
              'w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold border transition-all',
              step === i + 1
                ? 'bg-stone-900 text-white border-stone-900'
                : step > i + 1
                  ? 'bg-emerald-500 text-white border-emerald-500'
                  : 'bg-white text-stone-400 border-stone-200',
            )}>
              {step > i + 1 ? <Check className="w-3 h-3" /> : i + 1}
            </div>
            <span className={cn(
              'text-xs font-medium',
              step === i + 1 ? 'text-stone-800' : 'text-stone-400',
            )}>
              {label}
            </span>
          </div>
          {i < labels.length - 1 && (
            <div className={cn(
              'w-12 h-px mx-3',
              step > i + 1 ? 'bg-emerald-400' : 'bg-stone-200',
            )} />
          )}
        </div>
      ))}
    </div>
  );
}

function ClassificationStep({
  categories, catId, onCatSelect, partnerGroups, partnerGrpId, onGroupSelect, isAirline,
}: {
  categories:    { id: string; name: string; isActive: boolean }[];
  catId:         string;
  onCatSelect:   (id: string) => void;
  partnerGroups: AirlinePartnerGroup[];
  partnerGrpId:  string;
  onGroupSelect: (id: string) => void;
  isAirline:     boolean;
}) {
  const serviceCats = categories.filter(c => SERVICE_CAT_NAMES.includes(c.name));

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-sm font-semibold text-stone-900 mb-1">Service type</h2>
        <p className="text-xs text-stone-500 mb-4">Choose the category for this service.</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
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
                  selected
                    ? `${meta?.activeBorder} ${meta?.activeBg} border-2`
                    : 'border-stone-200 bg-white hover:border-stone-300',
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

      {catId && (
        <div>
          <h2 className="text-sm font-semibold text-stone-900 mb-1">Partner group</h2>
          <p className="text-xs text-stone-500 mb-4">
            {isAirline
              ? 'Select the airline pricing group. Controls service type (international / national).'
              : 'Assign to a pricing group that controls margins and markup.'}
          </p>
          {partnerGroups.length === 0 ? (
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-400 text-center">
              No partner groups available. Create one via the Groups button.
            </div>
          ) : (
            <div className="space-y-2">
              {partnerGroups.map(grp => {
                const selected = partnerGrpId === grp.id;
                return (
                  <button
                    key={grp.id}
                    onClick={() => onGroupSelect(grp.id)}
                    className={cn(
                      'w-full flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all',
                      selected
                        ? 'border-stone-900 bg-stone-50'
                        : 'border-stone-200 bg-white hover:border-stone-300',
                    )}
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                      style={{ background: (grp as any).color || '#78716c' }}
                    >
                      {grp.code?.slice(0, 2) ?? grp.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-stone-900">{grp.name}</p>
                        {isAirline && (grp as AirlinePartnerGroup).serviceType && (
                          <span className={cn(
                            'text-[9px] font-semibold px-1.5 py-0.5 rounded border',
                            (grp as AirlinePartnerGroup).serviceType === 'international'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-sky-50 text-sky-700 border-sky-200',
                          )}>
                            {(grp as AirlinePartnerGroup).serviceType === 'international' ? 'International' : 'National'}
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

export default function AddServicePage() {
  const router = useRouter();

  const [step,           setStep]           = useState(1);
  const [categories,     setCategories]     = useState<{ id: string; name: string; isActive: boolean }[]>([]);
  const [partnerGroups,  setPartnerGroups]  = useState<AirlinePartnerGroup[]>([]);
  const [catId,          setCatId]          = useState('');
  const [partnerGrpId,   setPartnerGrpId]   = useState('');
  const [airlineSectors, setAirlineSectors] = useState<AirlineSectorV2[]>([]);
  const [s4Guide,        setS4Guide]        = useState<S4GuideStaff>({ ...EMPTY_S4_GUIDE_STAFF });
  const [s4Permit,       setS4Permit]       = useState<S4Permit>({ ...EMPTY_S4_PERMIT });
  const [transportRates, setTransportRates] = useState<any[]>([]);
  const [inventoryVehicleTypes,      setInventoryVehicleTypes]      = useState<any[]>([]);
  const [inventoryTransportServices, setInventoryTransportServices] = useState<any[]>([]);
  const [fuelSurcharges, setFuelSurcharges] = useState<InventoryFuelSurcharge[]>([]);
  const [airportTaxes,   setAirportTaxes]   = useState<InventoryAirportTax[]>([]);
  const [usdRate,        setUsdRate]        = useState<number | null>(null);
  const [vatRate,        setVatRate]        = useState<number | null>(null);
  const [saving,         setSaving]         = useState(false);
  const [error,          setError]          = useState<string | null>(null);

  const selectedCat   = categories.find(c => c.id === catId);
  const selectedGroup = partnerGroups.find(g => g.id === partnerGrpId) as AirlinePartnerGroup | undefined;
  const isTransport   = selectedCat?.name === 'Transport';
  const isAirline     = selectedCat?.name === 'Airline';
  const isGuideStaff  = selectedCat?.name === 'Guide / Staff';
  const isPermit      = selectedCat?.name === 'Permit';
  const markupPct     = (selectedGroup as any)?.markupPercentage ?? 0;
  const transportPartnerType = ((selectedGroup as any)?.partnerType ?? 'FLAT_RATE') as any;
  const airlineServiceType: AirlineServiceType = selectedGroup?.serviceType ?? 'international';

  const catName = selectedCat?.name ?? '';
  const stepLabels = [
    'Classification',
    isGuideStaff ? 'Staff pricing' : isPermit ? 'Permit pricing' : isAirline ? 'Sector pricing' : 'Transport pricing',
  ];

  useEffect(() => {
    Promise.all([
      fetchServiceCategories().catch(() => []),
      serviceInventoryApi.getUSDRate().catch(() => null),
      serviceInventoryApi.getVehicleTypes().catch(() => []),
      serviceInventoryApi.getTransportServices().catch(() => []),
      serviceInventoryApi.getFuelSurcharges().catch(() => []),
      serviceInventoryApi.getAirportTaxes().catch(() => []),
      fetch('/api/settings/financial-policy').then(r => r.json()).catch(() => null),
    ]).then(([cats, usd, vts, tsvcs, fuels, airportT, fp]) => {
      setCategories((cats as any[]).filter(c => c.isActive));
      setUsdRate(usd as number | null);
      setInventoryVehicleTypes((vts as any[]).filter((v: any) => v.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter((s: any) => s.isActive !== false));
      setFuelSurcharges(fuels as InventoryFuelSurcharge[]);
      setAirportTaxes(airportT as InventoryAirportTax[]);
      if (fp?.vatRate) setVatRate(Number(fp.vatRate));
    });
  }, []);

  useEffect(() => {
    if (!catId) { setPartnerGroups([]); setPartnerGrpId(''); return; }
    servicePartnerGroupApi.listByCat(catId)
      .then(data => setPartnerGroups(data as AirlinePartnerGroup[]))
      .catch(() => setPartnerGroups([]));
  }, [catId]);

  const canNext = () => step === 1 ? !!catId && !!partnerGrpId : true;

  const goNext = () => {
    if (!canNext()) { setError('Please select a service type and partner group.'); return; }
    setError(null);
    if (step < 2) { setStep(s => s + 1); scrollToTop(); }
    else handleSubmit();
  };

  const goBack = () => {
    setError(null);
    if (step > 1) { setStep(s => s - 1); scrollToTop(); }
  };

  const handleSubmit = async () => {
    setSaving(true); setError(null);
    try {
      if (isAirline) {
        const validSectors = airlineSectors.filter(s => s.fuelSurchargeId && s.airportTaxId);
        if (validSectors.length === 0) {
          setError('Please add at least one sector with fuel surcharge and airport tax selected.');
          setSaving(false); return;
        }
        const payload = buildAirlineV2ServicePayload({
          catId, partnerGroupId: partnerGrpId, partnerGroupName: selectedGroup?.name ?? '',
          serviceName: selectedGroup?.name ?? 'Airline Service', serviceType: airlineServiceType,
          sectors: airlineSectors, vatRate: vatRate ?? 13, usdRate,
        });
        await serviceApi.create(payload as any);
      } else if (isTransport) {
        await serviceApi.create(buildTransportServicePayload({ catId, partnerGroups: partnerGroups as any[], partnerGrpId, transportRates }));
      } else if (isGuideStaff) {
        if (s4Guide.rows.filter(r => r.roleId && r.paymentPerDay > 0).length === 0) {
          setError('Please add at least one guide role.'); setSaving(false); return;
        }
        await serviceApi.create(buildGuideStaffServicePayload({ catId, partnerGroups: partnerGroups as any[], partnerGrpId, s4Guide, usdRate: usdRate ?? 0 }));
      } else if (isPermit) {
        if (s4Permit.rows.filter(r => r.name && r.basePrice > 0).length === 0) {
          setError('Please add at least one permit entry.'); setSaving(false); return;
        }
        await serviceApi.create(buildPermitServicePayload({ catId, partnerGroups: partnerGroups as any[], partnerGrpId, s4Permit, usdRate: usdRate ?? 0 }));
      }
      router.push('/services');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to create service.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50">
      {/* Top bar */}
      <div className="bg-white border-b border-stone-200 px-6 py-3 flex items-center gap-4 sticky top-0 z-10">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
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
          <div className="ml-auto">
            <span className={cn(
              'text-[10px] font-semibold px-2 py-0.5 rounded border',
              catName === 'Transport' ? 'bg-teal-50 text-teal-700 border-teal-200' :
              catName === 'Airline'   ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
              catName === 'Guide / Staff' ? 'bg-amber-50 text-amber-700 border-amber-200' :
              catName === 'Permit'    ? 'bg-rose-50 text-rose-700 border-rose-200' :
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
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        {step === 1 && (
          <ClassificationStep
            categories={categories}
            catId={catId}
            onCatSelect={id => { setCatId(id); setPartnerGrpId(''); setAirlineSectors([]); }}
            partnerGroups={partnerGroups}
            partnerGrpId={partnerGrpId}
            onGroupSelect={setPartnerGrpId}
            isAirline={isAirline}
          />
        )}

        {step === 2 && isAirline && (
          <AirlineV2Step
            serviceType={airlineServiceType}
            vatRate={vatRate}
            usdRate={usdRate}
            sectors={airlineSectors}
            fuelSurcharges={fuelSurcharges}
            airportTaxes={airportTaxes}
            onChange={setAirlineSectors}
          />
        )}

        {step === 2 && isTransport && (
          <Step4Transport
            data={{ rates: transportRates }}
            onChange={next => setTransportRates(next.rates)}
            partnerType={transportPartnerType}
            vehicleTypes={inventoryVehicleTypes}
            transportServices={inventoryTransportServices}
            defaultPartnerMargin={markupPct}
            usdRate={usdRate}
          />
        )}

        {step === 2 && isGuideStaff && (
          <GuideStaffStep data={s4Guide} onChange={setS4Guide} markupPercentage={markupPct} usdRate={usdRate} />
        )}

        {step === 2 && isPermit && (
          <PermitStep data={s4Permit} onChange={setS4Permit} markupPercentage={markupPct} usdRate={usdRate} />
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between mt-8 pt-6 border-t border-stone-200">
          {step > 1 ? (
            <button
              type="button"
              onClick={goBack}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>
          ) : <div />}

          {step < 2 ? (
            <button
              type="button"
              onClick={goNext}
              disabled={!canNext()}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Continue
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 transition-colors"
            >
              {saving ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
              ) : (
                <><Check className="w-4 h-4" /> Add service</>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}