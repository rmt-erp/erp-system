'use client';

import { useMemo } from 'react';
import { Plane, Globe, MapPin, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AirlineV2, AirlineSectorV2 } from './Servicesharedairlinev2';
import { calcAirlineSectorPrices } from './Servicesharedairlinev2';

interface Props {
  airlineV2: AirlineV2;
  usdRate?: number | null;
}

function fmtNPR(n: number) { return `NPR ${Math.round(n).toLocaleString()}`; }
function fmtUSD(n: number) { return `$${n.toLocaleString()}`; }

function PricePill({ value, currency, variant }: {
  value:    number;
  currency: string;
  variant:  'emerald' | 'indigo' | 'sky' | 'rose';
}) {
  const cls = {
    emerald: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    indigo:  'bg-indigo-50 border-indigo-200 text-indigo-700',
    sky:     'bg-sky-50 border-sky-200 text-sky-700',
    rose:    'bg-rose-50 border-rose-200 text-rose-700',
  }[variant];

  if (!value || value <= 0) return <span className="text-stone-300 text-xs">—</span>;
  return (
    <span className={cn('text-xs font-semibold rounded-md px-2.5 py-1 tabular-nums border', cls)}>
      {currency === 'USD' ? fmtUSD(value) : fmtNPR(value)}
    </span>
  );
}

export function AirlineV2RatesTab({ airlineV2, usdRate }: Props) {
  const { sectors, serviceType, vatRate, markupPct, airlineType } = airlineV2;
  const isCommission = serviceType === 'commission';

  if (!sectors?.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <Plane className="w-8 h-8 text-stone-300 mb-3" />
        <p className="text-sm font-medium text-stone-500">No sectors configured</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to add sector fares.</p>
      </div>
    );
  }

  // For display purposes compute/recover the effective prices per sector
  const enrichedSectors = useMemo(() => sectors.map(s => {
    // Prefer stored values; fall back to recalculating if needed
    const sellingNPR  = isCommission ? s.commissionSellingNPR : s.economySellingNPR;
    const sellingUSD  = isCommission ? s.commissionSellingUSD : s.economySellingUSD;
    const isIntl      = s.routeType === 'international';
    return { ...s, sellingNPR, sellingUSD, isIntl };
  }), [sectors, isCommission]);

  const hasIntl     = enrichedSectors.some(s => s.isIntl);
  const hasNational = enrichedSectors.some(s => !s.isIntl);

  return (
    <div className="space-y-4">

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Airline type</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Plane className="w-3.5 h-3.5 text-indigo-500" />
            <p className="text-sm font-semibold text-indigo-700 capitalize">
              {airlineType ?? '—'}
            </p>
          </div>
          <p className="text-[10px] text-stone-400 mt-1">{sectors.length} sector{sectors.length !== 1 ? 's' : ''}</p>
        </div>

        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">VAT rate</p>
          <p className="text-2xl font-semibold text-stone-800 tabular-nums mt-0.5">{vatRate ?? 13}%</p>
          <p className="text-[10px] text-stone-400">Financial policy</p>
        </div>

        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Service type</p>
          <p className={cn(
            'text-sm font-semibold mt-0.5',
            isCommission ? 'text-rose-700' : 'text-emerald-700',
          )}>
            {isCommission ? 'Commission' : 'Non-Commission'}
          </p>
          {isCommission && markupPct != null && (
            <p className="text-[10px] text-stone-400 mt-0.5">{markupPct}% deducted from base</p>
          )}
        </div>
      </div>

      {/* Formula note */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-stone-50 border border-stone-200 rounded-lg">
        <Info className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
        <p className="text-[11px] text-stone-500 leading-relaxed">
          <span className="font-semibold text-stone-600">Formula:</span>{' '}
          Base + VAT({vatRate ?? 13}%) + Fuel surcharge + VAT on fuel + Airport tax
          {isCommission ? ` − (${markupPct ?? 0}% of base)` : ''}
          {' → '}National = NPR · International = USD (math.ceil)
        </p>
      </div>

      {/* Sector table */}
      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
          <Plane className="w-3.5 h-3.5 text-stone-400" />
          <span className="text-xs font-semibold text-stone-600">Sector fare table</span>
          {hasIntl && hasNational && (
            <span className="ml-auto text-[10px] text-stone-400">Mixed — national (NPR) and international (USD)</span>
          )}
          {hasIntl && !hasNational && (
            <span className="ml-auto text-[10px] font-semibold text-indigo-500 bg-indigo-50 border border-indigo-200 rounded px-2 py-0.5">USD</span>
          )}
          {!hasIntl && hasNational && (
            <span className="ml-auto text-[10px] font-semibold text-sky-500 bg-sky-50 border border-sky-200 rounded px-2 py-0.5">NPR</span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="border-b border-stone-100 bg-white">
                <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Sector</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Currency</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-500 uppercase">Base fare</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-amber-500 uppercase">Fuel (NPR)</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-sky-500 uppercase">Airport tax</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">VAT%</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">
                  {isCommission ? 'Commission price' : 'Selling price'}
                </th>
              </tr>
            </thead>
            <tbody>
              {enrichedSectors.map((s, idx) => (
                <tr
                  key={s.id ?? idx}
                  className="border-b border-stone-50 last:border-0 hover:bg-stone-50/50 transition-colors"
                >
                  <td className="px-4 py-3">
                    <span className="font-mono font-semibold text-stone-800 text-xs">{s.sectorName || '—'}</span>
                  </td>
                  <td className="px-3 py-3">
                    <span className={cn(
                      'text-[9px] font-semibold px-1.5 py-0.5 rounded border',
                      s.isIntl
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : 'bg-sky-50 text-sky-700 border-sky-200',
                    )}>
                      {s.isIntl ? (
                        <span className="flex items-center gap-1"><Globe className="w-2.5 h-2.5" />Intl</span>
                      ) : (
                        <span className="flex items-center gap-1"><MapPin className="w-2.5 h-2.5" />National</span>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-stone-600 font-mono tabular-nums">{fmtNPR(s.baseFareRate)}</span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-amber-600 font-mono tabular-nums">{fmtNPR(s.fuelSurchargeRate)}</span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-sky-600 font-mono tabular-nums">{fmtNPR(s.airportTaxRate)}</span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-stone-400 font-mono">{s.vatRateSnapshot ?? vatRate ?? 13}%</span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    {s.isIntl ? (
                      <div className="flex flex-col items-end gap-0.5">
                        <PricePill value={s.sellingUSD} currency="USD" variant={isCommission ? 'rose' : 'emerald'} />
                        <span className="text-[9px] text-stone-400 font-mono tabular-nums">{fmtNPR(s.sellingNPR)}</span>
                      </div>
                    ) : (
                      <PricePill value={s.sellingNPR} currency="NPR" variant="sky" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer total — only when multiple sectors and same currency */}
      {enrichedSectors.length > 1 && !hasIntl && (
        <div className="flex items-center justify-between px-5 py-3.5 bg-stone-900 rounded-xl text-white">
          <span className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
            Total · {enrichedSectors.length} sectors
          </span>
          <div className="text-right">
            <p className="text-[10px] text-stone-400">Total selling (NPR)</p>
            <p className="text-sm font-semibold tabular-nums text-sky-300">
              {fmtNPR(enrichedSectors.reduce((s, r) => s + r.sellingNPR, 0))}
            </p>
          </div>
        </div>
      )}
      {enrichedSectors.length > 1 && hasIntl && !hasNational && (
        <div className="flex items-center justify-between px-5 py-3.5 bg-stone-900 rounded-xl text-white">
          <span className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
            Total · {enrichedSectors.length} sectors
          </span>
          <div className="text-right">
            <p className="text-[10px] text-stone-400">Total selling (USD)</p>
            <p className="text-sm font-semibold tabular-nums text-emerald-300">
              {fmtUSD(enrichedSectors.reduce((s, r) => s + r.sellingUSD, 0))}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}