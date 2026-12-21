'use client';

import { useState, useEffect } from 'react';
import {
  Plus, X, Trash2, Info,
  BedDouble, CalendarRange, Utensils, Package, Users, ChevronRight, ChevronDown, Check,
  Clock, Mountain,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { InventoryAgentItem } from '@/lib/api/vendorApi';

import {
  // types
  S4Hotel, RoomTypeEntry, SeasonBlock, MealService, VendorPackage,
  PackageDay, PackagePricingRow, DetectedInclusion,
  RoomTypeInventory, HotelRoomInventory,
  // constants
  INCLUSION_MAP, INCLUSION_BADGE_CLASSES, MEAL_TEMPLATES, DURATION_PRESETS,
  // helpers
  uid, calcFIT, calcGIT, getCurrSymbol, detectInclusions,
  resolveInclusionLabel, isRoomInclusionMeal, parseDurationDays,
  packageDayHasRoom, PackageAssignedRoom,
  useCurrencyConverter,
  // ui primitives
  inputCls, Sec, PricingTable, PriceCell,
} from './vendorShared';

// ── Types local to hotel ──────────────────────────────────────────────────────
interface MealPlanCode { code: string; name: string; items?: string[]; }

// ── Helpers ───────────────────────────────────────────────────────────────────
function detectMealPlanFromInventory(
  name: string,
  mealPlanCodes: MealPlanCode[],
): DetectedInclusion[] {
  const upper = name.trim().toUpperCase();
  const found: DetectedInclusion[] = [];
  for (const plan of mealPlanCodes) {
    const code = plan.code.toUpperCase();
    const re = new RegExp(`(?<![A-Z])${code}(?![A-Z])`, 'i');
    if (re.test(upper)) {
      const meals = Array.isArray(plan.items) && plan.items.length > 0
        ? plan.items : [plan.name];
      const colorPalette = ['emerald', 'teal', 'cyan', 'sky', 'indigo', 'purple', 'fuchsia'];
      found.push({ label: plan.name, code: plan.code, meals, color: colorPalette[found.length % colorPalette.length] });
    }
  }
  return found;
}

function detectAllInclusions(name: string, mealPlanCodes: MealPlanCode[]): DetectedInclusion[] {
  const builtin = detectInclusions(name);
  const builtinCodes = new Set(builtin.map(d => d.code.toUpperCase()));
  const fromInventory = detectMealPlanFromInventory(name, mealPlanCodes)
    .filter(d => !builtinCodes.has(d.code.toUpperCase()));
  return [...builtin, ...fromInventory];
}

// ── TierDropdown ──────────────────────────────────────────────────────────────
// A small inline dropdown + add button for selecting inventory tiers one at a time.
function TierDropdown({
  availableTiers,
  activeTiers,
  onAdd,
}: {
  availableTiers: string[];
  activeTiers: string[];
  onAdd: (tier: string) => void;
}) {
  const [selected, setSelected] = useState('');

  const remaining = availableTiers.filter(t => !activeTiers.includes(t));

  // Keep selection valid when remaining list shrinks
  useEffect(() => {
    if (selected && !remaining.includes(selected)) setSelected('');
  }, [remaining, selected]);

  if (remaining.length === 0) return null;

  return (
    <div className="flex items-center gap-2 mt-2">
      <select
        value={selected}
        onChange={e => setSelected(e.target.value)}
        className="flex-1 border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-slate-300 text-stone-600"
      >
        <option value="">— select room type tier —</option>
        {remaining.map(t => (
          <option key={t} value={t}>{t}</option>
        ))}
      </select>
      <button
        type="button"
        disabled={!selected}
        onClick={() => { if (selected) { onAdd(selected); setSelected(''); } }}
        className={cn(
          'flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0',
          selected
            ? 'bg-slate-900 text-white hover:bg-slate-700'
            : 'bg-stone-100 text-stone-400 cursor-not-allowed',
        )}
      >
        <Plus className="w-3 h-3" /> Add Tier
      </button>
    </div>
  );
}

// ── AgentPricingSection ───────────────────────────────────────────────────────
export function AgentPricingSection({
  data,
  onChange,
  inventoryAgents = [],
}: {
  data: S4Hotel;
  onChange: (k: keyof S4Hotel, v: any) => void;
  inventoryAgents?: InventoryAgentItem[];
}) {
  const [showNewAgentForm, setShowNewAgentForm] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentCurrency, setNewAgentCurrency] = useState('USD');
  const [newAgentMarkup, setNewAgentMarkup] = useState(0);
  const [agentSearch, setAgentSearch] = useState('');

  const activeAgents = inventoryAgents.filter(a => a.isActive !== false);
  const filteredAgents = activeAgents.filter(a =>
    a.name.toLowerCase().includes(agentSearch.toLowerCase())
  );

  const addedAgentNames = new Set(data.agentPricing.map(a => a.agent.toLowerCase()));

  const addAgentFromInventory = (agent: InventoryAgentItem) => {
    if (addedAgentNames.has(agent.name.toLowerCase())) return;
    onChange('agentPricing', [
      ...data.agentPricing,
      { id: `inv-${agent.id}`, agent: agent.name, currency: agent.currency, markup: agent.markupPct },
    ]);
  };

  const addCustomAgent = () => {
    if (!newAgentName.trim()) return;
    onChange('agentPricing', [
      ...data.agentPricing,
      {
        id: `new-${Math.random().toString(36).slice(2)}`,
        agent: newAgentName.trim(),
        currency: newAgentCurrency,
        markup: newAgentMarkup,
      },
    ]);
    setNewAgentName('');
    setNewAgentCurrency('USD');
    setNewAgentMarkup(0);
    setShowNewAgentForm(false);
  };

  const updateEntry = (id: string, patch: Partial<{ agent: string; currency: string; markup: number }>) =>
    onChange('agentPricing', data.agentPricing.map(a => a.id === id ? { ...a, ...patch } : a));

  const removeEntry = (id: string) =>
    onChange('agentPricing', data.agentPricing.filter(a => a.id !== id));

  return (
    <div className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden mb-5">
      {/* Section header */}
      <div className="px-6 py-4 border-b border-stone-100 bg-gradient-to-r from-stone-50 to-white flex items-start gap-3">
        <span className="text-stone-400 mt-0.5"><Users className="w-4 h-4" /></span>
        <div>
          <p className="text-sm font-semibold text-stone-800">Agent-Specific Pricing</p>
          <p className="text-xs text-stone-400 mt-0.5">
            {activeAgents.length > 0
              ? 'Select agents from inventory or add a new one inline'
              : 'Optional markup pricing for specific travel agents'}
          </p>
        </div>
        <div className="ml-auto">
          <button
            type="button"
            onClick={() => onChange('agentPricingEnabled', !data.agentPricingEnabled)}
            className={cn(
              'relative inline-flex h-6 w-11 rounded-full transition-colors duration-200',
              data.agentPricingEnabled ? 'bg-emerald-500' : 'bg-stone-300',
            )}
          >
            <span className={cn(
              'inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow transition-transform duration-200',
              data.agentPricingEnabled ? 'translate-x-5' : 'translate-x-0.5',
            )} />
          </button>
        </div>
      </div>

      {data.agentPricingEnabled && (
        <div className="px-6 py-5 space-y-4">

          {/* ── Select from inventory ─────────────────────────────────────── */}
          {activeAgents.length > 0 && (
            <div className="p-4 bg-stone-50 rounded-xl border border-stone-200">
              <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-2">
                Add from Inventory
              </p>
              <input
                value={agentSearch}
                onChange={e => setAgentSearch(e.target.value)}
                placeholder="Search agents…"
                className="w-full border border-stone-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white mb-2"
              />
              <div className="max-h-40 overflow-y-auto space-y-1">
                {filteredAgents.map(agent => {
                  const alreadyAdded = addedAgentNames.has(agent.name.toLowerCase());
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => addAgentFromInventory(agent)}
                      className={cn(
                        'w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-sm transition-colors border',
                        alreadyAdded
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 cursor-default'
                          : 'bg-white border-stone-200 hover:bg-slate-50 hover:border-slate-300 text-stone-700',
                      )}
                    >
                      <span className="font-medium">{agent.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-semibold text-stone-500 bg-stone-100 px-1.5 py-0.5 rounded">
                          {agent.currency}
                        </span>
                        <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                          {agent.markupPct}%
                        </span>
                        {alreadyAdded
                          ? <Check className="w-3.5 h-3.5 text-emerald-600" />
                          : <Plus className="w-3.5 h-3.5 text-stone-400" />}
                      </div>
                    </button>
                  );
                })}
                {filteredAgents.length === 0 && (
                  <p className="text-xs text-stone-400 text-center py-2">No agents match your search.</p>
                )}
              </div>
            </div>
          )}

          {/* ── Added agents table ────────────────────────────────────────── */}
          {data.agentPricing.length > 0 && (
            <div className="space-y-2">
              {data.agentPricing.map(ap => (
                <div key={ap.id} className="flex items-center gap-2 p-2.5 bg-stone-50 rounded-xl border border-stone-200">
                  <input
                    value={ap.agent}
                    onChange={e => updateEntry(ap.id, { agent: e.target.value })}
                    placeholder="Agent name"
                    className="flex-1 border border-stone-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white"
                  />
                  <select
                    value={ap.currency}
                    onChange={e => updateEntry(ap.id, { currency: e.target.value })}
                    className="border border-stone-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none"
                  >
                    {['USD', 'NPR', 'INR', 'EUR', 'GBP'].map(c => <option key={c}>{c}</option>)}
                  </select>
                  <div className="relative">
                    <input
                      type="number"
                      value={ap.markup || ''}
                      placeholder="Markup %"
                      onChange={e => updateEntry(ap.id, { markup: parseFloat(e.target.value) || 0 })}
                      className="w-28 border border-stone-200 rounded-lg px-3 py-1.5 text-sm text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white pr-7"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs">%</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeEntry(ap.id)}
                    className="p-2 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* ── Inline new-agent form ─────────────────────────────────────── */}
          {showNewAgentForm ? (
            <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
              <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest">New Agent</p>
              <div className="grid grid-cols-3 gap-3">
                <input
                  value={newAgentName}
                  onChange={e => setNewAgentName(e.target.value)}
                  placeholder="Agent name"
                  className={cn(inputCls, 'col-span-3 sm:col-span-1')}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomAgent(); } }}
                />
                <select
                  value={newAgentCurrency}
                  onChange={e => setNewAgentCurrency(e.target.value)}
                  className={inputCls}
                >
                  {['USD', 'NPR', 'INR', 'EUR', 'GBP'].map(c => <option key={c}>{c}</option>)}
                </select>
                <div className="relative">
                  <input
                    type="number"
                    value={newAgentMarkup || ''}
                    placeholder="Markup %"
                    onChange={e => setNewAgentMarkup(parseFloat(e.target.value) || 0)}
                    className={cn(inputCls, 'pr-7')}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs">%</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={addCustomAgent}
                  className="px-4 py-2 text-sm bg-slate-900 text-white rounded-xl hover:bg-slate-700 transition-colors font-medium"
                >
                  + Add Agent
                </button>
                <button
                  type="button"
                  onClick={() => { setShowNewAgentForm(false); setNewAgentName(''); }}
                  className="px-4 py-2 text-sm border border-stone-200 text-stone-500 rounded-xl hover:bg-stone-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewAgentForm(true)}
              className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 border border-dashed border-stone-300 px-4 py-2 rounded-xl hover:border-slate-400 hover:text-slate-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {activeAgents.length > 0 ? 'Add agent not in inventory' : 'Add New Agent'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function PackagesSection({
  packages, onChange, fitMargin, gitMargin, toUsd, currency, mealPlanCodes = [],
  inventoryPackageBases = [], hotelRooms = [], roomTypeOptions = [],
}: {
  hotelRooms?: HotelRoomInventory[];
  roomTypeOptions?: string[];
  packages: VendorPackage[]; onChange: (updated: VendorPackage[]) => void;
  fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null;
  currency: string;
  mealPlanCodes?: MealPlanCode[];
  inventoryPackageBases?: { id: string; name: string }[];
}) {
  const [newPkgName, setNewPkgName]     = useState('');
  const [newInclusion, setNewInclusion] = useState<Record<string, string>>({});
  const [expandedPkg, setExpandedPkg]   = useState<string | null>(null);
  const [durationOpen, setDurationOpen] = useState<Record<string, boolean>>({});
  const [selectedBasis, setSelectedBasis] = useState<Record<string, string>>({});

  const resolveInclusion = (raw: string): { label: string; meals: string[] } => {
    const upper = raw.trim().toUpperCase();
    const plan = mealPlanCodes.find(p => p.code.toUpperCase() === upper);
    if (plan) return { label: plan.name, meals: plan.items ?? [] };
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
      pricing: [],
      days: [{ id: uid(), dayNumber: 1, title: '', activities: [''] }],
      validFrom: '',
      validUntil: '',
    };
    onChange([pkg, ...packages]); setNewPkgName(''); setExpandedPkg(pkg.id);
  };

  const removePackage    = (id: string) => { onChange(packages.filter(p => p.id !== id)); if (expandedPkg === id) setExpandedPkg(null); };
  const updatePackage    = (id: string, patch: Partial<VendorPackage>) => onChange(packages.map(p => p.id === id ? { ...p, ...patch } : p));

  const addInclusion = (pkgId: string) => {
    const raw = (newInclusion[pkgId] ?? '').trim(); if (!raw) return;
    const { label } = resolveInclusion(raw);
    updatePackage(pkgId, { inclusions: [...(packages.find(p => p.id === pkgId)?.inclusions ?? []), label] });
    setNewInclusion(prev => ({ ...prev, [pkgId]: '' }));
  };
  const removeInclusion  = (pkgId: string, idx: number) => {
    const pkg = packages.find(p => p.id === pkgId); if (!pkg) return;
    updatePackage(pkgId, { inclusions: pkg.inclusions.filter((_, i) => i !== idx) });
  };

  const addDay           = (pkgId: string) => onChange(packages.map(p => {
    if (p.id !== pkgId) return p;
    const nextNum = (p.days[p.days.length - 1]?.dayNumber ?? 0) + 1;
    return { ...p, days: [...p.days, { id: uid(), dayNumber: nextNum, title: '', activities: [''] }] };
  }));
  const removeDay        = (pkgId: string, dayId: string) => onChange(packages.map(p => p.id !== pkgId ? p : { ...p, days: p.days.filter(d => d.id !== dayId) }));
  const updateDay        = (pkgId: string, dayId: string, patch: Partial<PackageDay>) =>
    onChange(packages.map(p => p.id !== pkgId ? p : { ...p, days: p.days.map(d => d.id === dayId ? { ...d, ...patch } : d) }));
  const addActivity      = (pkgId: string, dayId: string) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, days: p.days.map(d => d.id === dayId ? { ...d, activities: [...d.activities, ''] } : d) }));
  const updateActivity   = (pkgId: string, dayId: string, idx: number, val: string) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, days: p.days.map(d => {
      if (d.id !== dayId) return d;
      const acts = [...d.activities]; acts[idx] = val; return { ...d, activities: acts };
    }) }));
  const removeActivity   = (pkgId: string, dayId: string, idx: number) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, days: p.days.map(d => {
      if (d.id !== dayId) return d;
      const acts = d.activities.filter((_, i) => i !== idx);
      return { ...d, activities: acts.length ? acts : [''] };
    }) }));

  const addPricingRow    = (pkgId: string) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, pricing: [...p.pricing, { id: uid(), label: '', nett: 0, fit: 0, git: 0 }] }));
  const removePricingRow = (pkgId: string, rowId: string) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, pricing: p.pricing.filter(r => r.id !== rowId) }));
  const updatePricingRow = (pkgId: string, rowId: string, patch: Partial<PackagePricingRow>) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, pricing: p.pricing.map(r => r.id !== rowId ? r : { ...r, ...patch }) }));
  const setPricingNett   = (pkgId: string, rowId: string, nett: number) => onChange(packages.map(p =>
    p.id !== pkgId ? p : { ...p, pricing: p.pricing.map(r => r.id !== rowId ? r : { ...r, nett, fit: nett ? calcFIT(nett, fitMargin) : 0, git: nett ? calcGIT(nett, gitMargin) : 0 }) }));

  const addBasisFromInventory = (pkgId: string) => {
    const basisName = selectedBasis[pkgId];
    if (!basisName) return;
    const pkg = packages.find(p => p.id === pkgId);
    if (!pkg) return;
    if (pkg.pricing.some(r => r.label === basisName)) {
      setSelectedBasis(prev => ({ ...prev, [pkgId]: '' }));
      return;
    }
    onChange(packages.map(p =>
      p.id !== pkgId ? p : {
        ...p,
        pricing: [...p.pricing, { id: uid(), label: basisName, nett: 0, fit: 0, git: 0 }],
      }
    ));
    setSelectedBasis(prev => ({ ...prev, [pkgId]: '' }));
  };

  const roomNames = Array.from(new Set(hotelRooms.map(r => r.name.trim()).filter(Boolean)));
  const emptyRoom: PackageAssignedRoom = { roomName: '', roomType: '', nett: 0, fit: 0, git: 0 };

  const renderAssignRoom = (pkg: VendorPackage) => {
    const room = pkg.assignedRoom;
    const set = (patch: Partial<PackageAssignedRoom>) =>
      updatePackage(pkg.id, { assignedRoom: { ...(room ?? emptyRoom), ...patch } });
    const nights = Math.max(pkg.days.length - 1, 0);
    // keep a previously saved value selectable even if it was since removed from inventory
    const names = room?.roomName && !roomNames.includes(room.roomName) ? [...roomNames, room.roomName] : roomNames;
    const types = room?.roomType && !roomTypeOptions.includes(room.roomType) ? [...roomTypeOptions, room.roomType] : roomTypeOptions;
    const needsName = names.length > 0;
    const selectCls = 'w-full border border-stone-200 rounded-lg px-3 py-2 text-xs bg-white text-stone-700 focus:outline-none focus:ring-1 focus:ring-slate-300 disabled:opacity-50';
    const labelCls = 'text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1 block';

    return (
      <div className="border border-stone-200 rounded-xl p-3 mb-3 bg-stone-50/50">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
            <BedDouble className="w-3.5 h-3.5 text-stone-400" /> Assign Room
            <span className="font-normal text-stone-400">
              {nights > 0 ? `applies to ${nights} night${nights > 1 ? 's' : ''} (not the last day)` : 'add at least 2 days'}
            </span>
          </p>
          {room && (
            <button type="button" onClick={() => updatePackage(pkg.id, { assignedRoom: null })}
              className="text-[11px] text-stone-400 hover:text-red-500">Remove</button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {needsName && (
            <div>
              <label className={labelCls}>Room Inventory</label>
              <select value={room?.roomName ?? ''} onChange={e => set({ roomName: e.target.value })} className={selectCls}>
                <option value="">— select —</option>
                {names.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className={labelCls}>Room Type</label>
            <select value={room?.roomType ?? ''} disabled={needsName && !room?.roomName && !room?.roomType}
              onChange={e => set({ roomType: e.target.value })} className={selectCls}>
              <option value="">— select —</option>
              {types.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Nett / night ({currency})</label>
            <input type="number" min={0} value={room?.nett || ''} placeholder="0" disabled={!room?.roomType}
              onChange={e => {
                const nett = parseFloat(e.target.value) || 0;
                set({ nett, fit: nett ? calcFIT(nett, fitMargin) : 0, git: nett ? calcGIT(nett, gitMargin) : 0 });
              }} className={selectCls} />
          </div>
          <div>
            <label className={labelCls}>FIT</label>
            <PriceCell amount={room?.fit ?? 0} currency={currency} toUsd={toUsd}
              colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
          </div>
          <div>
            <label className={labelCls}>GIT</label>
            <PriceCell amount={room?.git ?? 0} currency={currency} toUsd={toUsd}
              colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
          </div>
        </div>
      </div>
    );
  };

  const toggleDuration = (pkgId: string) => setDurationOpen(prev => ({ ...prev, [pkgId]: !prev[pkgId] }));
  const closeDuration  = (pkgId: string) => setDurationOpen(prev => ({ ...prev, [pkgId]: false }));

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
          const isOpen         = expandedPkg === pkg.id;
          const isDurationOpen = durationOpen[pkg.id] ?? false;
          const hasAnyPrice    = Array.isArray(pkg.pricing) && pkg.pricing.some(r => r.nett > 0);
          const filledDays     = pkg.days.filter(d => d.title || d.activities.some(a => a.trim()));

          // Validity status helpers
          const now            = new Date();
          const endDate        = pkg.validUntil ? new Date(pkg.validUntil) : null;
          const isExpired      = endDate ? endDate < now : false;
          const isExpiringSoon = endDate && !isExpired
            ? (endDate.getTime() - now.getTime()) < 14 * 24 * 60 * 60 * 1000
            : false;

          const addedLabels    = new Set(pkg.pricing.map(r => r.label));
          const remainingBases = inventoryPackageBases.filter(b => !addedLabels.has(b.name));

          return (
            <div key={pkg.id} className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
              {/* Header */}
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
                  {/* Validity badges in header */}
                  {isExpired && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
                      <AlertTriangle className="w-2.5 h-2.5" />Expired
                    </span>
                  )}
                  {isExpiringSoon && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
                      <Clock className="w-2.5 h-2.5" />Expiring soon
                    </span>
                  )}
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
                      {/* Duration */}
                      <div className="w-44 shrink-0 space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 block">Duration</label>
                        <div className="w-48 shrink-0 space-y-1.5">
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => toggleDuration(pkg.id)}
                              className={cn(
                                "w-full flex items-center justify-between border border-stone-200 rounded-xl px-3 py-2 text-sm bg-white transition-all",
                                isDurationOpen ? "ring-2 ring-slate-300 border-slate-300" : "hover:border-stone-300"
                              )}
                            >
                              <span className={cn(pkg.duration ? "text-stone-800 font-medium" : "text-stone-400")}>
                                {pkg.duration || "Choose duration..."}
                              </span>
                              <ChevronDown className={cn("w-4 h-4 text-stone-400 transition-transform", isDurationOpen && "rotate-180")} />
                            </button>
                            {isDurationOpen && (
                              <>
                                <div className="fixed inset-0 z-40" onClick={() => closeDuration(pkg.id)} />
                                <div className="absolute z-50 top-full left-0 mt-1.5 w-full bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden py-1">
                                  {DURATION_PRESETS.map(d => (
                                    <button
                                      key={d}
                                      type="button"
                                      onClick={() => {
                                        updatePackage(pkg.id, { duration: d, days: generateDays(d) });
                                        closeDuration(pkg.id);
                                      }}
                                      className={cn(
                                        'w-full text-left px-4 py-2 text-sm transition-colors flex items-center justify-between',
                                        pkg.duration === d ? 'bg-slate-50 text-slate-900 font-semibold' : 'text-stone-600 hover:bg-stone-50'
                                      )}
                                    >
                                      {d}
                                      {pkg.duration === d && <Check className="w-3.5 h-3.5 text-slate-900" />}
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="self-stretch w-px bg-stone-100 mt-5 shrink-0" />
                      {/* Description */}
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 block">Short Description</label>
                        <textarea value={pkg.description} maxLength={300} rows={1}
                          ref={el => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
                          onChange={e => { const el = e.target; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; updatePackage(pkg.id, { description: el.value }); }}
                          placeholder="Describe what makes this package special…"
                          className="w-full border border-stone-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white resize-none overflow-hidden text-stone-700 placeholder-stone-300" />
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] text-stone-400">Shown on proposals and guest-facing documents</span>
                          <span className="text-[10px] text-stone-400">{pkg.description.length} / 300</span>
                        </div>
                      </div>
                    </div>

                    {/* ── Validity dates ── */}
                    <div className="pt-1">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 mb-2 block">
                        Package Validity
                      </label>
                      <div className="flex items-center gap-3 p-3 bg-stone-50 rounded-xl border border-stone-200">
                        <CalendarRange className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <div className="flex items-center gap-2 flex-1 flex-wrap">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[9px] font-semibold uppercase tracking-widest text-stone-400">From</span>
                            <input
                              type="date"
                              value={pkg.validFrom ?? ''}
                              onChange={e => updatePackage(pkg.id, { validFrom: e.target.value })}
                              className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white"
                            />
                          </div>
                          <span className="text-stone-300 text-sm mt-4">→</span>
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[9px] font-semibold uppercase tracking-widest text-stone-400">Until</span>
                            <input
                              type="date"
                              value={pkg.validUntil ?? ''}
                              onChange={e => updatePackage(pkg.id, { validUntil: e.target.value })}
                              className={cn(
                                'border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 bg-white',
                                isExpired
                                  ? 'border-red-300 focus:ring-red-300 text-red-600'
                                  : isExpiringSoon
                                  ? 'border-amber-300 focus:ring-amber-300 text-amber-700'
                                  : 'border-stone-200 focus:ring-slate-300',
                              )}
                            />
                          </div>
                          {isExpired && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-lg bg-red-100 border border-red-200 text-red-600 mt-4">
                              <AlertTriangle className="w-3 h-3" /> Expired — update before using
                            </span>
                          )}
                          {isExpiringSoon && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-lg bg-amber-100 border border-amber-200 text-amber-700 mt-4">
                              <Clock className="w-3 h-3" /> Expires within 14 days
                            </span>
                          )}
                        </div>
                        {(pkg.validFrom || pkg.validUntil) && (
                          <button
                            type="button"
                            onClick={() => updatePackage(pkg.id, { validFrom: '', validUntil: '' })}
                            className="p-1.5 text-stone-300 hover:text-red-400 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                            title="Clear validity dates"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-[10px] text-stone-400 mt-1.5">Optional. Used to warn when package pricing is expiring or expired.</p>
                    </div>

                    {/* Inclusions */}
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 mb-1.5 block">What's Included</label>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {pkg.inclusions.map((inc, idx) => {
                          const { meals } = resolveInclusion(inc);
                          return (
                            <span key={idx} className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                              ✓ {inc}
                              {meals.length > 0 && <span className="ml-1 opacity-60 text-[10px]">· {meals.join(', ')}</span>}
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
                          placeholder="e.g. BB, GP, All meals, Airport transfers…"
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

                    {inventoryPackageBases.length > 0 && remainingBases.length > 0 && (
                      <div className="flex items-center gap-2 mb-3 p-3 bg-stone-50 rounded-xl border border-stone-200">
                        <Info className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <select
                          value={selectedBasis[pkg.id] ?? ''}
                          onChange={e => setSelectedBasis(prev => ({ ...prev, [pkg.id]: e.target.value }))}
                          className="flex-1 border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-slate-300 text-stone-600"
                        >
                          <option value="">— select basis from inventory —</option>
                          {remainingBases.map(b => (
                            <option key={b.id} value={b.name}>{b.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!selectedBasis[pkg.id]}
                          onClick={() => addBasisFromInventory(pkg.id)}
                          className={cn(
                            'flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0',
                            selectedBasis[pkg.id]
                              ? 'bg-slate-900 text-white hover:bg-slate-700'
                              : 'bg-stone-100 text-stone-400 cursor-not-allowed',
                          )}
                        >
                          <Plus className="w-3 h-3" /> Add
                        </button>
                      </div>
                    )}

                    {pkg.pricing.length > 0 ? (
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
                                  <button type="button" onClick={() => removePricingRow(pkg.id, row.id)}
                                    className="p-1 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="text-center py-6 border-2 border-dashed border-stone-200 rounded-xl mb-2">
                        <p className="text-xs text-stone-400">No pricing rows yet.</p>
                        <p className="text-[10px] text-stone-300 mt-0.5">
                          {inventoryPackageBases.length > 0
                            ? 'Pick a basis from inventory above or add a custom row below.'
                            : 'Add a custom pricing row below.'}
                        </p>
                      </div>
                    )}

                    <button type="button" onClick={() => addPricingRow(pkg.id)}
                      className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-stone-500 hover:text-slate-800 transition-colors">
                      <Plus className="w-3.5 h-3.5" /> Add custom variant
                    </button>
                  </div>

                  {/* Itinerary */}
                  <div className="px-4 py-4">
                    <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-4">Day-by-Day Itinerary</p>
                    {renderAssignRoom(pkg)}
                    <div className="space-y-3">
                      {pkg.days.map((day, dayIdx) => (
                        <div key={day.id} className="border border-stone-100 rounded-xl overflow-hidden">
                          <div className="flex items-center gap-3 px-4 py-3 bg-stone-50/70 border-b border-stone-100">
                            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">{day.dayNumber}</div>
                            <input value={day.title} onChange={e => updateDay(pkg.id, day.id, { title: e.target.value })}
                              placeholder={`Day ${day.dayNumber} — title or location…`}
                              className="flex-1 bg-transparent border-0 text-sm font-semibold text-stone-700 focus:outline-none placeholder-stone-300" />
                            {pkg.assignedRoom?.roomType && packageDayHasRoom(dayIdx, pkg.days.length) && (
                              <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md border border-slate-200 bg-white text-slate-600">
                                <BedDouble className="w-3 h-3" />
                                {[pkg.assignedRoom.roomName, pkg.assignedRoom.roomType].filter(Boolean).join(' · ')}
                              </span>
                            )}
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

// ── Step4Hotel ────────────────────────────────────────────────────────────────
export function Step4Hotel({
  data, onChange, inventoryRoomTypes, hotelRooms, fitMargin, gitMargin, usdRate, currency,
  inventoryUnits = [], mealPlanCodes = [],
  inventoryPackageBases = [],
  inventoryAgents = [],
  checkInTime = '',
  checkOutTime = '',
  onCheckInChange,
  onCheckOutChange,
  isTrekkingLodge = false,
  onTrekkingLodgeChange,
  hideAgentPricing = false,
}: {
  data: S4Hotel; onChange: (k: keyof S4Hotel, v: any) => void;
  inventoryRoomTypes: RoomTypeInventory[]; hotelRooms?: HotelRoomInventory[];
  fitMargin: number; gitMargin: number; usdRate: number | null; currency: string;
  inventoryUnits?: string[];
  mealPlanCodes?: MealPlanCode[];
  inventoryPackageBases?: { id: string; name: string }[];
  inventoryAgents?: InventoryAgentItem[];
  checkInTime?: string;
  checkOutTime?: string;
  onCheckInChange?: (v: string) => void;
  onCheckOutChange?: (v: string) => void;
  isTrekkingLodge?: boolean;
  onTrekkingLodgeChange?: (v: boolean) => void;
  /** Hide the Agent Pricing section (used inside extra rate validities). */
  hideAgentPricing?: boolean;
}) {
  const [expandedRoom, setExpandedRoom] = useState<string | null>(null);
  const [customMealName, setCustomMealName] = useState('');

  const { toUsd } = useCurrencyConverter(currency, usdRate);

  const unitOptions = inventoryUnits.length > 0
    ? inventoryUnits
    : ['Per Person', 'Per Room', 'Per Transfer', 'Flat'];

  const allAvailableTiers: string[] = Array.from(new Set([
    ...inventoryRoomTypes.map(r => r.name),
  ]));

  // NOTE: We no longer auto-backfill tiers onto existing seasons.
  // The PricingTable's TierDropdown lets users add tiers manually.

  // Auto-sync room *names* from Step 2 (hotel rooms) — but start seasons with
  // an empty tier list so the user picks their own tiers via the dropdown.
  useEffect(() => {
    const validRooms = (hotelRooms ?? []).filter(r => r.name.trim());
    if (validRooms.length === 0) return;
    const currentNames = new Set(data.roomTypes.map(r => r.roomTypeName));
    const incoming     = validRooms.map(r => r.name.trim());
    const incomingSet  = new Set(incoming);
    const toAdd        = incoming.filter(name => !currentNames.has(name));
    const toRemove     = data.roomTypes
      .filter(r => !incomingSet.has(r.roomTypeName) && validRooms.some(() => true))
      .map(r => r.roomTypeName);
    if (toAdd.length === 0 && toRemove.length === 0) return;

    // Empty tiers — user will add via dropdown
    const makeDefault = (): SeasonBlock => ({
      id: uid(), name: 'Default Season', dateFrom: '', dateTo: '',
      nettPayable: {}, fit: {}, git: {},
      tiers: [],
    });

    let updated = [...data.roomTypes];
    if (toRemove.length > 0) {
      const toRemoveSet = new Set(toRemove);
      updated = updated.filter(r => !toRemoveSet.has(r.roomTypeName));
    }
    for (const name of toAdd) {
      updated.push({ id: uid(), roomTypeName: name, isCustom: false, description: '', seasons: [makeDefault()], detectedInclusions: detectAllInclusions(name, mealPlanCodes) });
    }
    onChange('roomTypes', updated);
    if (toAdd.length > 0) {
      const newEntry = updated.find(r => toAdd.includes(r.roomTypeName));
      if (newEntry) setExpandedRoom(newEntry.id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotelRooms]);

  // Build a fresh season with an empty tier list
  const makeDefaultSeason = (): SeasonBlock => ({
    id: uid(), name: 'Default Season', dateFrom: '', dateTo: '',
    nettPayable: {}, fit: {}, git: {},
    tiers: [],
  });

  const updateRoomName = (id: string, name: string) =>
    onChange('roomTypes', data.roomTypes.map(r => r.id === id ? { ...r, roomTypeName: name, detectedInclusions: detectAllInclusions(name, mealPlanCodes) } : r));
  const removeRoom    = (id: string) => onChange('roomTypes', data.roomTypes.filter(r => r.id !== id));
  const addSeason     = (roomId: string) => onChange('roomTypes', data.roomTypes.map(r => r.id === roomId ? { ...r, seasons: [...r.seasons, makeDefaultSeason()] } : r));
  const removeSeason  = (roomId: string, seasonId: string) => onChange('roomTypes', data.roomTypes.map(r => r.id === roomId ? { ...r, seasons: r.seasons.filter(s => s.id !== seasonId) } : r));
  const updateSeason  = (roomId: string, seasonId: string, patch: Partial<SeasonBlock>) =>
    onChange('roomTypes', data.roomTypes.map(r => r.id === roomId ? { ...r, seasons: r.seasons.map(s => s.id === seasonId ? { ...s, ...patch } : s) } : r));

  const setNett = (roomId: string, seasonId: string, col: string, v: number) => {
    const entry  = data.roomTypes.find(r => r.id === roomId);
    const season = entry?.seasons.find(s => s.id === seasonId);
    if (!season) return;
    const newNett = { ...season.nettPayable, [col]: v };
    const newFit  = Object.fromEntries(Object.entries(newNett).map(([k, n]) => [k, calcFIT(n, fitMargin)]));
    const newGit  = Object.fromEntries(Object.entries(newNett).map(([k, n]) => [k, calcGIT(n, gitMargin)]));
    updateSeason(roomId, seasonId, { nettPayable: newNett, fit: newFit, git: newGit });
  };

  const addTier = (roomId: string, seasonId: string, tier: string) => {
    const entry  = data.roomTypes.find(r => r.id === roomId);
    const season = entry?.seasons.find(s => s.id === seasonId);
    if (!season) return;
    const current = season.tiers ?? [];
    if (current.includes(tier)) return;
    updateSeason(roomId, seasonId, { tiers: [...current, tier] });
  };

  const removeTier = (roomId: string, seasonId: string, tier: string) => {
    const entry  = data.roomTypes.find(r => r.id === roomId);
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
    if (isRoomInclusionMeal(rawName)) {
      alert(`"${rawName}" is a room meal inclusion — it's auto-included in room rates and doesn't need separate meal pricing.`);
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

  const updateMeal     = (id: string, patch: Partial<MealService>) => onChange('mealServices', data.mealServices.map(m => m.id === id ? { ...m, ...patch } : m));
  const updateMealNett = (id: string, v: number) => updateMeal(id, { nettRate: v, fitRate: calcFIT(v, fitMargin), gitRate: calcGIT(v, gitMargin) });
  const removeMeal     = (id: string) => onChange('mealServices', data.mealServices.filter(m => m.id !== id));

  const displayMeals = data.mealServices.filter(m => !isRoomInclusionMeal(m.name));

  return (
    <div className="space-y-5">
      {/* Check-in / Check-out */}
      <Sec
        title="Check-in & Check-out"
        subtitle="Standard times shown on guest documents and proposals"
        icon={<Clock className="w-4 h-4" />}
      >
        <div className="grid grid-cols-2 gap-6">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 mb-1.5 block">
              Check-in Time
            </label>
            <div className="relative">
              <input
                type="time"
                value={checkInTime ?? ''}
                onChange={e => onCheckInChange?.(e.target.value)}
                className="w-full border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
              />
              {checkInTime && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                  {checkInTime}
                </span>
              )}
            </div>
            <p className="text-[10px] text-stone-400 mt-1.5">Standard hotel check-in (e.g. 14:00)</p>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-stone-500 mb-1.5 block">
              Check-out Time
            </label>
            <div className="relative">
              <input
                type="time"
                value={checkOutTime ?? ''}
                onChange={e => onCheckOutChange?.(e.target.value)}
                className="w-full border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
              />
              {checkOutTime && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                  {checkOutTime}
                </span>
              )}
            </div>
            <p className="text-[10px] text-stone-400 mt-1.5">Standard hotel check-out (e.g. 12:00)</p>
          </div>
        </div>
      </Sec>
      {/* Trekking Lodge classification */}
      <Sec
        title="Accommodation Type"
        subtitle="Trekking lodges/teahouses are excluded from single-supplement costing on the itinerary sheet"
        icon={<Mountain className="w-4 h-4" />}
      >
        <div className="flex items-center justify-between gap-4 p-3.5 bg-stone-50 rounded-xl border border-stone-200">
          <div>
            <p className="text-sm font-semibold text-stone-800">This is a trekking lodge / teahouse</p>
            <p className="text-xs text-stone-400 mt-0.5">
              {isTrekkingLodge
                ? 'Single supplement will NOT be calculated for this property.'
                : 'Off by default — toggle on for lodges/teahouses along trekking routes.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onTrekkingLodgeChange?.(!isTrekkingLodge)}
            className={cn(
              'relative inline-flex h-6 w-11 rounded-full transition-colors duration-200 shrink-0',
              isTrekkingLodge ? 'bg-emerald-500' : 'bg-stone-300',
            )}
          >
            <span className={cn(
              'inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow transition-transform duration-200',
              isTrekkingLodge ? 'translate-x-5' : 'translate-x-0.5',
            )} />
          </button>
        </div>
      </Sec>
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
              <p className="text-xs text-amber-700 mt-0.5">Go back to <strong>Step 2 → Hotel Inventory</strong> and add room types.</p>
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
                <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-slate-50 to-white cursor-pointer select-none rounded-2xl"
                  onClick={() => setExpandedRoom(isOpen ? null : room.id)}>
                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-base">🛏️</div>
                  <div className="flex-1 min-w-0" onClick={e => e.stopPropagation()}>
                    <input value={room.roomTypeName}
                      onChange={e => updateRoomName(room.id, e.target.value)}
                      className="w-full bg-transparent border-0 text-sm font-semibold text-stone-800 focus:outline-none focus:ring-0 placeholder-stone-300"
                      placeholder="Room type name…" />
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
                    <button type="button" onClick={e => { e.stopPropagation(); removeRoom(room.id); }}
                      className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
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
                        <p className="text-xs text-emerald-700 font-semibold">Auto-detected meal inclusions (included in room rate):</p>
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
                      <textarea rows={2}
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
                        <div className="flex items-center gap-3 px-4 py-3 bg-stone-50/70 border-b border-stone-100">
                          <CalendarRange className="w-4 h-4 text-stone-400 shrink-0" />
                          <input value={season.name}
                            onChange={e => updateSeason(room.id, season.id, { name: e.target.value })}
                            className="flex-1 bg-transparent border-0 text-xs font-semibold text-stone-700 focus:outline-none placeholder-stone-400"
                            placeholder="Season name…" />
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

                        <div className="p-3">
                          <PricingTable
                            season={season} fitMargin={fitMargin} gitMargin={gitMargin}
                            onNettChange={(col, v) => setNett(room.id, season.id, col, v)}
                            availableTiers={allAvailableTiers}
                            onAddTier={tier => addTier(room.id, season.id, tier)}
                            onRemoveTier={tier => removeTier(room.id, season.id, tier)}
                            toUsd={toUsd} currency={currency}
                          />
                          {/* Tier picker — only shown when inventory tiers exist */}
                          {allAvailableTiers.length > 0 && (
                            <TierDropdown
                              availableTiers={allAvailableTiers}
                              activeTiers={season.tiers ?? []}
                              onAdd={tier => addTier(room.id, season.id, tier)}
                            />
                          )}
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
        subtitle="Add extra chargeable services. Room meal inclusions (BB, HB, FB…) are auto-included in room rates."
        icon={<Utensils className="w-4 h-4" />}
      >
        <div className="mb-4 p-4 bg-stone-50 rounded-xl border border-stone-200">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5">Add Extra Service</p>
          <p className="text-[10px] text-stone-400 mb-2">
            Enter services like "Airport Pick-up", "Guided Tour", "Gala Dinner", etc.
            <span className="ml-1 text-amber-600 font-semibold">Room meal plans (BB, HB, FB, AI…) are excluded here.</span>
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
                        {!unitOptions.includes(svc.unit) && svc.unit && <option key={svc.unit}>{svc.unit}</option>}
                      </select>
                    </td>
                    <td className="px-2 py-2.5">
                      <input type="number" min={0} value={svc.nettRate || ''} placeholder="0"
                        onChange={e => updateMealNett(svc.id, parseFloat(e.target.value) || 0)}
                        className="w-20 border border-stone-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                    </td>
                    <td className="px-2 py-2.5">
                      <PriceCell amount={svc.fitRate} currency={currency} toUsd={toUsd}
                        colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                    </td>
                    <td className="px-2 py-2.5">
                      <PriceCell amount={svc.gitRate} currency={currency} toUsd={toUsd}
                        colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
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

      {/* Packages */}
      <PackagesSection
        packages={data.packages} onChange={updated => onChange('packages', updated)}
        fitMargin={fitMargin} gitMargin={gitMargin} toUsd={toUsd} currency={currency}
        mealPlanCodes={mealPlanCodes}
        inventoryPackageBases={inventoryPackageBases}
        hotelRooms={hotelRooms} roomTypeOptions={allAvailableTiers}
      />

      {/* Agent Pricing */}
      {!hideAgentPricing && (
        <AgentPricingSection
          data={data}
          onChange={onChange}
          inventoryAgents={inventoryAgents}
        />
      )}
    </div>
  );
}