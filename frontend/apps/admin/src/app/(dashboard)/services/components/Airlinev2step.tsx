'use client';

import { useState, useMemo } from 'react';
import { Plus, Trash2, Plane, Info, ChevronDown, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  AirlineSectorV2, AirlineServiceType,
  InventoryFuelSurcharge, InventoryAirportTax,
} from './Servicesharedairlinev2';
import { calcAirlineSellingPrice } from './Servicesharedairlinev2';

interface AirlineV2StepProps {
  serviceType:    AirlineServiceType;
  vatRate:        number | null;
  usdRate:        number | null;
  sectors:        AirlineSectorV2[];
  fuelSurcharges: InventoryFuelSurcharge[];
  airportTaxes:   InventoryAirportTax[];
  onChange:       (sectors: AirlineSectorV2[]) => void;
}

function fmt(n: number, currency: string) {
  return currency === 'USD' ? `$${n.toLocaleString()}` : `NPR ${n.toLocaleString()}`;
}

function SelectDropdown<T extends { id: string }>({
  label, placeholder, items, selectedId, renderItem, renderSelected, onSelect,
}: {
  label:          string;
  placeholder:    string;
  items:          T[];
  selectedId:     string;
  renderItem:     (item: T) => React.ReactNode;
  renderSelected: (item: T) => React.ReactNode;
  onSelect:       (item: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = items.find(i => i.id === selectedId);

  return (
    <div className="relative">
      <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={cn(
          'w-full h-9 flex items-center justify-between px-3 text-xs rounded-lg border bg-white transition-all',
          open
            ? 'border-stone-400 ring-2 ring-stone-100'
            : 'border-stone-200 hover:border-stone-300',
          !selected && 'text-stone-400',
        )}
      >
        <span className="truncate">{selected ? renderSelected(selected) : placeholder}</span>
        <ChevronDown className={cn('w-3.5 h-3.5 text-stone-400 shrink-0 ml-2 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-stone-200 rounded-xl shadow-md overflow-hidden">
          {items.length === 0 ? (
            <p className="px-3 py-3 text-xs text-stone-400 text-center">No items available</p>
          ) : (
            <div className="max-h-52 overflow-y-auto divide-y divide-stone-50">
              {items.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { onSelect(item); setOpen(false); }}
                  className={cn(
                    'w-full text-left px-3 py-2.5 text-xs hover:bg-stone-50 transition-colors',
                    item.id === selectedId && 'bg-stone-50',
                  )}
                >
                  {renderItem(item)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function BreakdownLine({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className={cn('text-[11px]', color)}>{label}</span>
      <span className={cn('text-[11px] font-mono font-medium', color)}>{value}</span>
    </div>
  );
}

function SectorCard({
  sector, serviceType, vatRate, usdRate, fuelSurcharges, airportTaxes, index, onUpdate, onRemove,
}: {
  sector:         AirlineSectorV2;
  serviceType:    AirlineServiceType;
  vatRate:        number;
  usdRate:        number | null;
  fuelSurcharges: InventoryFuelSurcharge[];
  airportTaxes:   InventoryAirportTax[];
  index:          number;
  onUpdate:       (s: AirlineSectorV2) => void;
  onRemove:       () => void;
}) {
  const isIntl   = serviceType === 'international';
  const currency = isIntl ? 'USD' : 'NPR';

  const eco = useMemo(() => calcAirlineSellingPrice({
    nett: sector.economyNett, vatRatePct: vatRate,
    fuelSurchargePct: sector.fuelSurchargeMarkup,
    airportTaxPct: sector.airportTaxMarkup,
    isInternational: isIntl, usdRate,
  }), [sector.economyNett, sector.fuelSurchargeMarkup, sector.airportTaxMarkup, vatRate, isIntl, usdRate]);

  const biz = useMemo(() => calcAirlineSellingPrice({
    nett: sector.businessNett, vatRatePct: vatRate,
    fuelSurchargePct: sector.fuelSurchargeMarkup,
    airportTaxPct: sector.airportTaxMarkup,
    isInternational: isIntl, usdRate,
  }), [sector.businessNett, sector.fuelSurchargeMarkup, sector.airportTaxMarkup, vatRate, isIntl, usdRate]);

  const update = (patch: Partial<AirlineSectorV2>) => onUpdate({ ...sector, ...patch });
  const hasSelections = sector.fuelSurchargeId && sector.airportTaxId;

  const inputCls = 'w-full h-9 text-sm border border-stone-200 rounded-lg px-3 bg-stone-50 focus:outline-none focus:ring-2 focus:ring-stone-200 focus:border-stone-400 tabular-nums';

  return (
    <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-stone-100">
        <div className="w-6 h-6 rounded-md bg-stone-100 flex items-center justify-center text-[11px] font-semibold text-stone-500 shrink-0">
          {index + 1}
        </div>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {sector.sectorName ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold font-mono text-stone-800">{sector.sectorName}</span>
              {sector.airportName && (
                <>
                  <ArrowRight className="w-3 h-3 text-stone-300" />
                  <span className="text-xs text-stone-400">{sector.airportName}</span>
                </>
              )}
            </div>
          ) : (
            <span className="text-xs text-stone-400">New sector</span>
          )}
          <span className={cn(
            'ml-auto text-[9px] font-semibold px-2 py-0.5 rounded border',
            isIntl
              ? 'bg-indigo-50 text-indigo-600 border-indigo-200'
              : 'bg-sky-50 text-sky-600 border-sky-200',
          )}>
            {isIntl ? 'International · USD' : 'National · NPR'}
          </span>
        </div>
        <button
          onClick={onRemove}
          className="w-6 h-6 rounded-md flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Dropdowns */}
        <div className="grid grid-cols-2 gap-3">
          <SelectDropdown<InventoryFuelSurcharge>
            label="Sector / Fuel surcharge"
            placeholder="Choose sector…"
            items={fuelSurcharges}
            selectedId={sector.fuelSurchargeId}
            renderItem={item => (
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-stone-800">{item.sectorName}</span>
                <span className="text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0">
                  {item.surchargeMarkup}% fuel
                </span>
              </div>
            )}
            renderSelected={item => (
              <span className="font-mono font-semibold text-stone-800">
                {item.sectorName}
                <span className="text-amber-600 font-normal ml-1.5">· {item.surchargeMarkup}%</span>
              </span>
            )}
            onSelect={item => update({
              fuelSurchargeId:     item.id,
              sectorName:          item.sectorName,
              fuelSurchargeMarkup: item.surchargeMarkup,
            })}
          />

          <SelectDropdown<InventoryAirportTax>
            label="Airport / Tax"
            placeholder="Choose airport…"
            items={airportTaxes}
            selectedId={sector.airportTaxId}
            renderItem={item => (
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-stone-800">{item.airportName}</span>
                <span className="text-sky-700 bg-sky-50 border border-sky-200 rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0">
                  {item.taxMarkup}% tax
                </span>
              </div>
            )}
            renderSelected={item => (
              <span className="text-stone-800">
                {item.airportName}
                <span className="text-sky-600 font-normal ml-1.5">· {item.taxMarkup}%</span>
              </span>
            )}
            onSelect={item => update({
              airportTaxId:     item.id,
              airportName:      item.airportName,
              airportTaxMarkup: item.taxMarkup,
            })}
          />
        </div>

        {/* Rate badges */}
        {hasSelections && (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-stone-50 border border-stone-200 rounded-md">
              <span className="text-[10px] font-semibold text-stone-400 uppercase tracking-wider">VAT</span>
              <span className="text-xs font-semibold text-stone-700">{vatRate}%</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded-md">
              <span className="text-[10px] font-semibold text-amber-500 uppercase tracking-wider">Fuel</span>
              <span className="text-xs font-semibold text-amber-700">{sector.fuelSurchargeMarkup}%</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-sky-50 border border-sky-200 rounded-md">
              <span className="text-[10px] font-semibold text-sky-500 uppercase tracking-wider">Tax</span>
              <span className="text-xs font-semibold text-sky-700">{sector.airportTaxMarkup}%</span>
            </div>
          </div>
        )}

        {isIntl ? (
          <div className="grid grid-cols-2 gap-3">
            {/* Economy */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-500">Economy</span>
              </div>
              <div>
                <label className="text-[10px] text-stone-400 mb-1 block">Base fare (NPR)</label>
                <input
                  type="number" min={0}
                  value={sector.economyNett || ''}
                  onChange={e => update({ economyNett: Number(e.target.value) })}
                  placeholder="0"
                  className={inputCls}
                />
              </div>
              {sector.economyNett > 0 && hasSelections && (
                <div className="bg-stone-50 rounded-lg border border-stone-100 p-3 space-y-0.5">
                  <BreakdownLine label="Base" value={`NPR ${sector.economyNett.toLocaleString()}`} color="text-stone-500" />
                  <BreakdownLine label={`VAT ${vatRate}%`} value={`+${eco.vat.toLocaleString()}`} color="text-stone-400" />
                  <BreakdownLine label={`Fuel ${sector.fuelSurchargeMarkup}%`} value={`+${eco.fuel.toLocaleString()}`} color="text-amber-600" />
                  <BreakdownLine label={`Tax ${sector.airportTaxMarkup}%`} value={`+${eco.airport.toLocaleString()}`} color="text-sky-600" />
                  <div className="pt-2 mt-1 border-t border-stone-200 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-emerald-700">Selling price</span>
                    <span className="text-sm font-semibold font-mono text-emerald-700">{fmt(eco.selling, currency)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Business */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-indigo-500" />
                <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-500">Business</span>
              </div>
              <div>
                <label className="text-[10px] text-stone-400 mb-1 block">Base fare (NPR)</label>
                <input
                  type="number" min={0}
                  value={sector.businessNett || ''}
                  onChange={e => update({ businessNett: Number(e.target.value) })}
                  placeholder="0"
                  className={inputCls}
                />
              </div>
              {sector.businessNett > 0 && hasSelections && (
                <div className="bg-stone-50 rounded-lg border border-stone-100 p-3 space-y-0.5">
                  <BreakdownLine label="Base" value={`NPR ${sector.businessNett.toLocaleString()}`} color="text-stone-500" />
                  <BreakdownLine label={`VAT ${vatRate}%`} value={`+${biz.vat.toLocaleString()}`} color="text-stone-400" />
                  <BreakdownLine label={`Fuel ${sector.fuelSurchargeMarkup}%`} value={`+${biz.fuel.toLocaleString()}`} color="text-amber-600" />
                  <BreakdownLine label={`Tax ${sector.airportTaxMarkup}%`} value={`+${biz.airport.toLocaleString()}`} color="text-sky-600" />
                  <div className="pt-2 mt-1 border-t border-stone-200 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-indigo-700">Selling price</span>
                    <span className="text-sm font-semibold font-mono text-indigo-700">{fmt(biz.selling, currency)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-sky-500" />
              <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-500">Base fare</span>
            </div>
            <div>
              <label className="text-[10px] text-stone-400 mb-1 block">Base fare (NPR)</label>
              <input
                type="number" min={0}
                value={sector.economyNett || ''}
                onChange={e => update({ economyNett: Number(e.target.value), businessNett: Number(e.target.value) })}
                placeholder="0"
                className={inputCls}
              />
            </div>
            {sector.economyNett > 0 && hasSelections && (
              <div className="bg-stone-50 rounded-lg border border-stone-100 p-3 space-y-0.5">
                <BreakdownLine label="Base" value={`NPR ${sector.economyNett.toLocaleString()}`} color="text-stone-500" />
                <BreakdownLine label={`VAT ${vatRate}%`} value={`+${eco.vat.toLocaleString()}`} color="text-stone-400" />
                <BreakdownLine label={`Fuel ${sector.fuelSurchargeMarkup}%`} value={`+${eco.fuel.toLocaleString()}`} color="text-amber-600" />
                <BreakdownLine label={`Tax ${sector.airportTaxMarkup}%`} value={`+${eco.airport.toLocaleString()}`} color="text-sky-600" />
                <div className="pt-2 mt-1 border-t border-stone-200 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-sky-700">Selling price</span>
                  <span className="text-sm font-semibold font-mono text-sky-700">{fmt(eco.selling, currency)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function AirlineV2Step({
  serviceType, vatRate, usdRate, sectors, fuelSurcharges, airportTaxes, onChange,
}: AirlineV2StepProps) {
  const vat    = vatRate ?? 13;
  const isIntl = serviceType === 'international';

  const addSector = () => {
    const firstSector  = fuelSurcharges[0];
    const firstAirport = airportTaxes[0];
    onChange([...sectors, {
      id:                  Math.random().toString(36).slice(2, 10),
      fuelSurchargeId:     firstSector?.id      ?? '',
      sectorName:          firstSector?.sectorName  ?? '',
      fuelSurchargeMarkup: firstSector?.surchargeMarkup ?? 0,
      airportTaxId:        firstAirport?.id     ?? '',
      airportName:         firstAirport?.airportName ?? '',
      airportTaxMarkup:    firstAirport?.taxMarkup   ?? 0,
      economyNett:         0,
      businessNett:        0,
      economyVat:          0,
      economySelling:      0,
      businessVat:         0,
      businessSelling:     0,
      vatRateSnapshot:     vat,
      currency:            isIntl ? 'USD' : 'NPR',
    }]);
  };

  const updateSector = (idx: number, s: AirlineSectorV2) => {
    const next = [...sectors]; next[idx] = s; onChange(next);
  };
  const removeSector = (idx: number) => onChange(sectors.filter((_, i) => i !== idx));

  const noInventory = fuelSurcharges.length === 0 || airportTaxes.length === 0;

  return (
    <div className="space-y-4">
      {/* Info banner */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-stone-50 border border-stone-200 rounded-lg">
        <Info className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
        <div>
          <p className="text-[11px] text-stone-500 leading-relaxed">
            <span className="font-semibold text-stone-600">Selling price: </span>
            Base fare + VAT ({vat}%) + Fuel surcharge% + Airport tax%
            {isIntl
              ? ' → divided by USD exchange rate, ceiled to nearest dollar'
              : ' → total in NPR'
            }
          </p>
          {vatRate === null && (
            <p className="text-[11px] text-amber-600 font-medium mt-1">
              VAT rate not configured — defaulting to 13%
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
            Each sector picks a route from inventory and calculates selling prices automatically.
          </p>
          {noInventory && (
            <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4 text-center">
              {fuelSurcharges.length === 0 && <div>No fuel surcharges in inventory</div>}
              {airportTaxes.length === 0   && <div>No airport taxes in inventory</div>}
            </div>
          )}
          <button
            onClick={addSector}
            disabled={noInventory}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-700 disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add sector
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sectors.map((s, i) => (
            <SectorCard
              key={s.id}
              sector={s}
              serviceType={serviceType}
              vatRate={vat}
              usdRate={usdRate}
              fuelSurcharges={fuelSurcharges}
              airportTaxes={airportTaxes}
              index={i}
              onUpdate={ns => updateSector(i, ns)}
              onRemove={() => removeSector(i)}
            />
          ))}
          <button
            onClick={addSector}
            disabled={noInventory}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-stone-200 text-xs font-medium text-stone-500 hover:bg-stone-50 hover:border-stone-300 disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add another sector
          </button>
        </div>
      )}
    </div>
  );
}