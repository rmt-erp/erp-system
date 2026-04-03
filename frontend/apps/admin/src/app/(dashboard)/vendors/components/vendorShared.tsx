'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import {
  Check, ChevronRight, Plus, X,
  Building2, FileText, Package, ShieldCheck, Trash2,
  Info, Utensils, BedDouble, CalendarRange,
  BadgePercent, Users, Ban, Truck, Hotel, ChevronDown,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { VendorCategory } from '../../../types/vendor';

// ── Types ──────────────────────────────────────────────────────────────────────
export interface RoomTypeInventory { id: string; name: string; isActive: boolean; }
export interface HotelRoomInventory { id: string; name: string; quantity: number | null; }
export interface PartnerGroup {
  id: string; name: string; color: string; description: string;
  baseCommPct: number; fitMargin: number; gitMargin: number; commissionMargin: number; code: string;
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
export interface S5 { childPolicies: ChildBracket[]; cancellationPolicies: CancellationTier[]; docs: Partial<Record<DocKey, string>>; }
export interface DetectedInclusion { label: string; code: string; meals: string[]; color: string; }

// ── Constants ──────────────────────────────────────────────────────────────────
export const STEPS = [
  { id: 1, label: 'Classification', icon: Building2 },
  { id: 2, label: 'Basic Details',  icon: FileText },
  { id: 3, label: 'Financial',      icon: BadgePercent },
  { id: 4, label: 'Products & Rates', icon: Package },
  { id: 5, label: 'Policies',       icon: ShieldCheck },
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

export const COMPLIANCE_DOCS = [
  { key: 'docPanVat',          label: 'PAN / VAT Registration',   icon: '📄' },
  { key: 'docCompanyReg',      label: 'Company Registration',      icon: '🏢' },
  { key: 'docTaxClearance',    label: 'Tax Clearance Certificate', icon: '✅' },
  { key: 'docMasterAgreement', label: 'Signed Master Agreement',   icon: '📝' },
  { key: 'docBusinessLicense', label: 'Business License',          icon: '🪪' },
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

/** All inclusion codes — meals auto-included in room rate, should NOT appear in extra meals table */
export const INCLUSION_CODES = new Set(INCLUSION_MAP.map(e => e.code));
/** All inclusion labels — same purpose */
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
};
export const EMPTY_S3: S3 = {
  vatPan: '', tdsApplicable: false, tdsRateOverride: 0, tdsFromPolicy: 0,
  bankName: '', accountNumber: '', contractStart: '', contractEnd: '', currency: 'NPR', internalRating: 0,
};
export const EMPTY_S4_HOTEL: S4Hotel = {
  roomTypes: [], mealServices: [], packages: [], agentPricingEnabled: false, agentPricing: [],
};
export const EMPTY_S4_TRANSPORT: S4Transport = { vehicleRates: {}, additionalProducts: [] };
export const EMPTY_S5: S5 = { childPolicies: [], cancellationPolicies: [], docs: {} };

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

/**
 * Returns true if this meal service name matches a room-inclusion code/label
 * (BB, HB, FB, etc.) — those are auto-included in room rates and should NOT
 * appear in the extra meals/services table.
 */
export function isRoomInclusionMeal(name: string): boolean {
  const upper = name.trim().toUpperCase();
  if (INCLUSION_CODES.has(upper)) return true;
  if (INCLUSION_LABELS.has(name.trim())) return true;
  // Check each inclusion map entry
  for (const entry of INCLUSION_MAP) {
    if (entry.keywords.some(kw => kw === upper)) return true;
    if (entry.label === name.trim()) return true;
  }
  return false;
}

// ── Currency conversion hook ──────────────────────────────────────────────────
/**
 * Fetches live exchange rates from exchangerate-api.
 * Returns a map like { EUR: 0.0083, GBP: 0.0071, INR: 0.60 } (rate per 1 NPR).
 * If currency is NPR, uses the usdRate from the backend.
 * For non-NPR currencies, fetches live from open.er-api.com (free, no key required).
 */
export function useCurrencyConverter(currency: string, nprUsdRate: number | null) {
  const [rateToUsd, setRateToUsd] = useState<number | null>(null);
  const [rateFromUsd, setRateFromUsd] = useState<number | null>(null);

  useEffect(() => {
    if (currency === 'NPR') {
      // NPR → USD: use the backend rate
      if (nprUsdRate && nprUsdRate > 0) {
        setRateToUsd(1 / nprUsdRate);   // 1 NPR = X USD
        setRateFromUsd(nprUsdRate);       // 1 USD = X NPR (unused here but kept for symmetry)
      }
      return;
    }
    if (currency === 'USD') {
      setRateToUsd(1);
      setRateFromUsd(1);
      return;
    }
    // For EUR, GBP, INR etc — fetch live rate against USD
    const controller = new AbortController();
    fetch(`https://open.er-api.com/v6/latest/USD`, { signal: controller.signal })
      .then(r => r.json())
      .then(data => {
        if (data?.rates?.[currency]) {
          const usdToCurr = data.rates[currency]; // how many units of currency per 1 USD
          setRateToUsd(1 / usdToCurr);           // 1 unit of currency → USD
          setRateFromUsd(usdToCurr);               // 1 USD → units of currency
        }
      })
      .catch(() => {}); // silently fail
    return () => controller.abort();
  }, [currency, nprUsdRate]);

  /**
   * Convert an amount in `currency` to USD.
   * e.g. EUR 100 → $108
   */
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

// ── PriceDisplay — shows USD on top, selected currency below ─────────────────
/**
 * FIT/GIT cell value display.
 * - If currency is NOT USD: shows USD equivalent on top (smaller), local currency below (bold).
 * - If currency IS USD: shows only USD (bold).
 * - If currency is NPR: shows NPR bold on top, USD equivalent below (as before).
 *
 * Wait — re-reading the requirement: "bring USD above and selected currency down"
 * So for ALL currencies, USD goes on top, selected currency below.
 * For USD only one line.
 */
export function PriceCell({
  amount, currency, toUsd, colorCls, borderCls, bgCls,
}: {
  amount: number;
  currency: string;
  toUsd: (v: number) => number | null;
  colorCls: string;
  borderCls: string;
  bgCls: string;
}) {
  if (!amount) {
    return (
      <div className="w-full rounded-lg px-2.5 py-1.5 text-center bg-stone-50 text-stone-300 border border-stone-100">
        —
      </div>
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
            <div className="text-sm font-bold">
              $ {Math.ceil(usdAmt).toLocaleString('en-US')}
            </div>
          )}
          <div className="text-xs font-semibold opacity-70 mb-0.5">{sym} {amount.toLocaleString()}</div>
        </>
      )}
    </div>
  );
}

// ── TierComboInput — typeable + dropdown for adding a tier ────────────────────
/**
 * Replaces the old TierAddDropdown. Now the user can:
 *  - Type a custom tier name
 *  - See matching suggestions from availableTiers
 *  - Press Enter or click a suggestion to add
 * The popover is rendered in a portal-free but z-index-safe way using
 * position:fixed on the dropdown so it's never clipped by overflow:hidden ancestors.
 */
function TierComboInput({
  availableTiers,
  activeTiers,
  onAdd,
}: {
  availableTiers: string[];
  activeTiers: string[];
  onAdd: (tier: string) => void;
}) {
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});

  // All tiers not yet active
  const remaining = availableTiers.filter(t => !activeTiers.includes(t));

  // Filtered suggestions: show remaining tiers matching the typed value
  const suggestions = value.trim()
    ? remaining.filter(t => t.toLowerCase().includes(value.toLowerCase()))
    : remaining;

  const positionDropdown = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setDropdownStyle({
      position: 'fixed',
      top: rect.bottom + 4,
      left: rect.left,
      minWidth: rect.width,
      zIndex: 9999,
    });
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

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-1">
        <div className="relative flex items-center">
          <Plus className="absolute left-2.5 w-3 h-3 text-stone-400 pointer-events-none" />
          <input
            ref={inputRef}
            value={value}
            onChange={e => { setValue(e.target.value); setOpen(true); positionDropdown(); }}
            onFocus={() => { setOpen(true); positionDropdown(); }}
            onKeyDown={handleKeyDown}
            placeholder="Add tier…"
            className="pl-7 pr-2.5 py-1.5 text-[11px] font-semibold border border-dashed border-stone-300 hover:border-slate-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-200 focus:border-slate-400 bg-white text-stone-700 placeholder-stone-400 transition-all w-32"
          />
        </div>
        {value.trim() && (
          <button
            type="button"
            onMouseDown={() => handleAdd()}
            className="text-[10px] font-bold px-2 py-1.5 bg-slate-900 text-white rounded-lg hover:bg-slate-700 transition-colors"
          >
            Add
          </button>
        )}
      </div>

      {/* Portal-style fixed dropdown */}
      {open && suggestions.length > 0 && (
        <div
          style={dropdownStyle}
          className="bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden"
        >
          <div className="px-3 py-1.5 border-b border-stone-100">
            <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400">Room types from inventory</p>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {suggestions.map(tier => (
              <button
                key={tier}
                type="button"
                onMouseDown={() => handleAdd(tier)}
                className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-sm hover:bg-slate-50 text-stone-700 font-medium transition-colors"
              >
                <BedDouble className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                {tier}
              </button>
            ))}
          </div>
          {value.trim() && !suggestions.find(s => s.toLowerCase() === value.toLowerCase()) && (
            <button
              type="button"
              onMouseDown={() => handleAdd(value.trim())}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-sm hover:bg-emerald-50 text-emerald-700 font-medium border-t border-stone-100 transition-colors"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              Add "{value.trim()}" as custom tier
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ── PricingTable — dynamic tiers with add/remove ───────────────────────────────
export function PricingTable({
  season, fitMargin, gitMargin, onNettChange,
  availableTiers, onAddTier, onRemoveTier,
  toUsd, currency,
}: {
  season: SeasonBlock;
  fitMargin: number;
  gitMargin: number;
  onNettChange: (col: string, v: number) => void;
  availableTiers: string[];
  onAddTier: (tier: string) => void;
  onRemoveTier: (tier: string) => void;
  toUsd: (v: number) => number | null;
  currency: string;
}) {
  const sym = getCurrSymbol(currency);
  const activeTiers = season.tiers ?? [];

  return (
    <div className="border border-stone-200 rounded-xl overflow-visible">
      {activeTiers.length === 0 ? (
        <div className="px-4 py-6 text-center">
          <BedDouble className="w-6 h-6 text-stone-300 mx-auto mb-2" />
          <p className="text-xs text-stone-400 mb-3">No room type tiers added for this season.</p>
          <TierComboInput
            availableTiers={availableTiers}
            activeTiers={activeTiers}
            onAdd={onAddTier}
          />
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
                      <input
                        type="number" min={0} value={nett || ''} placeholder="0"
                        onChange={e => onNettChange(col, parseFloat(e.target.value) || 0)}
                        className="w-full border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white transition-all"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <PriceCell
                        amount={fit} currency={currency} toUsd={toUsd}
                        colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <PriceCell
                        amount={git} currency={currency} toUsd={toUsd}
                        colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50"
                      />
                    </td>
                    <td className="pr-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => onRemoveTier(col)}
                        className="p-1 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                        title="Remove this tier"
                      >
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
              <TierComboInput
                availableTiers={availableTiers}
                activeTiers={activeTiers}
                onAdd={onAddTier}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── STEP 1 ────────────────────────────────────────────────────────────────────
export function Step1({
  categories, catId, onCatSelect, partnerGroups, partnerGrpId, onGroupSelect,
}: {
  categories: VendorCategory[]; catId: string; onCatSelect: (id: string) => void;
  partnerGroups: PartnerGroup[]; partnerGrpId: string; onGroupSelect: (id: string) => void;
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

      {partnerGroups.length > 0 && (
        <Sec title="Assign Partner Group" subtitle="Groups define FIT & GIT margin structures for this vendor" icon={<Users className="w-4 h-4" />}>
          <div className="space-y-2.5">
            {partnerGroups.map(g => {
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
                      ))}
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
              ref={(el) => {
                if (!el) return;
                el.style.height = "auto";
                el.style.height = el.scrollHeight + "px";
              }}
              className={cn(inputCls, "resize-none overflow-hidden")}
              value={data.description}
              placeholder="Brief overview — services offered, specialties, location details…"
              onChange={(e) => {
                const el = e.target;

                // auto resize
                el.style.height = "auto";
                el.style.height = el.scrollHeight + "px";

                // update state
                onChange("description", el.value);
              }}
            />
          </Field>
        </div>
      </Sec>

      {isHotel && (
        <Sec title="Hotel Inventory" subtitle="Define room types available at this property. These will be auto-added to Products & Rates." icon={<Hotel className="w-4 h-4" />}>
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
              <p className="text-xs text-stone-400">No rooms added yet. Add room types available at this property.</p>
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
          <Field label="WhatsApp Number" hint="Auto-filled from phone number. Edit to override.">
            <div className="relative">
              <input className={inputCls} type="tel" value={data.whatsapp} placeholder="+977-98-XXXXXXXX"
                onChange={e => onChange('whatsapp', e.target.value)} />
              {data.whatsapp && data.whatsapp === data.phone && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                  Auto
                </span>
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
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                          Override
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-stone-400 mt-1.5">
                      Effective rate: <strong className="text-stone-600">
                        {data.tdsRateOverride > 0 ? data.tdsRateOverride : data.tdsFromPolicy || '—'}%
                      </strong>
                    </p>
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

// ── STEP 4: Hotel ──────────────────────────────────────────────────────────────
export function Step4Hotel({
  data, onChange, inventoryRoomTypes, hotelRooms, fitMargin, gitMargin, usdRate, currency,
  inventoryUnits = [], mealPlanCodes = [],
}: {
  data: S4Hotel; onChange: (k: keyof S4Hotel, v: any) => void;
  inventoryRoomTypes: RoomTypeInventory[]; hotelRooms?: HotelRoomInventory[];
  fitMargin: number; gitMargin: number; usdRate: number | null; currency: string;
  inventoryUnits?: string[];
  mealPlanCodes?: { code: string; name: string; items?: string[] }[];
}) {
  const [expandedRoom, setExpandedRoom] = useState<string | null>(null);
  const [customMealName, setCustomMealName] = useState('');
  const sym = getCurrSymbol(currency);

  // ── Currency conversion ────────────────────────────────────────────────────
  const { toUsd } = useCurrencyConverter(currency, usdRate);
  const isUsd = currency === 'USD';

  // ── Dynamic unit options: fall back to hardcoded defaults if none from API ─
  const unitOptions = inventoryUnits.length > 0
    ? inventoryUnits
    : ['Per Person', 'Per Room', 'Per Transfer', 'Flat'];

  // ── Meal plan lookup by code embedded in a room-type name ─────────────────
  // e.g. "Deluxe GP" → finds meal plan with code "GP" → attaches its items
  const detectMealPlanFromInventory = (name: string): DetectedInclusion[] => {
    const upper = name.trim().toUpperCase();
    const found: DetectedInclusion[] = [];
    // Check each inventory meal plan code against the room name
    for (const plan of mealPlanCodes) {
      const code = plan.code.toUpperCase();
      // Match the code as a word boundary within the name (not part of a longer word)
      const re = new RegExp(`(?<![A-Z])${code}(?![A-Z])`, 'i');
      if (re.test(upper)) {
        // Map meal plan items to a DetectedInclusion (use inventory items if present, else code label)
        const meals = Array.isArray(plan.items) && plan.items.length > 0
          ? plan.items
          : [plan.name];
        // Pick a colour not already used
        const colorPalette = ['emerald', 'teal', 'cyan', 'sky', 'indigo', 'purple', 'fuchsia'];
        const color = colorPalette[found.length % colorPalette.length];
        found.push({ label: plan.name, code: plan.code, meals, color });
      }
    }
    return found;
  };

  // ── Combined detection: built-in INCLUSION_MAP + live inventory meal plans ─
  const detectAllInclusions = (name: string): DetectedInclusion[] => {
    const builtin = detectInclusions(name);
    const builtinCodes = new Set(builtin.map(d => d.code.toUpperCase()));
    const fromInventory = detectMealPlanFromInventory(name).filter(
      d => !builtinCodes.has(d.code.toUpperCase())
    );
    return [...builtin, ...fromInventory];
  };

  // ── Derive the full list of available tier names ────────────────────────────
  // Priority: rooms from Step 2 hotel inventory, then system inventory room types
  const allAvailableTiers: string[] = Array.from(new Set([
    // ...(hotelRooms ?? []).map(r => r.name).filter(Boolean),
    ...inventoryRoomTypes.map(r => r.name),
  ]));

  // ── Auto-sync: when hotelRooms (Step 2) change, add/remove RoomTypeEntries ──
  useEffect(() => {
    const validRooms = (hotelRooms ?? []).filter(r => r.name.trim());
    if (validRooms.length === 0) return;

    const currentNames = new Set(data.roomTypes.map(r => r.roomTypeName));
    const incoming = validRooms.map(r => r.name.trim());
    const incomingSet = new Set(incoming);

    const toAdd = incoming.filter(name => !currentNames.has(name));
    const toRemove = data.roomTypes
      .filter(r => !incomingSet.has(r.roomTypeName) && validRooms.some(() => true))
      .map(r => r.roomTypeName);

    if (toAdd.length === 0 && toRemove.length === 0) return;

    const makeDefaultSeason = (): SeasonBlock => ({
      id: uid(), name: 'Default Season', dateFrom: '', dateTo: '',
      nettPayable: {}, fit: {}, git: {}, tiers: [],
    });

    let updated = [...data.roomTypes];
    if (toRemove.length > 0) {
      const toRemoveSet = new Set(toRemove);
      updated = updated.filter(r => !toRemoveSet.has(r.roomTypeName));
    }
    for (const name of toAdd) {
      const detections = detectAllInclusions(name);
      updated.push({
        id: uid(), roomTypeName: name, isCustom: false,
        description: '', seasons: [makeDefaultSeason()], detectedInclusions: detections,
      });
    }

    onChange('roomTypes', updated);
    if (toAdd.length > 0) {
      const newEntry = updated.find(r => toAdd.includes(r.roomTypeName));
      if (newEntry) setExpandedRoom(newEntry.id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotelRooms]);

  const makeDefaultSeason = (): SeasonBlock => ({
    id: uid(), name: 'Default Season', dateFrom: '', dateTo: '',
    nettPayable: {}, fit: {}, git: {}, tiers: [],
  });

  const updateRoomName = (id: string, name: string) => {
    onChange('roomTypes', data.roomTypes.map(r =>
      r.id === id ? { ...r, roomTypeName: name, detectedInclusions: detectAllInclusions(name) } : r));
  };
  const removeRoom = (id: string) => onChange('roomTypes', data.roomTypes.filter(r => r.id !== id));
  const addSeason = (roomId: string) => {
    onChange('roomTypes', data.roomTypes.map(r =>
      r.id === roomId ? { ...r, seasons: [...r.seasons, makeDefaultSeason()] } : r));
  };
  const removeSeason = (roomId: string, seasonId: string) => {
    onChange('roomTypes', data.roomTypes.map(r =>
      r.id === roomId ? { ...r, seasons: r.seasons.filter(s => s.id !== seasonId) } : r));
  };
  const updateSeason = (roomId: string, seasonId: string, patch: Partial<SeasonBlock>) => {
    onChange('roomTypes', data.roomTypes.map(r =>
      r.id === roomId ? { ...r, seasons: r.seasons.map(s => s.id === seasonId ? { ...s, ...patch } : s) } : r));
  };
  const setNett = (roomId: string, seasonId: string, col: string, v: number) => {
    const entry = data.roomTypes.find(r => r.id === roomId);
    const season = entry?.seasons.find(s => s.id === seasonId);
    if (!season) return;
    const newNett = { ...season.nettPayable, [col]: v };
    const newFit = Object.fromEntries(Object.entries(newNett).map(([k, n]) => [k, calcFIT(n, fitMargin)]));
    const newGit = Object.fromEntries(Object.entries(newNett).map(([k, n]) => [k, calcGIT(n, gitMargin)]));
    updateSeason(roomId, seasonId, { nettPayable: newNett, fit: newFit, git: newGit });
  };

  const addTier = (roomId: string, seasonId: string, tier: string) => {
    const entry = data.roomTypes.find(r => r.id === roomId);
    const season = entry?.seasons.find(s => s.id === seasonId);
    if (!season) return;
    const current = season.tiers ?? [];
    if (current.includes(tier)) return;
    updateSeason(roomId, seasonId, { tiers: [...current, tier] });
  };

  const removeTier = (roomId: string, seasonId: string, tier: string) => {
    const entry = data.roomTypes.find(r => r.id === roomId);
    const season = entry?.seasons.find(s => s.id === seasonId);
    if (!season) return;
    const newTiers = (season.tiers ?? []).filter(t => t !== tier);
    const newNett = { ...season.nettPayable }; delete newNett[tier];
    const newFit  = { ...season.fit };         delete newFit[tier];
    const newGit  = { ...season.git };         delete newGit[tier];
    updateSeason(roomId, seasonId, { tiers: newTiers, nettPayable: newNett, fit: newFit, git: newGit });
  };

  const addCustomMeal = () => {
    if (!customMealName.trim()) return;
    const rawName = customMealName.trim();

    // Block auto-inclusion codes/labels — these are room-included and don't need extra pricing
    if (isRoomInclusionMeal(rawName)) {
      alert(`"${rawName}" is a room meal inclusion (e.g. BB, HB, FB) — it's auto-included in room rates and doesn't need separate meal pricing.`);
      setCustomMealName('');
      return;
    }

    const resolvedName = resolveInclusionLabel(rawName);
    const tmpl = MEAL_TEMPLATES.find(t => t.label === resolvedName);
    const svc: MealService = {
      id: uid(), name: resolvedName, emoji: tmpl?.emoji ?? '🍴',
      unit: tmpl?.unit ?? 'Per Person', nettRate: 0, fitRate: 0, gitRate: 0,
      mandatory: false, isCustom: true,
    };
    onChange('mealServices', [...data.mealServices, svc]);
    setCustomMealName('');
  };

  const updateMeal = (id: string, patch: Partial<MealService>) => {
    onChange('mealServices', data.mealServices.map(m => m.id === id ? { ...m, ...patch } : m));
  };
  const updateMealNett = (id: string, v: number) => {
    updateMeal(id, { nettRate: v, fitRate: calcFIT(v, fitMargin), gitRate: calcGIT(v, gitMargin) });
  };
  const removeMeal = (id: string) => onChange('mealServices', data.mealServices.filter(m => m.id !== id));

  // Filter out auto-inclusion meals from the display (they shouldn't be in this table)
  const displayMeals = data.mealServices.filter(m => !isRoomInclusionMeal(m.name));

  return (
    <div className="space-y-5">
      {/* Room Types */}
      <Sec
        title="Room Types & Seasonal Rates"
        subtitle={
          hotelRooms && hotelRooms.filter(r => r.name.trim()).length > 0
            ? "Room types are auto-populated from your Hotel Inventory (Step 2). Add seasons and rates below."
            : "No rooms found in Hotel Inventory (Step 2). Add rooms there first — they'll appear here automatically."
        }
        icon={<BedDouble className="w-4 h-4" />}
      >
        {(!hotelRooms || hotelRooms.filter(r => r.name.trim()).length === 0) && (
          <div className="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-amber-800">No rooms defined in Hotel Inventory</p>
              <p className="text-xs text-amber-700 mt-0.5">
                Go back to <strong>Step 2 → Hotel Inventory</strong> and add room types. They will auto-appear here once saved.
              </p>
            </div>
          </div>
        )}

        {data.roomTypes.length === 0 && hotelRooms && hotelRooms.filter(r => r.name.trim()).length > 0 && (
          <div className="text-center py-10 border-2 border-dashed border-stone-200 rounded-xl mb-4">
            <BedDouble className="w-8 h-8 text-stone-300 mx-auto mb-2" />
            <p className="text-sm text-stone-400">Syncing rooms from inventory…</p>
          </div>
        )}

        <div className="space-y-3">
          {data.roomTypes.map(room => {
            const isOpen = expandedRoom === room.id;
            return (
              <div key={room.id} className="border border-stone-200 rounded-2xl overflow-visible shadow-sm">
                {/* Room header */}
                <div
                  className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-slate-50 to-white cursor-pointer select-none rounded-2xl"
                  onClick={() => setExpandedRoom(isOpen ? null : room.id)}
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-base">🛏️</div>
                  <div className="flex-1 min-w-0" onClick={e => e.stopPropagation()}>
                    <input
                      value={room.roomTypeName}
                      onChange={e => updateRoomName(room.id, e.target.value)}
                      className="w-full bg-transparent border-0 text-sm font-semibold text-stone-800 focus:outline-none focus:ring-0 placeholder-stone-300"
                      placeholder="Room type name…"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                    {room.detectedInclusions.map(det => (
                      <span key={det.code} className={cn(
                        'text-[9px] font-bold px-1.5 py-0.5 rounded-md border uppercase tracking-wider',
                        INCLUSION_BADGE_CLASSES[det.color] ?? 'bg-stone-100 text-stone-600 border-stone-300'
                      )}>
                        {det.code}
                      </span>
                    ))}
                    <span className="text-[10px] text-stone-400">{room.seasons.length} season{room.seasons.length !== 1 ? 's' : ''}</span>
                    <ChevronRight className={cn('w-4 h-4 text-stone-400 transition-transform duration-200', isOpen && 'rotate-90')} />
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); removeRoom(room.id); }}
                      className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Inclusions info bar */}
                {isOpen && room.detectedInclusions.length > 0 && (
                  <div className="px-4 py-3 bg-emerald-50/60 border-b border-emerald-100">
                    <div className="flex items-start gap-2">
                      <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="space-y-1.5">
                        <p className="text-xs text-emerald-700 font-semibold">Auto-detected meal inclusions (included in room rate — no separate meal pricing needed):</p>
                        <div className="flex flex-wrap gap-2">
                          {room.detectedInclusions.map(det => (
                            <div key={det.code} className={cn(
                              'flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg border font-medium',
                              INCLUSION_BADGE_CLASSES[det.color] ?? 'bg-stone-100 text-stone-600 border-stone-300'
                            )}>
                              <span className="font-bold">{det.code}</span>
                              <span className="opacity-50">·</span>
                              <span>{det.label}</span>
                              {det.meals.length > 0
                                ? <span className="opacity-60 text-[10px]">→ {det.meals.join(' + ')}</span>
                                : <span className="opacity-60 text-[10px]">→ No meals</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Expanded body */}
                {isOpen && (
                  <div className="px-4 py-4 space-y-4 bg-white rounded-b-2xl">
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 mb-1.5 block">Room Description</label>
                      <textarea
                        rows={2}
                        ref={el => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
                        value={room.description}
                        onChange={e => {
                          const el = e.target; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px';
                          onChange('roomTypes', data.roomTypes.map(r => r.id === room.id ? { ...r, description: el.value } : r));
                        }}
                        placeholder="Describe this room type — size, view, amenities…"
                        className="w-full border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white resize-none overflow-hidden text-stone-700 placeholder-stone-300"
                      />
                    </div>

                    {/* Seasons */}
                    {room.seasons.map(season => (
                      <div key={season.id} className="border border-stone-100 rounded-xl overflow-visible">
                        {/* Season header */}
                        <div className="flex items-center gap-3 px-4 py-3 bg-stone-50/70 border-b border-stone-100">
                          <CalendarRange className="w-4 h-4 text-stone-400 shrink-0" />
                          <input
                            value={season.name}
                            onChange={e => updateSeason(room.id, season.id, { name: e.target.value })}
                            className="flex-1 bg-transparent border-0 text-xs font-semibold text-stone-700 focus:outline-none placeholder-stone-400"
                            placeholder="Season name…"
                          />
                          <div className="flex items-center gap-2 shrink-0">
                            <input type="date" value={season.dateFrom}
                              onChange={e => updateSeason(room.id, season.id, { dateFrom: e.target.value })}
                              className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                            <span className="text-stone-300 text-xs">→</span>
                            <input type="date" value={season.dateTo}
                              onChange={e => updateSeason(room.id, season.id, { dateTo: e.target.value })}
                              className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                            {room.seasons.length > 1 && (
                              <button type="button" onClick={() => removeSeason(room.id, season.id)}
                                className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Pricing table with dynamic tiers */}
                        <div className="p-3">
                          <PricingTable
                            season={season}
                            fitMargin={fitMargin}
                            gitMargin={gitMargin}
                            onNettChange={(col, v) => setNett(room.id, season.id, col, v)}
                            availableTiers={allAvailableTiers}
                            onAddTier={tier => addTier(room.id, season.id, tier)}
                            onRemoveTier={tier => removeTier(room.id, season.id, tier)}
                            toUsd={toUsd}
                            currency={currency}
                          />
                        </div>
                      </div>
                    ))}

                    <button type="button" onClick={() => addSeason(room.id)}
                      className="w-full border-2 border-dashed border-stone-200 rounded-xl py-3 text-xs text-stone-500 hover:border-slate-400 hover:text-slate-700 transition-colors flex items-center justify-center gap-1.5 font-medium">
                      <Plus className="w-3.5 h-3.5" /> Add Season
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Sec>

      {/* Meals & Extra Services */}
      <Sec
        title="Meals & Extra Services"
        subtitle="Add extra chargeable services (e.g. airport transfers, spa, guided tours). Room meal inclusions (BB, HB, FB…) are auto-included in room rates — no separate pricing needed here."
        icon={<Utensils className="w-4 h-4" />}
      >
        <div className="mb-4 p-4 bg-stone-50 rounded-xl border border-stone-200">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Add Extra Service</p>
          <p className="text-[10px] text-stone-400 mb-2">
            Enter services like "Airport Pick-up", "Guided Tour", "Gala Dinner", etc.
            <span className="ml-1 text-amber-600 font-semibold">Room meal plans (BB, HB, FB, AI…) are excluded here — they're priced in room rates.</span>
          </p>
          <div className="flex gap-2">
            <input value={customMealName} onChange={e => setCustomMealName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomMeal(); } }}
              placeholder="e.g. Airport Pick-up, Gala Dinner, Guided Tour…"
              className="flex-1 border border-stone-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" />
            <button type="button" onClick={addCustomMeal}
              className="px-4 py-2 text-sm bg-slate-900 text-white rounded-xl hover:bg-slate-700 transition-colors font-medium">
              + Add
            </button>
          </div>
        </div>

        {displayMeals.length > 0 ? (
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200">
                  <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-wider text-stone-500 uppercase pl-4">Service</th>
                  <th className="text-center px-2 py-2.5 text-[10px] font-bold tracking-wider text-stone-500 uppercase">Unit</th>
                  <th className="text-center px-2 py-2.5 text-[10px] font-bold tracking-wider text-stone-600 uppercase">Net ({currency})</th>
                  <th className="text-center px-2 py-2.5 text-[10px] font-bold tracking-wider text-amber-600 uppercase">FIT</th>
                  <th className="text-center px-2 py-2.5 text-[10px] font-bold tracking-wider text-blue-600 uppercase">GIT</th>
                  <th className="text-center px-2 py-2.5 text-[10px] font-bold tracking-wider text-stone-500 uppercase">Mand.</th>
                  <th className="px-2" />
                </tr>
              </thead>
              <tbody>
                {displayMeals.map((svc, idx) => (
                  <tr key={svc.id} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                    <td className="pl-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{svc.emoji}</span>
                        <input value={svc.name} onChange={e => updateMeal(svc.id, { name: e.target.value })}
                          className="w-28 border border-stone-200 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <select value={svc.unit} onChange={e => updateMeal(svc.id, { unit: e.target.value })}
                        className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none w-28">
                        {unitOptions.map(u => <option key={u}>{u}</option>)}
                        {/* Show the current value even if not in the list (e.g. legacy data) */}
                        {!unitOptions.includes(svc.unit) && svc.unit && (
                          <option key={svc.unit}>{svc.unit}</option>
                        )}
                      </select>
                    </td>
                    <td className="px-2 py-2.5">
                      <input type="number" min={0} value={svc.nettRate || ''} placeholder="0"
                        onChange={e => updateMealNett(svc.id, parseFloat(e.target.value) || 0)}
                        className="w-20 border border-stone-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                    </td>
                    <td className="px-2 py-2.5">
                      <PriceCell
                        amount={svc.fitRate} currency={currency} toUsd={toUsd}
                        colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50"
                      />
                    </td>
                    <td className="px-2 py-2.5">
                      <PriceCell
                        amount={svc.gitRate} currency={currency} toUsd={toUsd}
                        colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input type="checkbox" checked={svc.mandatory}
                        onChange={e => updateMeal(svc.id, { mandatory: e.target.checked })}
                        className="w-4 h-4 accent-slate-700 cursor-pointer" />
                    </td>
                    <td className="pr-3 py-2.5 text-center">
                      <button type="button" onClick={() => removeMeal(svc.id)}
                        className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl mt-4">
            <Utensils className="w-6 h-6 text-stone-300 mx-auto mb-2" />
            <p className="text-xs text-stone-400">No extra services added yet.</p>
            <p className="text-[10px] text-stone-300 mt-1">Room meal inclusions (BB, HB, FB…) appear in room rates, not here.</p>
          </div>
        )}
      </Sec>

      <PackagesSection packages={data.packages} onChange={updated => onChange('packages', updated)}
        fitMargin={fitMargin} gitMargin={gitMargin} toUsd={toUsd} currency={currency}
        mealPlanCodes={mealPlanCodes} />

      <Sec title="Agent-Specific Pricing" subtitle="Optional markup pricing for specific travel agents" icon={<Users className="w-4 h-4" />}>
        <div className="flex items-center gap-3 mb-4">
          <button type="button" onClick={() => onChange('agentPricingEnabled', !data.agentPricingEnabled)}
            className={cn('relative inline-flex h-6 w-11 rounded-full transition-colors duration-200',
              data.agentPricingEnabled ? 'bg-emerald-500' : 'bg-stone-300')}>
            <span className={cn('inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow transition-transform duration-200',
              data.agentPricingEnabled ? 'translate-x-5' : 'translate-x-0.5')} />
          </button>
          <span className="text-sm text-stone-600 font-medium">{data.agentPricingEnabled ? 'Enabled' : 'Disabled'}</span>
        </div>
        {data.agentPricingEnabled && (
          <div className="space-y-2">
            {data.agentPricing.map(ap => (
              <div key={ap.id} className="flex items-center gap-2">
                <input value={ap.agent}
                  onChange={e => onChange('agentPricing', data.agentPricing.map(a => a.id === ap.id ? { ...a, agent: e.target.value } : a))}
                  placeholder="Agent name" className="flex-1 border border-stone-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                <select value={ap.currency}
                  onChange={e => onChange('agentPricing', data.agentPricing.map(a => a.id === ap.id ? { ...a, currency: e.target.value } : a))}
                  className="border border-stone-200 rounded-xl px-2 py-2 text-sm bg-white focus:outline-none">
                  {['NPR','USD','EUR','GBP'].map(c => <option key={c}>{c}</option>)}
                </select>
                <div className="relative">
                  <input type="number" value={ap.markup || ''} placeholder="Markup %"
                    onChange={e => onChange('agentPricing', data.agentPricing.map(a => a.id === ap.id ? { ...a, markup: parseFloat(e.target.value) || 0 } : a))}
                    className="w-28 border border-stone-200 rounded-xl px-3 py-2 text-sm text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white pr-7" />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs">%</span>
                </div>
                <button type="button" onClick={() => onChange('agentPricing', data.agentPricing.filter(a => a.id !== ap.id))}
                  className="p-2 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button type="button"
              onClick={() => onChange('agentPricing', [...data.agentPricing, { id: uid(), agent: '', currency: 'USD', markup: 0 }])}
              className="text-xs bg-slate-900 text-white px-4 py-2 rounded-xl hover:bg-slate-700 transition-colors font-medium mt-1">
              + Add Agent
            </button>
          </div>
        )}
      </Sec>
    </div>
  );
}

// ── Packages Section ──────────────────────────────────────────────────────────
export function PackagesSection({
  packages, onChange, fitMargin, gitMargin, toUsd, currency, mealPlanCodes = [],
}: {
  packages: VendorPackage[]; onChange: (updated: VendorPackage[]) => void;
  fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null;
  currency: string;
  mealPlanCodes?: { code: string; name: string; items?: string[] }[];
}) {
  const [newPkgName, setNewPkgName] = useState('');
  const [newInclusion, setNewInclusion] = useState<Record<string, string>>({});
  const [expandedPkg, setExpandedPkg] = useState<string | null>(null);
  const [durationOpen, setDurationOpen] = useState<Record<string, boolean>>({});

  // Resolve an inclusion string: check inventory meal plan codes first, then built-in map
  const resolveInclusion = (raw: string): { label: string; meals: string[] } => {
    const upper = raw.trim().toUpperCase();
    // Check inventory meal plan codes
    const plan = mealPlanCodes.find(p => p.code.toUpperCase() === upper);
    if (plan) return { label: plan.name, meals: plan.items ?? [] };
    // Fall back to built-in INCLUSION_MAP
    const builtin = INCLUSION_MAP.find(e => e.keywords.some(kw => kw === upper) || e.code === upper || e.label === raw.trim());
    if (builtin) return { label: builtin.label, meals: builtin.meals };
    return { label: resolveInclusionLabel(raw), meals: [] };
  };

  const generateDays = (duration: string): PackageDay[] => {
    const numDays = parseDurationDays(duration);
    if (numDays < 1) return [{ id: uid(), dayNumber: 1, title: '', activities: [''] }];
    return Array.from({ length: numDays }, (_, i) => ({ id: uid(), dayNumber: i + 1, title: `Day ${i + 1}`, activities: [''] }));
  };

  const addPackage = () => {
    if (!newPkgName.trim()) return;
    const pkg: VendorPackage = {
      id: uid(), name: newPkgName.trim(), duration: '', description: '', inclusions: [],
      pricing: [
        { id: uid(), label: 'Per Person Basis', nett: 0, fit: 0, git: 0 },
        { id: uid(), label: 'Per Person on Single Room Basis', nett: 0, fit: 0, git: 0 },
        { id: uid(), label: 'Per Person on Twin Room sharing Basis', nett: 0, fit: 0, git: 0 },
        { id: uid(), label: 'Per Person on Double Room sharing basis', nett: 0, fit: 0, git: 0 },
        { id: uid(), label: 'Single Supplement Surcharge', nett: 0, fit: 0, git: 0 },
      ],
      days: [{ id: uid(), dayNumber: 1, title: '', activities: [''] }],
    };
    onChange([pkg, ...packages]); setNewPkgName(''); setExpandedPkg(pkg.id);
  };
  const removePackage = (id: string) => { onChange(packages.filter(p => p.id !== id)); if (expandedPkg === id) setExpandedPkg(null); };
  const updatePackage = (id: string, patch: Partial<VendorPackage>) => onChange(packages.map(p => p.id === id ? { ...p, ...patch } : p));

  const addInclusion = (pkgId: string) => {
    const raw = (newInclusion[pkgId] ?? '').trim(); if (!raw) return;
    const { label } = resolveInclusion(raw);
    updatePackage(pkgId, { inclusions: [...(packages.find(p => p.id === pkgId)?.inclusions ?? []), label] });
    setNewInclusion(prev => ({ ...prev, [pkgId]: '' }));
  };
  const removeInclusion = (pkgId: string, idx: number) => {
    const pkg = packages.find(p => p.id === pkgId); if (!pkg) return;
    updatePackage(pkgId, { inclusions: pkg.inclusions.filter((_, i) => i !== idx) });
  };

  const addDay = (pkgId: string) => onChange(packages.map(p => {
    if (p.id !== pkgId) return p;
    const nextNum = (p.days[p.days.length - 1]?.dayNumber ?? 0) + 1;
    return { ...p, days: [...p.days, { id: uid(), dayNumber: nextNum, title: '', activities: [''] }] };
  }));
  const removeDay = (pkgId: string, dayId: string) => onChange(packages.map(p => p.id !== pkgId ? p : { ...p, days: p.days.filter(d => d.id !== dayId) }));
  const updateDay = (pkgId: string, dayId: string, patch: Partial<PackageDay>) =>
    onChange(packages.map(p => p.id !== pkgId ? p : { ...p, days: p.days.map(d => d.id === dayId ? { ...d, ...patch } : d) }));
  const addActivity = (pkgId: string, dayId: string) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, days: p.days.map(d => d.id === dayId ? { ...d, activities: [...d.activities, ''] } : d) }));
  const updateActivity = (pkgId: string, dayId: string, idx: number, val: string) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, days: p.days.map(d => {
      if (d.id !== dayId) return d;
      const acts = [...d.activities]; acts[idx] = val; return { ...d, activities: acts };
    }) }));
  const removeActivity = (pkgId: string, dayId: string, idx: number) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, days: p.days.map(d => {
      if (d.id !== dayId) return d;
      const acts = d.activities.filter((_, i) => i !== idx);
      return { ...d, activities: acts.length ? acts : [''] };
    }) }));

  const addPricingRow = (pkgId: string) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, pricing: [...p.pricing, { id: uid(), label: '', nett: 0, fit: 0, git: 0 }] }));
  const removePricingRow = (pkgId: string, rowId: string) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, pricing: p.pricing.filter(r => r.id !== rowId) }));
  const updatePricingRow = (pkgId: string, rowId: string, patch: Partial<PackagePricingRow>) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, pricing: p.pricing.map(r => r.id !== rowId ? r : { ...r, ...patch }) }));
  const setPricingNett = (pkgId: string, rowId: string, nett: number) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, pricing: p.pricing.map(r => r.id !== rowId ? r : { ...r, nett, fit: nett ? calcFIT(nett, fitMargin) : 0, git: nett ? calcGIT(nett, gitMargin) : 0 }) }));

  const openDuration = (pkgId: string) => setDurationOpen(prev => ({ ...prev, [pkgId]: true }));
  const closeDuration = (pkgId: string) => setTimeout(() => setDurationOpen(prev => ({ ...prev, [pkgId]: false })), 150);

  return (
    <Sec title="Packages & Itineraries" subtitle="Define packages with per-person pricing tiers and day-by-day itineraries." icon={<Package className="w-4 h-4" />}>
      <div className="flex gap-2 mb-5">
        <input value={newPkgName} onChange={e => setNewPkgName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addPackage(); } }}
          placeholder="Package name (e.g. 3N Chitwan Jungle Safari)…"
          className="flex-1 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" />
        <button type="button" onClick={addPackage}
          className="px-4 py-2.5 text-sm bg-slate-900 text-white rounded-xl hover:bg-slate-700 transition-colors flex items-center gap-1.5 font-medium shrink-0">
          <Plus className="w-4 h-4" /> Add Package
        </button>
      </div>

      {packages.length === 0 && (
        <div className="text-center py-10 border-2 border-dashed border-stone-200 rounded-xl">
          <Package className="w-8 h-8 text-stone-300 mx-auto mb-2" />
          <p className="text-sm text-stone-400">No packages added yet.</p>
        </div>
      )}

      <div className="space-y-3">
        {packages.map(pkg => {
          const isOpen = expandedPkg === pkg.id;
          const isDurationOpen = durationOpen[pkg.id] ?? false;
          const hasAnyPrice = Array.isArray(pkg.pricing) && pkg.pricing.some(r => r.nett > 0);
          const filledDays = pkg.days.filter(d => d.title || d.activities.some(a => a.trim()));
          return (
            <div key={pkg.id} className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-slate-50 to-white cursor-pointer select-none"
                onClick={() => setExpandedPkg(isOpen ? null : pkg.id)}>
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-base shrink-0">🗺️</div>
                <div className="flex-1 min-w-0" onClick={e => e.stopPropagation()}>
                  <input value={pkg.name} onChange={e => updatePackage(pkg.id, { name: e.target.value })}
                    className="w-full bg-transparent border-0 text-sm font-semibold text-stone-800 focus:outline-none focus:ring-0 placeholder-stone-300"
                    placeholder="Package name…" />
                </div>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                  {pkg.duration && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 uppercase tracking-wider">{pkg.duration}</span>}
                  {hasAnyPrice && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 uppercase tracking-wider">Priced</span>}
                  <span className="text-[10px] text-stone-400">{filledDays.length} day{filledDays.length !== 1 ? 's' : ''}</span>
                  <ChevronRight className={cn('w-4 h-4 text-stone-400 transition-transform duration-200', isOpen && 'rotate-90')} />
                  <button type="button" onClick={e => { e.stopPropagation(); removePackage(pkg.id); }}
                    className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="bg-white divide-y divide-stone-100">
                  {/* Meta */}
                  <div className="px-4 py-4 space-y-3">
                    <div className="flex gap-4 items-start">

                      {/* Duration dropdown */}
                      <div className="w-44 shrink-0 space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 block">Duration</label>
                        <div className="relative">
                          <input
                            value={pkg.duration}
                            onChange={e => updatePackage(pkg.id, { duration: e.target.value })}
                            onFocus={() => openDuration(pkg.id)}
                            onBlur={() => closeDuration(pkg.id)}
                            placeholder="Select or type…"
                            className="w-full border border-stone-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white placeholder-stone-300 pr-8"
                          />
                          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400 pointer-events-none" />
                          {isDurationOpen && (
                            <div className="absolute z-50 top-full left-0 mt-1 w-full bg-white border border-stone-200 rounded-xl shadow-lg overflow-hidden">
                              {DURATION_PRESETS.map(d => (
                                <button
                                  key={d}
                                  type="button"
                                  onMouseDown={() => {
                                    updatePackage(pkg.id, { duration: d, days: generateDays(d) });
                                    setDurationOpen(prev => ({ ...prev, [pkg.id]: false }));
                                  }}
                                  className={cn(
                                    'w-full text-left px-3.5 py-2 text-sm transition-colors',
                                    pkg.duration === d
                                      ? 'bg-slate-900 text-white font-medium'
                                      : 'text-stone-700 hover:bg-stone-50'
                                  )}
                                >
                                  {d}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Divider */}
                      <div className="self-stretch w-px bg-stone-100 mt-5 shrink-0" />

                      {/* Description */}
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 block">Short Description</label>
                        <textarea
                          value={pkg.description}
                          maxLength={300}
                          rows={1}
                          ref={el => {
                            if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
                          }}
                          onChange={e => {
                            const el = e.target;
                            el.style.height = 'auto';
                            el.style.height = el.scrollHeight + 'px';
                            updatePackage(pkg.id, { description: el.value });
                          }}
                          placeholder="Describe what makes this package special — highlights, setting, who it's best for…"
                          className="w-full border border-stone-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white resize-none overflow-hidden text-stone-700 placeholder-stone-300"
                        />
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] text-stone-400">Shown on proposals and guest-facing documents</span>
                          <span className="text-[10px] text-stone-400">{pkg.description.length} / 300</span>
                        </div>
                      </div>

                    </div>

                    {/* Inclusions */}
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 mb-1.5 block">What's Included</label>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {pkg.inclusions.map((inc, idx) => {
                          const { meals } = resolveInclusion(inc);
                          return (
                            <span key={idx} className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                              <Check className="w-3 h-3" />
                              {inc}
                              {meals.length > 0 && (
                                <span className="ml-1 opacity-60 text-[10px]">· {meals.join(', ')}</span>
                              )}
                              <button type="button" onClick={() => removeInclusion(pkg.id, idx)} className="ml-0.5 text-emerald-400 hover:text-red-500 transition-colors">
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                      <div className="flex gap-2">
                        <input value={newInclusion[pkg.id] ?? ''}
                          onChange={e => setNewInclusion(prev => ({ ...prev, [pkg.id]: e.target.value }))}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addInclusion(pkg.id); } }}
                          placeholder="e.g. BB, GP, All meals, Airport transfers… (codes auto-resolved from Inventory)"
                          className="flex-1 border border-stone-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" />
                        <button type="button" onClick={() => addInclusion(pkg.id)}
                          className="px-3 py-2 text-sm font-medium bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors shrink-0">
                          + Add
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Pricing */}
                  <div className="px-4 py-4">
                    {(fitMargin > 0 || gitMargin > 0) && (
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-[10px] font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">FIT {fitMargin}%</span>
                        <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">GIT {gitMargin}%</span>
                      </div>
                    )}
                    <div className="border border-stone-200 rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-stone-50 border-b border-stone-200">
                            <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Basis</th>
                            <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase">Net ({currency})</th>
                            <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th>
                            <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th>
                            <th className="w-8" />
                          </tr>
                        </thead>
                        <tbody>
                          {pkg.pricing.map((row, idx) => (
                            <tr key={row.id} className={cn('border-b border-stone-50 last:border-0 group', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                              <td className="px-3 py-2">
                                <input value={row.label} onChange={e => updatePricingRow(pkg.id, row.id, { label: e.target.value })}
                                  placeholder="e.g. Single Room, Twin Sharing…"
                                  className="w-full border border-stone-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                              </td>
                              <td className="px-2 py-2">
                                <input type="number" min={0} value={row.nett || ''} placeholder="0"
                                  onChange={e => setPricingNett(pkg.id, row.id, parseFloat(e.target.value) || 0)}
                                  className="w-full border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" />
                              </td>
                              <td className="px-2 py-2">
                                <PriceCell amount={row.fit} currency={currency} toUsd={toUsd}
                                  colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                              </td>
                              <td className="px-2 py-2">
                                <PriceCell amount={row.git} currency={currency} toUsd={toUsd}
                                  colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
                              </td>
                              <td className="pr-2 py-2 text-center">
                                {pkg.pricing.length > 1 && (
                                  <button type="button" onClick={() => removePricingRow(pkg.id, row.id)}
                                    className="p-1 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button type="button" onClick={() => addPricingRow(pkg.id)}
                      className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-stone-500 hover:text-slate-800 transition-colors">
                      <Plus className="w-3.5 h-3.5" /> Add package variant
                    </button>
                  </div>

                  {/* Itinerary */}
                  <div className="px-4 py-4">
                    <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-4">Day-by-Day Itinerary</p>
                    <div className="space-y-3">
                      {pkg.days.map(day => (
                        <div key={day.id} className="border border-stone-100 rounded-xl overflow-hidden">
                          <div className="flex items-center gap-3 px-4 py-3 bg-stone-50/70 border-b border-stone-100">
                            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">{day.dayNumber}</div>
                            <input value={day.title} onChange={e => updateDay(pkg.id, day.id, { title: e.target.value })}
                              placeholder={`Day ${day.dayNumber} — title or location…`}
                              className="flex-1 bg-transparent border-0 text-sm font-semibold text-stone-700 focus:outline-none placeholder-stone-300" />
                            {pkg.days.length > 1 && (
                              <button type="button" onClick={() => removeDay(pkg.id, day.id)}
                                className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="px-4 py-3 space-y-1.5">
                            {day.activities.map((act, aIdx) => (
                              <div key={aIdx} className="flex items-center gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-stone-300 shrink-0 mt-0.5" />
                                <input value={act} onChange={e => updateActivity(pkg.id, day.id, aIdx, e.target.value)}
                                  placeholder={`Activity ${aIdx + 1}…`}
                                  className="flex-1 border border-stone-100 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300 bg-stone-50/60 text-stone-700"
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') { e.preventDefault(); addActivity(pkg.id, day.id); }
                                    if (e.key === 'Backspace' && act === '' && day.activities.length > 1) { e.preventDefault(); removeActivity(pkg.id, day.id, aIdx); }
                                  }} />
                                {day.activities.length > 1 && (
                                  <button type="button" onClick={() => removeActivity(pkg.id, day.id, aIdx)}
                                    className="p-1 text-stone-300 hover:text-red-400 transition-colors shrink-0">
                                    <X className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                            <button type="button" onClick={() => addActivity(pkg.id, day.id)}
                              className="flex items-center gap-1 text-[11px] text-stone-400 hover:text-slate-700 transition-colors mt-1 ml-3.5">
                              <Plus className="w-3 h-3" /> Add activity
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => addDay(pkg.id)}
                      className="w-full mt-3 border-2 border-dashed border-stone-200 rounded-xl py-3 text-xs text-stone-500 hover:border-slate-400 hover:text-slate-700 transition-colors flex items-center justify-center gap-1.5 font-medium">
                      <Plus className="w-3.5 h-3.5" /> Add Day
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Sec>
  );
}

// ── STEP 4: Transport ─────────────────────────────────────────────────────────
export function Step4Transport({
  data, onChange, fitMargin, gitMargin,
}: {
  data: S4Transport; onChange: (k: keyof S4Transport, v: any) => void;
  fitMargin: number; gitMargin: number;
}) {
  const [newProduct, setNewProduct] = useState({ name: '', unit: 'Per Trip', currency: 'NPR', fitRate: 0, gitRate: 0 });

  const setNett = (routeKey: string, vehicleKey: string, nett: number) => {
    const updated: VehicleRateGrid = { ...data.vehicleRates, [routeKey]: { ...(data.vehicleRates[routeKey] ?? {}), [vehicleKey]: { nett, fit: calcFIT(nett, fitMargin), git: calcGIT(nett, gitMargin) } } };
    onChange('vehicleRates', updated);
  };
  const getNett = (r: string, v: string) => data.vehicleRates[r]?.[v]?.nett ?? 0;
  const getFIT  = (r: string, v: string) => { const n = getNett(r, v); return n ? calcFIT(n, fitMargin) : 0; };
  const getGIT  = (r: string, v: string) => { const n = getNett(r, v); return n ? calcGIT(n, gitMargin) : 0; };

  const addProduct = () => {
    if (!newProduct.name.trim()) return;
    onChange('additionalProducts', [...data.additionalProducts, { id: uid(), ...newProduct, name: newProduct.name.trim() }]);
    setNewProduct({ name: '', unit: 'Per Trip', currency: 'NPR', fitRate: 0, gitRate: 0 });
  };
  const removeProduct = (id: string) => onChange('additionalProducts', data.additionalProducts.filter(p => p.id !== id));
  const updateProduct = (id: string, patch: Partial<TransportAdditionalProduct>) =>
    onChange('additionalProducts', data.additionalProducts.map(p => p.id === id ? { ...p, ...patch } : p));

  return (
    <div className="space-y-5">
      <Sec title="Vehicle & Route Pricing" subtitle="Set rates per vehicle type and route category." icon={<Truck className="w-4 h-4" />}>
        {(fitMargin > 0 || gitMargin > 0) && (
          <div className="mb-4 flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-100 rounded-xl">
            <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-xs text-emerald-700 font-medium">FIT & GIT auto-calculated from partner group margins:</span>
            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">FIT {fitMargin}%</span>
            <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">GIT {gitMargin}%</span>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="text-left px-4 py-3 bg-stone-50 border border-stone-200 rounded-tl-xl text-[10px] font-bold tracking-widest text-stone-500 uppercase w-36">Route Type</th>
                {VEHICLE_TYPES.map((v, i) => (
                  <th key={v.key} className={cn('text-center px-3 py-3 bg-stone-50 border-t border-b border-r border-stone-200 text-[10px] font-bold tracking-widest text-stone-600 uppercase', i === VEHICLE_TYPES.length - 1 && 'rounded-tr-xl')}>
                    <div>{v.label}</div>
                    <div className="font-normal text-stone-400 normal-case tracking-normal">{v.sub}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROUTE_TYPES.map((route, rIdx) => {
                const isLast = rIdx === ROUTE_TYPES.length - 1;
                return (
                  <tr key={route.key}>
                    <td className={cn('px-4 py-3 bg-white border-b border-l border-r border-stone-200 font-semibold text-xs text-stone-700', isLast && 'rounded-bl-xl')}>{route.label}</td>
                    {VEHICLE_TYPES.map((vehicle, vIdx) => {
                      const nett = getNett(route.key, vehicle.key);
                      const fit = getFIT(route.key, vehicle.key);
                      const git = getGIT(route.key, vehicle.key);
                      return (
                        <td key={vehicle.key} className={cn('px-2 py-2 bg-white border-b border-r border-stone-200', isLast && vIdx === VEHICLE_TYPES.length - 1 && 'rounded-br-xl')}>
                          <div className="space-y-1">
                            <input type="number" min={0} value={nett || ''} placeholder="0"
                              onChange={e => setNett(route.key, vehicle.key, parseFloat(e.target.value) || 0)}
                              className="w-full border border-stone-200 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" />
                            {nett > 0 && (
                              <div className="flex gap-1">
                                <div className="flex-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">{fit.toLocaleString()}</div>
                                <div className="flex-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">{git.toLocaleString()}</div>
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Sec>

      <Sec title="Additional Products & Services" subtitle="Add any extra offerings not covered above." icon={<Package className="w-4 h-4" />}>
        <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 mb-4">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-3">Add New Product</p>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <Field label="Product Name" required>
              <input className={inputCls} value={newProduct.name} placeholder="e.g. Airport VIP Lounge"
                onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addProduct(); } }} />
            </Field>
            <Field label="Unit">
              <select className={inputCls} value={newProduct.unit} onChange={e => setNewProduct(p => ({ ...p, unit: e.target.value }))}>
                {['Per Trip','Per Person','Per Day','Flat'].map(u => <option key={u}>{u}</option>)}
              </select>
            </Field>
            <Field label="Currency">
              <select className={inputCls} value={newProduct.currency} onChange={e => setNewProduct(p => ({ ...p, currency: e.target.value }))}>
                {['NPR','USD','EUR','GBP','INR'].map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="FIT Rate"><input type="number" min={0} className={inputCls} value={newProduct.fitRate || ''} placeholder="0" onChange={e => setNewProduct(p => ({ ...p, fitRate: parseFloat(e.target.value) || 0 }))} /></Field>
              <Field label="GIT Rate"><input type="number" min={0} className={inputCls} value={newProduct.gitRate || ''} placeholder="0" onChange={e => setNewProduct(p => ({ ...p, gitRate: parseFloat(e.target.value) || 0 }))} /></Field>
            </div>
          </div>
          <button type="button" onClick={addProduct} className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 transition-colors flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
        {data.additionalProducts.length > 0 ? (
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200">
                  <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Product</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Unit</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Currency</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th>
                  <th className="px-2" />
                </tr>
              </thead>
              <tbody>
                {data.additionalProducts.map((p, idx) => (
                  <tr key={p.id} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                    <td className="pl-4 py-2.5"><input value={p.name} onChange={e => updateProduct(p.id, { name: e.target.value })} className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white w-48" /></td>
                    <td className="px-2 py-2.5 text-center"><select value={p.unit} onChange={e => updateProduct(p.id, { unit: e.target.value })} className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none">{['Per Trip','Per Person','Per Day','Flat'].map(u => <option key={u}>{u}</option>)}</select></td>
                    <td className="px-2 py-2.5 text-center"><select value={p.currency} onChange={e => updateProduct(p.id, { currency: e.target.value })} className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none w-16">{['NPR','USD','EUR','GBP','INR'].map(c => <option key={c}>{c}</option>)}</select></td>
                    <td className="px-2 py-2.5 text-center"><input type="number" min={0} value={p.fitRate || ''} placeholder="0" onChange={e => updateProduct(p.id, { fitRate: parseFloat(e.target.value) || 0 })} className="w-20 border border-stone-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-amber-50 border-amber-200" /></td>
                    <td className="px-2 py-2.5 text-center"><input type="number" min={0} value={p.gitRate || ''} placeholder="0" onChange={e => updateProduct(p.id, { gitRate: parseFloat(e.target.value) || 0 })} className="w-20 border border-stone-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-blue-50 border-blue-200" /></td>
                    <td className="pr-3 py-2.5 text-center"><button type="button" onClick={() => removeProduct(p.id)} className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl"><Package className="w-6 h-6 text-stone-300 mx-auto mb-2" /><p className="text-xs text-stone-400">No additional products added yet.</p></div>
        )}
      </Sec>
    </div>
  );
}

// ── STEP 4: Airline ───────────────────────────────────────────────────────────
export function Step4Airline({
  data, onChange, fitMargin, gitMargin,
}: {
  data: S4Airline; onChange: (k: keyof S4Airline, v: any) => void;
  fitMargin: number; gitMargin: number;
}) {
  const [newProduct, setNewProduct] = useState({ name: '', unit: 'Per Person', currency: 'NPR', fitRate: 0, gitRate: 0 });

  const makeSector = (): AirlineSector => ({ id: uid(), from: '', to: '', economyNett: 0, economyFIT: 0, economyGIT: 0, businessNett: 0, businessFIT: 0, businessGIT: 0 });
  const addSector = () => onChange('sectors', [...data.sectors, makeSector()]);
  const removeSector = (id: string) => onChange('sectors', data.sectors.filter(s => s.id !== id));
  const updateSector = (id: string, patch: Partial<AirlineSector>) => onChange('sectors', data.sectors.map(s => s.id === id ? { ...s, ...patch } : s));
  const setEconomyNett = (id: string, nett: number) => updateSector(id, { economyNett: nett, economyFIT: nett ? calcFIT(nett, fitMargin) : 0, economyGIT: nett ? calcGIT(nett, gitMargin) : 0 });
  const setBusinessNett = (id: string, nett: number) => updateSector(id, { businessNett: nett, businessFIT: nett ? calcFIT(nett, fitMargin) : 0, businessGIT: nett ? calcGIT(nett, gitMargin) : 0 });

  const addProduct = () => {
    if (!newProduct.name.trim()) return;
    onChange('additionalProducts', [...data.additionalProducts, { id: uid(), ...newProduct, name: newProduct.name.trim() }]);
    setNewProduct({ name: '', unit: 'Per Person', currency: 'NPR', fitRate: 0, gitRate: 0 });
  };
  const removeProduct = (id: string) => onChange('additionalProducts', data.additionalProducts.filter(p => p.id !== id));
  const updateProduct = (id: string, patch: Partial<AirlineAdditionalProduct>) =>
    onChange('additionalProducts', data.additionalProducts.map(p => p.id === id ? { ...p, ...patch } : p));

  return (
    <div className="space-y-5">
      <Sec title="Sector & Class Fare Table" subtitle="Define fare structures by sector and class."
        icon={<svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81a19.79 19.79 0 01-3.07-8.67A2 2 0 012 1h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 8.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" /></svg>}>
        {(fitMargin > 0 || gitMargin > 0) && (
          <div className="mb-4 flex items-center gap-3 p-3 bg-violet-50 border border-violet-100 rounded-xl">
            <Info className="w-3.5 h-3.5 text-violet-600 shrink-0" />
            <span className="text-xs text-violet-700 font-medium">FIT & GIT auto-calculated from partner group margins:</span>
            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">FIT {fitMargin}%</span>
            <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">GIT {gitMargin}%</span>
          </div>
        )}
        <div className="border border-stone-200 rounded-xl overflow-hidden mb-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-28">FROM</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-28">TO</th>
                <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase">ECONOMY (USD)</th>
                <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase">BUSINESS (USD)</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {data.sectors.length === 0 && (
                <tr><td colSpan={5} className="text-center py-8 text-xs text-stone-300 italic">No sectors added yet. Click "+ Add Sector" below.</td></tr>
              )}
              {data.sectors.map((sector, idx) => (
                <tr key={sector.id} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                  <td className="px-3 py-2"><input value={sector.from} onChange={e => updateSector(sector.id, { from: e.target.value.toUpperCase().slice(0, 3) })} placeholder="KTM" maxLength={3} className="w-20 border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center font-mono font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" /></td>
                  <td className="px-3 py-2"><input value={sector.to} onChange={e => updateSector(sector.id, { to: e.target.value.toUpperCase().slice(0, 3) })} placeholder="DEL" maxLength={3} className="w-20 border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center font-mono font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" /></td>
                  <td className="px-2 py-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-stone-400 font-semibold uppercase w-8 shrink-0">Net</span>
                        <input type="number" min={0} value={sector.economyNett || ''} placeholder="0" onChange={e => setEconomyNett(sector.id, parseFloat(e.target.value) || 0)} className="flex-1 border border-stone-200 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                      </div>
                      {sector.economyNett > 0 && (
                        <div className="flex gap-1 ml-9">
                          <div className="flex-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">F: {sector.economyFIT.toLocaleString()}</div>
                          <div className="flex-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">G: {sector.economyGIT.toLocaleString()}</div>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-stone-400 font-semibold uppercase w-8 shrink-0">Net</span>
                        <input type="number" min={0} value={sector.businessNett || ''} placeholder="0" onChange={e => setBusinessNett(sector.id, parseFloat(e.target.value) || 0)} className="flex-1 border border-stone-200 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                      </div>
                      {sector.businessNett > 0 && (
                        <div className="flex gap-1 ml-9">
                          <div className="flex-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">F: {sector.businessFIT.toLocaleString()}</div>
                          <div className="flex-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">G: {sector.businessGIT.toLocaleString()}</div>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="pr-3 py-2 text-center"><button type="button" onClick={() => removeSector(sector.id)} className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><X className="w-4 h-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={addSector} className="flex items-center gap-1.5 text-sm font-semibold text-stone-700 border border-stone-200 px-4 py-2 rounded-xl hover:bg-stone-50 hover:border-stone-300 transition-colors mb-5">
          <Plus className="w-4 h-4" /> Add Sector
        </button>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Baggage Allowance (kg)"><input type="number" min={0} max={100} value={data.baggageAllowance} onChange={e => onChange('baggageAllowance', parseFloat(e.target.value) || 0)} className={inputCls} /></Field>
          <Field label="Commission %"><input type="number" min={0} max={100} step={0.5} value={data.commissionPct} onChange={e => onChange('commissionPct', parseFloat(e.target.value) || 0)} className={inputCls} /></Field>
        </div>
      </Sec>

      <Sec title="Additional Products & Services" subtitle="Add any extra offerings not covered above." icon={<Package className="w-4 h-4" />}>
        <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 mb-4">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-3">Add New Product</p>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <Field label="Product Name" required><input className={inputCls} value={newProduct.name} placeholder="e.g. Excess Baggage, VIP Lounge" onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addProduct(); } }} /></Field>
            <Field label="Unit"><select className={inputCls} value={newProduct.unit} onChange={e => setNewProduct(p => ({ ...p, unit: e.target.value }))}>{['Per Person','Per Kg','Per Flight','Flat'].map(u => <option key={u}>{u}</option>)}</select></Field>
            <Field label="Currency"><select className={inputCls} value={newProduct.currency} onChange={e => setNewProduct(p => ({ ...p, currency: e.target.value }))}>{['NPR','USD','EUR','GBP','INR'].map(c => <option key={c}>{c}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="FIT Rate"><input type="number" min={0} className={inputCls} value={newProduct.fitRate || ''} placeholder="0" onChange={e => setNewProduct(p => ({ ...p, fitRate: parseFloat(e.target.value) || 0 }))} /></Field>
              <Field label="GIT Rate"><input type="number" min={0} className={inputCls} value={newProduct.gitRate || ''} placeholder="0" onChange={e => setNewProduct(p => ({ ...p, gitRate: parseFloat(e.target.value) || 0 }))} /></Field>
            </div>
          </div>
          <button type="button" onClick={addProduct} className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 transition-colors flex items-center justify-center gap-2"><Plus className="w-4 h-4" /> Add Product</button>
        </div>
        {data.additionalProducts.length > 0 ? (
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr className="bg-stone-50 border-b border-stone-200"><th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Product</th><th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Unit</th><th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Currency</th><th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th><th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th><th className="px-2" /></tr></thead>
              <tbody>
                {data.additionalProducts.map((p, idx) => (
                  <tr key={p.id} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                    <td className="pl-4 py-2.5"><input value={p.name} onChange={e => updateProduct(p.id, { name: e.target.value })} className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white w-48" /></td>
                    <td className="px-2 py-2.5 text-center"><select value={p.unit} onChange={e => updateProduct(p.id, { unit: e.target.value })} className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none">{['Per Person','Per Kg','Per Flight','Flat'].map(u => <option key={u}>{u}</option>)}</select></td>
                    <td className="px-2 py-2.5 text-center"><select value={p.currency} onChange={e => updateProduct(p.id, { currency: e.target.value })} className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none w-16">{['NPR','USD','EUR','GBP','INR'].map(c => <option key={c}>{c}</option>)}</select></td>
                    <td className="px-2 py-2.5 text-center"><input type="number" min={0} value={p.fitRate || ''} placeholder="0" onChange={e => updateProduct(p.id, { fitRate: parseFloat(e.target.value) || 0 })} className="w-20 border border-amber-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-amber-50" /></td>
                    <td className="px-2 py-2.5 text-center"><input type="number" min={0} value={p.gitRate || ''} placeholder="0" onChange={e => updateProduct(p.id, { gitRate: parseFloat(e.target.value) || 0 })} className="w-20 border border-blue-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-blue-50" /></td>
                    <td className="pr-3 py-2.5 text-center"><button type="button" onClick={() => removeProduct(p.id)} className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl"><Package className="w-6 h-6 text-stone-300 mx-auto mb-2" /><p className="text-xs text-stone-400">No additional products added yet.</p></div>
        )}
      </Sec>
    </div>
  );
}

// ── STEP 5 ────────────────────────────────────────────────────────────────────
export function Step5({
  data, onChange, fitMargin, gitMargin, usdRate, currency,
}: {
  data: S5; onChange: (k: keyof S5, v: any) => void;
  fitMargin: number; gitMargin: number; usdRate: number | null; currency: string;
}) {
  const sym = getCurrSymbol(currency);
  const { toUsd } = useCurrencyConverter(currency, usdRate);

  const addChild = () => onChange('childPolicies', [...data.childPolicies, { id: uid(), label: '', ageFrom: 0, ageTo: 12, chargeType: 'percent', fitValue: 50, gitValue: 50, withExtraBed: false }]);
  const updateChild = (id: string, patch: Partial<ChildBracket>) => onChange('childPolicies', data.childPolicies.map(c => c.id === id ? { ...c, ...patch } : c));
  const removeChild = (id: string) => onChange('childPolicies', data.childPolicies.filter(c => c.id !== id));
  const addCancel = () => onChange('cancellationPolicies', [...data.cancellationPolicies, { id: uid(), daysBeforeArrival: 7, chargeType: 'percent', chargeValue: 50, note: '' }]);
  const updateCancel = (id: string, patch: Partial<CancellationTier>) => onChange('cancellationPolicies', data.cancellationPolicies.map(c => c.id === id ? { ...c, ...patch } : c));
  const removeCancel = (id: string) => onChange('cancellationPolicies', data.cancellationPolicies.filter(c => c.id !== id));

  return (
    <div className="space-y-5">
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
                  <input className="bg-transparent border-0 text-sm font-semibold text-stone-800 focus:outline-none placeholder-stone-300 w-36" value={b.label} placeholder="e.g. Infant, Child" onChange={e => updateChild(b.id, { label: e.target.value })} />
                  <span className="text-[10px] text-stone-400 font-medium">Age {b.ageFrom}–{b.ageTo}</span>
                </div>
                <button type="button" onClick={() => removeChild(b.id)} className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 className="w-4 h-4" /></button>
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
                <div className="border border-stone-200 rounded-xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-stone-50 border-b border-stone-200">
                        <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-24">Tier</th>
                        <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-stone-600 uppercase">{b.chargeType === 'percent' ? 'Rate %' : `Net (${currency})`}</th>
                        <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th>
                        <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-stone-100 bg-white">
                        <td className="px-4 py-2.5 text-xs font-semibold text-stone-700">FIT Rate</td>
                        <td className="px-2 py-2.5"><input type="number" min={0} max={b.chargeType === 'percent' ? 100 : undefined} value={b.fitValue || ''} placeholder={b.chargeType === 'percent' ? '50' : '0'} onChange={e => updateChild(b.id, { fitValue: parseFloat(e.target.value) || 0 })} className="w-full border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" /></td>
                        <td className="px-2 py-2.5">
                          {b.chargeType === 'percent' ? (
                            <div className={cn('w-full rounded-lg px-2.5 py-1.5 text-center border', b.fitValue ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-stone-50 text-stone-300 border-stone-100')}>
                              {b.fitValue ? <div className="text-xs font-bold">{b.fitValue}% of adult FIT</div> : '—'}
                            </div>
                          ) : (
                            <PriceCell
                              amount={b.fitValue ? calcFIT(b.fitValue, fitMargin) : 0}
                              currency={currency} toUsd={toUsd}
                              colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50"
                            />
                          )}
                        </td>
                        <td className="px-2 py-2.5"><div className="w-full rounded-lg px-2.5 py-1.5 text-xs text-center font-medium bg-stone-50 text-stone-300 border border-stone-100">—</div></td>
                      </tr>
                      <tr className="bg-stone-50/40">
                        <td className="px-4 py-2.5 text-xs font-semibold text-stone-700">GIT Rate</td>
                        <td className="px-2 py-2.5"><input type="number" min={0} max={b.chargeType === 'percent' ? 100 : undefined} value={b.gitValue || ''} placeholder={b.chargeType === 'percent' ? '50' : '0'} onChange={e => updateChild(b.id, { gitValue: parseFloat(e.target.value) || 0 })} className="w-full border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" /></td>
                        <td className="px-2 py-2.5"><div className="w-full rounded-lg px-2.5 py-1.5 text-xs text-center font-medium bg-stone-50 text-stone-300 border border-stone-100">—</div></td>
                        <td className="px-2 py-2.5">
                          {b.chargeType === 'percent' ? (
                            <div className={cn('w-full rounded-lg px-2.5 py-1.5 text-center border', b.gitValue ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-stone-50 text-stone-300 border-stone-100')}>
                              {b.gitValue ? <div className="text-xs font-bold">{b.gitValue}% of adult GIT</div> : '—'}
                            </div>
                          ) : (
                            <PriceCell
                              amount={b.gitValue ? calcGIT(b.gitValue, gitMargin) : 0}
                              currency={currency} toUsd={toUsd}
                              colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50"
                            />
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  {b.chargeType === 'fixed' && (fitMargin > 0 || gitMargin > 0) && (
                    <div className="px-4 py-2 bg-stone-50 border-t border-stone-100 flex items-center gap-4">
                      <span className="text-[10px] text-stone-400">Margins applied:</span>
                      {fitMargin > 0 && <span className="text-[10px] font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">FIT {fitMargin}%</span>}
                      {gitMargin > 0 && <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">GIT {gitMargin}%</span>}
                    </div>
                  )}
                  {b.chargeType === 'percent' && (
                    <div className="px-4 py-2 bg-stone-50 border-t border-stone-100">
                      <p className="text-[10px] text-stone-400">Child price = adult FIT/GIT × child %. Margin already embedded in adult rate.</p>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <input type="checkbox" id={`eb-${b.id}`} checked={b.withExtraBed} onChange={e => updateChild(b.id, { withExtraBed: e.target.checked })} className="w-4 h-4 accent-slate-700" />
                  <label htmlFor={`eb-${b.id}`} className="text-xs text-stone-600 cursor-pointer select-none">Requires extra bed</label>
                </div>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={addChild} className="w-full border-2 border-dashed border-stone-200 rounded-xl py-3 text-sm text-stone-500 hover:border-slate-400 hover:text-slate-700 transition-colors flex items-center justify-center gap-1.5 font-medium">
          <Plus className="w-4 h-4" /> Add Child Bracket
        </button>
      </Sec>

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
                <input type="number" min={0} value={t.daysBeforeArrival || ''} placeholder="0" onChange={e => updateCancel(t.id, { daysBeforeArrival: parseInt(e.target.value) || 0 })} className="w-16 border border-stone-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-white" />
                <span className="text-xs text-stone-500 shrink-0">days before, charge</span>
                <input type="number" min={0} value={t.chargeValue || ''} placeholder="0" onChange={e => updateCancel(t.id, { chargeValue: parseFloat(e.target.value) || 0 })} className="w-20 border border-stone-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-white" />
                <select value={t.chargeType} onChange={e => updateCancel(t.id, { chargeType: e.target.value as 'percent' | 'fixed' })} className="border border-stone-200 rounded-lg px-2 py-1.5 text-xs bg-white focus:outline-none">
                  <option value="percent">%</option>
                  <option value="fixed">Fixed</option>
                </select>
                <input value={t.note} onChange={e => updateCancel(t.id, { note: e.target.value })} placeholder="Note (optional)" className="flex-1 min-w-[100px] border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none bg-white" />
              </div>
              <button type="button" onClick={() => removeCancel(t.id)} className="p-2 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
        <button type="button" onClick={addCancel} className="w-full border-2 border-dashed border-stone-200 rounded-xl py-3 text-sm text-stone-500 hover:border-slate-400 hover:text-slate-700 transition-colors flex items-center justify-center gap-1.5 font-medium">
          <Plus className="w-4 h-4" /> Add Cancellation Tier
        </button>
      </Sec>

      <Sec title="KYC & Compliance Documents" subtitle="Optional — vendor will be ACTIVE immediately after save. Documents can be uploaded later." icon={<ShieldCheck className="w-4 h-4" />}>
        <div className="mb-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2">
          <Info className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <p className="text-xs text-emerald-700">Vendor status will be set to <strong>ACTIVE</strong> immediately after save. Documents can be uploaded later.</p>
        </div>
        <div className="border border-stone-200 rounded-xl overflow-hidden divide-y divide-stone-100">
          {COMPLIANCE_DOCS.map(({ key, label, icon }) => (
            <div key={key} className="flex items-center justify-between px-5 py-4 hover:bg-stone-50/60 transition-colors">
              <div className="flex items-center gap-3">
                <span className="text-lg">{icon}</span>
                <span className="text-sm text-stone-700 font-medium">{label}</span>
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

// ── Shared payload builder ────────────────────────────────────────────────────
export function buildVendorPayload({
  catId, partnerGroups, partnerGrpId, s2, s3, s4Hotel, s4Transport, s4Airline, s5,
  isTransport, isAirline,
}: {
  catId: string; partnerGroups: PartnerGroup[]; partnerGrpId: string;
  s2: S2; s3: S3; s4Hotel: S4Hotel; s4Transport: S4Transport; s4Airline: S4Airline; s5: S5;
  isTransport: boolean; isAirline: boolean;
}) {
  const grp = partnerGroups.find(g => g.id === partnerGrpId);
  const effectiveTds = s3.tdsRateOverride > 0 ? s3.tdsRateOverride : (s3.tdsFromPolicy || undefined);

  let productsPayload: Record<string, any> = {};

  if (isTransport) {
    const transportRates: any[] = [];
    for (const route of ROUTE_TYPES) {
      for (const vehicle of VEHICLE_TYPES) {
        const rate = s4Transport.vehicleRates[route.key]?.[vehicle.key];
        if (rate?.nett && rate.nett > 0) {
          transportRates.push({ name: `${route.label} / ${vehicle.label} (${vehicle.sub})`, unit: 'Per Trip', routeType: route.key, vehicleType: vehicle.key, currency: s3.currency || 'NPR', nettRate: rate.nett, fitRate: rate.fit, gitRate: rate.git });
        }
      }
    }
    productsPayload = {
      mealExtraServices: transportRates.length ? transportRates : undefined,
      additionalProducts: s4Transport.additionalProducts.filter(p => p.name.trim()).map(({ id: _, ...r }) => r).length ? s4Transport.additionalProducts.filter(p => p.name.trim()).map(({ id: _, ...r }) => r) : undefined,
    };
  } else if (isAirline) {
    const airlineRows: any[] = [];
    for (const s of s4Airline.sectors) {
      if (!s.from.trim() || !s.to.trim()) continue;
      airlineRows.push({ name: `${s.from.toUpperCase()}-${s.to.toUpperCase()} / Economy`, unit: 'Per Person', sectorType: 'economy', sectorFrom: s.from.toUpperCase(), sectorTo: s.to.toUpperCase(), currency: 'USD', nettRate: s.economyNett, fitRate: s.economyFIT, gitRate: s.economyGIT, baggageAllowance: s4Airline.baggageAllowance, commissionPct: s4Airline.commissionPct });
      airlineRows.push({ name: `${s.from.toUpperCase()}-${s.to.toUpperCase()} / Business`, unit: 'Per Person', sectorType: 'business', sectorFrom: s.from.toUpperCase(), sectorTo: s.to.toUpperCase(), currency: 'USD', nettRate: s.businessNett, fitRate: s.businessFIT, gitRate: s.businessGIT, baggageAllowance: s4Airline.baggageAllowance, commissionPct: s4Airline.commissionPct });
    }
    productsPayload = {
      mealExtraServices: airlineRows.length ? airlineRows : undefined,
      additionalProducts: s4Airline.additionalProducts.filter(p => p.name.trim()).map(({ id: _, ...r }) => r).length ? s4Airline.additionalProducts.filter(p => p.name.trim()).map(({ id: _, ...r }) => r) : undefined,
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
    // Only include non-inclusion meal services in the payload
    const mealExtraServices = s4Hotel.mealServices
      .filter(m => m.name.trim() && !isRoomInclusionMeal(m.name) && (m.nettRate > 0 || m.fitRate > 0 || m.gitRate > 0))
      .map(m => ({ name: m.name.trim(), emoji: m.emoji, unit: m.unit, nettRate: m.nettRate, fitRate: m.fitRate, gitRate: m.gitRate, mandatory: m.mandatory }));
    const serializedPackages = s4Hotel.packages.filter(p => p.name.trim() && p.days.length > 0)
      .map(p => ({ name: p.name.trim(), unit: '__package__', currency: 'MULTI', fitRate: 0, gitRate: 0, duration: p.duration || '', description: p.description || '', inclusions: p.inclusions ?? [], pricing: p.pricing.map(({ id: _, ...r }) => r), days: p.days }));
    const agentPricing = s4Hotel.agentPricingEnabled ? s4Hotel.agentPricing.filter(a => a.agent.trim()).map(({ id: _, ...r }) => r) : undefined;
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
    .map(({ id: _, chargeValue, ...r }) => ({
      daysBeforeArrival: r.daysBeforeArrival,
      chargeType: r.chargeType,
      note: r.note,
      chargePct: chargeValue,
    }));

  const childPricing = s5.childPolicies
    .filter(b => b.ageTo > b.ageFrom || b.fitValue > 0 || b.gitValue > 0)
    .map(({ id: _, fitValue, gitValue, ...r }) => ({
      ...r,
      fitPct: fitValue,
      gitPct: gitValue,
    }));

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
    cancellationPolicy: cancellationPolicy.length ? cancellationPolicy : undefined,
    childPricing: childPricing.length ? childPricing : undefined,
    ...s5.docs,
  };
}