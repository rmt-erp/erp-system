'use client';

/**
 * ActivityStep4
 * ─────────────
 * Step 4 for Activity Supplier vendor type.
 *
 * User manually enters activity name, price (NPR), and validity.
 * Selling price = price + (markup% of price).
 * USD = selling price / usdRate (ceiled).
 */

import { useState } from 'react';
import { Activity, Plus, X, DollarSign, AlertCircle, Calendar, Tag, Users, Trash2, Search, Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sec } from './vendorShared';
import { useInventoryAgents } from '@/lib/api/inventory';

// ── Types ──────────────────────────────────────────────────────────────────────

export interface ActivityVendorRate {
  /** Client-side stable key (not persisted) */
  _key:        string;
  name:        string;
  description?: string; // optional notes/details about the activity
  validFrom:   string;   // ISO date, e.g. "2025-01-01"
  validTo:     string;   // ISO date, e.g. "2025-12-31"
  baseRate:    number;   // price entered by user (NPR)
  sellingRate: number;   // baseRate + markup
  totalUsd:    number;   // sellingRate converted to USD (ceiled)
  markup:      number;   // snapshot of markup % at time of entry
}

export interface ActivityAgentPricing {
  id:       string;
  agent:    string;
  currency: string;
  markup:   number;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function calcRates(baseRate: number, markupPct: number, usdRate: number | null, currency: string) {
  const selling = Math.round(baseRate * (1 + markupPct / 100));
  const usd = selling > 0
    ? (currency === 'USD'
        ? selling
        : usdRate && usdRate > 0 ? Math.ceil(selling / usdRate) : 0)
    : 0;
  return { sellingRate: selling, totalUsd: usd };
}

function fmtDate(d: string) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtValidity(from: string, to: string) {
  if (!from && !to) return '—';
  return `${fmtDate(from)} – ${fmtDate(to)}`;
}

// ── Component ──────────────────────────────────────────────────────────────────

interface InputState {
  name:        string;
  description: string;
  price:       string;
  validFrom:   string;
  validTo:     string;
}

const EMPTY_INPUT: InputState = { name: '', description: '', price: '', validFrom: '', validTo: '' };

export function Step4Activity({
  rates,
  onChange,
  usdRate,
  currency,
  markupPct,
  agentPricing,
  onAgentPricingChange,
}: {
  rates:     ActivityVendorRate[];
  onChange:  (next: ActivityVendorRate[]) => void;
  usdRate:   number | null;
  currency:  string;
  markupPct: number;
  agentPricing?:         ActivityAgentPricing[];
  onAgentPricingChange?: (next: ActivityAgentPricing[]) => void;
}) {
  const [input, setInput] = useState<InputState>(EMPTY_INPUT);
  const [error, setError] = useState<string | null>(null);

  // ── Add row ──────────────────────────────────────────────────────────────────

  const handleAdd = () => {
    const name = input.name.trim();
    const priceRaw = parseFloat(input.price.replace(/[^0-9.]/g, ''));

    if (!name)              { setError('Activity name is required.'); return; }
    if (!priceRaw || priceRaw <= 0) { setError('Enter a valid price greater than 0.'); return; }

    setError(null);

    const { sellingRate, totalUsd } = calcRates(priceRaw, markupPct, usdRate, currency);

    const newRow: ActivityVendorRate = {
      _key:        crypto.randomUUID(),
      name,
      description: input.description.trim() || undefined,
      validFrom:   input.validFrom,
      validTo:     input.validTo,
      baseRate:    priceRaw,
      sellingRate,
      totalUsd,
      markup:      markupPct,
    };

    onChange([...rates, newRow]);
    setInput(EMPTY_INPUT);
  };

  // ── Inline edit selling/usd when a row's price changes ───────────────────────

  const handlePriceEdit = (key: string, raw: string) => {
    const price = parseFloat(raw.replace(/[^0-9.]/g, '')) || 0;
    onChange(rates.map(r => {
      if (r._key !== key) return r;
      const { sellingRate, totalUsd } = calcRates(price, markupPct, usdRate, currency);
      return { ...r, baseRate: price, sellingRate, totalUsd, markup: markupPct };
    }));
  };

  const handleRemove = (key: string) => onChange(rates.filter(r => r._key !== key));

  // ── Key handler ───────────────────────────────────────────────────────────────

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); handleAdd(); }
  };

  // ── Totals ────────────────────────────────────────────────────────────────────

  const totalUsdSum = rates.reduce((s, r) => s + r.totalUsd, 0);

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* ── Input panel ── */}
      <Sec
        title="Add Activity"
        subtitle="Enter each activity offered by this vendor. Selling price is auto-calculated from the partner group markup."
        icon={<Activity className="w-4 h-4" />}
      >
        {/* No USD rate warning */}
        {!usdRate && currency !== 'USD' && (
          <div className="mb-4 flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700">
              No USD exchange rate found. USD column will show 0. Set the rate under Settings → Currency.
            </p>
          </div>
        )}

        {/* Markup hint */}
        <div className="mb-4 flex items-center gap-2 px-3 py-2 bg-violet-50 border border-violet-100 rounded-lg">
          <Tag className="w-3.5 h-3.5 text-violet-500 shrink-0" />
          <p className="text-xs text-violet-700">
            Partner group markup is <span className="font-bold">{markupPct}%</span>.
            {markupPct > 0
              ? ` Selling price = base price + ${markupPct}% of base price.`
              : ' No markup applied — selling price equals base price.'}
          </p>
        </div>

        {/* Input row */}
        <div className="grid grid-cols-[1fr_140px_150px_150px_auto] gap-3 items-end">
          {/* Name */}
          <div className="space-y-1">
            <label className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">
              Activity Name <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              placeholder="e.g. Bungee Jumping, Rafting…"
              value={input.name}
              onChange={e => { setInput(p => ({ ...p, name: e.target.value })); setError(null); }}
              onKeyDown={onKeyDown}
              className="w-full px-3 py-2.5 rounded-lg border border-stone-200 bg-white text-sm placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
            />
          </div>

          {/* Price */}
          <div className="space-y-1">
            <label className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">
              Price ({currency}) <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={input.price}
                onChange={e => { setInput(p => ({ ...p, price: e.target.value.replace(/[^0-9.]/g, '') })); setError(null); }}
                onKeyDown={onKeyDown}
                className="w-full px-3 py-2.5 rounded-lg border border-stone-200 bg-white text-sm tabular-nums placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
              />
            </div>
          </div>

          {/* Valid From */}
          <div className="space-y-1">
            <label className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">
              Valid From
            </label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-300 pointer-events-none" />
              <input
                type="date"
                value={input.validFrom}
                onChange={e => setInput(p => ({ ...p, validFrom: e.target.value }))}
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-stone-200 bg-white text-sm placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
              />
            </div>
          </div>

          {/* Valid To */}
          <div className="space-y-1">
            <label className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">
              Valid To
            </label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-300 pointer-events-none" />
              <input
                type="date"
                value={input.validTo}
                min={input.validFrom || undefined}
                onChange={e => setInput(p => ({ ...p, validTo: e.target.value }))}
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-stone-200 bg-white text-sm placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
              />
            </div>
          </div>

          {/* Add button */}
          <button
            type="button"
            onClick={handleAdd}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-stone-900 text-white rounded-lg text-sm font-medium hover:bg-stone-700 active:scale-95 transition-all whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        {/* Description (optional) */}
        <div className="mt-3 space-y-1">
          <label className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">
            Description <span className="text-stone-300 font-normal normal-case">(optional)</span>
          </label>
          <textarea
            rows={2}
            placeholder="Additional details about this activity (e.g. inclusions, duration, notes)…"
            value={input.description}
            onChange={e => setInput(p => ({ ...p, description: e.target.value }))}
            className="w-full px-3 py-2.5 rounded-lg border border-stone-200 bg-white text-sm placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all resize-none"
          />
        </div>

        {/* Validation error */}
        {error && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-red-600">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {error}
          </p>
        )}

        {/* Live preview of what will be added */}
        {input.price && parseFloat(input.price) > 0 && (
          <div className="mt-3 flex items-center gap-3 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg">
            <span className="text-xs text-stone-400">Preview:</span>
            {(() => {
              const base = parseFloat(input.price) || 0;
              const { sellingRate, totalUsd } = calcRates(base, markupPct, usdRate, currency);
              return (
                <>
                  <span className="text-xs text-stone-600">
                    Base: <span className="font-semibold tabular-nums">{base.toLocaleString()} {currency}</span>
                  </span>
                  {markupPct > 0 && (
                    <span className="text-xs text-stone-400">+{markupPct}% →</span>
                  )}
                  <span className="text-xs text-violet-700">
                    Selling: <span className="font-bold tabular-nums">{sellingRate.toLocaleString()} {currency}</span>
                  </span>
                  {totalUsd > 0 && (
                    <span className="text-xs text-emerald-700">
                      ≈ <span className="font-bold tabular-nums">${totalUsd.toLocaleString()} USD</span>
                    </span>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </Sec>

      {/* ── Table ── */}
      {rates.length > 0 && (
        <Sec
          title="Activity Pricing"
          subtitle={`${rates.length} activit${rates.length !== 1 ? 'ies' : 'y'} added. Selling price includes the ${markupPct}% partner group markup.`}
          icon={<DollarSign className="w-4 h-4" />}
        >
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            {/* Header */}
            <div className="grid gap-0 px-4 py-2.5 bg-stone-50 border-b border-stone-100"
              style={{ gridTemplateColumns: '1fr 170px 110px 110px 110px 32px' }}>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Activity</span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-center">Valid From – To</span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">
                Base ({currency})
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">
                Selling ({currency})
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">
                USD
              </span>
              <span />
            </div>

            {/* Rows */}
            {rates.map((row, idx) => (
              <div
                key={row._key}
                className={cn(
                  'grid gap-0 px-4 py-3 items-center',
                  idx < rates.length - 1 && 'border-b border-stone-100',
                  idx % 2 === 1 && 'bg-stone-50/40',
                )}
                style={{ gridTemplateColumns: '1fr 170px 110px 110px 110px 32px' }}
              >
                {/* Name */}
                <div className="min-w-0 pr-4">
                  <p className="text-sm font-medium text-stone-800 truncate">{row.name}</p>
                  {row.description && (
                    <p className="text-[11px] text-stone-400 mt-0.5 truncate" title={row.description}>{row.description}</p>
                  )}
                  {row.markup > 0 && (
                    <p className="text-[10px] text-stone-400 mt-0.5">+{row.markup}% markup</p>
                  )}
                </div>

                {/* Validity */}
                <div className="flex justify-center">
                  <span className="text-[11px] text-stone-500 bg-stone-100 border border-stone-200 rounded px-2 py-0.5 font-mono whitespace-nowrap">
                    {fmtValidity(row.validFrom, row.validTo)}
                  </span>
                </div>

                {/* Base rate — editable */}
                <div className="flex items-center justify-end">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={row.baseRate === 0 ? '' : row.baseRate}
                    placeholder="0"
                    onChange={e => handlePriceEdit(row._key, e.target.value)}
                    className="w-20 text-right text-sm font-medium text-stone-800 bg-stone-50 border border-stone-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 tabular-nums placeholder:text-stone-300"
                  />
                </div>

                {/* Selling price */}
                <div className="flex items-center justify-end">
                  <div className={cn(
                    'flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-sm font-bold tabular-nums',
                    row.sellingRate > 0
                      ? 'bg-violet-50 border-violet-200 text-violet-700'
                      : 'bg-stone-50 border-stone-200 text-stone-300',
                  )}>
                    {row.sellingRate > 0 ? row.sellingRate.toLocaleString() : '—'}
                  </div>
                </div>

                {/* USD */}
                <div className="flex items-center justify-end">
                  <div className={cn(
                    'flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-sm font-bold tabular-nums',
                    row.totalUsd > 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-stone-50 border-stone-200 text-stone-300',
                  )}>
                    {row.totalUsd > 0 ? (<><span className="text-[10px] font-semibold opacity-70">$</span>{row.totalUsd.toLocaleString()}</>) : '—'}
                  </div>
                </div>

                {/* Remove */}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleRemove(row._key)}
                    className="w-6 h-6 rounded flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-all"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {/* Footer totals */}
            <div
              className="grid gap-0 px-4 py-2.5 bg-stone-50 border-t border-stone-100"
              style={{ gridTemplateColumns: '1fr 170px 110px 110px 110px 32px' }}
            >
              <span className="text-[10px] font-semibold text-stone-500 uppercase tracking-widest">
                {rates.length} activit{rates.length !== 1 ? 'ies' : 'y'}
              </span>
              <span />
              <span />
              <span />
              <div className="flex items-center justify-end">
                <span className="text-xs font-bold text-emerald-700 tabular-nums">
                  ${totalUsdSum.toLocaleString()} total
                </span>
              </div>
              <span />
            </div>
          </div>
        </Sec>
      )}

      {/* Empty state */}
      {rates.length === 0 && (
        <div className="flex flex-col items-center justify-center py-10 border border-dashed border-stone-200 rounded-xl gap-2 bg-stone-50/50">
          <Activity className="w-8 h-8 text-stone-200" />
          <p className="text-sm font-medium text-stone-400">No activities added yet</p>
          <p className="text-xs text-stone-400">Fill in the fields above and click Add.</p>
        </div>
      )}

      {/* ── Agent section ── */}
      {onAgentPricingChange && (
        <ActivityAgentSection
          data={agentPricing ?? []}
          onChange={onAgentPricingChange}
        />
      )}
    </div>
  );
}

// ── Agent Section ──────────────────────────────────────────────────────────────

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function ActivityAgentSection({
  data,
  onChange,
}: {
  data:     ActivityAgentPricing[];
  onChange: (next: ActivityAgentPricing[]) => void;
}) {
  const { data: rawAgents, isLoading } = useInventoryAgents();

  const allAgents = (rawAgents ?? [])
    .filter((a: any) => a.isActive !== false)
    .map((a: any) => ({
      id:        a.id as string,
      name:      a.name as string,
      currency:  (a.invoicingCurrency || a.currency || 'USD') as string,
      markupPct: Number(a.markupPct ?? 0),
    }));

  const [search,     setSearch]     = useState('');
  const [showManual, setShowManual] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualCurrency, setManualCurrency] = useState('USD');
  const [manualMarkup, setManualMarkup] = useState<number>(0);

  const filtered = allAgents.filter((a: any) =>
    a.name.toLowerCase().includes(search.toLowerCase())
  );

  const selectedNames = new Set(data.map(d => d.agent.toLowerCase()));

  const toggle = (agent: { id: string; name: string; currency: string; markupPct: number }) => {
    if (selectedNames.has(agent.name.toLowerCase())) {
      onChange(data.filter(d => d.agent.toLowerCase() !== agent.name.toLowerCase()));
    } else {
      onChange([...data, { id: uid(), agent: agent.name, currency: agent.currency, markup: agent.markupPct }]);
    }
  };

  const addManual = () => {
    if (!manualName.trim()) return;
    onChange([...data, { id: uid(), agent: manualName.trim(), currency: manualCurrency, markup: manualMarkup }]);
    setManualName(''); setManualCurrency('USD'); setManualMarkup(0);
    setShowManual(false);
  };

  const updateRow = (id: string, patch: Partial<ActivityAgentPricing>) =>
    onChange(data.map(a => a.id === id ? { ...a, ...patch } : a));

  const removeRow = (id: string) => onChange(data.filter(a => a.id !== id));

  return (
    <Sec
      title="Agent Pricing"
      subtitle="Select agents and set their markup % for this activity vendor. Selling = Base × (1 + Markup%)."
      icon={<Users className="w-4 h-4" />}
    >
      <div className="space-y-4">
        {/* Search / select */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wide">
            Select from inventory
          </p>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search agents…"
              className="w-full pl-8 pr-3 py-2 text-xs border border-stone-200 rounded-lg bg-stone-50 focus:outline-none focus:ring-2 focus:ring-violet-300 focus:border-violet-400"
            />
          </div>
          <div className="border border-stone-200 rounded-lg overflow-hidden max-h-52 overflow-y-auto">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-stone-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading agents…
              </div>
            ) : filtered.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-4">
                {search ? 'No agents match your search.' : 'No active agents in inventory.'}
              </p>
            ) : (
              filtered.map((agent: any) => {
                const selected = selectedNames.has(agent.name.toLowerCase());
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => toggle(agent)}
                    className={cn(
                      'w-full flex items-center gap-3 px-3 py-2.5 text-left text-xs transition-colors border-b border-stone-100 last:border-0',
                      selected ? 'bg-violet-50 hover:bg-violet-100' : 'bg-white hover:bg-stone-50',
                    )}
                  >
                    <div className={cn(
                      'w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors',
                      selected ? 'bg-violet-600 border-violet-600' : 'bg-white border-stone-300',
                    )}>
                      {selected && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                    </div>
                    <span className={cn('flex-1 font-medium', selected ? 'text-violet-800' : 'text-stone-700')}>
                      {agent.name}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-stone-400 text-[10px]">{agent.currency}</span>
                      <span className={cn(
                        'text-[10px] font-semibold px-1.5 py-0.5 rounded border',
                        selected
                          ? 'bg-violet-100 text-violet-700 border-violet-200'
                          : 'bg-stone-100 text-stone-500 border-stone-200',
                      )}>
                        {agent.markupPct}%
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Selected agents table */}
        {data.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wide">
              Selected — adjust markup if needed
            </p>
            <div className="border border-stone-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200">
                    <th className="text-left px-3 py-2 text-[10px] font-semibold text-stone-500 uppercase tracking-wide">Agent</th>
                    <th className="text-left px-3 py-2 text-[10px] font-semibold text-stone-500 uppercase tracking-wide">Currency</th>
                    <th className="text-right px-3 py-2 text-[10px] font-semibold text-stone-500 uppercase tracking-wide">Markup %</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {data.map(ap => (
                    <tr key={ap.id} className="group bg-white hover:bg-stone-50/50">
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={ap.agent}
                          onChange={e => updateRow(ap.id, { agent: e.target.value })}
                          className="w-full bg-transparent border-0 outline-none text-stone-800 font-medium focus:bg-violet-50 focus:ring-1 focus:ring-violet-300 rounded px-1 py-0.5"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={ap.currency}
                          onChange={e => updateRow(ap.id, { currency: e.target.value.toUpperCase().slice(0, 3) })}
                          className="w-16 bg-transparent border-0 outline-none text-stone-600 font-mono focus:bg-violet-50 focus:ring-1 focus:ring-violet-300 rounded px-1 py-0.5"
                          maxLength={3}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={ap.markup}
                            onChange={e => updateRow(ap.id, { markup: Math.max(0, Number(e.target.value)) })}
                            className="w-16 text-right bg-transparent border-0 outline-none text-violet-700 font-semibold focus:bg-violet-50 focus:ring-1 focus:ring-violet-300 rounded px-1 py-0.5"
                          />
                          <span className="text-stone-400">%</span>
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          onClick={() => removeRow(ap.id)}
                          className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-red-50 text-stone-300 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Manual add */}
        {showManual ? (
          <div className="border border-dashed border-violet-300 rounded-lg p-3 space-y-3 bg-violet-50/40">
            <p className="text-[11px] font-semibold text-violet-700">Add agent manually</p>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label className="block text-[10px] text-stone-500 mb-1 font-medium">Agent name</label>
                <input
                  type="text"
                  value={manualName}
                  onChange={e => setManualName(e.target.value)}
                  placeholder="Agent name"
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300"
                />
              </div>
              <div>
                <label className="block text-[10px] text-stone-500 mb-1 font-medium">Currency</label>
                <input
                  type="text"
                  value={manualCurrency}
                  onChange={e => setManualCurrency(e.target.value.toUpperCase().slice(0, 3))}
                  maxLength={3}
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-stone-500 mb-1 font-medium">Markup %</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={manualMarkup}
                  onChange={e => setManualMarkup(Math.max(0, Number(e.target.value)))}
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addManual}
                disabled={!manualName.trim()}
                className="flex items-center gap-1 px-3 py-1.5 bg-violet-600 text-white text-xs font-medium rounded-lg hover:bg-violet-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Plus className="w-3 h-3" /> Add agent
              </button>
              <button
                type="button"
                onClick={() => { setShowManual(false); setManualName(''); }}
                className="px-3 py-1.5 text-xs text-stone-500 hover:text-stone-700 rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowManual(true)}
            className="flex items-center gap-1.5 text-xs text-stone-500 hover:text-violet-600 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add agent not in inventory
          </button>
        )}
      </div>
    </Sec>
  );
}