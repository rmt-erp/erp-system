'use client';

// services/components/ServiceAgentTab.tsx
// Agent pricing tab for the ServiceDetailPage.
// Shows per-agent selling prices calculated as: Selling = Nett × (1 + Markup%)
// Mirrors the pattern in vendors/components/vendorDetail/AgentTab.tsx
//
// Props:
//   service     — the full service object (Service from serviceApi)
//   usdRate     — current NPR/USD exchange rate (or null)
//
// The tab renders one collapsible card per configured agent.
// Each card shows the relevant pricing grid for the service category:
//   Transport   → grid of vehicle × service with per-person / reservation columns
//   Airline V2  → sector table with economy / business nett vs selling
//   Guide/Staff → table of role rows with nett (paymentPerDay) vs selling
//   Permit      → table of permit entries with selling USD (= base × (1+svcMarkup%))
//                 as nett, then agent markup layered on top — always in USD

import React, { useState } from 'react';
import { Users, ChevronDown, ChevronUp, Truck, Plane, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Service, ServiceAgentPricingRecord } from '@/lib/api/serviceApi';

// ── Helpers ───────────────────────────────────────────────────────────────────

function calcSelling(nett: number, markupPct: number): number {
  if (!nett) return 0;
  return Math.ceil(nett * (1 + markupPct / 100));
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

function SellingCell({ nett, markupPct, currency }: { nett: number; markupPct: number; currency: string }) {
  if (!nett) return (
    <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-300 border border-slate-100">—</div>
  );
  const selling = calcSelling(nett, markupPct);
  return (
    <div className="rounded px-2 py-1.5 text-center bg-violet-50 border border-violet-200">
      <div className="text-xs font-bold text-violet-700 tabular-nums">
        {getCurrSymbol(currency)} {selling.toLocaleString()}
      </div>
    </div>
  );
}

// ── Transport grid ────────────────────────────────────────────────────────────

function AgentTransportSection({ service, markupPct }: { service: Service; markupPct: number }) {
  const rates: any[] = (service.transportVendorRates ?? []) as any[];

  if (!rates.length) {
    return <p className="text-xs text-stone-400 py-4 text-center">No transport rates configured.</p>;
  }

  // Group by serviceName
  const serviceGroups = new Map<string, any[]>();
  for (const r of rates) {
    const key = r.serviceName ?? 'Unnamed';
    if (!serviceGroups.has(key)) serviceGroups.set(key, []);
    serviceGroups.get(key)!.push(r);
  }

  return (
    <div className="space-y-4">
      {Array.from(serviceGroups.entries()).map(([svcName, rows]) => (
        <div key={svcName} className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-3 py-2 bg-stone-50 border-b border-stone-200">
            <span className="text-xs font-semibold text-stone-700">{svcName}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-stone-100">
                  <th className="text-left px-3 py-2 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Vehicle</th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Nett (USD)</th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Agent Selling</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-50">
                {rows.map((r: any, i: number) => {
                  const nett = r.totalUsd ?? 0;
                  return (
                    <tr key={i}>
                      <td className="px-3 py-2 text-stone-700 font-medium">{r.vehicleTypeName ?? '—'}</td>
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

function AgentAirlineSection({ service, markupPct }: { service: Service; markupPct: number }) {
  const av2 = (service as any).airlineV2 as any;
  if (!av2?.sectors?.length) {
    return <p className="text-xs text-stone-400 py-4 text-center">No airline sectors configured.</p>;
  }

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Sector</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Eco Nett</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Eco Selling</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Biz Nett</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Biz Selling</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-50">
            {av2.sectors.map((s: any, i: number) => {
              const ecoNett = s.economyNett ?? s.economySellingNPR ?? 0;
              const bizNett = s.businessNett ?? s.businessSellingNPR ?? 0;
              const curr    = s.currency ?? 'NPR';
              return (
                <tr key={i}>
                  <td className="px-3 py-2 text-stone-700 font-medium">{s.sectorName ?? '—'}</td>
                  <td className="px-3 py-2 text-right"><NettCell value={ecoNett} currency={curr} /></td>
                  <td className="px-3 py-2 text-right"><SellingCell nett={ecoNett} markupPct={markupPct} currency={curr} /></td>
                  <td className="px-3 py-2 text-right"><NettCell value={bizNett} currency={curr} /></td>
                  <td className="px-3 py-2 text-right"><SellingCell nett={bizNett} markupPct={markupPct} currency={curr} /></td>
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

function AgentGuideSection({ service, markupPct }: { service: Service; markupPct: number }) {
  const rates = (service.guideStaffRates ?? []) as any[];
  if (!rates.length) {
    return <p className="text-xs text-stone-400 py-4 text-center">No guide/staff rates configured.</p>;
  }

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Role</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Nett / day (NPR)</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Agent Selling</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-50">
            {rates.map((r: any, i: number) => {
              const nett = r.paymentPerDay ?? 0;
              return (
                <tr key={i}>
                  <td className="px-3 py-2 text-stone-700 font-medium">{r.roleName ?? `Role ${i + 1}`}</td>
                  <td className="px-3 py-2 text-right"><NettCell value={nett} currency="NPR" /></td>
                  <td className="px-3 py-2 text-right"><SellingCell nett={nett} markupPct={markupPct} currency="NPR" /></td>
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
// Permits are always priced in USD.
// The "nett" shown to the agent is the service's selling price (totalUsd),
// which already incorporates the service-level markup (base × (1 + svcMarkup%)).
// The agent markup then compounds on top of that USD amount.

function AgentPermitSection({ service, markupPct }: { service: Service; markupPct: number }) {
  const rates = (service.permitRates ?? []) as any[];
  if (!rates.length) {
    return <p className="text-xs text-stone-400 py-4 text-center">No permit rates configured.</p>;
  }

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th className="text-left  px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Permit</th>
              {/* "Selling (USD)" = the service's own selling price, used as nett for agent calc */}
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wide">Selling (USD)</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Agent Selling (USD)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-50">
            {rates.map((r: any, i: number) => {
              // totalUsd is already the service selling price, correctly converted to USD
              // (base × markup, and ÷ usdRate when the group's base price is in NPR).
              // We never use basePrice here — it may be in NPR and isn't converted or markup-applied.
              const baseUsd = r.totalUsd ?? 0;
              return (
                <tr key={i}>
                  <td className="px-3 py-2 text-stone-700 font-medium">{r.name ?? `Permit ${i + 1}`}</td>
                  <td className="px-3 py-2 text-right">
                    <NettCell value={baseUsd} currency="USD" />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <SellingCell nett={baseUsd} markupPct={markupPct} currency="USD" />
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
}: {
  agent: ServiceAgentPricingRecord | null; // null = "Base (No Agent)"
  service: Service;
  catName: string;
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
          {catName === 'Transport'     && <AgentTransportSection service={service} markupPct={markupPct} />}
          {catName === 'Airline'       && <AgentAirlineSection   service={service} markupPct={markupPct} />}
          {catName === 'Guide / Staff' && <AgentGuideSection     service={service} markupPct={markupPct} />}
          {catName === 'Permit'        && <AgentPermitSection    service={service} markupPct={markupPct} />}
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

export function ServiceAgentTab({ service }: { service: Service }) {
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
        <AgentCard agent={null} service={service} catName={catName} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Formula legend */}
      <div className="flex flex-wrap items-center gap-4 px-4 py-3 bg-white border border-stone-200 rounded-xl">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-violet-200 border border-violet-300" />
          <span className="text-[11px] font-medium text-violet-600">Selling = Nett × (1 + Markup%)</span>
        </div>
      </div>

      {/* One card per agent */}
      {agentPricing.map((agent, idx) => (
        <AgentCard key={agent.id ?? idx} agent={agent} service={service} catName={catName} />
      ))}
    </div>
  );
}