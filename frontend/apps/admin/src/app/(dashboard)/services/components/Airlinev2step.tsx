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

/** Display a raw (unrounded) number to 2 decimal places, no Math.ceil */
function fmtRaw(n: number, prefix: string) {
  if (!n || n === 0) return `${prefix} 0`;
  // Show up to 2 decimal places, trim trailing zeros
  const fixed = n.toFixed(2).replace(/\.?0+$/, '');
  return `${prefix} ${parseFloat(fixed).toLocaleString('en-NP')}`;
}

function fmtNPR(n: number) {
  return `NPR ${Math.ceil(n).toLocaleString('en-NP')}`;
}
function fmtUSD(n: number) {
  return `$${Math.ceil(n).toLocaleString('en-US')}`;
}

// ── Number input ──────────────────────────────────────────────────────────────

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
  const prefix       = isForeigner ? '$' : 'NPR';

  const sellingFinal = isForeigner ? calc.sellingUSD    : calc.sellingNPR;
  const agentFinal   = isForeigner ? calc.agentPriceUSD : calc.agentPriceNPR;
  const fmtFinal     = isForeigner ? fmtUSD             : fmtNPR;

  if (airlineType === 'international') {
    const vatOnBase  = sector.baseFareRate * vatPct / 100;
    const rawSelling = sector.baseFareRate + vatOnBase;
    const sellingUSD = usdRate && usdRate > 0
      ? Math.ceil(rawSelling / usdRate)
      : Math.ceil(rawSelling);

    return (
      <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 space-y-0.5">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-2">
          Selling price breakdown
        </p>
        <BLine label="Base fare" value={`NPR ${sector.baseFareRate.toLocaleString()}`} color="text-stone-700" />
        <BLine
          label="VAT on base"
          sub={`(${vatPct}% × NPR ${sector.baseFareRate.toLocaleString()})`}
          value={`+ NPR ${vatOnBase.toFixed(2)}`}
          color="text-stone-500"
          indent
        />
        <div className="pt-2 mt-1 border-t border-stone-200 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-emerald-700">
              Selling price (USD) <span className="font-normal text-stone-400 text-[10px]">math.ceil(NPR total ÷ USD rate)</span>
            </span>
            <span className="text-base font-semibold font-mono tabular-nums text-emerald-700">
              {fmtUSD(sellingUSD)}
            </span>
          </div>
          {usdRate && usdRate > 0 ? (
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-stone-400">≈ NPR total (1 USD = NPR {Number(usdRate).toLocaleString()})</span>
              <span className="text-sm font-mono tabular-nums text-stone-500">NPR {Math.ceil(rawSelling).toLocaleString()}</span>
            </div>
          ) : (
            <p className="text-[10px] text-amber-500">USD rate not configured — showing NPR total only.</p>
          )}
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
            Rates ({airlineType === 'international' ? 'NPR — enter base fare, VAT applied, result in USD' : isForeigner ? 'USD — enter in $' : 'NPR — enter in NPR'})
          </p>
          <div className={cn('grid gap-3', airlineType === 'international' ? 'grid-cols-1 max-w-xs' : 'grid-cols-3')}>
            <NumInput
              label="Base fare"
              value={sector.baseFareRate}
              onChange={v => onUpdate({ ...sector, baseFareRate: v })}
              prefix={airlineType === 'international' ? 'NPR' : currPrefix}
            />
            {airlineType !== 'international' && (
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
          {airlineType !== 'international' && (
            <p className="text-[10px] text-stone-400 mt-1.5">
              Fuel surcharge and airport charge are <strong>absolute amounts</strong>, not percentages.
            </p>
          )}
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
      routeType:            airlineType === 'international'
        ? 'international'
        : isForeigner ? 'international' : 'national',
      economySellingNPR:    0,
      economySellingUSD:    0,
      businessSellingNPR:   0,
      businessSellingUSD:   0,
      commissionSellingNPR: 0,
      commissionSellingUSD: 0,
      currency:             airlineType === 'international' || isForeigner ? 'USD' : 'NPR',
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
            {isForeigner
              ? 'Foreigner Airline'
              : airlineType === 'international'
                ? 'International Sector'
                : 'Local Airline'
            }{' · '}
            {airlineType === 'international'
              ? <span className="text-sky-600">Base + VAT → USD</span>
              : <span className={isCommission ? 'text-rose-600' : 'text-emerald-600'}>
                  {isCommission ? 'Commission' : 'Non-Commission'}
                </span>
            }
          </p>
          <p className="text-[11px] text-stone-500 leading-relaxed">
            {airlineType === 'international'
              ? <><span className="font-medium text-stone-600">Formula:</span> Base fare (NPR) + VAT({vat}%) → math.ceil → ÷ USD rate → math.ceil = Selling price (USD)</>
              : <>
                  <span className="font-medium text-stone-600">Selling:</span>{' '}
                  Base + VAT(Base) + Fuel + VAT(Fuel) + Airport → math.ceil
                  {isCommission && (
                    <>
                      {' · '}
                      <span className="font-medium text-stone-600">Agent price:</span>{' '}
                      Commission = ½ × ({markupPct}% of Base fare) · Reduced base = Base − Commission
                      · Recalculate: ReducedBase + VAT(ReducedBase) + Fuel + VAT(Fuel) + Airport → math.ceil
                    </>
                  )}
                  {' — '}
                  {isForeigner
                    ? 'All rates in USD.'
                    : 'All rates in NPR · USD equivalent via configured rate.'
                  }
                </>
            }
            {vatRate === null && (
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