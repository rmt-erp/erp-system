'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { ArrowLeft, Check, ChevronRight, ChevronLeft, AlertCircle, Loader2 } from 'lucide-react';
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
  hydrateGuideStaffRows,
  buildTransportServicePayload,
  buildGuideStaffServicePayload,
  type S4Permit, EMPTY_S4_PERMIT, buildPermitServicePayload, hydratePermitRows,
} from '../../components/ServiceShared';

import {
  type AirlineSectorV2, type AirlineServiceType, type AirlineV2,
  buildAirlineV2ServicePayload, hydrateAirlineV2Sectors,
} from '../../components/Servicesharedairlinev2';

import { Step4Transport } from '../../../vendors/components/TransportStep4';
import { GuideStaffStep } from '../../components/GuideStaffStep';
import { PermitStep }     from '../../components/PermitStep';
import { AirlineV2Step }  from '../../components/Airlinev2step';

interface AirlinePartnerGroup extends ServicePartnerGroup {
  serviceType?:   AirlineServiceType | null;
  fuelSurcharge?: number;
  airportTax?:    number;
}

function StepIndicator({ step, catName }: { step: number; catName: string }) {
  const steps = [
    { label: 'Classification' },
    {
      label: catName === 'Guide / Staff' ? 'Guide Pricing' :
             catName === 'Permit'        ? 'Permit Pricing' :
             catName === 'Airline'       ? 'Sector Pricing' : 'Pricing',
    },
  ];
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

function ClassificationReview({
  catName, partnerGroups, partnerGrpId, onGroupSelect, isAirline,
}: {
  catName: string; partnerGroups: AirlinePartnerGroup[];
  partnerGrpId: string; onGroupSelect: (id: string) => void; isAirline: boolean;
}) {
  const catEmoji =
    catName === 'Transport'     ? '🚐' :
    catName === 'Airline'       ? '✈️' :
    catName === 'Guide / Staff' ? '🧭' :
    catName === 'Permit'        ? '📋' : '🏢';
  const catColor =
    catName === 'Transport'     ? 'border-emerald-200 bg-emerald-50 text-emerald-700' :
    catName === 'Airline'       ? 'border-violet-200 bg-violet-50 text-violet-700'    :
    catName === 'Guide / Staff' ? 'border-orange-200 bg-orange-50 text-orange-700'    :
    catName === 'Permit'        ? 'border-rose-200 bg-rose-50 text-rose-700'          :
                                  'border-stone-200 bg-stone-50 text-stone-700';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Service Type</h2>
        <p className="text-xs text-stone-500 mb-3">The service type is fixed for existing records.</p>
        <div className={cn('flex items-center gap-4 p-4 rounded-xl border-2', catColor)}>
          <span className="text-2xl">{catEmoji}</span>
          <span className="text-sm font-bold">{catName}</span>
          <span className="ml-auto text-[10px] font-semibold bg-white/60 px-2 py-0.5 rounded border border-current">LOCKED</span>
        </div>
      </div>

      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Partner Group</h2>
        <p className="text-sm text-stone-500 mb-4">
          {isAirline
            ? 'Change the pricing group to update fuel surcharge, airport tax and service type.'
            : 'Change the pricing group to update margins and markup.'}
        </p>
        {partnerGroups.length === 0 ? (
          <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-sm text-stone-400 text-center">
            No partner groups available for this category.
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
                      {isAirline && grp.serviceType && (
                        <span className={cn(
                          'text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-full border',
                          grp.serviceType === 'international'
                            ? 'bg-violet-50 text-violet-700 border-violet-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200',
                        )}>
                          {grp.serviceType === 'international' ? '🌐 Intl' : '📍 National'}
                        </span>
                      )}
                    </div>
                    {isAirline ? (
                      <div className="flex items-center gap-3 mt-0.5 text-[10px] text-stone-400">
                        <span>Fuel: <strong className="text-amber-600">{grp.fuelSurcharge ?? 0}</strong></span>
                        <span>Tax: <strong className="text-blue-600">{grp.airportTax ?? 0}</strong></span>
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
    </div>
  );
}

export default function EditServicePage() {
  const router    = useRouter();
  const params    = useParams();
  const serviceId = Array.isArray(params.id) ? params.id[0] : (params.id as string);

  const [step,           setStep]           = useState(1);
  const [loading,        setLoading]        = useState(true);
  const [loadError,      setLoadError]      = useState<string | null>(null);
  const [serviceCode,    setServiceCode]    = useState('');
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

  const maxStep = 2;

  const loadAll = useCallback(async () => {
    if (!serviceId) return;
    setLoading(true); setLoadError(null);
    try {
      const [cats, svc, usd, vts, tsvcs, fp] = await Promise.all([
        fetchServiceCategories().catch(() => []),
        serviceApi.get(serviceId),
        serviceInventoryApi.getUSDRate().catch(() => null),
        serviceInventoryApi.getVehicleTypes().catch(() => []),
        serviceInventoryApi.getTransportServices().catch(() => []),
        fetch('/api/settings/financial-policy').then(r => r.json()).catch(() => null),
      ]);

      const allCats = (cats as { id: string; name: string; isActive: boolean }[]).filter(c => c.isActive);
      setCategories(allCats);
      setUsdRate(usd as number | null);
      setInventoryVehicleTypes((vts as any[]).filter((x: any) => x.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter((x: any) => x.isActive !== false));
      if (fp?.vatRate) setVatRate(Number(fp.vatRate));

      const catName = svc.category?.name ?? '';
      const catObj  = allCats.find(c => c.name === catName);
      if (catObj) setCatId(catObj.id);
      setServiceCode(svc.code ?? '');

      if (catObj) {
        const grps = await servicePartnerGroupApi.listByCat(catObj.id).catch(() => []);
        setPartnerGroups(grps as AirlinePartnerGroup[]);
        if (svc.partnerGroupId) setPartnerGrpId(svc.partnerGroupId);
      }

      if (catName === 'Airline') {
        setAirlineSectors(hydrateAirlineV2Sectors((svc as any).airlineV2 as AirlineV2 | null));
      }
      if (catName === 'Transport')     setTransportRates((svc.transportVendorRates ?? []) as any[]);
      if (catName === 'Guide / Staff') setS4Guide({ rows: hydrateGuideStaffRows((svc as any).guideStaffRates ?? []) });
      if (catName === 'Permit')        setS4Permit({ rows: hydratePermitRows((svc as any).permitRates ?? []) });

    } catch (e: any) {
      setLoadError(e?.message ?? 'Failed to load service data.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const canNext = () => {
    if (step === 1) return !!catId && !!partnerGrpId;
    return true;
  };

  const goNext = () => {
    if (!canNext()) { setError('Please select a partner group.'); return; }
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
        if (airlineSectors.filter(s => s.from.trim() && s.to.trim()).length === 0) {
          setError('Please add at least one sector.'); setSaving(false); return;
        }
        const payload = buildAirlineV2ServicePayload({
          catId,
          partnerGroupId:   partnerGrpId,
          partnerGroupName: selectedGroup?.name ?? '',
          airlineName:      '',   // per-sector
          serviceType:      airlineServiceType,
          sectors:          airlineSectors,
          fuelSurcharge,
          airportTax,
          vatRate:          vatRate ?? 13,
          usdRate,
        });
        await serviceApi.update(serviceId, payload as any);
      } else if (isTransport) {
        await serviceApi.update(serviceId, buildTransportServicePayload({ catId, partnerGroups, partnerGrpId, transportRates }));
      } else if (isGuideStaff) {
        if (s4Guide.rows.filter(r => r.roleId && r.paymentPerDay > 0).length === 0) {
          setError('Please add at least one guide role.'); setSaving(false); return;
        }
        await serviceApi.update(serviceId, buildGuideStaffServicePayload({ catId, partnerGroups, partnerGrpId, s4Guide, usdRate: usdRate ?? 0 }));
      } else if (isPermit) {
        if (s4Permit.rows.filter(r => r.name && r.basePrice > 0).length === 0) {
          setError('Please add at least one permit entry.'); setSaving(false); return;
        }
        await serviceApi.update(serviceId, buildPermitServicePayload({ catId, partnerGroups, partnerGrpId, s4Permit, usdRate: usdRate ?? 0 }));
      }
      router.push('/services');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to save service.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f4f0] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-stone-400 animate-spin" />
          <p className="text-sm text-stone-500 font-medium">Loading service data…</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#f5f4f0] flex items-center justify-center">
        <div className="bg-white rounded-2xl border border-red-200 shadow-sm px-8 py-8 flex flex-col items-center gap-4 max-w-md text-center">
          <AlertCircle className="w-10 h-10 text-red-400" />
          <div>
            <p className="text-base font-semibold text-stone-900 mb-1">Failed to load service</p>
            <p className="text-sm text-stone-500">{loadError}</p>
          </div>
          <button onClick={() => router.back()}
            className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors">
            <ArrowLeft className="w-4 h-4" /> Go Back
          </button>
        </div>
      </div>
    );
  }

  const catName  = selectedCat?.name ?? '';
  const catEmoji = catName === 'Transport' ? '🚐' : catName === 'Airline' ? '✈️' : catName === 'Guide / Staff' ? '🧭' : catName === 'Permit' ? '📋' : '🏢';
  const catChipCls =
    catName === 'Transport'     ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
    catName === 'Airline'       ? 'bg-violet-50 text-violet-700 border-violet-200'    :
    catName === 'Guide / Staff' ? 'bg-orange-50 text-orange-700 border-orange-200'    :
    catName === 'Permit'        ? 'bg-rose-50 text-rose-700 border-rose-200'          :
                                  'bg-stone-50 text-stone-600 border-stone-200';

  return (
    <div className="min-h-screen bg-[#f5f4f0]">
      <div className="bg-white border-b border-stone-200 px-8 py-4 flex items-center gap-4 sticky top-0 z-10 shadow-sm">
        <button onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium group">
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div>
          <h1 className="text-base font-bold text-stone-900">{catEmoji} Edit Service</h1>
          <p className="text-xs text-stone-400">
            {serviceCode && <span className="font-mono font-semibold text-stone-600 mr-1.5">{serviceCode}</span>}
            Step {step} of {maxStep}
          </p>
        </div>
        {selectedGroup && (
          <div className="ml-4 flex items-center gap-2 px-3 py-1.5 bg-stone-50 rounded-full border border-stone-200">
            <div className="w-2.5 h-2.5 rounded-full" style={{ background: selectedGroup.color || '#6b7280' }} />
            <span className="text-xs font-semibold text-stone-600">{selectedGroup.name}</span>
          </div>
        )}
        <div className="ml-auto">
          {catName && (
            <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border', catChipCls)}>
              {catName}
            </span>
          )}
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-8">
        <StepIndicator step={step} catName={catName} />

        {error && (
          <div className="mb-5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />{error}
          </div>
        )}

        {step === 1 && (
          <ClassificationReview
            catName={catName}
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
                : <><Check className="w-4 h-4" /> Save Changes</>
              }
            </button>
          )}
        </div>
      </div>
    </div>
  );
}