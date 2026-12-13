'use client';

import { useState, useMemo } from 'react';
import { Plus, Trash2, Plane, Info, ChevronDown, Calendar, CopyPlus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  AirlineSectorV2, AirlineServiceType, AirlineType,
  InventoryAirlineSector, CharterAircraftType,
} from './Servicesharedairlinev2';
import {
  calcAirlineSectorPrices, isFlatUsdAirline,
  CHARTER_AIRCRAFT_OPTIONS, DEFAULT_FLAT_MARKUP_PCT,
} from './Servicesharedairlinev2';

interface AirlineV2StepProps {
  airlineType:      AirlineType;
  serviceType:      AirlineServiceType;
  vatRate:          number | null;
  usdRate:          number | null;
  markupPct:        number;
  sectors:          AirlineSectorV2[];
  inventorySectors: InventoryAirlineSector[];
  onChange:         (sectors: AirlineSectorV2[]) => void;
  /** Edit mode only — shows the "New validity" action on each sector card. */
  allowAddValidity?: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Display a raw (unrounded) number to 2 decimal places, no Math.ceil */
function fmtRaw(n: number, prefix: string) {
  if (!n || n === 0) return `${prefix} 0`;
  const fixed = n.toFixed(2).replace(/\.?0+$/, '');
  return `${prefix} ${parseFloat(fixed).toLocaleString('en-NP')}`;
}

function fmtNPR(n: number) {
  return `NPR ${Math.ceil(n).toLocaleString('en-NP')}`;
}
function fmtUSD(n: number) {
  return `$${Math.ceil(n).toLocaleString('en-US')}`;
}

/** "2026-01-01" → "01 Jan 2026" (no timezone shift) */
function fmtDay(d: string | null | undefined): string {
  if (!d) return '?';
  const [y, m, day] = d.split('-').map(Number);
  if (!y || !m || !day) return d;
  const mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m - 1];
  return `${String(day).padStart(2, '0')} ${mon} ${y}`;
}

/**
 * Key that identifies "the same sector" across several validity periods.
 * Inventory sector id when chosen; otherwise the typed charter route; otherwise the row itself.
 */
function sectorGroupKey(s: AirlineSectorV2, isCharter: boolean): string {
  if (s.inventorySectorId) return `inv:${s.inventorySectorId}`;
  if (isCharter && s.sectorName?.trim()) return `name:${s.sectorName.trim().toLowerCase()}`;
  return `row:${s.id}`;
}

/**
 * Display order: sectors stay grouped in the order they first appear; inside a group the
 * newest validity (latest "valid from") comes first. Returns indexes into the original array,
 * so the stored order is never touched.
 */
function buildDisplayOrder(sectors: AirlineSectorV2[], isCharter: boolean): number[] {
  const groups = new Map<string, number[]>();
  sectors.forEach((s, i) => {
    const k = sectorGroupKey(s, isCharter);
    const arr = groups.get(k);
    if (arr) arr.push(i); else groups.set(k, [i]);
  });
  const out: number[] = [];
  groups.forEach(idxs => {
    idxs.sort((a, b) => {
      const fa = sectors[a].validFrom ?? '';
      const fb = sectors[b].validFrom ?? '';
      if (fa !== fb) return fb.localeCompare(fa);
      const ua = sectors[a].validUntil ?? '';
      const ub = sectors[b].validUntil ?? '';
      if (ua !== ub) return ub.localeCompare(ua);
      return a - b;
    });
    out.push(...idxs);
  });
  return out;
}

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ── Number input ──────────────────────────────────────────────────────────────

function NumInput({ label, value, onChange, prefix, placeholder, suffix }: {
  label:        string;
  value:        number;
  onChange:     (v: number) => void;
  prefix?:      string;
  placeholder?: string;
  suffix?:      string;
}) {
  const isNPR     = prefix === 'NPR';
  const padLeft   = isNPR ? 'pl-12' : prefix ? 'pl-7' : 'px-3';
  const prefixCls = isNPR
    ? 'left-3 text-[10px] font-bold'
    : 'left-2.5 text-xs font-semibold';

  return (
    <div>
      <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
        {label}
      </label>
      <div className="relative flex items-center">
        {prefix && (
          <span className={cn(
            'absolute pointer-events-none select-none text-stone-400',
            prefixCls,
          )}>
            {prefix}
          </span>
        )}
        <input
          type="number"
          min={0}
          step="any"
          value={value === 0 ? '' : value}
          placeholder={placeholder ?? '0'}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          className={cn(
            'w-full h-9 rounded-lg border border-stone-200 bg-white text-xs font-mono text-stone-800',
            'focus:outline-none focus:ring-2 focus:ring-stone-200 focus:border-stone-400 transition-all',
            padLeft,
            suffix ? 'pr-8' : 'pr-3',
          )}
        />
        {suffix && (
          <span className="absolute right-3 text-xs text-stone-400 pointer-events-none">{suffix}</span>
        )}
      </div>
    </div>
  );
}

function DateInput({ label, value, onChange }: {
  label:    string;
  value:    string | null | undefined;
  onChange: (v: string | null) => void;
}) {
  return (
    <div>
      <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
        {label}
      </label>
      <div className="relative flex items-center">
        <Calendar className="absolute left-3 w-3.5 h-3.5 text-stone-300 pointer-events-none" />
        <input
          type="date"
          value={value ?? ''}
          onChange={e => onChange(e.target.value || null)}
          className={cn(
            'w-full h-9 pl-8 pr-3 rounded-lg border border-stone-200 bg-white text-xs text-stone-700',
            'focus:outline-none focus:ring-2 focus:ring-stone-200 focus:border-stone-400 transition-all',
          )}
        />
      </div>
    </div>
  );
}

// ── Sector dropdown ───────────────────────────────────────────────────────────

function SectorDropdown({ items, selectedId, onSelect }: {
  items:      InventoryAirlineSector[];
  selectedId: string;
  onSelect:   (item: InventoryAirlineSector) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = items.find(i => i.id === selectedId);

  return (
    <div className="relative">
      <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
        Sector
      </label>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={cn(
          'w-full h-9 flex items-center justify-between px-3 text-xs rounded-lg border bg-white transition-all',
          open ? 'border-stone-400 ring-2 ring-stone-100' : 'border-stone-200 hover:border-stone-300',
        )}
      >
        <span className={cn('truncate font-mono font-semibold', selected ? 'text-stone-800' : 'text-stone-400')}>
          {selected?.name ?? 'Choose sector…'}
        </span>
        <ChevronDown className={cn('w-3.5 h-3.5 text-stone-400 shrink-0 ml-2 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-stone-200 rounded-xl shadow-lg overflow-hidden">
          {items.length === 0 ? (
            <p className="px-3 py-3 text-xs text-stone-400 text-center">No inventory sectors available</p>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-stone-50">
              {items.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { onSelect(item); setOpen(false); }}
                  className={cn(
                    'w-full text-left px-3 py-2.5 hover:bg-stone-50 transition-colors',
                    item.id === selectedId && 'bg-stone-50',
                  )}
                >
                  <span className="font-mono font-semibold text-stone-800 text-xs">{item.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Breakdown line ────────────────────────────────────────────────────────────

function BLine({ label, value, sub, color = 'text-stone-500', indent }: {
  label:   string;
  value:   string;
  sub?:    string;
  color?:  string;
  indent?: boolean;
}) {
  return (
    <div className={cn(
      'flex items-start justify-between py-1.5 border-b border-stone-50 last:border-0',
      indent && 'pl-3',
    )}>
      <div className="flex items-baseline gap-1 flex-wrap">
        {indent && <span className="text-stone-300 text-[10px] select-none mr-0.5">└</span>}
        <span className={cn('text-[11px]', color)}>{label}</span>
        {sub && <span className="text-[10px] text-stone-400">{sub}</span>}
      </div>
      <span className={cn('text-[11px] font-mono font-semibold tabular-nums shrink-0 ml-3', color)}>{value}</span>
    </div>
  );
}

// ── Price breakdown card ──────────────────────────────────────────────────────

function PriceBreakdown({ sector, serviceType, vatPct, markupPct, usdRate, airlineType }: {
  sector:      AirlineSectorV2;
  serviceType: AirlineServiceType;
  vatPct:      number;
  markupPct:   number;
  usdRate:     number | null;
  airlineType: AirlineType;
}) {
  // For international / charter, use per-sector markupPct; otherwise use group markupPct
  const effectiveMarkup = isFlatUsdAirline(airlineType)
    ? (sector.markupPct ?? DEFAULT_FLAT_MARKUP_PCT)
    : markupPct;

  const calc = useMemo(() => calcAirlineSectorPrices({
    baseFareRate:      sector.baseFareRate,
    fuelSurchargeRate: sector.fuelSurchargeRate,
    airportTaxRate:    sector.airportTaxRate,
    vatPct,
    markupPct:         effectiveMarkup,
    usdRate,
    airlineType,
  }), [
    sector.baseFareRate, sector.fuelSurchargeRate, sector.airportTaxRate,
    vatPct, effectiveMarkup, usdRate, airlineType,
  ]);

  if (!sector.inventorySectorId && airlineType !== 'charter') return null;

  const isForeigner  = airlineType === 'foreigner';
  const isCommission = serviceType === 'commission';
  const prefix       = isForeigner ? '$' : 'NPR';

  const sellingFinal = isForeigner ? calc.sellingUSD    : calc.sellingNPR;
  const agentFinal   = isForeigner ? calc.agentPriceUSD : calc.agentPriceNPR;
  const fmtFinal     = isForeigner ? fmtUSD             : fmtNPR;

  if (isFlatUsdAirline(airlineType)) {
    const isCharterType = airlineType === 'charter';
    const markupAmount = sector.baseFareRate * effectiveMarkup / 100;
    const sellingUSD   = Math.ceil(sector.baseFareRate + markupAmount);

    return (
      <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 space-y-0.5">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-2">
          Selling price breakdown
        </p>
        <BLine label={isCharterType ? 'Charter price (USD)' : 'Base fare (USD)'} value={`$${sector.baseFareRate.toLocaleString('en-US')}`} color="text-stone-700" />
        <BLine
          label="Markup"
          sub={`(${effectiveMarkup}% × $${sector.baseFareRate.toLocaleString('en-US')})`}
          value={`+ $${markupAmount.toFixed(2)}`}
          color="text-stone-500"
          indent
        />
        <div className="pt-2 mt-1 border-t border-stone-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-emerald-700">
              Selling price (USD) <span className="font-normal text-stone-400 text-[10px]">math.ceil applied</span>
            </span>
            <span className="text-base font-semibold font-mono tabular-nums text-emerald-700">
              {fmtUSD(sellingUSD)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">

      {/* ── SELLING PRICE BREAKDOWN ── */}
      <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 space-y-0.5">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-2">
          Selling price breakdown
        </p>

        <BLine
          label="Base fare"
          value={fmtRaw(sector.baseFareRate, prefix)}
          color="text-stone-700"
        />
        <BLine
          label="VAT on base"
          sub={`(${vatPct}% × ${fmtRaw(sector.baseFareRate, prefix)})`}
          value={`+ ${fmtRaw(calc.vatOnBase, prefix)}`}
          color="text-stone-500"
          indent
        />
        <BLine
          label="Fuel surcharge"
          value={`+ ${fmtRaw(sector.fuelSurchargeRate, prefix)}`}
          color="text-amber-600"
        />
        <BLine
          label="VAT on fuel"
          sub={`(${vatPct}% × ${fmtRaw(sector.fuelSurchargeRate, prefix)})`}
          value={`+ ${fmtRaw(calc.vatOnFuel, prefix)}`}
          color="text-stone-400"
          indent
        />
        <BLine
          label="Airport charge"
          value={`+ ${fmtRaw(sector.airportTaxRate, prefix)}`}
          color="text-sky-600"
        />

        {/* Selling total */}
        <div className="pt-2 mt-1 border-t border-stone-200 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className={cn(
              'text-[11px] font-semibold',
              isForeigner ? 'text-emerald-700' : 'text-sky-700',
            )}>
              Selling price {isForeigner ? '(USD)' : '(NPR)'} <span className="font-normal text-stone-400 text-[10px]">math.ceil applied</span>
            </span>
            <span className={cn(
              'text-base font-semibold font-mono tabular-nums',
              isForeigner ? 'text-emerald-700' : 'text-sky-700',
            )}>
              {fmtFinal(sellingFinal)}
            </span>
          </div>
          {!isForeigner && usdRate && usdRate > 0 && calc.sellingUSD > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-stone-400">≈ USD (1 USD = NPR {Number(usdRate).toLocaleString()})</span>
              <span className="text-sm font-semibold font-mono tabular-nums text-emerald-600">{fmtUSD(calc.sellingUSD)}</span>
            </div>
          )}
          {!isForeigner && (!usdRate || usdRate <= 0) && (
            <p className="text-[10px] text-amber-500">USD rate not configured — USD equivalent unavailable.</p>
          )}
        </div>
      </div>

      {/* ── AGENT PRICE BREAKDOWN (commission only) ── */}
      {isCommission && (
        <div className="bg-rose-50 rounded-xl border border-rose-200 p-4 space-y-0.5">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-rose-400 mb-2">
            Agent price breakdown
          </p>

          {/* Base fare */}
          <BLine
            label="Base fare"
            value={fmtRaw(sector.baseFareRate, prefix)}
            color="text-stone-700"
          />

          {/* Commission deduction — immediately below base fare */}
          <div className="my-1 rounded-lg border border-rose-200 bg-white px-3 py-2 space-y-1">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-rose-600">Commission deduction</span>
                <span className="ml-1.5 text-[10px] text-rose-400">
                  (½ × {markupPct}% of base fare)
                </span>
              </div>
              <span className="text-[11px] font-mono font-semibold tabular-nums text-rose-600">
                − {fmtRaw(calc.commissionAmount, prefix)}
              </span>
            </div>
            <div className="text-[10px] text-rose-400 leading-relaxed">
              {markupPct}% × {fmtRaw(sector.baseFareRate, prefix)} = {fmtRaw(sector.baseFareRate * markupPct / 100, prefix)}
              {' → '} ÷ 2 = {fmtRaw(calc.commissionAmount, prefix)}
            </div>
          </div>

          {/* Reduced base fare */}
          <div className="flex items-center justify-between py-1.5 border-b border-rose-100">
            <span className="text-[11px] font-semibold text-rose-700">Reduced base fare</span>
            <span className="text-[11px] font-mono font-semibold tabular-nums text-rose-700">
              = {fmtRaw(calc.reducedBaseFare, prefix)}
            </span>
          </div>

          {/* VAT on reduced base */}
          <BLine
            label="VAT on reduced base"
            sub={`(${vatPct}% × ${fmtRaw(calc.reducedBaseFare, prefix)})`}
            value={`+ ${fmtRaw(calc.agentVatOnBase, prefix)}`}
            color="text-stone-500"
            indent
          />

          {/* Fuel surcharge */}
          <BLine
            label="Fuel surcharge"
            value={`+ ${fmtRaw(sector.fuelSurchargeRate, prefix)}`}
            color="text-amber-600"
          />

          {/* VAT on fuel */}
          <BLine
            label="VAT on fuel"
            sub={`(${vatPct}% × ${fmtRaw(sector.fuelSurchargeRate, prefix)})`}
            value={`+ ${fmtRaw(calc.vatOnFuel, prefix)}`}
            color="text-stone-400"
            indent
          />

          {/* Airport charge */}
          <BLine
            label="Airport charge"
            value={`+ ${fmtRaw(sector.airportTaxRate, prefix)}`}
            color="text-sky-600"
          />

          {/* Agent price total */}
          <div className="pt-2 mt-1 border-t border-rose-200 space-y-1.5">
            <div className="flex items-center justify-between bg-rose-100 border border-rose-200 rounded-lg px-3 py-2">
              <div>
                <span className="text-[11px] font-semibold text-rose-700">Agent price</span>
                <span className="ml-1.5 text-[9px] text-rose-400 uppercase tracking-wide font-semibold">
                  {isForeigner ? 'USD' : 'NPR'} · math.ceil applied
                </span>
              </div>
              <span className="text-base font-semibold font-mono tabular-nums text-rose-700">
                {fmtFinal(agentFinal)}
              </span>
            </div>

            {!isForeigner && usdRate && usdRate > 0 && calc.agentPriceUSD > 0 && (
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] text-rose-400">≈ Agent price USD</span>
                <span className="text-sm font-semibold font-mono tabular-nums text-rose-500">
                  {fmtUSD(calc.agentPriceUSD)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── RMT PRICE BREAKDOWN (commission only) ── */}
      {isCommission && (
        <div className="bg-violet-50 rounded-xl border border-violet-200 p-4 space-y-0.5">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-violet-400 mb-2">
            RMT price breakdown
          </p>

          {/* Base fare */}
          <BLine
            label="Base fare"
            value={fmtRaw(sector.baseFareRate, prefix)}
            color="text-stone-700"
          />

          {/* Commission deduction — immediately below base fare */}
          <div className="my-1 rounded-lg border border-violet-200 bg-white px-3 py-2 space-y-1">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-violet-600">Commission deduction</span>
                <span className="ml-1.5 text-[10px] text-violet-400">
                  ({markupPct}% of base fare)
                </span>
              </div>
              <span className="text-[11px] font-mono font-semibold tabular-nums text-violet-600">
                − {fmtRaw(calc.rmtCommissionAmount, prefix)}
              </span>
            </div>
            <div className="text-[10px] text-violet-400 leading-relaxed">
              {markupPct}% × {fmtRaw(sector.baseFareRate, prefix)} = {fmtRaw(calc.rmtCommissionAmount, prefix)}
            </div>
          </div>

          {/* Reduced base fare */}
          <div className="flex items-center justify-between py-1.5 border-b border-violet-100">
            <span className="text-[11px] font-semibold text-violet-700">Reduced base fare</span>
            <span className="text-[11px] font-mono font-semibold tabular-nums text-violet-700">
              = {fmtRaw(calc.rmtReducedBaseFare, prefix)}
            </span>
          </div>

          {/* VAT on reduced base */}
          <BLine
            label="VAT on reduced base"
            sub={`(${vatPct}% × ${fmtRaw(calc.rmtReducedBaseFare, prefix)})`}
            value={`+ ${fmtRaw(calc.rmtVatOnBase, prefix)}`}
            color="text-stone-500"
            indent
          />

          {/* Fuel surcharge */}
          <BLine
            label="Fuel surcharge"
            value={`+ ${fmtRaw(sector.fuelSurchargeRate, prefix)}`}
            color="text-amber-600"
          />

          {/* VAT on fuel */}
          <BLine
            label="VAT on fuel"
            sub={`(${vatPct}% × ${fmtRaw(sector.fuelSurchargeRate, prefix)})`}
            value={`+ ${fmtRaw(calc.vatOnFuel, prefix)}`}
            color="text-stone-400"
            indent
          />

          {/* Airport charge */}
          <BLine
            label="Airport charge"
            value={`+ ${fmtRaw(sector.airportTaxRate, prefix)}`}
            color="text-sky-600"
          />

          {/* RMT price total */}
          <div className="pt-2 mt-1 border-t border-violet-200 space-y-1.5">
            <div className="flex items-center justify-between bg-violet-100 border border-violet-200 rounded-lg px-3 py-2">
              <div>
                <span className="text-[11px] font-semibold text-violet-700">RMT price</span>
                <span className="ml-1.5 text-[9px] text-violet-400 uppercase tracking-wide font-semibold">
                  {isForeigner ? 'USD' : 'NPR'} · math.ceil applied
                </span>
              </div>
              <span className="text-base font-semibold font-mono tabular-nums text-violet-700">
                {fmtFinal(isForeigner ? calc.rmtPriceUSD : calc.rmtPriceNPR)}
              </span>
            </div>

            {!isForeigner && usdRate && usdRate > 0 && calc.rmtPriceUSD > 0 && (
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] text-violet-400">≈ RMT price USD</span>
                <span className="text-sm font-semibold font-mono tabular-nums text-violet-500">
                  {fmtUSD(calc.rmtPriceUSD)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sector card ───────────────────────────────────────────────────────────────

function SectorCard({
  sector, index, serviceType, vatPct, markupPct, usdRate,
  airlineType, inventorySectors, onUpdate, onRemove,
  allowAddValidity, onAddValidity, validityCount,
}: {
  sector:           AirlineSectorV2;
  index:            number;
  serviceType:      AirlineServiceType;
  vatPct:           number;
  markupPct:        number;
  usdRate:          number | null;
  airlineType:      AirlineType;
  inventorySectors: InventoryAirlineSector[];
  onUpdate:         (s: AirlineSectorV2) => void;
  onRemove:         () => void;
  allowAddValidity?: boolean;
  /** Returns an error message, or null when the copy was created. */
  onAddValidity?:    (from: string, until: string) => string | null;
  /** How many validity periods exist for this sector (incl. this one). */
  validityCount:     number;
}) {
  const isForeigner  = airlineType === 'foreigner';
  const isIntl       = isFlatUsdAirline(airlineType);   // international OR charter (flat USD + markup%)
  const isCharter    = airlineType === 'charter';
  const isCommission = serviceType === 'commission';
  const currPrefix   = isForeigner ? '$' : 'NPR';

  // Collapse / expand the whole card
  const [collapsed, setCollapsed] = useState(false);

  // "New validity" inline form
  const [addingValidity, setAddingValidity] = useState(false);
  const [newFrom,  setNewFrom]  = useState<string | null>(null);
  const [newUntil, setNewUntil] = useState<string | null>(null);
  const [validityError, setValidityError] = useState<string | null>(null);

  const canCopy = isCharter ? !!sector.sectorName?.trim() : !!sector.inventorySectorId;

  const closeValidityForm = () => {
    setAddingValidity(false);
    setNewFrom(null);
    setNewUntil(null);
    setValidityError(null);
  };

  const submitValidity = () => {
    if (!newFrom || !newUntil) { setValidityError('Choose both a valid-from and a valid-until date.'); return; }
    if (newUntil < newFrom)    { setValidityError('Valid until must be on or after valid from.'); return; }
    const err = onAddValidity?.(newFrom, newUntil) ?? null;
    if (err) { setValidityError(err); return; }
    closeValidityForm();
  };

  // Validity status badge (only when dates are set)
  const today = todayISO();
  const validityBadge = (() => {
    if (!sector.validFrom && !sector.validUntil) return null;
    if (sector.validUntil && sector.validUntil < today) return { label: 'Expired',  cls: 'bg-red-50 text-red-600 border-red-200' };
    if (sector.validFrom  && sector.validFrom  > today) return { label: 'Upcoming', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
    return { label: 'Current', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  })();

  // For international / charter, use per-sector markup; default to 10 if unset
  const sectorMarkup = isIntl ? (sector.markupPct ?? DEFAULT_FLAT_MARKUP_PCT) : markupPct;

  const selectSector = (item: InventoryAirlineSector) => {
    onUpdate({ ...sector, inventorySectorId: item.id, sectorName: item.name });
  };

  return (
    <div className="bg-white rounded-xl border border-stone-200">
      {/* Header */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed(c => !c)}
        onKeyDown={e => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCollapsed(c => !c); }
        }}
        className={cn(
          'flex items-center gap-3 px-4 py-3 bg-stone-50 cursor-pointer select-none',
          collapsed ? 'rounded-xl' : 'border-b border-stone-100 rounded-t-xl',
        )}
      >
        <div className="w-6 h-6 rounded-md bg-white border border-stone-200 flex items-center justify-center text-[11px] font-semibold text-stone-500 shrink-0">
          {index + 1}
        </div>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className={cn(
            'font-mono text-xs font-semibold',
            sector.sectorName ? 'text-stone-800' : 'text-stone-400',
          )}>
            {sector.sectorName || (isCharter ? 'New charter flight' : 'New sector')}
          </span>
          <span className={cn(
            'text-[9px] font-semibold px-1.5 py-0.5 rounded border',
            isCharter
              ? 'bg-amber-50 text-amber-700 border-amber-200'
              : isIntl
              ? 'bg-sky-50 text-sky-700 border-sky-200'
              : isForeigner
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                : 'bg-sky-50 text-sky-700 border-sky-200',
          )}>
            {isCharter ? 'Charter · USD' : isIntl ? 'International · USD' : isForeigner ? 'Foreigner · USD' : 'Local · NPR'}
          </span>
          {isCommission && !isIntl && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-200">
              Commission {markupPct}%
            </span>
          )}
          {isIntl && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-sky-50 text-sky-700 border-sky-200">
              {sectorMarkup}% markup
            </span>
          )}
          {(sector.validFrom || sector.validUntil) && (
            <span className="inline-flex items-center gap-1 text-[10px] text-stone-500 font-mono">
              <Calendar className="w-3 h-3 text-stone-300" />
              {fmtDay(sector.validFrom)} → {fmtDay(sector.validUntil)}
            </span>
          )}
          {validityBadge && (
            <span className={cn('text-[9px] font-semibold px-1.5 py-0.5 rounded border', validityBadge.cls)}>
              {validityBadge.label}
            </span>
          )}
          {validityCount > 1 && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-stone-100 text-stone-500 border-stone-200">
              {validityCount} validities
            </span>
          )}
        </div>
        {allowAddValidity && (
          <button
            type="button"
            disabled={!canCopy}
            title={canCopy ? 'Copy this sector into a new validity period' : 'Choose a sector first'}
            onClick={e => {
              e.stopPropagation();
              setCollapsed(false);
              setAddingValidity(v => !v);
              setValidityError(null);
            }}
            className="flex items-center gap-1 h-6 px-2 rounded-md border border-stone-200 bg-white text-[10px] font-semibold text-stone-600 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
          >
            <CopyPlus className="w-3 h-3" />
            New validity
          </button>
        )}
        <button
          type="button"
          onClick={e => { e.stopPropagation(); onRemove(); }}
          className="w-6 h-6 rounded flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        <ChevronDown className={cn('w-4 h-4 text-stone-400 shrink-0 transition-transform', !collapsed && 'rotate-180')} />
      </div>

      {/* ── New validity form ── */}
      {allowAddValidity && addingValidity && !collapsed && (
        <div className="px-4 py-3 bg-sky-50 border-b border-sky-100 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[11px] text-sky-700 leading-relaxed">
              <span className="font-semibold">Add a new validity for {sector.sectorName || 'this sector'}.</span>{' '}
              The sector, base fare{isIntl ? '' : ', fuel surcharge, airport charge'}{isIntl ? ', markup' : ''} and terms &amp; conditions
              are copied from this card — change them in the new card afterwards if needed.
            </p>
            <button
              type="button"
              onClick={closeValidityForm}
              className="w-5 h-5 rounded flex items-center justify-center text-sky-400 hover:text-sky-700 hover:bg-sky-100 transition-colors shrink-0"
              aria-label="Cancel new validity"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <DateInput label="New valid from"  value={newFrom}  onChange={v => { setNewFrom(v);  setValidityError(null); }} />
            <DateInput label="New valid until" value={newUntil} onChange={v => { setNewUntil(v); setValidityError(null); }} />
          </div>
          {validityError && <p className="text-[11px] text-red-600">{validityError}</p>}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={submitValidity}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-700 transition-colors"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              Create validity
            </button>
            <button
              type="button"
              onClick={closeValidityForm}
              className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-600 hover:bg-stone-50 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {!collapsed && (
      <div className="p-4 space-y-4">
        {/* Row 1: Sector (or free-text charter route) + validity */}
        {isCharter && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
                Route / Sector
              </label>
              <input
                type="text"
                value={sector.sectorName}
                placeholder="e.g. Kathmandu – Lukla – Kathmandu (Helicopter)"
                onChange={e => onUpdate({ ...sector, sectorName: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-stone-200 bg-white text-xs font-mono font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-stone-200 focus:border-stone-400 transition-all"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
                Aircraft
              </label>
              <select
                value={sector.aircraftType ?? 'helicopter'}
                onChange={e => onUpdate({ ...sector, aircraftType: e.target.value as CharterAircraftType })}
                className="w-full h-9 px-2.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-stone-200 focus:border-stone-400 transition-all"
              >
                {CHARTER_AIRCRAFT_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}
        <div className={cn('grid gap-3', isCharter ? 'grid-cols-2' : 'grid-cols-3')}>
          {!isCharter && (
            <SectorDropdown
              items={inventorySectors}
              selectedId={sector.inventorySectorId}
              onSelect={selectSector}
            />
          )}
          <DateInput
            label="Valid from"
            value={sector.validFrom}
            onChange={v => onUpdate({ ...sector, validFrom: v })}
          />
          <DateInput
            label="Valid until"
            value={sector.validUntil}
            onChange={v => onUpdate({ ...sector, validUntil: v })}
          />
        </div>

        {/* Row 2: Rate inputs */}
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-2">
            Rates ({isCharter ? 'USD — enter the charter price quoted in $' : isIntl ? 'USD — enter base fare in $' : isForeigner ? 'USD — enter in $' : 'NPR — enter in NPR'})
          </p>
          <div className={cn('grid gap-3', isIntl ? 'grid-cols-1 max-w-xs' : 'grid-cols-3')}>
            <NumInput
              label={isCharter ? 'Charter price' : 'Base fare'}
              value={sector.baseFareRate}
              onChange={v => onUpdate({ ...sector, baseFareRate: v })}
              prefix={isIntl ? '$' : currPrefix}
            />
            {!isIntl && (
              <>
                <NumInput
                  label="Fuel surcharge"
                  value={sector.fuelSurchargeRate}
                  onChange={v => onUpdate({ ...sector, fuelSurchargeRate: v })}
                  prefix={currPrefix}
                />
                <NumInput
                  label="Airport charge"
                  value={sector.airportTaxRate}
                  onChange={v => onUpdate({ ...sector, airportTaxRate: v })}
                  prefix={currPrefix}
                />
              </>
            )}
          </div>
          {!isIntl && (
            <p className="text-[10px] text-stone-400 mt-1.5">
              Fuel surcharge and airport charge are <strong>absolute amounts</strong>, not percentages.
            </p>
          )}
        </div>

        {/* ── International / Charter: Markup % — per sector, below rates ── */}
        {isIntl && (
          <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-widest text-sky-600 mb-1.5">
                  Markup %
                </label>
                <div className="relative flex items-center">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={sectorMarkup === 0 ? '' : sectorMarkup}
                    placeholder="10"
                    onChange={e => onUpdate({ ...sector, markupPct: parseFloat(e.target.value) || 0 })}
                    className="w-full h-9 pl-3 pr-8 rounded-lg border border-sky-200 bg-white text-xs font-mono text-stone-800 focus:outline-none focus:ring-2 focus:ring-sky-200 focus:border-sky-400 transition-all"
                  />
                  <span className="absolute right-3 text-xs text-stone-400 pointer-events-none">%</span>
                </div>
                <p className="text-[10px] text-sky-500 mt-1">
                  {isCharter ? 'Selling = Charter price + ' : 'Selling = Base + '}{sectorMarkup}{'% → '}
                  <span className="font-mono font-semibold text-sky-700">
                    {sector.baseFareRate
                      ? `$${Math.ceil(sector.baseFareRate + sector.baseFareRate * sectorMarkup / 100).toLocaleString('en-US')}`
                      : '—'}
                  </span>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── Terms & Conditions — all airline types, per sector ── */}
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
            Terms &amp; Conditions of Ticket
            <span className="ml-1.5 normal-case font-normal text-stone-300">(optional)</span>
          </label>
          <textarea
            rows={2}
            value={sector.termAndCondition ?? ''}
            placeholder="Enter ticket terms and conditions…"
            onChange={e => onUpdate({ ...sector, termAndCondition: e.target.value || null })}
            className="w-full px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs text-stone-700 resize-none focus:outline-none focus:ring-2 focus:ring-stone-200 focus:border-stone-400 transition-all"
          />
        </div>

        {/* VAT badge — not shown for international / charter */}
        {sector.inventorySectorId && !isIntl && (
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-stone-400">Applied VAT:</span>
            <span className="inline-flex items-center text-[10px] bg-stone-100 text-stone-600 border border-stone-200 rounded px-2 py-0.5">
              {vatPct}%
            </span>
            {!isForeigner && usdRate && (
              <span className="inline-flex items-center text-[10px] bg-stone-100 text-stone-600 border border-stone-200 rounded px-2 py-0.5">
                1 USD = NPR {Number(usdRate).toLocaleString()}
              </span>
            )}
          </div>
        )}

        {/* Breakdown — show once a sector is chosen and base fare > 0 */}
        {(sector.inventorySectorId || isCharter) && sector.baseFareRate > 0 && (
          <PriceBreakdown
            sector={sector}
            serviceType={serviceType}
            vatPct={vatPct}
            markupPct={markupPct}
            usdRate={usdRate}
            airlineType={airlineType}
          />
        )}
      </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function AirlineV2Step({
  airlineType, serviceType, vatRate, usdRate, markupPct,
  sectors, inventorySectors, onChange, allowAddValidity = false,
}: AirlineV2StepProps) {
  const vat          = vatRate ?? 13;
  const isForeigner  = airlineType === 'foreigner';
  const isCommission = serviceType === 'commission';
  const isIntl       = isFlatUsdAirline(airlineType);   // international OR charter
  const isCharter    = airlineType === 'charter';
  // Charter routes are typed in freely, so no inventory sectors are needed.
  const canAddSector = isCharter || inventorySectors.length > 0;

  const addSector = () => {
    onChange([...sectors, {
      id:                   uid(),
      inventorySectorId:    '',
      sectorName:           '',
      aircraftType:         isCharter ? 'helicopter' : undefined,
      baseFareRate:         0,
      fuelSurchargeRate:    0,
      airportTaxRate:       0,
      validFrom:            null,
      validUntil:           null,
      markupPct:            isIntl ? DEFAULT_FLAT_MARKUP_PCT : undefined,
      termAndCondition:     null,
      vatRateSnapshot:      vat,
      routeType:            isIntl
        ? 'international'
        : isForeigner ? 'international' : 'national',
      economySellingNPR:    0,
      economySellingUSD:    0,
      businessSellingNPR:   0,
      businessSellingUSD:   0,
      commissionSellingNPR: 0,
      commissionSellingUSD: 0,
      currency:             isIntl || isForeigner ? 'USD' : 'NPR',
    }]);
  };

  const updateSector = (idx: number, s: AirlineSectorV2) => {
    const next = [...sectors]; next[idx] = s; onChange(next);
  };
  const removeSector = (idx: number) => onChange(sectors.filter((_, i) => i !== idx));

  // Newest validity first inside each sector group (display only — stored order is unchanged)
  const displayOrder = useMemo(
    () => buildDisplayOrder(sectors, isCharter),
    [sectors, isCharter],
  );
  const groupCounts = useMemo(() => {
    const m = new Map<string, number>();
    sectors.forEach(s => {
      const k = sectorGroupKey(s, isCharter);
      m.set(k, (m.get(k) ?? 0) + 1);
    });
    return m;
  }, [sectors, isCharter]);

  /** Copy sector `idx` into a new validity period. Returns an error message or null. */
  const addValidity = (idx: number, from: string, until: string): string | null => {
    const src = sectors[idx];
    if (!src) return 'Sector not found.';

    // A charter route that has never been saved has no stable id yet — give it the same
    // synthetic id the payload builder would, so the copy and the original stay one group.
    const base: AirlineSectorV2 = (isCharter && !src.inventorySectorId)
      ? { ...src, inventorySectorId: `charter-${src.id}` }
      : src;

    const key = sectorGroupKey(base, isCharter);
    const dup = sectors.some((s, i) =>
      i !== idx
      && sectorGroupKey(s, isCharter) === key
      && s.validFrom === from && s.validUntil === until);
    if (dup || (base.validFrom === from && base.validUntil === until)) {
      return 'A validity with these exact dates already exists for this sector.';
    }

    const copy: AirlineSectorV2 = { ...base, id: uid(), validFrom: from, validUntil: until };

    const next = sectors.map((s, i) => (i === idx ? base : s));
    // insert right after the last member of this group so nothing else shifts position
    let last = idx;
    next.forEach((s, i) => { if (sectorGroupKey(s, isCharter) === key) last = Math.max(last, i); });
    next.splice(last + 1, 0, copy);
    onChange(next);
    return null;
  };

  return (
    <div className="space-y-4">
      {/* Info banner */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl">
        <Info className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-[11px] text-stone-600 font-semibold leading-none">
            {isForeigner
              ? 'USD Fare'
              : isCharter
                ? 'Charter Flight'
                : isIntl
                  ? 'International Sector'
                  : 'NPR Fare'
            }{' · '}
            {isIntl
              ? <span className="text-sky-600">{isCharter ? 'Charter price (USD)' : 'Base (USD)'} + Markup% = Selling (USD)</span>
              : <span className={isCommission ? 'text-rose-600' : 'text-emerald-600'}>
                  {isCommission ? 'Commission' : 'Non-Commission'}
                </span>
            }
          </p>
          <p className="text-[11px] text-stone-500 leading-relaxed">
            {isIntl
              ? <>
                  <span className="font-medium text-stone-600">Formula:</span> {isCharter ? 'Charter price' : 'Base fare'} (USD) + markup% → math.ceil = Selling price (USD). No VAT, no conversion.
                  {' '}{isCharter
                    ? 'Charter routes and prices are not fixed — type the route, pick the aircraft and enter the quoted price. Markup defaults to 10% and can be changed per flight.'
                    : 'Markup % and terms & conditions can be set per sector below.'}
                </>
              : <>
                  <span className="font-medium text-stone-600">Selling:</span>{' '}
                  Base + VAT(Base) + Fuel + VAT(Fuel) + Airport → math.ceil
                  {isCommission && (
                    <>
                      {' · '}
                      <span className="font-medium text-stone-600">Agent price:</span>{' '}
                      Commission = ½ × ({markupPct}% of Base fare) · Reduced base = Base − Commission
                      · Recalculate: ReducedBase + VAT(ReducedBase) + Fuel + VAT(Fuel) + Airport → math.ceil
                      {' · '}
                      <span className="font-medium text-stone-600">RMT price:</span>{' '}
                      same as Agent price, with Commission = {markupPct}% of Base fare (not halved)
                    </>
                  )}
                  {' — '}
                  {isForeigner
                    ? 'All rates in USD.'
                    : 'All rates in NPR · USD equivalent via configured rate.'
                  }
                  {' '}Terms &amp; conditions can be set per sector below.
                </>
            }
            {vatRate === null && !isIntl && (
              <span className="block text-amber-600 font-medium mt-1">VAT not configured — defaulting to 13%</span>
            )}
          </p>
        </div>
      </div>

      {sectors.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
          <div className="w-12 h-12 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-4">
            <Plane className="w-5 h-5 text-stone-400" />
          </div>
          <p className="text-sm font-medium text-stone-600 mb-1">{isCharter ? 'No charter flights added' : 'No sectors added'}</p>
          <p className="text-xs text-stone-400 mb-5 text-center max-w-xs">
            {isCharter
              ? 'Add a charter flight, type the route and enter the quoted price.'
              : 'Select a sector from inventory, then enter the fare rates manually.'}
          </p>
          {!canAddSector && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4 text-center">
              No airline sectors in inventory. Add them first.
            </p>
          )}
          <button
            onClick={addSector}
            disabled={!canAddSector}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-700 disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />{isCharter ? 'Add charter flight' : 'Add sector'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {displayOrder.map((i, pos) => {
            const s = sectors[i];
            return (
            <SectorCard
              key={s.id}
              sector={s}
              index={pos}
              serviceType={serviceType}
              vatPct={vat}
              markupPct={markupPct}
              usdRate={usdRate}
              airlineType={airlineType}
              inventorySectors={inventorySectors}
              onUpdate={ns => updateSector(i, ns)}
              onRemove={() => removeSector(i)}
              allowAddValidity={allowAddValidity}
              onAddValidity={(from, until) => addValidity(i, from, until)}
              validityCount={groupCounts.get(sectorGroupKey(s, isCharter)) ?? 1}
            />
            );
          })}
          <button
            onClick={addSector}
            disabled={!canAddSector}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-stone-200 text-xs font-medium text-stone-500 hover:bg-stone-50 hover:border-stone-300 disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />{isCharter ? 'Add another charter flight' : 'Add another sector'}
          </button>
        </div>
      )}
    </div>
  );
}

function uid() { return Math.random().toString(36).slice(2, 10); }