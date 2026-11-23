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
import {
  Activity, Plus, X, DollarSign, AlertCircle, Calendar, Tag, Users, Trash2, Search, Check, Loader2, Package,
  Info, ChevronRight, ChevronDown, CalendarRange, Clock, AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Sec, PriceCell, useCurrencyConverter, calcFIT,
  INCLUSION_MAP, DURATION_PRESETS, resolveInclusionLabel, parseDurationDays,
  type VendorPackage, type PackageDay, type PackagePricingRow,
} from './vendorShared';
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

/**
 * Serialise activity-supplier packages into the `additionalProducts` shape the
 * backend already stores for hotels (unit '__package__').
 * One selling price per pricing row: nett = base, fit = selling (nett + markup),
 * git mirrors the selling price.
 */
export function serializeActivityPackages(packages: VendorPackage[]) {
  return packages
    .filter(p => p.name.trim() && p.days.length > 0)
    .map(p => ({
      name:        p.name.trim(),
      unit:        '__package__',
      currency:    'MULTI',
      fitRate:     0,
      gitRate:     0,
      duration:    p.duration    || '',
      description: p.description || '',
      inclusions:  p.inclusions  ?? [],
      pricing:     p.pricing.map(({ id: _, ...r }) => r),
      days:        p.days,
      validFrom:   p.validFrom  || null,
      validUntil:  p.validUntil || null,
    }));
}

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
  packages,
  onPackagesChange,
  packagesEnabled = false,
  onPackagesEnabledChange,
  inventoryPackageBases = [],
  mealPlanCodes = [],
  marginEditable = false,
  onMarginChange,
}: {
  rates:     ActivityVendorRate[];
  onChange:  (next: ActivityVendorRate[]) => void;
  usdRate:   number | null;
  currency:  string;
  markupPct: number;
  agentPricing?:         ActivityAgentPricing[];
  onAgentPricingChange?: (next: ActivityAgentPricing[]) => void;
  /** Package support (optional — section is hidden unless these are provided) */
  packages?:                 VendorPackage[];
  onPackagesChange?:         (next: VendorPackage[]) => void;
  packagesEnabled?:          boolean;
  onPackagesEnabledChange?:  (next: boolean) => void;
  inventoryPackageBases?:    { id: string; name: string }[];
  mealPlanCodes?:            { code: string; name: string; items?: string[] }[];
  /**
   * Partner Inbound vendors have no partner group, so instead of reading the
   * markup from a group they enter a margin % here. When true, an editable
   * "Margin (%)" field replaces the read-only partner-group markup hint and
   * `markupPct` is the value the parent holds for it (via `onMarginChange`).
   */
  marginEditable?: boolean;
  onMarginChange?: (next: number) => void;
}) {
  const [input, setInput] = useState<InputState>(EMPTY_INPUT);
  const [marginText, setMarginText] = useState<string>(markupPct ? String(markupPct) : '');
  const marginIsEditable = marginEditable && !!onMarginChange;
  const markupLabel = marginIsEditable ? 'margin' : 'partner group markup';
  const [error, setError] = useState<string | null>(null);
  const { toUsd } = useCurrencyConverter(currency, usdRate);
  const packagesSupported = !!onPackagesChange && !!onPackagesEnabledChange;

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

  // ── Margin (Partner Inbound only) ────────────────────────────────────────────
  // Re-prices every existing row so the table always matches the margin shown.

  const handleMarginChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setMarginText(cleaned);
    const parsed = parseFloat(cleaned);
    const next = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 100) : 0;
    onMarginChange?.(next);
    onChange(rates.map(r => {
      const { sellingRate, totalUsd } = calcRates(r.baseRate, next, usdRate, currency);
      return { ...r, sellingRate, totalUsd, markup: next };
    }));
  };

  // ── Key handler ───────────────────────────────────────────────────────────────

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); handleAdd(); }
  };

  // ── Totals ────────────────────────────────────────────────────────────────────

  const totalUsdSum = rates.reduce((s, r) => s + r.totalUsd, 0);

  // ── Render ────────────────────────────────────────────────────────────────────

  // Partner Inbound: no activity fields at all — just a single Margin field,
  // followed by the Agent section (unchanged).
  if (marginIsEditable) {
    return (
      <div className="space-y-6">
        <Sec
          title="Margin"
          subtitle="Enter the margin % for this partner."
          icon={<Tag className="w-4 h-4" />}
        >
          <div className="flex items-center gap-3 px-3 py-3 bg-violet-50 border border-violet-100 rounded-lg">
            <Tag className="w-3.5 h-3.5 text-violet-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-violet-700">
                Margin (%)
              </label>
            </div>
            <div className="relative w-28 shrink-0">
              <input
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={marginText}
                onChange={e => handleMarginChange(e.target.value)}
                className="w-full pl-3 pr-7 py-2 rounded-lg border border-violet-200 bg-white text-sm tabular-nums text-right placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 pointer-events-none">%</span>
            </div>
          </div>
        </Sec>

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

  return (
    <div className="space-y-6">
      {/* ── Input panel ── */}
      <Sec
        title="Add Activity"
        subtitle={`Enter each activity offered by this vendor. Selling price is auto-calculated from the ${markupLabel}.`}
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

        {/* Margin field (Partner Inbound) — replaces the partner-group markup hint */}
        {marginIsEditable && (
          <div className="mb-4 flex items-center gap-3 px-3 py-3 bg-violet-50 border border-violet-100 rounded-lg">
            <Tag className="w-3.5 h-3.5 text-violet-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-violet-700">
                Margin (%)
              </label>
              <p className="text-xs text-violet-700 mt-0.5">
                {markupPct > 0
                  ? `Selling price = base price + ${markupPct}% of base price.`
                  : 'No margin applied — selling price equals base price.'}
              </p>
            </div>
            <div className="relative w-28 shrink-0">
              <input
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={marginText}
                onChange={e => handleMarginChange(e.target.value)}
                className="w-full pl-3 pr-7 py-2 rounded-lg border border-violet-200 bg-white text-sm tabular-nums text-right placeholder:text-stone-300 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 pointer-events-none">%</span>
            </div>
          </div>
        )}

        {/* Markup hint */}
        {!marginIsEditable && (
        <div className="mb-4 flex items-center gap-2 px-3 py-2 bg-violet-50 border border-violet-100 rounded-lg">
          <Tag className="w-3.5 h-3.5 text-violet-500 shrink-0" />
          <p className="text-xs text-violet-700">
            Partner group markup is <span className="font-bold">{markupPct}%</span>.
            {markupPct > 0
              ? ` Selling price = base price + ${markupPct}% of base price.`
              : ' No markup applied — selling price equals base price.'}
          </p>
        </div>
        )}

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
          subtitle={`${rates.length} activit${rates.length !== 1 ? 'ies' : 'y'} added. Selling price includes the ${markupPct}% ${markupLabel}.`}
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

      {/* ── Packages toggle + section ── */}
      {packagesSupported && (
        <>
          <div className="flex items-center gap-3 px-4 py-3.5 bg-white border border-stone-200 rounded-2xl shadow-sm">
            <div className="w-9 h-9 rounded-xl bg-violet-50 border border-violet-100 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4 text-violet-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-stone-800">Offer packages</p>
              <p className="text-xs text-stone-400">
                Add multi-day packages with itineraries. One selling price per row (base + {markupPct}% markup), with USD conversion.
              </p>
              {!packagesEnabled && (packages?.length ?? 0) > 0 && (
                <p className="text-[11px] text-amber-600 mt-0.5">
                  {packages!.length} package{packages!.length !== 1 ? 's are' : ' is'} hidden and will not be saved while this is off.
                </p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={packagesEnabled}
              onClick={() => onPackagesEnabledChange!(!packagesEnabled)}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-violet-300',
                packagesEnabled ? 'bg-violet-600' : 'bg-stone-300',
              )}
            >
              <span
                className={cn(
                  'inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
                  packagesEnabled ? 'translate-x-[22px]' : 'translate-x-0.5',
                )}
              />
            </button>
          </div>

          {packagesEnabled && (
            <ActivityPackagesSection
              packages={packages ?? []}
              onChange={onPackagesChange!}
              markupPct={markupPct}
              toUsd={toUsd}
              currency={currency}
              mealPlanCodes={mealPlanCodes}
              inventoryPackageBases={inventoryPackageBases}
            />
          )}
        </>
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

// ── Packages Section (activity supplier) ──────────────────────────────────────
// Same UI + logic as the hotel packages section, but one selling price per row
// (selling = ceil(nett × (1 + markup%))) instead of FIT / GIT. Self-contained so
// HotelStep4 stays untouched.
function ActivityPackagesSection({
  packages, onChange, markupPct, toUsd, currency, mealPlanCodes = [],
  inventoryPackageBases = [],
}: {
  packages: VendorPackage[]; onChange: (updated: VendorPackage[]) => void;
  markupPct: number;
  toUsd: (v: number) => number | null;
  currency: string;
  mealPlanCodes?: { code: string; name: string; items?: string[] }[];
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
    p.id !== pkgId ? p : { ...p, pricing: p.pricing.map(r => r.id !== rowId ? r : { ...r, nett, fit: nett ? calcFIT(nett, markupPct) : 0, git: nett ? calcFIT(nett, markupPct) : 0 }) }));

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
                    {markupPct > 0 && (
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-[10px] font-semibold text-violet-600 bg-violet-50 px-1.5 py-0.5 rounded border border-violet-200">Markup {markupPct}%</span>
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
                              <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-violet-600 uppercase">Selling</th>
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
                                    colorCls="text-violet-700" borderCls="border-violet-200" bgCls="bg-violet-50" />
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