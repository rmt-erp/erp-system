'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check, X, Search, Truck, Plane, ChevronDown, ChevronUp, ArrowRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sec } from './vendorShared';
import type { InventoryServiceItem } from './vendorShared';

interface ServiceGroup {
  groupName: string;
  groupCode?: string;
  airlineType?: string;
  services: InventoryServiceItem[];
}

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

function LocalVehicleMatrix({ rates }: { rates: any[] }) {
  const serviceGroups = new Map<string, any>();
  for (const r of rates) {
    const key = r.serviceName ?? 'Unnamed Service';
    if (!serviceGroups.has(key)) serviceGroups.set(key, r);
  }
  const serviceList = Array.from(serviceGroups.entries());

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-stone-50 border-b border-stone-100">
        <span className={cn('text-[9px] font-semibold px-2 py-0.5 rounded border tracking-wide', PT_BADGE['LOCAL_VEHICLE'])}>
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
              <th rowSpan={2} className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-500 uppercase sticky left-0 bg-white min-w-[150px] border-r border-stone-100 z-10">
                Service
              </th>
              <th className="px-4 py-2 text-center text-[10px] font-semibold tracking-widest text-sky-600 uppercase min-w-[130px] border-r border-stone-100">
                Per Person
                <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">individual rate</div>
              </th>
              <th className="px-4 py-2 text-center text-[10px] font-semibold tracking-widest text-violet-600 uppercase min-w-[130px]">
                Reservation
                <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">full vehicle</div>
              </th>
            </tr>
            <tr className="bg-white border-b border-stone-100">
              <th className="px-4 py-1 text-center border-r border-stone-100">
                <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">NPR</span>
                <ArrowRight className="inline w-2.5 h-2.5 text-stone-300 mx-0.5" />
                <span className="text-[9px] font-semibold text-sky-600 uppercase tracking-wider">USD</span>
              </th>
              <th className="px-4 py-1 text-center">
                <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">NPR</span>
                <ArrowRight className="inline w-2.5 h-2.5 text-stone-300 mx-0.5" />
                <span className="text-[9px] font-semibold text-violet-600 uppercase tracking-wider">USD</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {serviceList.map(([serviceName, row], sIdx) => (
              <tr key={serviceName} className={cn('border-b border-stone-100 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-stone-50/20')}>
                <td className="px-4 py-2.5 sticky left-0 border-r border-stone-100 z-10" style={{ background: sIdx % 2 === 0 ? '#ffffff' : '#f9f9f8' }}>
                  <p className="text-xs font-semibold text-stone-800 break-words max-w-[160px]">{serviceName}</p>
                  {Number(row.partnerMargin ?? 0) > 0 && (
                    <span className="text-[9px] text-stone-400">+{row.partnerMargin}%</span>
                  )}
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

  return (
    <div className="flex flex-col gap-1 min-w-[110px]">
      {vehicleDetail && (
        <div className={cn('text-[9px] font-semibold px-1.5 py-0.5 rounded border w-fit truncate', accentColor === 'sky' ? 'bg-sky-50 border-sky-100 text-sky-600' : 'bg-violet-50 border-violet-100 text-violet-600')}>
          {vehicleDetail}
        </div>
      )}
      {baseRate > 0 ? (
        <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-md px-2 py-1">
          <span className="text-[9px] font-semibold text-stone-400">NPR</span>
          <span className="text-xs font-semibold text-stone-600 tabular-nums">{baseRate.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-md px-2 py-1">
          <span className="text-[9px] text-stone-300">no base</span>
        </div>
      )}
      {totalUsd > 0 ? (
        <div className={cn('flex items-center justify-between border rounded-md px-2 py-1', usdCls)}>
          <span className="text-[9px] font-semibold opacity-60">USD</span>
          <span className="text-sm font-bold tabular-nums">${totalUsd.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-md px-2 py-1">
          <span className="text-[9px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}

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
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-stone-50 border-b border-stone-100">
        {ptTypes.map(t => (
          <span key={t} className={cn('text-[9px] font-semibold px-2 py-0.5 rounded border tracking-wide', PT_BADGE[t] ?? 'bg-stone-50 text-stone-600 border-stone-200')}>
            {PT_LABELS[t] ?? t}
          </span>
        ))}
        <span className="ml-auto text-[10px] text-stone-400">
          {serviceList.length} service{serviceList.length !== 1 ? 's' : ''} · {vehicleCols.length} vehicle type{vehicleCols.length !== 1 ? 's' : ''}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-max border-collapse">
          <thead>
            <tr className="bg-white border-b border-stone-100">
              <th rowSpan={2} className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-500 uppercase sticky left-0 bg-white min-w-[150px] border-r border-stone-100 z-10">
                Service
              </th>
              {vehicleCols.map(vc => (
                <th key={vc.id} className="px-4 py-2 text-center text-[10px] font-semibold tracking-widest text-stone-600 uppercase min-w-[130px] border-r border-stone-100 last:border-r-0">
                  <div className="font-semibold text-stone-700">{vc.name}</div>
                  <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">×{Number(vc.markup).toFixed(2)} mult.</div>
                </th>
              ))}
            </tr>
            <tr className="bg-white border-b border-stone-100">
              {vehicleCols.map(vc => (
                <th key={vc.id} className="px-4 py-1 text-center border-r border-stone-100 last:border-r-0">
                  <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">NPR</span>
                  <ArrowRight className="inline w-2.5 h-2.5 text-stone-300 mx-0.5" />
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
                  <td className="px-4 py-2.5 sticky left-0 border-r border-stone-100 z-10" style={{ background: sIdx % 2 === 0 ? '#ffffff' : '#f9f9f8' }}>
                    <p className="text-xs font-semibold text-stone-800 break-words max-w-[160px]">{serviceName}</p>
                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                      <span className={cn('text-[9px] font-semibold px-1.5 py-0.5 rounded border', PT_BADGE[pType] ?? 'bg-stone-50 text-stone-500 border-stone-200')}>
                        {PT_LABELS[pType] ?? pType}
                      </span>
                      {pType === 'RATE_WITH_KM' && km != null && (
                        <span className="text-[9px] font-medium text-amber-600 bg-amber-50 border border-amber-100 rounded px-1 py-0.5">{km} km</span>
                      )}
                      {margin > 0 && <span className="text-[9px] text-stone-400">+{margin}%</span>}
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
      <div className="px-4 py-2 bg-stone-50 border-t border-stone-100">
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
        <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-md px-2 py-1">
          <span className="text-[9px] font-semibold text-stone-400">NPR</span>
          <span className="text-xs font-semibold text-stone-600 tabular-nums">{base.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-md px-2 py-1">
          <span className="text-[9px] text-stone-300">no base</span>
        </div>
      )}
      {total > 0 ? (
        <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1">
          <span className="text-[9px] font-semibold text-emerald-500">USD</span>
          <span className="text-sm font-bold text-emerald-700 tabular-nums">${total.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-md px-2 py-1">
          <span className="text-[9px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export function ServiceSelectorStep({
  mode, services, selectedIds, onSelect,
}: {
  mode: 'transport' | 'airline';
  services: InventoryServiceItem[];
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState('');
  const [expandedService, setExpandedService] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const Icon    = mode === 'transport' ? Truck : Plane;
  const label   = mode === 'transport' ? 'Transport Inventory' : 'Airline Inventory';
  const subtitle = mode === 'transport'
    ? "Link one or more transport services. Their pricing will appear on this vendor's pricing tab."
    : "Link an existing airline service. Its sector fares will appear on this vendor's pricing tab.";

  const filtered = services.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    s.code.toLowerCase().includes(search.toLowerCase()) ||
    (s.city ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  // ── Group services by partnerGroup (both modes) ────────────────────────────
  const serviceGroups = useMemo<ServiceGroup[]>(() => {
    const groupMap = new Map<string, ServiceGroup>();
    const UNGROUPED = '__ungrouped__';

    for (const svc of filtered) {
      const key = svc.partnerGroupId ?? svc.partnerGroupName ?? UNGROUPED;
      if (!groupMap.has(key)) {
        const code = svc.partnerGroupCode ?? '';

        // Derive airlineType for airline mode
        const airlineType = mode === 'airline'
          ? code.startsWith('AIR-F')
            ? 'foreigner'
            : code.startsWith('AIR-L')
            ? 'local'
            : undefined
          : undefined;

        groupMap.set(key, {
          groupName: svc.partnerGroupName ?? 'Ungrouped',
          groupCode: svc.partnerGroupCode ?? undefined,
          airlineType,
          services: [],
        });
      }
      groupMap.get(key)!.services.push(svc);
    }

    return Array.from(groupMap.entries())
      .sort(([ka], [kb]) => {
        if (ka === UNGROUPED) return 1;
        if (kb === UNGROUPED) return -1;
        return groupMap.get(ka)!.groupName.localeCompare(groupMap.get(kb)!.groupName);
      })
      .map(([, g]) => g);
  }, [filtered, mode]);

  // All groups start expanded
  useEffect(() => {
    if (serviceGroups.length > 0) {
      setExpandedGroups(new Set(serviceGroups.map(g => g.groupName)));
    }
  }, [mode, serviceGroups.length]);

  // ── Group selection helpers ────────────────────────────────────────────────
  const allGroupSelected = (group: ServiceGroup) =>
    group.services.length > 0 && group.services.every(s => selectedIds.includes(s.id));

  const someGroupSelected = (group: ServiceGroup) =>
    group.services.some(s => selectedIds.includes(s.id)) && !allGroupSelected(group);

  const toggleGroupSelection = (e: React.MouseEvent, group: ServiceGroup) => {
    e.stopPropagation();
    if (allGroupSelected(group)) {
      // Deselect all in group
      onSelect(selectedIds.filter(id => !group.services.some(s => s.id === id)));
    } else {
      // Select all in group (merge, no duplicates)
      const newIds = group.services.map(s => s.id);
      onSelect([...selectedIds.filter(id => !newIds.includes(id)), ...newIds]);
    }
  };

  const toggleGroupExpand = (groupName: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(groupName)) next.delete(groupName);
      else next.add(groupName);
      return next;
    });
  };

  const handleCardClick = (svc: InventoryServiceItem) => {
    const alreadySelected = selectedIds.includes(svc.id);
    if (mode === 'transport' || mode === 'airline') {
      if (alreadySelected) {
        onSelect(selectedIds.filter(x => x !== svc.id));
        if (expandedService === svc.id) setExpandedService(null);
      } else {
        onSelect([...selectedIds, svc.id]);
        if ((svc.transportVendorRates?.length ?? 0) > 0) setExpandedService(svc.id);
      }
    } else {
      onSelect(alreadySelected ? [] : [svc.id]);
    }
  };

  const toggleExpand = (e: React.MouseEvent, svcId: string) => {
    e.stopPropagation();
    setExpandedService(prev => (prev === svcId ? null : svcId));
  };

  // ── Badge config ───────────────────────────────────────────────────────────
  const AIRLINE_TYPE_BADGE: Record<string, string> = {
    local:     'bg-indigo-50 text-indigo-700 border-indigo-200',
    foreigner: 'bg-sky-50 text-sky-700 border-sky-200',
  };
  const AIRLINE_TYPE_LABEL: Record<string, string> = {
    local:     'Domestic',
    foreigner: 'Foreigner',
  };

  // Transport partner type badge — mirrors PT_BADGE from TransportRateMatrix
  const TRANSPORT_TYPE_BADGE: Record<string, string> = {
    FLAT_RATE:     'bg-violet-50 text-violet-700 border-violet-200',
    RATE_WITH_KM:  'bg-amber-50 text-amber-700 border-amber-200',
    LOCAL_VEHICLE: 'bg-sky-50 text-sky-700 border-sky-200',
    '4WD_VEHICLE': 'bg-orange-50 text-orange-700 border-orange-200',
  };
  const TRANSPORT_TYPE_LABEL: Record<string, string> = {
    FLAT_RATE:     'Flat Rate',
    RATE_WITH_KM:  'Rate with KM',
    LOCAL_VEHICLE: 'Local Vehicle',
    '4WD_VEHICLE': '4WD Vehicle',
  };

  // ── Service card ───────────────────────────────────────────────────────────
  const renderServiceCard = (svc: InventoryServiceItem) => {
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
          'border-b border-stone-100 last:border-b-0 overflow-hidden transition-all duration-150',
          selected ? 'bg-slate-900' : 'bg-white hover:bg-stone-50',
        )}
      >
        <div
          role="button"
          onClick={() => handleCardClick(svc)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className={cn(
              'w-8 h-8 rounded-md flex items-center justify-center shrink-0',
              selected ? 'bg-white/15' : 'bg-stone-100',
            )}>
              <Icon className={cn('w-4 h-4', selected ? 'text-white' : 'text-stone-600')} />
            </div>
            <div>
              <p className={cn('text-sm font-semibold', selected ? 'text-white' : 'text-stone-800')}>
                {svc.name}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={cn('text-[10px] font-mono', selected ? 'text-white/60' : 'text-stone-400')}>
                  {svc.code}
                </span>
                {svc.city && (
                  <span className={cn('text-[10px]', selected ? 'text-white/60' : 'text-stone-400')}>
                    · {svc.city}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-4">
            {/* Checkbox for transport (multi), radio for airline (single) */}
            {mode === 'transport' ? (
              <div className={cn(
                'w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all',
                selected ? 'bg-white border-white' : 'border-stone-300 bg-white',
              )}>
                {selected && <Check className="w-3 h-3 text-slate-900" />}
              </div>
            ) : (
              <div className={cn(
                'w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all',
                selected ? 'border-white bg-white' : 'border-stone-300 bg-white',
              )}>
                {selected && <div className="w-1.5 h-1.5 rounded-full bg-slate-900" />}
              </div>
            )}

            {rateCount > 0 ? (
              <span className={cn(
                'text-[10px] font-semibold px-2 py-1 rounded-md border',
                selected
                  ? 'bg-white/15 border-white/20 text-white'
                  : 'bg-stone-50 text-stone-600 border-stone-200',
              )}>
                {rateCount} {mode === 'transport' ? 'rate' : 'sector'}{rateCount !== 1 ? 's' : ''}
              </span>
            ) : (
              <span className={cn(
                'text-[10px] font-semibold px-2 py-1 rounded-md border',
                selected
                  ? 'bg-white/10 border-white/15 text-white/60'
                  : 'bg-stone-50 text-stone-400 border-stone-200',
              )}>
                No {mode === 'transport' ? 'rates' : 'sectors'}
              </span>
            )}

            {mode === 'transport' && rateCount > 0 && (
              <button
                type="button"
                onClick={e => toggleExpand(e, svc.id)}
                className={cn(
                  'p-1 rounded-md transition-colors',
                  selected
                    ? 'text-white/60 hover:bg-white/10'
                    : 'text-stone-400 hover:text-stone-700 hover:bg-stone-100',
                )}
              >
                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>

        {mode === 'transport' && isExpanded && rates.length > 0 && (
          <TransportRateMatrix rates={rates} />
        )}
      </div>
    );
  };

  // ── Shared grouped layout renderer ────────────────────────────────────────
  const renderGroups = () => {
    if (serviceGroups.length === 0 && services.length > 0) {
      return (
        <div className="flex flex-col items-center justify-center py-8 gap-2">
          <p className="text-sm text-stone-400">No results for "{search}"</p>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {serviceGroups.map(group => {
          const isOpen             = expandedGroups.has(group.groupName);
          const groupSelectedCount = group.services.filter(s => selectedIds.includes(s.id)).length;
          const allSelected        = allGroupSelected(group);
          const someSelected       = someGroupSelected(group);

          // Derive transport partner type from first service's rates if available
          const transportPartnerType = mode === 'transport'
            ? group.services[0]?.transportVendorRates?.[0]?.partnerType ?? null
            : null;

          return (
            <div
              key={group.groupName}
              className="rounded-xl border border-stone-200 overflow-hidden"
            >
              {/* Group header */}
              <button
                type="button"
                onClick={() => toggleGroupExpand(group.groupName)}
                className="w-full flex items-center gap-2 px-4 py-2.5 bg-stone-50 hover:bg-stone-100/80 transition-colors text-left border-b border-stone-100"
              >
                {/* Select-all checkbox */}
                <div
                  role="checkbox"
                  aria-checked={allSelected ? true : someSelected ? 'mixed' : false}
                  onClick={e => toggleGroupSelection(e, group)}
                  className={cn(
                    'w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-all cursor-pointer',
                    allSelected
                      ? 'bg-slate-900 border-slate-900'
                      : someSelected
                      ? 'bg-slate-400 border-slate-400'
                      : 'border-stone-300 bg-white hover:border-stone-400',
                  )}
                >
                  {allSelected  && <Check className="w-2.5 h-2.5 text-white" />}
                  {someSelected && <div className="w-2 h-0.5 bg-white rounded-full" />}
                </div>

                {/* Airline type badge */}
                {mode === 'airline' && group.airlineType && (
                  <span className={cn(
                    'text-[9px] font-semibold px-2 py-0.5 rounded border tracking-wide',
                    AIRLINE_TYPE_BADGE[group.airlineType] ?? 'bg-stone-100 text-stone-600 border-stone-200',
                  )}>
                    {AIRLINE_TYPE_LABEL[group.airlineType] ?? group.airlineType}
                  </span>
                )}

                {/* Transport partner type badge */}
                {mode === 'transport' && transportPartnerType && (
                  <span className={cn(
                    'text-[9px] font-semibold px-2 py-0.5 rounded border tracking-wide',
                    TRANSPORT_TYPE_BADGE[transportPartnerType] ?? 'bg-stone-100 text-stone-600 border-stone-200',
                  )}>
                    {TRANSPORT_TYPE_LABEL[transportPartnerType] ?? transportPartnerType}
                  </span>
                )}

                {/* Group code */}
                {group.groupCode && (
                  <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white border border-stone-200 text-stone-500">
                    {group.groupCode}
                  </span>
                )}

                <span className="text-xs font-semibold text-stone-700 flex-1">
                  {group.groupName}
                </span>

                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border bg-white border-stone-200 text-stone-500">
                  {group.services.length} service{group.services.length !== 1 ? 's' : ''}
                </span>

                {groupSelectedCount > 0 && (
                  <span className={cn(
                    'text-[10px] font-semibold px-2 py-0.5 rounded-md',
                    allSelected
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-200 text-slate-700',
                  )}>
                    {groupSelectedCount}/{group.services.length}
                  </span>
                )}

                {isOpen
                  ? <ChevronUp className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  : <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                }
              </button>

              {/* Collapsed: show selected service names as pills */}
              {!isOpen && groupSelectedCount > 0 && (
                <div className="px-4 py-2 flex flex-wrap gap-1.5 bg-white border-b border-stone-100">
                  {group.services.filter(s => selectedIds.includes(s.id)).map(s => (
                    <span
                      key={s.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 text-[10px] font-medium text-white"
                    >
                      {s.name}
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onSelect(selectedIds.filter(x => x !== s.id));
                        }}
                        className="text-white/60 hover:text-white transition-colors"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Services list */}
              {isOpen && (
                <div className="divide-y divide-stone-100 bg-white">
                  {group.services.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-stone-400 text-center">
                      No services in this group
                    </p>
                  ) : (
                    group.services.map(svc => renderServiceCard(svc))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <Sec title={label} subtitle={subtitle} icon={<Icon className="w-4 h-4" />}>

        {/* Selected pills summary (both modes, shown above search) */}
        {selectedIds.length > 0 && (
          <div className="mb-3 flex items-center gap-2 flex-wrap">
            <span className="text-xs text-stone-500 font-medium">Selected:</span>
            {selectedIds.map(id => {
              const svc = services.find(s => s.id === id);
              return svc ? (
                <span
                  key={id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 text-xs font-medium text-white"
                >
                  {svc.name}
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(selectedIds.filter(x => x !== id));
                      if (expandedService === id) setExpandedService(null);
                    }}
                    className="text-white/60 hover:text-white transition-colors"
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
            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-stone-200 bg-white text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400 transition-all"
            placeholder={`Search ${label.toLowerCase()}s…`}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {/* Empty state: no services at all */}
        {services.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 border border-dashed border-stone-200 rounded-lg gap-3">
            <Icon className="w-7 h-7 text-stone-200" />
            <p className="text-sm font-medium text-stone-400">No {label.toLowerCase()}s found</p>
            <p className="text-xs text-stone-400 text-center max-w-xs">
              Create a {label.toLowerCase()} from the service page first, then link it here.
            </p>
          </div>
        )}

        {/* Grouped layout (both transport and airline) */}
        {services.length > 0 && renderGroups()}

      </Sec>
    </div>
  );
}