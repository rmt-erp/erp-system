'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import {
  Edit3, Trash2, AlertCircle, Check, Ban, Users,
  Phone, Mail, MapPin, Calendar, BadgePercent,
  ShieldCheck, BedDouble, Utensils, Tag, Layers,
  FileText, CreditCard, Truck, Package,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi, inventoryApi, type PartnerGroupDetail } from '@/lib/api/vendorApi';
import type { Vendor } from '../../../types/vendor';
import { fmtUSD } from '@/lib/utils/currency';

// ── Helpers ───────────────────────────────────────────────────────────────────
function calcFIT(nett: number, fitMargin: number): number {
  if (!nett || !fitMargin) return nett;
  return Math.ceil(nett * (1 + fitMargin / 100));
}
function calcGIT(nett: number, gitMargin: number): number {
  if (!nett || !gitMargin) return nett;
  return Math.ceil(nett * (1 + gitMargin / 100));
}

function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

const STATUS_STYLES: Record<string, { bar: string; badge: string }> = {
  active:   { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  inactive: { bar: 'bg-stone-400',   badge: 'bg-stone-100 text-stone-500 border-stone-200' },
  pending:  { bar: 'bg-amber-400',   badge: 'bg-amber-50 text-amber-700 border-amber-200' },
};

const CATEGORY_EMOJI: Record<string, string> = {
  'Hotel / Lodge': '🏨', 'Transport': '🚐', 'Airline': '✈️',
  'Guide / Staff': '🧭', 'DMC / Receptive': '🌐', 'Activity': '🎯', 'Miscellaneous': '📦',
};

const TIER_COLS = ['Single', 'Double', 'Extra Bed'] as const;

// ── Transport grid constants (must match AddVendorPage) ───────────────────────
const VEHICLE_TYPES = [
  { key: 'car',     label: 'Car',     sub: '1–3 Pax'   },
  { key: 'van',     label: 'Van',     sub: '4–7 Pax'   },
  { key: 'hiace',   label: 'Hi-Ace',  sub: '7–12 Pax'  },
  { key: 'coaster', label: 'Coaster', sub: '14–20 Pax' },
  { key: 'bus',     label: 'Bus',     sub: '28+ Pax'   },
] as const;

const ROUTE_TYPES = [
  { key: 'city_transfer',    label: 'City Transfer'    },
  { key: 'airport_transfer', label: 'Airport Transfer' },
  { key: 'day_excursion',    label: 'Day Excursion'    },
  { key: 'multi_day',        label: 'Multi-Day'        },
] as const;

// ── Primitives ────────────────────────────────────────────────────────────────
function Pill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md border', className)}>
      {children}
    </span>
  );
}

function KV({ label, value, mono = false, span2 = false }: {
  label: string; value?: React.ReactNode; mono?: boolean; span2?: boolean;
}) {
  return (
    <div className={cn('space-y-1', span2 && 'col-span-2')}>
      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">{label}</p>
      <p className={cn('text-sm text-stone-800 leading-snug', mono && 'font-mono')}>
        {value ?? <span className="text-stone-300">—</span>}
      </p>
    </div>
  );
}

function RateCell({ value, color, usdRate }: {
  value: number | null | undefined;
  color: 'amber' | 'blue' | 'stone';
  usdRate?: number | null;
}) {
  const s = {
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    blue:  'bg-blue-50 text-blue-700 border-blue-200',
    stone: 'bg-stone-50 text-stone-400 border-stone-100',
  };
  const usd = (color !== 'stone' && value && usdRate) ? fmtUSD(value, usdRate) : null;
  return (
    <div className={cn('rounded-lg px-2 py-1.5 text-xs font-semibold text-center border tabular-nums', s[color])}>
      {value ? value.toLocaleString() : '—'}
      {usd && (
        <div className="text-[10px] font-medium opacity-60 mt-0.5 whitespace-nowrap">{usd}</div>
      )}
    </div>
  );
}

function SectionCard({ title, icon, children, badge }: {
  title: string; icon: React.ReactNode; children: React.ReactNode; badge?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2.5 px-4 py-3 bg-stone-50/80 border-b border-stone-200">
        <span className="text-stone-400">{icon}</span>
        <span className="text-xs font-semibold text-stone-600 uppercase tracking-wide flex-1">{title}</span>
        {badge}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 border-2 border-dashed border-stone-200 rounded-xl">
      <div className="text-stone-200 mb-2">{icon}</div>
      <p className="text-xs text-stone-400">{text}</p>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col h-full animate-pulse">
      <div className="h-[120px] bg-white border-b border-stone-200 shrink-0" />
      <div className="flex-1 p-5 space-y-4">
        {[80, 120, 200, 160].map((h, i) => (
          <div key={i} className="rounded-xl bg-stone-100" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}

// ── Tab configs by category ───────────────────────────────────────────────────
const HOTEL_TABS = [
  { id: 'rates',     label: 'Room Rates',       icon: BedDouble  },
  { id: 'meals',     label: 'Meals & Services', icon: Utensils   },
  { id: 'packages',  label: 'Packages',         icon: Package    },
  { id: 'financial', label: 'Financial',         icon: CreditCard },
  { id: 'policies',  label: 'Policies',          icon: ShieldCheck },
  { id: 'docs',      label: 'Documents',         icon: FileText   },
] as const;

const TRANSPORT_TABS = [
  { id: 'transport_rates', label: 'Vehicle & Routes',  icon: Truck      },
  { id: 'extras',          label: 'Additional Products', icon: Package    },
  { id: 'financial',       label: 'Financial',           icon: CreditCard },
  { id: 'policies',        label: 'Policies',            icon: ShieldCheck },
  { id: 'docs',            label: 'Documents',           icon: FileText   },
] as const;

const DEFAULT_TABS = [
  { id: 'meals',     label: 'Services',   icon: Utensils   },
  { id: 'financial', label: 'Financial',  icon: CreditCard },
  { id: 'policies',  label: 'Policies',   icon: ShieldCheck },
  { id: 'docs',      label: 'Documents',  icon: FileText   },
] as const;

const AIRLINE_TABS = [
  { id: 'airline_rates', label: 'Sector Fares',        icon: Package    },
  { id: 'extras',        label: 'Additional Products', icon: Package    },
  { id: 'financial',     label: 'Financial',           icon: CreditCard },
  { id: 'policies',      label: 'Policies',            icon: ShieldCheck },
  { id: 'docs',          label: 'Documents',           icon: FileText   },
] as const;
type AirlineTabId = typeof AIRLINE_TABS[number]['id'];

type HotelTabId      = typeof HOTEL_TABS[number]['id'];
type TransportTabId  = typeof TRANSPORT_TABS[number]['id'];
type DefaultTabId    = typeof DEFAULT_TABS[number]['id'];
type AnyTabId        = HotelTabId | TransportTabId | DefaultTabId | AirlineTabId;

function USDHint({ nprAmount, usdRate }: { nprAmount: number | null | undefined; usdRate: number | null }) {
  if (!nprAmount || !usdRate) return null;
  const usd = nprAmount / usdRate;
  return (
    <span className="text-[10px] text-emerald-600 font-medium mt-0.5 block">
      ≈ $ {usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
    </span>
  );
}

function getTabsForCategory(categoryName: string) {
  if (categoryName === 'Hotel / Lodge') return HOTEL_TABS as readonly { id: AnyTabId; label: string; icon: any }[];
  if (categoryName === 'Transport')     return TRANSPORT_TABS as readonly { id: AnyTabId; label: string; icon: any }[];
  if (categoryName === 'Airline')       return AIRLINE_TABS as readonly { id: AnyTabId; label: string; icon: any }[];
  return DEFAULT_TABS as readonly { id: AnyTabId; label: string; icon: any }[];
}

// ── Parse transport grid from flat mealExtraServices ─────────────────────────
/** Rebuild vehicleRates[routeKey][vehicleKey] = {nett,fit,git} from stored flat rows */
function parseTransportGrid(
  mealExtraServices: any[]
): Record<string, Record<string, { nett: number; fit: number; git: number }>> {
  const grid: Record<string, Record<string, { nett: number; fit: number; git: number }>> = {};

  for (const row of (mealExtraServices ?? [])) {
    if (!row.name) continue;

    // Split: "City Transfer / Car (1–3 Pax)"
    const [routeRaw, vehicleRaw] = row.name.split('/').map((s: string) => s.trim());

    if (!routeRaw || !vehicleRaw) continue;

    // Match with your constants
    const routeKey = ROUTE_TYPES.find(r =>
      routeRaw.toLowerCase().includes(r.label.toLowerCase())
    )?.key;

    const vehicleKey = VEHICLE_TYPES.find(v =>
      vehicleRaw.toLowerCase().includes(v.label.toLowerCase())
    )?.key;

    if (!routeKey || !vehicleKey) continue;

    if (!grid[routeKey]) grid[routeKey] = {};

    grid[routeKey][vehicleKey] = {
      nett: Number(row.nettRate ?? 0),
      fit:  Number(row.fitRate  ?? 0),
      git:  Number(row.gitRate  ?? 0),
    };
  }

  return grid;
}

/** Check if the mealExtraServices contain transport-style rows */
function isTransportData(mealExtraServices: any[]): boolean {
  return (mealExtraServices ?? []).some(r => r.routeType || r.vehicleType);
}

// ── Tab: Room Rates (Hotel) ───────────────────────────────────────────────────
function RoomRatesTab({ vendor, fitMargin, gitMargin, roomTypes, usdRate }: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  roomTypes: { name: string; sortOrder: number }[]; usdRate: number | null;
}) {
  const rooms = vendor.roomTypeRates ?? [];
  if (rooms.length === 0) return <Empty icon={<BedDouble className="w-8 h-8" />} text="No room types or rates configured." />;

  function fmtUSD(nprAmount: number): string | null {
    if (!nprAmount || !usdRate || usdRate <= 0) return null;
    const usd = nprAmount / usdRate;
    return `$ ${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  return (
    <div className="space-y-4">
      {(fitMargin > 0 || gitMargin > 0) && (
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-stone-400 font-medium">Margins from partner group:</span>
          <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">FIT {fitMargin}%</span>
          <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">GIT {gitMargin}%</span>
        </div>
      )}
      {rooms.map((room: any, rIdx: number) => {
        const seasons = Array.isArray(room.seasons) && room.seasons.length > 0
          ? room.seasons
          : [{ name: 'Default', dateFrom: '', dateTo: '', nettPayable: room.nettPayable ?? {}, fit: room.fit ?? {}, git: room.git ?? {} }];
        return (
          <div key={rIdx} className="border border-stone-200 rounded-xl overflow-hidden">
            {/* Room header */}
            <div className="flex items-center gap-2.5 px-4 py-3 bg-stone-50 border-b border-stone-200">
              <span className="text-base">🛏️</span>
              <span className="text-sm font-semibold text-stone-800 flex-1">
                {room.roomTypeName || `Room ${rIdx + 1}`}
              </span>
              <span className="text-[11px] text-stone-500">
                {seasons.length} season{seasons.length !== 1 ? 's' : ''}
              </span>
            </div>

            {/* Description */}
            {room.description && (
              <div className="px-4 py-3 bg-white border-b border-stone-100">
                <p className="text-xs text-stone-600 leading-relaxed whitespace-pre-line">{room.description}</p>
              </div>
            )}

            {/* Seasons */}
            {seasons.map((season: any, sIdx: number) => {
              const nett = season.nettPayable ?? {};
              const fit  = season.fit  ?? {};
              const git  = season.git  ?? {};
              const hasData = Object.keys(nett).some(t => Number(nett[t]) > 0);

              const sortedTiers = Object.keys(nett).sort((a, b) => {
                const ai = roomTypes.findIndex(rt => rt.name.toLowerCase() === a.toLowerCase());
                const bi = roomTypes.findIndex(rt => rt.name.toLowerCase() === b.toLowerCase());
                const as_ = ai === -1 ? 9999 : roomTypes[ai].sortOrder;
                const bs_ = bi === -1 ? 9999 : roomTypes[bi].sortOrder;
                return as_ !== bs_ ? as_ - bs_ : a.localeCompare(b);
              });

              return (
                <div key={sIdx} className={cn('bg-white', sIdx < seasons.length - 1 && 'border-b border-stone-100')}>
                  {/* Season header */}
                  {(seasons.length > 1 || season.name !== 'Default') && (
                    <div className="flex items-center gap-2 px-4 py-2 border-b border-stone-50">
                      <Calendar className="w-3 h-3 text-stone-400" />
                      <span className="text-[11px] font-semibold text-stone-600">{season.name}</span>
                      {(season.dateFrom || season.dateTo) && (
                        <span className="ml-auto text-[10px] text-stone-400">
                          {fmtDate(season.dateFrom)} → {fmtDate(season.dateTo)}
                        </span>
                      )}
                    </div>
                  )}

                  {!hasData ? (
                    <p className="text-center text-[11px] text-stone-300 py-3 italic">No rates entered</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-stone-50">
                          <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Tier</th>
                          <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Net Payable</th>
                          <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                          <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedTiers.length > 0
                          ? sortedTiers.map((tier, tIdx) => {
                              const nv = Number(nett[tier] ?? 0);
                              const fv = Number(fit[tier]  ?? 0) || (nv ? calcFIT(nv, fitMargin) : 0);
                              const gv = Number(git[tier]  ?? 0) || (nv ? calcGIT(nv, gitMargin) : 0);
                              const usdDisplay = fmtUSD(fv);
                              return (
                                <tr key={tier} className={cn('border-b border-stone-50 last:border-0', tIdx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                                  <td className="px-4 py-2 font-semibold text-stone-700">{tier}</td>
                                  <td className="px-2 py-1.5"><RateCell value={nv || null} color="stone" /></td>
                                  <td className="px-2 py-1.5"><RateCell value={fv || null} color={fv ? 'amber' : 'stone'} usdRate={usdRate} /></td>
                                  <td className="px-2 py-1.5"><RateCell value={gv || null} color={gv ? 'blue' : 'stone'} usdRate={usdRate} /></td>
                                </tr>
                              );
                            })
                          : (
                            <tr>
                              <td colSpan={4} className="text-center py-3 text-xs text-stone-300 italic">
                                No rates entered
                              </td>
                            </tr>
                          )
                        }
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}

      {/* Supplements row */}
      {(vendor.singleSupplementPct || vendor.extraBedRate || vendor.focEveryNRooms) && (
        <div className="flex flex-wrap gap-3">
          {vendor.singleSupplementPct != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-stone-50 rounded-lg border border-stone-200 text-xs">
              <span className="text-stone-500">Single Supplement</span>
              <span className="font-bold text-stone-700">{vendor.singleSupplementPct}%</span>
            </div>
          )}
          {vendor.extraBedRate != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-stone-50 rounded-lg border border-stone-200 text-xs">
              <span className="text-stone-500">Extra Bed</span>
              <span className="font-bold text-stone-700">{Number(vendor.extraBedRate).toLocaleString()} {vendor.currency}</span>
            </div>
          )}
          {vendor.focEveryNRooms != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 rounded-lg border border-emerald-200 text-xs text-emerald-700">
              FOC every <strong>{vendor.focEveryNRooms}</strong> rooms
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Tab: Vehicle & Route Rates (Transport) ────────────────────────────────────
function TransportRatesTab({ vendor, fitMargin, gitMargin }: { vendor: Vendor; fitMargin: number; gitMargin: number }) {
  const meals = (vendor.mealExtraServices ?? []) as any[];
  const grid = parseTransportGrid(meals);

  const hasAnyRate = ROUTE_TYPES.some(r => VEHICLE_TYPES.some(v => (grid[r.key]?.[v.key]?.nett ?? 0) > 0));

  if (!hasAnyRate) {
    return <Empty icon={<Truck className="w-8 h-8" />} text="No vehicle or route rates configured." />;
  }

  return (
    <div className="space-y-4">
      {/* Margin banner */}
      {(fitMargin > 0 || gitMargin > 0) && (
        <div className="flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-100 rounded-xl">
          <span className="text-xs text-emerald-700 font-medium">Margins from partner group:</span>
          <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">FIT {fitMargin}%</span>
          <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">GIT {gitMargin}%</span>
        </div>
      )}

      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-stone-50 border-b border-stone-200">
          <Truck className="w-3.5 h-3.5 text-stone-400" />
          <span className="text-xs font-semibold text-stone-600 uppercase tracking-wide">Route × Vehicle Rate Grid</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="text-left px-4 py-3 bg-stone-50/80 border-b border-stone-200 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-36 sticky left-0">
                  Route Type
                </th>
                {VEHICLE_TYPES.map(v => (
                  <th key={v.key} className="text-center px-3 py-3 bg-stone-50/80 border-b border-stone-200 text-[10px] font-bold tracking-widest text-stone-600 uppercase min-w-[110px]">
                    <div>{v.label}</div>
                    <div className="font-normal text-stone-400 normal-case tracking-normal text-[9px]">{v.sub}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROUTE_TYPES.map((route, rIdx) => {
                const isLast = rIdx === ROUTE_TYPES.length - 1;
                return (
                  <tr key={route.key}>
                    <td className={cn(
                      'px-4 py-3 bg-white border-b border-stone-100 font-semibold text-xs text-stone-700 sticky left-0',
                      isLast && 'border-b-0',
                    )}>
                      {route.label}
                    </td>
                    {VEHICLE_TYPES.map((vehicle, vIdx) => {
                      const rate = grid[route.key]?.[vehicle.key];
                      const nett = rate?.nett ?? 0;
                      const fit  = rate?.fit  || (nett ? calcFIT(nett, fitMargin) : 0);
                      const git  = rate?.git  || (nett ? calcGIT(nett, gitMargin) : 0);
                      const isLastV = vIdx === VEHICLE_TYPES.length - 1;
                      return (
                        <td key={vehicle.key} className={cn(
                          'px-2 py-2 bg-white border-b border-l border-stone-100',
                          isLast && 'border-b-0',
                          isLastV && 'border-r-0',
                        )}>
                          {nett > 0 ? (
                            <div className="space-y-1 min-w-[90px]">
                              {/* Nett */}
                              <div className="bg-stone-50 border border-stone-200 rounded-md px-2 py-1 text-center">
                                <div className="text-[9px] text-stone-400 uppercase tracking-wider font-bold">Net</div>
                                <div className="text-xs font-semibold text-stone-700 tabular-nums">{nett.toLocaleString()}</div>
                              </div>
                              {/* FIT */}
                              <div className="bg-amber-50 border border-amber-200 rounded-md px-2 py-1 text-center">
                                <div className="text-[9px] text-amber-500 uppercase tracking-wider font-bold">FIT</div>
                                <div className="text-xs font-semibold text-amber-700 tabular-nums">{fit.toLocaleString()}</div>
                              </div>
                              {/* GIT */}
                              <div className="bg-blue-50 border border-blue-200 rounded-md px-2 py-1 text-center">
                                <div className="text-[9px] text-blue-500 uppercase tracking-wider font-bold">GIT</div>
                                <div className="text-xs font-semibold text-blue-700 tabular-nums">{git.toLocaleString()}</div>
                              </div>
                            </div>
                          ) : (
                            <div className="text-center text-stone-200 text-lg py-1">—</div>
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
      </div>
    </div>
  );
}

// ── Tab: Additional Products (Transport extras) ───────────────────────────────
function TransportExtrasTab({ vendor }: { vendor: Vendor }) {
  const extra = (vendor.additionalProducts ?? []) as any[];
  if (extra.length === 0)
    return <Empty icon={<Package className="w-8 h-8" />} text="No additional products or services configured." />;

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
        <Package className="w-3.5 h-3.5 text-stone-400" />
        <span className="text-xs font-semibold text-stone-600 uppercase tracking-wide">Additional Products & Services</span>
        <span className="ml-auto text-[10px] bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-500">{extra.length}</span>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-stone-100 bg-white">
            <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Product</th>
            <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase text-center">Unit</th>
            <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase text-center">Currency</th>
            <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT Rate</th>
            <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT Rate</th>
          </tr>
        </thead>
        <tbody>
          {extra.map((p: any, idx: number) => (
            <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
              <td className="px-4 py-2.5 font-medium text-stone-800">{p.name}</td>
              <td className="px-3 py-2 text-center text-stone-500">{p.unit || '—'}</td>
              <td className="px-3 py-2 text-center">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-stone-100 border border-stone-200 text-stone-600">{p.currency || 'NPR'}</span>
              </td>
              <td className="px-2 py-1.5"><RateCell value={Number(p.fitRate) || null} color="amber" /></td>
              <td className="px-2 py-1.5"><RateCell value={Number(p.gitRate) || null} color="blue" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Tab: Meals & Services (Hotel / Generic) ───────────────────────────────────
function MealsTab({ vendor, fitMargin, gitMargin, usdRate }: {
  vendor: Vendor; fitMargin: number; gitMargin: number; usdRate: number | null;
}) {
  const meals = (vendor.mealExtraServices ?? []) as any[];
  const extra = ((vendor.additionalProducts ?? []) as any[]).filter((p: any) => p.unit !== '__package__');
  const mealRows = meals.filter(m => !m.routeType && !m.vehicleType);

  if (mealRows.length === 0 && extra.length === 0)
    return <Empty icon={<Utensils className="w-8 h-8" />} text="No meals or services configured." />;

  function fmtUSD(nprAmount: number): string | null {
    if (!nprAmount || !usdRate || usdRate <= 0) return null;
    const usd = nprAmount / usdRate;
    return `$ ${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  return (
    <div className="space-y-4">
      {mealRows.length > 0 && (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
            <Utensils className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-semibold text-stone-600 uppercase tracking-wide">Meals & Services</span>
            <span className="ml-auto text-[10px] bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-500">{mealRows.length}</span>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-stone-100 bg-white">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Service</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase text-center">Unit</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Net</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase text-center">Mand.</th>
              </tr>
            </thead>
            <tbody>
              {mealRows.map((m: any, idx: number) => {
                const nv = Number(m.nettRate ?? 0);
                const fv = Number(m.fitRate  ?? 0) || (nv ? calcFIT(nv, fitMargin) : 0);
                const gv = Number(m.gitRate  ?? 0) || (nv ? calcGIT(nv, gitMargin) : 0);
                const usdDisplay = fmtUSD(fv);
                return (
                  <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{m.emoji ?? '🍴'}</span>
                        <span className="font-medium text-stone-800">{m.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center text-stone-500">{m.unit || '—'}</td>
                    <td className="px-2 py-1.5"><RateCell value={nv || null} color="stone" /></td>
                    <td className="px-2 py-1.5"><RateCell value={fv || null} color={fv ? 'amber' : 'stone'} usdRate={usdRate} /></td>
                    <td className="px-2 py-1.5"><RateCell value={gv || null} color={gv ? 'blue' : 'stone'} usdRate={usdRate} /></td>
                    <td className="px-3 py-2 text-center">
                      {m.mandatory
                        ? <span className="w-5 h-5 rounded-full bg-emerald-100 inline-flex items-center justify-center"><Check className="w-3 h-3 text-emerald-600" /></span>
                        : <span className="text-stone-200">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {extra.length > 0 && (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
            <Tag className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-semibold text-stone-600 uppercase tracking-wide">Additional Products</span>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-stone-100 bg-white">
                <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Product</th>
                <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-stone-400 uppercase text-center">Unit</th>
                <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT Rate</th>
                <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT Rate</th>
                {usdRate && <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-emerald-600 uppercase text-center">USD ≈</th>}
              </tr>
            </thead>
            <tbody>
              {extra.map((p: any, idx: number) => {
                const fv = Number(p.fitRate) || 0;
                const usdDisplay = fmtUSD(fv);
                return (
                  <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                    <td className="px-4 py-2.5 font-medium text-stone-800">{p.name}</td>
                    <td className="px-3 py-2 text-center text-stone-500">{p.unit || '—'}</td>
                    <td className="px-2 py-1.5"><RateCell value={fv || null} color="amber" /></td>
                    <td className="px-2 py-1.5"><RateCell value={Number(p.gitRate) || null} color="blue" /></td>
                    {usdRate && (
                      <td className="px-2 py-1.5">
                        <div className={cn('rounded-lg px-2 py-1.5 text-xs font-semibold text-center border tabular-nums',
                          usdDisplay ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-stone-50 text-stone-400 border-stone-100')}>
                          {usdDisplay ?? '—'}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PackagesTab({ vendor, fitMargin, gitMargin, usdRate }: {
  vendor: Vendor; fitMargin: number; gitMargin: number; usdRate: number | null;
}) {
  const pkgs = ((vendor as any).additionalProducts ?? []).filter((p: any) => p.unit === '__package__');

  if (pkgs.length === 0)
    return <Empty icon={<Package className="w-8 h-8" />} text="No packages configured." />;

  function fmtUSD(nprAmount: number): string | null {
    if (!nprAmount || !usdRate || usdRate <= 0) return null;
    const usd = nprAmount / usdRate;
    return `$ ${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  return (
    <div className="space-y-5">
      {pkgs.map((pkg: any, pIdx: number) => (
        <div key={pIdx} className="border border-stone-200 rounded-xl overflow-hidden bg-white">
          {/* Header */}
          <div className="flex items-center gap-2.5 px-5 py-3.5 bg-stone-50 border-b border-stone-200">
            <span className="text-xl">🗺️</span>
            <span className="text-sm font-semibold text-stone-800">{pkg.name}</span>
            {pkg.duration && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600">
                {pkg.duration}
              </span>
            )}
            <span className="ml-auto text-[10px] text-stone-400">{(pkg.days ?? []).length} days</span>
          </div>

          {/* Pricing grid */}
          {Array.isArray(pkg.pricing) && pkg.pricing.length > 0 && (
            <div className="px-5 py-4 border-b border-stone-100">
              <div className="border border-stone-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200">
                      <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Basis</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Net</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pkg.pricing.map((row: any, idx: number) => {
                      const nett = Number(row.nett ?? 0);
                      const fit  = Number(row.fit  ?? 0) || (nett ? calcFIT(nett, fitMargin) : 0);
                      const git  = Number(row.git  ?? 0) || (nett ? calcGIT(nett, gitMargin) : 0);
                      const usdDisplay = fmtUSD(fit);
                      return (
                        <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                          <td className="px-4 py-2.5 font-semibold text-stone-700">{row.label || '—'}</td>
                          <td className="px-2 py-1.5"><RateCell value={nett || null} color="stone" /></td>
                          <td className="px-2 py-1.5"><RateCell value={fit  || null} color={fit ? 'amber' : 'stone'} usdRate={usdRate} /></td>
                          <td className="px-2 py-1.5"><RateCell value={git  || null} color={git ? 'blue'  : 'stone'} usdRate={usdRate} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {Array.isArray(pkg.inclusions) && pkg.inclusions.length > 0 && (
            <div className="px-5 py-4 border-b border-stone-100">
              <p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-3">What's Included</p>
              <div className="flex flex-wrap gap-1.5">
                {pkg.inclusions.map((inc: string, idx: number) => (
                  <span key={idx} className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                    <Check className="w-3 h-3" />{inc}
                  </span>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(pkg.surcharges) && pkg.surcharges.length > 0 && (
            <div className="px-5 py-4 border-b border-stone-100">
              <p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-3">Surcharges & Supplements</p>
              <div className="border border-stone-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200">
                      <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Label</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Basis</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Net</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th>
                      {usdRate && <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">USD ≈</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pkg.surcharges.map((s: any, sIdx: number) => {
                      const fitVal = Number(s.fitRate) || 0;
                      const usdDisplay = fmtUSD(fitVal);
                      return (
                        <tr key={sIdx} className={cn('border-b border-stone-50 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                          <td className="px-4 py-2.5 font-semibold text-stone-700">{s.label || '—'}</td>
                          <td className="px-3 py-2.5">
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600">
                              {s.basis || 'Per Person'}
                            </span>
                          </td>
                          <td className="px-2 py-1.5">
                            <div className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-center border bg-stone-50 text-stone-500 border-stone-200 tabular-nums">
                              {s.nettRate ? Number(s.nettRate).toLocaleString() : '—'}
                            </div>
                          </td>
                          <td className="px-2 py-1.5">
                            <div className={cn('rounded-lg px-2.5 py-1.5 text-xs font-semibold text-center border tabular-nums',
                              s.fitRate ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-stone-50 text-stone-300 border-stone-100')}>
                              {s.fitRate ? Number(s.fitRate).toLocaleString() : '—'}
                            </div>
                          </td>
                          <td className="px-2 py-1.5">
                            <div className={cn('rounded-lg px-2.5 py-1.5 text-xs font-semibold text-center border tabular-nums',
                              s.gitRate ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-stone-50 text-stone-300 border-stone-100')}>
                              {s.gitRate ? Number(s.gitRate).toLocaleString() : '—'}
                            </div>
                          </td>
                          {usdRate && (
                            <td className="px-2 py-1.5">
                              <div className={cn('rounded-lg px-2.5 py-1.5 text-xs font-semibold text-center border tabular-nums',
                                usdDisplay ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-stone-50 text-stone-300 border-stone-100')}>
                                {usdDisplay ?? '—'}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Day-by-day itinerary — unchanged */}
          <div className="divide-y divide-stone-100">
            {(pkg.days ?? []).map((day: any, dIdx: number) => (
              <div key={dIdx} className="px-5 py-4">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                    {day.dayNumber}
                  </div>
                  <span className="text-sm font-semibold text-stone-800">{day.title || `Day ${day.dayNumber}`}</span>
                </div>
                <div className="ml-11 mb-2 border-b border-dashed border-stone-200" />
                <ul className="ml-11 space-y-1.5">
                  {(day.activities ?? []).filter(Boolean).map((act: string, aIdx: number) => (
                    <li key={aIdx} className="flex items-start gap-2 text-sm text-stone-600">
                      <span className="text-stone-400 font-bold mt-0.5 shrink-0">•</span>
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Tab: Financial ────────────────────────────────────────────────────────────
function FinancialTab({ vendor, group }: { vendor: Vendor; group: PartnerGroupDetail | null }) {
  const fitMargin  = Number(group?.fitMargin        ?? 0);
  const gitMargin  = Number(group?.gitMargin        ?? 0);
  const commMargin = Number(group?.commissionMargin ?? 0);

  return (
    <div className="space-y-4">
      {group && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'FIT Margin',  value: `${fitMargin}%`,  sub: 'Individual traveller', barCls: 'from-amber-50 border-amber-200 text-amber-700',   dot: 'bg-amber-400' },
            { label: 'GIT Margin',  value: `${gitMargin}%`,  sub: 'Group inclusive tour',  barCls: 'from-blue-50 border-blue-200 text-blue-700',     dot: 'bg-blue-400' },
            { label: 'Commission',  value: `${commMargin}%`, sub: group.name,               barCls: 'from-violet-50 border-violet-200 text-violet-700', dot: 'bg-violet-400' },
          ].map(c => (
            <div key={c.label} className={cn('rounded-xl border bg-gradient-to-br to-white px-4 py-3', c.barCls)}>
              <div className="flex items-center gap-1.5 mb-2">
                <div className={cn('w-1.5 h-1.5 rounded-full', c.dot)} />
                <p className="text-[10px] font-bold uppercase tracking-widest opacity-60">{c.label}</p>
              </div>
              <p className="text-2xl font-bold">{c.value}</p>
              <p className="text-[10px] opacity-50 mt-0.5 truncate">{c.sub}</p>
            </div>
          ))}
        </div>
      )}

      <SectionCard title="Tax & Registration" icon={<BadgePercent className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-3 gap-x-6 gap-y-4">
          <KV label="VAT / PAN Number" value={vendor.vatPan} mono />
          <KV label="Currency" value={vendor.currency} />
          <KV label="Internal Rating" value={
            vendor.internalRating
              ? <span className="text-amber-500 text-base leading-none">
                  {'★'.repeat(vendor.internalRating)}
                  <span className="text-stone-200">{'★'.repeat(5 - vendor.internalRating)}</span>
                </span>
              : undefined
          } />
        </div>
        {vendor.tdsApplicable && (
          <div className="mt-4 flex items-center gap-3 p-3 bg-amber-50 rounded-xl border border-amber-200">
            <div className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center shrink-0">
              <BadgePercent className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div>
              <p className="text-xs font-semibold text-amber-800">TDS Applicable</p>
              <p className="text-[11px] text-amber-600 mt-0.5">
                Effective rate: <strong>{vendor.tdsRateOverride ?? '(uses policy default)'}%</strong>
              </p>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Bank Details" icon={<CreditCard className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-3 gap-x-6 gap-y-4">
          <KV label="Bank Name" value={vendor.bankName} />
          <KV label="Account Number" value={vendor.accountNumber} mono />
          <KV label="Payment Terms" value={vendor.paymentTerms} />
        </div>
      </SectionCard>

      <SectionCard title="Contract" icon={<Calendar className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-3 gap-x-6 gap-y-4">
          <KV label="Start Date" value={fmtDate(vendor.contractStart)} />
          <KV label="End Date" value={fmtDate(vendor.contractEnd)} />
          <KV label="Duration" value={
            vendor.contractStart && vendor.contractEnd
              ? (() => {
                  const days = Math.round((new Date(vendor.contractEnd).getTime() - new Date(vendor.contractStart).getTime()) / 86400000);
                  return days > 0 ? `${days} days` : '—';
                })()
              : undefined
          } />
        </div>
      </SectionCard>

      {group && (
        <SectionCard title="Partner Group" icon={<Layers className="w-3.5 h-3.5" />}>
          <div className="flex items-center gap-4 p-4 bg-stone-50 rounded-xl border border-stone-200">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center text-white text-sm font-bold shadow-sm shrink-0"
              style={{ background: group.color ?? '#6b7280' }}>
              {group.code?.slice(0, 2) ?? group.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-stone-800">{group.name}</p>
              {group.description && <p className="text-xs text-stone-500 mt-0.5">{group.description}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              {[
                { l: 'FIT',  v: group.fitMargin,        c: 'bg-amber-50 text-amber-700 border-amber-200' },
                { l: 'GIT',  v: group.gitMargin,        c: 'bg-blue-50 text-blue-700 border-blue-200' },
              ].map(b => (
                <span key={b.l} className={cn('text-[10px] font-bold px-2.5 py-1 rounded-lg border', b.c)}>
                  {b.l} {b.v}%
                </span>
              ))}
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  );
}

// ── Tab: Policies ─────────────────────────────────────────────────────────────
function PoliciesTab({ vendor, fitMargin, gitMargin, usdRate }: {
  vendor: Vendor; fitMargin: number; gitMargin: number; usdRate: number | null;
}) {
  const children   = (vendor.childPricing       ?? []) as any[];
  const cancelPols = (vendor.cancellationPolicy ?? []) as any[];
  const agentP     = (vendor.agentPricing       ?? []) as any[];
  const currency   = vendor.currency ?? 'NPR';

  if (children.length === 0 && cancelPols.length === 0 && agentP.length === 0)
    return <Empty icon={<ShieldCheck className="w-8 h-8" />} text="No policies configured." />;

  return (
    <div className="space-y-4">
      {children.length > 0 && (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
            <Users className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-semibold text-stone-600 uppercase tracking-wide">Child Pricing</span>
            <span className="ml-auto text-[10px] bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-500">{children.length}</span>
          </div>
          <div className="divide-y divide-stone-100">
            {children.map((b: any, idx: number) => {
            const fitVal = Number(b.fitValue ?? b.fitPct ?? 0);
            const gitVal = Number(b.gitValue ?? b.gitPct ?? 0);
            const isFixed = b.chargeType === 'fixed';
            return (
              <div key={idx} className="px-4 py-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-base">👦</span>
                    <span className="text-sm font-semibold text-stone-800">{b.label || `Bracket ${idx + 1}`}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-stone-500 bg-stone-100 px-2 py-0.5 rounded-md border border-stone-200">
                      Age {b.ageFrom}–{b.ageTo}
                    </span>
                    {b.withExtraBed && <Pill className="bg-slate-100 text-slate-600 border-slate-200">Extra Bed</Pill>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-amber-50 rounded-xl border border-amber-200 px-4 py-3">
                    <p className="text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1.5">FIT Rate</p>
                    <p className="text-sm font-bold text-amber-700">
                      {fitVal ? (isFixed ? `${fitVal.toLocaleString()} ${currency}` : `${fitVal}% of adult FIT`) : '—'}
                    </p>
                    {isFixed && fitVal && usdRate && (
                      <p className="text-[10px] font-medium text-amber-500 mt-1 whitespace-nowrap">
                        ${(fitVal / usdRate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                    )}
                  </div>
                  <div className="bg-blue-50 rounded-xl border border-blue-200 px-4 py-3">
                    <p className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mb-1.5">GIT Rate</p>
                    <p className="text-sm font-bold text-blue-700">
                      {gitVal ? (isFixed ? `${gitVal.toLocaleString()} ${currency}` : `${gitVal}% of adult GIT`) : '—'}
                    </p>
                    {isFixed && gitVal && usdRate && (
                      <p className="text-[10px] font-medium text-blue-500 mt-1 whitespace-nowrap">
                        ${(gitVal / usdRate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* Cancellation Policy — unchanged, no USD needed */}
      {cancelPols.length > 0 && (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
            <Ban className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-semibold text-stone-600 uppercase tracking-wide">Cancellation Policy</span>
          </div>
          <div className="divide-y divide-stone-100">
            {cancelPols.map((t: any, idx: number) => {
              const charge = t.chargeValue ?? t.chargePct;
              const isPct  = t.chargeType === 'percent' || t.chargePct != null;
              return (
                <div key={idx} className="flex items-center gap-3 px-4 py-3.5">
                  <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
                    <Ban className="w-3.5 h-3.5 text-red-400" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-stone-700">
                      Cancel within <span className="text-red-600 font-bold">{t.daysBeforeArrival} days</span> of arrival →
                      charge <span className="text-red-600 font-bold">{charge}{isPct ? '%' : ` ${currency}`}</span>
                    </p>
                    {t.note && <p className="text-[11px] text-stone-400 mt-0.5">{t.note}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Agent Pricing — unchanged */}
      {agentP.length > 0 && (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 border-b border-stone-200">
            <Tag className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-semibold text-stone-600 uppercase tracking-wide">Agent-Specific Pricing</span>
          </div>
          <div className="divide-y divide-stone-100">
            {agentP.map((ap: any, idx: number) => (
              <div key={idx} className="flex items-center gap-3 px-4 py-3.5">
                <div className="w-8 h-8 rounded-lg bg-violet-50 border border-violet-100 flex items-center justify-center shrink-0">
                  <Users className="w-3.5 h-3.5 text-violet-400" />
                </div>
                <span className="font-medium text-stone-800 flex-1 text-sm">{ap.agent || '—'}</span>
                <Pill className="bg-stone-100 text-stone-600 border-stone-200">{ap.currency}</Pill>
                <span className="text-xs font-bold text-violet-700 bg-violet-50 px-2.5 py-1 rounded-lg border border-violet-200">+{ap.markup}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tab: Documents ────────────────────────────────────────────────────────────
function DocsTab({ vendor }: { vendor: Vendor }) {
  const docs = [
    { key: 'docPanVat',          label: 'PAN / VAT Registration',    icon: '📄' },
    { key: 'docCompanyReg',      label: 'Company Registration',       icon: '🏢' },
    { key: 'docTaxClearance',    label: 'Tax Clearance Certificate',  icon: '✅' },
    { key: 'docMasterAgreement', label: 'Signed Master Agreement',    icon: '📝' },
    { key: 'docBusinessLicense', label: 'Business License',           icon: '🪪' },
  ] as const;
  const uploaded = docs.filter(d => (vendor as any)[d.key]).length;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-stone-200 px-5 py-4">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-semibold text-stone-600">KYC Completion</span>
          <span className={cn('text-xs font-bold px-2.5 py-0.5 rounded-full border',
            uploaded === 5 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200')}>
            {uploaded} / 5
          </span>
        </div>
        <div className="h-1.5 bg-stone-100 rounded-full overflow-hidden">
          <div className={cn('h-full rounded-full transition-all duration-500', uploaded === 5 ? 'bg-emerald-500' : 'bg-amber-400')}
            style={{ width: `${(uploaded / 5) * 100}%` }} />
        </div>
      </div>
      <div className="border border-stone-200 rounded-xl overflow-hidden divide-y divide-stone-100">
        {docs.map(({ key, label, icon }) => {
          const val = (vendor as any)[key] as string | null;
          return (
            <div key={key} className="flex items-center gap-3.5 px-5 py-4 hover:bg-stone-50/60 transition-colors">
              <span className="text-xl w-7 text-center">{icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-stone-700">{label}</p>
                {val && <p className="text-[10px] text-stone-400 font-mono truncate mt-0.5">{val.split('/').pop()?.slice(0, 40)}</p>}
              </div>
              {val ? (
                <a href={val} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full hover:bg-emerald-100 transition-colors shrink-0">
                  <Check className="w-3 h-3" /> Uploaded
                </a>
              ) : (
                <span className="text-xs text-stone-400 border border-stone-200 px-3 py-1.5 rounded-full bg-stone-50 shrink-0">Not uploaded</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AirlineRatesTab({ vendor, fitMargin, gitMargin }: { vendor: Vendor; fitMargin: number; gitMargin: number }) {
  // Rebuild sector pairs from mealExtraServices (same storage as transport)

  const mealRows = (vendor.mealExtraServices ?? []) as any[];
  // Parse sector pair and class from name: "KTM-DEL / Economy" or "KTM-DEL / Business"
  const sectorMap: Record<string, any> = {};
  for (const row of mealRows) {
    // match "XXX-YYY / Economy" or "XXX-YYY / Business"
    const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
    if (!match) continue;
    const [, from, to, cls] = match;
    const key = `${from}-${to}`;
    if (!sectorMap[key]) sectorMap[key] = {
      from, to,
      economyNett: 0, economyFIT: 0, economyGIT: 0,
      businessNett: 0, businessFIT: 0, businessGIT: 0,
      baggageAllowance: row.baggageAllowance,
      commissionPct: row.commissionPct,
    };
    if (cls.toLowerCase() === 'economy') {
      sectorMap[key].economyNett = Number(row.nettRate ?? 0);
      sectorMap[key].economyFIT  = Number(row.fitRate  ?? 0);
      sectorMap[key].economyGIT  = Number(row.gitRate  ?? 0);
    } else {
      sectorMap[key].businessNett = Number(row.nettRate ?? 0);
      sectorMap[key].businessFIT  = Number(row.fitRate  ?? 0);
      sectorMap[key].businessGIT  = Number(row.gitRate  ?? 0);
    }
  }
  const sectors = Object.values(sectorMap);
  const baggageAllowance = (vendor as any).baggageAllowance ?? sectors[0]?.baggageAllowance;
  const commissionPct    = (vendor as any).commissionPct    ?? sectors[0]?.commissionPct;

  if (sectors.length === 0)
    return <Empty icon={<Package className="w-8 h-8" />} text="No sector fares configured." />;

  return (
    <div className="space-y-4">
      {(fitMargin > 0 || gitMargin > 0) && (
        <div className="flex items-center gap-3 p-3 bg-violet-50 border border-violet-100 rounded-xl">
          <span className="text-xs text-violet-700 font-medium">Margins from partner group:</span>
          <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">FIT {fitMargin}%</span>
          <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">GIT {gitMargin}%</span>
        </div>
      )}

      {/* Baggage & Commission summary */}
      <div className="flex gap-3">
        {baggageAllowance != null && (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-50 rounded-xl border border-stone-200 text-xs">
            <span className="text-stone-500">Baggage Allowance</span>
            <span className="font-bold text-stone-800">{baggageAllowance} kg</span>
          </div>
        )}
        {commissionPct != null && (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-violet-50 rounded-xl border border-violet-200 text-xs">
            <span className="text-violet-600">Commission</span>
            <span className="font-bold text-violet-800">{commissionPct}%</span>
          </div>
        )}
      </div>

      {/* Sector table */}
      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-stone-50 border-b border-stone-200">
          <span className="text-[10px] font-bold tracking-widest text-stone-500 uppercase">Sector × Class Fare Table</span>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-white border-b border-stone-100">
              <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-24">FROM</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-24">TO</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center" colSpan={3}>ECONOMY</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center" colSpan={3}>BUSINESS</th>
            </tr>
            <tr className="bg-stone-50/60 border-b border-stone-100">
              <th colSpan={2} />
              <th className="px-3 py-1.5 text-[10px] font-bold text-stone-400 uppercase text-center">Net</th>
              <th className="px-3 py-1.5 text-[10px] font-bold text-amber-500 uppercase text-center">FIT</th>
              <th className="px-3 py-1.5 text-[10px] font-bold text-blue-500 uppercase text-center">GIT</th>
              <th className="px-3 py-1.5 text-[10px] font-bold text-stone-400 uppercase text-center">Net</th>
              <th className="px-3 py-1.5 text-[10px] font-bold text-amber-500 uppercase text-center">FIT</th>
              <th className="px-3 py-1.5 text-[10px] font-bold text-blue-500 uppercase text-center">GIT</th>
            </tr>
          </thead>
          <tbody>
            {sectors.map((s: any, idx: number) => {
              const eFIT = Number(s.economyFIT)  || (s.economyNett  ? calcFIT(s.economyNett,  fitMargin) : 0);
              const eGIT = Number(s.economyGIT)  || (s.economyNett  ? calcGIT(s.economyNett,  gitMargin) : 0);
              const bFIT = Number(s.businessFIT) || (s.businessNett ? calcFIT(s.businessNett, fitMargin) : 0);
              const bGIT = Number(s.businessGIT) || (s.businessNett ? calcGIT(s.businessNett, gitMargin) : 0);
              return (
                <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                  <td className="px-4 py-2.5 font-bold font-mono text-stone-800">{s.from}</td>
                  <td className="px-3 py-2.5 font-bold font-mono text-stone-800">{s.to}</td>
                  <td className="px-2 py-1.5"><RateCell value={s.economyNett  || null} color="stone" /></td>
                  <td className="px-2 py-1.5"><RateCell value={eFIT || null} color={eFIT ? 'amber' : 'stone'} /></td>
                  <td className="px-2 py-1.5"><RateCell value={eGIT || null} color={eGIT ? 'blue'  : 'stone'} /></td>
                  <td className="px-2 py-1.5"><RateCell value={s.businessNett || null} color="stone" /></td>
                  <td className="px-2 py-1.5"><RateCell value={bFIT || null} color={bFIT ? 'amber' : 'stone'} /></td>
                  <td className="px-2 py-1.5"><RateCell value={bGIT || null} color={bGIT ? 'blue'  : 'stone'} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
interface VendorDetailPageProps { vendorId?: string; }

export default function VendorDetailPage({ vendorId: propId }: VendorDetailPageProps) {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = propId ?? params?.id;

  const [vendor,        setVendor]        = useState<Vendor | null>(null);
  const [group,         setGroup]         = useState<PartnerGroupDetail | null>(null);
  const [roomTypes,     setRoomTypes]     = useState<{ name: string; sortOrder: number }[]>([]);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting,      setDeleting]      = useState(false);
  const [activeTab,     setActiveTab]     = useState<AnyTabId | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError(null);
    try {
      const [{ vendor: v, partnerGroup: g }, rt, usd] = await Promise.all([
        vendorApi.getWithGroup(id as string),
        inventoryApi.listRoomTypes(),    
        inventoryApi.getUSDRate(),      // ← add this endpoint
      ]);
      setVendor(v); setGroup(g); setRoomTypes(rt); setUsdRate(usd);
    } catch (e: any) { setError(e?.message ?? 'Failed to load vendor.'); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Set default tab when vendor loads based on category
  useEffect(() => {
    if (!vendor) return;
    const catName = vendor.category?.name ?? '';
    if (catName === 'Hotel / Lodge') setActiveTab('rates');
    else if (catName === 'Transport') setActiveTab('transport_rates');
    else if (catName === 'Airline')   setActiveTab('airline_rates'); 
    else setActiveTab('meals');
  }, [vendor?.category?.name]);

  const handleDelete = async () => {
    if (!deleteConfirm) { setDeleteConfirm(true); return; }
    setDeleting(true);
    try { await vendorApi.remove(id as string); router.push('/vendors/vendor-master'); }
    catch (e: any) { setError(e?.message ?? 'Failed to delete.'); setDeleting(false); setDeleteConfirm(false); }
  };

  const fitMargin = Number(group?.fitMargin  ?? 0);
  const gitMargin = Number(group?.gitMargin  ?? 0);

  if (loading) return <LoadingSkeleton />;
  if (error || !vendor) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="bg-white rounded-2xl border border-red-200 px-8 py-10 text-center max-w-sm shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-stone-800 mb-1">Failed to load vendor</p>
          <p className="text-xs text-stone-500 mb-5">{error ?? 'Vendor not found.'}</p>
          <button onClick={load} className="px-5 py-2 bg-slate-900 text-white text-sm rounded-xl hover:bg-slate-700 transition-colors">Try again</button>
        </div>
      </div>
    );
  }

  const catName   = vendor.category?.name ?? '';
  const catEmoji  = CATEGORY_EMOJI[catName] ?? '🏢';
  const statusCfg = STATUS_STYLES[vendor.status] ?? STATUS_STYLES.pending;
  const isTransport = catName === 'Transport';
  const isHotel     = catName === 'Hotel / Lodge';

  const tabs = getTabsForCategory(catName);
  // Tab counts
  const meals = (vendor.mealExtraServices ?? []) as any[];
  const mealRows = meals.filter(m => !m.routeType && !m.vehicleType);
  const transportRows = meals.filter(m => m.routeType || m.vehicleType);
  const extra = (vendor.additionalProducts ?? []) as any[];
  const nonPkgExtra = extra.filter((p: any) => p.unit !== '__package__');

  const tabCounts: Record<string, number> = {
    rates:           (vendor.roomTypeRates     ?? []).length,
    meals: mealRows.length + nonPkgExtra.length,
    packages: ((vendor as any).additionalProducts ?? []).filter((p: any) => p.unit === '__package__').length,
    financial:       0,
    policies:        ((vendor.childPricing ?? []) as any[]).length +
                     ((vendor.cancellationPolicy ?? []) as any[]).length +
                     ((vendor.agentPricing ?? []) as any[]).length,
    docs:            [vendor.docPanVat, vendor.docCompanyReg, vendor.docTaxClearance,
                      vendor.docMasterAgreement, vendor.docBusinessLicense].filter(Boolean).length,
    transport_rates: transportRows.length,
    extras:          extra.length,
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* ══ Header ══════════════════════════════════════════════════════════════ */}
      <div className="shrink-0 bg-white border-b border-stone-200">
        <div className={cn('h-0.5 w-full', statusCfg.bar)} />

        <div className="flex items-center gap-3 px-5 py-3.5">
          <div className="w-10 h-10 rounded-xl bg-stone-100 border border-stone-200 flex items-center justify-center text-xl shrink-0 shadow-sm">
            {catEmoji}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm font-bold text-stone-900 leading-tight truncate">{vendor.name}</h1>
              {vendor.businessName && <span className="text-xs text-stone-400 truncate hidden sm:inline">· {vendor.businessName}</span>}
            </div>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <span className="text-[10px] font-mono text-stone-400">{vendor.code}</span>
              <span className="text-stone-300 text-[10px]">·</span>
              <Pill className="bg-slate-50 text-slate-600 border-slate-200">{vendor.category?.name ?? 'Uncategorised'}</Pill>
              {vendor.starRating ? <Pill className="bg-amber-50 text-amber-600 border-amber-200">{'★'.repeat(vendor.starRating)}</Pill> : null}
              {vendor.tier && <Pill className="bg-violet-50 text-violet-700 border-violet-200">{vendor.tier}</Pill>}
              <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize', statusCfg.badge)}>{vendor.status}</span>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-5 shrink-0">
            {vendor.contactPerson && (
              <span className="flex items-center gap-1.5 text-xs text-stone-500">
                <Users className="w-3 h-3 text-stone-400" />{vendor.contactPerson}
                {vendor.position && <span className="text-stone-400 hidden 2xl:inline">· {vendor.position}</span>}
              </span>
            )}
            {vendor.phone && <a href={`tel:${vendor.phone}`} className="flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-800 transition-colors"><Phone className="w-3 h-3 text-stone-400" />{vendor.phone}</a>}
            {vendor.email && <a href={`mailto:${vendor.email}`} className="flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-800 transition-colors"><Mail className="w-3 h-3 text-stone-400" />{vendor.email}</a>}
            {vendor.city  && <span className="flex items-center gap-1.5 text-xs text-stone-500"><MapPin className="w-3 h-3 text-stone-400" />{vendor.city}</span>}
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-2">
            <button onClick={() => router.push(`/vendors/edit/${id}`)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-700 transition-colors">
              <Edit3 className="w-3 h-3" /> Edit
            </button>
            <button onClick={handleDelete} disabled={deleting}
              className={cn('flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all',
                deleteConfirm ? 'bg-red-600 text-white hover:bg-red-700' : 'border border-stone-200 text-stone-500 hover:border-red-300 hover:text-red-600 hover:bg-red-50')}>
              {deleting ? <span className="w-3 h-3 border-2 border-current/30 border-t-current rounded-full animate-spin" /> : <Trash2 className="w-3 h-3" />}
              {deleteConfirm ? 'Confirm' : 'Delete'}
            </button>
          </div>
        </div>

        {vendor.description && (
          <div className="px-5 pb-3">
            <p className="text-xs text-stone-500 leading-relaxed border-l-2 border-stone-200 pl-3">{vendor.description}</p>
          </div>
        )}

        {/* Tab bar — driven by category */}
        <div className="flex overflow-x-auto border-t border-stone-100">
          {tabs.map(tab => {
            const count  = tabCounts[tab.id] ?? 0;
            const Icon   = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button key={tab.id} onClick={() => setActiveTab(tab.id as AnyTabId)}
                className={cn(
                  'flex items-center gap-2 px-5 py-3 text-xs font-semibold whitespace-nowrap transition-all border-b-2 -mb-px',
                  active
                    ? 'text-stone-900 border-stone-900 bg-white'
                    : 'text-stone-500 border-transparent hover:text-stone-700 hover:bg-stone-50/60',
                )}>
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
                {count > 0 && (
                  <span className={cn('text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full inline-flex items-center justify-center',
                    active ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-500')}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ══ Tab content ═══════════════════════════════════════════════════════ */}
      <div className="flex-1 overflow-y-auto bg-stone-50/60">
        <div className="p-5 w-full">
          {/* Hotel tabs */}
          {activeTab === 'rates' && <RoomRatesTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} roomTypes={roomTypes} usdRate={usdRate} />}
          {activeTab === 'meals' && <MealsTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} usdRate={usdRate} />}
          {activeTab === 'packages' && <PackagesTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} usdRate={usdRate} />}

          {/* Transport tabs */}
          {activeTab === 'transport_rates' && <TransportRatesTab  vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} />}
          {activeTab === 'airline_rates' && <AirlineRatesTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} />}
          {activeTab === 'extras'          && <TransportExtrasTab vendor={vendor} />}

          {/* Shared tabs */}
          {activeTab === 'financial' && <FinancialTab  vendor={vendor} group={group} />}
          {activeTab === 'policies'  && <PoliciesTab   vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} usdRate={usdRate} />}
          {activeTab === 'docs'      && <DocsTab       vendor={vendor} />}

          <div className="flex items-center justify-between text-[11px] text-stone-400 mt-6 pt-4 border-t border-stone-200">
            <span>Created {fmtDate(vendor.createdAt?.toString())}</span>
            <span>Updated {fmtDate(vendor.updatedAt?.toString())}</span>
          </div>
        </div>
      </div>
    </div>
  );
}