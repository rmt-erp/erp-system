'use client';

// ─────────────────────────────────────────────────────────────────────────────
// TransportPricingTab — vendor detail page drop-in
//
// Identical matrix layout to ServiceDetailPage's TransportPricingTab (doc 12):
// rows = services, columns = vehicle types, cells show Base NPR + Total USD.
//
// Props:
//   rates              — vendor.transportVendorRates (own rates, usually empty)
//   linkedServiceVendor — merged linked-service object built in VendorDetailPage
// ─────────────────────────────────────────────────────────────────────────────

import { Truck } from 'lucide-react';
import { cn } from '@/lib/utils';

const PT_LABELS: Record<string, string> = {
  FLAT_RATE:     'Flat Rate',
  RATE_WITH_KM:  'Rate with KM',
  LOCAL_VEHICLE: 'Local Vehicle (Per Person)',
};
const PT_BADGE: Record<string, string> = {
  FLAT_RATE:     'bg-violet-50 text-violet-700 border-violet-200',
  RATE_WITH_KM:  'bg-amber-50  text-amber-700  border-amber-200',
  LOCAL_VEHICLE: 'bg-sky-50    text-sky-700    border-sky-200',
};

interface RateRow {
  id?: string;
  serviceName?: string;
  vehicleTypeId?: string;
  vehicleTypeName?: string;
  vehicleMarkup?: number;
  partnerType?: string;
  baseRate?: number;
  partnerMargin?: number;
  km?: number | null;
  totalUsd?: number;
}

interface Props {
  rates: RateRow[];
  linkedServiceVendor?: any | null;
}

export function TransportPricingTab({ rates, linkedServiceVendor }: Props) {
  // Prefer linked-service rates; fall back to own
  const displayRates: RateRow[] = (linkedServiceVendor?.transportVendorRates?.length ?? 0) > 0
    ? linkedServiceVendor.transportVendorRates
    : rates;

  // ── Linked service banner ─────────────────────────────────────────────────
  const LinkedBanner = linkedServiceVendor ? (
    <div className="flex items-center gap-3 p-4 bg-violet-50 border border-violet-200 rounded-2xl mb-4">
      <div className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center shrink-0">
        <Truck className="w-4 h-4 text-white" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-violet-900">
          Linked Service{(linkedServiceVendor.name ?? '').includes(',') ? 's' : ''}
        </p>
        <p className="text-sm font-semibold text-violet-800 truncate">{linkedServiceVendor.name}</p>
        {linkedServiceVendor.city && (
          <p className="text-[11px] text-violet-600">{linkedServiceVendor.city}</p>
        )}
      </div>
      {linkedServiceVendor.code && (
        <span className="text-[10px] font-mono text-violet-500 bg-violet-100 px-2 py-1 rounded border border-violet-200 shrink-0">
          {linkedServiceVendor.code}
        </span>
      )}
    </div>
  ) : null;

  // ── Empty state ───────────────────────────────────────────────────────────
  if (!displayRates || displayRates.length === 0) {
    return (
      <div className="space-y-4">
        {LinkedBanner}
        <div className="flex flex-col items-center justify-center py-16 gap-3 border-2 border-dashed border-stone-200 rounded-2xl">
          <Truck className="w-10 h-10 text-stone-200" />
          <p className="text-sm font-semibold text-stone-400">No transport pricing configured</p>
          <p className="text-xs text-stone-300 text-center max-w-xs">
            {linkedServiceVendor
              ? 'The linked service has no transport rates yet. Add rates from the service page.'
              : 'Link a transport service from the vendor edit page to display its pricing here.'}
          </p>
        </div>
      </div>
    );
  }

  // ── Build vehicle columns (insertion order) ───────────────────────────────
  const vehicleColMap = new Map<string, { id: string; name: string; markup: number }>();
  for (const r of displayRates) {
    const id = r.vehicleTypeId ?? r.vehicleTypeName ?? '';
    if (id && !vehicleColMap.has(id)) {
      vehicleColMap.set(id, {
        id,
        name:   r.vehicleTypeName ?? id,
        markup: r.vehicleMarkup ?? 0,
      });
    }
  }
  const vehicleCols = Array.from(vehicleColMap.values());

  // ── Group by serviceName ──────────────────────────────────────────────────
  const serviceGroups = new Map<string, RateRow[]>();
  for (const r of displayRates) {
    const key = r.serviceName ?? 'Unnamed Service';
    if (!serviceGroups.has(key)) serviceGroups.set(key, []);
    serviceGroups.get(key)!.push(r);
  }
  const serviceList = Array.from(serviceGroups.keys());

  const getCell = (serviceName: string, vehicleId: string) =>
    displayRates.find(r =>
      r.serviceName === serviceName &&
      (r.vehicleTypeId === vehicleId || r.vehicleTypeName === vehicleId),
    );

  const ptTypes = Array.from(new Set(displayRates.map(r => r.partnerType ?? 'FLAT_RATE')));

  return (
    <div className="space-y-6">
      {LinkedBanner}

      {/* Summary row */}
      <div className="flex items-center gap-2">
        <Truck className="w-4 h-4 text-stone-400" />
        <span className="text-sm font-bold text-stone-700">Transport Pricing Matrix</span>
        <span className="ml-auto text-xs text-stone-400">
          {displayRates.length} entr{displayRates.length === 1 ? 'y' : 'ies'}
          {linkedServiceVendor?.name && (
            <span className="ml-1 text-violet-500">· from {linkedServiceVendor.name}</span>
          )}
        </span>
      </div>

      {/* Matrix card */}
      <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">

        {/* Partner-type legend + summary */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
          {ptTypes.map(t => (
            <span
              key={t}
              className={cn(
                'text-[10px] font-bold px-2.5 py-0.5 rounded-full border tracking-wide',
                PT_BADGE[t] ?? 'bg-stone-50 text-stone-600 border-stone-200',
              )}
            >
              {PT_LABELS[t] ?? t}
            </span>
          ))}
          <span className="ml-auto text-[11px] font-semibold text-stone-400">
            {serviceList.length} service{serviceList.length !== 1 ? 's' : ''}
            {' · '}
            {vehicleCols.length} vehicle type{vehicleCols.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Scrollable matrix */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-max border-collapse">
            <thead>
              {/* Row 1: vehicle name + multiplier */}
              <tr className="bg-stone-50 border-b border-stone-200">
                <th
                  rowSpan={2}
                  className="text-left px-4 py-3 text-[10px] font-bold tracking-widest text-stone-500 uppercase
                             sticky left-0 bg-stone-50 min-w-[170px] max-w-[220px] border-r border-stone-200 z-10"
                >
                  Service
                </th>
                {vehicleCols.map(vc => (
                  <th
                    key={vc.id}
                    className="px-4 py-2 text-center text-[10px] font-bold tracking-widest text-stone-600 uppercase
                               min-w-[140px] border-r border-stone-100 last:border-r-0"
                  >
                    <div className="font-bold text-stone-700">{vc.name}</div>
                    <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">
                      ×{Number(vc.markup).toFixed(2)} multiplier
                    </div>
                  </th>
                ))}
              </tr>
              {/* Row 2: sub-label per column */}
              <tr className="bg-stone-50/70 border-b border-stone-200">
                {vehicleCols.map(vc => (
                  <th
                    key={vc.id}
                    className="px-4 py-1.5 text-center border-r border-stone-100 last:border-r-0"
                  >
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
                  <tr
                    key={serviceName}
                    className={cn(
                      'border-b border-stone-100 last:border-0 hover:bg-stone-50/60 transition-colors',
                      sIdx % 2 === 0 ? 'bg-white' : 'bg-stone-50/20',
                    )}
                  >
                    {/* Sticky service label */}
                    <td className="px-4 py-3 sticky left-0 bg-inherit border-r border-stone-100 z-10">
                      <div className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1" />
                        <div>
                          <p className="text-sm font-semibold text-stone-800 leading-tight">{serviceName}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className={cn(
                              'text-[9px] font-bold px-1.5 py-0.5 rounded border',
                              PT_BADGE[pType] ?? 'bg-stone-50 text-stone-500 border-stone-200',
                            )}>
                              {PT_LABELS[pType] ?? pType}
                            </span>
                            {pType === 'RATE_WITH_KM' && km != null && (
                              <span className="text-[9px] font-medium text-amber-600 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                                {km} km
                              </span>
                            )}
                            {pType === 'LOCAL_VEHICLE' && (
                              <span className="text-[9px] font-medium text-sky-600 bg-sky-50 border border-sky-200 rounded px-1.5 py-0.5">
                                per person
                              </span>
                            )}
                            {margin > 0 && (
                              <span className="text-[9px] text-stone-400">+{margin}% margin</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* One cell per vehicle type */}
                    {vehicleCols.map(vc => {
                      const row = getCell(serviceName, vc.id);
                      return (
                        <td
                          key={vc.id}
                          className="px-3 py-2.5 border-r border-stone-100 last:border-r-0"
                        >
                          {row ? <PricingCell row={row} /> : (
                            <div className="text-center text-stone-300 text-[10px] py-3">—</div>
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
        <div className="px-4 py-2.5 bg-stone-50/70 border-t border-stone-100">
          <p className="text-[10px] text-stone-400 leading-relaxed">
            <span className="font-semibold text-stone-500">Flat / Per-Person:</span>
            {' '}⌈ base × vehicleMult × (1 + margin%) ÷ usdRate ⌉{'   ·   '}
            <span className="font-semibold text-stone-500">Rate with KM:</span>
            {' '}⌈ base × vehicleMult × km × (1 + margin%) ÷ usdRate ⌉
          </p>
        </div>
      </div>
    </div>
  );
}

// ── Pricing cell ──────────────────────────────────────────────────────────────
function PricingCell({ row }: { row: RateRow }) {
  const base  = Number(row.baseRate  ?? 0);
  const total = Math.ceil(Number(row.totalUsd ?? 0));

  return (
    <div className="flex flex-col gap-1 min-w-[110px]">
      {base > 0 ? (
        <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] font-bold text-stone-400 select-none">NPR</span>
          <span className="text-xs font-semibold text-stone-600 tabular-nums">
            {base.toLocaleString()}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">no base rate</span>
        </div>
      )}
      {total > 0 ? (
        <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] font-bold text-emerald-500 select-none">USD</span>
          <span className="text-sm font-bold text-emerald-700 tabular-nums">
            ${total.toLocaleString()}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}