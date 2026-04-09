'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ChevronRight, ChevronLeft, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi, fetchVendorCategories, partnerGroupApi, inventoryApi } from '@/lib/api/vendorApi';
import type { VendorCategory } from '../../../types/vendor';
import type { InventoryAgentItem } from '@/lib/api/vendorApi'; // ── NEW ──

import {
  // Types
  type PartnerGroup, type RoomTypeInventory,
  type S2, type S3, type S4Hotel, type S4Transport, type S4Airline, type S5,
  // Constants
  STEPS, PREFIXES, VEHICLE_TYPES, EMPTY_S4_AIRLINE,
  EMPTY_S2, EMPTY_S3, EMPTY_S4_HOTEL, EMPTY_S4_TRANSPORT, EMPTY_S5,
  // Helpers
  calcFIT, calcGIT, uid, scrollToTop,
  // Components
  StepBar, Step1, Step2, Step3, Step5,
  // Payload builder
  buildVendorPayload,
} from '../components/vendorShared';

import { Step4Hotel } from '../components/HotelStep4';
import { Step4Airline } from '../components/AirlineStep4';
import  { Step4Transport } from '../components/TransportStep4';

export default function AddVendorPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [categories, setCategories] = useState<VendorCategory[]>([]);
  const [partnerGroups, setPartnerGroups] = useState<PartnerGroup[]>([]);
  const [inventoryRoomTypes, setInvRooms] = useState<RoomTypeInventory[]>([]);
  const [inventoryUnits, setInvUnits] = useState<string[]>([]);
  const [mealPlanCodes, setMealPlanCodes] = useState<{ code: string; name: string; items?: string[] }[]>([]);
  const [inventoryPackageBases, setInventoryPackageBases] = useState<{ id: string; name: string }[]>([]); // ── NEW ──
  const [inventoryAgents, setInventoryAgents] = useState<InventoryAgentItem[]>([]); // ── NEW ──
  const [catId, setCatId] = useState('');
  const [partnerGrpId, setPartnerGrpId] = useState('');
  const [s2, setS2] = useState<S2>({ ...EMPTY_S2 });
  const [s3, setS3] = useState<S3>({ ...EMPTY_S3 });
  const [s4Hotel, setS4Hotel] = useState<S4Hotel>({ ...EMPTY_S4_HOTEL });
  const [s4Transport, setS4Transport] = useState<S4Transport>({ ...EMPTY_S4_TRANSPORT });
  const [s4Airline, setS4Airline] = useState<S4Airline>({ ...EMPTY_S4_AIRLINE });
  // Transport pricing rows (new isolated table)
  const [transportRates, setTransportRates] = useState<import('../components/TransportStep4').TransportRateRow[]>([]);
  const [inventoryVehicleTypes, setInventoryVehicleTypes] = useState<import('../components/TransportStep4').VehicleTypeOption[]>([]);
  const [inventoryTransportServices, setInventoryTransportServices] = useState<import('../components/TransportStep4').TransportServiceOption[]>([]);
  const [s5, setS5] = useState<S5>({ ...EMPTY_S5 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usdRate, setUsdRate] = useState<number | null>(null);

  const selectedCat = categories.find(c => c.id === catId);
  const selectedGroup = partnerGroups.find(g => g.id === partnerGrpId);
  const codePreview = selectedCat ? `${PREFIXES[selectedCat.name] ?? 'MSC'}-???` : '';
  const isTransport = selectedCat?.name === 'Transport';
  const isAirline = selectedCat?.name === 'Airline';
  const isHotel = selectedCat?.name === 'Hotel / Lodge';
  const fitMargin = selectedGroup?.fitMargin ?? 0;
  const gitMargin = selectedGroup?.gitMargin ?? 0;
  // Transport-specific: partner type comes from the selected partner group
  const transportPartnerType = (selectedGroup?.partnerType ?? 'FLAT_RATE') as import('../components/TransportStep4').TransportPartnerType;

  useEffect(() => {
    Promise.all([
      fetchVendorCategories().catch(() => []),
      inventoryApi.getRoomTypes().catch(() => []),
      inventoryApi.getFinancialPolicy().catch(() => null),
      inventoryApi.getUSDRate().catch(() => null),
      inventoryApi.getUnits().catch(() => []),
      inventoryApi.getMealPlans().catch(() => []),
      inventoryApi.getPackageBases().catch(() => []),
      inventoryApi.getAgents().catch(() => []),
      inventoryApi.getVehicleTypes().catch(() => []),
      inventoryApi.getTransportServices().catch(() => []),
    ]).then(([cats, rts, policy, usd, units, mealPlans, packageBases, agents, vts, tsvcs]) => {
      setCategories((cats as VendorCategory[]).filter((c: VendorCategory) => c.isActive));
      setInvRooms((rts as RoomTypeInventory[]).filter((r: RoomTypeInventory) => r.isActive));
      if (policy?.tdsRate) setS3(prev => ({ ...prev, tdsFromPolicy: policy.tdsRate }));
      setUsdRate(usd);
      const unitNames = (units as any[]).filter(u => u.isActive !== false).map((u: any) => u.name);
      setInvUnits(unitNames.length > 0 ? unitNames : ['Per Person', 'Per Room', 'Per Transfer', 'Flat']);
      setMealPlanCodes((mealPlans as any[]).map((m: any) => ({ code: m.code, name: m.name, items: m.items ?? [] })));
      setInventoryPackageBases((packageBases as any[]).filter((b: any) => b.isActive !== false));
      setInventoryAgents((agents as InventoryAgentItem[]).filter(a => a.isActive !== false));
      setInventoryVehicleTypes((vts as any[]).filter(v => v.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter(s => s.isActive !== false));
    });
  }, []);

  useEffect(() => {
    if (!catId) { setPartnerGroups([]); setPartnerGrpId(''); return; }
    partnerGroupApi.listByCat(catId).then(setPartnerGroups).catch(() => setPartnerGroups([]));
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

  const canNext = () => {
    if (step === 1) return !!catId;
    if (step === 2) return isTransport || !!s2.name.trim();
    return true;
  };

  const goNext = () => {
    if (!canNext()) { setError('Please complete all required fields.'); return; }
    setError(null);
    // Transport skips steps 2, 3, 5 — only needs 1 and 4
    if (isTransport && step === 1) { setStep(4); scrollToTop(); return; }
    if (isTransport && step === 4) { handleSubmit(); return; } // submit directly from step 4
    setStep(s => s + 1);
    scrollToTop();
  };

  const goBack = () => {
    setError(null);
    if (isTransport && step === 4) { setStep(1); scrollToTop(); return; }
    setStep(s => s - 1);
    scrollToTop();
  };

  const handleSubmit = async () => {
    setSaving(true); setError(null);
    try {
      const payload = buildVendorPayload({
        catId, partnerGroups, partnerGrpId, s2, s3, s4Hotel, s4Transport, s4Airline, s5,
        isTransport, isAirline,
      });
      const created = await vendorApi.create(payload);

      if (isTransport && created?.id) {
        // Always replace — even if empty, clears stale rates
        await inventoryApi.replaceTransportVendorRates(created.id, transportRates);
      }

      router.push('/vendors/vendor-master');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to create vendor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f4f0]">
      {/* Sticky Header */}
      <div className="bg-white border-b border-stone-200 px-8 py-4 flex items-center gap-4 sticky top-0 z-10 shadow-sm">
        <button onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium group">
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div>
          <h1 className="text-base font-bold text-stone-900">Onboard New Vendor</h1>
          <p className="text-xs text-stone-400">Step {step} of {STEPS.length} — {STEPS[step - 1].label}</p>
        </div>
        {selectedGroup && (
          <div className="ml-4 flex items-center gap-2 px-3 py-1.5 bg-stone-50 rounded-full border border-stone-200">
            <div className="w-2.5 h-2.5 rounded-full" style={{ background: selectedGroup.color || '#6b7280' }} />
            <span className="text-xs font-semibold text-stone-600">{selectedGroup.name}</span>
            <span className="text-[10px] text-amber-600 font-bold">FIT {fitMargin}%</span>
            <span className="text-[10px] text-blue-600 font-bold">GIT {gitMargin}%</span>
          </div>
        )}
        <div className="ml-auto text-xs text-stone-400 font-medium">
          {selectedCat?.name || 'No category selected'}
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-8">
        <StepBar current={step} />

        {error && (
          <div className="mb-5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />{error}
          </div>
        )}

        {step === 1 && (
          <Step1
            categories={categories} catId={catId}
            onCatSelect={id => { setCatId(id); setPartnerGrpId(''); }}
            partnerGroups={partnerGroups} partnerGrpId={partnerGrpId}
            onGroupSelect={setPartnerGrpId}
            isTransport={isTransport}
          />
        )}
        {step === 2 && !isTransport && (
          <Step2 data={s2} autoCode={codePreview}
            onChange={(k, v) => setS2(d => ({ ...d, [k]: v }))} isHotel={isHotel} />
        )}
        {step === 2 && isTransport && (
          <div className="p-6 bg-stone-50 border border-stone-200 rounded-2xl text-center space-y-2">
            <div className="text-2xl">🚐</div>
            <p className="text-sm font-semibold text-stone-700">Transport Vendor — Classification Only</p>
            <p className="text-xs text-stone-400">Basic details and financial sections are skipped for transport vendors. Proceed to configure pricing.</p>
          </div>
        )}
        {step === 3 && !isTransport && (
          <Step3 data={s3} onChange={(k, v) => setS3(d => ({ ...d, [k]: v }))} />
        )}
        {step === 3 && isTransport && (
          <div className="p-6 bg-stone-50 border border-stone-200 rounded-2xl text-center space-y-2">
            <div className="text-2xl">⚙️</div>
            <p className="text-sm font-semibold text-stone-700">Financial section not applicable</p>
            <p className="text-xs text-stone-400">Transport vendors use the Products & Rates section for all pricing configuration.</p>
          </div>
        )}
        {step === 4 && (
          isTransport ? (
            <Step4Transport
              data={{ rates: transportRates }}
              onChange={next => setTransportRates(next.rates)}
              partnerType={transportPartnerType}
              vehicleTypes={inventoryVehicleTypes}
              transportServices={inventoryTransportServices}
              defaultPartnerMargin={selectedGroup?.markupPercentage ?? 0}  
              usdRate={usdRate}
            />
          ) : isAirline ? (
            <Step4Airline data={s4Airline}
              onChange={(k, v) => setS4Airline(d => ({ ...d, [k]: v }))}
              fitMargin={fitMargin} gitMargin={gitMargin} />
          ) : (
            <Step4Hotel data={s4Hotel}
              onChange={(k, v) => setS4Hotel(d => ({ ...d, [k]: v }))}
              inventoryRoomTypes={inventoryRoomTypes}
              hotelRooms={s2.hotelRooms}
              fitMargin={fitMargin} gitMargin={gitMargin}
              usdRate={usdRate} currency={s3.currency}
              inventoryUnits={inventoryUnits}
              mealPlanCodes={mealPlanCodes}
              inventoryPackageBases={inventoryPackageBases}  // ── NEW ──
              inventoryAgents={inventoryAgents}              // ── NEW ──
              checkInTime={s2.checkInTime}
              checkOutTime={s2.checkOutTime}
              onCheckInChange={v => setS2(d => ({ ...d, checkInTime: v }))}
              onCheckOutChange={v => setS2(d => ({ ...d, checkOutTime: v }))}
            />
          )
        )}
        {step === 5 && (
          <Step5 data={s5} onChange={(k, v) => setS5(d => ({ ...d, [k]: v }))}
            fitMargin={fitMargin} gitMargin={gitMargin}
            usdRate={s3.currency === 'NPR' ? usdRate : null}
            currency={s3.currency} />
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between mt-6 pt-6 border-t border-stone-200">
          {step > 1 ? (
            <button type="button" onClick={() => goBack()}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors group">
              <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
            </button>
          ) : <div />}

          {step < STEPS.length ? (
            <button type="button"
              onClick={() => goNext()}
              disabled={!canNext()}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm transition-colors group">
              {isTransport && step === 4 ? (
                <><Check className="w-4 h-4" /> Save Transport Vendor</>
              ) : (
                <>Continue <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" /></>
              )}
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={saving}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40 shadow-sm transition-colors">
              {saving ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
              ) : (
                <><Check className="w-4 h-4" /> Complete Registration</>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}