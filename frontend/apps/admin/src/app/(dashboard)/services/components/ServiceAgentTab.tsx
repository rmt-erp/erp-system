'use client';

// services/components/ServiceAgentTab.tsx
// Agent pricing tab for the ServiceDetailPage.
// Shows per-agent selling prices calculated as: Selling = Nett (USD) × (1 + Markup%)
// Mirrors the pattern in vendors/components/vendorDetail/AgentTab.tsx
//
// Props:
//   service     — the full service object (Service from serviceApi)
//   usdRate     — current NPR/USD exchange rate (or null)
//
// IMPORTANT — what counts as "Nett" here:
// The nett used for the agent calculation is always the *pure base rate* entered
// when the service was created — i.e. the raw baseRate / basePrice / paymentPerDay
// field — converted to USD using usdRate. It deliberately EXCLUDES the service's
// own group markup (vehicleMarkup / markupPercentage) that's baked into totalUsd.
// So:
//   • Agent markup 0%   → shown price = pure base rate converted to USD, nothing else.
//   • Agent markup N%   → shown price = baseUsd × (1 + N / 100)
//
// The tab renders one collapsible card per configured agent.
// Each card shows the relevant pricing grid for the service category:
//   Transport   → grid of vehicle × service, base rate (USD) vs agent selling
//   Airline V2  → sector table with RMT price (or selling price) vs agent selling
//   Guide/Staff → table of role rows with base rate/day (USD) vs agent selling
//                 (agent selling for guides INCLUDES VAT — see calcSellingWithVat)
//   Permit      → table of permit entries with base price (USD) vs agent selling

import React, { useState } from 'react';
import { Users, ChevronDown, ChevronUp, Truck, Plane, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Service, ServiceAgentPricingRecord } from '@/lib/api/serviceApi';
import { useIsSales } from '@/hooks/use-is-sales';
import type { AirlineV2 } from './Servicesharedairlinev2';
import { calcAirlineSectorPrices, isFlatUsdAirline, DEFAULT_FLAT_MARKUP_PCT } from './Servicesharedairlinev2';

// ── Helpers ───────────────────────────────────────────────────────────────────

function calcSelling(nett: number, markupPct: number): number {
  if (!nett) return 0;
  return Math.ceil(nett * (1 + markupPct / 100));
}

/**
 * Guide / Staff agent selling price: base (USD) × (1 + agent markup%) × (1 + VAT%),
 * rounded UP once at the end. Must stay identical to calcGuideAgentSellingUsd in
 * itinerary/components/ResolvePricing.ts (and the backend resolve-pricing.util.ts)
 * so the Service page and the itinerary costing sheet always show the same figure.
 */
function calcSellingWithVat(nett: number, markupPct: number, vatPct: number): number {
  if (!nett) return 0;
  const raw = nett * (1 + markupPct / 100) * (1 + vatPct / 100);
  return Math.ceil(Math.round(raw * 1e6) / 1e6); // round(…,6) strips float noise before ceil
}

/**
 * Converts a raw base-rate value (entered in NPR when the service was created)
 * into USD using the current exchange rate. This is the "pure base rate" —
 * no group markup of any kind is applied here.
 * Returns 0 when usdRate isn't available yet, so the UI can show a placeholder.
 */
function toBaseUsd(value: number, usdRate: number | null | undefined): number {
  if (!value || !usdRate || usdRate <= 0) return 0;
  return Math.round((value / usdRate) * 100) / 100;
}

/**
 * Transport agent "nett" = baseRate × vehicleMarkup × (km, or 1 if not
 * KM-based) — converted to USD. This intentionally mirrors the pricing
 * matrix's formula EXCEPT for one factor: it deliberately EXCLUDES
 * partnerMargin (the service's own partner/group markup, i.e.
 * defaultPartnerMargin = selectedGroup.markupPercentage), because that's a
 * group-level markup, not something that should be baked into what an agent
 * is charged before their own agent markup is applied.
 *
 * Matrix formula (includes group markup — do NOT reuse totalUsd here):
 *   totalNpr = baseRate × vehicleMarkup × km × (1 + partnerMargin / 100)
 *   totalUsd = ceil(totalNpr / usdRate)
 *
 * Agent nett formula (this function — group markup stripped out):
 *   nettNpr = baseRate × vehicleMarkup × km
 *   nett    = ceil(nettNpr / usdRate)
 *
 * Agent selling price is then: ceil(nett × (1 + agentMarkup / 100))
 */
function resolveTransportNettUsd(r: any, usdRate: number | null | undefined): number {
  const base = Number(r.baseRate ?? r.perPersonBaseRate ?? r.reservationBaseRate ?? 0);
  if (!base || !usdRate || usdRate <= 0) return 0;
  const vehicleMult = Number(r.vehicleMarkup ?? 1) || 1;
  const km = r.partnerType === 'RATE_WITH_KM' ? (r.km && r.km > 0 ? Number(r.km) : 1) : 1;
  const nettNpr = base * vehicleMult * km; // no partnerMargin / group markup factor
  return Math.ceil(nettNpr / usdRate);
}

/** RMT price exists only for commission airlines priced per sector with VAT (local / foreigner). */
function isRmtAirline(av2: AirlineV2 | null | undefined): boolean {
  return av2?.serviceType === 'commission' && !isFlatUsdAirline(av2.airlineType);
}

function getCurrSymbol(currency: string): string {
  const map: Record<string, string> = {
    USD: '$', EUR: '€', GBP: '£', NPR: 'रू', INR: '₹', AUD: 'A$', CAD: 'C$',
  };
  return map[currency?.toUpperCase()] ?? currency ?? '';
}

// ── Cell components ───────────────────────────────────────────────────────────

function NettCell({ value, currency }: { value: number; currency: string }) {
  if (!value) return (
    <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-300 border border-slate-100">—</div>
  );
  return (
    <div className="rounded px-2 py-1.5 text-xs text-center bg-stone-50 text-stone-600 border border-stone-200 font-medium tabular-nums">
      {getCurrSymbol(currency)} {value.toLocaleString()}
    </div>
  );
}

function SellingCell({ nett, markupPct, currency, vatPct = 0, exact = false }: { nett: number; markupPct: number; currency: string; vatPct?: number; exact?: boolean }) {
  if (!nett) return (
    <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-300 border border-slate-100">—</div>
  );
  // vatPct is only passed by the Guide / Staff grid; every other category keeps the original formula.
  // `exact` (Airline only) strips float noise before rounding up, so e.g. 100 + 10% stays 110.
  const selling = vatPct > 0 || exact ? calcSellingWithVat(nett, markupPct, vatPct) : calcSelling(nett, markupPct);
  return (
    <div className="rounded px-2 py-1.5 text-center bg-violet-50 border border-violet-200">
      <div className="text-xs font-bold text-violet-700 tabular-nums">
        {getCurrSymbol(currency)} {selling.toLocaleString()}
      </div>
      {vatPct > 0 && (
        <div className="text-[9px] font-medium text-violet-400 mt-0.5">incl. {vatPct}% VAT</div>
      )}
    </div>
  );
}

function NoUsdRateNotice() {
  return (
    <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">
      No USD exchange rate is set yet — base rates can't be converted to USD, so agent pricing can't be shown.
    </p>
  );
}

// ── Transport grid ────────────────────────────────────────────────────────────

function AgentTransportSection({ service, markupPct, usdRate }: { service: Service; markupPct: number; usdRate: number | null }) {
  const rates: any[] = (service.transportVendorRates ?? []) as any[];

  if (!rates.length) {
    return <p className="text-xs text-stone-400 py-4 text-center">No transport rates configured.</p>;
  }

  // Group by serviceName + validity period (a service can have several validity periods),
  // newest validity first inside each service.
  const serviceGroups = new Map<string, any[]>();
  for (const r of rates) {
    const key = `${r.serviceName ?? 'Unnamed'}\u0001${r.validFrom ?? ''}\u0001${r.validUntil ?? ''}`;
    if (!serviceGroups.has(key)) serviceGroups.set(key, []);
    serviceGroups.get(key)!.push(r);
  }
  const byName = new Map<string, [string, any[]][]>();
  serviceGroups.forEach((rows, key) => {
    const name = rows[0].serviceName ?? 'Unnamed';
    const list = byName.get(name);
    if (list) list.push([key, rows]); else byName.set(name, [[key, rows]]);
  });
  const orderedGroups: [string, any[]][] = [];
  byName.forEach(list => {
    list.sort((x, y) =>
      String(y[1][0].validFrom ?? '').localeCompare(String(x[1][0].validFrom ?? ''))
      || String(y[1][0].validUntil ?? '').localeCompare(String(x[1][0].validUntil ?? '')));
    orderedGroups.push(...list);
  });

  return (
    <div className="space-y-4">
      {!usdRate && <NoUsdRateNotice />}
      {orderedGroups.map(([groupKey, rows]) => (
        <div key={groupKey} className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 bg-stone-50 border-b border-stone-200">
            <span className="text-xs font-semibold text-stone-700">{rows[0].serviceName ?? 'Unnamed'}</span>
            {(rows[0].validFrom || rows[0].validUntil) && (
              <span className="text-[10px] text-stone-400 font-mono">
                {rows[0].validFrom ?? '?'} → {rows[0].validUntil ?? '?'}
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-stone-100">
                  <th className="text-left px-3 py-2 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Vehicle</th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Base (USD)</th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Agent Selling</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-50">
                {rows.map((r: any, i: number) => {
                  // nett = baseRate × vehicleMarkup × km (no group/partner markup) → USD
                  const nett = resolveTransportNettUsd(r, usdRate);
                  const isKmBased = r.partnerType === 'RATE_WITH_KM' && r.km != null;
                  const vehicleMult = Number(r.vehicleMarkup ?? 1);
                  return (
                    <tr key={i}>
                      <td className="px-3 py-2 text-stone-700 font-medium">
                        {r.vehicleTypeName ?? '—'}
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {vehicleMult > 0 && (
                            <span className="text-[9px] font-medium text-stone-400">×{vehicleMult.toFixed(2)} multiplier</span>
                          )}
                          {isKmBased && (
                            <span className="text-[9px] font-medium text-amber-600 bg-amber-50 border border-amber-200 rounded px-1 py-0.5">
                              {r.km} km
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <NettCell value={nett} currency="USD" />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <SellingCell nett={nett} markupPct={markupPct} currency="USD" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Airline V2 grid ───────────────────────────────────────────────────────────
// The agent's markup is applied to:
//   • commission airlines (local / foreigner) → the RMT price
//   • everything else (non-commission, international, charter) → the selling price,
//     because those have no commission and therefore no RMT price.
// Calculated live with calcAirlineSectorPrices, so it always matches the fare table.

function AgentAirlineSection({ service, markupPct, usdRate }: { service: Service; markupPct: number; usdRate: number | null }) {
  const isSales = useIsSales();   // Sales dept: no cost (RMT / Selling price) column
  const av2 = (service as any).airlineV2 as AirlineV2 | null | undefined;
  if (!av2?.sectors?.length) {
    return <p className="text-xs text-stone-400 py-4 text-center">No airline sectors configured.</p>;
  }

  const { airlineType } = av2;
  const useRmt   = isRmtAirline(av2);
  const curr     = airlineType === 'local' ? 'NPR' : 'USD';
  const baseName = useRmt ? 'RMT price' : 'Selling price';

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Sector</th>
              {!isSales && <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">{baseName}</th>}
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Agent Selling</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-50">
            {av2.sectors.map((s, i) => {
              const calc = calcAirlineSectorPrices({
                baseFareRate:      s.baseFareRate,
                fuelSurchargeRate: s.fuelSurchargeRate,
                airportTaxRate:    s.airportTaxRate,
                vatPct:            s.vatRateSnapshot ?? av2.vatRate ?? 13,
                markupPct:         isFlatUsdAirline(airlineType)
                  ? (s.markupPct ?? av2.markupPct ?? DEFAULT_FLAT_MARKUP_PCT)
                  : (av2.markupPct ?? 0),
                usdRate,
                airlineType,
              });
              const nett = curr === 'NPR'
                ? (useRmt ? calc.rmtPriceNPR : calc.sellingNPR)
                : (useRmt ? calc.rmtPriceUSD : calc.sellingUSD);
              // Local fares are in NPR — also show the USD equivalent when a rate is set.
              const nettUsd = curr === 'NPR' ? (useRmt ? calc.rmtPriceUSD : calc.sellingUSD) : 0;
              return (
                <tr key={s.id ?? i}>
                  <td className="px-3 py-2 text-stone-700 font-medium">
                    {s.sectorName || '—'}
                    {(s.validFrom || s.validUntil) && (
                      <div className="text-[9px] font-mono font-normal text-stone-400">
                        {s.validFrom ?? '?'} → {s.validUntil ?? '?'}
                      </div>
                    )}
                  </td>
                  {!isSales && (
                    <td className="px-3 py-2 text-right">
                      <NettCell value={nett} currency={curr} />
                      {nettUsd > 0 && <div className="text-[9px] text-stone-400 mt-0.5">≈ $ {nettUsd.toLocaleString()}</div>}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right">
                    <SellingCell nett={nett} markupPct={markupPct} currency={curr} exact />
                    {nettUsd > 0 && (
                      <div className="text-[9px] text-violet-400 mt-0.5">≈ $ {calcSellingWithVat(nettUsd, markupPct, 0).toLocaleString()}</div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Guide/Staff grid ──────────────────────────────────────────────────────────

function AgentGuideSection({ service, markupPct, usdRate, vatRate }: { service: Service; markupPct: number; usdRate: number | null; vatRate: number | null }) {
  const isSales = useIsSales();   // Sales dept: no Base Rate / day (USD) column
  const rates = (service.guideStaffRates ?? []) as any[];
  if (!rates.length) {
    return <p className="text-xs text-stone-400 py-4 text-center">No guide/staff rates configured.</p>;
  }

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      {!usdRate && <div className="p-3"><NoUsdRateNotice /></div>}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Role</th>
              {!isSales && <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Base Rate / day (USD)</th>}
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Agent Selling</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-50">
            {rates.map((r: any, i: number) => {
              // Pure base rate as entered (NPR/day), excluding the service's own group markup.
              const nett = toBaseUsd(r.paymentPerDay ?? 0, usdRate);
              // VAT: the % saved on the row when it was created, else the current Financial
              // Policy rate (same fallback the Guide / Staff rate table uses on this page).
              const vatPct = Number(r.vatRateSnapshot ?? vatRate ?? 13) || 0;
              return (
                <tr key={i}>
                  <td className="px-3 py-2 text-stone-700 font-medium">{r.roleName ?? `Role ${i + 1}`}</td>
                  {!isSales && <td className="px-3 py-2 text-right"><NettCell value={nett} currency="USD" /></td>}
                  <td className="px-3 py-2 text-right"><SellingCell nett={nett} markupPct={markupPct} currency="USD" vatPct={vatPct} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Permit grid ───────────────────────────────────────────────────────────────
// Agent selling is always shown in USD. The "nett" used depends on each
// permit row's own `isUsd` flag (set from the row's partner group at save
// time — see buildPermitServicePayload):
//   • isUsd === true  → basePrice is ALREADY in USD. Use it as-is, no conversion.
//   • isUsd === false → basePrice is in NPR. Convert to USD using usdRate.
// It deliberately excludes the service's own group markup (markupPercentage /
// totalUsd), so an agent with 0% markup sees exactly the base rate and nothing else.

function AgentPermitSection({ service, markupPct, usdRate }: { service: Service; markupPct: number; usdRate: number | null }) {
  const isSales = useIsSales();   // Sales dept: no Base (USD) column
  const rates = (service.permitRates ?? []) as any[];
  if (!rates.length) {
    return <p className="text-xs text-stone-400 py-4 text-center">No permit rates configured.</p>;
  }

  // Only rows priced in NPR actually need the USD rate to be set.
  const hasUnconvertibleRow = rates.some((r: any) => !r.isUsd) && !usdRate;

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      {hasUnconvertibleRow && <div className="p-3"><NoUsdRateNotice /></div>}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th className="text-left  px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Permit</th>
              {/* "Base (USD)" = the permit's pure base price, in USD — used as nett for agent calc */}
              {!isSales && <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Base (USD)</th>}
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Agent Selling (USD)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-50">
            {rates.map((r: any, i: number) => {
              // basePrice is the raw base rate entered when the permit row was created.
              // We never use totalUsd here — that already has the service's own group markup baked in.
              const nett = r.isUsd
                ? Number(r.basePrice ?? 0)              // already USD — no conversion
                : toBaseUsd(r.basePrice ?? 0, usdRate);  // NPR — convert using live rate
              return (
                <tr key={i}>
                  <td className="px-3 py-2 text-stone-700 font-medium">{r.name ?? `Permit ${i + 1}`}</td>
                  {!isSales && (
                    <td className="px-3 py-2 text-right">
                      <NettCell value={nett} currency="USD" />
                    </td>
                  )}
                  <td className="px-3 py-2 text-right">
                    <SellingCell nett={nett} markupPct={markupPct} currency="USD" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Per-agent collapsible card ────────────────────────────────────────────────

function AgentCard({
  agent,
  service,
  catName,
  usdRate,
  vatRate = null,
}: {
  agent: ServiceAgentPricingRecord | null; // null = "Base (No Agent)"
  service: Service;
  catName: string;
  usdRate: number | null;
  /** VAT % from Settings → Financial Policy — only used by the Guide / Staff grid. */
  vatRate?: number | null;
}) {
  const [open, setOpen] = useState(true);
  const markupPct = agent ? Number(agent.markup ?? 0) : 0;
  const label     = agent ? (agent.agent || 'Unnamed Agent') : 'Base (No Agent)';

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      {/* Card header */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 bg-white hover:bg-stone-50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-full bg-violet-100 flex items-center justify-center shrink-0">
            <Users className="w-3.5 h-3.5 text-violet-600" />
          </div>
          <div className="text-left">
            <p className="text-sm font-semibold text-stone-800">{label}</p>
            {agent && (
              <p className="text-[10px] text-stone-400">
                {agent.currency} · {agent.markup}% markup
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {agent && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-violet-50 border border-violet-200 rounded-lg">
              <span className="text-[11px] font-semibold text-violet-700">×{(1 + markupPct / 100).toFixed(2)}</span>
            </div>
          )}
          {open
            ? <ChevronUp className="w-4 h-4 text-stone-400" />
            : <ChevronDown className="w-4 h-4 text-stone-400" />}
        </div>
      </button>

      {/* Card body */}
      {open && (
        <div className="px-4 pb-4 pt-1 border-t border-stone-100 bg-stone-50/30">
          {catName === 'Transport'     && <AgentTransportSection service={service} markupPct={markupPct} usdRate={usdRate} />}
          {catName === 'Airline'       && <AgentAirlineSection   service={service} markupPct={markupPct} usdRate={usdRate} />}
          {catName === 'Guide / Staff' && <AgentGuideSection     service={service} markupPct={markupPct} usdRate={usdRate} vatRate={vatRate} />}
          {catName === 'Permit'        && <AgentPermitSection    service={service} markupPct={markupPct} usdRate={usdRate} />}
          {catName === 'Activities'    && (
            <p className="text-xs text-stone-400 py-4 text-center">
              Agent pricing display is not applicable for Activities services.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main exported tab ─────────────────────────────────────────────────────────

export function ServiceAgentTab({ service, usdRate = null, vatRate = null }: { service: Service; usdRate?: number | null; vatRate?: number | null }) {
  const agentPricing: ServiceAgentPricingRecord[] = (service.agentPricing ?? []) as ServiceAgentPricingRecord[];
  const catName = service.category?.name ?? '';

  if (agentPricing.length === 0) {
    return (
      <div className="space-y-4">
        {/* Info banner */}
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Users className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-amber-800">No agent pricing configured</p>
            <p className="text-[11px] text-amber-600 mt-0.5">
              Add agent-specific markup rules when editing this service to see calculated selling prices here.
            </p>
          </div>
        </div>
        {/* Base (no markup) preview */}
        <AgentCard agent={null} service={service} catName={catName} usdRate={usdRate} vatRate={vatRate} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Formula legend */}
      <div className="flex flex-wrap items-center gap-4 px-4 py-3 bg-white border border-stone-200 rounded-xl">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-violet-200 border border-violet-300" />
          <span className="text-[11px] font-medium text-violet-600">
            {catName === 'Guide / Staff'
              ? 'Selling = Base Rate (USD) × (1 + Markup%) × (1 + VAT%)'
              : catName === 'Airline'
                ? `Selling = ${isRmtAirline((service as any).airlineV2) ? 'RMT price' : 'Selling price'} × (1 + Markup%)`
                : 'Selling = Base Rate (USD) × (1 + Markup%)'}
          </span>
        </div>
      </div>

      {/* One card per agent */}
      {agentPricing.map((agent, idx) => (
        <AgentCard key={agent.id ?? idx} agent={agent} service={service} catName={catName} usdRate={usdRate} vatRate={vatRate} />
      ))}
    </div>
  );
}