'use client';

import { useState, useCallback, useEffect } from 'react';
import {
  Check, ChevronRight, Plus, X,
  Building2, FileText, Package, ShieldCheck,
  Info, BedDouble, CalendarRange,
  BadgePercent, Users, Ban, Truck, Hotel, CreditCard, Plane, Search,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { VendorCategory } from '../../../types/vendor';

// ── Types ──────────────────────────────────────────────────────────────────────
export interface RoomTypeInventory { id: string; name: string; isActive: boolean; }
export interface HotelRoomInventory { id: string; name: string; quantity: number | null; }
export interface PartnerGroup {
  id: string; name: string; color: string; description: string;
  baseCommPct: number; fitMargin: number; gitMargin: number; commissionMargin: number; code: string;
  partnerType?: string | null;
  markupPercentage?: number | null;
}
export interface SeasonBlock {
  id: string; name: string; dateFrom: string; dateTo: string;
  nettPayable: Record<string, number>; fit: Record<string, number>; git: Record<string, number>;
  tiers: string[];
}
export interface RoomTypeEntry {
  id: string; roomTypeName: string; description: string;
  isCustom: boolean; seasons: SeasonBlock[]; detectedInclusions: DetectedInclusion[];
}
export interface MealService {
  id: string; name: string; emoji: string; unit: string;
  nettRate: number; fitRate: number; gitRate: number; mandatory: boolean; isCustom: boolean;
}
export interface PackageDay { id: string; dayNumber: number; title: string; activities: string[]; }
export interface PackagePricingRow { id: string; label: string; nett: number; fit: number; git: number; }
export interface VendorPackage {
  id: string; name: string; duration: string; description: string;
  inclusions: string[]; pricing: PackagePricingRow[]; days: PackageDay[];
}
export interface ChildBracket {
  id: string; label: string; ageFrom: number; ageTo: number;
  chargeType: 'percent' | 'fixed'; fitValue: number; gitValue: number; withExtraBed: boolean;
}
export interface PaymentCondition {
  id: string;
  event: 'invoice_date' | 'travel_date';
  daysAfterInvoice: number;
  daysBeforeCheckIn: number;
  daysBeforeCheckOut: number;
  note: string;
}
export interface CancellationTier {
  id: string; daysBeforeArrival: number; chargeType: 'percent' | 'fixed'; chargeValue: number; note: string;
}
export interface VehicleRouteRate { nett: number; fit: number; git: number; }
export type VehicleRateGrid = Record<string, Record<string, VehicleRouteRate>>;
export interface TransportAdditionalProduct {
  id: string; name: string; unit: string; currency: string; fitRate: number; gitRate: number;
}
export interface AirlineSector {
  id: string; from: string; to: string;
  economyNett: number; economyFIT: number; economyGIT: number;
  businessNett: number; businessFIT: number; businessGIT: number;
}
export interface AirlineAdditionalProduct {
  id: string; name: string; unit: string; currency: string; fitRate: number; gitRate: number;
}
export interface S4Airline {
  sectors: AirlineSector[]; baggageAllowance: number;
  commissionPct: number; additionalProducts: AirlineAdditionalProduct[];
}
export interface S2 {
  name: string; businessName: string; description: string;
  contactPerson: string; position: string; phone: string; whatsapp: string;
  email: string; salesEmail: string; city: string; address: string;
  starRating: number; hotelRooms: HotelRoomInventory[];
  checkInTime: string;
  checkOutTime: string;
}
export interface S3 {
  vatPan: string; tdsApplicable: boolean; tdsRateOverride: number;
  tdsFromPolicy: number; bankName: string; accountNumber: string;
  contractStart: string; contractEnd: string; currency: string; internalRating: number;
}
export interface S4Hotel {
  roomTypes: RoomTypeEntry[]; mealServices: MealService[];
  packages: VendorPackage[]; agentPricingEnabled: boolean;
  agentPricing: { id: string; agent: string; currency: string; markup: number }[];
}
export interface S4Transport { vehicleRates: VehicleRateGrid; additionalProducts: TransportAdditionalProduct[]; }
export interface S5 {
  childPolicies: ChildBracket[];
  paymentConditions: PaymentCondition[];
  cancellationPolicies: CancellationTier[];
  docs: Partial<Record<DocKey, string>>;
  agentPricingEnabled?: boolean;
  agentPricing?: { id: string; agent: string; currency: string; markup: number }[];
}

// S6 — Vehicle Details (Transport only)
export interface S6 {
  vehicleNumber: string;
  vehicleTypeId: string;
  vehicleTypeName: string;
  roadCaptainId: string;
  roadCaptainName: string;
  vehicleConsultantId: string;
  vehicleConsultantName: string;
}

export interface DetectedInclusion { label: string; code: string; meals: string[]; color: string; }

// ── Constants ──────────────────────────────────────────────────────────────────
export const STEPS = [
  { id: 1, label: 'Classification', icon: Building2 },
  { id: 2, label: 'Basic Details',  icon: FileText },
  { id: 3, label: 'Financial',      icon: BadgePercent },
  { id: 4, label: 'Products & Rates', icon: Package },
  { id: 5, label: 'Policies',       icon: ShieldCheck },
  { id: 6, label: 'Vehicle Details', icon: Truck },
] as const;

export const CATEGORY_META: Record<string, { emoji: string; gradient: string; border: string }> = {
  'Hotel / Lodge':   { emoji: '🏨', gradient: 'from-sky-50 to-sky-100/60',        border: 'border-sky-200' },
  'Transport':       { emoji: '🚐', gradient: 'from-emerald-50 to-emerald-100/60', border: 'border-emerald-200' },
  'Airline':         { emoji: '✈️', gradient: 'from-violet-50 to-violet-100/60',   border: 'border-violet-200' },
  'Guide / Staff':   { emoji: '🧭', gradient: 'from-orange-50 to-orange-100/60',   border: 'border-orange-200' },
  'DMC / Receptive': { emoji: '🌐', gradient: 'from-teal-50 to-teal-100/60',       border: 'border-teal-200' },
  'Activity':        { emoji: '🎯', gradient: 'from-rose-50 to-rose-100/60',       border: 'border-rose-200' },
  'Miscellaneous':   { emoji: '📦', gradient: 'from-stone-50 to-stone-100/60',     border: 'border-stone-200' },
};

export const PREFIXES: Record<string, string> = {
  'Hotel / Lodge': 'HTL', 'Transport': 'TRN', 'Airline': 'AIR',
  'Guide / Staff': 'GDE', 'DMC / Receptive': 'DMC', 'Activity': 'ACT', 'Miscellaneous': 'MSC',
};

export const VEHICLE_TYPES = [
  { key: 'car',     label: 'Car',     sub: '1–3 Pax' },
  { key: 'van',     label: 'Van',     sub: '4–7 Pax' },
  { key: 'hiace',   label: 'Hi-Ace',  sub: '7–12 Pax' },
  { key: 'coaster', label: 'Coaster', sub: '14–20 Pax' },
  { key: 'bus',     label: 'Bus',     sub: '28+ Pax' },
] as const;

export const ROUTE_TYPES = [
  { key: 'city_transfer',    label: 'City Transfer' },
  { key: 'airport_transfer', label: 'Airport Transfer' },
  { key: 'day_excursion',    label: 'Day Excursion' },
  { key: 'multi_day',        label: 'Multi-Day' },
] as const;

export const EMPTY_S4_AIRLINE: S4Airline = {
  sectors: [], baggageAllowance: 15, commissionPct: 0, additionalProducts: [],
};

// Insurance is included in COMPLIANCE_DOCS for ALL vendor types
export const COMPLIANCE_DOCS = [
  { key: 'docPanVat',          label: 'PAN / VAT Registration',   icon: '📄' },
  { key: 'docCompanyReg',      label: 'Company Registration',      icon: '🏢' },
  { key: 'docTaxClearance',    label: 'Tax Clearance Certificate', icon: '✅' },
  { key: 'docMasterAgreement', label: 'Signed Master Agreement',   icon: '📝' },
  { key: 'docBusinessLicense', label: 'Business License',          icon: '🪪' },
  { key: 'docInsurance',       label: 'Insurance Details',         icon: '🛡️' },
] as const;
export type DocKey = typeof COMPLIANCE_DOCS[number]['key'];

export const DURATION_PRESETS = ['1D', '1N/2D', '2N/3D', '3N/4D', '4N/5D', '5N/6D'];

export const MEAL_TEMPLATES = [
  { label: 'Breakfast',       emoji: '🥐', unit: 'Per Person' },
  { label: 'Lunch',           emoji: '🍽️', unit: 'Per Person' },
  { label: 'Dinner',          emoji: '🍷', unit: 'Per Person' },
  { label: 'Gala Dinner',     emoji: '🎊', unit: 'Per Person' },
  { label: 'Airport Pick-up', emoji: '🚗', unit: 'Per Transfer' },
  { label: 'Airport Drop',    emoji: '🚕', unit: 'Per Transfer' },
  { label: 'Spa Access',      emoji: '💆', unit: 'Per Person' },
  { label: 'Guided Tour',     emoji: '🗺️', unit: 'Per Person' },
];

export const INCLUSION_MAP: {
  keywords: string[]; code: string; label: string; meals: string[]; color: string;
}[] = [
  { keywords: ['BB','B&B','BED AND BREAKFAST','BREAKFAST INCLUDED','WITH BREAKFAST'], code: 'BB', label: 'Bed & Breakfast', meals: ['Breakfast'], color: 'amber' },
  { keywords: ['HB','HALF BOARD','HALF-BOARD'], code: 'HB', label: 'Half Board', meals: ['Breakfast','Dinner'], color: 'orange' },
  { keywords: ['FB','FULL BOARD','FULL-BOARD'], code: 'FB', label: 'Full Board', meals: ['Breakfast','Lunch','Dinner'], color: 'rose' },
  { keywords: ['AI','ALL INCLUSIVE','ALL-INCLUSIVE'], code: 'AI', label: 'All Inclusive', meals: ['Breakfast','Lunch','Dinner'], color: 'violet' },
  { keywords: ['BD','MAP','MODIFIED AMERICAN PLAN'], code: 'BD', label: 'Breakfast & Dinner', meals: ['Breakfast','Dinner'], color: 'sky' },
  { keywords: ['LI','LUNCH INCLUDED','WITH LUNCH'], code: 'LI', label: 'Lunch Included', meals: ['Lunch'], color: 'lime' },
  { keywords: ['DI','DINNER INCLUDED','WITH DINNER'], code: 'DI', label: 'Dinner Included', meals: ['Dinner'], color: 'indigo' },
  { keywords: ['RO','ROOM ONLY','EP','EUROPEAN PLAN'], code: 'RO', label: 'Room Only', meals: [], color: 'stone' },
];

export const INCLUSION_CODES  = new Set(INCLUSION_MAP.map(e => e.code));
export const INCLUSION_LABELS = new Set(INCLUSION_MAP.map(e => e.label));

export const INCLUSION_BADGE_CLASSES: Record<string, string> = {
  amber:   'bg-amber-50 text-amber-700 border-amber-200',
  orange:  'bg-orange-50 text-orange-700 border-orange-200',
  rose:    'bg-rose-50 text-rose-700 border-rose-200',
  violet:  'bg-violet-50 text-violet-700 border-violet-200',
  sky:     'bg-sky-50 text-sky-700 border-sky-200',
  lime:    'bg-lime-50 text-lime-700 border-lime-200',
  indigo:  'bg-indigo-50 text-indigo-700 border-indigo-200',
  stone:   'bg-stone-100 text-stone-600 border-stone-300',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const MEAL_TEMPLATE_MAP: Record<string, typeof MEAL_TEMPLATES[0]> = Object.fromEntries(
  MEAL_TEMPLATES.map(t => [t.label, t])
);

// ── Defaults ──────────────────────────────────────────────────────────────────
export const EMPTY_S2: S2 = {
  name: '', businessName: '', description: '', contactPerson: '', position: '',
  phone: '', whatsapp: '', email: '', salesEmail: '', city: '', address: '',
  starRating: 0, hotelRooms: [],
  checkInTime: '',
  checkOutTime: '',
};
export const EMPTY_S3: S3 = {
  vatPan: '', tdsApplicable: false, tdsRateOverride: 0, tdsFromPolicy: 0,
  bankName: '', accountNumber: '', contractStart: '', contractEnd: '', currency: 'NPR', internalRating: 0,
};
export const EMPTY_S4_HOTEL: S4Hotel = {
  roomTypes: [], mealServices: [], packages: [], agentPricingEnabled: false, agentPricing: [],
};
export const EMPTY_S4_TRANSPORT: S4Transport = { vehicleRates: {}, additionalProducts: [] };
export const EMPTY_S5: S5 = {
  childPolicies: [], paymentConditions: [], cancellationPolicies: [],
  docs: {}, agentPricingEnabled: false, agentPricing: [],
};
export const EMPTY_S6: S6 = {
  vehicleNumber: '',
  vehicleTypeId: '',
  vehicleTypeName: '',
  roadCaptainId: '',
  roadCaptainName: '',
  vehicleConsultantId: '',
  vehicleConsultantName: '',
};

// ── Pure helpers ──────────────────────────────────────────────────────────────
export function calcFIT(nett: number, fitMargin: number): number {
  if (!nett || !fitMargin) return nett;
  return Math.ceil(nett * (1 + fitMargin / 100));
}
export function calcGIT(nett: number, gitMargin: number): number {
  if (!nett || !gitMargin) return nett;
  return Math.ceil(nett * (1 + gitMargin / 100));
}
export function uid() { return Math.random().toString(36).slice(2, 9); }
export function strOrUndef(v: string): string | undefined { return v.trim() || undefined; }
export function scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }); }
export function parseDurationDays(duration: string): number {
  const matchND = duration.match(/(\d+)N\/(\d+)D/i);
  if (matchND) return parseInt(matchND[2]);
  const matchD = duration.match(/^(\d+)D$/i);
  if (matchD) return parseInt(matchD[1]);
  return 0;
}
export function getCurrSymbol(currency: string): string {
  return currency === 'USD' ? '$' : currency === 'EUR' ? '€'
    : currency === 'GBP' ? '£' : currency === 'INR' ? '₹' : 'NPR';
}
export function resolveInclusionLabel(text: string): string {
  const upper = text.trim().toUpperCase();
  for (const entry of INCLUSION_MAP) {
    if (entry.keywords.some(kw => kw === upper)) return entry.label;
  }
  return text;
}
export function detectInclusions(name: string): DetectedInclusion[] {
  const upper = name.toUpperCase();
  const found: DetectedInclusion[] = [];
  for (const entry of INCLUSION_MAP) {
    const matched = entry.keywords.some(kw => {
      if (kw.includes(' ') || kw.includes('-') || kw.includes('&')) return upper.includes(kw);
      const re = new RegExp(`(?<![A-Z])${kw}(?![A-Z])`, 'i');
      return re.test(upper);
    });
    if (matched) found.push({ label: entry.label, code: entry.code, meals: entry.meals, color: entry.color });
  }
  return found;
}
export function isRoomInclusionMeal(name: string): boolean {
  const upper = name.trim().toUpperCase();
  if (INCLUSION_CODES.has(upper)) return true;
  if (INCLUSION_LABELS.has(name.trim())) return true;
  for (const entry of INCLUSION_MAP) {
    if (entry.keywords.some(kw => kw === upper)) return true;
    if (entry.label === name.trim()) return true;
  }
  return false;
}

// ── Currency conversion hook ──────────────────────────────────────────────────
export function useCurrencyConverter(currency: string, nprUsdRate: number | null) {
  const [rateToUsd, setRateToUsd] = useState<number | null>(null);

  useEffect(() => {
    if (currency === 'NPR') {
      if (nprUsdRate && nprUsdRate > 0) setRateToUsd(1 / nprUsdRate);
      return;
    }
    if (currency === 'USD') { setRateToUsd(1); return; }
    const controller = new AbortController();
    fetch(`https://open.er-api.com/v6/latest/USD`, { signal: controller.signal })
      .then(r => r.json())
      .then(data => {
        if (data?.rates?.[currency]) setRateToUsd(1 / data.rates[currency]);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [currency, nprUsdRate]);

  const toUsd = useCallback((amount: number): number | null => {
    if (!amount || !rateToUsd) return null;
    return amount * rateToUsd;
  }, [rateToUsd]);

  return { toUsd, rateToUsd };
}

// ── UI primitives ─────────────────────────────────────────────────────────────
export const inputCls = "w-full border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 focus:border-slate-300 bg-white transition-all";
export const readonlyCls = "w-full border border-stone-100 rounded-xl px-3.5 py-2.5 text-sm bg-stone-50 text-stone-400 cursor-not-allowed select-none";

export function StepBar({ current }: { current: number }) {
  return (
    <div className="flex items-center mb-8">
      {STEPS.map((s, i) => {
        const done = s.id < current; const active = s.id === current;
        const Icon = s.icon;
        return (
          <div key={s.id} className="flex items-center flex-1 last:flex-none">
            {i > 0 && (
              <div className={cn('flex-1 h-0.5 mx-3 rounded-full transition-colors duration-500',
                done ? 'bg-emerald-400' : 'bg-stone-200')} />
            )}
            <div className="flex flex-col items-center gap-1.5 shrink-0">
              <div className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300',
                done   && 'bg-emerald-500 text-white shadow shadow-emerald-200',
                active && 'bg-slate-900 text-white shadow-md shadow-slate-200 ring-4 ring-slate-100',
                !done && !active && 'border-2 border-stone-200 text-stone-400 bg-white',
              )}>
                {done ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
              </div>
              <span className={cn('text-[9px] font-bold tracking-widest uppercase whitespace-nowrap',
                done && 'text-emerald-600', active && 'text-slate-800', !done && !active && 'text-stone-400')}>
                {s.label}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Sec({ title, subtitle, icon, children, className }: {
  title: string; subtitle?: string; icon?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn('bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden mb-5', className)}>
      <div className="px-6 py-4 border-b border-stone-100 bg-gradient-to-r from-stone-50 to-white flex items-start gap-3">
        {icon && <span className="text-stone-400 mt-0.5">{icon}</span>}
        <div>
          <p className="text-sm font-semibold text-stone-800">{title}</p>
          {subtitle && <p className="text-xs text-stone-400 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
  );
}

export function Field({ label, required, hint, children }: {
  label: string; required?: boolean; hint?: string; children: React.ReactNode;
}) {
  return (
    <div>
      <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-stone-500 mb-1.5">
        {label}{required && <span className="text-red-500">*</span>}
        {hint && (
          <span className="group relative cursor-help">
            <Info className="w-3 h-3 text-stone-300" />
            <span className="hidden group-hover:block absolute left-4 -top-1 bg-stone-800 text-white text-[10px] rounded-lg px-2.5 py-1.5 w-48 z-50 shadow-xl font-normal normal-case tracking-normal leading-relaxed">
              {hint}
            </span>
          </span>
        )}
      </label>
      {children}
    </div>
  );
}

export function PriceCell({
  amount, currency, toUsd, colorCls, borderCls, bgCls,
}: {
  amount: number; currency: string;
  toUsd: (v: number) => number | null;
  colorCls: string; borderCls: string; bgCls: string;
}) {
  if (!amount) {
    return (
      <div className="w-full rounded-lg px-2.5 py-1.5 text-center bg-stone-50 text-stone-300 border border-stone-100">—</div>
    );
  }
  const sym = getCurrSymbol(currency);
  const usdAmt = toUsd(amount);
  const isUsd = currency === 'USD';
  return (
    <div className={cn('w-full rounded-lg px-2.5 py-1.5 text-center border', bgCls, borderCls, colorCls)}>
      {isUsd ? (
        <div className="text-sm font-bold">$ {amount.toLocaleString()}</div>
      ) : (
        <>
          {usdAmt !== null && (
            <div className="text-sm font-bold">$ {Math.ceil(usdAmt).toLocaleString('en-US')}</div>
          )}
          <div className="text-xs font-semibold opacity-70 mb-0.5">{sym} {amount.toLocaleString()}</div>
        </>
      )}
    </div>
  );
}

import { useRef } from 'react';

function TierComboInput({
  availableTiers, activeTiers, onAdd,
}: {
  availableTiers: string[]; activeTiers: string[]; onAdd: (tier: string) => void;
}) {
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});

  const remaining = availableTiers.filter(t => !activeTiers.includes(t));
  const suggestions = value.trim()
    ? remaining.filter(t => t.toLowerCase().includes(value.toLowerCase()))
    : remaining;

  const positionDropdown = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setDropdownStyle({ position: 'fixed', top: rect.bottom + 4, left: rect.left, minWidth: rect.width, zIndex: 9999 });
  };

  const handleAdd = (tier?: string) => {
    const name = (tier ?? value).trim();
    if (!name) return;
    onAdd(name);
    setValue('');
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); handleAdd(); }
    if (e.key === 'Escape') { setOpen(false); }
  };

  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-1">
        <div className="relative flex items-center">
          <Plus className="absolute left-3 w-4 h-4 text-stone-400 pointer-events-none" />
          <input
            ref={inputRef} value={value}
            onChange={e => { setValue(e.target.value); setOpen(true); positionDropdown(); }}
            onFocus={() => { setOpen(true); positionDropdown(); }}
            onKeyDown={handleKeyDown}
            placeholder="Add tier…"
            className="pl-9 pr-3 py-2.5 text-sm font-semibold border border-dashed border-stone-300 hover:border-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-200 focus:border-slate-400 bg-white text-stone-700 placeholder-stone-400 transition-all w-72"
          />
        </div>
        {value.trim() && (
          <button type="button" onMouseDown={() => handleAdd()}
            className="text-[10px] font-bold px-2 py-1.5 bg-slate-900 text-white rounded-lg hover:bg-slate-700 transition-colors">
            Add
          </button>
        )}
      </div>
      {open && suggestions.length > 0 && (
        <div style={dropdownStyle} className="bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden">
          <div className="px-3 py-1.5 border-b border-stone-100">
            <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400">Room types from inventory</p>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {suggestions.map(tier => (
              <button key={tier} type="button" onMouseDown={() => handleAdd(tier)}
                className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-sm hover:bg-slate-50 text-stone-700 font-medium transition-colors">
                <BedDouble className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                {tier}
              </button>
            ))}
          </div>
          {value.trim() && !suggestions.find(s => s.toLowerCase() === value.toLowerCase()) && (
            <button type="button" onMouseDown={() => handleAdd(value.trim())}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-sm hover:bg-emerald-50 text-emerald-700 font-medium border-t border-stone-100 transition-colors">
              <Plus className="w-3.5 h-3.5 shrink-0" />
              Add "{value.trim()}" as custom tier
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function PricingTable({
  season, fitMargin, gitMargin, onNettChange, availableTiers, onAddTier, onRemoveTier, toUsd, currency,
}: {
  season: SeasonBlock; fitMargin: number; gitMargin: number;
  onNettChange: (col: string, v: number) => void;
  availableTiers: string[]; onAddTier: (tier: string) => void; onRemoveTier: (tier: string) => void;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const sym = getCurrSymbol(currency);
  const activeTiers = season.tiers ?? [];

  return (
    <div className="border border-stone-200 rounded-xl overflow-visible">
      {activeTiers.length === 0 ? (
        <div className="px-4 py-6 text-center">
          <BedDouble className="w-6 h-6 text-stone-300 mx-auto mb-2" />
          <p className="text-xs text-stone-400 mb-3">No room type tiers added for this season.</p>
          <TierComboInput availableTiers={availableTiers} activeTiers={activeTiers} onAdd={onAddTier} />
        </div>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-44">Room Type</th>
                <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase">
                  Net Payable <span className="font-normal text-stone-400">({currency})</span>
                </th>
                <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th>
                <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {activeTiers.map((col, idx) => {
                const nett = season.nettPayable[col] ?? 0;
                const fit = nett ? calcFIT(nett, fitMargin) : 0;
                const git = nett ? calcGIT(nett, gitMargin) : 0;
                return (
                  <tr key={col} className={cn('border-b border-stone-50 last:border-0 group', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                    <td className="px-4 py-2 font-semibold text-xs text-stone-700">
                      <span className="truncate max-w-[120px] block" title={col}>{col}</span>
                    </td>
                    <td className="px-2 py-2">
                      <input type="number" min={0} value={nett || ''} placeholder="0"
                        onChange={e => onNettChange(col, parseFloat(e.target.value) || 0)}
                        className="w-full border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white transition-all" />
                    </td>
                    <td className="px-2 py-2">
                      <PriceCell amount={fit} currency={currency} toUsd={toUsd}
                        colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                    </td>
                    <td className="px-2 py-2">
                      <PriceCell amount={git} currency={currency} toUsd={toUsd}
                        colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
                    </td>
                    <td className="pr-2 py-2 text-center">
                      <button type="button" onClick={() => onRemoveTier(col)}
                        className="p-1 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-4 py-2.5 bg-stone-50 border-t border-stone-100 flex items-center gap-4 flex-wrap">
            {(fitMargin > 0 || gitMargin > 0) && (
              <>
                <span className="text-[10px] text-stone-400">Margins applied:</span>
                <span className="text-[10px] font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">FIT {fitMargin}%</span>
                <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">GIT {gitMargin}%</span>
              </>
            )}
            <div className="ml-auto">
              <TierComboInput availableTiers={availableTiers} activeTiers={activeTiers} onAdd={onAddTier} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── STEP 1 ────────────────────────────────────────────────────────────────────
export function Step1({
  categories, catId, onCatSelect, partnerGroups, partnerGrpId, onGroupSelect, isTransport, isAirline,
}: {
  categories: VendorCategory[]; catId: string; onCatSelect: (id: string) => void;
  partnerGroups: PartnerGroup[]; partnerGrpId: string; onGroupSelect: (id: string) => void;
  isTransport?: boolean; isAirline?: boolean;
}) {
  return (
    <div className="space-y-5">
      <Sec title="Select Vendor Type" subtitle="Choose the category that best describes this vendor" icon={<Building2 className="w-4 h-4" />}>
        <div className="grid grid-cols-2 gap-3">
          {categories.map(cat => {
            const meta = CATEGORY_META[cat.name] ?? { emoji: '🏢', gradient: 'from-stone-50 to-stone-100', border: 'border-stone-200' };
            const active = catId === cat.id;
            return (
              <button key={cat.id} type="button" onClick={() => onCatSelect(cat.id)}
                className={cn('group relative flex items-center gap-3 px-4 py-4 rounded-2xl border-2 text-left transition-all duration-200',
                  active ? 'border-emerald-400 bg-gradient-to-br from-emerald-50 to-emerald-50/40 shadow-sm shadow-emerald-100'
                    : `border-stone-200 bg-gradient-to-br ${meta.gradient} hover:border-stone-300 hover:shadow-sm`)}>
                <span className={cn('w-11 h-11 rounded-xl flex items-center justify-center text-2xl shrink-0 transition-transform duration-200',
                  active ? 'scale-105' : 'group-hover:scale-105',
                  `bg-gradient-to-br ${meta.gradient} border ${meta.border}`)}>{meta.emoji}</span>
                <div className="min-w-0">
                  <p className={cn('text-sm font-semibold truncate', active ? 'text-emerald-800' : 'text-stone-700')}>{cat.name}</p>
                  <p className="text-[10px] font-mono text-stone-400 mt-0.5">{PREFIXES[cat.name] ?? 'MSC'}-XXX</p>
                </div>
                {active && (
                  <div className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-emerald-500 flex items-center justify-center">
                    <Check className="w-3 h-3 text-white" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </Sec>

      {partnerGroups.length > 0 && !isTransport && !isAirline && (
        <Sec title="Assign Partner Group" subtitle="Groups define FIT & GIT margin structures for this vendor" icon={<Users className="w-4 h-4" />}>
          <div className="space-y-2.5">
            {[...partnerGroups].sort((a, b) => {
              const numA = parseInt(a.code.split('-G')[1] ?? '0', 10);
              const numB = parseInt(b.code.split('-G')[1] ?? '0', 10);
              return numA - numB;
            }).map(g => {
              const selected = g.id === partnerGrpId;
              return (
                <button key={g.id} type="button" onClick={() => onGroupSelect(g.id === partnerGrpId ? '' : g.id)}
                  className={cn('w-full flex items-center justify-between px-5 py-4 rounded-2xl border-2 text-left transition-all duration-200',
                    selected ? 'border-emerald-400 bg-gradient-to-r from-emerald-50 to-emerald-50/40 shadow-sm shadow-emerald-100'
                      : 'border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50/60')}>
                  <div className="flex items-center gap-3.5">
                    <div className="relative">
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-xs font-bold shadow-sm"
                        style={{ background: g.color || '#6b7280' }}>
                        {g.code?.slice(0, 2) || g.name.slice(0, 2).toUpperCase()}
                      </div>
                      {selected && (
                        <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center ring-2 ring-white">
                          <Check className="w-2.5 h-2.5 text-white" />
                        </div>
                      )}
                    </div>
                    <div>
                      <p className={cn('text-sm font-semibold', selected ? 'text-emerald-800' : 'text-stone-800')}>{g.name}</p>
                      {g.description && <p className="text-xs text-stone-500 mt-0.5">{g.description}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-4">
                    {[{ label: 'FIT', value: g.fitMargin ?? 0, color: 'bg-amber-50 text-amber-700 border-amber-200' },
                      { label: 'GIT', value: g.gitMargin ?? 0, color: 'bg-blue-50 text-blue-700 border-blue-200' }]
                      .map(({ label, value, color }) => (
                        <span key={label} className={cn('text-[10px] font-bold px-2 py-1 rounded-lg border', color)}>
                          {label} {value}%
                        </span>
                      ))
                    }
                  </div>
                </button>
              );
            })}
          </div>
        </Sec>
      )}
    </div>
  );
}

// ── STEP 2 ────────────────────────────────────────────────────────────────────
export interface InventoryServiceItem {
  id: string; name: string; code: string; city?: string;
  partnerGroupName?: string;
  transportVendorRates?: any[];
  mealExtraServices?: any[];
}

export function Step2({
  data, autoCode, vendorCode, onChange, isHotel,
}: {
  data: S2; autoCode: string; vendorCode?: string;
  onChange: (k: keyof S2, v: any) => void; isHotel: boolean;
}) {
  const handlePhone = (v: string) => {
    onChange('phone', v);
    if (!data.whatsapp || data.whatsapp === data.phone) onChange('whatsapp', v);
  };

  return (
    <div className="space-y-5">
      <Sec title="Legal Entity" subtitle="Official registration details" icon={<Building2 className="w-4 h-4" />}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Registered Name" required>
            <input className={inputCls} value={data.name} placeholder="e.g. Shangri-La Hotels Pvt Ltd"
              onChange={e => onChange('name', e.target.value)} />
          </Field>
          <Field label="ERP Code" hint="Auto-generated after category selection">
            <input readOnly value={vendorCode || autoCode || 'Auto-generated'} className={readonlyCls} />
          </Field>
          <Field label="Business / Trade Name">
            <input className={inputCls} value={data.businessName} placeholder="Trading or brand name"
              onChange={e => onChange('businessName', e.target.value)} />
          </Field>
          <Field label="Star Rating">
            <div className="flex items-center gap-1 pt-1.5">
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" onClick={() => onChange('starRating', n === data.starRating ? 0 : n)}
                  className="text-2xl leading-none transition-transform hover:scale-110 active:scale-95">
                  <span className={n <= data.starRating ? 'text-amber-400' : 'text-stone-200'}>★</span>
                </button>
              ))}
              {data.starRating > 0 && <span className="ml-1 text-xs text-amber-600 font-semibold">{data.starRating} Star</span>}
            </div>
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Description">
            <textarea
              rows={3}
              ref={(el) => { if (!el) return; el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }}
              className={cn(inputCls, "resize-none overflow-hidden")}
              value={data.description}
              placeholder="Brief overview — services offered, specialties, location details…"
              onChange={(e) => {
                const el = e.target; el.style.height = "auto"; el.style.height = el.scrollHeight + "px";
                onChange("description", el.value);
              }}
            />
          </Field>
        </div>
      </Sec>

      {isHotel && (
        <Sec title="Hotel Inventory" subtitle="Define room types available at this property." icon={<Hotel className="w-4 h-4" />}>
          <div className="space-y-2 mb-3">
            {(data.hotelRooms ?? []).map((room, idx) => (
              <div key={room.id} className="flex items-center gap-2">
                <span className="text-xs font-bold text-stone-400 w-5 shrink-0">{idx + 1}.</span>
                <input className={cn(inputCls, 'flex-1')} value={room.name}
                  placeholder="Room type name (e.g. Deluxe BB, Suite HB)…"
                  onChange={e => onChange('hotelRooms', (data.hotelRooms ?? []).map(r => r.id === room.id ? { ...r, name: e.target.value } : r))} />
                <input type="number" min={0} className={cn(inputCls, 'w-24 shrink-0')} value={room.quantity ?? ''} placeholder="Qty"
                  onChange={e => {
                    const raw = e.target.value;
                    const val = raw === '' ? null : (parseInt(raw) >= 0 ? parseInt(raw) : null);
                    onChange('hotelRooms', (data.hotelRooms ?? []).map(r => r.id === room.id ? { ...r, quantity: val } : r));
                  }} />
                <button type="button" onClick={() => onChange('hotelRooms', (data.hotelRooms ?? []).filter(r => r.id !== room.id))}
                  className="p-2 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors shrink-0">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          {(data.hotelRooms ?? []).length === 0 && (
            <div className="text-center py-6 border-2 border-dashed border-stone-200 rounded-xl mb-3">
              <Hotel className="w-6 h-6 text-stone-300 mx-auto mb-2" />
              <p className="text-xs text-stone-400">No rooms added yet.</p>
            </div>
          )}
          <button type="button"
            onClick={() => onChange('hotelRooms', [...(data.hotelRooms ?? []), { id: uid(), name: '', quantity: 1 }])}
            className="mt-3 w-full border-2 border-dashed border-stone-200 rounded-xl py-2.5 text-xs text-stone-500 hover:border-slate-400 hover:text-slate-700 transition-colors flex items-center justify-center gap-1.5 font-medium">
            <Plus className="w-3.5 h-3.5" /> Add Room
          </button>
        </Sec>
      )}

      <Sec title="Primary Contact" subtitle="Main point of contact at this vendor" icon={<Users className="w-4 h-4" />}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Contact Person" required>
            <input className={inputCls} value={data.contactPerson} placeholder="Full name"
              onChange={e => onChange('contactPerson', e.target.value)} />
          </Field>
          <Field label="Position">
            <input className={inputCls} value={data.position} placeholder="e.g. Sales Manager"
              onChange={e => onChange('position', e.target.value)} />
          </Field>
          <Field label="Phone Number" required>
            <input className={inputCls} type="tel" value={data.phone} placeholder="+977-98-XXXXXXXX"
              onChange={e => handlePhone(e.target.value)} />
          </Field>
          <Field label="WhatsApp Number" hint="Auto-filled from phone number.">
            <div className="relative">
              <input className={inputCls} type="tel" value={data.whatsapp} placeholder="+977-98-XXXXXXXX"
                onChange={e => onChange('whatsapp', e.target.value)} />
              {data.whatsapp && data.whatsapp === data.phone && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">Auto</span>
              )}
            </div>
          </Field>
          <Field label="Primary Email" required>
            <input className={inputCls} type="email" value={data.email} placeholder="info@vendor.com"
              onChange={e => onChange('email', e.target.value)} />
          </Field>
          <Field label="Sales Email" hint="Optional — separate email for sales/pricing queries">
            <input className={inputCls} type="email" value={data.salesEmail || ''} placeholder="sales@vendor.com"
              onChange={e => onChange('salesEmail', e.target.value)} />
          </Field>
          <Field label="City" required>
            <input className={inputCls} value={data.city} placeholder="e.g. Kathmandu"
              onChange={e => onChange('city', e.target.value)} />
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Street Address">
            <textarea rows={2} className={cn(inputCls, 'resize-none')} value={data.address}
              placeholder="Street, Ward, District, Province" onChange={e => onChange('address', e.target.value)} />
          </Field>
        </div>
      </Sec>
    </div>
  );
}

// ── STEP 3 ────────────────────────────────────────────────────────────────────
export function Step3({ data, onChange }: { data: S3; onChange: (k: keyof S3, v: any) => void }) {
  return (
    <div className="space-y-5">
      <Sec title="Tax Registration" icon={<BadgePercent className="w-4 h-4" />}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="VAT / PAN Number" required>
            <input className={inputCls} value={data.vatPan} placeholder="123456789"
              onChange={e => onChange('vatPan', e.target.value)} />
          </Field>
          <div />
          <div className="col-span-2">
            <div className="flex items-start gap-6 p-4 bg-stone-50 rounded-xl border border-stone-200">
              <div className="flex items-center gap-3 shrink-0">
                <Field label="TDS Applicable">
                  <button type="button" onClick={() => onChange('tdsApplicable', !data.tdsApplicable)}
                    className={cn('relative inline-flex h-6 w-11 rounded-full mt-1 transition-colors duration-200',
                      data.tdsApplicable ? 'bg-emerald-500' : 'bg-stone-300')}>
                    <span className={cn('inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow transition-transform duration-200',
                      data.tdsApplicable ? 'translate-x-5' : 'translate-x-0.5')} />
                  </button>
                </Field>
              </div>
              {data.tdsApplicable && (
                <div className="flex-1 grid grid-cols-2 gap-4">
                  <Field label="Policy TDS Rate %" hint="Fetched from Settings → Financial Policy">
                    <input readOnly value={data.tdsFromPolicy > 0 ? `${data.tdsFromPolicy}%` : 'Not configured'} className={readonlyCls} />
                  </Field>
                  <Field label="Override TDS Rate %" hint="Leave 0 to use the policy rate">
                    <div className="relative">
                      <input type="number" step="0.5" min="0" max="30" className={inputCls}
                        value={data.tdsRateOverride || ''}
                        placeholder={data.tdsFromPolicy > 0 ? `${data.tdsFromPolicy} (policy)` : '1.5'}
                        onChange={e => onChange('tdsRateOverride', parseFloat(e.target.value) || 0)} />
                      {data.tdsRateOverride > 0 && (
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">Override</span>
                      )}
                    </div>
                  </Field>
                </div>
              )}
            </div>
          </div>
        </div>
      </Sec>
      <Sec title="Bank Details" icon={<FileText className="w-4 h-4" />}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Bank Name" required>
            <input className={inputCls} value={data.bankName} placeholder="e.g. NIC Asia Bank"
              onChange={e => onChange('bankName', e.target.value)} />
          </Field>
          <Field label="Account Number" required>
            <input className={inputCls} value={data.accountNumber} placeholder="0123456789012"
              onChange={e => onChange('accountNumber', e.target.value)} />
          </Field>
        </div>
      </Sec>
      <Sec title="Contract Terms" icon={<CalendarRange className="w-4 h-4" />}>
        <div className="grid grid-cols-3 gap-4">
          <Field label="Contract Start" required>
            <input type="date" className={inputCls} value={data.contractStart}
              onChange={e => onChange('contractStart', e.target.value)} />
          </Field>
          <Field label="Contract End" required>
            <input type="date" className={inputCls} value={data.contractEnd}
              onChange={e => onChange('contractEnd', e.target.value)} />
          </Field>
          <Field label="Currency">
            <select className={inputCls} value={data.currency} onChange={e => onChange('currency', e.target.value)}>
              {['NPR', 'USD', 'EUR', 'GBP', 'INR'].map(c => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Internal Rating">
            <div className="flex gap-1 pt-1">
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" onClick={() => onChange('internalRating', n === data.internalRating ? 0 : n)}
                  className="text-xl transition-transform hover:scale-110 active:scale-95">
                  <span className={n <= data.internalRating ? 'text-amber-400' : 'text-stone-200'}>★</span>
                </button>
              ))}
            </div>
          </Field>
        </div>
      </Sec>
    </div>
  );
}

// ── STEP 5 ────────────────────────────────────────────────────────────────────
export function Step5({
  data, onChange, fitMargin, gitMargin, usdRate, currency, isTransport, isAirline, inventoryAgents,
}: {
  data: S5; onChange: (k: keyof S5, v: any) => void;
  fitMargin: number; gitMargin: number; usdRate: number | null; currency: string;
  isTransport?: boolean; isAirline?: boolean;
  inventoryAgents?: { id: string; name: string; currency: string; markupPct: number; isActive?: boolean }[];
}) {
  const { toUsd } = useCurrencyConverter(currency, usdRate);

  const addChild    = () => onChange('childPolicies', [...data.childPolicies, { id: uid(), label: '', ageFrom: 0, ageTo: 12, chargeType: 'percent', fitValue: 50, gitValue: 50, withExtraBed: false }]);
  const updateChild = (id: string, patch: Partial<ChildBracket>) => onChange('childPolicies', data.childPolicies.map(c => c.id === id ? { ...c, ...patch } : c));
  const removeChild = (id: string) => onChange('childPolicies', data.childPolicies.filter(c => c.id !== id));

  const addPayment    = () => onChange('paymentConditions', [...(data.paymentConditions ?? []), { id: uid(), event: 'invoice_date' as const, daysAfterInvoice: 0, daysBeforeCheckIn: 0, daysBeforeCheckOut: 0, note: '' }]);
  const updatePayment = (id: string, patch: Partial<PaymentCondition>) => onChange('paymentConditions', (data.paymentConditions ?? []).map(p => p.id === id ? { ...p, ...patch } : p));
  const removePayment = (id: string) => onChange('paymentConditions', (data.paymentConditions ?? []).filter(p => p.id !== id));

  const addCancel    = () => onChange('cancellationPolicies', [...data.cancellationPolicies, { id: uid(), daysBeforeArrival: 7, chargeType: 'percent', chargeValue: 50, note: '' }]);
  const updateCancel = (id: string, patch: Partial<CancellationTier>) => onChange('cancellationPolicies', data.cancellationPolicies.map(c => c.id === id ? { ...c, ...patch } : c));
  const removeCancel = (id: string) => onChange('cancellationPolicies', data.cancellationPolicies.filter(c => c.id !== id));

  return (
    <div className="space-y-5">
      {/* Child Policy — hidden for Transport */}
      {!isTransport && (
        <Sec title="Child Policy" subtitle="Define age brackets, pricing rules and extra bed charges for children" icon={<Users className="w-4 h-4" />}>
          {data.childPolicies.length === 0 && (
            <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl mb-4">
              <Users className="w-6 h-6 text-stone-300 mx-auto mb-2" />
              <p className="text-xs text-stone-400">No child policy defined yet.</p>
            </div>
          )}
          <div className="space-y-4 mb-3">
            {data.childPolicies.map(b => (
              <div key={b.id} className="border border-stone-200 rounded-2xl overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-100">
                  <div className="flex items-center gap-2">
                    <span className="text-base">👦</span>
                    <input className="bg-transparent border-0 text-sm font-semibold text-stone-800 focus:outline-none placeholder-stone-300 w-36"
                      value={b.label} placeholder="e.g. Infant, Child" onChange={e => updateChild(b.id, { label: e.target.value })} />
                    <span className="text-[10px] text-stone-400 font-medium">Age {b.ageFrom}–{b.ageTo}</span>
                  </div>
                  <button type="button" onClick={() => removeChild(b.id)} className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Age From"><input type="number" min={0} max={17} className={inputCls} value={b.ageFrom} onChange={e => updateChild(b.id, { ageFrom: parseInt(e.target.value) || 0 })} /></Field>
                    <Field label="Age To"><input type="number" min={0} max={17} className={inputCls} value={b.ageTo} onChange={e => updateChild(b.id, { ageTo: parseInt(e.target.value) || 0 })} /></Field>
                    <Field label="Charge Type">
                      <select className={inputCls} value={b.chargeType} onChange={e => updateChild(b.id, { chargeType: e.target.value as 'percent' | 'fixed' })}>
                        <option value="percent">% of adult rate</option>
                        <option value="fixed">Fixed amount</option>
                      </select>
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><Field label="FIT Value"><input type="number" min={0} value={b.fitValue || ''} onChange={e => updateChild(b.id, { fitValue: parseFloat(e.target.value) || 0 })} className={inputCls} /></Field></div>
                    <div><Field label="GIT Value"><input type="number" min={0} value={b.gitValue || ''} onChange={e => updateChild(b.id, { gitValue: parseFloat(e.target.value) || 0 })} className={inputCls} /></Field></div>
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <input type="checkbox" id={`eb-${b.id}`} checked={b.withExtraBed}
                      onChange={e => updateChild(b.id, { withExtraBed: e.target.checked })} className="w-4 h-4 accent-slate-700" />
                    <label htmlFor={`eb-${b.id}`} className="text-xs text-stone-600 cursor-pointer select-none">Requires extra bed</label>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={addChild}
            className="w-full border-2 border-dashed border-stone-200 rounded-xl py-3 text-sm text-stone-500 hover:border-slate-400 hover:text-slate-700 transition-colors flex items-center justify-center gap-1.5 font-medium">
            <Plus className="w-4 h-4" /> Add Child Bracket
          </button>
        </Sec>
      )}

      {/* Payment Conditions — shown for all */}
      <Sec title="Payment Conditions" subtitle="Define when payments are due relative to key trip events" icon={<CreditCard className="w-4 h-4" />}>
        {(data.paymentConditions ?? []).length === 0 && (
          <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl mb-4">
            <CreditCard className="w-6 h-6 text-stone-300 mx-auto mb-2" />
            <p className="text-xs text-stone-400">No payment conditions defined yet.</p>
          </div>
        )}
        <div className="space-y-2 mb-3">
          {(data.paymentConditions ?? []).map(p => (
            <div key={p.id} className="p-3 bg-stone-50 rounded-xl border border-stone-200">
              <div className="flex items-center gap-2 mb-2.5">
                <select value={p.event} onChange={e => updatePayment(p.id, { event: e.target.value as PaymentCondition['event'] })}
                  className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-slate-300">
                  <option value="invoice_date">Sending Invoice</option>
                  <option value="travel_date">Travel Date</option>
                </select>
                <input value={p.note} onChange={e => updatePayment(p.id, { note: e.target.value })}
                  placeholder="Note (optional)"
                  className="flex-1 border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                <button type="button" onClick={() => removePayment(p.id)}
                  className="p-2 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { label: 'After Invoice Date',  field: 'daysAfterInvoice'   },
                  { label: 'Before Check In',     field: 'daysBeforeCheckIn'  },
                  { label: 'Before Check Out',    field: 'daysBeforeCheckOut' },
                ] as { label: string; field: keyof PaymentCondition }[]).map(({ label, field }) => (
                  <div key={field} className="bg-white border border-stone-200 rounded-lg px-2.5 py-2">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1.5">{label}</p>
                    <div className="flex items-baseline gap-0.5">
                      <input type="number" min={0} value={(p[field] as number) || ''} placeholder="0"
                        onChange={e => updatePayment(p.id, { [field]: parseInt(e.target.value) || 0 })}
                        className="w-12 text-sm font-bold text-stone-800 bg-transparent border-b border-stone-300 focus:border-stone-500 focus:outline-none text-center" />
                      <span className="text-xs font-semibold text-stone-500">days</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={addPayment}
          className="w-full border-2 border-dashed border-stone-200 rounded-xl py-3 text-sm text-stone-500 hover:border-slate-400 hover:text-slate-700 transition-colors flex items-center justify-center gap-1.5 font-medium">
          <Plus className="w-4 h-4" /> Add Payment Condition
        </button>
      </Sec>

      {/* Cancellation Policy — hidden for Transport */}
      {!isTransport && (
        <Sec title="Cancellation Policy" subtitle="Define tiered cancellation charges based on days before check-in" icon={<Ban className="w-4 h-4" />}>
          {data.cancellationPolicies.length === 0 && (
            <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl mb-4">
              <Ban className="w-6 h-6 text-stone-300 mx-auto mb-2" />
              <p className="text-xs text-stone-400">No cancellation tiers defined yet.</p>
            </div>
          )}
          <div className="space-y-2 mb-3">
            {data.cancellationPolicies.map(t => (
              <div key={t.id} className="flex items-center gap-3 p-3 bg-stone-50 rounded-xl border border-stone-200">
                <div className="flex items-center gap-2 flex-1 flex-wrap">
                  <span className="text-xs text-stone-500 shrink-0">If cancelled</span>
                  <input type="number" min={0} value={t.daysBeforeArrival || ''} placeholder="0"
                    onChange={e => updateCancel(t.id, { daysBeforeArrival: parseInt(e.target.value) || 0 })}
                    className="w-16 border border-stone-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-white" />
                  <span className="text-xs text-stone-500 shrink-0">days before, charge</span>
                  <input type="number" min={0} value={t.chargeValue || ''} placeholder="0"
                    onChange={e => updateCancel(t.id, { chargeValue: parseFloat(e.target.value) || 0 })}
                    className="w-20 border border-stone-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-white" />
                  <select value={t.chargeType} onChange={e => updateCancel(t.id, { chargeType: e.target.value as 'percent' | 'fixed' })}
                    className="border border-stone-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none">
                    <option value="percent">%</option>
                    <option value="fixed">Fixed</option>
                  </select>
                  <input value={t.note} onChange={e => updateCancel(t.id, { note: e.target.value })}
                    placeholder="Note (optional)"
                    className="flex-1 min-w-[100px] border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none bg-white" />
                </div>
                <button type="button" onClick={() => removeCancel(t.id)}
                  className="p-2 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          <button type="button" onClick={addCancel}
            className="w-full border-2 border-dashed border-stone-200 rounded-xl py-3 text-sm text-stone-500 hover:border-slate-400 hover:text-slate-700 transition-colors flex items-center justify-center gap-1.5 font-medium">
            <Plus className="w-4 h-4" /> Add Cancellation Tier
          </button>
        </Sec>
      )}

      {/* KYC & Compliance Documents — Insurance included for ALL vendors */}
      <Sec title="KYC & Compliance Documents" subtitle="Insurance document available for all vendor types." icon={<ShieldCheck className="w-4 h-4" />}>
        <div className="mb-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2">
          <Info className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <p className="text-xs text-emerald-700">Vendor status will be set to <strong>ACTIVE</strong> immediately after save. Documents can be uploaded later.</p>
        </div>
        <div className="border border-stone-200 rounded-xl overflow-hidden divide-y divide-stone-100">
          {COMPLIANCE_DOCS.map(({ key, label, icon }) => (
            <div key={key} className="flex items-center justify-between px-5 py-4 hover:bg-stone-50/60 transition-colors">
              <div className="flex items-center gap-3">
                <span className="text-lg">{icon}</span>
                <div>
                  <span className="text-sm text-stone-700 font-medium">{label}</span>
                  {key === 'docInsurance' && (
                    <p className="text-[10px] text-stone-400 mt-0.5">Required for all vendor types</p>
                  )}
                </div>
              </div>
              <label className="cursor-pointer flex items-center gap-2">
                {data.docs[key] ? (
                  <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full">
                    <Check className="w-3 h-3" />{data.docs[key]?.split('/').pop()?.slice(0, 20)}…
                  </span>
                ) : (
                  <span className="text-xs text-stone-400 hover:text-slate-700 border border-stone-200 px-3 py-1.5 rounded-full hover:border-slate-400 transition-colors">Choose File…</span>
                )}
                <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png"
                  onChange={e => { const f = e.target.files?.[0]; if (f) onChange('docs', { ...data.docs, [key]: f.name }); }} />
              </label>
            </div>
          ))}
        </div>
      </Sec>
    </div>
  );
}

// ── STEP 6 (Transport only) — Vehicle Number, Type, Road Captain, Vehicle Consultant ──
export function Step6({
  data,
  onChange,
  vehicleTypes,
  roadCaptains,
  vehicleConsultants,
}: {
  data: S6;
  onChange: (k: keyof S6, v: any) => void;
  vehicleTypes: { id: string; name: string }[];
  roadCaptains: { id: string; name: string; phone?: string; email?: string }[];
  vehicleConsultants: { id: string; name: string; phone?: string; email?: string }[];
}) {
  const handleVehicleTypeSelect = (id: string) => {
    const vt = vehicleTypes.find(v => v.id === id);
    onChange('vehicleTypeId', id);
    onChange('vehicleTypeName', vt?.name ?? '');
  };

  const handleRoadCaptainSelect = (id: string) => {
    const rc = roadCaptains.find(r => r.id === id);
    onChange('roadCaptainId', id);
    onChange('roadCaptainName', rc?.name ?? '');
  };

  const handleConsultantSelect = (id: string) => {
    const vc = vehicleConsultants.find(c => c.id === id);
    onChange('vehicleConsultantId', id);
    onChange('vehicleConsultantName', vc?.name ?? '');
  };

  const selectedRC = roadCaptains.find(r => r.id === data.roadCaptainId);
  const selectedVC = vehicleConsultants.find(c => c.id === data.vehicleConsultantId);

  return (
    <div className="space-y-5">
      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2">
        <Truck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <p className="text-xs text-emerald-700">Vehicle details are specific to Transport vendors and help track fleet and crew assignments.</p>
      </div>

      <Sec title="Vehicle Information" subtitle="Specify the vehicle assigned to this transport vendor" icon={<Truck className="w-4 h-4" />}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Vehicle Number" required>
            <input className={inputCls} value={data.vehicleNumber} placeholder="e.g. BA 1 KHA 1234"
              onChange={e => onChange('vehicleNumber', e.target.value)} />
          </Field>
          <Field label="Vehicle Type" hint="Pulled from inventory vehicle types">
            <select className={inputCls} value={data.vehicleTypeId} onChange={e => handleVehicleTypeSelect(e.target.value)}>
              <option value="">— Select vehicle type —</option>
              {vehicleTypes.map(vt => <option key={vt.id} value={vt.id}>{vt.name}</option>)}
            </select>
          </Field>
        </div>
      </Sec>

      <Sec title="Road Captain" subtitle="Assign the road captain responsible for this vehicle" icon={<Users className="w-4 h-4" />}>
        {roadCaptains.length === 0 ? (
          <div className="text-xs text-stone-400 bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-3">
            No road captains defined. Add them in Settings → Inventory Setup → Road Captain.
          </div>
        ) : (
          <div className="space-y-3">
            <Field label="Select Road Captain">
              <select className={inputCls} value={data.roadCaptainId} onChange={e => handleRoadCaptainSelect(e.target.value)}>
                <option value="">— Select road captain —</option>
                {roadCaptains.map(rc => <option key={rc.id} value={rc.id}>{rc.name}</option>)}
              </select>
            </Field>
            {selectedRC && (
              <div className="flex flex-wrap gap-3 p-3 bg-sky-50 border border-sky-200 rounded-xl">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-sky-200 flex items-center justify-center text-sky-700 font-bold text-sm shrink-0">
                    {selectedRC.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="text-sm font-semibold text-sky-800">{selectedRC.name}</span>
                </div>
                {selectedRC.phone && (
                  <span className="flex items-center gap-1 text-xs text-sky-700 font-medium bg-white border border-sky-200 px-2.5 py-1 rounded-lg">
                    📞 {selectedRC.phone}
                  </span>
                )}
                {selectedRC.email && (
                  <span className="flex items-center gap-1 text-xs text-sky-700 font-medium bg-white border border-sky-200 px-2.5 py-1 rounded-lg">
                    ✉️ {selectedRC.email}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </Sec>

      <Sec title="Vehicle Consultant" subtitle="Assign the vehicle consultant for this vendor" icon={<Users className="w-4 h-4" />}>
        {vehicleConsultants.length === 0 ? (
          <div className="text-xs text-stone-400 bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-3">
            No vehicle consultants defined. Add them in Settings → Inventory Setup → Vehicle Consultant.
          </div>
        ) : (
          <div className="space-y-3">
            <Field label="Select Vehicle Consultant">
              <select className={inputCls} value={data.vehicleConsultantId} onChange={e => handleConsultantSelect(e.target.value)}>
                <option value="">— Select vehicle consultant —</option>
                {vehicleConsultants.map(vc => <option key={vc.id} value={vc.id}>{vc.name}</option>)}
              </select>
            </Field>
            {selectedVC && (
              <div className="flex flex-wrap gap-3 p-3 bg-violet-50 border border-violet-200 rounded-xl">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-violet-200 flex items-center justify-center text-violet-700 font-bold text-sm shrink-0">
                    {selectedVC.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="text-sm font-semibold text-violet-800">{selectedVC.name}</span>
                </div>
                {selectedVC.phone && (
                  <span className="flex items-center gap-1 text-xs text-violet-700 font-medium bg-white border border-violet-200 px-2.5 py-1 rounded-lg">
                    📞 {selectedVC.phone}
                  </span>
                )}
                {selectedVC.email && (
                  <span className="flex items-center gap-1 text-xs text-violet-700 font-medium bg-white border border-violet-200 px-2.5 py-1 rounded-lg">
                    ✉️ {selectedVC.email}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </Sec>
    </div>
  );
}

// ── Shared payload builder ────────────────────────────────────────────────────
export function buildVendorPayload({
  catId, partnerGroups, partnerGrpId, s2, s3, s4Hotel = EMPTY_S4_HOTEL, s4Transport, s4Airline, s5, s6,
  isTransport, isAirline, selectedInventoryVendorIds,
}: {
  catId: string; partnerGroups: PartnerGroup[]; partnerGrpId: string;
  s2: S2; s3: S3; s4Hotel?: S4Hotel; s4Transport: S4Transport; s4Airline: S4Airline; s5: S5; s6?: S6;
  isTransport: boolean; isAirline: boolean; selectedInventoryVendorIds?: string[];
}) {
  const grp = partnerGroups.find(g => g.id === partnerGrpId);
  const effectiveTds = s3.tdsRateOverride > 0 ? s3.tdsRateOverride : (s3.tdsFromPolicy || undefined);

  let productsPayload: Record<string, any> = {};

  if (isTransport) {
    const agentPricing = s5.agentPricingEnabled
      ? (s5.agentPricing ?? []).filter(a => a.agent.trim()).map(({ id: _, ...r }) => r)
      : undefined;
    productsPayload = { agentPricing: agentPricing?.length ? agentPricing : undefined };
  } else if (isAirline) {
    const airlineRows: any[] = [];
    for (const s of s4Airline.sectors) {
      if (!s.from.trim() || !s.to.trim()) continue;
      airlineRows.push({ name: `${s.from.toUpperCase()}-${s.to.toUpperCase()} / Economy`, unit: 'Per Person', sectorType: 'economy', nettRate: s.economyNett, fitRate: s.economyFIT, gitRate: s.economyGIT });
      airlineRows.push({ name: `${s.from.toUpperCase()}-${s.to.toUpperCase()} / Business`, unit: 'Per Person', sectorType: 'business', nettRate: s.businessNett, fitRate: s.businessFIT, gitRate: s.businessGIT });
    }
    const airlineAgentPricing = s5.agentPricingEnabled
      ? (s5.agentPricing ?? []).filter(a => a.agent.trim()).map(({ id: _, ...r }) => r)
      : undefined;
    productsPayload = {
      mealExtraServices: airlineRows.length ? airlineRows : undefined,
      additionalProducts: s4Airline.additionalProducts.filter(p => p.name.trim()).map(({ id: _, ...r }) => r).length
        ? s4Airline.additionalProducts.filter(p => p.name.trim()).map(({ id: _, ...r }) => r) : undefined,
      agentPricing: airlineAgentPricing?.length ? airlineAgentPricing : undefined,
    };
  } else {
    const roomTypeRates = s4Hotel.roomTypes
      .filter(r => r.roomTypeName.trim() && r.seasons.some(s => Object.values(s.nettPayable).some(v => Number(v) > 0)))
      .map(r => {
        const seasons = r.seasons
          .filter(s => Object.values(s.nettPayable).some(v => Number(v) > 0))
          .map(s => ({ id: s.id, name: s.name, dateFrom: s.dateFrom, dateTo: s.dateTo, nettPayable: s.nettPayable, fit: s.fit, git: s.git, tiers: s.tiers }));
        const firstSeason = seasons[0] ?? r.seasons[0];
        return { roomTypeName: r.roomTypeName.trim(), description: r.description || undefined, nettPayable: firstSeason?.nettPayable ?? {}, fit: firstSeason?.fit ?? {}, git: firstSeason?.git ?? {}, seasons };
      });
    const mealExtraServices = s4Hotel.mealServices
      .filter(m => m.name.trim() && !isRoomInclusionMeal(m.name) && (m.nettRate > 0 || m.fitRate > 0 || m.gitRate > 0))
      .map(m => ({ name: m.name.trim(), emoji: m.emoji, unit: m.unit, nettRate: m.nettRate, fitRate: m.fitRate, gitRate: m.gitRate, mandatory: m.mandatory }));
    const serializedPackages = s4Hotel.packages.filter(p => p.name.trim() && p.days.length > 0)
      .map(p => ({ name: p.name.trim(), unit: '__package__', currency: 'MULTI', fitRate: 0, gitRate: 0, duration: p.duration || '', description: p.description || '', inclusions: p.inclusions ?? [], pricing: p.pricing.map(({ id: _, ...r }) => r), days: p.days }));
    const agentPricing = s4Hotel.agentPricingEnabled
      ? s4Hotel.agentPricing.filter(a => a.agent.trim()).map(({ id: _, ...r }) => r) : undefined;
    productsPayload = {
      roomTypeRates: roomTypeRates.length ? roomTypeRates : undefined,
      mealExtraServices: mealExtraServices.length ? mealExtraServices : undefined,
      agentPricing: agentPricing?.length ? agentPricing : undefined,
      additionalProducts: serializedPackages.length ? serializedPackages : undefined,
      hotelRooms: (s2.hotelRooms ?? []).filter(r => r.name.trim()).map(({ id: _, ...r }) => r),
    };
  }

  const cancellationPolicy = s5.cancellationPolicies
    .filter(t => t.chargeValue > 0)
    .map(({ id: _, chargeValue, ...r }) => ({ daysBeforeArrival: r.daysBeforeArrival, chargeType: r.chargeType, note: r.note, chargePct: chargeValue }));
  const childPricing = s5.childPolicies
    .filter(b => b.ageTo > b.ageFrom || b.fitValue > 0 || b.gitValue > 0)
    .map(({ id: _, fitValue, gitValue, ...r }) => ({ ...r, fitPct: fitValue, gitPct: gitValue }));

  // Vehicle details — only sent for transport
  const vehiclePayload = isTransport && s6 ? {
    vehicleNumber:         s6.vehicleNumber    || undefined,
    vehicleTypeId:         s6.vehicleTypeId    || undefined,
    vehicleTypeName:       s6.vehicleTypeName  || undefined,
    roadCaptainId:         s6.roadCaptainId    || undefined,
    roadCaptainName:       s6.roadCaptainName  || undefined,
    vehicleConsultantId:   s6.vehicleConsultantId   || undefined,
    vehicleConsultantName: s6.vehicleConsultantName || undefined,
  } : {};

  return {
    status: 'active' as const,
    categoryId: catId,
    partnerGroupId: strOrUndef(partnerGrpId),
    partnerGroupName: grp?.name || undefined,
    name: s2.name.trim(),
    businessName: strOrUndef(s2.businessName),
    description: strOrUndef(s2.description),
    contactPerson: strOrUndef(s2.contactPerson),
    position: strOrUndef(s2.position),
    phone: strOrUndef(s2.phone),
    whatsapp: strOrUndef(s2.whatsapp),
    email: strOrUndef(s2.email),
    salesEmail: strOrUndef(s2.salesEmail),
    city: strOrUndef(s2.city),
    address: strOrUndef(s2.address),
    starRating: s2.starRating || undefined,
    vatPan: strOrUndef(s3.vatPan),
    tdsApplicable: s3.tdsApplicable,
    tdsRateOverride: s3.tdsApplicable ? effectiveTds : undefined,
    bankName: strOrUndef(s3.bankName),
    accountNumber: strOrUndef(s3.accountNumber),
    contractStart: strOrUndef(s3.contractStart),
    contractEnd: strOrUndef(s3.contractEnd),
    currency: strOrUndef(s3.currency),
    internalRating: s3.internalRating || undefined,
    ...productsPayload,
    checkInTime:  isTransport || isAirline ? undefined : strOrUndef(s2.checkInTime),
    checkOutTime: isTransport || isAirline ? undefined : strOrUndef(s2.checkOutTime),
    cancellationPolicy: cancellationPolicy.length ? cancellationPolicy : undefined,
    childPricing: childPricing.length ? childPricing : undefined,
    paymentConditions: (s5.paymentConditions ?? []).length
      ? s5.paymentConditions.map(({ id: _, ...r }) => r)
      : undefined,
    selectedInventoryVendorId: isTransport
      ? (selectedInventoryVendorIds && selectedInventoryVendorIds.length > 0 ? JSON.stringify(selectedInventoryVendorIds) : null)
      : (selectedInventoryVendorIds?.[0] ?? null),
    // Docs — insurance is always included for all vendors
    docPanVat:          s5.docs.docPanVat          || undefined,
    docCompanyReg:      s5.docs.docCompanyReg      || undefined,
    docTaxClearance:    s5.docs.docTaxClearance    || undefined,
    docMasterAgreement: s5.docs.docMasterAgreement || undefined,
    docBusinessLicense: s5.docs.docBusinessLicense || undefined,
    docInsurance:       s5.docs.docInsurance       || undefined,
    ...vehiclePayload,
  };
}

// re-exported icon used in Step2
import { Trash2 } from 'lucide-react';