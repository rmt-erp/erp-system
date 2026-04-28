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
  type S4GuideStaff,
  EMPTY_S4_AIRLINE,
  EMPTY_S4_TRANSPORT,
  EMPTY_S4_GUIDE_STAFF,
  calcFIT,
  calcGIT,
  scrollToTop,
  hydrateAirlineSectors,
  hydrateGuideStaffRows,
  buildTransportServicePayload,
  buildAirlineServicePayload,
  buildGuideStaffServicePayload,
  uid,
  type S4Permit, EMPTY_S4_PERMIT, calcPermitTotals, buildPermitServicePayload, hydratePermitRows,
} from '../../components/ServiceShared';

import { Step4Transport } from '../../../vendors/components/TransportStep4';
import { Step4Airline }   from '../../../vendors/components/AirlineStep4';
import { GuideStaffStep } from '../../components/GuideStaffStep';
import { PermitStep } from '../../components/PermitStep';

// ── Step indicator ─────────────────────────────────────────────────────────────
function StepIndicator({ step, catName }: { step: number; catName: string }) {
  const label2 =
    catName === 'Airline'        ? 'Sector Fares'   :
    catName === 'Guide / Staff'  ? 'Guide Pricing'  :
    catName === 'Permit'         ? 'Permit Pricing' :
    'Pricing';
  const steps = [
    { n: 1, label: 'Classification' },
    { n: 2, label: label2 },
  ];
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

// ── Classification review ─────────────────────────────────────────────────────
function ClassificationReview({
  catName, partnerGroups, partnerGrpId, onGroupSelect,
}: {
  catName:       string;
  partnerGroups: ServicePartnerGroup[];
  partnerGrpId:  string;
  onGroupSelect: (id: string) => void;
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
      {/* Service type — read-only */}
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Service Type</h2>
        <p className="text-xs text-stone-500 mb-3">
          The service type is fixed for existing records.
        </p>
        <div className={cn('flex items-center gap-4 p-4 rounded-xl border-2', catColor)}>
          <span className="text-2xl">{catEmoji}</span>
          <span className="text-sm font-bold">{catName}</span>
          <span className="ml-auto text-[10px] font-semibold bg-white/60 px-2 py-0.5 rounded border border-current">
            LOCKED
          </span>
        </div>
      </div>

      {/* Partner group — editable */}
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Partner Group</h2>
        <p className="text-sm text-stone-500 mb-4">
          Change the pricing group to update margins and markup.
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
                  <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 shrink-0">
                    {grp.markupPercentage ?? 0}% markup
                  </span>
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
  const router    = useRouter();
  const params    = useParams();
  const serviceId = Array.isArray(params.id) ? params.id[0] : (params.id as string);

  const [step,          setStep]          = useState(1);
  const [loading,       setLoading]       = useState(true);
  const [loadError,     setLoadError]     = useState<string | null>(null);
  const [serviceCode,   setServiceCode]   = useState('');
  const [categories,    setCategories]    = useState<{ id: string; name: string; isActive: boolean }[]>([]);
  const [partnerGroups, setPartnerGroups] = useState<ServicePartnerGroup[]>([]);
  const [catId,         setCatId]         = useState('');
  const [partnerGrpId,  setPartnerGrpId]  = useState('');
  const [s4Transport,   setS4Transport]   = useState<S4Transport>({ ...EMPTY_S4_TRANSPORT });
  const [s4Airline,     setS4Airline]     = useState<S4Airline>({ ...EMPTY_S4_AIRLINE });
  const [s4Guide,       setS4Guide]       = useState<S4GuideStaff>({ ...EMPTY_S4_GUIDE_STAFF });
  const [s4Permit, setS4Permit] = useState<S4Permit>({ ...EMPTY_S4_PERMIT });
  const [transportRates,             setTransportRates]             = useState<import('../../../vendors/components/TransportStep4').TransportRateRow[]>([]);
  const [inventoryVehicleTypes,      setInventoryVehicleTypes]      = useState<import('../../../vendors/components/TransportStep4').VehicleTypeOption[]>([]);
  const [inventoryTransportServices, setInventoryTransportServices] = useState<import('../../../vendors/components/TransportStep4').TransportServiceOption[]>([]);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  const selectedCat   = categories.find(c => c.id === catId);
  const selectedGroup = partnerGroups.find(g => g.id === partnerGrpId);
  const isTransport   = selectedCat?.name === 'Transport';
  const isAirline     = selectedCat?.name === 'Airline';
  const isGuideStaff  = selectedCat?.name === 'Guide / Staff';
  const isPermit = selectedCat?.name === 'Permit';
  const fitMargin     = selectedGroup?.fitMargin ?? 0;
  const gitMargin     = selectedGroup?.gitMargin ?? 0;
  const markupPct     = selectedGroup?.markupPercentage ?? 0;
  const transportPartnerType = (selectedGroup?.partnerType ?? 'FLAT_RATE') as import('../../../vendors/components/TransportStep4').TransportPartnerType;

  // ── Load all data ──────────────────────────────────────────────────────────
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

      const catName = svc.category?.name ?? '';
      const catObj  = allCats.find(c => c.name === catName);
      if (catObj) setCatId(catObj.id);
      setServiceCode(svc.code ?? '');

      if (catObj) {
        const grps = await servicePartnerGroupApi.listByCat(catObj.id).catch(() => []);
        setPartnerGroups(grps);
        if (svc.partnerGroupId) setPartnerGrpId(svc.partnerGroupId);
      }

      // Hydrate step-2 data per category
      if (catName === 'Airline') {
        setS4Airline({
          ...EMPTY_S4_AIRLINE,
          sectors: hydrateAirlineSectors(svc.airlineServices ?? []),
        });
      }

      if (catName === 'Transport') {
        setTransportRates((svc.transportVendorRates ?? []) as any[]);
      }

      if (catName === 'Guide / Staff') {
        setS4Guide({ rows: hydrateGuideStaffRows((svc as any).guideStaffRates ?? []) });
      }
      if (catName === 'Permit') {
        setS4Permit({ rows: hydratePermitRows((svc as any).permitRates ?? []) });
      }
    } catch (e: any) {
      setLoadError(e?.message ?? 'Failed to load service data.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Recompute transport FIT/GIT when partner group changes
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
        await serviceApi.update(serviceId, buildTransportServicePayload({
          catId, partnerGroups, partnerGrpId, transportRates,
        }));
      } else if (isAirline) {
        await serviceApi.update(serviceId, buildAirlineServicePayload({
          catId, partnerGroups, partnerGrpId, s4Airline,
        }));
      } else if (isGuideStaff) {
        if (s4Guide.rows.filter(r => r.roleId && r.paymentPerDay > 0).length === 0) {
          setError('Please add at least one guide role with a payment per day.');
          setSaving(false);
          return;
        }
        await serviceApi.update(serviceId, buildGuideStaffServicePayload({
          catId, partnerGroups, partnerGrpId, s4Guide,
          usdRate: usdRate ?? 0,
        }));
      } else if (isPermit) {
        if (s4Permit.rows.filter(r => r.name && r.basePrice > 0).length === 0) {
          setError('Please add at least one permit entry.');
          setSaving(false);
          return;
        }
        await serviceApi.update(serviceId, buildPermitServicePayload({
          catId, partnerGroups, partnerGrpId, s4Permit,
          usdRate: usdRate ?? 0,
        }));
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
  const catEmoji  =
    catName === 'Transport'     ? '🚐' :
    catName === 'Airline'       ? '✈️' :
    catName === 'Guide / Staff' ? '🧭' :
    catName === 'Permit'        ? '📋' : '🏢';
  const stepLabel =
    step === 1       ? 'Classification' :
    isAirline        ? 'Sector Fares'   :
    isGuideStaff     ? 'Guide Pricing'  :
    isPermit         ? 'Permit Pricing' :
                      'Transport Pricing';

  const catChipCls =
    catName === 'Transport'     ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
    catName === 'Airline'       ? 'bg-violet-50 text-violet-700 border-violet-200'    :
    catName === 'Guide / Staff' ? 'bg-orange-50 text-orange-700 border-orange-200'    :
    catName === 'Permit'        ? 'bg-rose-50 text-rose-700 border-rose-200'          :
                                  'bg-stone-50 text-stone-600 border-stone-200';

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

        {/* Step 1 */}
        {step === 1 && (
          <ClassificationReview
            catName={catName}
            partnerGroups={partnerGroups}
            partnerGrpId={partnerGrpId}
            onGroupSelect={setPartnerGrpId}
          />
        )}

        {/* Step 2: Transport */}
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

        {/* Step 2: Airline */}
        {step === 2 && isAirline && (
          <Step4Airline
            data={s4Airline}
            onChange={(k, v) => setS4Airline(d => ({ ...d, [k]: v }))}
            fitMargin={fitMargin}
            gitMargin={gitMargin}
          />
        )}

        {/* Step 2: Guide / Staff */}
        {step === 2 && isGuideStaff && (
          <GuideStaffStep
            data={s4Guide}
            onChange={setS4Guide}
            markupPercentage={markupPct}
            usdRate={usdRate}
          />
        )}

        {/* Step 2: Permit */}
        {step === 2 && isPermit && (
          <PermitStep
            data={s4Permit}
            onChange={setS4Permit}
            markupPercentage={markupPct}
            usdRate={usdRate}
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