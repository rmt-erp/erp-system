'use client';

import { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Plane, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AirlineSectorV2, AirlineServiceType } from './Servicesharedairlinev2';
import { calcAirlineSellingPrice, emptyAirlineSectorV2 } from './Servicesharedairlinev2';

interface AirlineV2StepProps {
  serviceType:   AirlineServiceType;
  fuelSurcharge: number;
  airportTax:    number;
  vatRate:       number | null;
  usdRate:       number | null;
  sectors:       AirlineSectorV2[];
  onChange:      (sectors: AirlineSectorV2[]) => void;
}

function formatCurrency(value: number, currency: string): string {
  if (currency === 'USD') return `$${value.toLocaleString()}`;
  return `NPR ${value.toLocaleString()}`;
}

function SectorRow({
  sector, serviceType, fuelSurcharge, airportTax, vatRate, usdRate, onUpdate, onRemove,
}: {
  sector:        AirlineSectorV2;
  serviceType:   AirlineServiceType;
  fuelSurcharge: number;
  airportTax:    number;
  vatRate:       number;
  usdRate:       number | null;
  onUpdate:      (s: AirlineSectorV2) => void;
  onRemove:      () => void;
}) {
  const isIntl   = serviceType === 'international';
  const currency = isIntl ? 'USD' : 'NPR';

  const eco = useMemo(() => calcAirlineSellingPrice({
    nett: sector.economyNett, vatRatePct: vatRate, fuelSurcharge, airportTax,
    isInternational: isIntl, usdRate,
  }), [sector.economyNett, vatRate, fuelSurcharge, airportTax, isIntl, usdRate]);

  const biz = useMemo(() => calcAirlineSellingPrice({
    nett: sector.businessNett, vatRatePct: vatRate, fuelSurcharge, airportTax,
    isInternational: isIntl, usdRate,
  }), [sector.businessNett, vatRate, fuelSurcharge, airportTax, isIntl, usdRate]);

  const update = (patch: Partial<AirlineSectorV2>) => onUpdate({ ...sector, ...patch });

  return (
    <div className="border border-stone-200 rounded-2xl bg-white overflow-hidden shadow-sm">
      {/* Header row */}
      <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-100 flex-wrap">
        <Plane className="w-4 h-4 text-violet-500 shrink-0" />

        {/* FROM → TO */}
        <div className="flex items-center gap-1.5">
          <input
            value={sector.from}
            onChange={e => update({ from: e.target.value.toUpperCase().slice(0, 3) })}
            maxLength={3}
            placeholder="KTM"
            className="w-14 h-8 text-center text-xs font-mono font-bold border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-400/30 focus:border-violet-400 uppercase"
          />
          <span className="text-stone-400 text-xs font-mono">—</span>
          <input
            value={sector.to}
            onChange={e => update({ to: e.target.value.toUpperCase().slice(0, 3) })}
            maxLength={3}
            placeholder="DEL"
            className="w-14 h-8 text-center text-xs font-mono font-bold border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-400/30 focus:border-violet-400 uppercase"
          />
        </div>

        {/* Airline name — per sector */}
        <input
          value={sector.airlineName}
          onChange={e => update({ airlineName: e.target.value })}
          placeholder="Service name…"
          className="h-8 text-xs border border-stone-200 rounded-lg px-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-violet-400/30 focus:border-violet-400 w-36 min-w-0"
        />

        <span className={cn(
          'text-[10px] font-bold px-2 py-0.5 rounded-full',
          isIntl ? 'bg-violet-100 text-violet-700' : 'bg-blue-100 text-blue-700',
        )}>
          {isIntl ? '🌐 Intl · USD' : '📍 National · NPR'}
        </span>

        <div className="ml-auto">
          <button
            onClick={onRemove}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Economy + Business */}
      <div className="grid grid-cols-2 divide-x divide-stone-100">
        {/* Economy */}
        <div className="p-4 space-y-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-500">Economy</p>
          <div>
            <label className="text-[10px] text-stone-400 mb-1 block">Base fare (NPR)</label>
            <input
              type="number" min={0}
              value={sector.economyNett || ''}
              onChange={e => update({ economyNett: Number(e.target.value) })}
              placeholder="0"
              className="w-full h-8 text-sm border border-stone-200 rounded-xl px-3 bg-stone-50 focus:outline-none focus:ring-2 focus:ring-violet-300/40 focus:border-violet-400 tabular-nums"
            />
          </div>
          {sector.economyNett > 0 && (
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-stone-500">
                <span>Base</span>
                <span className="font-mono">NPR {sector.economyNett.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-amber-600">
                <span>VAT ({vatRate}%)</span>
                <span className="font-mono">+ NPR {eco.vat.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-orange-600">
                <span>Fuel surcharge</span>
                <span className="font-mono">+ {fuelSurcharge}</span>
              </div>
              <div className="flex justify-between text-blue-600">
                <span>Airport tax</span>
                <span className="font-mono">+ {airportTax}</span>
              </div>
              <div className="flex justify-between font-bold text-emerald-700 border-t border-stone-100 pt-1">
                <span>= Selling</span>
                <span className="font-mono">{formatCurrency(eco.selling, currency)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Business */}
        <div className="p-4 space-y-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-500">Business</p>
          <div>
            <label className="text-[10px] text-stone-400 mb-1 block">Base fare (NPR)</label>
            <input
              type="number" min={0}
              value={sector.businessNett || ''}
              onChange={e => update({ businessNett: Number(e.target.value) })}
              placeholder="0"
              className="w-full h-8 text-sm border border-stone-200 rounded-xl px-3 bg-stone-50 focus:outline-none focus:ring-2 focus:ring-violet-300/40 focus:border-violet-400 tabular-nums"
            />
          </div>
          {sector.businessNett > 0 && (
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-stone-500">
                <span>Base</span>
                <span className="font-mono">NPR {sector.businessNett.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-amber-600">
                <span>VAT ({vatRate}%)</span>
                <span className="font-mono">+ NPR {biz.vat.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-orange-600">
                <span>Fuel surcharge</span>
                <span className="font-mono">+ {fuelSurcharge}</span>
              </div>
              <div className="flex justify-between text-blue-600">
                <span>Airport tax</span>
                <span className="font-mono">+ {airportTax}</span>
              </div>
              <div className="flex justify-between font-bold text-emerald-700 border-t border-stone-100 pt-1">
                <span>= Selling</span>
                <span className="font-mono">{formatCurrency(biz.selling, currency)}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AirlineV2Step({
  serviceType, fuelSurcharge, airportTax, vatRate, usdRate, sectors, onChange,
}: AirlineV2StepProps) {
  const vat    = vatRate ?? 13;
  const isIntl = serviceType === 'international';

  const addSector    = () => onChange([...sectors, emptyAirlineSectorV2()]);
  const updateSector = (idx: number, s: AirlineSectorV2) => {
    const next = [...sectors]; next[idx] = s; onChange(next);
  };
  const removeSector = (idx: number) => onChange(sectors.filter((_, i) => i !== idx));

  return (
    <div className="space-y-5">
      {/* Info banner */}
      <div className="flex items-start gap-3 bg-violet-50 border border-violet-200 rounded-2xl px-4 py-3.5">
        <Info className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-xs font-semibold text-violet-800">
            {serviceType === 'international' ? '🌐 International' : '📍 National'}
          </p>
          <p className="text-[11px] text-violet-600 leading-relaxed">
            Selling price = Base + VAT ({vat}%) + Fuel surcharge ({fuelSurcharge}) + Airport tax ({airportTax})
            {isIntl ? ' → converted to USD (Math.ceil)' : ' → kept in NPR'}
          </p>
          {vatRate === null && (
            <p className="text-[11px] text-amber-600 font-medium">
              ⚠ VAT rate not loaded — using 13% default.
            </p>
          )}
        </div>
      </div>

      {/* Charges summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-center">
          <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400">VAT</p>
          <p className="text-base font-bold text-stone-800 tabular-nums">{vat}%</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-center">
          <p className="text-[9px] font-bold uppercase tracking-widest text-amber-500">Fuel Surcharge</p>
          <p className="text-base font-bold text-amber-700 tabular-nums">{fuelSurcharge}</p>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-3 py-2.5 text-center">
          <p className="text-[9px] font-bold uppercase tracking-widest text-blue-500">Airport Tax</p>
          <p className="text-base font-bold text-blue-700 tabular-nums">{airportTax}</p>
        </div>
      </div>

      {/* Sector list */}
      {sectors.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 border-2 border-dashed border-violet-200 rounded-2xl bg-violet-50/30">
          <Plane className="w-10 h-10 text-violet-200 mb-3" />
          <p className="text-sm font-semibold text-stone-500 mb-1">No sectors added</p>
          <p className="text-xs text-stone-400 mb-4">
            Add from–to sector pairs with the airline name and enter fares.
          </p>
          <button
            onClick={addSector}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add First Sector
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sectors.map((s, i) => (
            <SectorRow
              key={s.id}
              sector={s}
              serviceType={serviceType}
              fuelSurcharge={fuelSurcharge}
              airportTax={airportTax}
              vatRate={vat}
              usdRate={usdRate}
              onUpdate={ns => updateSector(i, ns)}
              onRemove={() => removeSector(i)}
            />
          ))}
        </div>
      )}

      {sectors.length > 0 && (
        <button
          onClick={addSector}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl border-2 border-dashed border-violet-200 text-xs font-semibold text-violet-600 hover:bg-violet-50 hover:border-violet-300 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Add Sector
        </button>
      )}
    </div>
  );
}