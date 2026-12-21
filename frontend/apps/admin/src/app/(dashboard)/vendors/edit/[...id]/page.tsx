'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { ArrowLeft, Check, ChevronRight, ChevronLeft, AlertCircle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi, fetchVendorCategories, partnerGroupApi, inventoryApi } from '@/lib/api/vendorApi';
import type { VendorCategory } from '../../../../types/vendor';
import type { InventoryAgentItem } from '@/lib/api/vendorApi';

import {
  type PartnerGroup, type RoomTypeInventory, type HotelRoomInventory,
  type SeasonBlock, type RoomTypeEntry, type MealService, type VendorPackage,
  type PackagePricingRow, type PackageDay, type ChildBracket, type CancellationTier,
  type VehicleRateGrid, type TransportAdditionalProduct,
  type AirlineSector, type AirlineAdditionalProduct,
  type S2, type S3, type S4Hotel, type S4Transport, type S4Airline, type S5, type S6,
  STEPS, PREFIXES, VEHICLE_TYPES, ROUTE_TYPES, MEAL_TEMPLATE_MAP, EMPTY_S4_AIRLINE,
  EMPTY_S2, EMPTY_S3, EMPTY_S4_HOTEL, EMPTY_S4_TRANSPORT, EMPTY_S5, EMPTY_S6,
  calcFIT, calcGIT, uid, scrollToTop, detectInclusions,
  StepBar, Step1, Step2, Step3, Step5, Step6,
  buildVendorPayload,
  type PaymentCondition,
  type HotelValidityState, serializeHotelValidity,
} from '../../components/vendorShared';

import { AgentPricingSection } from '../../components/HotelStep4';
import { HotelValidityManager } from '../../components/HotelValidityManager';
import { ActivityValidityManager } from '../../components/ActivityValidityManager';
import { serializeActivityValidity, type ActivityValidityState } from '../../components/activityValidity';
import { Step4Airline } from '../../components/AirlineStep4';
import { Step4Transport } from '../../components/TransportStep4';
import { serviceApi } from '@/lib/api/serviceApi';
import type { InventoryServiceItem } from '../../components/vendorShared';
import { ServiceSelectorStep } from '../../components/ServiceSelector';
import { serializeActivityPackages, type ActivityVendorRate } from '../../components/ActivityStep4';
import { usePermission } from '@/hooks/use-permission';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';

// ── Hydration helpers ─────────────────────────────────────────────────────────

function hydrateHotelRooms(raw: any[]): HotelRoomInventory[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(r => ({ id: uid(), name: r.name || '', quantity: r.quantity || 1 }));
}

function hydrateRoomTypes(raw: any[]): RoomTypeEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(r => {
    let seasons: SeasonBlock[];
    if (Array.isArray(r.seasons) && r.seasons.length > 0) {
      seasons = r.seasons.map((s: any) => ({
        id: s.id || uid(),
        name: s.name || 'Default Season',
        dateFrom: s.dateFrom || s.date_from || '',
        dateTo: s.dateTo || s.date_to || '',
        nettPayable: s.nettPayable || s.nett_payable || {},
        fit: s.fit || {},
        git: s.git || {},
        tiers: s.tiers || Object.keys(s.nettPayable || s.nett_payable || {}),
      }));
    } else {
      const nettPayable = r.nettPayable || r.nett_payable || {};
      seasons = [{
        id: uid(), name: 'Default Season', dateFrom: '', dateTo: '',
        nettPayable, fit: r.fit || {}, git: r.git || {},
        tiers: Object.keys(nettPayable),
      }];
    }
    const name = r.roomTypeName || r.room_type_name || '';
    return { id: uid(), roomTypeName: name, description: r.description || '', isCustom: true, seasons, detectedInclusions: detectInclusions(name) };
  });
}

function hydrateMealServices(raw: any[]): MealService[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(m => !m.routeType && !m.vehicleType && !m.sectorType).map(m => {
    const name = m.name || '';
    const tmpl = MEAL_TEMPLATE_MAP[name];
    return {
      id: uid(), name, emoji: m.emoji || tmpl?.emoji || '🍴',
      unit: m.unit || tmpl?.unit || 'Per Person',
      nettRate: m.nettRate || 0, fitRate: m.fitRate || 0, gitRate: m.gitRate || 0,
      mandatory: m.mandatory ?? false, isCustom: !tmpl,
    };
  });
}

function hydrateTransportRates(mealExtraServices: any[]): VehicleRateGrid {
  const grid: VehicleRateGrid = {};
  for (const row of (mealExtraServices ?? [])) {
    let routeKey: string | undefined = row.routeType;
    let vehicleKey: string | undefined = row.vehicleType;
    if (!routeKey || !vehicleKey) {
      const [routeRaw = '', vehicleRaw = ''] = (row.name || '').split('/').map((s: string) => s.trim());
      routeKey  = ROUTE_TYPES.find(r  => routeRaw.toLowerCase().includes(r.label.toLowerCase()))?.key;
      vehicleKey = VEHICLE_TYPES.find(v => vehicleRaw.toLowerCase().includes(v.label.toLowerCase()))?.key;
    }
    if (!routeKey || !vehicleKey) continue;
    if (!grid[routeKey]) grid[routeKey] = {};
    grid[routeKey][vehicleKey] = { nett: Number(row.nettRate ?? 0), fit: Number(row.fitRate ?? 0), git: Number(row.gitRate ?? 0) };
  }
  return grid;
}

function hydrateTransportAdditionalProducts(raw: any[]): TransportAdditionalProduct[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(p => ({ id: uid(), name: p.name || '', unit: p.unit || 'Per Trip', currency: p.currency || 'NPR', fitRate: Number(p.fitRate ?? 0), gitRate: Number(p.gitRate ?? 0) }));
}

function hydrateAirlineSectors(mealExtraServices: any[]): AirlineSector[] {
  if (!Array.isArray(mealExtraServices)) return [];
  const map: Record<string, AirlineSector> = {};
  for (const row of mealExtraServices) {
    const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
    if (!match) continue;
    const [, from, to, cls] = match;
    const key = `${from}-${to}`;
    if (!map[key]) map[key] = { id: uid(), from, to, economyNett: 0, economyFIT: 0, economyGIT: 0, businessNett: 0, businessFIT: 0, businessGIT: 0 };
    if (cls.toLowerCase() === 'economy') { map[key].economyNett = Number(row.nettRate ?? 0); map[key].economyFIT = Number(row.fitRate ?? 0); map[key].economyGIT = Number(row.gitRate ?? 0); }
    else { map[key].businessNett = Number(row.nettRate ?? 0); map[key].businessFIT = Number(row.fitRate ?? 0); map[key].businessGIT = Number(row.gitRate ?? 0); }
  }
  return Object.values(map);
}

function hydrateAirlineAdditionalProducts(raw: any[]): AirlineAdditionalProduct[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(p => ({ id: uid(), name: p.name || '', unit: p.unit || 'Per Person', currency: p.currency || 'NPR', fitRate: Number(p.fitRate ?? 0), gitRate: Number(p.gitRate ?? 0) }));
}

function hydratePackages(rawAdditional: any[]): VendorPackage[] {
  return rawAdditional.filter((p: any) => p.unit === '__package__').map((p: any) => ({
    id: uid(), name: p.name || '', duration: p.duration || '', description: p.description || '',
    inclusions: Array.isArray(p.inclusions) ? p.inclusions : [],
    pricing: Array.isArray(p.pricing) && p.pricing.length > 0
      ? p.pricing.map((r: any) => ({ id: uid(), label: r.label || '', nett: Number(r.nett ?? 0), fit: Number(r.fit ?? 0), git: Number(r.git ?? 0) }))
      : [
          { id: uid(), label: 'Per Person Basis', nett: 0, fit: 0, git: 0 },
          { id: uid(), label: 'Per Person on Single Room Basis', nett: 0, fit: 0, git: 0 },
          { id: uid(), label: 'Per Person on Twin Room sharing Basis', nett: 0, fit: 0, git: 0 },
          { id: uid(), label: 'Per Person on Double Room sharing basis', nett: 0, fit: 0, git: 0 },
          { id: uid(), label: 'Single Supplement Surcharge', nett: 0, fit: 0, git: 0 },
        ],
    days: (p.days ?? []).map((d: any) => ({ ...d, id: d.id || uid(), activities: Array.isArray(d.activities) ? d.activities : [''] })),
    validFrom: p.validFrom || '', validUntil: p.validUntil || '',
    assignedRoom: p.assignedRoom?.roomType
      ? {
          roomName: p.assignedRoom.roomName || '', roomType: p.assignedRoom.roomType,
          nett: Number(p.assignedRoom.nett ?? 0), fit: Number(p.assignedRoom.fit ?? 0), git: Number(p.assignedRoom.git ?? 0),
        }
      : null,
  }));
}

/** Activity-supplier packages: same shape as hotel packages, but no hotel room-basis defaults. */
function hydrateActivityPackages(rawAdditional: any[]): VendorPackage[] {
  return (Array.isArray(rawAdditional) ? rawAdditional : [])
    .filter((p: any) => p.unit === '__package__')
    .map((p: any) => ({
      id: uid(), name: p.name || '', duration: p.duration || '', description: p.description || '',
      inclusions: Array.isArray(p.inclusions) ? p.inclusions : [],
      pricing: Array.isArray(p.pricing)
        ? p.pricing.map((r: any) => ({ id: uid(), label: r.label || '', nett: Number(r.nett ?? 0), fit: Number(r.fit ?? 0), git: Number(r.git ?? r.fit ?? 0) }))
        : [],
      days: (p.days ?? []).map((d: any) => ({ ...d, id: d.id || uid(), activities: Array.isArray(d.activities) && d.activities.length ? d.activities : [''] })),
      validFrom: p.validFrom || '', validUntil: p.validUntil || '',
    }));
}

/** Additional hotel rate validities saved on the vendor (vendors.rate_validities). */
function hydrateHotelValidities(raw: any[]): HotelValidityState[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(v => v && typeof v === 'object').map(v => ({
    id: v.id || uid(),
    validFrom: String(v.validFrom || '').slice(0, 10),
    validTo: String(v.validTo || '').slice(0, 10),
    checkInTime: v.checkInTime || '',
    checkOutTime: v.checkOutTime || '',
    isTrekkingLodge: !!v.isTrekkingLodge,
    data: {
      roomTypes: hydrateRoomTypes(v.roomTypeRates ?? []),
      mealServices: hydrateMealServices(v.mealExtraServices ?? []),
      packages: hydratePackages(Array.isArray(v.additionalProducts) ? v.additionalProducts : []),
      agentPricingEnabled: false,
      agentPricing: [],
    },
  }));
}

/** Additional Activity Supplier / Partner Inbound rate validities (vendors.rate_validities). */
function hydrateActivityValidities(raw: any[], isInbound: boolean): ActivityValidityState[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(v => v && typeof v === 'object').map(v => {
    const rates: any[] = Array.isArray(v.activityVendorRates) ? v.activityVendorRates : [];
    const packages = isInbound ? [] : hydrateActivityPackages(Array.isArray(v.additionalProducts) ? v.additionalProducts : []);
    return {
      id: v.id || uid(),
      validFrom: String(v.validFrom || '').slice(0, 10),
      validTo: String(v.validTo || '').slice(0, 10),
      rates: isInbound ? [] : rates.map((r: any) => ({ ...r, _key: r._key || crypto.randomUUID() })),
      packages,
      packagesEnabled: packages.length > 0,
      margin: isInbound ? Number(rates[0]?.markup ?? 0) : 0,
    };
  });
}

function hydrateChildPolicies(raw: any[]): ChildBracket[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(c => ({
    id: uid(), label: c.label || '',
    ageFrom: c.ageFrom ?? 0, ageTo: c.ageTo ?? 12,
    chargeType: c.chargeType ?? 'percent',
    fitValue: c.fitValue ?? c.fitPct ?? 0, gitValue: c.gitValue ?? c.gitPct ?? 0,
    withExtraBed: c.withExtraBed ?? false,
  }));
}

function hydrateCancellationPolicies(raw: any[]): CancellationTier[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(t => ({
    id: uid(), daysBeforeArrival: t.daysBeforeArrival ?? 0,
    chargeType: t.chargeType ?? 'percent',
    chargeValue: t.chargeValue ?? t.chargePct ?? 0, note: t.note ?? '',
  }));
}

function hydratePaymentConditions(raw: any[]): PaymentCondition[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(p => ({
    id: uid(), event: p.event ?? 'invoice_date',
    daysAfterInvoice: p.daysAfterInvoice ?? 0,
    daysBeforeCheckIn: p.daysBeforeCheckIn ?? 0,
    daysBeforeCheckOut: p.daysBeforeCheckOut ?? 0,
    note: p.note ?? '',
  }));
}

function hydrateAgentPricing(raw: any[]): { id: string; agent: string; currency: string; markup: number }[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(a => ({ id: uid(), agent: a.agent || '', currency: a.currency || 'USD', markup: a.markup || 0 }));
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function EditVendorPage() {
  const router = useRouter();
  const params = useParams();
  const vendorId = Array.isArray(params?.id) ? params.id[0] : (params?.id as string);

  const canEdit = usePermission('vendors.edit');

  const [loading,    setLoading]    = useState(true);
  const [loadError,  setLoadError]  = useState<string | null>(null);
  const [vendorCode, setVendorCode] = useState('');
  const [step,       setStep]       = useState(1);
  const [categories, setCategories] = useState<VendorCategory[]>([]);
  const [partnerGroups, setPartnerGroups] = useState<PartnerGroup[]>([]);
  const [inventoryRoomTypes, setInvRooms] = useState<RoomTypeInventory[]>([]);
  const [inventoryUnits, setInvUnits] = useState<string[]>([]);
  const [mealPlanCodes, setMealPlanCodes] = useState<{ code: string; name: string; items?: string[] }[]>([]);
  const [inventoryPackageBases, setInventoryPackageBases] = useState<{ id: string; name: string }[]>([]);
  const [inventoryAgents, setInventoryAgents] = useState<InventoryAgentItem[]>([]);
  const [inventoryServices, setInventoryServices] = useState<InventoryServiceItem[]>([]);
  const [selectedInventoryVendorIds, setSelectedInventoryVendorIds] = useState<string[]>([]);
  const [catId, setCatId] = useState('');
  const [partnerGrpId, setPartnerGrpId] = useState('');
  const [s2, setS2] = useState<S2>({ ...EMPTY_S2 });
  const [s3, setS3] = useState<S3>({ ...EMPTY_S3 });
  const [s4Hotel, setS4Hotel] = useState<S4Hotel>({ ...EMPTY_S4_HOTEL });
  // Hotel rate validities: date range of the base rates (s4Hotel/s2 above) + extra validity copies
  const [baseValidity, setBaseValidity] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [validities, setValidities] = useState<HotelValidityState[]>([]);
  // Activity Supplier / Partner Inbound: extra validity copies (base dates share baseValidity above)
  const [activityValidities, setActivityValidities] = useState<ActivityValidityState[]>([]);
  const [s4Transport, setS4Transport] = useState<S4Transport>({ ...EMPTY_S4_TRANSPORT });
  const [s4Airline, setS4Airline] = useState<S4Airline>({ ...EMPTY_S4_AIRLINE });
  const [activityRates, setActivityRates] = useState<ActivityVendorRate[]>([]);
  const [activityAgentPricing, setActivityAgentPricing] = useState<import('../../components/ActivityStep4').ActivityAgentPricing[]>([]);
  const [activityPackages, setActivityPackages] = useState<VendorPackage[]>([]);
  const [activityPackagesEnabled, setActivityPackagesEnabled] = useState(false);
  // Partner Inbound: margin % (no partner group). Hydrated from the saved rates.
  const [partnerMargin, setPartnerMargin] = useState(0);
  const [transportRates, setTransportRates] = useState<import('../../components/TransportStep4').TransportRateRow[]>([]);
  const [inventoryVehicleTypes, setInventoryVehicleTypes] = useState<import('../../components/TransportStep4').VehicleTypeOption[]>([]);
  const [inventoryTransportServices, setInventoryTransportServices] = useState<import('../../components/TransportStep4').TransportServiceOption[]>([]);
  const [s5, setS5] = useState<S5>({ ...EMPTY_S5 });
  const [s6, setS6] = useState<S6>({ ...EMPTY_S6 });
  const [roadCaptains, setRoadCaptains] = useState<{ id: string; name: string; phone?: string; email?: string }[]>([]);
  const [vehicleConsultants, setVehicleConsultants] = useState<{ id: string; name: string; phone?: string; email?: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState<string | null>(null);
  const [usdRate, setUsdRate] = useState<number | null>(null);

  // ── Load vendor + bootstrap ────────────────────────────────────────────────

  useEffect(() => {
    if (!vendorId) { setLoadError('No vendor ID provided.'); setLoading(false); return; }
    Promise.all([
      vendorApi.getWithGroup(vendorId),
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
      inventoryApi.getTransportVendorRates(vendorId).catch(() => []),
      inventoryApi.getRoadCaptains().catch(() => []),
      inventoryApi.getVehicleConsultants().catch(() => []),
    ]).then(([{ vendor, partnerGroup }, cats, rts, policy, usd, units, mealPlans, packageBases, agents, vts, tsvcs, tRates, rcs, vcs]) => {
      const ALLOWED_CATS = ['Hotel / Lodge', 'Transport', 'Airline', 'Activity Supplier', 'Partner Inbound'];
      const activeCats = (cats as VendorCategory[]).filter((c: VendorCategory) => c.isActive && ALLOWED_CATS.includes(c.name));
      setCategories(activeCats);
      setInvRooms((rts as RoomTypeInventory[]).filter((r: RoomTypeInventory) => r.isActive));
      if (usd) setUsdRate(usd);
      const unitNames = (units as any[]).filter(u => u.isActive !== false).map((u: any) => u.name);
      setInvUnits(unitNames.length > 0 ? unitNames : ['Per Person', 'Per Room', 'Per Transfer', 'Flat']);
      setMealPlanCodes((mealPlans as any[]).map((m: any) => ({ code: m.code, name: m.name, items: m.items ?? [] })));
      setInventoryPackageBases((packageBases as any[]).filter((b: any) => b.isActive !== false));
      setInventoryAgents((agents as InventoryAgentItem[]).filter(a => a.isActive !== false));
      setInventoryVehicleTypes((vts as any[]).filter(v => v.isActive !== false));
      setInventoryTransportServices((tsvcs as any[]).filter(s => s.isActive !== false));
      setRoadCaptains((rcs as any[]).map((rc: any) => ({ id: rc.id, name: rc.name, phone: rc.phone ?? undefined, email: rc.email ?? undefined })));
      setVehicleConsultants((vcs as any[]).map((vc: any) => ({ id: vc.id, name: vc.name, phone: vc.phone ?? undefined, email: vc.email ?? undefined })));

      if (Array.isArray(tRates) && tRates.length > 0) {
        setTransportRates(tRates.map((r: any) => ({ ...r, id: r.id ?? `trow_${Math.random()}` })));
      }
      setVendorCode(vendor.code ?? '');

      const rawSelectedId = (vendor as any).selectedInventoryVendorId;
      if (rawSelectedId) {
        try {
          const parsed = JSON.parse(rawSelectedId);
          setSelectedInventoryVendorIds(Array.isArray(parsed) ? parsed : [rawSelectedId]);
        } catch {
          setSelectedInventoryVendorIds([rawSelectedId]);
        }
      }

      const resolvedCatId = vendor.categoryId ?? vendor.category?.id ?? '';
      setCatId(resolvedCatId);
      setPartnerGrpId(vendor.partnerGroupId ?? '');

      // Step 2
      setS2({
        name: vendor.name ?? '', businessName: vendor.businessName ?? '',
        description: vendor.description ?? '', contactPerson: vendor.contactPerson ?? '',
        position: vendor.position ?? '', phone: vendor.phone ?? '',
        whatsapp: vendor.whatsapp ?? '', email: vendor.email ?? '',
        salesEmail: (vendor as any).salesEmail ?? '',
        city: vendor.city ?? '', address: vendor.address ?? '',
        starRating: vendor.starRating ?? 0,
        hotelRooms: hydrateHotelRooms((vendor as any).hotelRooms ?? []),
        checkInTime: (vendor as any).checkInTime ?? '',
        checkOutTime: (vendor as any).checkOutTime ?? '',
        isTrekkingLodge: (vendor as any).isTrekkingLodge ?? false,
      });

      // Step 3
      setS3({
        vatPan: vendor.vatPan ?? '', tdsApplicable: vendor.tdsApplicable ?? false,
        tdsRateOverride: vendor.tdsRateOverride ?? 0, tdsFromPolicy: policy?.tdsRate ?? 0,
        bankName: vendor.bankName ?? '', accountNumber: vendor.accountNumber ?? '',
        contractStart: vendor.contractStart ?? '', contractEnd: vendor.contractEnd ?? '',
        currency: vendor.currency ?? 'NPR', internalRating: vendor.internalRating ?? 0,
      });

      const catName = vendor.category?.name ?? activeCats.find(c => c.id === resolvedCatId)?.name ?? '';
      const mealExtraServices = (vendor.mealExtraServices ?? []) as any[];
      const rawAdditional = (vendor as any).additionalProducts ?? [];

      if (catName === 'Transport') {
        setS4Transport({
          vehicleRates: hydrateTransportRates(mealExtraServices),
          additionalProducts: hydrateTransportAdditionalProducts(rawAdditional),
        });
      } else if (catName === 'Airline') {
        setS4Airline({
          sectors: hydrateAirlineSectors(mealExtraServices),
          baggageAllowance: Number((vendor as any).baggageAllowance ?? 15),
          commissionPct: Number((vendor as any).commissionPct ?? 0),
          additionalProducts: hydrateAirlineAdditionalProducts(rawAdditional),
        });
      } else if (catName === 'Activity Supplier' || catName === 'Partner Inbound') {
        // Hydrate existing activity rates
        const savedRates: ActivityVendorRate[] = (vendor as any).activityVendorRates ?? [];
        setActivityRates(savedRates);
        // Partner Inbound has no partner group: the margin lives on each saved rate.
        if (catName === 'Partner Inbound') setPartnerMargin(Number(savedRates[0]?.markup ?? 0));
        setActivityAgentPricing(hydrateAgentPricing((vendor as any).agentPricing ?? []));
        const savedPackages = hydrateActivityPackages(rawAdditional);
        setActivityPackages(savedPackages);
        setActivityPackagesEnabled(savedPackages.length > 0);
        setBaseValidity({
          from: String((vendor as any).rateValidityFrom || '').slice(0, 10),
          to:   String((vendor as any).rateValidityTo   || '').slice(0, 10),
        });
        setActivityValidities(hydrateActivityValidities((vendor as any).rateValidities ?? [], catName === 'Partner Inbound'));
      } else {
        const hydratedAgent = hydrateAgentPricing((vendor as any).agentPricing ?? []);
        setS4Hotel({
          roomTypes: hydrateRoomTypes(vendor.roomTypeRates ?? []),
          mealServices: hydrateMealServices(mealExtraServices),
          packages: hydratePackages(rawAdditional),
          agentPricingEnabled: hydratedAgent.length > 0,
          agentPricing: hydratedAgent,
        });
        setBaseValidity({
          from: String((vendor as any).rateValidityFrom || '').slice(0, 10),
          to:   String((vendor as any).rateValidityTo   || '').slice(0, 10),
        });
        setValidities(hydrateHotelValidities((vendor as any).rateValidities ?? []));
      }

      // Step 5
      const rawAgentP = hydrateAgentPricing((vendor as any).agentPricing ?? []);
      setS5({
        childPolicies: hydrateChildPolicies((vendor as any).childPricing ?? []),
        paymentConditions: hydratePaymentConditions((vendor as any).paymentConditions ?? []),
        cancellationPolicies: hydrateCancellationPolicies((vendor.cancellationPolicy as any[]) ?? []),
        agentPricingEnabled: (catName === 'Transport' || catName === 'Airline') ? rawAgentP.length > 0 : false,
        agentPricing: (catName === 'Transport' || catName === 'Airline') ? rawAgentP : [],
        docs: {
          docPanVat:          (vendor as any).docPanVat          || undefined,
          docCompanyReg:      (vendor as any).docCompanyReg      || undefined,
          docTaxClearance:    (vendor as any).docTaxClearance    || undefined,
          docMasterAgreement: (vendor as any).docMasterAgreement || undefined,
          docBusinessLicense: (vendor as any).docBusinessLicense || undefined,
          docInsurance:       (vendor as any).docInsurance       || undefined,
        },
        docFiles: {},
      });

      // Step 6 — Vehicle details (Transport only)
      const rawVehicles = (vendor as any).vehicles;
      const parsedVehicles: any[] = Array.isArray(rawVehicles) && rawVehicles.length > 0
        ? rawVehicles
        : [{ vehicleNumber: (vendor as any).vehicleNumber ?? '', vehicleTypeId: (vendor as any).vehicleTypeId ?? '', vehicleTypeName: (vendor as any).vehicleTypeName ?? '' }];
      const rawRcIds: string[]   = Array.isArray((vendor as any).roadCaptainIds)   ? (vendor as any).roadCaptainIds   : (vendor as any).roadCaptainId   ? [(vendor as any).roadCaptainId]   : [];
      const rawRcNames: string[] = Array.isArray((vendor as any).roadCaptainNames) ? (vendor as any).roadCaptainNames : (vendor as any).roadCaptainName ? [(vendor as any).roadCaptainName] : [];
      const vehiclesWithIds = parsedVehicles.map((v: any, i: number) => ({
        id: `v${i}_${Date.now()}`, ...v,
        roadCaptainId:   v.roadCaptainId   || rawRcIds[i]   || '',
        roadCaptainName: v.roadCaptainName || rawRcNames[i] || '',
      }));
      setS6({
        vehicles: vehiclesWithIds, roadCaptainIds: rawRcIds, roadCaptainNames: rawRcNames,
        vehicleConsultantId:  (vendor as any).vehicleConsultantId  ?? '',
        vehicleConsultantName:(vendor as any).vehicleConsultantName ?? '',
      });

    }).catch(e => setLoadError(e instanceof Error ? e.message : 'Failed to load vendor.'))
      .finally(() => setLoading(false));
  }, [vendorId]);

  const selectedCat   = categories.find(c => c.id === catId);
  const selectedGroup = partnerGroups.find(g => g.id === partnerGrpId);
  const codePreview   = selectedCat ? `${PREFIXES[selectedCat.name] ?? 'MSC'}-???` : '';
  const isTransport   = selectedCat?.name === 'Transport';
  const isAirline     = selectedCat?.name === 'Airline';
  const isHotel       = selectedCat?.name === 'Hotel / Lodge';
  // Partner Inbound reuses the Activity Supplier flow (rates + agent pricing),
  // but has no partner group and no packages, and takes a margin % instead.
  const isPartnerInbound = selectedCat?.name === 'Partner Inbound';
  const isActivities  = selectedCat?.name === 'Activity Supplier' || isPartnerInbound;
  const fitMargin     = selectedGroup?.fitMargin  ?? 0;
  const gitMargin     = selectedGroup?.gitMargin  ?? 0;
  const markupPct     = isPartnerInbound ? partnerMargin : (selectedGroup?.markupPercentage ?? 0);

  useEffect(() => {
    if (!catId) { setPartnerGroups([]); setPartnerGrpId(''); return; }
    partnerGroupApi.listByCat(catId).then(setPartnerGroups).catch(() => setPartnerGroups([]));
  }, [catId]);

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
    }
  }, [catId, categories]);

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
    if (step === 2) return isTransport || !!s2.name.trim();
    return true;
  };

  const goNext = () => {
    if (!canNext()) { setError('Please complete all required fields.'); return; }
    setError(null);
    if ((isTransport || isAirline) && step === 3) { setStep(5); scrollToTop(); return; }
    if (isActivities && step === 4) { setStep(5); scrollToTop(); return; }
    if (isTransport && step === 5) { setStep(6); scrollToTop(); return; }
    if (step === 6 || (step === 5 && !isTransport)) { handleSubmit(); return; }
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
    if (!canEdit) return;
    if (isActivities) {
      const bad = activityValidities.find(v => !v.validFrom || !v.validTo || v.validTo < v.validFrom);
      if (bad || (baseValidity.from && baseValidity.to && baseValidity.to < baseValidity.from)) {
        setError('Every rate validity needs a valid From and To date (To must not be before From).');
        return;
      }
    }
    if (isHotel) {
      const bad = validities.find(v => !v.validFrom || !v.validTo || v.validTo < v.validFrom);
      if (bad || (baseValidity.from && baseValidity.to && baseValidity.to < baseValidity.from)) {
        setError('Every rate validity needs a valid From and To date (To must not be before From).');
        return;
      }
    }
    setSaving(true); setError(null);
    try {
      const payload = buildVendorPayload({
        catId, partnerGroups, partnerGrpId, s2, s3, s4Hotel, s4Transport, s4Airline, s5, s6,
        isTransport, isAirline, selectedInventoryVendorIds,
      });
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
      if (isActivities) {
        (payload as any).agentPricing = activityAgentPricing
          .filter(a => a.agent.trim())
          .map(({ id: _id, ...rest }) => rest);
        // Always send an array so removing/disabling packages actually clears them
        (payload as any).additionalProducts = activityPackagesEnabled && !isPartnerInbound
          ? serializeActivityPackages(activityPackages)
          : [];
      }
      if (isHotel) {
        // Always sent (even when empty) so deleting a validity actually removes it
        (payload as any).rateValidityFrom = baseValidity.from || null;
        (payload as any).rateValidityTo   = baseValidity.to   || null;
        (payload as any).rateValidities   = validities.map(serializeHotelValidity);
      }
      if (isActivities) {
        (payload as any).rateValidityFrom = baseValidity.from || null;
        (payload as any).rateValidityTo   = baseValidity.to   || null;
        (payload as any).rateValidities   = activityValidities.map(v =>
          serializeActivityValidity(v, { isPartnerInbound, vendorName: s2.name }));
      }
      await vendorApi.update(vendorId, payload);
      if (isTransport) await inventoryApi.replaceTransportVendorRates(vendorId, transportRates);
      router.push('/vendors/vendor-master');
    } catch (e: any) {
      setError(e instanceof Error ? e.message : 'Failed to save vendor.');
    } finally { setSaving(false); }
  };

  // ── Loading / error / permission states ────────────────────────────────────

  if (!canEdit) {
    return (
      <div className="min-h-screen bg-[#f5f4f0] flex items-center justify-center p-8">
        <AccessDeniedFallback mode="inline" action="edit vendors" />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f4f0] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-stone-400 animate-spin" />
          <p className="text-sm text-stone-500 font-medium">Loading vendor data…</p>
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
            <p className="text-base font-semibold text-stone-900 mb-1">Failed to load vendor</p>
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

  return (
    <div className="min-h-screen bg-[#f5f4f0]">
      <div className="bg-white border-b border-stone-200 px-8 py-4 flex items-center gap-4 sticky top-0 z-10 shadow-sm">
        <button onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium group">
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div>
          <h1 className="text-base font-bold text-stone-900">Edit Vendor</h1>
          <p className="text-xs text-stone-400">
            {vendorCode && <span className="font-mono font-semibold text-stone-600 mr-1.5">{vendorCode}</span>}
            Step {step} of {isTransport ? STEPS.length : STEPS.length - 1} — {STEPS[step - 1].label}
          </p>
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
            <Step2 data={s2} autoCode={codePreview} vendorCode={vendorCode}
              onChange={(k, v) => setS2(d => ({ ...d, [k]: v }))} isHotel={false} />
          </div>
        )}
        {step === 2 && !isTransport && !isAirline && (
          <Step2 data={s2} autoCode={codePreview} vendorCode={vendorCode}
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
            <ActivityValidityManager
              baseValidity={baseValidity}
              onBaseValidityChange={setBaseValidity}
              validities={activityValidities}
              onValiditiesChange={setActivityValidities}
              base={{
                rates: activityRates,
                onChange: setActivityRates,
                usdRate,
                currency: s3.currency || 'NPR',
                markupPct,
                agentPricing: activityAgentPricing,
                onAgentPricingChange: setActivityAgentPricing,
                packages: isPartnerInbound ? undefined : activityPackages,
                onPackagesChange: isPartnerInbound ? undefined : setActivityPackages,
                packagesEnabled: isPartnerInbound ? false : activityPackagesEnabled,
                onPackagesEnabledChange: isPartnerInbound ? undefined : setActivityPackagesEnabled,
                inventoryPackageBases,
                mealPlanCodes,
                marginEditable: isPartnerInbound,
                onMarginChange: isPartnerInbound ? setPartnerMargin : undefined,
              }}
            />
          ) : (
            <HotelValidityManager
              baseValidity={baseValidity}
              onBaseValidityChange={setBaseValidity}
              validities={validities}
              onValiditiesChange={setValidities}
              common={{
                inventoryRoomTypes, hotelRooms: s2.hotelRooms,
                fitMargin, gitMargin, usdRate, currency: s3.currency,
                inventoryUnits, mealPlanCodes, inventoryPackageBases, inventoryAgents,
              }}
              base={{
                data: s4Hotel,
                onChange: (k, v) => setS4Hotel(d => ({ ...d, [k]: v })),
                checkInTime: s2.checkInTime, checkOutTime: s2.checkOutTime,
                onCheckInChange: v => setS2(d => ({ ...d, checkInTime: v })),
                onCheckOutChange: v => setS2(d => ({ ...d, checkOutTime: v })),
                isTrekkingLodge: s2.isTrekkingLodge,
                onTrekkingLodgeChange: v => setS2(d => ({ ...d, isTrekkingLodge: v })),
              }}
            />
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
              {saving
                ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</>
                : <><Check className="w-4 h-4" /> Save Changes</>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}