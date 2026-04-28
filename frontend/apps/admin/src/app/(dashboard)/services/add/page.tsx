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
  type S4Transport,
  type S4Airline,
  type S4GuideStaff,
  EMPTY_S4_AIRLINE,
  EMPTY_S4_TRANSPORT,
  EMPTY_S4_GUIDE_STAFF,
  calcFIT,
  calcGIT,
  scrollToTop,
  buildTransportServicePayload,
  buildAirlineServicePayload,
  buildGuideStaffServicePayload,
  type S4Permit, EMPTY_S4_PERMIT, calcPermitTotals, buildPermitServicePayload, hydratePermitRows,
} from '../components/ServiceShared';

import { Step4Transport } from '../../vendors/components/TransportStep4';
import { Step4Airline }   from '../../vendors/components/AirlineStep4';
import { GuideStaffStep } from '../components/GuideStaffStep';
import { PermitStep } from '../components/PermitStep';

// ── Service categories supported ──────────────────────────────────────────────
const SERVICE_CAT_NAMES = ['Transport', 'Airline', 'Guide / Staff', 'Permit'];

const SERVICE_META: Record<string, { emoji: string; desc: string; color: string; bg: string }> = {
  Transport: {
    emoji: '🚐',
    desc:  'Ground transportation — vehicles, routes, transfers and excursions.',
    color: 'border-emerald-300 text-emerald-700',
    bg:    'bg-emerald-50',
  },
  Airline: {
    emoji: '✈️',
    desc:  'Air travel services — sector fares for economy and business class.',
    color: 'border-violet-300 text-violet-700',
    bg:    'bg-violet-50',
  },
  'Guide / Staff': {
    emoji: '🧭',
    desc:  'Trekking guides, tour staff and support personnel with day rates.',
    color: 'border-orange-300 text-orange-700',
    bg:    'bg-orange-50',
  },
  Permit: {
    emoji: '📋',
    desc:  'Entry permits, national park fees and trekking area permits.',
    color: 'border-rose-300 text-rose-700',
    bg:    'bg-rose-50',
  },
};

// ── Step indicator ─────────────────────────────────────────────────────────────
function StepIndicator({ step, catName }: { step: number; catName: string }) {
  const label2 =
    catName === 'Airline'        ? 'Sector Fares'    :
    catName === 'Guide / Staff'  ? 'Guide Pricing'   :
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

// ── Classification step ────────────────────────────────────────────────────────
function ClassificationStep({
  categories, catId, onCatSelect, partnerGroups, partnerGrpId, onGroupSelect,
}: {
  categories:    { id: string; name: string; isActive: boolean }[];
  catId:         string;
  onCatSelect:   (id: string) => void;
  partnerGroups: ServicePartnerGroup[];
  partnerGrpId:  string;
  onGroupSelect: (id: string) => void;
}) {
  const serviceCats = categories.filter(c => SERVICE_CAT_NAMES.includes(c.name));
  return (
    <div className="space-y-6">
      {/* Category */}
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Service Type</h2>
        <p className="text-sm text-stone-500 mb-4">Choose the type of service you are onboarding.</p>
        <div className="grid grid-cols-3 gap-3">
          {serviceCats.map(cat => {
            const meta     = SERVICE_META[cat.name];
            const selected = catId === cat.id;
            const ringColor =
              cat.name === 'Transport'    ? 'ring-emerald-400' :
              cat.name === 'Airline'      ? 'ring-violet-400'  :
              cat.name === 'Guide / Staff'? 'ring-orange-400'  : 'ring-slate-400';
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

      {/* Partner group */}
      {catId && (
        <div>
          <h2 className="text-base font-bold text-stone-900 mb-1">Partner Group</h2>
          <p className="text-sm text-stone-500 mb-4">
            Assign to a pricing group that controls margins and markup.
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
                      <p className="text-sm font-semibold text-stone-900">{grp.name}</p>
                      {grp.description && (
                        <p className="text-xs text-stone-400 mt-0.5 truncate">{grp.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-orange-50 border border-orange-200 text-orange-700">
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
      )}
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────
export default function AddServicePage() {
  const router = useRouter();

  const [step,          setStep]          = useState(1);
  const [categories,    setCategories]    = useState<{ id: string; name: string; isActive: boolean }[]>([]);
  const [partnerGroups, setPartnerGroups] = useState<ServicePartnerGroup[]>([]);
  const [catId,         setCatId]         = useState('');
  const [partnerGrpId,  setPartnerGrpId]  = useState('');
  const [s4Transport,   setS4Transport]   = useState<S4Transport>({ ...EMPTY_S4_TRANSPORT });
  const [s4Airline,     setS4Airline]     = useState<S4Airline>({ ...EMPTY_S4_AIRLINE });
  const [s4Guide,       setS4Guide]       = useState<S4GuideStaff>({ ...EMPTY_S4_GUIDE_STAFF });
  const [s4Permit, setS4Permit] = useState<S4Permit>({ ...EMPTY_S4_PERMIT });
  const [transportRates, setTransportRates] = useState<import('../../vendors/components/TransportStep4').TransportRateRow[]>([]);
  const [inventoryVehicleTypes,      setInventoryVehicleTypes]      = useState<import('../../vendors/components/TransportStep4').VehicleTypeOption[]>([]);
  const [inventoryTransportServices, setInventoryTransportServices] = useState<import('../../vendors/components/TransportStep4').TransportServiceOption[]>([]);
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
  const transportPartnerType = (selectedGroup?.partnerType ?? 'FLAT_RATE') as import('../../vendors/components/TransportStep4').TransportPartnerType;

  // Load inventory data on mount
  useEffect(() => {
    Promise.all([
      fetchServiceCategories().catch(() => []),
      serviceInventoryApi.getUSDRate().catch(() => null),
      serviceInventoryApi.getVehicleTypes().catch(() => []),
      serviceInventoryApi.getTransportServices().catch(() => []),
    ]).then(([cats, usd, vts, tsvcs]) => {
      const allCats = (cats as { id: string; name: string; isActive: boolean }[]).filter(c => c.isActive);
      setCategories(allCats);
      setUsdRate(usd as number | null);
      setInventoryVehicleTypes((vts as any[]).filter(v => v.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter(s => s.isActive !== false));
    });
  }, []);

  // Load partner groups when category changes
  useEffect(() => {
    if (!catId) { setPartnerGroups([]); setPartnerGrpId(''); return; }
    servicePartnerGroupApi.listByCat(catId).then(setPartnerGroups).catch(() => setPartnerGroups([]));
  }, [catId]);

  // Re-compute transport FIT/GIT when partner group changes
  useEffect(() => {
    if (!isTransport) return;
    setS4Transport(prev => {
      const updatedRates = { ...prev.vehicleRates };
      for (const routeKey of Object.keys(updatedRates)) {
        for (const vehicleKey of Object.keys(updatedRates[routeKey])) {
          const nett = updatedRates[routeKey][vehicleKey].nett;
          updatedRates[routeKey][vehicleKey] = { nett, fit: calcFIT(nett, fitMargin), git: calcGIT(nett, gitMargin) };
        }
      }
      return { ...prev, vehicleRates: updatedRates };
    });
  }, [fitMargin, gitMargin, isTransport]);

  const canNext = () => step !== 1 || !!catId;

  const goNext = () => {
    if (!canNext()) { setError('Please select a service type to continue.'); return; }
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
        await serviceApi.create(payload);
      } else if (isAirline) {
        const payload = buildAirlineServicePayload({
          catId, partnerGroups, partnerGrpId, s4Airline,
        });
        await serviceApi.create(payload);
      } else if (isGuideStaff) {
          if (s4Guide.rows.filter(r => r.roleId && r.paymentPerDay > 0).length === 0) {
            setError('Please add at least one guide role with a payment per day.');
            setSaving(false);
            return;
          }
        const payload = buildGuideStaffServicePayload({
          catId, partnerGroups, partnerGrpId, s4Guide,
          usdRate: usdRate ?? 0,
        });
        await serviceApi.create(payload);
      } else if (isPermit) {
        if (s4Permit.rows.filter(r => r.name && r.basePrice > 0).length === 0) {
          setError('Please add at least one permit entry.');
          setSaving(false);
          return;
        }
        const payload = buildPermitServicePayload({
          catId, partnerGroups, partnerGrpId, s4Permit,
          usdRate: usdRate ?? 0,
        });
        await serviceApi.create(payload);
      }
      router.push('/services');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to create service.');
    } finally {
      setSaving(false);
    }
  };

  const catName   = selectedCat?.name ?? '';
  const catEmoji  = catName === 'Transport' ? '🚐' : catName === 'Airline' ? '✈️' : catName === 'Guide / Staff' ? '🧭' : catName === 'Permit' ? '📋' : '🏢';
  const stepLabel = step === 1 ? 'Classification' : isAirline ? 'Sector Fares' : isGuideStaff ? 'Guide Pricing' : 'Transport Pricing';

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
          <h1 className="text-base font-bold text-stone-900">{catEmoji} Add Service</h1>
          <p className="text-xs text-stone-400">Step {step} of 2 — {stepLabel}</p>
        </div>
        {selectedGroup && (
          <div className="ml-4 flex items-center gap-2 px-3 py-1.5 bg-stone-50 rounded-full border border-stone-200">
            <div className="w-2.5 h-2.5 rounded-full" style={{ background: selectedGroup.color || '#6b7280' }} />
            <span className="text-xs font-semibold text-stone-600">{selectedGroup.name}</span>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {catName && (
            <span className={cn(
              'px-2 py-0.5 rounded-full text-[10px] font-bold border',
              catName === 'Transport'    ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
              catName === 'Airline'      ? 'bg-violet-50 text-violet-700 border-violet-200'    :
              catName === 'Guide / Staff'? 'bg-orange-50 text-orange-700 border-orange-200'    :
              catName === 'Permit' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                                          'bg-stone-50 text-stone-600 border-stone-200',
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

        {/* Step 1 */}
        {step === 1 && (
          <ClassificationStep
            categories={categories}
            catId={catId}
            onCatSelect={id => { setCatId(id); setPartnerGrpId(''); }}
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

        {/* Step 2: Guide / Staff pricing */}
        {step === 2 && isGuideStaff && (
          <GuideStaffStep
            data={s4Guide}
            onChange={setS4Guide}
            markupPercentage={markupPct}
            usdRate={usdRate}
          />
        )}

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
            <button type="button" onClick={goNext} disabled={!canNext()}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm transition-colors group">
              Continue <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={saving}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40 shadow-sm transition-colors">
              {saving ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
              ) : (
                <><Check className="w-4 h-4" /> Add Service</>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}