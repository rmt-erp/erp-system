'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ChevronRight, ChevronLeft, AlertCircle } from 'lucide-react';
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
} from '../components/Servicesharedairlinev2';

import { Step4Transport } from '../../vendors/components/TransportStep4';
import { GuideStaffStep } from '../components/GuideStaffStep';
import { PermitStep }     from '../components/PermitStep';
import { AirlineV2Step }  from '../components/Airlinev2step';

const SERVICE_CAT_NAMES = ['Transport', 'Airline', 'Guide / Staff', 'Permit'];

const SERVICE_META: Record<string, { emoji: string; desc: string; color: string; bg: string }> = {
  Transport:       { emoji: '🚐', desc: 'Ground transportation — vehicles, routes, transfers.',    color: 'border-emerald-300 text-emerald-700', bg: 'bg-emerald-50' },
  Airline:         { emoji: '✈️', desc: 'Air travel services — sector fares with selling price.',  color: 'border-violet-300 text-violet-700',   bg: 'bg-violet-50'  },
  'Guide / Staff': { emoji: '🧭', desc: 'Trekking guides, tour staff and support personnel.',      color: 'border-orange-300 text-orange-700',   bg: 'bg-orange-50'  },
  Permit:          { emoji: '📋', desc: 'Entry permits, national park fees and trekking permits.', color: 'border-rose-300 text-rose-700',       bg: 'bg-rose-50'    },
};

interface AirlinePartnerGroup extends ServicePartnerGroup {
  serviceType?:   AirlineServiceType | null;
  fuelSurcharge?: number;
  airportTax?:    number;
}

function StepIndicator({ step, steps }: { step: number; steps: { label: string }[] }) {
  return (
    <div className="flex items-center gap-3 mb-8">
      {steps.map((s, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className={cn(
              'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all',
              step === i + 1 ? 'bg-slate-900 text-white border-slate-900' :
              step > i + 1   ? 'bg-emerald-500 text-white border-emerald-500' :
                               'bg-white text-stone-400 border-stone-200',
            )}>
              {step > i + 1 ? <Check className="w-3.5 h-3.5" /> : i + 1}
            </div>
            <span className={cn('text-xs font-medium', step === i + 1 ? 'text-stone-900' : 'text-stone-400')}>
              {s.label}
            </span>
          </div>
          {i < steps.length - 1 && (
            <div className={cn('flex-1 h-px min-w-8', step > i + 1 ? 'bg-emerald-400' : 'bg-stone-200')} />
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
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Service Type</h2>
        <p className="text-sm text-stone-500 mb-4">Choose the type of service you are onboarding.</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {serviceCats.map(cat => {
            const meta     = SERVICE_META[cat.name];
            const selected = catId === cat.id;
            const ringColor =
              cat.name === 'Transport'     ? 'ring-emerald-400' :
              cat.name === 'Airline'       ? 'ring-violet-400'  :
              cat.name === 'Guide / Staff' ? 'ring-orange-400'  : 'ring-slate-400';
            return (
              <button key={cat.id} onClick={() => onCatSelect(cat.id)}
                className={cn(
                  'relative p-4 rounded-2xl border-2 text-left transition-all hover:shadow-md',
                  selected
                    ? `${meta.color} ${meta.bg} shadow-md ring-2 ring-offset-1 ${ringColor}`
                    : 'border-stone-200 bg-white hover:border-stone-300',
                )}>
                <div className="text-2xl mb-2">{meta.emoji}</div>
                <h3 className="text-xs font-bold text-stone-900 mb-1">{cat.name}</h3>
                <p className="text-[10px] text-stone-500 leading-relaxed">{meta.desc}</p>
                {selected && (
                  <div className={cn(
                    'absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center',
                    cat.name === 'Transport'     ? 'bg-emerald-500' :
                    cat.name === 'Airline'       ? 'bg-violet-500'  :
                    cat.name === 'Guide / Staff' ? 'bg-orange-500'  : 'bg-slate-500',
                  )}>
                    <Check className="w-3 h-3 text-white" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {catId && (
        <div>
          <h2 className="text-base font-bold text-stone-900 mb-1">Partner Group</h2>
          <p className="text-sm text-stone-500 mb-4">
            {isAirline
              ? 'Select the airline pricing group. This controls service type, fuel surcharge and airport tax.'
              : 'Assign to a pricing group that controls margins and markup.'}
          </p>
          {partnerGroups.length === 0 ? (
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-sm text-stone-400 text-center">
              No partner groups available. Create one via the Groups button.
            </div>
          ) : (
            <div className="space-y-2">
              {partnerGroups.map(grp => {
                const selected = partnerGrpId === grp.id;
                return (
                  <button key={grp.id} onClick={() => onGroupSelect(grp.id)}
                    className={cn(
                      'w-full flex items-center gap-4 p-4 rounded-xl border-2 text-left transition-all hover:shadow-sm',
                      selected ? 'border-slate-900 bg-slate-50' : 'border-stone-200 bg-white hover:border-stone-300',
                    )}>
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0"
                      style={{ background: grp.color || '#6b7280' }}>
                      {grp.code?.slice(0, 2) ?? grp.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-stone-900">{grp.name}</p>
                        {isAirline && (grp as AirlinePartnerGroup).serviceType && (
                          <span className={cn(
                            'text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-full border',
                            (grp as AirlinePartnerGroup).serviceType === 'international'
                              ? 'bg-violet-50 text-violet-700 border-violet-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200',
                          )}>
                            {(grp as AirlinePartnerGroup).serviceType === 'international' ? '🌐 Intl' : '📍 National'}
                          </span>
                        )}
                      </div>
                      {isAirline ? (
                        <div className="flex items-center gap-3 mt-0.5 text-[10px] text-stone-400">
                          <span>Fuel: <strong className="text-amber-600">{(grp as AirlinePartnerGroup).fuelSurcharge ?? 0}</strong></span>
                          <span>Tax: <strong className="text-blue-600">{(grp as AirlinePartnerGroup).airportTax ?? 0}</strong></span>
                        </div>
                      ) : (
                        <p className="text-xs text-stone-400 mt-0.5 truncate">{(grp as any).description}</p>
                      )}
                    </div>
                    {!isAirline && (
                      <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 shrink-0">
                        {grp.markupPercentage ?? 0}% markup
                      </span>
                    )}
                    {selected && (
                      <div className="w-5 h-5 rounded-full bg-slate-900 flex items-center justify-center shrink-0">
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
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [vatRate, setVatRate] = useState<number | null>(null);
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  const selectedCat   = categories.find(c => c.id === catId);
  const selectedGroup = partnerGroups.find(g => g.id === partnerGrpId) as AirlinePartnerGroup | undefined;
  const isTransport   = selectedCat?.name === 'Transport';
  const isAirline     = selectedCat?.name === 'Airline';
  const isGuideStaff  = selectedCat?.name === 'Guide / Staff';
  const isPermit      = selectedCat?.name === 'Permit';
  const markupPct     = selectedGroup?.markupPercentage ?? 0;
  const transportPartnerType = (selectedGroup?.partnerType ?? 'FLAT_RATE') as any;

  const airlineServiceType = selectedGroup?.serviceType ?? 'international';
  const fuelSurcharge      = Number(selectedGroup?.fuelSurcharge ?? 0);
  const airportTax         = Number(selectedGroup?.airportTax    ?? 0);

  const steps = [
    { label: 'Classification' },
    { label: isGuideStaff ? 'Guide Pricing' : isPermit ? 'Permit Pricing' : isAirline ? 'Sector Pricing' : 'Transport Pricing' },
  ];
  const maxStep = 2;

  useEffect(() => {
    Promise.all([
      fetchServiceCategories().catch(() => []),
      serviceInventoryApi.getUSDRate().catch(() => null),
      serviceInventoryApi.getVehicleTypes().catch(() => []),
      serviceInventoryApi.getTransportServices().catch(() => []),
      fetch('/api/settings/financial-policy').then(r => r.json()).catch(() => null),
    ]).then(([cats, usd, vts, tsvcs, fp]) => {
      setCategories((cats as any[]).filter(c => c.isActive));
      setUsdRate(usd as number | null);
      setInventoryVehicleTypes((vts as any[]).filter((v: any) => v.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter((s: any) => s.isActive !== false));
      if (fp?.vatRate) setVatRate(Number(fp.vatRate));
    });
  }, []);

  useEffect(() => {
    if (!catId) { setPartnerGroups([]); setPartnerGrpId(''); return; }
    servicePartnerGroupApi.listByCat(catId)
      .then(data => setPartnerGroups(data as AirlinePartnerGroup[]))
      .catch(() => setPartnerGroups([]));
  }, [catId]);

  const canNext = () => {
    if (step === 1) return !!catId && !!partnerGrpId;
    return true;
  };

  const goNext = () => {
    if (!canNext()) { setError('Please select a service type and partner group.'); return; }
    setError(null);
    if (step < maxStep) { setStep(s => s + 1); scrollToTop(); }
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
        const validSectors = airlineSectors.filter(s => s.from.trim() && s.to.trim());
        if (validSectors.length === 0) {
          setError('Please add at least one sector (from–to) with fares.');
          setSaving(false); return;
        }
        const payload = buildAirlineV2ServicePayload({
          catId,
          partnerGroupId:   partnerGrpId,
          partnerGroupName: selectedGroup?.name ?? '',
          airlineName:      '',   // per-sector now
          serviceType:      airlineServiceType,
          sectors:          airlineSectors,
          fuelSurcharge,
          airportTax,
          vatRate:          vatRate ?? 13,
          usdRate,
        });
        await serviceApi.create(payload as any);
      } else if (isTransport) {
        await serviceApi.create(buildTransportServicePayload({ catId, partnerGroups, partnerGrpId, transportRates }));
      } else if (isGuideStaff) {
        if (s4Guide.rows.filter(r => r.roleId && r.paymentPerDay > 0).length === 0) {
          setError('Please add at least one guide role.'); setSaving(false); return;
        }
        await serviceApi.create(buildGuideStaffServicePayload({ catId, partnerGroups, partnerGrpId, s4Guide, usdRate: usdRate ?? 0 }));
      } else if (isPermit) {
        if (s4Permit.rows.filter(r => r.name && r.basePrice > 0).length === 0) {
          setError('Please add at least one permit entry.'); setSaving(false); return;
        }
        await serviceApi.create(buildPermitServicePayload({ catId, partnerGroups, partnerGrpId, s4Permit, usdRate: usdRate ?? 0 }));
      }
      router.push('/services');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to create service.');
    } finally {
      setSaving(false);
    }
  };

  const catName  = selectedCat?.name ?? '';
  const catEmoji = catName === 'Airline' ? '✈️' : catName === 'Transport' ? '🚐' : catName === 'Guide / Staff' ? '🧭' : catName === 'Permit' ? '📋' : '🏢';

  return (
    <div className="min-h-screen bg-[#f5f4f0]">
      <div className="bg-white border-b border-stone-200 px-8 py-4 flex items-center gap-4 sticky top-0 z-10 shadow-sm">
        <button onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium group">
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div>
          <h1 className="text-base font-bold text-stone-900">{catEmoji} Add Service</h1>
          <p className="text-xs text-stone-400">Step {step} of {maxStep} — {steps[step - 1]?.label}</p>
        </div>
        {selectedGroup && (
          <div className="ml-4 flex items-center gap-2 px-3 py-1.5 bg-stone-50 rounded-full border border-stone-200">
            <div className="w-2.5 h-2.5 rounded-full" style={{ background: selectedGroup.color || '#6b7280' }} />
            <span className="text-xs font-semibold text-stone-600">{selectedGroup.name}</span>
          </div>
        )}
        <div className="ml-auto">
          {catName && (
            <span className={cn(
              'px-2 py-0.5 rounded-full text-[10px] font-bold border',
              catName === 'Transport'     ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
              catName === 'Airline'       ? 'bg-violet-50 text-violet-700 border-violet-200'    :
              catName === 'Guide / Staff' ? 'bg-orange-50 text-orange-700 border-orange-200'    :
              catName === 'Permit'        ? 'bg-rose-50 text-rose-700 border-rose-200'          :
                                            'bg-stone-50 text-stone-600 border-stone-200',
            )}>
              {catName}
            </span>
          )}
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-8">
        <StepIndicator step={step} steps={steps} />

        {error && (
          <div className="mb-5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />{error}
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
            fuelSurcharge={fuelSurcharge}
            airportTax={airportTax}
            vatRate={vatRate}
            usdRate={usdRate}
            sectors={airlineSectors}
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

        <div className="flex items-center justify-between mt-6 pt-6 border-t border-stone-200">
          {step > 1 ? (
            <button type="button" onClick={goBack}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors group">
              <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
            </button>
          ) : <div />}

          {step < maxStep ? (
            <button type="button" onClick={goNext} disabled={!canNext()}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm transition-colors group">
              Continue <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={saving}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40 shadow-sm transition-colors">
              {saving
                ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
                : <><Check className="w-4 h-4" /> Add Service</>
              }
            </button>
          )}
        </div>
      </div>
    </div>
  );
}