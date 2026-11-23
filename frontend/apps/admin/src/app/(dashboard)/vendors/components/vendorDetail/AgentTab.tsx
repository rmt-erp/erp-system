// vendor-detail/tabs/AgentTab.tsx
// Agent pricing tab — shows nett vs selling prices per agent markup rule
'use client';

import React, { useState } from 'react';
import {
  Users, BedDouble, Utensils, Truck, Package, Tag,
  ChevronDown, ChevronUp, Calendar,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Vendor } from '../../../../types/vendor';
import { getCurrSymbol } from '@/app/(dashboard)/vendors/components/vendorShared';
import { VEHICLE_TYPES, ROUTE_TYPES } from './Shared';
import { useIsSales } from '@/hooks/use-is-sales';

// ── Helpers ───────────────────────────────────────────────────────────────────
function calcAgentPrice(nett: number, markupPct: number): number {
  if (!nett) return 0;
  return Math.ceil(nett * (1 + markupPct / 100));
}

function AgentPriceCell({
  nett, selling, currency, toUsd,
}: {
  nett: number; selling: number; currency: string;
  toUsd: (v: number) => number | null;
}) {
  const sym = getCurrSymbol(currency);
  if (!nett && !selling) {
    return (
      <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-300 border border-slate-100">—</div>
    );
  }
  const usdSelling = toUsd(selling);
  const isUsd      = currency === 'USD';
  return (
    <div className="rounded px-2 py-1.5 text-center bg-violet-50 border border-violet-200">
      {!isUsd && usdSelling !== null && (
        <div className="text-xs font-bold text-violet-700">$ {Math.ceil(usdSelling).toLocaleString()}</div>
      )}
      <div className={cn('font-medium tabular-nums', isUsd ? 'text-xs text-violet-700' : 'text-[10px] text-violet-500')}>
        {isUsd ? `$ ${selling.toLocaleString()}` : `${sym} ${selling.toLocaleString()}`}
      </div>
    </div>
  );
}

function NetDisplayCell({ value, currency }: { value: number; currency: string }) {
  const sym = getCurrSymbol(currency);
  if (!value) {
    return (
      <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-300 border border-slate-100">—</div>
    );
  }
  return (
    <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-600 border border-slate-200 font-medium tabular-nums">
      {sym} {value.toLocaleString()}
    </div>
  );
}

// ── Agent Transport Rates Table ───────────────────────────────────────────────
function AgentTransportRatesTable({
  rates, markupPct, linkedServiceVendor,
}: {
  rates: any[];
  markupPct: number;
  linkedServiceVendor?: any | null;
}) {
  const isSales       = useIsSales();   // Sales dept: selling price only (no nett, no markup %)
  const localRates    = rates.filter(r => r.partnerType === 'LOCAL_VEHICLE');
  const standardRates = rates.filter(r => r.partnerType !== 'LOCAL_VEHICLE');
  const applyMarkup   = (usd: number) => usd > 0 ? Math.ceil(usd * (1 + markupPct / 100)) : 0;

  return (
    <div className="space-y-4 px-1 py-2">
      {linkedServiceVendor?.name && (
        <p className="text-[10px] text-violet-500 font-medium px-3">
          Rates from: {linkedServiceVendor.name}
        </p>
      )}

      {/* Standard rates grid */}
      {standardRates.length > 0 && (() => {
        const serviceGroups = new Map<string, any[]>();
        for (const r of standardRates) {
          const key = r.serviceName ?? 'Unnamed';
          if (!serviceGroups.has(key)) serviceGroups.set(key, []);
          serviceGroups.get(key)!.push(r);
        }
        const vehicleColMap = new Map<string, string>();
        for (const r of standardRates) {
          const id = r.vehicleTypeId ?? r.vehicleTypeName ?? '';
          if (id) vehicleColMap.set(id, r.vehicleTypeName ?? id);
        }
        const vehicleCols = Array.from(vehicleColMap.entries());
        const serviceList = Array.from(serviceGroups.keys());

        return (
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-max border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase sticky left-0 bg-slate-50 min-w-[150px] border-r border-slate-200 z-10">
                      Service
                    </th>
                    {vehicleCols.map(([id, name]) => (
                      <th key={id} className="px-4 py-2.5 text-center text-[10px] font-semibold tracking-widest text-slate-600 uppercase min-w-[160px] border-r border-slate-100 last:border-r-0">
                        {name}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-50/60 border-b border-slate-200">
                    <th className="sticky left-0 bg-slate-50/60 border-r border-slate-200" />
                    {vehicleCols.map(([id]) => (
                      <th key={id} className="px-3 py-1.5 text-center border-r border-slate-100 last:border-r-0">
                        {!isSales && (
                          <>
                            <span className="text-[9px] font-medium text-slate-400 uppercase">Nett</span>
                            <span className="mx-1 text-slate-300 text-[9px]">→</span>
                          </>
                        )}
                        <span className="text-[9px] font-medium text-violet-600 uppercase">
                          {!isSales && markupPct > 0 ? `+${markupPct}% sell` : 'Sell'}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {serviceList.map((serviceName, sIdx) => (
                    <tr key={serviceName} className={cn('border-b border-slate-100 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/20')}>
                      <td className="px-4 py-3 sticky left-0 bg-inherit border-r border-slate-100 z-10">
                        <p className="text-sm font-medium text-slate-800">{serviceName}</p>
                        {standardRates.find(r => r.serviceName === serviceName)?.km && (
                          <p className="text-[9px] font-medium text-slate-400">
                            {standardRates.find(r => r.serviceName === serviceName)?.km} km
                          </p>
                        )}
                      </td>
                      {vehicleCols.map(([vehicleId]) => {
                        const row = standardRates.find(r =>
                          r.serviceName === serviceName &&
                          (r.vehicleTypeId === vehicleId || r.vehicleTypeName === vehicleId),
                        );
                        const nettUsd    = Math.ceil(Number(row?.totalUsd ?? 0));
                        const sellingUsd = applyMarkup(nettUsd);
                        return (
                          <td key={vehicleId} className="px-3 py-2.5 border-r border-slate-100 last:border-r-0">
                            {nettUsd > 0 ? (
                              <div className="flex flex-col gap-1 min-w-[120px]">
                                {!isSales && (
                                  <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
                                    <span className="text-[9px] font-medium text-slate-400">Nett</span>
                                    <span className="text-xs font-medium text-slate-600 tabular-nums">${nettUsd.toLocaleString()}</span>
                                  </div>
                                )}
                                {(isSales || markupPct > 0) && (
                                  <div className="flex items-center justify-between bg-violet-50 border border-violet-200 rounded px-2 py-1.5">
                                    <span className="text-[9px] font-medium text-violet-400">Sell</span>
                                    <span className="text-xs font-semibold text-violet-700 tabular-nums">${sellingUsd.toLocaleString()}</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-center text-slate-200 text-sm py-1">—</div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Local vehicle rates */}
      {localRates.length > 0 && (() => {
        const serviceGroups = new Map<string, any>();
        for (const r of localRates) {
          const key = r.serviceName ?? 'Unnamed';
          if (!serviceGroups.has(key)) serviceGroups.set(key, r);
        }
        return (
          <div className="border border-sky-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2 bg-sky-50 border-b border-sky-200">
              <span className="text-[10px] font-semibold text-sky-700 uppercase tracking-widest">Local Vehicle Rates</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-max">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase min-w-[150px]">Service</th>
                    <th className="px-4 py-2.5 text-center text-[10px] font-semibold tracking-widest text-sky-600 uppercase min-w-[160px] border-l border-slate-100">Per Person</th>
                    <th className="px-4 py-2.5 text-center text-[10px] font-semibold tracking-widest text-violet-600 uppercase min-w-[160px] border-l border-slate-100">Vehicle Reservation</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from(serviceGroups.entries()).map(([serviceName, row], sIdx) => {
                    const ppNett    = Math.ceil(Number(row.perPersonTotalUsd ?? row.totalUsd ?? 0));
                    const ppSelling = applyMarkup(ppNett);
                    const resNett   = Math.ceil(Number(row.reservationTotalUsd ?? 0));
                    const resSelling = applyMarkup(resNett);
                    return (
                      <tr key={serviceName} className={cn('border-b border-slate-100 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/20')}>
                        <td className="px-4 py-3 font-medium text-slate-800">{serviceName}</td>
                        <td className="px-3 py-2.5 border-l border-slate-100">
                          {ppNett > 0 ? (
                            <div className="flex flex-col gap-1 min-w-[120px]">
                              {!isSales && (
                                <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
                                  <span className="text-[9px] font-medium text-slate-400">Nett</span>
                                  <span className="text-xs font-medium text-slate-600 tabular-nums">${ppNett.toLocaleString()}</span>
                                </div>
                              )}
                              {(isSales || markupPct > 0) && (
                                <div className="flex items-center justify-between bg-sky-50 border border-sky-200 rounded px-2 py-1.5">
                                  <span className="text-[9px] font-medium text-sky-400">Sell</span>
                                  <span className="text-xs font-semibold text-sky-700 tabular-nums">${ppSelling.toLocaleString()}</span>
                                </div>
                              )}
                            </div>
                          ) : <div className="text-center text-slate-200 text-sm py-1">—</div>}
                        </td>
                        <td className="px-3 py-2.5 border-l border-slate-100">
                          {resNett > 0 ? (
                            <div className="flex flex-col gap-1 min-w-[120px]">
                              {!isSales && (
                                <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
                                  <span className="text-[9px] font-medium text-slate-400">Nett</span>
                                  <span className="text-xs font-medium text-slate-600 tabular-nums">${resNett.toLocaleString()}</span>
                                </div>
                              )}
                              {(isSales || markupPct > 0) && (
                                <div className="flex items-center justify-between bg-violet-50 border border-violet-200 rounded px-2 py-1.5">
                                  <span className="text-[9px] font-medium text-violet-400">Sell</span>
                                  <span className="text-xs font-semibold text-violet-700 tabular-nums">${resSelling.toLocaleString()}</span>
                                </div>
                              )}
                            </div>
                          ) : <div className="text-center text-slate-200 text-sm py-1">—</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ── Section header with expand toggle ─────────────────────────────────────────
function SectionHeader({
  sectionKey, icon, label, count, expanded, onToggle,
}: {
  sectionKey: string; icon: React.ReactNode; label: string; count?: number;
  expanded: boolean; onToggle: () => void;
}) {
  return (
    <button
      className="w-full flex items-center gap-2 px-5 py-2.5 bg-slate-50 hover:bg-slate-100 transition-colors text-left border-b border-slate-100"
      onClick={onToggle}
    >
      <span className="text-slate-400">{icon}</span>
      <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">{label}</span>
      {count !== undefined && (
        <span className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-400">{count}</span>
      )}
      {expanded
        ? <ChevronUp className="w-3.5 h-3.5 text-slate-400 ml-auto" />
        : <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-auto" />
      }
    </button>
  );
}

// ── Per-agent price table ─────────────────────────────────────────────────────
function AgentPriceTable({
  vendor, markupPct, agentName, agentCurrency, toUsd, currency,
  rooms, mealRows, packages, services, transportGrid, transportVendorRates,
  sectors, isHotel, isTransport, isAirline, linkedServiceVendor,
}: {
  vendor: Vendor; markupPct: number; agentName: string; agentCurrency?: string;
  toUsd: (v: number) => number | null; currency: string;
  rooms: any[]; mealRows: any[]; packages: any[]; services: any[];
  transportGrid: Record<string, Record<string, { nett: number }>>;
  transportVendorRates?: any[];
  sectors: any[];
  isHotel: boolean; isTransport: boolean; isAirline: boolean;
  linkedServiceVendor?: any | null;
}) {
  const isSales = useIsSales();   // Sales dept: no Nett columns, no markup %
  const [agentOpen, setAgentOpen] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    meals: true, transport: true, airline: true, products: true, packages: true,
  });
  const [roomExpanded, setRoomExpanded] = useState<Record<string, boolean>>({});

  const toggle = (key: string) => setExpanded(p => ({ ...p, [key]: !p[key] }));

  const colHead = (label: string, colorCls = 'text-slate-500') => (
    <th className={cn('px-3 py-2.5 text-[10px] font-semibold tracking-widest uppercase text-center', colorCls)}>
      {label}
    </th>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Agent header */}
      <button
        className="w-full flex items-center gap-3 px-5 py-3.5 bg-slate-50 border-b border-slate-200 hover:bg-slate-100 transition-colors text-left"
        onClick={() => setAgentOpen(o => !o)}
      >
        <div className="w-8 h-8 rounded-lg bg-violet-50 border border-violet-200 flex items-center justify-center shrink-0">
          <Users className="w-4 h-4 text-violet-600" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-slate-800">{agentName}</p>
          {!isSales && (
            <p className="text-[11px] text-slate-500 mt-0.5">
              {markupPct > 0
                ? `+${markupPct}% markup applied to all nett prices`
                : 'No markup — selling price equals nett'}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {agentCurrency && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
              {agentCurrency}
            </span>
          )}
          {!isSales && (
            <span className="text-[10px] font-semibold px-2 py-1 rounded bg-violet-50 border border-violet-200 text-violet-700">
              {markupPct > 0 ? `+${markupPct}%` : 'Base Rate'}
            </span>
          )}
          {agentOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>
      </button>

      {agentOpen && (
        <div className="divide-y divide-slate-100">

          {/* Hotel room rates */}
          {isHotel && rooms.length > 0 && (
            <div>
              <div className="flex items-center gap-2 px-5 py-2.5 bg-slate-50/80 border-b border-slate-100">
                <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">Room Rates</span>
                <span className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-400">{rooms.length}</span>
              </div>
              {rooms.map((room: any, rIdx: number) => {
                const roomKey = room.id ?? `r-${rIdx}`;
                const isOpen  = roomExpanded[roomKey] !== false;
                const seasons: any[] = Array.isArray(room.seasons) && room.seasons.length > 0
                  ? room.seasons
                  : [{ name: 'Default', nettPayable: room.nettPayable ?? {}, dateFrom: '', dateTo: '' }];

                return (
                  <div key={roomKey} className="border-t border-slate-100 first:border-t-0">
                    <button
                      className="w-full flex items-center gap-2 px-5 py-3 hover:bg-slate-50/60 transition-colors text-left"
                      onClick={() => setRoomExpanded(p => ({ ...p, [roomKey]: !isOpen }))}
                    >
                      <BedDouble className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-sm font-medium text-slate-800 flex-1">
                        {room.roomTypeName || `Room ${rIdx + 1}`}
                      </span>
                      <span className="text-[10px] text-slate-400">{seasons.length} season{seasons.length !== 1 ? 's' : ''}</span>
                      {isOpen ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                    </button>

                    {isOpen && seasons.map((season: any, sIdx: number) => {
                      const nettPayable = season.nettPayable ?? {};
                      const tiers = Object.keys(nettPayable).filter(k => Number(nettPayable[k]) > 0);
                      if (tiers.length === 0) return null;
                      return (
                        <div key={sIdx} className="border-t border-slate-50">
                          {(seasons.length > 1 || season.name !== 'Default') && (
                            <div className="flex items-center gap-2 px-5 py-1.5 bg-slate-50/50 border-b border-slate-50">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              <span className="text-[10px] font-medium text-slate-500">{season.name}</span>
                              {(season.dateFrom || season.dateTo) && (
                                <span className="ml-auto text-[10px] text-slate-400">
                                  {season.dateFrom ? new Date(season.dateFrom).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) : '—'}
                                  {' → '}
                                  {season.dateTo ? new Date(season.dateTo).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                                </span>
                              )}
                            </div>
                          )}
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs min-w-[360px]">
                              <thead>
                                <tr className="bg-slate-50 border-y border-slate-100">
                                  <th className="text-left px-5 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Tier</th>
                                  {!isSales && colHead(`Nett (${currency})`)}
                                  {colHead('Selling', 'text-violet-600')}
                                </tr>
                              </thead>
                              <tbody>
                                {tiers.map((tier, tIdx) => {
                                  const nett    = Number(nettPayable[tier] ?? 0);
                                  const selling = calcAgentPrice(nett, markupPct);
                                  return (
                                    <tr key={tier} className={cn('border-b border-slate-50 last:border-0', tIdx % 2 ? 'bg-slate-50/30' : 'bg-white')}>
                                      <td className="px-5 py-2 font-medium text-slate-700">{tier}</td>
                                      {!isSales && (
                                        <td className="px-2 py-1.5 min-w-[110px]">
                                          <NetDisplayCell value={nett} currency={currency} />
                                        </td>
                                      )}
                                      <td className="px-2 py-1.5 min-w-[110px]">
                                        <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {/* Meals & services */}
          {mealRows.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="meals"
                icon={<Utensils className="w-3.5 h-3.5" />}
                label="Meals & Services"
                count={mealRows.length}
                expanded={expanded.meals}
                onToggle={() => toggle('meals')}
              />
              {expanded.meals && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[420px]">
                    <thead>
                      <tr className="bg-slate-50 border-y border-slate-100">
                        <th className="text-left px-5 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Service</th>
                        <th className="px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Unit</th>
                        {!isSales && colHead(`Nett (${currency})`)}
                        {colHead('Selling', 'text-violet-600')}
                      </tr>
                    </thead>
                    <tbody>
                      {mealRows.map((m: any, idx: number) => {
                        const nett    = Number(m.nettRate ?? 0);
                        const selling = calcAgentPrice(nett, markupPct);
                        return (
                          <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 ? 'bg-slate-50/30' : 'bg-white')}>
                            <td className="px-5 py-2.5">
                              <span className="font-medium text-slate-800">{m.name}</span>
                              {m.mandatory && (
                                <span className="ml-2 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 uppercase tracking-wider">
                                  Mandatory
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center text-slate-500">{m.unit || '—'}</td>
                            {!isSales && <td className="px-2 py-1.5 min-w-[110px]"><NetDisplayCell value={nett} currency={currency} /></td>}
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Transport — new transportVendorRates table */}
          {isTransport && transportVendorRates && transportVendorRates.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="transport"
                icon={<Truck className="w-3.5 h-3.5" />}
                label="Transport Pricing"
                count={transportVendorRates.length}
                expanded={expanded.transport}
                onToggle={() => toggle('transport')}
              />
              {expanded.transport && (
                <AgentTransportRatesTable
                  rates={transportVendorRates}
                  markupPct={markupPct}
                  linkedServiceVendor={linkedServiceVendor}
                />
              )}
            </div>
          )}

          {/* Transport — legacy grid fallback */}
          {isTransport && (!transportVendorRates || transportVendorRates.length === 0) && Object.keys(transportGrid).length > 0 && (
            <div>
              <SectionHeader
                sectionKey="transport"
                icon={<Truck className="w-3.5 h-3.5" />}
                label="Vehicle & Routes"
                expanded={expanded.transport}
                onToggle={() => toggle('transport')}
              />
              {expanded.transport && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-separate border-spacing-0 min-w-[520px]">
                    <thead>
                      <tr>
                        <th className="text-left px-5 py-2 bg-slate-50 border-y border-slate-100 text-[10px] font-semibold tracking-widest text-slate-500 uppercase sticky left-0 z-10 w-36">Route</th>
                        {VEHICLE_TYPES.map(v => (
                          <th key={v.key} className="px-2 py-2 bg-slate-50 border-y border-slate-100 text-[10px] font-semibold tracking-widest text-slate-600 uppercase text-center min-w-[140px]">
                            <div>{v.label}</div>
                            <div className="font-normal text-slate-400 text-[9px] normal-case tracking-normal">{v.sub}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ROUTE_TYPES.map((route, rIdx) => (
                        <tr key={route.key}>
                          <td className={cn('px-5 py-2 bg-white border-b border-slate-100 font-medium text-xs text-slate-700 sticky left-0 z-10', rIdx === ROUTE_TYPES.length - 1 && 'border-b-0')}>
                            {route.label}
                          </td>
                          {VEHICLE_TYPES.map(vehicle => {
                            const rate    = transportGrid[route.key]?.[vehicle.key];
                            const nett    = rate?.nett ?? 0;
                            const selling = calcAgentPrice(nett, markupPct);
                            return (
                              <td key={vehicle.key} className={cn('px-2 py-2 bg-white border-b border-l border-slate-100', rIdx === ROUTE_TYPES.length - 1 && 'border-b-0')}>
                                {nett > 0
                                  ? <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                                  : <div className="text-center text-slate-200 text-sm py-1">—</div>
                                }
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Airline sector fares */}
          {isAirline && sectors.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="airline"
                icon={<Package className="w-3.5 h-3.5" />}
                label="Sector Fares"
                expanded={expanded.airline}
                onToggle={() => toggle('airline')}
              />
              {expanded.airline && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[560px]">
                    <thead>
                      <tr className="bg-slate-50 border-y border-slate-100">
                        <th className="text-left px-5 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase w-16">From</th>
                        <th className="text-left px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase w-16">To</th>
                        {!isSales && colHead(`Economy Nett (${currency})`)}
                        {colHead('Economy Selling', 'text-violet-600')}
                        {!isSales && colHead(`Business Nett (${currency})`)}
                        {colHead('Business Selling', 'text-violet-600')}
                      </tr>
                    </thead>
                    <tbody>
                      {sectors.map((s: any, idx: number) => {
                        const eNett    = Number(s.economyNett  ?? 0);
                        const bNett    = Number(s.businessNett ?? 0);
                        const eSelling = calcAgentPrice(eNett, markupPct);
                        const bSelling = calcAgentPrice(bNett, markupPct);
                        return (
                          <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 ? 'bg-slate-50/30' : 'bg-white')}>
                            <td className="px-5 py-2 font-semibold font-mono text-slate-800">{s.from}</td>
                            <td className="px-3 py-2 font-semibold font-mono text-slate-800">{s.to}</td>
                            {!isSales && <td className="px-2 py-1.5 min-w-[110px]"><NetDisplayCell value={eNett} currency={currency} /></td>}
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={eNett} selling={eSelling} currency={currency} toUsd={toUsd} />
                            </td>
                            {!isSales && <td className="px-2 py-1.5 min-w-[110px]"><NetDisplayCell value={bNett} currency={currency} /></td>}
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={bNett} selling={bSelling} currency={currency} toUsd={toUsd} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Additional Products */}
          {services.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="products"
                icon={<Tag className="w-3.5 h-3.5" />}
                label="Additional Products"
                count={services.length}
                expanded={expanded.products}
                onToggle={() => toggle('products')}
              />
              {expanded.products && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[420px]">
                    <thead>
                      <tr className="bg-slate-50 border-y border-slate-100">
                        <th className="text-left px-5 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Product</th>
                        <th className="px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Unit</th>
                        {!isSales && colHead(`Nett (${currency})`)}
                        {colHead('Selling', 'text-violet-600')}
                      </tr>
                    </thead>
                    <tbody>
                      {services.map((p: any, idx: number) => {
                        const nett    = Number(p.fitRate ?? p.nettRate ?? 0);
                        const selling = calcAgentPrice(nett, markupPct);
                        return (
                          <tr key={idx} className={cn('border-b border-slate-50 last:border-0', idx % 2 ? 'bg-slate-50/30' : 'bg-white')}>
                            <td className="px-5 py-2.5 font-medium text-slate-800">{p.name}</td>
                            <td className="px-3 py-2 text-center text-slate-500">{p.unit || '—'}</td>
                            {!isSales && <td className="px-2 py-1.5 min-w-[110px]"><NetDisplayCell value={nett} currency={currency} /></td>}
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Packages */}
          {packages.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="packages"
                icon={<Package className="w-3.5 h-3.5" />}
                label="Packages"
                count={packages.length}
                expanded={expanded.packages}
                onToggle={() => toggle('packages')}
              />
              {expanded.packages && packages.map((pkg: any, pIdx: number) => {
                const pricingRows: any[] = Array.isArray(pkg.pricing) ? pkg.pricing : [];
                if (pricingRows.length === 0) return null;
                return (
                  <div key={pIdx} className="border-t border-slate-100 first:border-t-0">
                    <div className="flex items-center gap-2 px-5 py-2.5 bg-slate-50/40 border-b border-slate-50">
                      <Package className="w-3.5 h-3.5 text-slate-400" />
                      <span className="text-sm font-medium text-slate-800">{pkg.name}</span>
                      {pkg.duration && (
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                          {pkg.duration}
                        </span>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs min-w-[360px]">
                        <thead>
                          <tr className="bg-slate-50 border-y border-slate-100">
                            <th className="text-left px-5 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Basis</th>
                            {!isSales && colHead(`Nett (${currency})`)}
                            {colHead('Selling', 'text-violet-600')}
                          </tr>
                        </thead>
                        <tbody>
                          {pricingRows.map((row: any, rIdx: number) => {
                            const nett    = Number(row.nett ?? 0);
                            const selling = calcAgentPrice(nett, markupPct);
                            return (
                              <tr key={rIdx} className={cn('border-b border-slate-50 last:border-0', rIdx % 2 ? 'bg-slate-50/30' : 'bg-white')}>
                                <td className="px-5 py-2.5 font-medium text-slate-700">{row.label || '—'}</td>
                                {!isSales && <td className="px-2 py-1.5 min-w-[110px]"><NetDisplayCell value={nett} currency={currency} /></td>}
                                <td className="px-2 py-1.5 min-w-[110px]">
                                  <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Empty state */}
          {!isHotel && !isTransport && !isAirline && mealRows.length === 0 && services.length === 0 && packages.length === 0 && (
            <div className="px-5 py-10 text-center">
              <Package className="w-8 h-8 text-slate-200 mx-auto mb-2" />
              <p className="text-xs text-slate-400">No pricing data available for this vendor.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main AgentTab ─────────────────────────────────────────────────────────────
export function AgentTab({
  vendor, toUsd, currency, linkedServiceVendor,
}: {
  vendor: Vendor; toUsd: (v: number) => number | null; currency: string;
  linkedServiceVendor?: any | null;
}) {
  const isSales      = useIsSales();   // Sales dept: no nett / base price, no markup %
  const agentPricing = (vendor.agentPricing ?? []) as any[];
  const catName      = vendor.category?.name ?? '';

  // ── Activity Supplier ────────────────────────────────────────────────────────
  if (catName === 'Activity Supplier' || catName === 'Partner Inbound') {
    const rates = ((vendor as any).activityVendorRates ?? []) as any[];
    const activityPkgs = (((vendor as any).additionalProducts ?? []) as any[])
      .filter((p: any) => p.unit === '__package__' && Array.isArray(p.pricing) && p.pricing.length > 0);

    if (agentPricing.length === 0) {
      return (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Users className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-amber-800">No agent pricing configured</p>
            <p className="text-[11px] text-amber-600 mt-0.5">
              Add agents in the vendor edit form to see calculated selling prices here.
            </p>
          </div>
        </div>
      );
    }

    if (rates.length === 0 && activityPkgs.length === 0) {
      return (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Package className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-amber-800">No activity pricing yet</p>
            <p className="text-[11px] text-amber-600 mt-0.5">
              Add activities in the vendor edit form to see agent prices here.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        {agentPricing.map((agent: any, idx: number) => {
          const markupPct = Number(agent.markup ?? 0);
          const sym = getCurrSymbol(agent.currency || currency);
          return (
            <div key={idx} className="border border-stone-200 rounded-xl overflow-hidden bg-white">
              <div className="flex items-center justify-between px-4 py-2.5 bg-stone-50 border-b border-stone-100">
                <div className="flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-violet-500" />
                  <span className="text-sm font-semibold text-stone-800">{agent.agent || `Agent ${idx + 1}`}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-stone-400">{agent.currency || currency}</span>
                  {!isSales && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-200">
                      +{markupPct}% markup
                    </span>
                  )}
                </div>
              </div>
              {rates.length > 0 && (
              <div
                className="grid gap-0 px-4 py-2.5 bg-stone-50 border-b border-stone-100"
                style={{ gridTemplateColumns: isSales ? '1fr 130px' : '1fr 130px 130px' }}
              >
                <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Activity</span>
                {!isSales && <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Base Price</span>}
                <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Agent Price</span>
              </div>
              )}
              {rates.map((row: any, rIdx: number) => {
                const baseNpr = Number(row.baseRate ?? 0);
                const agentCurrency = (agent.currency || currency || '').toUpperCase();
                const useUsd = agentCurrency === 'USD';

                // Vendor's base price is always in NPR (vendor currency) — shown as-is.
                // If the agent is priced in USD, convert NPR → USD before applying markup.
                const baseForCalc = useUsd ? (toUsd(baseNpr) ?? 0) : baseNpr;
                const agentPrice  = calcAgentPrice(baseForCalc, markupPct);
                const agentSym    = useUsd ? '$' : sym;

                return (
                  <div
                    key={row._key ?? rIdx}
                    className={cn(
                      'grid gap-0 px-4 py-2.5 items-center',
                      rIdx < rates.length - 1 && 'border-b border-stone-100',
                      rIdx % 2 === 1 && 'bg-stone-50/40',
                    )}
                    style={{ gridTemplateColumns: isSales ? '1fr 130px' : '1fr 130px 130px' }}
                  >
                    <span className="text-sm font-medium text-stone-800 truncate pr-4">{row.name}</span>
                    {!isSales && (
                      <div className="flex items-center justify-end">
                        <span className="text-xs font-semibold text-stone-500 tabular-nums">
                          NPR {baseNpr.toLocaleString()}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-end">
                      <div className="flex items-center gap-1 px-2.5 py-1.5 bg-violet-50 border border-violet-200 rounded-lg">
                        <span className="text-sm font-bold text-violet-700 tabular-nums">
                          {agentSym}{agentPrice.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Packages — same agent-price logic as activities (base → optional USD → markup) */}
              {activityPkgs.map((pkg: any, pIdx: number) => {
                const agentCurrency = (agent.currency || currency || '').toUpperCase();
                const useUsd = agentCurrency === 'USD';
                const agentSym = useUsd ? '$' : sym;
                return (
                  <div key={`pkg-${pIdx}`} className="border-t border-stone-100">
                    <div className="flex items-center gap-2 px-4 py-2 bg-stone-50/60 border-b border-stone-100">
                      <Package className="w-3.5 h-3.5 text-stone-400" />
                      <span className="text-xs font-semibold text-stone-700">{pkg.name}</span>
                      {pkg.duration && (
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                          {pkg.duration}
                        </span>
                      )}
                    </div>
                    {pkg.pricing.map((row: any, rIdx: number) => {
                      const baseNpr = Number(row.nett ?? 0);
                      const baseForCalc = useUsd ? (toUsd(baseNpr) ?? 0) : baseNpr;
                      const agentPrice = calcAgentPrice(baseForCalc, markupPct);
                      return (
                        <div
                          key={rIdx}
                          className={cn(
                            'grid gap-0 px-4 py-2.5 items-center',
                            rIdx < pkg.pricing.length - 1 && 'border-b border-stone-100',
                          )}
                          style={{ gridTemplateColumns: isSales ? '1fr 130px' : '1fr 130px 130px' }}
                        >
                          <span className="text-sm text-stone-700 truncate pr-4">{row.label || '—'}</span>
                          {!isSales && (
                            <div className="flex items-center justify-end">
                              <span className="text-xs font-semibold text-stone-500 tabular-nums">
                                NPR {baseNpr.toLocaleString()}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-end">
                            <div className="flex items-center gap-1 px-2.5 py-1.5 bg-violet-50 border border-violet-200 rounded-lg">
                              <span className="text-sm font-bold text-violet-700 tabular-nums">
                                {agentSym}{agentPrice.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    );
  }

  const isHotel      = catName === 'Hotel / Lodge';
  const isTransport  = catName === 'Transport';
  const isAirline    = catName === 'Airline';

  const rooms    = (vendor.roomTypeRates       ?? []) as any[];
  const meals    = (vendor.mealExtraServices   ?? []) as any[];
  const mealRows = meals.filter((m: any) => !m.routeType && !m.vehicleType && !m.sectorType);
  const extra    = ((vendor as any).additionalProducts ?? []) as any[];
  const packages = extra.filter((p: any) => p.unit === '__package__');
  const services = extra.filter((p: any) => p.unit !== '__package__');

  // Transport rates
  const rawTransportVendorRates: any[] = isTransport
    ? (((vendor as any).transportVendorRates ?? []).length > 0
        ? (vendor as any).transportVendorRates
        : (linkedServiceVendor?.transportVendorRates ?? []))
    : [];

  const transportGrid = isTransport && rawTransportVendorRates.length === 0 ? (() => {
    const grid: Record<string, Record<string, { nett: number }>> = {};
    for (const row of meals) {
      if (!row.name) continue;
      const [routeRaw, vehicleRaw] = row.name.split('/').map((s: string) => s.trim());
      const routeKey   = ROUTE_TYPES.find(r => routeRaw?.toLowerCase().includes(r.label.toLowerCase()))?.key;
      const vehicleKey = VEHICLE_TYPES.find(v => vehicleRaw?.toLowerCase().includes(v.label.toLowerCase()))?.key;
      if (!routeKey || !vehicleKey) continue;
      if (!grid[routeKey]) grid[routeKey] = {};
      grid[routeKey][vehicleKey] = { nett: Number(row.nettRate ?? 0) };
    }
    return grid;
  })() : {};

  // Airline sectors
  const sectorMap: Record<string, any> = {};
  if (isAirline) {
    for (const row of meals) {
      const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
      if (!match) continue;
      const [, from, to, cls] = match;
      const key = `${from}-${to}`;
      if (!sectorMap[key]) sectorMap[key] = { from, to, economyNett: 0, businessNett: 0 };
      if (cls.toLowerCase() === 'economy') sectorMap[key].economyNett  = Number(row.nettRate ?? 0);
      else                                 sectorMap[key].businessNett = Number(row.nettRate ?? 0);
    }
  }
  const sectors = Object.values(sectorMap);

  if (agentPricing.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Users className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-amber-800">No agent pricing configured</p>
            <p className="text-[11px] text-amber-600 mt-0.5">
              Add agent-specific markup rules in the vendor edit form to see calculated selling prices here.
            </p>
          </div>
        </div>
        <AgentPriceTable
          vendor={vendor} markupPct={0} agentName="Base (No Agent)"
          toUsd={toUsd} currency={currency}
          rooms={rooms} mealRows={mealRows} packages={packages}
          services={services} transportGrid={transportGrid}
          transportVendorRates={rawTransportVendorRates}
          sectors={sectors}
          isHotel={isHotel} isTransport={isTransport} isAirline={isAirline}
          linkedServiceVendor={linkedServiceVendor}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!isSales && (
        <div className="flex flex-wrap items-center gap-4 px-4 py-3 bg-white border border-slate-200 rounded-xl">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded bg-violet-200 border border-violet-300" />
            <span className="text-[11px] font-medium text-violet-600">Selling = Nett × (1 + Markup%)</span>
          </div>
        </div>
      )}

      {agentPricing.map((agent: any, idx: number) => (
        <AgentPriceTable
          key={idx}
          vendor={vendor}
          markupPct={Number(agent.markup ?? 0)}
          agentName={agent.agent || `Agent ${idx + 1}`}
          agentCurrency={agent.currency}
          toUsd={toUsd}
          currency={currency}
          rooms={rooms} mealRows={mealRows} packages={packages}
          services={services} transportGrid={transportGrid}
          transportVendorRates={rawTransportVendorRates}
          sectors={sectors}
          isHotel={isHotel} isTransport={isTransport} isAirline={isAirline}
          linkedServiceVendor={linkedServiceVendor}
        />
      ))}
    </div>
  );
}