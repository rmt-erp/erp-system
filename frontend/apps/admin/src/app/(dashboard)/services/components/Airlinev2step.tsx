'use client';

import { useState, useMemo } from 'react';
import { Plus, Trash2, Plane, Info, ChevronDown, Globe, MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  AirlineSectorV2, AirlineServiceType, AirlineRouteType, AirlineType,
  InventoryAirlineSector,
} from './Servicesharedairlinev2';
import { calcAirlineSectorPrices } from './Servicesharedairlinev2';

interface AirlineV2StepProps {
  airlineType:       AirlineType;
  serviceType:       AirlineServiceType;
  vatRate:           number | null;
  usdRate:           number | null;
  markupPct:         number;
  sectors:           AirlineSectorV2[];
  inventorySectors:  InventoryAirlineSector[];
  onChange:          (sectors: AirlineSectorV2[]) => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtNPR(n: number) { return `NPR ${Number(n ?? 0).toLocaleString()}`; }
function fmtUSD(n: number) { return `$${Number(n ?? 0).toLocaleString()}`; }

function BreakdownLine({ label, value, sub, color = 'text-stone-500' }: {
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
          !selected && 'text-stone-400',
        )}
      >
        <span className="truncate">
          {selected
            ? <span className="font-mono font-semibold text-stone-800">{selected.name}</span>
            : 'Choose sector…'
          }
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
                  <div className="flex items-center justify-between gap-3">
                    {/* name is already normalised from sectorName */}
                    <span className="font-mono font-semibold text-stone-800 text-xs">{item.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] bg-stone-100 text-stone-600 border border-stone-200 rounded px-1.5 py-0.5 font-mono">
                        Base {fmtNPR(item.baseFareRate)}
                      </span>
                      <span className="text-[10px] bg-amber-50 text-amber-700 border border-amber-200 rounded px-1.5 py-0.5 font-mono">
                        Fuel {fmtNPR(item.fuelSurchargeRate)}
                      </span>
                      <span className="text-[10px] bg-sky-50 text-sky-700 border border-sky-200 rounded px-1.5 py-0.5 font-mono">
                        Apt {fmtNPR(item.airportTaxRate)}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Route type toggle ─────────────────────────────────────────────────────────

function RouteTypeToggle({ value, onChange }: { value: AirlineRouteType; onChange: (v: AirlineRouteType) => void }) {
  return (
    <div>
      <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
        Currency type
      </label>
      <div className="flex items-center gap-1.5">
        {(['national', 'international'] as AirlineRouteType[]).map(rt => (
          <button
            key={rt}
            type="button"
            onClick={() => onChange(rt)}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all',
              value === rt ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-500 border-stone-200 hover:border-stone-300',
            )}
          >
            {rt === 'national' ? <MapPin className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
            {rt === 'national' ? 'National' : 'International'}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Price breakdown card ──────────────────────────────────────────────────────

function PriceBreakdown({ sector, serviceType, vatPct, markupPct, usdRate }: {
  sector:      AirlineSectorV2;
  serviceType: AirlineServiceType;
  vatPct:      number;
  markupPct:   number;
  usdRate:     number | null;
}) {
  const calc = useMemo(() => calcAirlineSectorPrices({
    baseFareRate:      sector.baseFareRate,
    fuelSurchargeRate: sector.fuelSurchargeRate,
    airportTaxRate:    sector.airportTaxRate,
    vatPct,
    markupPct,
    usdRate,
    routeType:         sector.routeType,
  }), [sector.baseFareRate, sector.fuelSurchargeRate, sector.airportTaxRate, vatPct, markupPct, usdRate, sector.routeType]);

  const isIntl       = sector.routeType === 'international';
  const isCommission = serviceType === 'commission';
  const sellingNPR   = isCommission ? calc.commissionSellingNPR : calc.sellingNPR;
  const sellingUSD   = isCommission ? calc.commissionSellingUSD : calc.sellingUSD;

  if (!sector.inventorySectorId) return null;

  return (
    <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 space-y-0.5">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-2">Price breakdown</p>

      <BreakdownLine label="Base fare" value={fmtNPR(sector.baseFareRate)} color="text-stone-700" />
      <BreakdownLine
        label="VAT on base"
        sub={`(${vatPct}%)`}
        value={`+ ${fmtNPR(calc.vatOnBase)}`}
        color="text-stone-500"
      />
      {/* fuelSurchargeRate is absolute NPR, not a percentage */}
      <BreakdownLine
        label="Fuel surcharge"
        sub="(absolute)"
        value={`+ ${fmtNPR(sector.fuelSurchargeRate)}`}
        color="text-amber-600"
      />
      <BreakdownLine
        label="VAT on fuel"
        sub={`(${vatPct}%)`}
        value={`+ ${fmtNPR(calc.vatOnFuel)}`}
        color="text-stone-400"
      />
      {/* airportTaxRate is absolute NPR */}
      <BreakdownLine
        label="Airport charge"
        sub="(absolute)"
        value={`+ ${fmtNPR(sector.airportTaxRate)}`}
        color="text-sky-600"
      />

      {isCommission && (
        <BreakdownLine
          label="Commission deduction"
          sub={`(${markupPct}% of base)`}
          value={`− ${fmtNPR(calc.commissionDeduction)}`}
          color="text-rose-500"
        />
      )}

      <div className="pt-2 mt-1 border-t border-stone-200 space-y-1">
        {isIntl ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-stone-600">Selling (NPR)</span>
              <span className="text-sm font-semibold font-mono text-stone-700">{fmtNPR(sellingNPR)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-emerald-700">Selling (USD)</span>
              <span className="text-base font-semibold font-mono text-emerald-700">{fmtUSD(sellingUSD)}</span>
            </div>
            {usdRate && (
              <p className="text-[10px] text-stone-400 mt-0.5">
                ceil({fmtNPR(sellingNPR)} ÷ NPR {Number(usdRate).toLocaleString()}) = {fmtUSD(sellingUSD)}
              </p>
            )}
          </>
        ) : (
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-sky-700">Selling (NPR)</span>
            <span className="text-base font-semibold font-mono text-sky-700">{fmtNPR(sellingNPR)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Sector card ───────────────────────────────────────────────────────────────

function SectorCard({ sector, index, serviceType, vatPct, markupPct, usdRate, inventorySectors, onUpdate, onRemove }: {
  sector:           AirlineSectorV2;
  index:            number;
  serviceType:      AirlineServiceType;
  vatPct:           number;
  markupPct:        number;
  usdRate:          number | null;
  inventorySectors: InventoryAirlineSector[];
  onUpdate:         (s: AirlineSectorV2) => void;
  onRemove:         () => void;
}) {
  const isCommission = serviceType === 'commission';

  /** When a sector is selected from the dropdown, copy ALL its rates into state */
  const selectSector = (item: InventoryAirlineSector) => {
    onUpdate({
      ...sector,
      inventorySectorId: item.id,
      sectorName:        item.name,           // normalised from sectorName
      baseFareRate:      item.baseFareRate,
      fuelSurchargeRate: item.fuelSurchargeRate,
      airportTaxRate:    item.airportTaxRate,  // normalised from airportRate
    });
  };

  return (
    <div className="bg-white rounded-xl border border-stone-200">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-stone-100 bg-stone-50">
        <div className="w-6 h-6 rounded-md bg-white border border-stone-200 flex items-center justify-center text-[11px] font-semibold text-stone-500 shrink-0">
          {index + 1}
        </div>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className={cn('font-mono text-xs font-semibold', sector.sectorName ? 'text-stone-800' : 'text-stone-400')}>
            {sector.sectorName || 'New sector'}
          </span>
          {sector.routeType && (
            <span className={cn(
              'text-[9px] font-semibold px-1.5 py-0.5 rounded border',
              sector.routeType === 'international' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-sky-50 text-sky-700 border-sky-200',
            )}>
              {sector.routeType === 'international' ? 'International · USD' : 'National · NPR'}
            </span>
          )}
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
        {/* Sector select + route type */}
        <div className="grid grid-cols-2 gap-3">
          <SectorDropdown
            items={inventorySectors}
            selectedId={sector.inventorySectorId}
            onSelect={selectSector}
          />
          <RouteTypeToggle
            value={sector.routeType}
            onChange={rt => onUpdate({ ...sector, routeType: rt })}
          />
        </div>

        {/* Inventory rates snapshot (read-only badges) */}
        {sector.inventorySectorId && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] text-stone-400 mr-1">Rates from inventory:</span>
            <span className="inline-flex items-center gap-1 text-[10px] bg-stone-100 text-stone-700 border border-stone-200 rounded px-2 py-0.5 font-mono">
              Base {fmtNPR(sector.baseFareRate)}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] bg-amber-50 text-amber-700 border border-amber-200 rounded px-2 py-0.5 font-mono">
              Fuel {fmtNPR(sector.fuelSurchargeRate)}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] bg-sky-50 text-sky-700 border border-sky-200 rounded px-2 py-0.5 font-mono">
              Airport {fmtNPR(sector.airportTaxRate)}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] bg-stone-100 text-stone-600 border border-stone-200 rounded px-2 py-0.5">
              VAT {vatPct}%
            </span>
          </div>
        )}

        {/* Price breakdown */}
        {sector.inventorySectorId && (
          <PriceBreakdown
            sector={sector}
            serviceType={serviceType}
            vatPct={vatPct}
            markupPct={markupPct}
            usdRate={usdRate}
          />
        )}
      </div>
    </div>
  );
}

// ── Main step component ───────────────────────────────────────────────────────

export function AirlineV2Step({
  airlineType, serviceType, vatRate, usdRate, markupPct,
  sectors, inventorySectors, onChange,
}: AirlineV2StepProps) {
  const vat = vatRate ?? 13;

  const addSector = () => {
    onChange([...sectors, {
      id:                   uid(),
      inventorySectorId:    '',
      sectorName:           '',
      baseFareRate:         0,
      fuelSurchargeRate:    0,
      airportTaxRate:       0,
      vatRateSnapshot:      vat,
      routeType:            'international',
      economySellingNPR:    0,
      economySellingUSD:    0,
      businessSellingNPR:   0,
      businessSellingUSD:   0,
      commissionSellingNPR: 0,
      commissionSellingUSD: 0,
      currency:             'USD',
    }]);
  };

  const updateSector = (idx: number, s: AirlineSectorV2) => {
    const next = [...sectors]; next[idx] = s; onChange(next);
  };
  const removeSector = (idx: number) => onChange(sectors.filter((_, i) => i !== idx));

  const isCommission = serviceType === 'commission';

  return (
    <div className="space-y-4">
      {/* Info banner */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl">
        <Info className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-[11px] text-stone-600 font-semibold leading-none">
            {airlineType === 'local' ? 'Local Airline' : 'Foreigner Airline'} ·{' '}
            <span className={isCommission ? 'text-rose-600' : 'text-emerald-600'}>
              {isCommission ? 'Commission' : 'Non-Commission'}
            </span>
          </p>
          <p className="text-[11px] text-stone-500 leading-relaxed">
            {isCommission
              ? `Formula: (Base + VAT + Fuel + VAT on Fuel + Airport) − (${markupPct}% of Base)`
              : 'Formula: Base + VAT(Base) + Fuel + VAT(Fuel) + Airport'
            }
            {' → '}National = NPR · International = USD (math.ceil)
          </p>
          <p className="text-[11px] text-stone-400">
            Fuel surcharge and airport charge are <strong>absolute amounts</strong> from inventory, not percentages.
          </p>
          {vatRate === null && (
            <p className="text-[11px] text-amber-600 font-medium">VAT not configured — defaulting to 13%</p>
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
            Select a sector to pull its rates from inventory and calculate the selling price automatically.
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