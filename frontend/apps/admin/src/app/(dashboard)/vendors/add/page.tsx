'use client';

import { useState, useEffect } from 'react';
import { useFiscalYear } from '@/hooks/use-fiscal-year';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ChevronRight, ChevronLeft, AlertCircle } from 'lucide-react';
import { vendorApi, fetchVendorCategories, partnerGroupApi, inventoryApi } from '@/lib/api/vendorApi';
import { serviceApi } from '@/lib/api/serviceApi';
import type { VendorCategory } from '../../../types/vendor';
import type { InventoryAgentItem } from '@/lib/api/vendorApi';
import {
  type PartnerGroup, type RoomTypeInventory,
  type S2, type S3, type S4Hotel, type S4Transport, type S4Airline, type S5, type S6,
  STEPS, PREFIXES, EMPTY_S4_AIRLINE, EMPTY_S2, EMPTY_S3, EMPTY_S4_HOTEL, EMPTY_S4_TRANSPORT, EMPTY_S5, EMPTY_S6,
  calcFIT, calcGIT, scrollToTop,
  StepBar, Step1, Step2, Step3, Step5, Step6, buildVendorPayload,
  type InventoryServiceItem,
} from '../components/vendorShared';
import { AgentPricingSection, Step4Hotel } from '../components/HotelStep4';
import { Step4Airline } from '../components/AirlineStep4';
import { Step4Transport } from '../components/TransportStep4';
import { ServiceSelectorStep } from '../components/ServiceSelector';
import { Step4Activity, serializeActivityPackages, type ActivityVendorRate } from '../components/ActivityStep4';
import { usePermission } from '@/hooks/use-permission';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';

export default function AddVendorPage() {
  const router = useRouter();
  const canCreate = usePermission('vendors.create');
  const [step, setStep] = useState(1);
  const [categories, setCategories] = useState<VendorCategory[]>([]);
  const [partnerGroups, setPartnerGroups] = useState<PartnerGroup[]>([]);
  const [inventoryRoomTypes, setInvRooms] = useState<RoomTypeInventory[]>([]);
  const [inventoryUnits, setInvUnits] = useState<string[]>([]);
  const [mealPlanCodes, setMealPlanCodes] = useState<{ code: string; name: string; items?: string[] }[]>([]);
  const [inventoryPackageBases, setInventoryPackageBases] = useState<{ id: string; name: string }[]>([]);
  const [inventoryAgents, setInventoryAgents] = useState<InventoryAgentItem[]>([]);
  const { selectedFyId } = useFiscalYear();
  const [catId, setCatId] = useState('');
  const [partnerGrpId, setPartnerGrpId] = useState('');
  const [s2, setS2] = useState<S2>({ ...EMPTY_S2 });
  const [s3, setS3] = useState<S3>({ ...EMPTY_S3 });
  const [s4Hotel, setS4Hotel] = useState<S4Hotel>({ ...EMPTY_S4_HOTEL });
  const [s4Transport, setS4Transport] = useState<S4Transport>({ ...EMPTY_S4_TRANSPORT });
  const [s4Airline, setS4Airline] = useState<S4Airline>({ ...EMPTY_S4_AIRLINE });
  const [activityRates, setActivityRates] = useState<ActivityVendorRate[]>([]);
  const [activityAgentPricing, setActivityAgentPricing] = useState<import('../components/ActivityStep4').ActivityAgentPricing[]>([]);
  const [activityPackages, setActivityPackages] = useState<import('../components/vendorShared').VendorPackage[]>([]);
  const [activityPackagesEnabled, setActivityPackagesEnabled] = useState(false);
  // Partner Inbound: margin % entered on the Products & Rates step (no partner group).
  const [partnerMargin, setPartnerMargin] = useState(0);
  const [transportRates, setTransportRates] = useState<import('../components/TransportStep4').TransportRateRow[]>([]);
  const [inventoryVehicleTypes, setInventoryVehicleTypes] = useState<import('../components/TransportStep4').VehicleTypeOption[]>([]);
  const [inventoryTransportServices, setInventoryTransportServices] = useState<import('../components/TransportStep4').TransportServiceOption[]>([]);
  const [s5, setS5] = useState<S5>({ ...EMPTY_S5 });
  const [s6, setS6] = useState<S6>({ ...EMPTY_S6 });
  const [roadCaptains, setRoadCaptains] = useState<{ id: string; name: string; phone?: string; email?: string }[]>([]);
  const [vehicleConsultants, setVehicleConsultants] = useState<{ id: string; name: string; phone?: string; email?: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [inventoryServices, setInventoryServices] = useState<InventoryServiceItem[]>([]);
  const [selectedInventoryVendorIds, setSelectedInventoryVendorIds] = useState<string[]>([]);

  const selectedCat = categories.find(c => c.id === catId);
  const codePreview = selectedCat ? `${PREFIXES[selectedCat.name] ?? 'MSC'}-???` : '';
  const isTransport  = selectedCat?.name === 'Transport';
  const isAirline    = selectedCat?.name === 'Airline';
  const isHotel      = selectedCat?.name === 'Hotel / Lodge';
  // Partner Inbound reuses the Activity Supplier flow (rates + agent pricing),
  // but has no partner group and no packages, and takes a margin % instead.
  const isPartnerInbound = selectedCat?.name === 'Partner Inbound';
  const isActivities = selectedCat?.name === 'Activity Supplier' || isPartnerInbound;
  const selectedGroup = partnerGroups.find(g => g.id === partnerGrpId);
  const fitMargin  = selectedGroup?.fitMargin  ?? 0;
  const gitMargin  = selectedGroup?.gitMargin  ?? 0;
  const markupPct  = isPartnerInbound ? partnerMargin : (selectedGroup?.markupPercentage ?? 0);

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
      inventoryApi.getRoadCaptains().catch(() => []),
      inventoryApi.getVehicleConsultants().catch(() => []),
    ]).then(([cats, rts, policy, usd, units, mealPlans, packageBases, agents, vts, tsvcs, rcs, vcs]) => {
      const ALLOWED_CATS = ['Hotel / Lodge', 'Transport', 'Airline', 'Activity Supplier', 'Partner Inbound'];
      setCategories((cats as VendorCategory[]).filter((c: VendorCategory) => c.isActive && ALLOWED_CATS.includes(c.name)));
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
      setRoadCaptains((rcs as any[]).map((rc: any) => ({ id: rc.id, name: rc.name, phone: rc.phone ?? undefined, email: rc.email ?? undefined })));
      setVehicleConsultants((vcs as any[]).map((vc: any) => ({ id: vc.id, name: vc.name, phone: vc.phone ?? undefined, email: vc.email ?? undefined })));
    });
  }, []);

  useEffect(() => {
    if (!catId) return;
    const cat = categories.find(c => c.id === catId);
    if (cat?.name === 'Transport' || cat?.name === 'Airline') {
      serviceApi.list({ categoryId: catId }).then(svcs => {
        setInventoryServices(svcs.data.map(s => ({
          id: s.id, name: s.name, code: s.code,
          partnerGroupId: (s as any).partnerGroupId ?? undefined,
          partnerGroupName: s.partnerGroupName ?? undefined,
          partnerGroupCode: (s as any).partnerGroupCode ?? undefined,
          transportVendorRates: s.transportVendorRates ?? [],
          mealExtraServices: (s as any).airlineServices ?? [],
        })));
      }).catch(() => setInventoryServices([]));
      setSelectedInventoryVendorIds([]);
    }
  }, [catId, categories]);

  useEffect(() => {
    if (!catId) { setPartnerGroups([]); setPartnerGrpId(''); return; }
    partnerGroupApi.listByCat(catId).then(setPartnerGroups).catch(() => setPartnerGroups([]));
  }, [catId]);

  useEffect(() => {
    if (!isTransport) return;
    setS4Transport(prev => {
      const updatedRates = { ...prev.vehicleRates };
      for (const rk of Object.keys(updatedRates))
        for (const vk of Object.keys(updatedRates[rk])) {
          const nett = updatedRates[rk][vk].nett;
          updatedRates[rk][vk] = { nett, fit: calcFIT(nett, fitMargin), git: calcGIT(nett, gitMargin) };
        }
      return { ...prev, vehicleRates: updatedRates };
    });
  }, [fitMargin, gitMargin, isTransport]);

  const canNext = () => {
    if (step === 1) return !!catId;
    if (step === 2) return !!s2.name.trim();
    return true;
  };

  const goNext = () => {
    if (!canNext()) { setError('Please complete all required fields.'); return; }
    setError(null);
    if ((isTransport || isAirline) && step === 3) { setStep(5); scrollToTop(); return; }
    if (isActivities && step === 4) { setStep(5); scrollToTop(); return; }
    if (isTransport && step === 5) { setStep(6); scrollToTop(); return; }
    if (step === 5 && !isTransport) { handleSubmit(); return; }
    if (step === 6) { handleSubmit(); return; }
    setStep(s => s + 1); scrollToTop();
  };

  const goBack = () => {
    setError(null);
    if ((isTransport || isAirline) && step === 5) { setStep(3); scrollToTop(); return; }
    if (isActivities && step === 5) { setStep(4); scrollToTop(); return; }
    if (isTransport && step === 6) { setStep(5); scrollToTop(); return; }
    setStep(s => s - 1); scrollToTop();
  };

  const handleSubmit = async () => {
    if (!canCreate) return;
    setSaving(true); setError(null);
    try {
      const payload = buildVendorPayload({
        catId, partnerGroups, partnerGrpId, s2, s3, s4Hotel, s4Transport, s4Airline, s5, s6,
        isTransport, isAirline, selectedInventoryVendorIds,
      });
      if (selectedFyId) (payload as any).fiscalYearId = selectedFyId;
      // Attach activity rates for Activities vendors
      if (isActivities && activityRates.length > 0) {
        (payload as any).activityVendorRates = activityRates;
      } else if (isPartnerInbound && partnerMargin > 0) {
        // Partner Inbound has no activities — keep the margin as a single
        // margin-only entry so it is saved (and re-hydrated on edit).
        (payload as any).activityVendorRates = [{
          name: s2.name.trim() || 'Margin',
          validFrom: '', validTo: '',
          baseRate: 0, sellingRate: 0, totalUsd: 0,
          markup: partnerMargin,
        }];
      }
      if (isActivities && activityAgentPricing.length > 0) {
        (payload as any).agentPricing = activityAgentPricing
          .filter(a => a.agent.trim())
          .map(({ id: _id, ...rest }) => rest);
      }
      // Activity packages (only when the Packages toggle is on)
      if (isActivities && !isPartnerInbound && activityPackagesEnabled) {
        const pkgs = serializeActivityPackages(activityPackages);
        if (pkgs.length > 0) (payload as any).additionalProducts = pkgs;
      }
      const created = await vendorApi.create(payload);
      if (isTransport && created?.id)
        await inventoryApi.replaceTransportVendorRates(created.id, transportRates);
      router.push('/vendors/vendor-master');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to create vendor.');
    } finally { setSaving(false); }
  };

  if (!canCreate) {
    return (
      <div className="min-h-screen bg-[#f5f4f0] flex items-center justify-center p-8">
        <AccessDeniedFallback mode="inline" action="create vendors" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f4f0]">
      <div className="bg-white border-b border-stone-200 px-8 py-4 flex items-center gap-4 sticky top-0 z-10 shadow-sm">
        <button onClick={() => router.back()} className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium group">
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div>
          <h1 className="text-base font-bold text-stone-900">Onboard New Vendor</h1>
          <p className="text-xs text-stone-400">Step {step} of {isTransport ? STEPS.length : STEPS.length - 1} — {STEPS[step - 1].label}</p>
        </div>
        {selectedGroup && (
          <div className="ml-4 flex items-center gap-2 px-3 py-1.5 bg-stone-50 rounded-full border border-stone-200">
            <div className="w-2.5 h-2.5 rounded-full" style={{ background: selectedGroup.color || '#6b7280' }} />
            <span className="text-xs font-semibold text-stone-600">{selectedGroup.name}</span>
            {isActivities ? (
              <span className="text-[10px] text-violet-600 font-bold">Markup {markupPct}%</span>
            ) : (
              <>
                <span className="text-[10px] text-amber-600 font-bold">FIT {fitMargin}%</span>
                <span className="text-[10px] text-blue-600 font-bold">GIT {gitMargin}%</span>
              </>
            )}
          </div>
        )}
        <div className="ml-auto text-xs text-stone-400 font-medium">{selectedCat?.name || 'No category selected'}</div>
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
            isTransport={isTransport} isAirline={isAirline} isActivities={isActivities}
            hidePartnerGroup={isPartnerInbound}
          />
        )}

        {step === 2 && (isTransport || isAirline) && (
          <div className="space-y-5">
            <ServiceSelectorStep
              mode={isTransport ? 'transport' : 'airline'}
              services={inventoryServices}
              selectedIds={selectedInventoryVendorIds}
              onSelect={setSelectedInventoryVendorIds}
            />
            <Step2 data={s2} autoCode={codePreview}
              onChange={(k, v) => setS2(d => ({ ...d, [k]: v }))} isHotel={false} />
          </div>
        )}
        {step === 2 && !isTransport && !isAirline && (
          <Step2 data={s2} autoCode={codePreview}
            onChange={(k, v) => setS2(d => ({ ...d, [k]: v }))} isHotel={isHotel} />
        )}

        {step === 3 && (
          <Step3 data={s3} onChange={(k, v) => setS3(d => ({ ...d, [k]: v }))} />
        )}

        {step === 4 && (
          isAirline ? (
            <Step4Airline data={s4Airline}
              onChange={(k, v) => setS4Airline(d => ({ ...d, [k]: v }))}
              fitMargin={fitMargin} gitMargin={gitMargin} />
          ) : isActivities ? (
            <Step4Activity
              rates={activityRates}
              onChange={setActivityRates}
              usdRate={usdRate}
              currency={s3.currency || 'NPR'}
              markupPct={markupPct}
              agentPricing={activityAgentPricing}
              onAgentPricingChange={setActivityAgentPricing}
              packages={isPartnerInbound ? undefined : activityPackages}
              onPackagesChange={isPartnerInbound ? undefined : setActivityPackages}
              packagesEnabled={isPartnerInbound ? false : activityPackagesEnabled}
              onPackagesEnabledChange={isPartnerInbound ? undefined : setActivityPackagesEnabled}
              inventoryPackageBases={inventoryPackageBases}
              mealPlanCodes={mealPlanCodes}
              marginEditable={isPartnerInbound}
              onMarginChange={isPartnerInbound ? setPartnerMargin : undefined}
            />
          ) : (
            <Step4Hotel data={s4Hotel}
              onChange={(k, v) => setS4Hotel(d => ({ ...d, [k]: v }))}
              inventoryRoomTypes={inventoryRoomTypes} hotelRooms={s2.hotelRooms}
              fitMargin={fitMargin} gitMargin={gitMargin}
              usdRate={usdRate} currency={s3.currency}
              inventoryUnits={inventoryUnits} mealPlanCodes={mealPlanCodes}
              inventoryPackageBases={inventoryPackageBases} inventoryAgents={inventoryAgents}
              checkInTime={s2.checkInTime} checkOutTime={s2.checkOutTime}
              onCheckInChange={v => setS2(d => ({ ...d, checkInTime: v }))}
              onCheckOutChange={v => setS2(d => ({ ...d, checkOutTime: v }))}
              isTrekkingLodge={s2.isTrekkingLodge}
              onTrekkingLodgeChange={v => setS2(d => ({ ...d, isTrekkingLodge: v }))} />
          )
        )}

        {step === 5 && (
          <>
            <Step5 data={s5} onChange={(k, v) => setS5(d => ({ ...d, [k]: v }))}
              fitMargin={fitMargin} gitMargin={gitMargin}
              usdRate={s3.currency === 'NPR' ? usdRate : null}
              currency={s3.currency}
              isTransport={isTransport} />
            {(isTransport || isAirline) && (
              <AgentPricingSection
                data={{
                  agentPricingEnabled: s5.agentPricingEnabled ?? false,
                  agentPricing: s5.agentPricing ?? [],
                  roomTypes: [], mealServices: [], packages: [],
                }}
                onChange={(k, v) => setS5(d => ({ ...d, [k]: v }))}
                inventoryAgents={inventoryAgents}
              />
            )}
          </>
        )}

        {step === 6 && isTransport && (
          <Step6
            data={s6}
            onChange={(k, v) => setS6(d => ({ ...d, [k]: v }))}
            vehicleTypes={inventoryVehicleTypes}
            roadCaptains={roadCaptains}
            vehicleConsultants={vehicleConsultants}
          />
        )}

        <div className="flex items-center justify-between mt-6 pt-6 border-t border-stone-200">
          {step > 1 ? (
            <button type="button" onClick={() => goBack()}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors group">
              <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
            </button>
          ) : <div />}
          {(isTransport ? step < STEPS.length : step < STEPS.length - 1) ? (
            <button type="button" onClick={() => goNext()} disabled={!canNext()}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm transition-colors group">
              Continue <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={saving}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40 shadow-sm transition-colors">
              {saving ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</> : <><Check className="w-4 h-4" /> Complete Registration</>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}