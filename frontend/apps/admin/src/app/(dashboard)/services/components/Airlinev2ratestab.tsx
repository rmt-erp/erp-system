'use client';

import { useMemo } from 'react';
import { Plane, Globe, MapPin, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AirlineV2, AirlineSectorV2 } from './Servicesharedairlinev2';

interface Props {
  airlineV2: AirlineV2;
}

function fmt(n: number, currency: string): string {
  if (currency === 'USD') return `$${n.toLocaleString()}`;
  return `NPR ${n.toLocaleString()}`;
}

function PricePill({ value, currency, variant }: {
  value: number;
  currency: string;
  variant: 'emerald' | 'indigo' | 'sky';
}) {
  const cls = {
    emerald: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    indigo:  'bg-indigo-50 border-indigo-200 text-indigo-700',
    sky:     'bg-sky-50 border-sky-200 text-sky-700',
  }[variant];

  if (value <= 0) return <span className="text-stone-300 text-xs">—</span>;
  return (
    <span className={cn('text-xs font-semibold rounded-md px-2.5 py-1 tabular-nums border', cls)}>
      {fmt(value, currency)}
    </span>
  );
}

export function AirlineV2RatesTab({ airlineV2 }: Props) {
  const { sectors, serviceType, vatRate } = airlineV2;
  const isIntl   = serviceType === 'international';
  const currency = isIntl ? 'USD' : 'NPR';

  const totalEconomy  = useMemo(() => sectors.reduce((s, r) => s + r.economySelling, 0),  [sectors]);
  const totalBusiness = useMemo(() => sectors.reduce((s, r) => s + r.businessSelling, 0), [sectors]);

  if (!sectors.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <Plane className="w-8 h-8 text-stone-300 mb-3" />
        <p className="text-sm font-medium text-stone-500">No sectors configured</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to add sector fares.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">

      {/* Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Type</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            {isIntl
              ? <Globe className="w-3.5 h-3.5 text-indigo-500" />
              : <MapPin className="w-3.5 h-3.5 text-sky-500" />
            }
            <p className={cn('text-sm font-semibold', isIntl ? 'text-indigo-700' : 'text-sky-700')}>
              {isIntl ? 'International' : 'National'}
            </p>
          </div>
          <p className="text-[10px] text-stone-400 mt-1">{sectors.length} sector{sectors.length !== 1 ? 's' : ''}</p>
        </div>

        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">VAT rate</p>
          <p className="text-2xl font-semibold text-stone-800 tabular-nums mt-0.5">{vatRate}%</p>
          <p className="text-[10px] text-stone-400">From financial policy</p>
        </div>

        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Currency</p>
          <p className={cn('text-2xl font-semibold tabular-nums mt-0.5', isIntl ? 'text-indigo-700' : 'text-sky-700')}>
            {currency}
          </p>
          <p className="text-[10px] text-stone-400">
            {isIntl ? 'Converted via USD rate' : 'Nepalese Rupee'}
          </p>
        </div>
      </div>

      {/* Formula note */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-stone-50 border border-stone-200 rounded-lg">
        <Info className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
        <p className="text-[11px] text-stone-500 leading-relaxed">
          <span className="font-semibold text-stone-600">Formula:</span>{' '}
          Base fare + VAT ({vatRate}%) + Fuel surcharge% + Airport tax%
          {isIntl
            ? ' → divided by USD rate, ceiled to nearest dollar'
            : ' → total in NPR'
          }. Surcharge and tax snapshots are stored per sector.
        </p>
      </div>

      {/* Table */}
      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
          <Plane className="w-3.5 h-3.5 text-stone-400" />
          <span className="text-xs font-semibold text-stone-600">Sector fare table</span>
          <span className="ml-auto text-[10px] font-semibold text-stone-400 bg-stone-100 border border-stone-200 px-2 py-0.5 rounded">
            {currency}
          </span>
        </div>

        {isIntl ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="border-b border-stone-100 bg-white">
                  <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Sector</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Airport</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-amber-500 uppercase">Fuel %</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-sky-500 uppercase">Tax %</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Eco base</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Eco selling</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Biz base</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-indigo-600 uppercase">Biz selling</th>
                </tr>
              </thead>
              <tbody>
                {sectors.map((s: AirlineSectorV2, idx: number) => (
                  <tr
                    key={s.id ?? idx}
                    className="border-b border-stone-50 last:border-0 hover:bg-stone-50/50 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <span className="font-mono font-semibold text-stone-800 text-xs">{s.sectorName || '—'}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="text-xs text-stone-500">{s.airportName || '—'}</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs text-amber-600 font-mono font-medium">{s.fuelSurchargeMarkup}%</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs text-sky-600 font-mono font-medium">{s.airportTaxMarkup}%</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs text-stone-400 tabular-nums font-mono">
                        {s.economyNett > 0 ? `NPR ${s.economyNett.toLocaleString()}` : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <PricePill value={s.economySelling} currency={currency} variant="emerald" />
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs text-stone-400 tabular-nums font-mono">
                        {s.businessNett > 0 ? `NPR ${s.businessNett.toLocaleString()}` : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <PricePill value={s.businessSelling} currency={currency} variant="indigo" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[460px]">
              <thead>
                <tr className="border-b border-stone-100">
                  <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Sector</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Airport</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widests text-amber-500 uppercase">Fuel %</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-sky-500 uppercase">Tax %</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base fare</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-sky-600 uppercase">Selling</th>
                </tr>
              </thead>
              <tbody>
                {sectors.map((s: AirlineSectorV2, idx: number) => (
                  <tr key={s.id ?? idx} className="border-b border-stone-50 last:border-0 hover:bg-stone-50/50 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-mono font-semibold text-stone-800 text-xs">{s.sectorName || '—'}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="text-xs text-stone-500">{s.airportName || '—'}</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs text-amber-600 font-mono font-medium">{s.fuelSurchargeMarkup}%</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs text-sky-600 font-mono font-medium">{s.airportTaxMarkup}%</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="text-xs text-stone-400 tabular-nums font-mono">
                        {s.economyNett > 0 ? `NPR ${s.economyNett.toLocaleString()}` : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <PricePill value={s.economySelling} currency={currency} variant="sky" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Footer total */}
      {sectors.length > 1 && (
        <div className="flex items-center justify-between px-5 py-3.5 bg-stone-900 rounded-xl text-white">
          <span className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
            Total · {sectors.length} sectors
          </span>
          <div className="flex items-center gap-6">
            {isIntl ? (
              <>
                <div className="text-right">
                  <p className="text-[10px] text-stone-400">Economy</p>
                  <p className="text-sm font-semibold tabular-nums text-emerald-300">{fmt(totalEconomy, currency)}</p>
                </div>
                <div className="w-px h-8 bg-stone-700" />
                <div className="text-right">
                  <p className="text-[10px] text-stone-400">Business</p>
                  <p className="text-sm font-semibold tabular-nums text-indigo-300">{fmt(totalBusiness, currency)}</p>
                </div>
              </>
            ) : (
              <div className="text-right">
                <p className="text-[10px] text-stone-400">Total selling</p>
                <p className="text-sm font-semibold tabular-nums text-sky-300">{fmt(totalEconomy, currency)}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}