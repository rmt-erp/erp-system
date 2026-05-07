'use client';

import { useState, useMemo } from 'react';
import { Plus, Trash2, Plane, Info, ChevronDown, Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  AirlineSectorV2, AirlineServiceType, AirlineType,
  InventoryAirlineSector,
} from './Servicesharedairlinev2';
import { calcAirlineSectorPrices } from './Servicesharedairlinev2';

interface AirlineV2StepProps {
  airlineType:      AirlineType;
  serviceType:      AirlineServiceType;
  vatRate:          number | null;
  usdRate:          number | null;
  markupPct:        number;
  sectors:          AirlineSectorV2[];
  inventorySectors: InventoryAirlineSector[];
  onChange:         (sectors: AirlineSectorV2[]) => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtNPR(n: number) {
  return `NPR ${Math.ceil(n).toLocaleString('en-NP')}`;
}
function fmtUSD(n: number) {
  return `$${Math.ceil(n).toLocaleString('en-US')}`;
}

// ── Number input — fixed prefix width ────────────────────────────────────────

function NumInput({ label, value, onChange, prefix, placeholder }: {
  label:        string;
  value:        number;
  onChange:     (v: number) => void;
  prefix?:      string;
  placeholder?: string;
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
            'w-full h-9 rounded-lg border border-stone-200 bg-white text-xs font-mono text-stone-800 pr-3',
            'focus:outline-none focus:ring-2 focus:ring-stone-200 focus:border-stone-400 transition-all',
            padLeft,
          )}
        />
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

function BLine({ label, value, sub, color = 'text-stone-500' }: {
  label: string; value: string; sub?: string; color?: string;
}) {
  return (
    <div className="flex items-start justify-between py-1.5 border-b border-stone-50 last:border-0">
      <div>
        <span className={cn('text-[11px]', color)}>{label}</span>
        {sub && <span className="ml-1 text-[10px] text-stone-400">{sub}</span>}
      </div>
      <span className={cn('text-[11px] font-mono font-semibold tabular-nums', color)}>{value}</span>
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
  const calc = useMemo(() => calcAirlineSectorPrices({
    baseFareRate:      sector.baseFareRate,
    fuelSurchargeRate: sector.fuelSurchargeRate,
    airportTaxRate:    sector.airportTaxRate,
    vatPct,
    markupPct,
    usdRate,
    airlineType,
  }), [
    sector.baseFareRate, sector.fuelSurchargeRate, sector.airportTaxRate,
    vatPct, markupPct, usdRate, airlineType,
  ]);

  if (!sector.inventorySectorId) return null;

  const isForeigner  = airlineType === 'foreigner';
  const isCommission = serviceType === 'commission';

  // Selling price — always the full price regardless of commission
  const sellingNPR = calc.sellingNPR;
  const sellingUSD = calc.sellingUSD;

  // Agent price — selling minus commission (commission = markupPct% of selling)
  const agentNPR = calc.agentPriceNPR;
  const agentUSD = calc.agentPriceUSD;

  const primaryFmt   = isForeigner ? fmtUSD : fmtNPR;
  const primaryValue = isForeigner ? sellingUSD : sellingNPR;
  const agentValue   = isForeigner ? agentUSD : agentNPR;

  return (
    <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 space-y-0.5">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-2">
        Price breakdown
      </p>

      <BLine
        label="Base fare"
        value={primaryFmt(sector.baseFareRate)}
        color="text-stone-700"
      />
      <BLine
        label="VAT on base"
        sub={`(${vatPct}%)`}
        value={`+ ${primaryFmt(calc.vatOnBase)}`}
        color="text-stone-500"
      />
      <BLine
        label="Fuel surcharge"
        sub="(absolute)"
        value={`+ ${primaryFmt(sector.fuelSurchargeRate)}`}
        color="text-amber-600"
      />
      <BLine
        label="VAT on fuel"
        sub={`(${vatPct}%)`}
        value={`+ ${primaryFmt(calc.vatOnFuel)}`}
        color="text-stone-400"
      />
      <BLine
        label="Airport charge"
        sub="(absolute)"
        value={`+ ${primaryFmt(sector.airportTaxRate)}`}
        color="text-sky-600"
      />

      {/* ── Selling price (always shown, no deduction) ── */}
      <div className="pt-2 mt-1 border-t border-stone-200 space-y-1.5">
        {/* Primary selling price total */}
        <div className="flex items-center justify-between">
          <span className={cn(
            'text-[11px] font-semibold',
            isForeigner ? 'text-emerald-700' : 'text-sky-700',
          )}>
            Selling price {isForeigner ? '(USD)' : '(NPR)'}
          </span>
          <span className={cn(
            'text-base font-semibold font-mono tabular-nums',
            isForeigner ? 'text-emerald-700' : 'text-sky-700',
          )}>
            {primaryFmt(primaryValue)}
          </span>
        </div>

        {/* Local airline: also show USD equivalent for selling price */}
        {!isForeigner && usdRate && usdRate > 0 && sellingUSD > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-stone-400">
              ≈ USD (1 USD = NPR {Number(usdRate).toLocaleString()})
            </span>
            <span className="text-sm font-semibold font-mono tabular-nums text-emerald-600">
              {fmtUSD(sellingUSD)}
            </span>
          </div>
        )}
        {!isForeigner && (!usdRate || usdRate <= 0) && (
          <p className="text-[10px] text-amber-500">
            USD rate not configured — USD equivalent unavailable.
          </p>
        )}

        {/* ── Agent price block (only for commission type) ── */}
        {isCommission && (
          <div className="mt-2 pt-2 border-t border-dashed border-stone-200 space-y-1.5">
            {/* Commission deduction line */}
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] text-rose-500">Commission deduction</span>
                <span className="ml-1 text-[10px] text-stone-400">
                  ({markupPct}% of selling {isForeigner ? 'USD' : 'NPR'})
                </span>
              </div>
              <span className="text-[11px] font-mono font-semibold tabular-nums text-rose-500">
                − {primaryFmt(calc.commissionAmount)}
              </span>
            </div>

            {/* Agent price */}
            <div className="flex items-center justify-between bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              <div>
                <span className="text-[11px] font-semibold text-rose-700">Agent price</span>
                <span className="ml-1.5 text-[9px] text-rose-400 uppercase tracking-wide font-semibold">
                  {isForeigner ? 'USD' : 'NPR'}
                </span>
              </div>
              <span className="text-base font-semibold font-mono tabular-nums text-rose-700">
                {primaryFmt(agentValue)}
              </span>
            </div>

            {/* Agent price USD equivalent for local airline */}
            {!isForeigner && usdRate && usdRate > 0 && agentUSD > 0 && (
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] text-stone-400">≈ Agent price USD</span>
                <span className="text-sm font-semibold font-mono tabular-nums text-rose-400">
                  {fmtUSD(agentUSD)}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Sector card ───────────────────────────────────────────────────────────────

function SectorCard({
  sector, index, serviceType, vatPct, markupPct, usdRate,
  airlineType, inventorySectors, onUpdate, onRemove,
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
}) {
  const isForeigner  = airlineType === 'foreigner';
  const isCommission = serviceType === 'commission';
  const currPrefix   = isForeigner ? '$' : 'NPR';

  const selectSector = (item: InventoryAirlineSector) => {
    onUpdate({ ...sector, inventorySectorId: item.id, sectorName: item.name });
  };

  return (
    <div className="bg-white rounded-xl border border-stone-200">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-stone-100 bg-stone-50 rounded-t-xl">
        <div className="w-6 h-6 rounded-md bg-white border border-stone-200 flex items-center justify-center text-[11px] font-semibold text-stone-500 shrink-0">
          {index + 1}
        </div>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className={cn(
            'font-mono text-xs font-semibold',
            sector.sectorName ? 'text-stone-800' : 'text-stone-400',
          )}>
            {sector.sectorName || 'New sector'}
          </span>
          <span className={cn(
            'text-[9px] font-semibold px-1.5 py-0.5 rounded border',
            isForeigner
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
              : 'bg-sky-50 text-sky-700 border-sky-200',
          )}>
            {isForeigner ? 'Foreigner · USD' : 'Local · NPR'}
          </span>
          {isCommission && (
            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-200">
              Commission {markupPct}%
            </span>
          )}
        </div>
        <button
          onClick={onRemove}
          className="w-6 h-6 rounded flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Row 1: Sector + validity */}
        <div className="grid grid-cols-3 gap-3">
          <SectorDropdown
            items={inventorySectors}
            selectedId={sector.inventorySectorId}
            onSelect={selectSector}
          />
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
            Rates ({isForeigner ? 'USD — enter in $' : 'NPR — enter in NPR'})
          </p>
          <div className="grid grid-cols-3 gap-3">
            <NumInput
              label="Base fare"
              value={sector.baseFareRate}
              onChange={v => onUpdate({ ...sector, baseFareRate: v })}
              prefix={currPrefix}
            />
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
          </div>
          <p className="text-[10px] text-stone-400 mt-1.5">
            Fuel surcharge and airport charge are <strong>absolute amounts</strong>, not percentages.
          </p>
        </div>

        {/* VAT badge */}
        {sector.inventorySectorId && (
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
        {sector.inventorySectorId && sector.baseFareRate > 0 && (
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
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function AirlineV2Step({
  airlineType, serviceType, vatRate, usdRate, markupPct,
  sectors, inventorySectors, onChange,
}: AirlineV2StepProps) {
  const vat          = vatRate ?? 13;
  const isForeigner  = airlineType === 'foreigner';
  const isCommission = serviceType === 'commission';

  const addSector = () => {
    onChange([...sectors, {
      id:                   uid(),
      inventorySectorId:    '',
      sectorName:           '',
      baseFareRate:         0,
      fuelSurchargeRate:    0,
      airportTaxRate:       0,
      validFrom:            null,
      validUntil:           null,
      vatRateSnapshot:      vat,
      routeType:            isForeigner ? 'international' : 'national',
      economySellingNPR:    0,
      economySellingUSD:    0,
      businessSellingNPR:   0,
      businessSellingUSD:   0,
      commissionSellingNPR: 0,
      commissionSellingUSD: 0,
      currency:             isForeigner ? 'USD' : 'NPR',
    }]);
  };

  const updateSector = (idx: number, s: AirlineSectorV2) => {
    const next = [...sectors]; next[idx] = s; onChange(next);
  };
  const removeSector = (idx: number) => onChange(sectors.filter((_, i) => i !== idx));

  return (
    <div className="space-y-4">
      {/* Info banner */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl">
        <Info className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-[11px] text-stone-600 font-semibold leading-none">
            {isForeigner ? 'Foreigner Airline' : 'Local Airline'} ·{' '}
            <span className={isCommission ? 'text-rose-600' : 'text-emerald-600'}>
              {isCommission ? 'Commission' : 'Non-Commission'}
            </span>
          </p>
          <p className="text-[11px] text-stone-500 leading-relaxed">
            {isCommission
              ? `Selling = Base + VAT(Base) + Fuel + VAT(Fuel) + Airport · Agent price = Selling − (${markupPct}% of Selling)`
              : 'Formula: Base + VAT(Base) + Fuel + VAT(Fuel) + Airport'
            }
            {' — '}
            {isForeigner
              ? 'All rates in USD · Selling price in USD (math.ceil applied).'
              : 'All rates in NPR · Selling in NPR (math.ceil) + USD equivalent (math.ceil).'
            }
          </p>
          {vatRate === null && (
            <p className="text-[11px] text-amber-600 font-medium">
              VAT not configured — defaulting to 13%
            </p>
          )}
        </div>
      </div>

      {sectors.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
          <div className="w-12 h-12 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-4">
            <Plane className="w-5 h-5 text-stone-400" />
          </div>
          <p className="text-sm font-medium text-stone-600 mb-1">No sectors added</p>
          <p className="text-xs text-stone-400 mb-5 text-center max-w-xs">
            Select a sector from inventory, then enter the fare rates manually.
          </p>
          {inventorySectors.length === 0 && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4 text-center">
              No airline sectors in inventory. Add them first.
            </p>
          )}
          <button
            onClick={addSector}
            disabled={inventorySectors.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-700 disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />Add sector
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sectors.map((s, i) => (
            <SectorCard
              key={s.id}
              sector={s}
              index={i}
              serviceType={serviceType}
              vatPct={vat}
              markupPct={markupPct}
              usdRate={usdRate}
              airlineType={airlineType}
              inventorySectors={inventorySectors}
              onUpdate={ns => updateSector(i, ns)}
              onRemove={() => removeSector(i)}
            />
          ))}
          <button
            onClick={addSector}
            disabled={inventorySectors.length === 0}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-stone-200 text-xs font-medium text-stone-500 hover:bg-stone-50 hover:border-stone-300 disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />Add another sector
          </button>
        </div>
      )}
    </div>
  );
}

function uid() { return Math.random().toString(36).slice(2, 10); }