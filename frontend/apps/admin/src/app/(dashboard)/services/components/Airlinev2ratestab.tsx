'use client';

import { useMemo } from 'react';
import { Plane, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AirlineV2 } from './Servicesharedairlinev2';
import { calcAirlineSectorPrices } from './Servicesharedairlinev2';

interface Props {
  airlineV2: AirlineV2;
  usdRate?:  number | null;
}

function fmtNPR(n: number) { return `NPR ${Math.ceil(n).toLocaleString('en-NP')}`; }
function fmtUSD(n: number) { return `$${Math.ceil(n).toLocaleString('en-US')}`; }

function PricePill({ value, fmt, variant }: {
  value:   number;
  fmt:     (n: number) => string;
  variant: 'emerald' | 'indigo' | 'sky' | 'rose';
}) {
  const cls = {
    emerald: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    indigo:  'bg-indigo-50 border-indigo-200 text-indigo-700',
    sky:     'bg-sky-50 border-sky-200 text-sky-700',
    rose:    'bg-rose-50 border-rose-200 text-rose-700',
  }[variant];
  if (!value || value <= 0) return <span className="text-stone-300 text-xs">—</span>;
  return (
    <span className={cn('text-xs font-semibold rounded-md px-2.5 py-1 tabular-nums border font-mono', cls)}>
      {fmt(value)}
    </span>
  );
}

export function AirlineV2RatesTab({ airlineV2, usdRate }: Props) {
  const { sectors, serviceType, vatRate, markupPct, airlineType } = airlineV2;
  const isCommission = serviceType === 'commission';
  const isForeigner  = airlineType === 'foreigner';
  const vat          = vatRate ?? 13;
  const fmt          = isForeigner ? fmtUSD : fmtNPR;
  // Resolve usdRate to a number — null/undefined both become null
  const resolvedUsdRate = usdRate ?? null;

  if (!sectors?.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <Plane className="w-8 h-8 text-stone-300 mb-3" />
        <p className="text-sm font-medium text-stone-500">No sectors configured</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to add sector fares.</p>
      </div>
    );
  }

  // Always recompute from stored rates so the tab is consistent with the edit step.
  // For local airline this also produces sellingUSD via math.ceil(sellingNPR / usdRate).
  const enriched = useMemo(() => sectors.map(s => {
    const calc = calcAirlineSectorPrices({
      baseFareRate:      s.baseFareRate,
      fuelSurchargeRate: s.fuelSurchargeRate,
      airportTaxRate:    s.airportTaxRate,
      vatPct:            s.vatRateSnapshot ?? vat,
      markupPct:         markupPct ?? 0,
      usdRate:           resolvedUsdRate,   // ← always pass live usdRate
      airlineType,
    });
    return {
      ...s,
      sellingNPR:  isCommission ? calc.commissionSellingNPR : calc.sellingNPR,
      sellingUSD:  isCommission ? calc.commissionSellingUSD : calc.sellingUSD,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [sectors, isCommission, vat, markupPct, resolvedUsdRate, airlineType]);

  const totalNPR = enriched.reduce((acc, r) => acc + r.sellingNPR, 0);
  const totalUSD = enriched.reduce((acc, r) => acc + r.sellingUSD, 0);
  const currencyLabel = isForeigner ? 'USD' : 'NPR';
  const hasUsdRate    = !!resolvedUsdRate && resolvedUsdRate > 0;

  return (
    <div className="space-y-4">

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Airline type</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Plane className="w-3.5 h-3.5 text-indigo-500" />
            <p className="text-sm font-semibold text-indigo-700 capitalize">{airlineType ?? '—'}</p>
          </div>
          <p className="text-[10px] text-stone-400 mt-1">
            {sectors.length} sector{sectors.length !== 1 ? 's' : ''} · {currencyLabel}
          </p>
        </div>

        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">VAT rate</p>
          <p className="text-2xl font-semibold text-stone-800 tabular-nums mt-0.5">{vat}%</p>
          <p className="text-[10px] text-stone-400">Financial policy</p>
        </div>

        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Service type</p>
          <p className={cn('text-sm font-semibold mt-0.5', isCommission ? 'text-rose-700' : 'text-emerald-700')}>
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
          Base + VAT({vat}%) + Fuel + VAT(Fuel) + Airport
          {isCommission ? ` − (${markupPct ?? 0}% of base)` : ''}
          {' → '}
          {isForeigner
            ? 'All amounts in USD · math.ceil applied.'
            : `Selling in NPR (math.ceil)${hasUsdRate ? ` · USD = ceil(NPR ÷ ${Number(resolvedUsdRate).toLocaleString()})` : ' · configure USD rate for USD equivalent'}.`
          }
        </p>
      </div>

      {/* Table */}
      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
          <Plane className="w-3.5 h-3.5 text-stone-400" />
          <span className="text-xs font-semibold text-stone-600">Sector fare table</span>
          <span className={cn(
            'ml-auto text-[10px] font-semibold px-2 py-0.5 rounded border',
            isForeigner
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
              : 'bg-sky-50 text-sky-700 border-sky-200',
          )}>
            {isForeigner ? 'Foreigner · USD' : 'Local · NPR'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="border-b border-stone-100 bg-white">
                <th className="text-left  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">
                  Sector
                </th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-500 uppercase">
                  Base fare ({currencyLabel})
                </th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-amber-500 uppercase">
                  Fuel ({currencyLabel})
                </th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-sky-500 uppercase">
                  Airport ({currencyLabel})
                </th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">
                  VAT%
                </th>
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">
                  {isCommission ? 'Commission price' : 'Selling price'}
                </th>
              </tr>
            </thead>
            <tbody>
              {enriched.map((s, idx) => (
                <tr
                  key={s.id ?? idx}
                  className="border-b border-stone-50 last:border-0 hover:bg-stone-50/50 transition-colors"
                >
                  {/* Sector name + validity */}
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-mono font-semibold text-stone-800 text-xs">
                        {s.sectorName || '—'}
                      </span>
                      {(s.validFrom || s.validUntil) && (
                        <span className="text-[9px] text-stone-400">
                          {s.validFrom ?? '?'} → {s.validUntil ?? '?'}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Rate columns — use currency matching airlineType */}
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-stone-600 font-mono tabular-nums">
                      {fmt(s.baseFareRate)}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-amber-600 font-mono tabular-nums">
                      {fmt(s.fuelSurchargeRate)}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-sky-600 font-mono tabular-nums">
                      {fmt(s.airportTaxRate)}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-stone-400 font-mono">
                      {s.vatRateSnapshot ?? vat}%
                    </span>
                  </td>

                  {/* Selling price cell */}
                  <td className="px-3 py-3 text-right">
                    {isForeigner ? (
                      // Foreigner — USD only
                      <PricePill
                        value={s.sellingUSD}
                        fmt={fmtUSD}
                        variant={isCommission ? 'rose' : 'emerald'}
                      />
                    ) : (
                      // Local — NPR primary + USD secondary (math.ceil)
                      <div className="flex flex-col items-end gap-1">
                        <PricePill
                          value={s.sellingNPR}
                          fmt={fmtNPR}
                          variant={isCommission ? 'rose' : 'sky'}
                        />
                        {hasUsdRate && s.sellingUSD > 0 ? (
                          <span className="text-[10px] font-semibold font-mono tabular-nums text-emerald-600">
                            {fmtUSD(s.sellingUSD)}
                          </span>
                        ) : !hasUsdRate ? (
                          <span className="text-[9px] text-stone-300 italic">USD rate N/A</span>
                        ) : null}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer totals */}
      {enriched.length > 0 && (
        <div className="flex items-center justify-between px-5 py-3.5 bg-stone-900 rounded-xl text-white">
          <span className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
            Total · {enriched.length} sector{enriched.length !== 1 ? 's' : ''}
          </span>

          <div className="flex items-center gap-8">
            {isForeigner ? (
              // Foreigner: USD total only
              <div className="text-right">
                <p className="text-[10px] text-stone-400 mb-0.5">Total selling (USD)</p>
                <p className="text-sm font-semibold tabular-nums text-emerald-300 font-mono">
                  {fmtUSD(totalUSD)}
                </p>
              </div>
            ) : (
              // Local: NPR total + USD total side by side
              <>
                <div className="text-right">
                  <p className="text-[10px] text-stone-400 mb-0.5">Total selling (NPR)</p>
                  <p className="text-sm font-semibold tabular-nums text-sky-300 font-mono">
                    {fmtNPR(totalNPR)}
                  </p>
                </div>
                {hasUsdRate ? (
                  <div className="text-right">
                    <p className="text-[10px] text-stone-400 mb-0.5">≈ Total (USD)</p>
                    <p className="text-sm font-semibold tabular-nums text-emerald-300 font-mono">
                      {fmtUSD(totalUSD)}
                    </p>
                  </div>
                ) : (
                  <div className="text-right">
                    <p className="text-[10px] text-stone-400 mb-0.5">≈ Total (USD)</p>
                    <p className="text-xs text-stone-500 italic">USD rate not configured</p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}