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
  type S4Transport,
  type S4Airline,
  EMPTY_S4_AIRLINE,
  EMPTY_S4_TRANSPORT,
  calcFIT,
  calcGIT,
  scrollToTop,
  hydrateAirlineSectors,
  buildTransportServicePayload,
  buildAirlineServicePayload,
} from '../../components/ServiceShared';

import { Step4Transport } from '../../../vendors/components/TransportStep4';
import { Step4Airline }   from '../../../vendors/components/AirlineStep4';

// ── Step indicator ─────────────────────────────────────────────────────────────
function StepIndicator({ step, catName }: { step: number; catName: string }) {
  const steps = catName === 'Airline'
    ? [{ n: 1, label: 'Classification' }, { n: 2, label: 'Sector Fares' }]
    : [{ n: 1, label: 'Classification' }, { n: 2, label: 'Pricing'      }];
  return (
    <div className="flex items-center gap-3 mb-8">
      {steps.map((s, i) => (
        <div key={s.n} className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className={cn(
              'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all',
              step === s.n ? 'bg-slate-900 text-white border-slate-900' :
              step > s.n  ? 'bg-emerald-500 text-white border-emerald-500' :
                            'bg-white text-stone-400 border-stone-200',
            )}>
              {step > s.n ? <Check className="w-3.5 h-3.5" /> : s.n}
            </div>
            <span className={cn('text-xs font-medium', step === s.n ? 'text-stone-900' : 'text-stone-400')}>
              {s.label}
            </span>
          </div>
          {i < steps.length - 1 && (
            <div className={cn('flex-1 h-px min-w-8', step > s.n ? 'bg-emerald-400' : 'bg-stone-200')} />
          )}
        </div>
      ))}
    </div>
  );
}

// ── Classification review (category is locked in edit, group is editable) ─────
function ClassificationReview({
  catName, partnerGroups, partnerGrpId, onGroupSelect,
}: {
  catName:       string;
  partnerGroups: ServicePartnerGroup[];
  partnerGrpId:  string;
  onGroupSelect: (id: string) => void;
}) {
  const catEmoji = catName === 'Transport' ? '🚐' : catName === 'Airline' ? '✈️' : '🏢';
  const catColor = catName === 'Transport'
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : 'border-violet-200 bg-violet-50 text-violet-700';

  return (
    <div className="space-y-6">
      {/* Service type — read-only */}
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Service Type</h2>
        <p className="text-sm text-stone-500 mb-4">Service type cannot be changed after creation.</p>
        <div className={cn('p-4 rounded-2xl border-2 flex items-center gap-4', catColor)}>
          <span className="text-3xl">{catEmoji}</span>
          <div>
            <p className="text-sm font-bold">{catName}</p>
            <p className="text-xs opacity-70">Service category locked</p>
          </div>
          <div className="ml-auto">
            <span className="text-[10px] font-bold px-2 py-0.5 bg-white/60 rounded-md border border-current/20">
              Locked
            </span>
          </div>
        </div>
      </div>

      {/* Partner group — editable */}
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Partner Group</h2>
        <p className="text-sm text-stone-500 mb-4">You can reassign the partner group.</p>
        {partnerGroups.length === 0 ? (
          <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl text-sm text-stone-400 text-center">
            No partner groups available.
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
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0"
                    style={{ background: grp.color || '#6b7280' }}>
                    {grp.code?.slice(0, 2) ?? grp.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-stone-900">{grp.name}</p>
                    {grp.description && (
                      <p className="text-xs text-stone-400 mt-0.5 truncate">{grp.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {grp.partnerType && (
                      <span className={cn(
                        'text-[10px] font-bold px-2 py-1 rounded-lg border',
                        grp.partnerType === 'FLAT_RATE'     ? 'bg-violet-50 border-violet-200 text-violet-700' :
                        grp.partnerType === 'RATE_WITH_KM'  ? 'bg-amber-50  border-amber-200  text-amber-700'  :
                        grp.partnerType === 'LOCAL_VEHICLE' ? 'bg-sky-50    border-sky-200    text-sky-700'    :
                        grp.partnerType === '4WD_VEHICLE'   ? 'bg-orange-50 border-orange-200 text-orange-700' :
                                                              'bg-stone-50  border-stone-200  text-stone-600',
                      )}>
                        {grp.partnerType === 'FLAT_RATE'     ? 'Flat Rate'     :
                        grp.partnerType === 'RATE_WITH_KM'  ? 'Rate + KM'     :
                        grp.partnerType === 'LOCAL_VEHICLE' ? 'Local Vehicle' :
                        grp.partnerType === '4WD_VEHICLE'   ? '4WD Vehicle'   :
                        grp.partnerType}
                      </span>
                    )}
                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700">
                      {grp.markupPercentage ?? 0}% markup
                    </span>
                  </div>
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

// ── Main page ──────────────────────────────────────────────────────────────────
export default function EditServicePage() {
  const router   = useRouter();
  const params   = useParams<{ id: string[] }>();
  const serviceId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [loading,   setLoading]   = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step,      setStep]      = useState(1);

  const [categories,    setCategories]    = useState<{ id: string; name: string; isActive: boolean }[]>([]);
  const [partnerGroups, setPartnerGroups] = useState<ServicePartnerGroup[]>([]);
  const [catId,         setCatId]         = useState('');
  const [partnerGrpId,  setPartnerGrpId]  = useState('');
  const [serviceCode,   setServiceCode]   = useState('');

  const [s4Transport,   setS4Transport]   = useState<S4Transport>({ ...EMPTY_S4_TRANSPORT });
  const [s4Airline,     setS4Airline]     = useState<S4Airline>({ ...EMPTY_S4_AIRLINE });
  const [transportRates, setTransportRates] = useState<
    import('../../../vendors/components/TransportStep4').TransportRateRow[]
  >([]);
  const [inventoryVehicleTypes, setInventoryVehicleTypes] = useState<
    import('../../../vendors/components/TransportStep4').VehicleTypeOption[]
  >([]);
  const [inventoryTransportServices, setInventoryTransportServices] = useState<
    import('../../../vendors/components/TransportStep4').TransportServiceOption[]
  >([]);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  const selectedCat   = categories.find(c => c.id === catId);
  const selectedGroup = partnerGroups.find(g => g.id === partnerGrpId);
  const isTransport   = selectedCat?.name === 'Transport';
  const isAirline     = selectedCat?.name === 'Airline';
  const fitMargin     = selectedGroup?.fitMargin ?? 0;
  const gitMargin     = selectedGroup?.gitMargin ?? 0;
  const transportPartnerType = (selectedGroup?.partnerType ?? 'FLAT_RATE') as
    import('../../../vendors/components/TransportStep4').TransportPartnerType;

  // ── Load service + inventories ─────────────────────────────────────────────
  const loadAll = useCallback(async () => {
    if (!serviceId) return;
    setLoading(true); setLoadError(null);
    try {
      const [cats, svc, usd, vts, tsvcs] = await Promise.all([
        fetchServiceCategories().catch(() => []),
        serviceApi.get(serviceId),
        serviceInventoryApi.getUSDRate().catch(() => null),
        serviceInventoryApi.getVehicleTypes().catch(() => []),
        serviceInventoryApi.getTransportServices().catch(() => []),
      ]);

      const allCats = (cats as { id: string; name: string; isActive: boolean }[]).filter(c => c.isActive);
      setCategories(allCats);
      setUsdRate(usd as number | null);
      setInventoryVehicleTypes((vts as any[]).filter((x: any) => x.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter((x: any) => x.isActive !== false));

      // Hydrate service state
      const catName = svc.category?.name ?? '';
      const catObj  = allCats.find(c => c.name === catName);
      if (catObj) setCatId(catObj.id);
      setServiceCode(svc.code ?? '');

      // Load partner groups for this category
      if (catObj) {
        const grps = await servicePartnerGroupApi.listByCat(catObj.id).catch(() => []);
        setPartnerGroups(grps);
        if (svc.partnerGroupId) setPartnerGrpId(svc.partnerGroupId);
      }

      // Hydrate airline sectors from mealExtraServices
      if (catName === 'Airline') {
        setS4Airline({
          ...EMPTY_S4_AIRLINE,
          sectors: hydrateAirlineSectors(svc.airlineServices ?? []),
        });
      }

      // Hydrate transport rates
      if (catName === 'Transport') {
        setTransportRates((svc.transportVendorRates ?? []) as any[]);
      }
    } catch (e: any) {
      setLoadError(e?.message ?? 'Failed to load service data.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Re-compute transport FIT/GIT when partner group changes
  useEffect(() => {
    if (!isTransport) return;
    setS4Transport(prev => {
      const updatedRates = { ...prev.vehicleRates };
      for (const routeKey of Object.keys(updatedRates)) {
        for (const vehicleKey of Object.keys(updatedRates[routeKey])) {
          const nett = updatedRates[routeKey][vehicleKey].nett;
          updatedRates[routeKey][vehicleKey] = {
            nett,
            fit: calcFIT(nett, fitMargin),
            git: calcGIT(nett, gitMargin),
          };
        }
      }
      return { ...prev, vehicleRates: updatedRates };
    });
  }, [fitMargin, gitMargin, isTransport]);

  const goNext = () => {
    setError(null);
    if (step === 1) { setStep(2); scrollToTop(); return; }
    handleSubmit();
  };

  const goBack = () => {
    setError(null);
    if (step === 2) { setStep(1); scrollToTop(); }
  };

  const handleSubmit = async () => {
    setSaving(true); setError(null);
    try {
      if (isTransport) {
        const payload = buildTransportServicePayload({
          catId, partnerGroups, partnerGrpId,
          transportRates,
        });
        await serviceApi.update(serviceId, payload);
      } else if (isAirline) {
        const payload = buildAirlineServicePayload({
          catId, partnerGroups, partnerGrpId, s4Airline,
        });
        await serviceApi.update(serviceId, payload);
      }
      router.push('/services');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to save service.');
    } finally {
      setSaving(false);
    }
  };

  // ── Loading / error states ─────────────────────────────────────────────────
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

  const catName   = selectedCat?.name ?? '';
  const catEmoji  = catName === 'Transport' ? '🚐' : catName === 'Airline' ? '✈️' : '🏢';
  const stepLabel = step === 1 ? 'Classification' : isAirline ? 'Sector Fares' : 'Transport Pricing';

  return (
    <div className="min-h-screen bg-[#f5f4f0]">
      {/* Header */}
      <div className="bg-white border-b border-stone-200 px-8 py-4 flex items-center gap-4 sticky top-0 z-10 shadow-sm">
        <button onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium group">
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div>
          <h1 className="text-base font-bold text-stone-900">{catEmoji} Edit Service</h1>
          <p className="text-xs text-stone-400">
            {serviceCode && (
              <span className="font-mono font-semibold text-stone-600 mr-1.5">{serviceCode}</span>
            )}
            Step {step} of 2 — {stepLabel}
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
            <span className={cn(
              'text-[10px] font-bold px-2 py-0.5 rounded-full border',
              catName === 'Transport'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-violet-50 text-violet-700 border-violet-200',
            )}>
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

        {/* Step 1: Classification review */}
        {step === 1 && (
          <ClassificationReview
            catName={catName}
            partnerGroups={partnerGroups}
            partnerGrpId={partnerGrpId}
            onGroupSelect={setPartnerGrpId}
          />
        )}

        {/* Step 2: Transport pricing */}
        {step === 2 && isTransport && (
          <Step4Transport
            data={{ rates: transportRates }}
            onChange={next => setTransportRates(next.rates)}
            partnerType={transportPartnerType}
            vehicleTypes={inventoryVehicleTypes}
            transportServices={inventoryTransportServices}
            defaultPartnerMargin={selectedGroup?.markupPercentage ?? 0}
            usdRate={usdRate}
          />
        )}

        {/* Step 2: Airline sector fares */}
        {step === 2 && isAirline && (
          <Step4Airline
            data={s4Airline}
            onChange={(k, v) => setS4Airline(d => ({ ...d, [k]: v }))}
            fitMargin={fitMargin}
            gitMargin={gitMargin}
          />
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between mt-6 pt-6 border-t border-stone-200">
          {step > 1 ? (
            <button type="button" onClick={goBack}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors group">
              <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
            </button>
          ) : <div />}

          {step < 2 ? (
            <button type="button" onClick={goNext}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-700 shadow-sm transition-colors group">
              Continue <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={saving}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40 shadow-sm transition-colors">
              {saving ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
              ) : (
                <><Check className="w-4 h-4" /> Save Changes</>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}