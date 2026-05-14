"use client";

import { useState, useCallback } from "react";
import {
  ChevronDown, Hotel, Bus, Plane, UserCheck,
  FileText, Activity, Edit2, Check, X, Plus, Trash2, LayoutGrid,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SearchSelect, SelectOption } from "./SearchSelect";
import type {
  ItineraryDay,
  ItineraryHotelSelection,
  ItineraryHotelMealLine,
  ItineraryHotelProductLine,
  ItineraryHotelPackageLine,
  ItineraryTransportSelection,
  ItineraryAirlineSelection,
  ItineraryGuideSelection,
  ItineraryPermitSelection,
  ItineraryActivitySelection,
  VendorForPlan,
  ServiceForPlan,
} from "./types";
import { apiClient } from "@/lib/api/client";

// ── Helpers ───────────────────────────────────────────────────────────────────
// NOTE: Neither /vendors nor /services accept a `limit` param — their
// ValidationPipe (whitelist: true) rejects unknown properties with 400.
// We send only `search` and filter client-side.

async function searchVendorsByCategory(
  query: string,
  categoryKeyword: string,
): Promise<SelectOption[]> {
  const res = await apiClient.get<any[]>("/vendors", {
    // Only send params the DTO actually accepts: search, categoryId, status, tier
    params: query ? { search: query } : {},
  });
  return (res.data ?? [])
    .filter((v: any) =>
      v.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()),
    )
    .slice(0, 20) // limit client-side
    .map((v: any) => ({
      id: v.id,
      label: v.name,
      badge: v.code,
      subtitle: v.city ?? undefined,
    }));
}

async function searchServices(
  query: string,
  categoryKeyword: string,
): Promise<SelectOption[]> {
  const res = await apiClient.get<any[]>("/services", {
    // Only send params the ServiceQueryDto accepts: search, categoryId, status
    params: query ? { search: query } : {},
  });
  return (res.data ?? [])
    .filter((s: any) =>
      s.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()),
    )
    .slice(0, 20) // limit client-side
    .map((s: any) => ({ id: s.id, label: s.name, badge: s.code }));
}

async function searchActivities(query: string): Promise<SelectOption[]> {
  const res = await apiClient.get<any[]>("/services", {
    params: query ? { search: query } : {},
  });
  return (res.data ?? [])
    .filter((s: any) => s.category?.name?.toLowerCase() === "activities")
    .slice(0, 20)
    .map((s: any) => ({ id: s.id, label: s.name, badge: s.code }));
}

async function searchAgents(query: string): Promise<SelectOption[]> {
  // /inventory/agents — only `search` param
  const res = await apiClient.get<any[]>("/inventory/agents", {
    params: query ? { search: query } : {},
  });
  return (res.data ?? [])
    .slice(0, 20)
    .map((a: any) => ({
      id: a.id,
      label: a.name,
      subtitle: a.contactPerson ?? undefined,
      badge: a.invoicingCurrency,
    }));
}

// ── Section tab config ────────────────────────────────────────────────────────

type SectionTab = "overview" | "hotel" | "transport" | "airline" | "guide" | "permit" | "activity";

const SECTION_TABS: { id: SectionTab; label: string; Icon: React.ElementType }[] = [
  { id: "overview",   label: "Overview",   Icon: Activity  },
  { id: "hotel",      label: "Hotels",     Icon: Hotel     },
  { id: "transport",  label: "Transport",  Icon: Bus       },
  { id: "airline",    label: "Airlines",   Icon: Plane     },
  { id: "guide",      label: "Guides",     Icon: UserCheck },
  { id: "permit",     label: "Permits",    Icon: FileText  },
  { id: "activity",   label: "Activities", Icon: Activity  },
];

// ── Props ─────────────────────────────────────────────────────────────────────

interface DayAccordionProps {
  day: ItineraryDay;
  isOpen: boolean;
  onToggle: () => void;
  onUpdate: (updatedDay: ItineraryDay) => void;
  groupSize: number;
  hasGitFit: boolean;
  hasAgent: boolean;
}

// Add this helper at the top of DayAccordion.tsx (after the existing helpers)
async function getUSDRate(): Promise<number | null> {
  try {
    const fyRes = await apiClient.get<any[]>("/settings/fiscal-years");
    const fiscalYears = Array.isArray(fyRes.data) ? fyRes.data : [];

    const bestFY =
      fiscalYears.find((fy: any) => fy.isActive && !fy.isClosed) ??
      fiscalYears.find((fy: any) => !fy.isClosed) ??
      fiscalYears.sort((a: any, b: any) =>
        new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime()
      )[0];

    if (!bestFY) return null;

    const currRes = await apiClient.get<any[]>("/settings/currency", {
      params: { fiscalYearId: bestFY.id },
    });
    const currencies = Array.isArray(currRes.data) ? currRes.data : [];
    const usd = currencies.find(
      (c: any) => String(c.code ?? "").toUpperCase() === "USD"
    );
    return usd?.currentRateToNpr ? Number(usd.currentRateToNpr) : null;
  } catch {
    return null;
  }
}

// ── Hotel panel ───────────────────────────────────────────────────────────────

function HotelPanel({
  selections,
  onUpdate,
  hasGitFit,
  hasAgent,
}: {
  selections: ItineraryHotelSelection[];
  onUpdate: (s: ItineraryHotelSelection[]) => void;
  hasGitFit: boolean;
  hasAgent: boolean;
}) {
  const addHotel = () => {
    onUpdate([
      ...selections,
      { vendorId: "", vendorName: "", rooms: [], agentId: null, agentName: null, currency: "USD" },
    ]);
  };

  const removeHotel = (idx: number) => onUpdate(selections.filter((_, i) => i !== idx));

  const updateHotel = (idx: number, partial: Partial<ItineraryHotelSelection>) => {
    onUpdate(selections.map((s, i) => (i === idx ? { ...s, ...partial } : s)));
  };

  const handleSelectVendor = async (idx: number, opt: SelectOption | null) => {
    if (!opt) {
        updateHotel(idx, { vendorId: "", vendorName: "", rooms: [] });
        return;
    }
    try {
        // Fetch vendor and USD rate in parallel
        const [vendorRes, usdRate] = await Promise.all([
        apiClient.get<VendorForPlan>(`/vendors/${opt.id}`),
        getUSDRate(),
        ]);
        const v = vendorRes.data as any;

        // Gets the NPR value from the currency-keyed record, falls back to first value
        const nprVal = (rec: Record<string, number> | undefined | null): number => {
        if (!rec) return 0;
        return rec["NPR"] ?? rec["npr"] ?? rec["USD"] ?? rec["usd"] ?? Object.values(rec)[0] ?? 0;
        };

        // Convert NPR to USD; if no rate available, use value as-is (best effort)
        const toUSD = (nprAmount: number): number => {
        if (!usdRate || usdRate <= 0) return nprAmount;
        return Math.ceil(nprAmount / usdRate);
        };

        const rooms = (v.roomTypeRates ?? []).map((r: any) => ({
        roomTypeName: r.roomTypeName,
        capacity: 2,
        nettPayable: toUSD(nprVal(r.nettPayable)),
        fitPrice:    toUSD(nprVal(r.fit)),
        gitPrice:    toUSD(nprVal(r.git)),
        agentPriceOverride: null,
        }));

        // Build meal/extra lines (exclude transport/vehicle rows)
        const rawMeals = (v.mealExtraServices ?? []) as any[];
        const mealLines: ItineraryHotelMealLine[] = rawMeals
          .filter((m: any) => !m.routeType && !m.vehicleType && !m.sectorType)
          .map((m: any) => ({
            name: m.name ?? '',
            unit: m.unit ?? null,
            nettRate: toUSD(Number(m.nettRate ?? 0)),
            fitRate:  toUSD(Number(m.fitRate  ?? 0)),
            gitRate:  toUSD(Number(m.gitRate  ?? 0)),
            mandatory: m.mandatory ?? false,
          }));

        // Build extra products and package lines
        const rawExtras = ((v.additionalProducts ?? []) as any[]);
        const productLines: ItineraryHotelProductLine[] = rawExtras
          .filter((p: any) => p.unit !== '__package__')
          .map((p: any) => ({
            name: p.name ?? '',
            unit: p.unit ?? null,
            nettRate: toUSD(Number(p.nettRate ?? 0)),
            fitRate:  toUSD(Number(p.fitRate  ?? 0)),
            gitRate:  toUSD(Number(p.gitRate  ?? 0)),
          }));

        const packageLines: ItineraryHotelPackageLine[] = rawExtras
          .filter((p: any) => p.unit === '__package__')
          .map((pkg: any) => ({
            name: pkg.name ?? '',
            duration: pkg.duration ?? null,
            pricing: (pkg.pricing ?? []).map((row: any) => ({
              label: row.label ?? '—',
              nett: toUSD(Number(row.nett ?? 0)),
              fit:  toUSD(Number(row.fit  ?? 0)),
              git:  toUSD(Number(row.git  ?? 0)),
            })),
          }));

        updateHotel(idx, {
          vendorId: opt.id,
          vendorName: opt.label,
          rooms,
          currency: "USD",
          vendorCurrency: v.currency ?? "NPR",
          agentPricing: v.agentPricing ?? null,
          mealLines:    mealLines.length > 0    ? mealLines    : null,
          productLines: productLines.length > 0 ? productLines : null,
          packageLines: packageLines.length > 0 ? packageLines : null,
        });
    } catch {
        updateHotel(idx, { vendorId: opt.id, vendorName: opt.label, rooms: [], agentPricing: null });
    }
    };

  return (
    <div className="space-y-3">
      {selections.map((sel, idx) => (
        <div key={idx} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <SearchSelect
                placeholder="Select hotel…"
                value={sel.vendorId ? { id: sel.vendorId, label: sel.vendorName } : null}
                onChange={(opt) => handleSelectVendor(idx, opt)}
                onSearch={(q) => searchVendorsByCategory(q, "hotel")}
              />
            </div>
            <button
              onClick={() => removeHotel(idx)}
              className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-400 hover:text-red-600 flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {sel.vendorId && sel.rooms.length > 0 && (
            <div className="space-y-3">
              {/* ── Room Types Pricing Table ── */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
                  <Hotel className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider flex-1">Room Rates (USD)</span>
                  <span className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-400">{sel.rooms.length}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[420px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="text-left px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Room Type</th>
                        <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Nett</th>
                        <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                        <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sel.rooms.map((room, rIdx) => (
                        <tr key={rIdx} className={cn("border-b border-slate-50 last:border-0", rIdx % 2 ? "bg-slate-50/40" : "bg-white")}>
                          <td className="px-3 py-2 font-medium text-slate-700">{room.roomTypeName}</td>
                          <td className="px-2 py-1.5 text-center">
                            <span className="text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-0.5">
                              ${room.nettPayable.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                              ${room.fitPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-0.5">
                              ${room.gitPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* ── Meals & Extras ── */}
              {(sel as any).mealLines && (sel as any).mealLines.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
                    <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider flex-1">Meals & Extras (USD)</span>
                    <span className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-400">{(sel as any).mealLines.length}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs min-w-[460px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="text-left px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Service</th>
                          <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-slate-400 uppercase text-center">Unit</th>
                          <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Nett</th>
                          <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                          <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(sel as any).mealLines.map((m: ItineraryHotelMealLine, mIdx: number) => (
                          <tr key={mIdx} className={cn("border-b border-slate-50 last:border-0", mIdx % 2 ? "bg-slate-50/40" : "bg-white")}>
                            <td className="px-3 py-2 font-medium text-slate-800">
                              {m.name}
                              {m.mandatory && <span className="ml-1.5 text-[9px] font-semibold px-1 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700">Mandatory</span>}
                            </td>
                            <td className="px-2 py-1.5 text-center text-slate-400">{m.unit || "—"}</td>
                            <td className="px-2 py-1.5 text-center">
                              <span className="text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-0.5">
                                ${m.nettRate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                                ${m.fitRate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-0.5">
                                ${m.gitRate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ── Additional Products ── */}
              {(sel as any).productLines && (sel as any).productLines.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
                    <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider flex-1">Additional Products (USD)</span>
                    <span className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-400">{(sel as any).productLines.length}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs min-w-[380px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="text-left px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Product</th>
                          <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-slate-400 uppercase text-center">Unit</th>
                          <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                          <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(sel as any).productLines.map((p: ItineraryHotelProductLine, pIdx: number) => (
                          <tr key={pIdx} className={cn("border-b border-slate-50 last:border-0", pIdx % 2 ? "bg-slate-50/40" : "bg-white")}>
                            <td className="px-3 py-2 font-medium text-slate-800">{p.name}</td>
                            <td className="px-2 py-1.5 text-center text-slate-400">{p.unit || "—"}</td>
                            <td className="px-2 py-1.5 text-center">
                              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                                ${p.fitRate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-0.5">
                                ${p.gitRate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ── Packages ── */}
              {(sel as any).packageLines && (sel as any).packageLines.length > 0 && (
                <div className="space-y-2">
                  {(sel as any).packageLines.map((pkg: ItineraryHotelPackageLine, pkgIdx: number) => (
                    <div key={pkgIdx} className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
                        <span className="text-[11px] font-semibold text-slate-800 flex-1">{pkg.name}</span>
                        {pkg.duration && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">{pkg.duration}</span>}
                        <span className="text-[10px] text-slate-400">Package</span>
                      </div>
                      {pkg.pricing.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs min-w-[340px]">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200">
                                <th className="text-left px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Basis</th>
                                <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">Nett</th>
                                <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                                <th className="px-2 py-2 text-[10px] font-semibold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                              </tr>
                            </thead>
                            <tbody>
                              {pkg.pricing.map((row, rIdx) => (
                                <tr key={rIdx} className={cn("border-b border-slate-50 last:border-0", rIdx % 2 ? "bg-slate-50/40" : "bg-white")}>
                                  <td className="px-3 py-2 font-medium text-slate-700">{row.label}</td>
                                  <td className="px-2 py-1.5 text-center">
                                    <span className="text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-0.5">
                                      ${row.nett.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                  <td className="px-2 py-1.5 text-center">
                                    <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                                      ${row.fit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                  <td className="px-2 py-1.5 text-center">
                                    <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-0.5">
                                      ${row.git.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {sel.vendorId && Array.isArray((sel as any).agentPricing) && (sel as any).agentPricing.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                Agent Pricing
              </p>
              {(sel as any).agentPricing.map((ap: { agent: string; currency: string; markup: number }, apIdx: number) => {
                const markupPct = Number(ap.markup ?? 0);
                const calcAgent = (nett: number) => markupPct > 0 ? Math.ceil(nett * (1 + markupPct / 100)) : nett;
                return (
                  <div key={apIdx} className="border border-violet-200 rounded-xl overflow-hidden">
                    {/* Agent header */}
                    <div className="flex items-center gap-2 px-3 py-2 bg-violet-50 border-b border-violet-200">
                      <div className="flex-1 min-w-0">
                        <span className="text-[12px] font-semibold text-violet-900">{ap.agent}</span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-violet-100 border border-violet-200 text-violet-700">
                        {markupPct > 0 ? `+${markupPct}%` : 'Base Rate'}
                      </span>
                    </div>

                    {/* Room rates with agent selling price */}
                    {sel.rooms.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 bg-slate-50/60 border-b border-slate-100">
                          <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest">Room Rates</span>
                        </div>
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-100">
                              <th className="text-left px-3 py-1.5 text-[9px] font-semibold tracking-widest text-slate-500 uppercase">Room Type</th>
                              <th className="px-2 py-1.5 text-[9px] font-semibold tracking-widest text-slate-400 uppercase text-center">Nett</th>
                              <th className="px-2 py-1.5 text-[9px] font-semibold tracking-widest text-violet-600 uppercase text-center">Selling</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sel.rooms.map((room, rIdx) => {
                              const nett = room.nettPayable;
                              const sell = calcAgent(nett);
                              return (
                                <tr key={rIdx} className={cn("border-b border-slate-50 last:border-0", rIdx % 2 ? "bg-slate-50/30" : "bg-white")}>
                                  <td className="px-3 py-1.5 font-medium text-slate-700">{room.roomTypeName}</td>
                                  <td className="px-2 py-1 text-center">
                                    <span className="text-[10px] font-medium text-slate-500 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                                      ${nett.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                  <td className="px-2 py-1 text-center">
                                    <span className="text-[10px] font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded px-1.5 py-0.5">
                                      ${sell.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Meals agent selling */}
                    {(sel as any).mealLines && (sel as any).mealLines.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 bg-slate-50/60 border-t border-b border-slate-100">
                          <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest">Meals & Extras</span>
                        </div>
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-100">
                              <th className="text-left px-3 py-1.5 text-[9px] font-semibold tracking-widest text-slate-500 uppercase">Service</th>
                              <th className="px-2 py-1.5 text-[9px] font-semibold tracking-widest text-slate-400 uppercase text-center">Nett</th>
                              <th className="px-2 py-1.5 text-[9px] font-semibold tracking-widest text-violet-600 uppercase text-center">Selling</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(sel as any).mealLines.map((m: ItineraryHotelMealLine, mIdx: number) => {
                              const nett = m.nettRate;
                              const sell = calcAgent(nett);
                              return (
                                <tr key={mIdx} className={cn("border-b border-slate-50 last:border-0", mIdx % 2 ? "bg-slate-50/30" : "bg-white")}>
                                  <td className="px-3 py-1.5 font-medium text-slate-700">{m.name}</td>
                                  <td className="px-2 py-1 text-center">
                                    <span className="text-[10px] font-medium text-slate-500 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                                      ${nett.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                  <td className="px-2 py-1 text-center">
                                    <span className="text-[10px] font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded px-1.5 py-0.5">
                                      ${sell.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Products agent selling */}
                    {(sel as any).productLines && (sel as any).productLines.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 bg-slate-50/60 border-t border-b border-slate-100">
                          <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest">Additional Products</span>
                        </div>
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-100">
                              <th className="text-left px-3 py-1.5 text-[9px] font-semibold tracking-widest text-slate-500 uppercase">Product</th>
                              <th className="px-2 py-1.5 text-[9px] font-semibold tracking-widest text-slate-400 uppercase text-center">FIT</th>
                              <th className="px-2 py-1.5 text-[9px] font-semibold tracking-widest text-violet-600 uppercase text-center">Selling</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(sel as any).productLines.map((p: ItineraryHotelProductLine, pIdx: number) => {
                              const base = p.fitRate || p.nettRate;
                              const sell = calcAgent(base);
                              return (
                                <tr key={pIdx} className={cn("border-b border-slate-50 last:border-0", pIdx % 2 ? "bg-slate-50/30" : "bg-white")}>
                                  <td className="px-3 py-1.5 font-medium text-slate-700">{p.name}</td>
                                  <td className="px-2 py-1 text-center">
                                    <span className="text-[10px] font-medium text-slate-500 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                                      ${base.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                  <td className="px-2 py-1 text-center">
                                    <span className="text-[10px] font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded px-1.5 py-0.5">
                                      ${sell.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Packages agent selling */}
                    {(sel as any).packageLines && (sel as any).packageLines.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 bg-slate-50/60 border-t border-b border-slate-100">
                          <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest">Packages</span>
                        </div>
                        {(sel as any).packageLines.map((pkg: ItineraryHotelPackageLine, pkgIdx: number) => (
                          pkg.pricing.length > 0 && (
                            <div key={pkgIdx}>
                              <div className="flex items-center gap-2 px-3 py-1.5 border-t border-slate-50/80">
                                <span className="text-[10px] font-medium text-slate-600">{pkg.name}</span>
                                {pkg.duration && <span className="text-[9px] text-slate-400">{pkg.duration}</span>}
                              </div>
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-100">
                                    <th className="text-left px-3 py-1.5 text-[9px] font-semibold tracking-widest text-slate-500 uppercase">Basis</th>
                                    <th className="px-2 py-1.5 text-[9px] font-semibold tracking-widest text-slate-400 uppercase text-center">Nett</th>
                                    <th className="px-2 py-1.5 text-[9px] font-semibold tracking-widest text-violet-600 uppercase text-center">Selling</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {pkg.pricing.map((row, rIdx) => {
                                    const nett = row.nett;
                                    const sell = calcAgent(nett);
                                    return (
                                      <tr key={rIdx} className={cn("border-b border-slate-50 last:border-0", rIdx % 2 ? "bg-slate-50/30" : "bg-white")}>
                                        <td className="px-3 py-1.5 font-medium text-slate-700">{row.label}</td>
                                        <td className="px-2 py-1 text-center">
                                          <span className="text-[10px] font-medium text-slate-500 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                                            ${nett.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                          </span>
                                        </td>
                                        <td className="px-2 py-1 text-center">
                                          <span className="text-[10px] font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded px-1.5 py-0.5">
                                            ${sell.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                          </span>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {hasAgent && sel.vendorId && (
            <div>
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Agent
              </label>
              <SearchSelect
                placeholder="Select agent…"
                value={sel.agentId ? { id: sel.agentId, label: sel.agentName ?? "" } : null}
                onChange={(opt) =>
                  updateHotel(idx, { agentId: opt?.id ?? null, agentName: opt?.label ?? null })
                }
                onSearch={searchAgents}
              />
            </div>
          )}
        </div>
      ))}
      <button
        onClick={addHotel}
        className="flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-800 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> Add Hotel
      </button>
    </div>
  );
}

// ── Transport panel ───────────────────────────────────────────────────────────

function TransportPanel({
  selections,
  onUpdate,
  groupSize,
}: {
  selections: ItineraryTransportSelection[];
  onUpdate: (s: ItineraryTransportSelection[]) => void;
  groupSize: number;
}) {
  const add = () =>
    onUpdate([
      ...selections,
      { vendorId: "", vendorName: "", totalPrice: 0, isReserved: false, currency: "USD" },
    ]);

  const remove = (idx: number) => onUpdate(selections.filter((_, i) => i !== idx));

  const update = (idx: number, partial: Partial<ItineraryTransportSelection>) => {
    onUpdate(selections.map((s, i) => (i === idx ? { ...s, ...partial } : s)));
  };

  // Load from Services (not Vendors)
  const handleSelectService = async (idx: number, opt: SelectOption | null) => {
    if (!opt) {
      update(idx, { vendorId: "", vendorName: "", totalPrice: 0, allVehicleRates: undefined });
      return;
    }
    try {
      const res = await apiClient.get<ServiceForPlan>(`/services/${opt.id}`);
      const svc = res.data;
      const rates = svc.transportVendorRates ?? [];
      if (rates.length > 0) {
        const first = rates[0];
        update(idx, {
          vendorId: opt.id,
          vendorName: opt.label,
          vehicleTypeId: first.vehicleTypeId,
          vehicleTypeName: first.vehicleTypeName,
          serviceId: first.serviceId,
          serviceName: first.serviceName,
          totalPrice: first.totalUsd ?? 0,
          isReserved: first.pricingType === "reserved",
          capacity: null,
          currency: "USD",
          allVehicleRates: rates,
        });
      } else {
        update(idx, { vendorId: opt.id, vendorName: opt.label, totalPrice: 0, currency: "USD" });
      }
    } catch {
      update(idx, { vendorId: opt.id, vendorName: opt.label, totalPrice: 0, currency: "USD" });
    }
  };

  const selectVehicleType = (idx: number, rate: any) => {
    update(idx, {
      vehicleTypeId: rate.vehicleTypeId,
      vehicleTypeName: rate.vehicleTypeName,
      totalPrice: rate.totalUsd ?? 0,
      isReserved: rate.pricingType === "reserved",
    });
  };

  return (
    <div className="space-y-3">
      {selections.map((sel, idx) => {
        const allRates = sel.allVehicleRates ?? [];
        return (
          <div key={idx} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <SearchSelect
                  placeholder="Select transport service…"
                  value={sel.vendorId ? { id: sel.vendorId, label: sel.vendorName } : null}
                  onChange={(opt) => handleSelectService(idx, opt)}
                  onSearch={(q) => searchServices(q, "transport")}
                />
              </div>
              <button
                onClick={() => remove(idx)}
                className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-400 hover:text-red-600 flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* All vehicle types with pricing */}
            {sel.vendorId && allRates.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Vehicle Types &amp; Pricing
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {allRates.map((rate: any, rIdx: number) => {
                    const isSelected = sel.vehicleTypeId === rate.vehicleTypeId;
                    return (
                      <button
                        key={rIdx}
                        onClick={() => selectVehicleType(idx, rate)}
                        className={cn(
                          "flex items-center justify-between px-3 py-2 rounded-lg border text-left transition-all",
                          isSelected
                            ? "border-blue-400 bg-blue-50"
                            : "border-slate-200 bg-white hover:border-slate-300",
                        )}
                      >
                        <div className="flex items-center gap-2">
                          {isSelected && (
                            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                          )}
                          {!isSelected && (
                            <span className="w-2 h-2 rounded-full bg-slate-200 shrink-0" />
                          )}
                          <span className={cn("text-[12px] font-semibold", isSelected ? "text-blue-700" : "text-slate-700")}>
                            {rate.vehicleTypeName ?? "Vehicle"}
                          </span>
                          {rate.pricingType && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-600 border border-amber-200 font-medium">
                              {rate.pricingType}
                            </span>
                          )}
                        </div>
                        <span className={cn("text-[12px] font-bold", isSelected ? "text-blue-700" : "text-slate-600")}>
                          ${(rate.totalUsd ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {sel.vendorId && allRates.length === 0 && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-400">Total Price (USD)</label>
                  <input
                    type="number"
                    value={sel.totalPrice}
                    onChange={(e) => update(idx, { totalPrice: parseFloat(e.target.value) || 0 })}
                    className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white text-[12px]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400">Reserved?</label>
                  <button
                    onClick={() => update(idx, { isReserved: !sel.isReserved })}
                    className={cn(
                      "mt-1 h-7 w-full rounded-lg text-[11px] font-semibold border transition-colors",
                      sel.isReserved
                        ? "bg-amber-100 border-amber-300 text-amber-700"
                        : "bg-white border-slate-200 text-slate-500",
                    )}
                  >
                    {sel.isReserved ? "Yes" : "No"}
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      <button
        onClick={add}
        className="flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-800 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> Add Transport
      </button>
    </div>
  );
}

// ── Airline panel ─────────────────────────────────────────────────────────────

function AirlinePanel({
  selections,
  onUpdate,
  hasAgent,
}: {
  selections: ItineraryAirlineSelection[];
  onUpdate: (s: ItineraryAirlineSelection[]) => void;
  hasAgent: boolean;
}) {
  const add = () =>
    onUpdate([...selections, { vendorId: "", vendorName: "", sellingPrice: 0, currency: "NPR" }]);
  const remove = (idx: number) => onUpdate(selections.filter((_, i) => i !== idx));
  const update = (idx: number, partial: Partial<ItineraryAirlineSelection>) => {
    onUpdate(selections.map((s, i) => (i === idx ? { ...s, ...partial } : s)));
  };

  // Pull from Services (not Vendors)
  const handleSelectService = async (idx: number, opt: SelectOption | null) => {
    if (!opt) {
      update(idx, { vendorId: "", vendorName: "", sellingPrice: 0 });
      return;
    }
    try {
      const res = await apiClient.get<ServiceForPlan>(`/services/${opt.id}`);
      const svc = res.data as any; // use any to safely access all fields

      // airlineV2 may be nested under the response directly
      const airlineV2 = svc.airlineV2;
      const sectors: any[] = airlineV2?.sectors ?? [];
      const sector = sectors[0];

      if (sector) {
        const sellingPrice =
          sector.economySellingUSD ??
          sector.economySellingNPR ??
          sector.economySelling ??
          sector.sellingNPR ??
          0;
        const agentPrice =
          sector.commissionSellingUSD ??
          sector.commissionSellingNPR ??
          sector.commissionSelling ??
          null;

        update(idx, {
          vendorId: opt.id,
          vendorName: opt.label,
          sectorId: sector.inventorySectorId ?? sector.id,
          sectorName: sector.sectorName,
          sellingPrice,
          agentPrice: agentPrice && agentPrice > 0 ? agentPrice : null,
          currency: sector.currency ?? "NPR",
        });
      } else {
        update(idx, { vendorId: opt.id, vendorName: opt.label, sellingPrice: 0 });
      }
    } catch {
      update(idx, { vendorId: opt.id, vendorName: opt.label, sellingPrice: 0 });
    }
  };

  return (
    <div className="space-y-3">
      {selections.map((sel, idx) => (
        <div key={idx} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <SearchSelect
                placeholder="Select airline service…"
                value={sel.vendorId ? { id: sel.vendorId, label: sel.vendorName } : null}
                onChange={(opt) => handleSelectService(idx, opt)}
                onSearch={(q) => searchServices(q, "airline")}
              />
            </div>
            <button
              onClick={() => remove(idx)}
              className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-400 hover:text-red-600 flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {sel.vendorId && (
            <div className="space-y-3">
              {/* Sector + prices read-only display */}
              <div className={cn("grid gap-2", hasAgent ? "grid-cols-3" : "grid-cols-2")}>
                <div>
                  <label className="text-[10px] text-slate-400 uppercase tracking-wide">Sector</label>
                  <p className="text-[12px] font-semibold text-slate-700 mt-0.5">{sel.sectorName ?? "—"}</p>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 uppercase tracking-wide">Selling Price (NPR)</label>
                  <input
                    type="number"
                    value={sel.sellingPrice}
                    onChange={(e) => update(idx, { sellingPrice: parseFloat(e.target.value) || 0 })}
                    className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white text-[12px] mt-0.5"
                  />
                </div>
                {hasAgent && (
                  <div>
                    <label className="text-[10px] text-slate-400 uppercase tracking-wide">Agent Price (NPR)</label>
                    <input
                      type="number"
                      value={sel.agentPrice ?? ""}
                      placeholder="—"
                      onChange={(e) =>
                        update(idx, { agentPrice: parseFloat(e.target.value) || null })
                      }
                      className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white text-[12px] mt-0.5"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ))}
      <button
        onClick={add}
        className="flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-800 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> Add Airline
      </button>
    </div>
  );
}

// ── Guide panel ───────────────────────────────────────────────────────────────

function GuidePanel({
  selections,
  onUpdate,
  groupSize,
}: {
  selections: ItineraryGuideSelection[];
  onUpdate: (s: ItineraryGuideSelection[]) => void;
  groupSize: number;
}) {
  const add = () =>
    onUpdate([
      ...selections,
      { serviceId: "", serviceName: "", paymentPerDay: 0, totalPrice: 0, currency: "USD" },
    ]);
  const remove = (idx: number) => onUpdate(selections.filter((_, i) => i !== idx));
  const update = (idx: number, partial: Partial<ItineraryGuideSelection>) => {
    onUpdate(selections.map((s, i) => (i === idx ? { ...s, ...partial } : s)));
  };

  const handleSelectService = async (idx: number, opt: SelectOption | null) => {
    if (!opt) {
      update(idx, { serviceId: "", serviceName: "", paymentPerDay: 0, totalPrice: 0 });
      return;
    }
    try {
      const res = await apiClient.get<ServiceForPlan>(`/services/${opt.id}`);
      const svc = res.data;
      const rate = svc.guideStaffRates?.[0];
      
      if (rate) {
        update(idx, {
          serviceId: opt.id,
          serviceName: opt.label,
          roleId: rate.roleId ?? null,
          roleName: rate.roleName ?? null,
          paymentPerDay: rate.paymentPerDay,
          totalPrice: rate.totalUsd,
          perPersonPrice: rate.totalUsd / Math.max(groupSize, 1),
          currency: "USD",
        });
      } else {
        update(idx, { serviceId: opt.id, serviceName: opt.label, paymentPerDay: 0, totalPrice: 0 });
      }
    } catch {
      update(idx, { serviceId: opt.id, serviceName: opt.label, paymentPerDay: 0, totalPrice: 0 });
    }
  };

  return (
    <div className="space-y-3">
      {selections.map((sel, idx) => (
        <div key={idx} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <SearchSelect
                placeholder="Select guide service…"
                value={sel.serviceId ? { id: sel.serviceId, label: sel.serviceName } : null}
                onChange={(opt) => handleSelectService(idx, opt)}
                onSearch={(q) => searchServices(q, "guide")}
              />
            </div>
            <button
              onClick={() => remove(idx)}
              className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-400 hover:text-red-600 flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {sel.serviceId && (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-slate-400">Role</label>
                <p className="text-[12px] font-semibold text-slate-700">{sel.roleName ?? "—"}</p>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Per Day</label>
                <input
                  type="number"
                  value={sel.paymentPerDay}
                  onChange={(e) => {
                    const ppd = parseFloat(e.target.value) || 0;
                    update(idx, { paymentPerDay: ppd, totalPrice: ppd });
                  }}
                  className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white text-[12px]"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Total</label>
                <p className="text-[12px] font-semibold text-slate-800">
                  ${sel.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          )}
        </div>
      ))}
      <button
        onClick={add}
        className="flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-800 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> Add Guide
      </button>
    </div>
  );
}

// ── Permit panel ──────────────────────────────────────────────────────────────

function PermitPanel({
  selections,
  onUpdate,
}: {
  selections: ItineraryPermitSelection[];
  onUpdate: (s: ItineraryPermitSelection[]) => void;
}) {
  const add = () =>
    onUpdate([...selections, { serviceId: "", serviceName: "", totalNpr: 0, totalUsd: 0 }]);
  const remove = (idx: number) => onUpdate(selections.filter((_, i) => i !== idx));
  const update = (idx: number, partial: Partial<ItineraryPermitSelection>) => {
    onUpdate(selections.map((s, i) => (i === idx ? { ...s, ...partial } : s)));
  };

  const handleSelectService = async (idx: number, opt: SelectOption | null) => {
    if (!opt) {
      update(idx, { serviceId: "", serviceName: "", totalNpr: 0, totalUsd: 0 });
      return;
    }
    try {
      const res = await apiClient.get<ServiceForPlan>(`/services/${opt.id}`);
      const svc = res.data;
      const rate = svc.permitRates?.[0];
      if (rate) {
        update(idx, {
          serviceId: opt.id,
          serviceName: opt.label,
          permitName: rate.name,
          totalNpr: rate.totalNpr,
          totalUsd: rate.totalUsd,
        });
      } else {
        update(idx, { serviceId: opt.id, serviceName: opt.label, totalNpr: 0, totalUsd: 0 });
      }
    } catch {
      update(idx, { serviceId: opt.id, serviceName: opt.label, totalNpr: 0, totalUsd: 0 });
    }
  };

  return (
    <div className="space-y-3">
      {selections.map((sel, idx) => (
        <div key={idx} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <SearchSelect
                placeholder="Select permit service…"
                value={sel.serviceId ? { id: sel.serviceId, label: sel.serviceName } : null}
                onChange={(opt) => handleSelectService(idx, opt)}
                onSearch={(q) => searchServices(q, "permit")}
              />
            </div>
            <button
              onClick={() => remove(idx)}
              className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-400 hover:text-red-600 flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {sel.serviceId && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400">Permit</label>
                <p className="text-[12px] font-semibold text-slate-700">{sel.permitName ?? "—"}</p>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Total (USD)</label>
                <p className="text-[12px] font-semibold text-slate-800">
                  ${sel.totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          )}
        </div>
      ))}
      <button
        onClick={add}
        className="flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-800 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> Add Permit
      </button>
    </div>
  );
}

// ── Activity panel ────────────────────────────────────────────────────────────

function ActivityPanel({
  selections,
  onUpdate,
  hasAgent,
}: {
  selections: ItineraryActivitySelection[];
  onUpdate: (s: ItineraryActivitySelection[]) => void;
  hasAgent: boolean;
}) {
  const add = () =>
    onUpdate([...selections, { activityId: "", activityName: "", currency: "NPR" }]);
  const remove = (idx: number) => onUpdate(selections.filter((_, i) => i !== idx));
  const update = (idx: number, partial: Partial<ItineraryActivitySelection>) => {
    onUpdate(selections.map((s, i) => (i === idx ? { ...s, ...partial } : s)));
  };

  return (
    <div className="space-y-3">
      {selections.map((sel, idx) => (
        <div key={idx} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <SearchSelect
                placeholder="Select activity…"
                value={sel.activityId ? { id: sel.activityId, label: sel.activityName } : null}
                onChange={(opt) =>
                  update(idx, { activityId: opt?.id ?? "", activityName: opt?.label ?? "" })
                }
                onSearch={searchActivities}
              />
            </div>
            <button
              onClick={() => remove(idx)}
              className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-400 hover:text-red-600 flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {sel.activityId && (
            <div className={cn("grid gap-2", hasAgent ? "grid-cols-2" : "grid-cols-1")}>
              <div>
                <label className="text-[10px] text-slate-400">Selling Price</label>
                <input
                  type="number"
                  value={sel.sellingPrice ?? ""}
                  onChange={(e) =>
                    update(idx, { sellingPrice: parseFloat(e.target.value) || null })
                  }
                  className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white text-[12px]"
                />
              </div>
              {hasAgent && (
                <div>
                  <label className="text-[10px] text-slate-400">Agent Price</label>
                  <input
                    type="number"
                    value={sel.agentPrice ?? ""}
                    onChange={(e) =>
                      update(idx, { agentPrice: parseFloat(e.target.value) || null })
                    }
                    className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white text-[12px]"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      <button
        onClick={add}
        className="flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-800 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> Add Activity
      </button>
    </div>
  );
}

// ── Day Overview panel ────────────────────────────────────────────────────────

function DayOverviewPanel({ day }: { day: ItineraryDay }) {
  const hotels     = (day.hotelSelections     ?? []).filter((s) => s.vendorId);
  const transports = (day.transportSelections ?? []).filter((s) => s.vendorId);
  const airlines   = (day.airlineSelections   ?? []).filter((s) => s.vendorId);
  const guides     = (day.guideSelections     ?? []).filter((s) => s.serviceId);
  const permits    = (day.permitSelections    ?? []).filter((s) => s.serviceId);
  const activities = (day.activitySelections  ?? []).filter((s) => s.activityId);
  const hasAny = hotels.length + transports.length + airlines.length + guides.length + permits.length + activities.length > 0;

  if (!hasAny) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center text-slate-400">
        <LayoutGrid className="w-8 h-8 mb-3 opacity-40" />
        <p className="text-[13px] font-medium">No items selected for this day yet.</p>
        <p className="text-[11px] mt-1">Use the tabs above to add hotels, transport, airlines, etc.</p>
      </div>
    );
  }

  const Section = ({
    title, icon: Icon, color, items,
  }: {
    title: string;
    icon: React.ElementType;
    color: string;
    items: { label: string; meta?: string; price?: string }[];
  }) => items.length === 0 ? null : (
    <div>
      <div className={cn("flex items-center gap-2 px-3 py-1.5 rounded-lg mb-2", color)}>
        <Icon className="w-3.5 h-3.5" />
        <span className="text-[12px] font-bold">{title}</span>
        <span className="ml-auto text-[10px] font-semibold opacity-60">{items.length}</span>
      </div>
      <div className="space-y-1 pl-1">
        {items.map((item, i) => (
          <div key={i} className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50">
            <div>
              <span className="text-[12px] font-medium text-slate-800">{item.label}</span>
              {item.meta && <span className="text-[11px] text-slate-400 ml-2">{item.meta}</span>}
            </div>
            {item.price && <span className="text-[12px] font-bold text-blue-700">{item.price}</span>}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <Section
        title="Hotels" icon={Hotel} color="bg-blue-50 text-blue-700"
        items={hotels.flatMap((h) => {
          const agentPricing = (h as any).agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
          const agentMarkup = agentPricing?.[0]?.markup ?? null;
          const agentLabel = agentPricing?.[0]?.agent ?? null;
          return h.rooms.length > 0
            ? h.rooms.map((r) => {
                const basePrice = r.fitPrice > 0 ? r.fitPrice : r.nettPayable;
                const price = r.agentPriceOverride != null
                  ? r.agentPriceOverride
                  : agentMarkup != null
                  ? basePrice * (1 + agentMarkup / 100)
                  : basePrice;
                return {
                  label: h.vendorName,
                  meta: r.roomTypeName + (agentLabel ? ` · ${agentLabel}` : ""),
                  price: `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                };
              })
            : [{ label: h.vendorName }];
        })}
      />
      <Section
        title="Transport" icon={Bus} color="bg-amber-50 text-amber-700"
        items={transports.map((t) => ({
          label: t.vendorName,
          meta: t.vehicleTypeName ? `${t.vehicleTypeName}${t.allVehicleRates && t.allVehicleRates.length > 1 ? ` (+${t.allVehicleRates.length - 1} more)` : ""}` : undefined,
          price: t.totalPrice ? `$${t.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined,
        }))}
      />
      <Section
        title="Airlines" icon={Plane} color="bg-sky-50 text-sky-700"
        items={airlines.map((a) => ({
          label: a.vendorName,
          meta: a.sectorName ?? undefined,
          price: a.sellingPrice ? `$${a.sellingPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined,
        }))}
      />
      <Section
        title="Guides" icon={UserCheck} color="bg-green-50 text-green-700"
        items={guides.map((g) => ({
          label: g.serviceName,
          meta: g.roleName ?? undefined,
          price: g.totalPrice ? `$${g.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined,
        }))}
      />
      <Section
        title="Permits" icon={FileText} color="bg-rose-50 text-rose-700"
        items={permits.map((p) => ({
          label: p.serviceName,
          meta: p.permitName ?? undefined,
          price: p.totalUsd ? `$${p.totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined,
        }))}
      />
      <Section
        title="Activities" icon={Activity} color="bg-violet-50 text-violet-700"
        items={activities.map((a) => ({
          label: a.activityName,
          price: a.sellingPrice ? `$${a.sellingPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined,
        }))}
      />
    </div>
  );
}

// ── Main DayAccordion ─────────────────────────────────────────────────────────

export function DayAccordion({
  day,
  isOpen,
  onToggle,
  onUpdate,
  groupSize,
  hasGitFit,
  hasAgent,
}: DayAccordionProps) {
  const [activeTab, setActiveTab] = useState<SectionTab>("overview");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(day.title ?? "");

  // Count filled selections per tab for badge display
  const counts: Record<SectionTab, number> = {
    overview:  0, // always shown, no badge needed
    hotel:     (day.hotelSelections     ?? []).filter((s) => s.vendorId).length,
    transport: (day.transportSelections ?? []).filter((s) => s.vendorId).length,
    airline:   (day.airlineSelections   ?? []).filter((s) => s.vendorId).length,
    guide:     (day.guideSelections     ?? []).filter((s) => s.serviceId).length,
    permit:    (day.permitSelections    ?? []).filter((s) => s.serviceId).length,
    activity:  (day.activitySelections  ?? []).filter((s) => s.activityId).length,
  };

  const handleTitleSave = () => {
    onUpdate({ ...day, title: titleDraft.trim() || null });
    setEditingTitle(false);
  };

  const totalSelections = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div id={`day-${day.dayNumber}`} className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
      {/* Header */}
      <div
        className={cn(
          "flex items-center gap-3 px-5 py-4 cursor-pointer transition-colors",
          isOpen ? "bg-blue-50 border-b border-blue-100" : "hover:bg-slate-50",
        )}
        onClick={onToggle}
      >
        <div
          className={cn(
            "w-8 h-8 rounded-xl flex items-center justify-center text-[12px] font-bold flex-shrink-0",
            isOpen ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600",
          )}
        >
          {day.dayNumber}
        </div>

        {/* Editable day title — stop propagation so click on title doesn't also toggle accordion */}
        <div className="flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
          {editingTitle ? (
            <div className="flex items-center gap-2">
              <input
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleTitleSave();
                  if (e.key === "Escape") {
                    setEditingTitle(false);
                    setTitleDraft(day.title ?? "");
                  }
                }}
                className="flex-1 h-7 px-2 rounded-lg border border-blue-300 bg-white text-[14px] font-semibold text-slate-800 focus:outline-none"
                placeholder={`Day ${day.dayNumber}`}
              />
              <button
                onClick={handleTitleSave}
                className="w-7 h-7 rounded-lg bg-blue-500 text-white flex items-center justify-center"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setEditingTitle(false);
                  setTitleDraft(day.title ?? "");
                }}
                className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div
              className="flex items-center gap-2 group/title cursor-pointer"
              onClick={() => setEditingTitle(true)}
            >
              <span className="text-[14px] font-semibold text-slate-800">
                {day.title || `Day ${day.dayNumber}`}
              </span>
              <Edit2 className="w-3 h-3 text-slate-300 group-hover/title:text-slate-500 transition-colors" />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {totalSelections > 0 && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
              {totalSelections} item{totalSelections !== 1 ? "s" : ""}
            </span>
          )}
          <ChevronDown
            className={cn(
              "w-4 h-4 text-slate-400 transition-transform duration-200",
              isOpen && "rotate-180",
            )}
          />
        </div>
      </div>

      {/* Accordion content */}
      {isOpen && (
        <div className="p-5">
          {/* Section tabs */}
          <div className="flex items-center gap-1 mb-5 overflow-x-auto pb-1">
            {SECTION_TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "flex items-center gap-1.5 h-8 px-3 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-all flex-shrink-0",
                  activeTab === id
                    ? "bg-slate-900 text-white"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-700",
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
                {counts[id] > 0 && (
                  <span
                    className={cn(
                      "text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center",
                      activeTab === id ? "bg-white/25 text-white" : "bg-blue-100 text-blue-600",
                    )}
                  >
                    {counts[id]}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Panel content */}
          {activeTab === "overview" && (
            <DayOverviewPanel day={day} />
          )}
          {activeTab === "hotel" && (
            <HotelPanel
              selections={day.hotelSelections ?? []}
              onUpdate={(s) => onUpdate({ ...day, hotelSelections: s })}
              hasGitFit={hasGitFit}
              hasAgent={hasAgent}
            />
          )}
          {activeTab === "transport" && (
            <TransportPanel
              selections={day.transportSelections ?? []}
              onUpdate={(s) => onUpdate({ ...day, transportSelections: s })}
              groupSize={groupSize}
            />
          )}
          {activeTab === "airline" && (
            <AirlinePanel
              selections={day.airlineSelections ?? []}
              onUpdate={(s) => onUpdate({ ...day, airlineSelections: s })}
              hasAgent={hasAgent}
            />
          )}
          {activeTab === "guide" && (
            <GuidePanel
              selections={day.guideSelections ?? []}
              onUpdate={(s) => onUpdate({ ...day, guideSelections: s })}
              groupSize={groupSize}
            />
          )}
          {activeTab === "permit" && (
            <PermitPanel
              selections={day.permitSelections ?? []}
              onUpdate={(s) => onUpdate({ ...day, permitSelections: s })}
            />
          )}
          {activeTab === "activity" && (
            <ActivityPanel
              selections={day.activitySelections ?? []}
              onUpdate={(s) => onUpdate({ ...day, activitySelections: s })}
              hasAgent={hasAgent}
            />
          )}
        </div>
      )}
    </div>
  );
}