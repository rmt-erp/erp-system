'use client';

import { Truck, Users } from 'lucide-react';
import { cn } from '@/lib/utils';

const PT_LABELS: Record<string, string> = {
  FLAT_RATE:     'Flat Rate',
  RATE_WITH_KM:  'Rate with KM',
  LOCAL_VEHICLE: 'Local Vehicle',
  '4WD_VEHICLE': '4WD Vehicle',
};

const PT_BADGE: Record<string, string> = {
  FLAT_RATE:     'bg-violet-50 text-violet-700 border-violet-200',
  RATE_WITH_KM:  'bg-amber-50  text-amber-700  border-amber-200',
  LOCAL_VEHICLE: 'bg-sky-50    text-sky-700    border-sky-200',
  '4WD_VEHICLE': 'bg-orange-50 text-orange-700 border-orange-200',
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
  // LOCAL_VEHICLE extras
  perPersonBaseRate?: number | null;
  perPersonVehicleDetail?: string | null;
  perPersonTotalUsd?: number | null;
  reservationBaseRate?: number | null;
  reservationVehicleDetail?: string | null;
  reservationTotalUsd?: number | null;
}

interface Props {
  rates: RateRow[];
  linkedServiceVendor?: any | null;
}

// ── Maximally distinct color palettes — hardcoded hex, never Tailwind classes ─
// Spans the full hue wheel so adjacent columns are always clearly different.
const COL_PALETTES = [
  { header: '#4338ca', nprBg: '#eef2ff', nprBorder: '#c7d2fe', usdBg: '#c7d2fe', usdBorder: '#a5b4fc', usdText: '#3730a3', badgeBg: '#eef2ff', badgeBorder: '#a5b4fc' }, // Indigo
  { header: '#b45309', nprBg: '#fffbeb', nprBorder: '#fcd34d', usdBg: '#fde68a', usdBorder: '#f59e0b', usdText: '#78350f', badgeBg: '#fffbeb', badgeBorder: '#f59e0b' }, // Amber
  { header: '#065f46', nprBg: '#ecfdf5', nprBorder: '#6ee7b7', usdBg: '#a7f3d0', usdBorder: '#34d399', usdText: '#064e3b', badgeBg: '#ecfdf5', badgeBorder: '#34d399' }, // Emerald
  { header: '#9f1239', nprBg: '#fff1f2', nprBorder: '#fecdd3', usdBg: '#fecdd3', usdBorder: '#fb7185', usdText: '#881337', badgeBg: '#fff1f2', badgeBorder: '#fb7185' }, // Rose
  { header: '#0e7490', nprBg: '#ecfeff', nprBorder: '#a5f3fc', usdBg: '#a5f3fc', usdBorder: '#22d3ee', usdText: '#164e63', badgeBg: '#ecfeff', badgeBorder: '#22d3ee' }, // Cyan
  { header: '#86198f', nprBg: '#fdf4ff', nprBorder: '#e879f9', usdBg: '#f0abfc', usdBorder: '#d946ef', usdText: '#701a75', badgeBg: '#fdf4ff', badgeBorder: '#d946ef' }, // Fuchsia
  { header: '#3f6212', nprBg: '#f7fee7', nprBorder: '#bef264', usdBg: '#d9f99d', usdBorder: '#84cc16', usdText: '#365314', badgeBg: '#f7fee7', badgeBorder: '#84cc16' }, // Lime
  { header: '#c2410c', nprBg: '#fff7ed', nprBorder: '#fdba74', usdBg: '#fed7aa', usdBorder: '#f97316', usdText: '#7c2d12', badgeBg: '#fff7ed', badgeBorder: '#f97316' }, // Orange
  { header: '#0369a1', nprBg: '#f0f9ff', nprBorder: '#7dd3fc', usdBg: '#bae6fd', usdBorder: '#38bdf8', usdText: '#0c4a6e', badgeBg: '#f0f9ff', badgeBorder: '#38bdf8' }, // Sky
  { header: '#9d174d', nprBg: '#fdf2f8', nprBorder: '#f9a8d4', usdBg: '#fbcfe8', usdBorder: '#ec4899', usdText: '#831843', badgeBg: '#fdf2f8', badgeBorder: '#ec4899' }, // Pink
] as const;

type ColPalette = typeof COL_PALETTES[number];

function getPalette(idx: number): ColPalette {
  return COL_PALETTES[idx % COL_PALETTES.length];
}

// Solid (no transparency) alternating row backgrounds for sticky cells
function stickyBg(idx: number): string {
  return idx % 2 === 0 ? '#ffffff' : '#f9f9f8';
}

export function TransportPricingTab({ rates, linkedServiceVendor }: Props) {
  const displayRates: RateRow[] = rates.length > 0
    ? rates
    : (linkedServiceVendor?.transportVendorRates ?? []);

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

  const localRates    = displayRates.filter(r => r.partnerType === 'LOCAL_VEHICLE');
  const standardRates = displayRates.filter(r => r.partnerType !== 'LOCAL_VEHICLE');

  return (
    <div className="space-y-6">
      {LinkedBanner}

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

      {localRates.length > 0 && <LocalVehicleMatrix rates={localRates} />}
      {standardRates.length > 0 && <StandardMatrix rates={standardRates} />}
    </div>
  );
}

// ── Local Vehicle Matrix ───────────────────────────────────────────────────────
function LocalVehicleMatrix({ rates }: { rates: RateRow[] }) {
  const serviceGroups = new Map<string, RateRow>();
  for (const r of rates) {
    const key = r.serviceName ?? 'Unnamed Service';
    if (!serviceGroups.has(key)) serviceGroups.set(key, r);
  }
  const serviceList = Array.from(serviceGroups.entries());

  return (
    <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-sky-50 to-white border-b border-stone-200">
        <Users className="w-3.5 h-3.5 text-sky-500 shrink-0" />
        <span className={cn('text-[10px] font-bold px-2.5 py-0.5 rounded-full border tracking-wide', PT_BADGE['LOCAL_VEHICLE'])}>
          {PT_LABELS['LOCAL_VEHICLE']}
        </span>
        <span className="ml-auto text-[11px] font-semibold text-stone-400">
          {serviceList.length} service{serviceList.length !== 1 ? 's' : ''}
          {' · '}per person + vehicle reservation
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-max border-collapse">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th
                rowSpan={2}
                className="text-left px-4 py-3 text-[10px] font-bold tracking-widest text-stone-500 uppercase
                           sticky left-0 min-w-[170px] max-w-[220px] border-r border-stone-200 z-10"
                style={{ background: '#f8f7f6' }}
              >
                Service
              </th>
              <th className="px-4 py-2 text-center text-[10px] font-bold tracking-widest text-sky-600 uppercase min-w-[160px] border-r border-stone-100">
                <div className="flex items-center justify-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                  Per Person
                </div>
                <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">
                  individual rate
                </div>
              </th>
              <th className="px-4 py-2 text-center text-[10px] font-bold tracking-widest text-violet-600 uppercase min-w-[160px]">
                <div className="flex items-center justify-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                  Vehicle Reservation
                </div>
                <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">
                  full vehicle hire
                </div>
              </th>
            </tr>
            <tr className="bg-stone-50/70 border-b border-stone-200">
              <th className="px-4 py-1.5 text-center border-r border-stone-100">
                <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">Base NPR</span>
                <span className="mx-1 text-stone-300 text-[9px]">→</span>
                <span className="text-[9px] font-semibold text-sky-600 uppercase tracking-wider">USD</span>
              </th>
              <th className="px-4 py-1.5 text-center">
                <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">Base NPR</span>
                <span className="mx-1 text-stone-300 text-[9px]">→</span>
                <span className="text-[9px] font-semibold text-violet-600 uppercase tracking-wider">USD</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {serviceList.map(([serviceName, row], sIdx) => {
              const margin = Number(row.partnerMargin ?? 0);
              const bg = stickyBg(sIdx);
              return (
                <tr
                  key={serviceName}
                  style={{ background: sIdx % 2 === 0 ? '#ffffff' : '#f9f9f8' }}
                  className="border-b border-stone-100 last:border-0 transition-colors"
                >
                  {/* Sticky cell — explicit solid bg, no Tailwind transparency */}
                  <td
                    className="px-4 py-3 sticky left-0 border-r border-stone-100 z-10"
                    style={{ background: bg }}
                  >
                    <div className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0 mt-1" />
                      <div>
                        <p className="text-sm font-semibold text-stone-800 leading-tight">{serviceName}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded border', PT_BADGE['LOCAL_VEHICLE'])}>
                            {PT_LABELS['LOCAL_VEHICLE']}
                          </span>
                          {margin > 0 && (
                            <span className="text-[9px] text-stone-400">+{margin}% markup</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-2.5 border-r border-stone-100">
                    <LocalDisplayCell
                      baseRate={Number(row.perPersonBaseRate ?? row.baseRate ?? 0)}
                      totalUsd={Math.ceil(Number(row.perPersonTotalUsd ?? row.totalUsd ?? 0))}
                      vehicleDetail={row.perPersonVehicleDetail ?? ''}
                      accentColor="sky"
                    />
                  </td>

                  <td className="px-3 py-2.5">
                    <LocalDisplayCell
                      baseRate={Number(row.reservationBaseRate ?? 0)}
                      totalUsd={Math.ceil(Number(row.reservationTotalUsd ?? 0))}
                      vehicleDetail={row.reservationVehicleDetail ?? ''}
                      accentColor="violet"
                    />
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

// ── Local Display Cell ────────────────────────────────────────────────────────
function LocalDisplayCell({
  baseRate, totalUsd, vehicleDetail, accentColor,
}: {
  baseRate: number;
  totalUsd: number;
  vehicleDetail: string;
  accentColor: 'sky' | 'violet';
}) {
  const usdCls = accentColor === 'sky'
    ? 'bg-sky-50 border-sky-200 text-sky-700'
    : 'bg-violet-50 border-violet-200 text-violet-700';

  return (
    <div className="flex flex-col gap-1 min-w-[130px]">
      {vehicleDetail && (
        <div className={cn(
          'text-[10px] font-semibold px-2 py-0.5 rounded border w-fit max-w-full truncate',
          accentColor === 'sky'
            ? 'bg-sky-50 border-sky-200 text-sky-600'
            : 'bg-violet-50 border-violet-200 text-violet-600',
        )}>
          {vehicleDetail}
        </div>
      )}
      {baseRate > 0 ? (
        <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] font-bold text-stone-400 select-none">NPR</span>
          <span className="text-xs font-semibold text-stone-600 tabular-nums">
            {baseRate.toLocaleString()}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">no base rate</span>
        </div>
      )}
      {totalUsd > 0 ? (
        <div className={cn('flex items-center justify-between border rounded-lg px-2.5 py-1.5', usdCls)}>
          <span className="text-[10px] font-bold select-none opacity-60">USD</span>
          <span className="text-sm font-bold tabular-nums">${totalUsd.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}

// ── Standard Matrix ───────────────────────────────────────────────────────────
function StandardMatrix({ rates }: { rates: RateRow[] }) {
  const serviceGroups = new Map<string, RateRow[]>();
  for (const r of rates) {
    const key = r.serviceName ?? 'Unnamed Service';
    if (!serviceGroups.has(key)) serviceGroups.set(key, []);
    serviceGroups.get(key)!.push(r);
  }

  const vehicleColMap = new Map<string, { id: string; name: string; markup: number }>();
  for (const r of rates) {
    const id = r.vehicleTypeId ?? r.vehicleTypeName ?? '';
    if (id && !vehicleColMap.has(id)) {
      vehicleColMap.set(id, { id, name: r.vehicleTypeName ?? id, markup: r.vehicleMarkup ?? 0 });
    }
  }
  const vehicleCols = Array.from(vehicleColMap.values());

  const getCell = (serviceName: string, vehicleId: string) =>
    rates.find(r =>
      r.serviceName === serviceName &&
      (r.vehicleTypeId === vehicleId || r.vehicleTypeName === vehicleId),
    );

  const serviceList = Array.from(serviceGroups.keys());
  const types = Array.from(new Set(rates.map(r => r.partnerType ?? 'FLAT_RATE')));

  return (
    <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
      {/* Legend strip */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
        {types.map(t => (
          <span key={t} className={cn('text-[10px] font-bold px-2.5 py-0.5 rounded-full border tracking-wide', PT_BADGE[t] ?? 'bg-stone-50 text-stone-600 border-stone-200')}>
            {PT_LABELS[t] ?? t}
          </span>
        ))}
        <div className="flex items-center gap-1.5 ml-2">
          {vehicleCols.map((vc, colIdx) => {
            const pal = getPalette(colIdx);
            return (
              <span
                key={vc.id}
                className="text-[9px] font-bold px-2 py-0.5 rounded border"
                style={{ background: pal.badgeBg, borderColor: pal.badgeBorder, color: pal.header }}
              >
                {vc.name}
              </span>
            );
          })}
        </div>
        <span className="ml-auto text-[11px] font-semibold text-stone-400">
          {serviceList.length} service{serviceList.length !== 1 ? 's' : ''}
          {' · '}
          {vehicleCols.length} vehicle type{vehicleCols.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-max border-collapse">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th
                rowSpan={2}
                className="text-left px-4 py-3 text-[10px] font-bold tracking-widest text-stone-500 uppercase
                           sticky left-0 min-w-[170px] max-w-[220px] border-r border-stone-200 z-10"
                style={{ background: '#f8f7f6' }}
              >
                Service
              </th>
              {vehicleCols.map((vc, colIdx) => {
                const pal = getPalette(colIdx);
                return (
                  <th
                    key={vc.id}
                    className="px-4 py-2 text-center text-[10px] font-bold tracking-widest uppercase min-w-[140px] border-r border-stone-100 last:border-r-0"
                    style={{ color: pal.header }}
                  >
                    <div className="font-bold">{vc.name}</div>
                    <div className="text-[9px] font-normal mt-0.5 normal-case tracking-normal" style={{ color: pal.usdBorder }}>
                      ×{Number(vc.markup).toFixed(2)} multiplier
                    </div>
                  </th>
                );
              })}
            </tr>
            <tr className="border-b border-stone-200">
              {vehicleCols.map((vc, colIdx) => {
                const pal = getPalette(colIdx);
                return (
                  <th
                    key={vc.id}
                    className="px-4 py-1.5 text-center border-r border-stone-100 last:border-r-0"
                    style={{ background: pal.nprBg }}
                  >
                    <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wider">Base NPR</span>
                    <span className="mx-1 text-stone-300 text-[9px]">→</span>
                    <span className="text-[9px] font-semibold uppercase tracking-wider" style={{ color: pal.header }}>USD</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {serviceList.map((serviceName, sIdx) => {
              const firstRow = getCell(serviceName, vehicleCols[0]?.id ?? '');
              const pType    = firstRow?.partnerType ?? 'FLAT_RATE';
              const km       = firstRow?.km;
              const margin   = firstRow?.partnerMargin ?? 0;
              const bg       = stickyBg(sIdx);

              return (
                <tr
                  key={serviceName}
                  style={{ background: sIdx % 2 === 0 ? '#ffffff' : '#f9f9f8' }}
                  className="border-b border-stone-100 last:border-0 transition-colors"
                >
                  {/* Sticky service cell — explicit solid bg, no Tailwind transparency */}
                  <td
                    className="px-4 py-3 sticky left-0 border-r border-stone-100 z-10"
                    style={{ background: bg }}
                  >
                    <div className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1" />
                      <div>
                        <p className="text-sm font-semibold text-stone-800 leading-tight">{serviceName}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded border', PT_BADGE[pType] ?? 'bg-stone-50 text-stone-500 border-stone-200')}>
                            {PT_LABELS[pType] ?? pType}
                          </span>
                          {pType === 'RATE_WITH_KM' && km != null && (
                            <span className="text-[9px] font-medium text-amber-600 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                              {km} km
                            </span>
                          )}
                          {margin > 0 && (
                            <span className="text-[9px] text-stone-400">+{margin}% margin</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  {vehicleCols.map((vc, colIdx) => {
                    const row = getCell(serviceName, vc.id);
                    const pal = getPalette(colIdx);
                    return (
                      <td key={vc.id} className="px-3 py-2.5 border-r border-stone-100 last:border-r-0">
                        {row
                          ? <StandardPricingCell row={row} palette={pal} />
                          : <div className="text-center text-stone-300 text-[10px] py-3">—</div>
                        }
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
  );
}

function StandardPricingCell({
  row,
  palette,
}: {
  row: RateRow;
  palette: ColPalette;
}) {
  const base  = Number(row.baseRate ?? 0);
  const total = Math.ceil(Number(row.totalUsd ?? 0));

  return (
    <div className="flex flex-col gap-1 min-w-[120px]">
      {base > 0 ? (
        <div
          className="flex items-center justify-between rounded-lg px-2.5 py-1.5 border"
          style={{ background: palette.nprBg, borderColor: palette.nprBorder }}
        >
          <span className="text-[10px] font-bold text-stone-400 select-none">NPR</span>
          <span className="text-xs font-semibold text-stone-600 tabular-nums">{base.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">no base rate</span>
        </div>
      )}
      {total > 0 ? (
        <div
          className="flex items-center justify-between rounded-lg px-2.5 py-1.5 border"
          style={{ background: palette.usdBg, borderColor: palette.usdBorder, color: palette.usdText }}
        >
          <span className="text-[10px] font-bold select-none opacity-60">USD</span>
          <span className="text-sm font-bold tabular-nums">${total.toLocaleString()}</span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}