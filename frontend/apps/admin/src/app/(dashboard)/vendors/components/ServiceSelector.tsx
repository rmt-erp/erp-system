'use client';

// ─────────────────────────────────────────────────────────────────────────────
// ServiceSelectorStep — drop-in replacement
//
// Transport mode: expanded rate preview now uses the same service × vehicle
// MATRIX layout as TransportPricingTab (doc 12), not the old flat list.
// Airline mode: unchanged.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from 'react';
import {
  Check, X, Search, Truck, Plane, ChevronDown, ChevronUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sec } from './vendorShared';
import type { InventoryServiceItem } from './vendorShared';

// ── partner-type display helpers (shared with TransportPricingTab) ────────────
// ── partner-type display helpers ──────────────────────────────────────────────
const PT_LABELS: Record<string, string> = {
  FLAT_RATE:     'Flat Rate',
  RATE_WITH_KM:  'Rate with KM',
  LOCAL_VEHICLE: 'Local Vehicle (Per Person)',
  '4WD_VEHICLE': '4WD Vehicle',
};
const PT_BADGE: Record<string, string> = {
  FLAT_RATE:     'bg-violet-50 text-violet-700 border-violet-200',
  RATE_WITH_KM:  'bg-amber-50  text-amber-700  border-amber-200',
  LOCAL_VEHICLE: 'bg-sky-50    text-sky-700    border-sky-200',
  '4WD_VEHICLE': 'bg-orange-50 text-orange-700 border-orange-200',
};

// ── Matrix preview (mirrors TransportPricingTab layout) ───────────────────────
// ── Matrix preview ────────────────────────────────────────────────────────────
function TransportRateMatrix({ rates }: { rates: any[] }) {
  if (!rates || rates.length === 0) {
    return (
      <div className="px-5 py-4 text-center text-xs text-stone-400 border-t border-stone-100">
        No rate entries yet.
      </div>
    );
  }

  const localRates    = rates.filter(r => r.partnerType === 'LOCAL_VEHICLE');
  const standardRates = rates.filter(r => r.partnerType !== 'LOCAL_VEHICLE');

  return (
    <div className="border-t border-stone-100">
      {localRates.length > 0    && <LocalVehicleMatrix rates={localRates} />}
      {standardRates.length > 0 && <StandardMatrix rates={standardRates} />}
    </div>
  );
}

// ── Local Vehicle Matrix ──────────────────────────────────────────────────────
function LocalVehicleMatrix({ rates }: { rates: any[] }) {
  const serviceGroups = new Map<string, any>();
  for (const r of rates) {
    const key = r.serviceName ?? 'Unnamed Service';
    if (!serviceGroups.has(key)) serviceGroups.set(key, r);
  }
  const serviceList = Array.from(serviceGroups.entries());

  return (
    <div>
      {/* Legend strip */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-sky-50/60 border-b border-stone-100">
        <span className={cn('text-[9px] font-bold px-2 py-0.5 rounded-full border tracking-wide', PT_BADGE['LOCAL_VEHICLE'])}>
          {PT_LABELS['LOCAL_VEHICLE']}
        </span>
        <span className="ml-auto text-[10px] text-stone-400">
          {serviceList.length} service{serviceList.length !== 1 ? 's' : ''} · per person + reservation
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-max border-collapse">
          <thead>
            <tr className="bg-white border-b border-stone-100">
              <th rowSpan={2} className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase sticky left-0 bg-white min-w-[150px] border-r border-stone-100 z-10">
                Service
              </th>
              <th className="px-4 py-2 text-center text-[10px] font-bold tracking-widest text-sky-600 uppercase min-w-[130px] border-r border-stone-100">
                <div className="flex items-center justify-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />Per Person
                </div>
                <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">individual rate</div>
              </th>
              <th className="px-4 py-2 text-center text-[10px] font-bold tracking-widest text-violet-600 uppercase min-w-[130px]">
                <div className="flex items-center justify-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />Reservation
                </div>
                <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">full vehicle</div>
              </th>
            </tr>
            <tr className="bg-white border-b border-stone-100">
              <th className="px-4 py-1 text-center border-r border-stone-100">
                <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">Base NPR</span>
                <span className="mx-1 text-stone-300 text-[9px]">→</span>
                <span className="text-[9px] font-semibold text-sky-600 uppercase tracking-wider">USD</span>
              </th>
              <th className="px-4 py-1 text-center">
                <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">Base NPR</span>
                <span className="mx-1 text-stone-300 text-[9px]">→</span>
                <span className="text-[9px] font-semibold text-violet-600 uppercase tracking-wider">USD</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {serviceList.map(([serviceName, row], sIdx) => (
              <tr
                key={serviceName}
                className={cn(
                  'border-b border-stone-100 last:border-0',
                  sIdx % 2 === 0 ? 'bg-white' : 'bg-stone-50/20',
                )}
              >
                <td className="px-4 py-2.5 sticky left-0 bg-inherit border-r border-stone-100 z-10">
                  <div className="flex items-start gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0 mt-1" />
                    <div>
                      <p className="text-xs font-semibold text-stone-800 leading-tight">{serviceName}</p>
                      {Number(row.partnerMargin ?? 0) > 0 && (
                        <span className="text-[9px] text-stone-400">+{row.partnerMargin}%</span>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-2.5 py-2 border-r border-stone-100">
                  <LocalMatrixCell
                    baseRate={Number(row.perPersonBaseRate ?? row.baseRate ?? 0)}
                    totalUsd={Math.ceil(Number(row.perPersonTotalUsd ?? row.totalUsd ?? 0))}
                    vehicleDetail={row.perPersonVehicleDetail ?? ''}
                    accentColor="sky"
                  />
                </td>
                <td className="px-2.5 py-2">
                  <LocalMatrixCell
                    baseRate={Number(row.reservationBaseRate ?? 0)}
                    totalUsd={Math.ceil(Number(row.reservationTotalUsd ?? 0))}
                    vehicleDetail={row.reservationVehicleDetail ?? ''}
                    accentColor="violet"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LocalMatrixCell({ baseRate, totalUsd, vehicleDetail, accentColor }: {
  baseRate: number; totalUsd: number; vehicleDetail: string; accentColor: 'sky' | 'violet';
}) {
  const usdCls = accentColor === 'sky'
    ? 'bg-sky-50 border-sky-200 text-sky-700'
    : 'bg-violet-50 border-violet-200 text-violet-700';
  const labelCls = accentColor === 'sky'
    ? 'bg-sky-50 border-sky-200 text-sky-600'
    : 'bg-violet-50 border-violet-200 text-violet-600';

  return (
    <div className="flex flex-col gap-1 min-w-[110px]">
      {vehicleDetail && (
        <div className={cn('text-[9px] font-semibold px-1.5 py-0.5 rounded border w-fit max-w-full truncate', labelCls)}>
          {vehicleDetail}
        </div>
      )}
      {baseRate > 0 ? (
        <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-2 py-1">
          <span className="text-[9px] font-bold text-stone-400">NPR</span>
          <span className="text-xs font-semibold text-stone-600 tabular-nums">{baseRate.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2 py-1">
          <span className="text-[9px] text-stone-300">no base</span>
        </div>
      )}
      {totalUsd > 0 ? (
        <div className={cn('flex items-center justify-between border rounded-lg px-2 py-1', usdCls)}>
          <span className="text-[9px] font-bold opacity-60">USD</span>
          <span className="text-sm font-bold tabular-nums">${totalUsd.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2 py-1">
          <span className="text-[9px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}

// ── Standard Matrix ───────────────────────────────────────────────────────────
function StandardMatrix({ rates }: { rates: any[] }) {
  const vehicleColMap = new Map<string, { id: string; name: string; markup: number }>();
  for (const r of rates) {
    const id = r.vehicleTypeId ?? r.vehicleTypeName ?? '';
    if (id && !vehicleColMap.has(id)) {
      vehicleColMap.set(id, { id, name: r.vehicleTypeName ?? id, markup: r.vehicleMarkup ?? 0 });
    }
  }
  const vehicleCols = Array.from(vehicleColMap.values());

  const serviceGroups = new Map<string, any[]>();
  for (const r of rates) {
    const key = r.serviceName ?? 'Unnamed Service';
    if (!serviceGroups.has(key)) serviceGroups.set(key, []);
    serviceGroups.get(key)!.push(r);
  }
  const serviceList = Array.from(serviceGroups.keys());

  const getCell = (serviceName: string, vehicleId: string) =>
    rates.find(r =>
      r.serviceName === serviceName &&
      (r.vehicleTypeId === vehicleId || r.vehicleTypeName === vehicleId),
    );

  const ptTypes = Array.from(new Set(rates.map(r => r.partnerType ?? 'FLAT_RATE')));

  return (
    <div>
      {/* Legend strip */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-stone-50/70 border-b border-stone-100">
        {ptTypes.map(t => (
          <span key={t} className={cn('text-[9px] font-bold px-2 py-0.5 rounded-full border tracking-wide', PT_BADGE[t] ?? 'bg-stone-50 text-stone-600 border-stone-200')}>
            {PT_LABELS[t] ?? t}
          </span>
        ))}
        <span className="ml-auto text-[10px] text-stone-400">
          {serviceList.length} service{serviceList.length !== 1 ? 's' : ''}
          {' · '}
          {vehicleCols.length} vehicle type{vehicleCols.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-max border-collapse">
          <thead>
            <tr className="bg-white border-b border-stone-100">
              <th rowSpan={2} className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase sticky left-0 bg-white min-w-[150px] border-r border-stone-100 z-10">
                Service
              </th>
              {vehicleCols.map(vc => (
                <th key={vc.id} className="px-4 py-2 text-center text-[10px] font-bold tracking-widest text-stone-600 uppercase min-w-[130px] border-r border-stone-100 last:border-r-0">
                  <div className="font-bold text-stone-700">{vc.name}</div>
                  <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">
                    ×{Number(vc.markup).toFixed(2)} mult.
                  </div>
                </th>
              ))}
            </tr>
            <tr className="bg-white border-b border-stone-100">
              {vehicleCols.map(vc => (
                <th key={vc.id} className="px-4 py-1 text-center border-r border-stone-100 last:border-r-0">
                  <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">Base NPR</span>
                  <span className="mx-1 text-stone-300 text-[9px]">→</span>
                  <span className="text-[9px] font-semibold text-emerald-600 uppercase tracking-wider">USD</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {serviceList.map((serviceName, sIdx) => {
              const firstRow = getCell(serviceName, vehicleCols[0]?.id ?? '');
              const pType    = firstRow?.partnerType ?? 'FLAT_RATE';
              const km       = firstRow?.km;
              const margin   = firstRow?.partnerMargin ?? 0;

              return (
                <tr key={serviceName} className={cn('border-b border-stone-100 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-stone-50/20')}>
                  <td className="px-4 py-2.5 sticky left-0 bg-inherit border-r border-stone-100 z-10">
                    <div className="flex items-start gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1" />
                      <div>
                        <p className="text-xs font-semibold text-stone-800 leading-tight">{serviceName}</p>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded border', PT_BADGE[pType] ?? 'bg-stone-50 text-stone-500 border-stone-200')}>
                            {PT_LABELS[pType] ?? pType}
                          </span>
                          {pType === 'RATE_WITH_KM' && km != null && (
                            <span className="text-[9px] font-medium text-amber-600 bg-amber-50 border border-amber-200 rounded px-1 py-0.5">
                              {km} km
                            </span>
                          )}
                          {margin > 0 && <span className="text-[9px] text-stone-400">+{margin}%</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  {vehicleCols.map(vc => {
                    const row = getCell(serviceName, vc.id);
                    return (
                      <td key={vc.id} className="px-2.5 py-2 border-r border-stone-100 last:border-r-0">
                        {row ? <MatrixCell row={row} /> : (
                          <div className="text-center text-stone-300 text-[10px] py-2">—</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Formula footer */}
      <div className="px-4 py-2 bg-stone-50/60 border-t border-stone-100">
        <p className="text-[9px] text-stone-400">
          <span className="font-semibold text-stone-500">Flat/Per-Person:</span>
          {' ⌈ base × vMult × (1+margin%) ÷ usdRate ⌉   ·   '}
          <span className="font-semibold text-stone-500">KM:</span>
          {' ⌈ base × vMult × km × (1+margin%) ÷ usdRate ⌉'}
        </p>
      </div>
    </div>
  );
}

function MatrixCell({ row }: { row: any }) {
  const base  = Number(row.baseRate  ?? 0);
  const total = Math.ceil(Number(row.totalUsd ?? 0));

  return (
    <div className="flex flex-col gap-1 min-w-[110px]">
      {base > 0 ? (
        <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-2 py-1">
          <span className="text-[9px] font-bold text-stone-400">NPR</span>
          <span className="text-xs font-semibold text-stone-600 tabular-nums">{base.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2 py-1">
          <span className="text-[9px] text-stone-300">no base</span>
        </div>
      )}
      {total > 0 ? (
        <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1">
          <span className="text-[9px] font-bold text-emerald-500">USD</span>
          <span className="text-sm font-bold text-emerald-700 tabular-nums">${total.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2 py-1">
          <span className="text-[9px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function ServiceSelectorStep({
  mode,
  services,
  selectedIds,
  onSelect,
}: {
  mode: 'transport' | 'airline';
  services: InventoryServiceItem[];
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState('');
  const [expandedService, setExpandedService] = useState<string | null>(null);

  const isMulti = mode === 'transport';
  const Icon    = mode === 'transport' ? Truck : Plane;
  const label   = mode === 'transport' ? 'Transport Inventory' : 'Airline Inventory';
  const subtitle = mode === 'transport'
    ? "Select one or more transport services. Their pricing will appear on this vendor's Transport Pricing tab."
    : "Select an existing airline service. Its sector fares will appear on this vendor's pricing tab.";

  const filtered = services.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    s.code.toLowerCase().includes(search.toLowerCase()) ||
    (s.city ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  const handleCardClick = (svc: InventoryServiceItem) => {
    const alreadySelected = selectedIds.includes(svc.id);
    if (isMulti) {
      if (alreadySelected) {
        onSelect(selectedIds.filter(x => x !== svc.id));
        if (expandedService === svc.id) setExpandedService(null);
      } else {
        onSelect([...selectedIds, svc.id]);
        // auto-expand if it has rates
        if ((svc.transportVendorRates?.length ?? 0) > 0) {
          setExpandedService(svc.id);
        }
      }
    } else {
      onSelect(alreadySelected ? [] : [svc.id]);
    }
  };

  const toggleExpand = (e: React.MouseEvent, svcId: string) => {
    e.stopPropagation();
    setExpandedService(prev => (prev === svcId ? null : svcId));
  };

  return (
    <div className="space-y-5">
      <Sec title={`Add ${label}`} subtitle={subtitle} icon={<Icon className="w-4 h-4" />}>

        {/* Selected badges (transport multi-select) */}
        {isMulti && selectedIds.length > 0 && (
          <div className="mb-3 flex items-center gap-2 flex-wrap">
            <span className="text-xs text-stone-500 font-medium">Selected:</span>
            {selectedIds.map(id => {
              const svc = services.find(s => s.id === id);
              return svc ? (
                <span key={id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                  {svc.name}
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(selectedIds.filter(x => x !== id));
                      if (expandedService === id) setExpandedService(null);
                    }}
                    className="text-emerald-400 hover:text-emerald-700 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ) : null;
            })}
          </div>
        )}

        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400" />
          <input
            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-stone-200 bg-white text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400 transition-all"
            placeholder={`Search ${label.toLowerCase()}s…`}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {/* Empty states */}
        {services.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 border-2 border-dashed border-stone-200 rounded-2xl gap-3">
            <Icon className="w-8 h-8 text-stone-200" />
            <p className="text-sm font-semibold text-stone-400">No {label.toLowerCase()}s found</p>
            <p className="text-xs text-stone-400 text-center max-w-xs">
              Create a {label.toLowerCase()} from the service page first, then link it here.
            </p>
          </div>
        )}
        {filtered.length === 0 && services.length > 0 && (
          <div className="flex flex-col items-center justify-center py-8 gap-2">
            <p className="text-sm text-stone-400">No results for "{search}"</p>
          </div>
        )}

        {/* Service list */}
        <div className="space-y-3">
          {filtered.map(svc => {
            const selected   = selectedIds.includes(svc.id);
            const isExpanded = expandedService === svc.id;
            const rates: any[] = svc.transportVendorRates ?? [];
            const rateCount = mode === 'transport'
              ? rates.length
              : (svc.mealExtraServices?.filter((m: any) => /[A-Z]{3}-[A-Z]{3}/.test(m.name ?? '')).length ?? 0);

            return (
              <div
                key={svc.id}
                className={cn(
                  'rounded-2xl border-2 overflow-hidden transition-all duration-200',
                  selected ? 'border-emerald-400 shadow-sm shadow-emerald-100' : 'border-stone-200',
                )}
              >
                {/* Service header */}
                <div
                  role="button"
                  onClick={() => handleCardClick(svc)}
                  className={cn(
                    'w-full flex items-center justify-between px-5 py-4 text-left transition-colors',
                    selected
                      ? 'bg-gradient-to-r from-emerald-50 to-emerald-50/40'
                      : 'bg-white hover:bg-stone-50/60',
                  )}
                >
                  <div className="flex items-center gap-3.5">
                    <div className={cn(
                      'relative w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white shadow-sm',
                      mode === 'transport' ? 'bg-violet-600' : 'bg-sky-600',
                    )}>
                      <Icon className="w-5 h-5" />
                      {selected && (
                        <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center ring-2 ring-white">
                          <Check className="w-2.5 h-2.5 text-white" />
                        </div>
                      )}
                    </div>
                    <div>
                      <p className={cn('text-sm font-semibold', selected ? 'text-emerald-800' : 'text-stone-800')}>
                        {svc.name}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[10px] font-mono text-stone-400">{svc.code}</span>
                        {svc.city && <span className="text-[10px] text-stone-400">· {svc.city}</span>}
                        {svc.partnerGroupName && <span className="text-[10px] text-stone-500">· {svc.partnerGroupName}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 ml-4">
                    {/* Multi-select checkbox */}
                    {isMulti && (
                      <div className={cn(
                        'w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all',
                        selected ? 'bg-emerald-500 border-emerald-500' : 'border-stone-300 bg-white',
                      )}>
                        {selected && <Check className="w-3 h-3 text-white" />}
                      </div>
                    )}
                    {/* Rate count badge */}
                    {rateCount > 0 ? (
                      <span className="text-[10px] font-bold px-2 py-1 rounded-lg border bg-emerald-50 text-emerald-700 border-emerald-200">
                        {rateCount} {mode === 'transport' ? 'rate' : 'sector'}{rateCount !== 1 ? 's' : ''}
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-1 rounded-lg border bg-stone-50 text-stone-400 border-stone-200">
                        No rates
                      </span>
                    )}
                    {/* Expand toggle (transport only, when rates exist) */}
                    {mode === 'transport' && rateCount > 0 && (
                      <button
                        type="button"
                        onClick={e => toggleExpand(e, svc.id)}
                        className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
                        title={isExpanded ? 'Hide rates' : 'Preview rates'}
                      >
                        {isExpanded
                          ? <ChevronUp className="w-4 h-4" />
                          : <ChevronDown className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                </div>

                {/* ── Transport matrix preview (expanded) ─────────────────── */}
                {mode === 'transport' && isExpanded && rates.length > 0 && (
                  <TransportRateMatrix rates={rates} />
                )}
              </div>
            );
          })}
        </div>
      </Sec>
    </div>
  );
}