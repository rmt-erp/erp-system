'use client';

import { useState, useEffect } from 'react';
import { X, ChevronLeft, ChevronRight, Check, Plus, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi, fetchVendorCategories, partnerGroupApi, inventoryApi } from '@/lib/api/vendorApi';
import type { VendorCategory, CreateVendorPayload } from '../app/types/vendor';

interface RoomTypeInventory { id: string; name: string; isActive: boolean; }

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
interface RoomTypeRate {
  roomTypeName: string;
  nettPayable:  Record<string, number>;
  fit:          Record<string, number>;
  git:          Record<string, number>;
}
interface MealExtraService {
  name: string; unit: string; nettRate: number; fitRate: number; gitRate: number; mandatory: boolean;
}
interface ChildBracket {
  label: string; ageFrom: number; ageTo: number; fitPct: number; gitPct: number;
}
interface RateSeason {
  name: string; dateFrom: string; dateTo: string; multiplier: number;
}
interface CancellationTier {
  daysBeforeArrival: number; chargePct: number; note: string;
}
interface InclusionTag {
  label: string; included: boolean;
}
interface AdditionalProduct {
  name: string; unit: string; currency: string; fitRate: number; gitRate: number;
}
interface PartnerGroup {
  id: string; name: string; color: string; description: string;
  baseCommPct: number; payTermsDays: number; creditLimitNpr: number; code: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────
const STEPS = ['Classification', 'Basic\nDetails', 'Financial\n& Contract', 'Products\n& Rates', 'Compliance'] as const;

const MEAL_SERVICE_TEMPLATES = [
  { cat: 'Meal',      label: 'Lunch',                     emoji: '🍽️' },
  { cat: 'Meal',      label: 'Dinner',                    emoji: '🍷' },
  { cat: 'Meal',      label: 'Breakfast',                 emoji: '🥐' },
  { cat: 'Meal',      label: 'Gala Dinner',               emoji: '🎊' },
  { cat: 'Meal',      label: 'Picnic Lunch',              emoji: '🧺' },
  { cat: 'Meal',      label: 'BBQ Dinner',                emoji: '🔥' },
  { cat: 'Logistics', label: 'Airport Pick-up',           emoji: '🚗' },
  { cat: 'Logistics', label: 'Airport Drop-off',          emoji: '🚕' },
  { cat: 'Logistics', label: 'Late Check-out (upto 6 PM)',emoji: '🕕' },
  { cat: 'Logistics', label: 'Early Check-in (before 12 PM)', emoji: '🕛' },
  { cat: 'Wellness',  label: 'Spa Access (Half Day)',     emoji: '💆' },
  { cat: 'Wellness',  label: 'Spa Access (Full Day)',     emoji: '💆' },
  { cat: 'Wellness',  label: 'Traditional Massage',       emoji: '🤲' },
  { cat: 'Activity',  label: 'Village Walk',              emoji: '🚶' },
  { cat: 'Activity',  label: 'Guided Tour',               emoji: '🗺️' },
  { cat: 'Activity',  label: 'Cultural Dance / Show',     emoji: '💃' },
  { cat: 'Other',     label: 'Laundry Service',           emoji: '👕' },
  { cat: 'Other',     label: 'WiFi (Premium)',            emoji: '📶' },
];

const CATEGORY_META: Record<string, { emoji: string; bg: string }> = {
  'Hotel / Lodge':   { emoji: '🏨', bg: 'bg-sky-50' },
  'Transport':       { emoji: '🚐', bg: 'bg-emerald-50' },
  'Airline':         { emoji: '✈️', bg: 'bg-violet-50' },
  'Guide / Staff':   { emoji: '🧭', bg: 'bg-orange-50' },
  'DMC / Receptive': { emoji: '🌐', bg: 'bg-teal-50' },
  'Activity':        { emoji: '🎯', bg: 'bg-rose-50' },
  'Miscellaneous':   { emoji: '📦', bg: 'bg-stone-100' },
};

const PREFIXES: Record<string, string> = {
  'Hotel / Lodge': 'HTL', 'Transport': 'TRN', 'Airline': 'AIR',
  'Guide / Staff': 'GDE', 'DMC / Receptive': 'DMC', 'Activity': 'ACT', 'Miscellaneous': 'MSC',
};

// ─────────────────────────────────────────────────────────────────────────────
// FIX: helper — convert empty strings to undefined so the backend's
// ValidationPipe (whitelist + forbidNonWhitelisted) doesn't receive empty
// strings in optional string fields, which would persist "" to the DB.
// ─────────────────────────────────────────────────────────────────────────────
function strOrUndef(v: string): string | undefined {
  return v.trim() !== '' ? v.trim() : undefined;
}

// ─────────────────────────────────────────────────────────────────────────────
// Step indicator
// ─────────────────────────────────────────────────────────────────────────────
function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-start px-6 py-4 border-b border-stone-100 gap-0">
      {STEPS.map((label, i) => {
        const idx = i + 1; const done = idx < current; const active = idx === current;
        return (
          <div key={idx} className="flex items-start">
            {i > 0 && <div className={cn('h-px w-6 mt-4 flex-shrink-0', done ? 'bg-emerald-500' : 'bg-stone-200')} />}
            <div className="flex flex-col items-center gap-1 min-w-[52px]">
              <div className={cn(
                'w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold',
                done   && 'bg-emerald-500 text-white',
                active && 'bg-stone-900 text-white',
                !done && !active && 'border-2 border-stone-300 text-stone-400 bg-white',
              )}>
                {done ? <Check className="w-4 h-4" /> : idx}
              </div>
              <p className={cn(
                'text-[10px] font-medium text-center leading-tight whitespace-pre-line',
                done && 'text-emerald-600', active && 'text-stone-900', !done && !active && 'text-stone-400',
              )}>{label}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Collapsible section wrapper
// ─────────────────────────────────────────────────────────────────────────────
function Section({ emoji, title, badge, children, defaultOpen = true }: {
  emoji: string; title: string; badge?: string; children: React.ReactNode; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2.5 px-4 py-3 bg-white hover:bg-stone-50 transition-colors"
      >
        <span className="text-base">{emoji}</span>
        <span className="text-sm font-semibold text-stone-800 flex-1 text-left">{title}</span>
        {badge && <span className="text-xs text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">{badge}</span>}
        {open ? <ChevronUp className="w-4 h-4 text-stone-400" /> : <ChevronDown className="w-4 h-4 text-stone-400" />}
      </button>
      {open && <div className="px-4 pb-4 pt-3 border-t border-stone-100 bg-white">{children}</div>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 1 — Classification
// ─────────────────────────────────────────────────────────────────────────────
function Step1({ categories, selectedCatId, partnerGroupId, partnerGroups, onCatSelect, onGroupSelect }: {
  categories: VendorCategory[];
  selectedCatId: string;
  partnerGroupId: string;
  partnerGroups: PartnerGroup[];
  onCatSelect: (id: string) => void;
  onGroupSelect: (id: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold text-stone-700 mb-3">Select Partner Type</p>
        <div className="grid grid-cols-3 gap-3">
          {categories.map(cat => {
            const meta = CATEGORY_META[cat.name] ?? { emoji: '🏢', bg: 'bg-stone-100' };
            const prefix = PREFIXES[cat.name] ?? cat.name.slice(0, 3).toUpperCase();
            const active = selectedCatId === cat.id;
            return (
              <button key={cat.id} type="button" onClick={() => onCatSelect(cat.id)}
                className={cn(
                  'flex items-center gap-3 px-4 py-3.5 rounded-xl border-2 text-left transition-all',
                  active ? 'border-stone-900 bg-stone-50' : 'border-stone-200 bg-white hover:border-stone-300',
                )}
              >
                <span className="text-2xl select-none">{meta.emoji}</span>
                <div>
                  <p className={cn('text-sm font-semibold leading-tight', active ? 'text-stone-900' : 'text-stone-700')}>{cat.name}</p>
                  <p className="text-[10px] text-stone-400 font-mono">{prefix}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center gap-2 mb-3">
          <span className="text-sm">🗂️</span>
          <p className="text-sm font-semibold text-stone-700">Assign Partner Group</p>
        </div>
        {partnerGroups.length === 0 ? (
          <p className="text-sm text-stone-400 italic py-2">
            {selectedCatId ? 'No groups configured for this category.' : 'Select a partner type first.'}
          </p>
        ) : (
          <div className="space-y-2">
            {partnerGroups.map(g => (
              <button key={g.id} type="button" onClick={() => onGroupSelect(g.id === partnerGroupId ? '' : g.id)}
                className={cn(
                  'w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 text-left transition-all',
                  g.id === partnerGroupId ? 'border-stone-900 bg-stone-50' : 'border-stone-200 bg-white hover:border-stone-300',
                )}
              >
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full" style={{ background: g.color || '#6b7280' }} />
                  <div>
                    <p className="text-sm font-semibold text-stone-800">{g.name}</p>
                    {g.description && <p className="text-xs text-stone-500">{g.description}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs text-stone-500 shrink-0">
                  <span>{g.baseCommPct}% comm</span>
                  <span>Net {g.payTermsDays}</span>
                  <span className="font-mono text-[10px] bg-stone-100 px-1.5 py-0.5 rounded">{g.code}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 2 — Basic Details
// ─────────────────────────────────────────────────────────────────────────────
interface S2 { name:string;contactPerson:string;position:string;phone:string;whatsapp:string;email:string;city:string;address:string;starRating:number; }
function Step2({ data, autoCode, onChange }: { data: S2; autoCode: string; onChange: (k:keyof S2, v:any)=>void }) {
  const inp = (label:string,key:keyof S2,ph:string,req?:boolean,type='text') => (
    <div>
      <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">
        {label}{req&&<span className="text-red-500 ml-0.5">*</span>}
      </label>
      <input type={type} value={String(data[key])} onChange={e=>onChange(key,e.target.value)} placeholder={ph}
        className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
    </div>
  );
  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-bold tracking-widest text-stone-400 uppercase mb-3">Legal Entity</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Registered Name <span className="text-red-500">*</span></label>
            <input type="text" value={data.name} onChange={e=>onChange('name',e.target.value)} placeholder="e.g. Shangri-La Hotels"
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">ERP Code (auto)</label>
            <input readOnly value={autoCode||'Auto-generated'}
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm bg-stone-50 text-stone-400 cursor-not-allowed" />
          </div>
        </div>
      </div>
      <div>
        <p className="text-[10px] font-bold tracking-widest text-stone-400 uppercase mb-3">Primary Contact</p>
        <div className="grid grid-cols-2 gap-3">
          {inp('Contact Person','contactPerson','Full name',true)}
          {inp('Position','position','e.g. Sales Manager')}
          {inp('Phone','phone','+977-1-…',true)}
          {inp('WhatsApp','whatsapp','+977-98-…')}
          {inp('Email','email','sales@vendor.com',true)}
          {inp('City','city','e.g. Kathmandu',true)}
        </div>
      </div>
      <div>
        <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Address</label>
        <textarea rows={2} value={data.address} onChange={e=>onChange('address',e.target.value)} placeholder="Street, Ward, District"
          className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400 resize-none" />
      </div>
      <div>
        <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Star Rating</label>
        <div className="flex gap-1">
          {[1,2,3,4,5].map(n=>(
            <button key={n} type="button" onClick={()=>onChange('starRating', n===data.starRating?0:n)} className="text-2xl leading-none">
              <span className={n<=data.starRating?'text-amber-400':'text-stone-200'}>★</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 3 — Financial & Contract
// ─────────────────────────────────────────────────────────────────────────────
interface S3 { vatPan:string;tdsApplicable:boolean;tdsRateOverride:number;bankName:string;accountNumber:string;contractStart:string;contractEnd:string;paymentTerms:string;currency:string;internalRating:number; }
function Step3({ data, globalTdsRate, onChange }: { data: S3; globalTdsRate: number | null; onChange:(k:keyof S3,v:any)=>void }) {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-[10px] font-bold tracking-widest text-stone-400 uppercase mb-3">Tax Registration</p>
        <div className="grid grid-cols-2 gap-3 items-end">
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">VAT/PAN Number <span className="text-red-500">*</span></label>
            <input type="text" value={data.vatPan} onChange={e=>onChange('vatPan',e.target.value)} placeholder="123456789"
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
          </div>
          <div className="flex items-center gap-4">
            <div>
              <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">TDS Applicable</label>
              <button type="button" onClick={()=>{ const next=!data.tdsApplicable; onChange('tdsApplicable',next); if(next && data.tdsRateOverride===0 && globalTdsRate!=null) onChange('tdsRateOverride',globalTdsRate); }}
                className={cn('relative inline-flex h-6 w-11 rounded-full transition-colors', data.tdsApplicable?'bg-emerald-500':'bg-stone-300')}>
                <span className={cn('inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow transition-transform', data.tdsApplicable?'translate-x-5':'translate-x-0.5')} />
              </button>
            </div>
            {data.tdsApplicable && (
              <div>
                <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">
                  TDS Rate %
                  {globalTdsRate != null && (
                    <span className="text-stone-400 font-normal ml-1">(policy default: {globalTdsRate}%)</span>
                  )}
                </label>
                <input type="number" step="0.5" min="0"
                  value={data.tdsRateOverride === 0 ? '' : data.tdsRateOverride}
                  onChange={e => onChange('tdsRateOverride', e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)}
                  placeholder={globalTdsRate != null ? String(globalTdsRate) : 'e.g. 1.5'}
                  className="w-24 border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
              </div>
            )}
          </div>
        </div>
      </div>
      <div>
        <p className="text-[10px] font-bold tracking-widest text-stone-400 uppercase mb-3">Bank Details</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Bank Name <span className="text-red-500">*</span></label>
            <input type="text" value={data.bankName} onChange={e=>onChange('bankName',e.target.value)} placeholder="e.g. NIC Asia Bank"
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Account Number <span className="text-red-500">*</span></label>
            <input type="text" value={data.accountNumber} onChange={e=>onChange('accountNumber',e.target.value)} placeholder="0123456789012"
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
          </div>
        </div>
      </div>
      <div>
        <p className="text-[10px] font-bold tracking-widest text-stone-400 uppercase mb-3">Contract Terms</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Contract Start <span className="text-red-500">*</span></label>
            <input type="date" value={data.contractStart} onChange={e=>onChange('contractStart',e.target.value)}
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Contract End <span className="text-red-500">*</span></label>
            <input type="date" value={data.contractEnd} onChange={e=>onChange('contractEnd',e.target.value)}
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 mt-3">
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Payment Terms</label>
            <select value={data.paymentTerms} onChange={e=>onChange('paymentTerms',e.target.value)}
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-stone-400">
              {['Net 7','Net 15','Net 30','Net 45','Net 60','Advance','On Delivery'].map(t=><option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Currency</label>
            <select value={data.currency} onChange={e=>onChange('currency',e.target.value)}
              className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-stone-400">
              {['NPR','USD','EUR','GBP','INR'].map(c=><option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">Internal Rating</label>
            <div className="flex gap-0.5 mt-2">
              {[1,2,3,4,5].map(n=>(
                <button key={n} type="button" onClick={()=>onChange('internalRating',n===data.internalRating?0:n)} className="text-xl leading-none">
                  <span className={n<=data.internalRating?'text-amber-400':'text-stone-200'}>★</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 4 — Products & Rates
// ─────────────────────────────────────────────────────────────────────────────
interface S4 {
  roomTypeRates: RoomTypeRate[];
  mealExtraServices: MealExtraService[];
  childPricing: ChildBracket[];
  marketPricingEnabled: boolean;
  marketPricing: Array<{market:string;currency:string;markup:number}>;
  rateSeasons: RateSeason[];
  cancellationPolicy: CancellationTier[];
  inclusionTags: InclusionTag[];
  singleSupplementPct: number;
  extraBedRate: number;
  focEveryNRooms: number;
  additionalProducts: AdditionalProduct[];
}

const TIER_COLS = ['Single','Double','Extra Bed'] as const;
const TIERS = [
  { key: 'nettPayable', label: 'NETT PAYABLE', color: 'text-stone-600' },
  { key: 'fit',         label: 'FIT (D1-05)',  color: 'text-amber-600' },
  { key: 'git',         label: 'GIT (06+)',    color: 'text-blue-600'  },
] as const;

function Step4({ data, onChange, inventoryRoomTypes }: { data: S4; onChange: (k: keyof S4, v: any) => void; inventoryRoomTypes: RoomTypeInventory[] }) {

  const addRoomType = (name?: string) => {
    onChange('roomTypeRates', [
      ...data.roomTypeRates,
      { roomTypeName: name ?? 'Standard Room', nettPayable: {}, fit: {}, git: {} },
    ]);
  };

  const addedRoomNames = new Set(data.roomTypeRates.map(r => r.roomTypeName));
  const removeRoomType = (i: number) => onChange('roomTypeRates', data.roomTypeRates.filter((_,j)=>j!==i));
  const setRoomName = (i: number, v: string) => {
    const updated = [...data.roomTypeRates];
    updated[i] = { ...updated[i], roomTypeName: v };
    onChange('roomTypeRates', updated);
  };
  const setRoomRate = (i: number, tier: 'nettPayable'|'fit'|'git', col: string, v: number) => {
    const updated = [...data.roomTypeRates];
    updated[i] = { ...updated[i], [tier]: { ...updated[i][tier], [col]: v } };
    onChange('roomTypeRates', updated);
  };

  const [mealTab, setMealTab] = useState<'All'|'Meal'|'Logistics'|'Wellness'|'Activity'|'Other'>('All');
  const [customName, setCustomName] = useState('');

  const addMealService = (name: string) => {
    if (data.mealExtraServices.find(s=>s.name===name)) return;
    onChange('mealExtraServices', [...data.mealExtraServices, { name, unit:'Per Person', nettRate:0, fitRate:0, gitRate:0, mandatory:false }]);
  };
  const addCustomService = () => {
    if (!customName.trim()) return;
    addMealService(customName.trim());
    setCustomName('');
  };
  const removeMealService = (i: number) => onChange('mealExtraServices', data.mealExtraServices.filter((_,j)=>j!==i));
  const updateMealService = (i: number, k: keyof MealExtraService, v: any) => {
    const updated = [...data.mealExtraServices];
    updated[i] = { ...updated[i], [k]: v };
    onChange('mealExtraServices', updated);
  };

  const filteredTemplates = mealTab === 'All'
    ? MEAL_SERVICE_TEMPLATES
    : MEAL_SERVICE_TEMPLATES.filter(t => t.cat === mealTab);

  const addBracket = () => onChange('childPricing', [...data.childPricing, { label:'Child', ageFrom:3, ageTo:11, fitPct:50, gitPct:50 }]);
  const removeBracket = (i:number) => onChange('childPricing', data.childPricing.filter((_,j)=>j!==i));
  const setBracket = (i:number, k:keyof ChildBracket, v:any) => {
    const updated=[...data.childPricing]; updated[i]={...updated[i],[k]:v}; onChange('childPricing',updated);
  };

  const addSeason = () => onChange('rateSeasons', [...data.rateSeasons, { name:'', dateFrom:'', dateTo:'', multiplier:1 }]);
  const removeSeason = (i:number) => onChange('rateSeasons', data.rateSeasons.filter((_,j)=>j!==i));
  const setSeason = (i:number, k:keyof RateSeason, v:any) => {
    const updated=[...data.rateSeasons]; updated[i]={...updated[i],[k]:v}; onChange('rateSeasons',updated);
  };

  const addCancelTier = () => onChange('cancellationPolicy', [...data.cancellationPolicy, { daysBeforeArrival:0, chargePct:100, note:'' }]);
  const removeCancelTier = (i:number) => onChange('cancellationPolicy', data.cancellationPolicy.filter((_,j)=>j!==i));
  const setCancelTier = (i:number, k:keyof CancellationTier, v:any) => {
    const updated=[...data.cancellationPolicy]; updated[i]={...updated[i],[k]:v}; onChange('cancellationPolicy',updated);
  };

  const DEFAULT_TAGS = ['Breakfast','Wi-Fi','Airport Transfer','Tour Guide','Entrance Fees','Lunch','Dinner','Taxes'];
  const toggleTag = (label:string) => {
    const existing = data.inclusionTags.find(t=>t.label===label);
    if (existing) {
      onChange('inclusionTags', data.inclusionTags.map(t=>t.label===label?{...t,included:!t.included}:t));
    } else {
      onChange('inclusionTags', [...data.inclusionTags, { label, included:true }]);
    }
  };

  const numInput = (val:number, cb:(v:number)=>void, w='w-full') => (
    <input type="number" min={0}
      value={val === 0 ? '' : val}
      placeholder="0"
      onChange={e => cb(e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)}
      className={cn(w,'border border-stone-200 rounded px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-1 focus:ring-stone-400')} />
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-xl border border-blue-100">
        <span className="text-lg">🗂️</span>
        <div>
          <p className="text-sm font-semibold text-stone-800">Room &amp; Meal Rate Card</p>
          <p className="text-xs text-stone-500">Define room rates by meal plan. Seasonal multipliers are applied automatically.</p>
        </div>
      </div>

      <Section emoji="🛏️" title="Room Categories & Tiered Rates" badge={`${data.roomTypeRates.length} types`}>
        {inventoryRoomTypes.length > 0 && (
          <div className="mb-4">
            <p className="text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-2">⚡ Quick Add from Inventory</p>
            <div className="flex flex-wrap gap-1.5">
              {inventoryRoomTypes.map(rt => {
                const already = addedRoomNames.has(rt.name);
                return (
                  <button key={rt.id} type="button"
                    onClick={() => !already && addRoomType(rt.name)}
                    disabled={already}
                    className={cn(
                      'text-xs px-2.5 py-1 rounded-full border transition-colors',
                      already
                        ? 'bg-emerald-100 border-emerald-300 text-emerald-700 cursor-default'
                        : 'border-stone-200 text-stone-700 hover:bg-stone-50 cursor-pointer',
                    )}>
                    {already ? '✓ ' : '+ '}{rt.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="flex justify-end mb-3">
          <button type="button" onClick={() => addRoomType()}
            className="text-xs bg-stone-900 text-white px-3 py-1.5 rounded-lg hover:bg-stone-700 transition-colors">
            + Add Custom Room Type
          </button>
        </div>
        {data.roomTypeRates.length === 0 && (
          <p className="text-sm text-stone-400 text-center py-4">No room types added yet. Quick-add from inventory above or add a custom one.</p>
        )}
        <div className="space-y-4">
          {data.roomTypeRates.map((rt, i) => (
            <div key={i} className="border border-stone-200 rounded-lg overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2 bg-stone-50 border-b border-stone-200">
                <input value={rt.roomTypeName} onChange={e=>setRoomName(i,e.target.value)}
                  className="flex-1 border border-stone-200 rounded px-2 py-1 text-sm font-medium bg-white focus:outline-none focus:ring-1 focus:ring-stone-400" />
                <button type="button" onClick={()=>removeRoomType(i)} className="text-red-400 hover:text-red-600">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-white border-b border-stone-100">
                    <th className="text-left px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Tier</th>
                    {TIER_COLS.map(c=><th key={c} className="text-center px-2 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {TIERS.map(({ key, label, color }) => (
                    <tr key={key} className="border-b border-stone-50">
                      <td className={cn('px-3 py-2 text-[11px] font-bold uppercase', color)}>{label}</td>
                      {TIER_COLS.map(col=>(
                        <td key={col} className="px-2 py-1.5">
                          {numInput(rt[key][col]??0, v=>setRoomRate(i,key,col,v))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </Section>

      <Section emoji="🍽️" title="Meals & Extra Services" badge={data.mealExtraServices.length>0?`${data.mealExtraServices.length} items`:undefined} defaultOpen={false}>
        <div className="mb-3">
          <div className="flex items-center gap-1.5 mb-2">
            <span className="text-xs font-semibold text-stone-600">⚡ Quick Add from Templates</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {(['All','Meal','Logistics','Wellness','Activity','Other'] as const).map(t=>(
              <button key={t} type="button" onClick={()=>setMealTab(t)}
                className={cn('text-xs px-3 py-1 rounded-full border transition-colors',
                  mealTab===t?'bg-stone-900 text-white border-stone-900':'border-stone-200 text-stone-600 hover:bg-stone-50')}>
                {t}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {filteredTemplates.map(t=>(
              <button key={t.label} type="button" onClick={()=>addMealService(t.label)}
                className={cn(
                  'text-xs px-2.5 py-1 rounded-full border transition-colors flex items-center gap-1',
                  data.mealExtraServices.find(s=>s.name===t.label)
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-700'
                    : 'border-stone-200 text-stone-700 hover:bg-stone-50',
                )}>
                <span>{t.emoji}</span>{t.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2 mt-3">
            <button type="button" onClick={addCustomService}
              className="text-xs bg-stone-900 text-white px-3 py-1.5 rounded-lg hover:bg-stone-700 whitespace-nowrap">
              + Custom Service
            </button>
            <input value={customName} onChange={e=>setCustomName(e.target.value)}
              onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addCustomService();}}}
              placeholder="Custom service name…"
              className="flex-1 border border-stone-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-stone-400" />
          </div>
        </div>

        {data.mealExtraServices.length > 0 && (
          <div className="border border-stone-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200">
                  <th className="text-left px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Service Name</th>
                  <th className="text-center px-2 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Unit</th>
                  <th className="text-center px-2 py-2 text-[10px] font-bold tracking-widest text-amber-500 uppercase">Nett</th>
                  <th className="text-center px-2 py-2 text-[10px] font-bold tracking-widest text-orange-500 uppercase">FIT</th>
                  <th className="text-center px-2 py-2 text-[10px] font-bold tracking-widest text-blue-500 uppercase">GIT</th>
                  <th className="text-center px-2 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Mand.</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {data.mealExtraServices.map((s,i)=>(
                  <tr key={i} className="border-b border-stone-100">
                    <td className="px-2 py-1.5">
                      <input value={s.name} onChange={e=>updateMealService(i,'name',e.target.value)}
                        className="w-full border border-stone-200 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-stone-400" />
                    </td>
                    <td className="px-1 py-1.5">
                      <select value={s.unit} onChange={e=>updateMealService(i,'unit',e.target.value)}
                        className="w-full border border-stone-200 rounded px-1 py-1 text-xs bg-white focus:outline-none">
                        {['Per Person','Per Room','Per Transfer','Flat'].map(u=><option key={u}>{u}</option>)}
                      </select>
                    </td>
                    <td className="px-1 py-1.5">{numInput(s.nettRate, v=>updateMealService(i,'nettRate',v))}</td>
                    <td className="px-1 py-1.5">{numInput(s.fitRate,  v=>updateMealService(i,'fitRate', v))}</td>
                    <td className="px-1 py-1.5">{numInput(s.gitRate,  v=>updateMealService(i,'gitRate', v))}</td>
                    <td className="px-2 py-1.5 text-center">
                      <input type="checkbox" checked={s.mandatory} onChange={e=>updateMealService(i,'mandatory',e.target.checked)}
                        className="w-4 h-4 accent-stone-900 cursor-pointer" />
                    </td>
                    <td className="px-1 py-1.5 text-center">
                      <button type="button" onClick={()=>removeMealService(i)} className="text-red-400 hover:text-red-600">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section emoji="👶" title="Child Pricing Policy" badge={data.childPricing.length>0?`${data.childPricing.length} brackets`:undefined} defaultOpen={false}>
        <button type="button" onClick={addBracket}
          className="mb-3 text-xs bg-stone-900 text-white px-3 py-1.5 rounded-lg hover:bg-stone-700">
          + Add Bracket
        </button>
        {data.childPricing.map((b,i)=>(
          <div key={i} className="flex items-center gap-2 mb-2 flex-wrap">
            <input value={b.label} onChange={e=>setBracket(i,'label',e.target.value)} placeholder="Label"
              className="flex-1 min-w-[100px] border border-stone-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-stone-400" />
            <div className="flex items-center gap-1 text-xs text-stone-500">
              Age <input type="number" value={b.ageFrom === 0 ? '' : b.ageFrom} placeholder="0" onChange={e=>setBracket(i,'ageFrom', e.target.value==='' ? 0 : +e.target.value)} className="w-12 border border-stone-200 rounded px-1 py-1.5 text-sm text-center focus:outline-none" />
              – <input type="number" value={b.ageTo === 0 ? '' : b.ageTo} placeholder="0" onChange={e=>setBracket(i,'ageTo', e.target.value==='' ? 0 : +e.target.value)} className="w-12 border border-stone-200 rounded px-1 py-1.5 text-sm text-center focus:outline-none" />
            </div>
            <div className="flex items-center gap-1 text-xs text-stone-500">
              FIT% <input type="number" value={b.fitPct === 0 ? '' : b.fitPct} placeholder="0" onChange={e=>setBracket(i,'fitPct', e.target.value==='' ? 0 : +e.target.value)} className="w-14 border border-stone-200 rounded px-1 py-1.5 text-sm text-center focus:outline-none" />
            </div>
            <div className="flex items-center gap-1 text-xs text-stone-500">
              GIT% <input type="number" value={b.gitPct === 0 ? '' : b.gitPct} placeholder="0" onChange={e=>setBracket(i,'gitPct', e.target.value==='' ? 0 : +e.target.value)} className="w-14 border border-stone-200 rounded px-1 py-1.5 text-sm text-center focus:outline-none" />
            </div>
            <button type="button" onClick={()=>removeBracket(i)} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
          </div>
        ))}
      </Section>

      <Section emoji="🌍" title="Market-Specific Pricing" badge={data.marketPricingEnabled?'ON':'OFF'} defaultOpen={false}>
        <div className="flex items-center gap-3 mb-3">
          <button type="button" onClick={()=>onChange('marketPricingEnabled',!data.marketPricingEnabled)}
            className={cn('relative inline-flex h-6 w-11 rounded-full transition-colors', data.marketPricingEnabled?'bg-emerald-500':'bg-stone-300')}>
            <span className={cn('inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow transition-transform', data.marketPricingEnabled?'translate-x-5':'translate-x-0.5')} />
          </button>
          <span className="text-sm text-stone-600">{data.marketPricingEnabled ? 'Enabled' : 'Disabled'}</span>
        </div>
        {data.marketPricingEnabled && (
          <>
            {data.marketPricing.map((m,i)=>(
              <div key={i} className="flex items-center gap-2 mb-2">
                <input value={m.market} onChange={e=>{const u=[...data.marketPricing];u[i]={...u[i],market:e.target.value};onChange('marketPricing',u);}} placeholder="Market (e.g. Europe)"
                  className="flex-1 border border-stone-200 rounded px-2 py-1.5 text-sm focus:outline-none" />
                <select value={m.currency} onChange={e=>{const u=[...data.marketPricing];u[i]={...u[i],currency:e.target.value};onChange('marketPricing',u);}}
                  className="border border-stone-200 rounded px-2 py-1.5 text-sm bg-white focus:outline-none">
                  {['NPR','USD','EUR','GBP'].map(c=><option key={c}>{c}</option>)}
                </select>
                <input type="number" value={m.markup === 0 ? '' : m.markup} placeholder="Markup %" onChange={e=>{const u=[...data.marketPricing];u[i]={...u[i],markup:e.target.value===''?0:+e.target.value};onChange('marketPricing',u);}}
                  className="w-20 border border-stone-200 rounded px-2 py-1.5 text-sm text-center focus:outline-none" />
                <button type="button" onClick={()=>onChange('marketPricing',data.marketPricing.filter((_,j)=>j!==i))} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
              </div>
            ))}
            <button type="button" onClick={()=>onChange('marketPricing',[...data.marketPricing,{market:'',currency:'USD',markup:0}])}
              className="text-xs bg-stone-900 text-white px-3 py-1.5 rounded-lg hover:bg-stone-700">+ Add Market</button>
          </>
        )}
      </Section>

      <Section emoji="📅" title="Rate Seasons" badge={data.rateSeasons.length>0?`${data.rateSeasons.length} seasons`:undefined} defaultOpen={false}>
        <button type="button" onClick={addSeason} className="mb-3 text-xs bg-stone-900 text-white px-3 py-1.5 rounded-lg hover:bg-stone-700">+ Add Season</button>
        {data.rateSeasons.map((s,i)=>(
          <div key={i} className="flex items-center gap-2 mb-2 flex-wrap">
            <input value={s.name} onChange={e=>setSeason(i,'name',e.target.value)} placeholder="Season name"
              className="flex-1 min-w-[100px] border border-stone-200 rounded px-2 py-1.5 text-sm focus:outline-none" />
            <input type="date" value={s.dateFrom} onChange={e=>setSeason(i,'dateFrom',e.target.value)}
              className="border border-stone-200 rounded px-2 py-1.5 text-sm focus:outline-none" />
            <span className="text-stone-400 text-xs">to</span>
            <input type="date" value={s.dateTo} onChange={e=>setSeason(i,'dateTo',e.target.value)}
              className="border border-stone-200 rounded px-2 py-1.5 text-sm focus:outline-none" />
            <div className="flex items-center gap-1 text-xs text-stone-500">
              ×<input type="number" step="0.01" value={s.multiplier === 0 ? '' : s.multiplier} placeholder="1" onChange={e=>setSeason(i,'multiplier',e.target.value===''?0:+e.target.value)}
                className="w-16 border border-stone-200 rounded px-2 py-1.5 text-sm text-center focus:outline-none" />
            </div>
            <button type="button" onClick={()=>removeSeason(i)} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
          </div>
        ))}
      </Section>

      <Section emoji="📋" title="Cancellation & Payment Policy" defaultOpen={false}>
        <button type="button" onClick={addCancelTier} className="mb-3 text-xs bg-stone-900 text-white px-3 py-1.5 rounded-lg hover:bg-stone-700">+ Add Tier</button>
        {data.cancellationPolicy.map((t,i)=>(
          <div key={i} className="flex items-center gap-2 mb-2 flex-wrap">
            <div className="flex items-center gap-1 text-xs text-stone-500">
              <input type="number" value={t.daysBeforeArrival === 0 ? '' : t.daysBeforeArrival} placeholder="0" onChange={e=>setCancelTier(i,'daysBeforeArrival',e.target.value===''?0:+e.target.value)}
                className="w-14 border border-stone-200 rounded px-2 py-1.5 text-sm text-center focus:outline-none" /> days before
            </div>
            <div className="flex items-center gap-1 text-xs text-stone-500">
              charge <input type="number" value={t.chargePct === 0 ? '' : t.chargePct} placeholder="0" onChange={e=>setCancelTier(i,'chargePct',e.target.value===''?0:+e.target.value)}
                className="w-14 border border-stone-200 rounded px-2 py-1.5 text-sm text-center focus:outline-none" />%
            </div>
            <input value={t.note} onChange={e=>setCancelTier(i,'note',e.target.value)} placeholder="Note"
              className="flex-1 border border-stone-200 rounded px-2 py-1.5 text-sm focus:outline-none" />
            <button type="button" onClick={()=>removeCancelTier(i)} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
          </div>
        ))}
      </Section>

      <Section emoji="✅" title="Inclusions & Exclusions"
        badge={`${data.inclusionTags.filter(t=>t.included).length} tags`} defaultOpen={false}>
        <div className="flex flex-wrap gap-2">
          {DEFAULT_TAGS.map(tag=>{
            const found = data.inclusionTags.find(t=>t.label===tag);
            const on    = found?.included ?? false;
            return (
              <button key={tag} type="button" onClick={()=>toggleTag(tag)}
                className={cn('text-xs px-3 py-1.5 rounded-full border transition-colors',
                  on ? 'bg-emerald-100 border-emerald-300 text-emerald-700' : 'border-stone-200 text-stone-600 hover:bg-stone-50')}>
                {on ? '✓ ' : '+ '}{tag}
              </button>
            );
          })}
        </div>
      </Section>

      <Section emoji="💰" title="Supplements & FOC" defaultOpen={false}>
        <div className="grid grid-cols-3 gap-3">
          {([
            { label: 'Single Supplement %', key: 'singleSupplementPct' as const },
            { label: 'Extra Bed (NPR)',      key: 'extraBedRate'        as const },
            { label: 'FOC Every N Rooms',   key: 'focEveryNRooms'      as const },
          ]).map(({ label, key }) => (
            <div key={key}>
              <label className="block text-[10px] font-semibold text-stone-500 uppercase tracking-wider mb-1">{label}</label>
              <input type="number" min={0} value={(data[key] as number) === 0 ? '' : data[key]}
                placeholder="0"
                onChange={e=>onChange(key, e.target.value===''?0:parseFloat(e.target.value)||0)}
                className="w-full border border-stone-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
            </div>
          ))}
        </div>
      </Section>

      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-stone-50 border-b border-stone-100">
          <p className="text-sm font-semibold text-stone-800">Additional Products &amp; Services</p>
          <p className="text-xs text-stone-500">Add any extra offerings not covered above.</p>
        </div>
        <div className="px-4 pb-4 pt-3">
          {data.additionalProducts.length > 0 && (
            <div className="mb-3 space-y-1.5">
              {data.additionalProducts.map((p,i)=>(
                <div key={i} className="flex items-center gap-2 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 text-sm">
                  <span className="font-medium text-stone-700 flex-1">{p.name}</span>
                  <span className="text-stone-400 text-xs">{p.unit}</span>
                  <span className="text-stone-500 text-xs font-mono">FIT {p.fitRate} / GIT {p.gitRate}</span>
                  <span className="text-stone-400 text-xs">{p.currency}</span>
                  <button type="button" onClick={()=>onChange('additionalProducts',data.additionalProducts.filter((_,j)=>j!==i))} className="text-red-400 hover:text-red-600 ml-1">×</button>
                </div>
              ))}
            </div>
          )}
          <AddProductForm onAdd={p=>onChange('additionalProducts',[...data.additionalProducts,p])} />
        </div>
      </div>
    </div>
  );
}

function AddProductForm({ onAdd }: { onAdd: (p: AdditionalProduct) => void }) {
  const [form, setForm] = useState<AdditionalProduct>({ name:'', unit:'Per Person', currency:'NPR', fitRate:0, gitRate:0 });
  const submit = () => { if (!form.name.trim()) return; onAdd({ ...form }); setForm({ name:'', unit:'Per Person', currency:'NPR', fitRate:0, gitRate:0 }); };
  return (
    <div className="border border-stone-200 rounded-lg p-3">
      <p className="text-xs font-semibold text-stone-600 mb-2">Add New Product</p>
      <div className="grid grid-cols-3 gap-2 mb-2">
        <div className="col-span-3">
          <label className="block text-[10px] text-stone-500 uppercase tracking-wider mb-1">Product Name <span className="text-red-500">*</span></label>
          <input value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="e.g. Extra Bed, Airport Transfer"
            className="w-full border border-stone-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
        </div>
        <div>
          <label className="block text-[10px] text-stone-500 uppercase tracking-wider mb-1">Unit</label>
          <select value={form.unit} onChange={e=>setForm(f=>({...f,unit:e.target.value}))}
            className="w-full border border-stone-200 rounded-lg px-2 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-stone-400">
            {['Per Person','Per Room','Per Transfer','Per Day','Flat'].map(u=><option key={u}>{u}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] text-stone-500 uppercase tracking-wider mb-1">FIT Rate</label>
          <input type="number" min={0} value={form.fitRate === 0 ? '' : form.fitRate} placeholder="0" onChange={e=>setForm(f=>({...f,fitRate:e.target.value===''?0:+e.target.value||0}))}
            className="w-full border border-stone-200 rounded-lg px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
        </div>
        <div>
          <label className="block text-[10px] text-stone-500 uppercase tracking-wider mb-1">GIT Rate</label>
          <input type="number" min={0} value={form.gitRate === 0 ? '' : form.gitRate} placeholder="0" onChange={e=>setForm(f=>({...f,gitRate:e.target.value===''?0:+e.target.value||0}))}
            className="w-full border border-stone-200 rounded-lg px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400" />
        </div>
      </div>
      <button type="button" onClick={submit}
        className="w-full bg-stone-900 hover:bg-stone-700 text-white text-sm font-medium py-2 rounded-lg transition-colors">
        + Add Product
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 5 — Compliance
// ─────────────────────────────────────────────────────────────────────────────
const COMPLIANCE_DOCS = [
  { key: 'docPanVat',          label: 'PAN / VAT Registration' },
  { key: 'docCompanyReg',      label: 'Company Registration' },
  { key: 'docTaxClearance',    label: 'Tax Clearance Certificate' },
  { key: 'docMasterAgreement', label: 'Signed Master Agreement' },
  { key: 'docBusinessLicense', label: 'Business License' },
] as const;
type DocKey = typeof COMPLIANCE_DOCS[number]['key'];

function Step5({ docs, onChange }: { docs: Partial<Record<DocKey,string>>; onChange:(k:DocKey,v:string)=>void }) {
  return (
    <div>
      <div className="bg-stone-50 rounded-xl p-4 mb-4 border border-stone-100">
        <p className="text-sm font-semibold text-stone-800">Upload KYC &amp; Compliance</p>
        <p className="text-xs text-stone-500 mt-0.5">At least VAT/PAN registration is required for active status.</p>
      </div>
      <div className="border border-stone-200 rounded-xl overflow-hidden divide-y divide-stone-100">
        {COMPLIANCE_DOCS.map(({ key, label }) => (
          <div key={key} className="flex items-center justify-between px-5 py-4">
            <span className="text-sm text-stone-700">{label}</span>
            <label className="cursor-pointer text-sm flex items-center gap-1.5">
              {docs[key]
                ? <span className="text-emerald-600 font-medium text-xs truncate max-w-[130px]">{docs[key]?.split('/').pop()}</span>
                : <span className="text-stone-400 hover:text-stone-700 transition-colors">Choose File…</span>
              }
              <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png"
                onChange={e=>{ const f=e.target.files?.[0]; if(f) onChange(key, f.name); }} />
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Partner Groups Modal
// ─────────────────────────────────────────────────────────────────────────────
const GROUP_COLORS = ['#6366f1','#10b981','#f59e0b','#ef4444','#8b5cf6','#06b6d4','#f97316','#84cc16'];

function PartnerGroupsModal({ open, onClose, categories }: {
  open: boolean; onClose: () => void; categories: VendorCategory[];
}) {
  const [activeCatId, setActiveCatId] = useState(categories[0]?.id ?? '');
  const [groups, setGroups] = useState<Record<string, PartnerGroup[]>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  // FIX: surface save errors to the user instead of silently swallowing them
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    partnerGroupApi.listAll()
      .then(all => {
        const grouped: Record<string, PartnerGroup[]> = {};
        all.forEach((g: any) => {
          if (!grouped[g.categoryId]) grouped[g.categoryId] = [];
          grouped[g.categoryId].push(g);
        });
        setGroups(grouped);
      })
      .finally(() => setLoading(false));
  }, [open]);

  const activeCat = categories.find(c => c.id === activeCatId);
  const activeCatMeta = activeCat ? (CATEGORY_META[activeCat.name] ?? { emoji:'🏢', bg:'bg-stone-100' }) : null;
  const catGroups = groups[activeCatId] ?? [];

  const addGroup = () => {
    const newGroup: PartnerGroup = {
      id: `new-${Date.now()}`, name: 'New Group', color: GROUP_COLORS[catGroups.length % GROUP_COLORS.length],
      description: '', baseCommPct: 10, payTermsDays: 30, creditLimitNpr: 100000,
      code: `${PREFIXES[activeCat?.name ?? ''] ?? 'GRP'}-G${catGroups.length + 1}`,
    };
    setGroups(g => ({ ...g, [activeCatId]: [...catGroups, newGroup] }));
  };

  const updateGroup = (id: string, k: keyof PartnerGroup, v: any) => {
    setGroups(g => ({
      ...g,
      [activeCatId]: catGroups.map(grp => grp.id === id ? { ...grp, [k]: v } : grp),
    }));
  };

  const removeGroup = (id: string) => {
    setGroups(g => ({ ...g, [activeCatId]: catGroups.filter(grp => grp.id !== id) }));
  };

  const saveAll = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await partnerGroupApi.saveAll(groups);
      onClose();
    } catch (e: any) {
      // FIX: was silently swallowing errors — now surfaces the real message
      setSaveError(e instanceof Error ? e.message : 'Failed to save groups. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl mx-4 flex flex-col max-h-[88vh] overflow-hidden">
        <div className="px-6 pt-6 pb-4 border-b border-stone-100 flex-shrink-0">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-semibold text-stone-900">Partner Groups &amp; Contracts</h2>
              <p className="text-xs text-stone-400 font-mono mt-0.5">Category-specific partner groups with commission, credit limits &amp; payment terms</p>
            </div>
            <button onClick={onClose} className="text-stone-400 hover:text-stone-700"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex flex-wrap gap-2 mt-4">
            {categories.map(cat => {
              const meta = CATEGORY_META[cat.name] ?? { emoji:'🏢', bg:'bg-stone-100' };
              const active = cat.id === activeCatId;
              const count = (groups[cat.id] ?? []).length;
              return (
                <button key={cat.id} type="button" onClick={() => setActiveCatId(cat.id)}
                  className={cn('flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border-2 transition-all',
                    active ? 'border-stone-900 bg-stone-50 text-stone-900 font-semibold' : 'border-stone-200 text-stone-600 hover:border-stone-300')}>
                  <span>{meta.emoji}</span>{cat.name} {count>0 && <span className="font-bold">{count}</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center h-24 text-stone-400 text-sm">Loading…</div>
          ) : (
            <>
              {activeCat && (
                <div className="flex items-center gap-2 mb-4">
                  <span className="text-xl">{activeCatMeta?.emoji}</span>
                  <div>
                    <p className="text-sm font-semibold text-stone-800">{activeCat.name} Groups</p>
                    <p className="text-xs text-stone-500">{catGroups.length} partner groups configured</p>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                {catGroups.map(g => (
                  <div key={g.id} className="border border-stone-200 rounded-xl p-4 bg-white relative">
                    <button type="button" onClick={()=>removeGroup(g.id)}
                      className="absolute top-3 right-3 text-stone-300 hover:text-red-500 transition-colors">
                      <X className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-2 mb-3">
                      <div className="w-4 h-4 rounded-full border border-stone-200" style={{ background: g.color }} />
                      <input value={g.name} onChange={e=>updateGroup(g.id,'name',e.target.value)}
                        className="flex-1 font-semibold text-stone-800 text-sm bg-transparent border-b border-transparent hover:border-stone-300 focus:border-stone-500 focus:outline-none pb-0.5" />
                      <span className="text-[10px] bg-stone-100 px-1.5 py-0.5 rounded font-mono text-stone-600">{g.code}</span>
                    </div>
                    <input value={g.description} onChange={e=>updateGroup(g.id,'description',e.target.value)}
                      placeholder="Description…"
                      className="w-full text-xs text-stone-500 bg-transparent border-b border-transparent hover:border-stone-200 focus:border-stone-400 focus:outline-none mb-3 pb-0.5" />
                    <div className="grid grid-cols-3 gap-2 bg-stone-50 rounded-lg p-3">
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1">Base Comm.</p>
                        <div className="flex items-center gap-0.5">
                          <input type="number" min={0} value={g.baseCommPct === 0 ? '' : g.baseCommPct} placeholder="0" onChange={e=>updateGroup(g.id,'baseCommPct',e.target.value===''?0:+e.target.value)}
                            className="w-12 text-sm font-bold text-stone-800 bg-transparent border-b border-stone-300 focus:outline-none text-center" />
                          <span className="text-sm font-bold text-stone-800">%</span>
                        </div>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1">Pay Terms</p>
                        <div className="flex items-center gap-0.5">
                          <span className="text-sm font-bold text-stone-800">Net</span>
                          <input type="number" min={0} value={g.payTermsDays === 0 ? '' : g.payTermsDays} placeholder="0" onChange={e=>updateGroup(g.id,'payTermsDays',e.target.value===''?0:+e.target.value)}
                            className="w-12 text-sm font-bold text-stone-800 bg-transparent border-b border-stone-300 focus:outline-none text-center" />
                        </div>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1">Credit NPR</p>
                        <input type="number" min={0} value={g.creditLimitNpr === 0 ? '' : g.creditLimitNpr} placeholder="0" onChange={e=>updateGroup(g.id,'creditLimitNpr',e.target.value===''?0:+e.target.value)}
                          className="w-full text-sm font-bold text-stone-800 bg-transparent border-b border-stone-300 focus:outline-none text-center" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-stone-100 flex-shrink-0">
          <div className="flex flex-col gap-1">
            <button type="button" onClick={addGroup}
              className="flex items-center gap-1.5 text-sm font-medium text-stone-700 border border-stone-200 px-4 py-2 rounded-lg hover:bg-stone-50 transition-colors">
              <Plus className="w-4 h-4" /> Add Group
            </button>
            {/* FIX: show save errors in the modal footer */}
            {saveError && (
              <p className="text-xs text-red-600 max-w-xs">{saveError}</p>
            )}
          </div>
          <button type="button" onClick={saveAll} disabled={saving}
            className="bg-stone-900 hover:bg-stone-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-40">
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Dialog
// ─────────────────────────────────────────────────────────────────────────────
const EMPTY_S2: S2 = { name:'',contactPerson:'',position:'',phone:'',whatsapp:'',email:'',city:'',address:'',starRating:0 };
const EMPTY_S3: S3 = { vatPan:'',tdsApplicable:false,tdsRateOverride:0,bankName:'',accountNumber:'',contractStart:'',contractEnd:'',paymentTerms:'Net 30',currency:'NPR',internalRating:0 };
const EMPTY_S4: S4 = { roomTypeRates:[],mealExtraServices:[],childPricing:[],marketPricingEnabled:false,marketPricing:[],rateSeasons:[],cancellationPolicy:[],inclusionTags:[],singleSupplementPct:0,extraBedRate:0,focEveryNRooms:0,additionalProducts:[] };

export interface AddVendorDialogProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSuccess: () => void;
}

export function AddVendorDialog({ open, onOpenChange, onSuccess }: AddVendorDialogProps) {
  const [step,               setStep]               = useState(1);
  const [categories,         setCategories]         = useState<VendorCategory[]>([]);
  const [partnerGroups,      setPartnerGroups]      = useState<PartnerGroup[]>([]);
  const [globalTdsRate,      setGlobalTdsRate]      = useState<number | null>(null);
  const [inventoryRoomTypes, setInventoryRoomTypes] = useState<RoomTypeInventory[]>([]);
  const [saving,             setSaving]             = useState(false);
  const [error,              setError]              = useState<string|null>(null);
  const [groupsOpen,         setGroupsOpen]         = useState(false);

  const [catId,        setCatId]        = useState('');
  const [partnerGrpId, setPartnerGrpId] = useState('');
  const [s2,           setS2]           = useState<S2>({ ...EMPTY_S2 });
  const [s3,           setS3]           = useState<S3>({ ...EMPTY_S3 });
  const [s4,           setS4]           = useState<S4>({ ...EMPTY_S4 });
  const [docs,         setDocs]         = useState<Partial<Record<DocKey,string>>>({});

  const selectedCat = categories.find(c => c.id === catId);
  const codePreview = selectedCat ? `${PREFIXES[selectedCat.name] ?? 'MSC'}-???` : '';

  useEffect(() => {
    if (!open) return;
    Promise.all([
      fetchVendorCategories().catch(() => []),
      inventoryApi.getFinancialPolicy().catch(() => null),
      inventoryApi.getRoomTypes().catch(() => []),
    ]).then(([cats, fp, roomTypes]) => {
      setCategories((cats as VendorCategory[]).filter((c: VendorCategory) => c.isActive));
      if (fp?.tdsRate != null) setGlobalTdsRate(Number(fp.tdsRate));
      setInventoryRoomTypes((roomTypes as RoomTypeInventory[]).filter((r: RoomTypeInventory) => r.isActive));
    });
  }, [open]);

  useEffect(() => {
    if (!catId) { setPartnerGroups([]); return; }
    partnerGroupApi.listByCat(catId).then(setPartnerGroups).catch(() => setPartnerGroups([]));
  }, [catId]);

  const reset = () => {
    setStep(1); setCatId(''); setPartnerGrpId('');
    setS2({ ...EMPTY_S2 }); setS3({ ...EMPTY_S3 }); setS4({ ...EMPTY_S4 }); setDocs({}); setError(null);
  };
  const close = () => { reset(); onOpenChange(false); };

  const canNext = () => { if (step === 1) return !!catId; if (step === 2) return !!s2.name.trim(); return true; };

  const handleNext = () => {
    if (!canNext()) { setError('Please complete required fields.'); return; }
    setError(null); setStep(s => s + 1);
  };

  const handleSubmit = async () => {
    setSaving(true); setError(null);
    try {
      const grp = partnerGroups.find(g => g.id === partnerGrpId);

      // FIX: strip empty strings → undefined so the backend doesn't receive ""
      // for optional string fields, which would persist empty strings to the DB
      // and can trip @IsString() + @MinLength validators on some fields.
      const payload: any = {
        categoryId: catId,
        partnerGroupId:   strOrUndef(partnerGrpId),
        partnerGroupName: grp?.name || undefined,

        // Step 2
        name:          s2.name.trim(),
        contactPerson: strOrUndef(s2.contactPerson),
        position:      strOrUndef(s2.position),
        phone:         strOrUndef(s2.phone),
        whatsapp:      strOrUndef(s2.whatsapp),
        email:         strOrUndef(s2.email),
        city:          strOrUndef(s2.city),
        address:       strOrUndef(s2.address),
        starRating:    s2.starRating || undefined,

        // Step 3
        vatPan:           strOrUndef(s3.vatPan),
        tdsApplicable:    s3.tdsApplicable,
        tdsRateOverride:  s3.tdsApplicable ? (s3.tdsRateOverride || undefined) : undefined,
        bankName:         strOrUndef(s3.bankName),
        accountNumber:    strOrUndef(s3.accountNumber),
        contractStart:    strOrUndef(s3.contractStart),
        contractEnd:      strOrUndef(s3.contractEnd),
        paymentTerms:     strOrUndef(s3.paymentTerms),
        currency:         strOrUndef(s3.currency),
        internalRating:   s3.internalRating || undefined,

        // Step 4
        roomTypeRates:        s4.roomTypeRates.length        ? s4.roomTypeRates        : undefined,
        mealExtraServices:    s4.mealExtraServices.length    ? s4.mealExtraServices    : undefined,
        childPricing:         s4.childPricing.length         ? s4.childPricing         : undefined,
        marketPricing:        s4.marketPricingEnabled && s4.marketPricing.length ? s4.marketPricing : undefined,
        rateSeasons:          s4.rateSeasons.length          ? s4.rateSeasons          : undefined,
        cancellationPolicy:   s4.cancellationPolicy.length   ? s4.cancellationPolicy   : undefined,
        inclusionTags:        s4.inclusionTags.length        ? s4.inclusionTags        : undefined,
        singleSupplementPct:  s4.singleSupplementPct         || undefined,
        extraBedRate:         s4.extraBedRate                || undefined,
        focEveryNRooms:       s4.focEveryNRooms              || undefined,
        additionalProducts:   s4.additionalProducts.length   ? s4.additionalProducts   : undefined,

        // Step 5 docs
        ...docs,
      };

      await vendorApi.create(payload);
      onSuccess(); close();
    } catch (e: any) {
      // FIX: apiClient interceptor converts Axios errors to plain Error objects,
      // so e.message holds the real server message — NOT e.response.data.message
      setError(e instanceof Error ? e.message : 'Failed to create vendor.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={close} />
        <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl mx-4 flex flex-col max-h-[90vh] overflow-hidden">
          <div className="px-6 pt-5 pb-3 flex-shrink-0">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-semibold text-stone-900">Onboard New Partner</h2>
                <p className="text-sm text-stone-400 mt-0.5">Step {step} of {STEPS.length}</p>
              </div>
              <button onClick={close} className="text-stone-400 hover:text-stone-700 transition-colors mt-0.5">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <StepIndicator current={step} />

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {error && (
              <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-2.5">{error}</div>
            )}
            {step === 1 && <Step1 categories={categories} selectedCatId={catId} partnerGroupId={partnerGrpId} partnerGroups={partnerGroups} onCatSelect={setCatId} onGroupSelect={setPartnerGrpId} />}
            {step === 2 && <Step2 data={s2} autoCode={codePreview} onChange={(k,v)=>setS2(d=>({...d,[k]:v}))} />}
            {step === 3 && <Step3 data={s3} globalTdsRate={globalTdsRate} onChange={(k,v)=>setS3(d=>({...d,[k]:v}))} />}
            {step === 4 && <Step4 data={s4} onChange={(k,v)=>setS4(d=>({...d,[k]:v}))} inventoryRoomTypes={inventoryRoomTypes} />}
            {step === 5 && <Step5 docs={docs} onChange={(k,v)=>setDocs(d=>({...d,[k]:v}))} />}
          </div>

          <div className="flex items-center justify-between px-6 py-4 border-t border-stone-100 flex-shrink-0">
            {step > 1
              ? <button type="button" onClick={()=>{setError(null);setStep(s=>s-1);}}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-200 text-sm font-medium text-stone-700 hover:bg-stone-50">
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
              : <div />
            }
            {step < STEPS.length
              ? <button type="button" onClick={handleNext} disabled={!canNext()}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed">
                  Continue <ChevronRight className="w-4 h-4" />
                </button>
              : <button type="button" onClick={handleSubmit} disabled={saving}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-700 disabled:opacity-40">
                  {saving ? 'Saving…' : 'Complete Registration'}
                </button>
            }
          </div>
        </div>
      </div>

      <PartnerGroupsModal open={groupsOpen} onClose={()=>setGroupsOpen(false)} categories={categories} />
    </>
  );
}

export { PartnerGroupsModal };