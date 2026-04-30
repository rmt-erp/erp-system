'use client';

import { useMemo } from 'react';
import { Plane, Globe, MapPin, Fuel, Landmark, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AirlineV2, AirlineSectorV2 } from './Servicesharedairlinev2';

interface Props {
  airlineV2: AirlineV2;
}

function fmt(n: number, currency: string): string {
  if (currency === 'USD') return `$${n.toLocaleString()}`;
  return `NPR ${n.toLocaleString()}`;
}

export function AirlineV2RatesTab({ airlineV2 }: Props) {
  const { sectors, serviceType, partnerGroupFuelSurcharge, partnerGroupAirportTax, vatRate } = airlineV2;
  const isIntl = serviceType === 'international';

  // Derive airline name from first sector (they all share it)
  const airlineName = sectors[0]?.airlineName ?? '';

  // Totals for summary
  const totalEconomy  = useMemo(() => sectors.reduce((s, r) => s + r.economySelling, 0),  [sectors]);
  const totalBusiness = useMemo(() => sectors.reduce((s, r) => s + r.businessSelling, 0), [sectors]);
  const currency = isIntl ? 'USD' : 'NPR';

  if (!sectors.length) {
    return (
      <div className="flex flex-col items-center justify-center py-20 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
        <div className="w-14 h-14 rounded-2xl bg-violet-50 border border-violet-100 flex items-center justify-center mb-4">
          <Plane className="w-6 h-6 text-violet-300" />
        </div>
        <p className="text-sm font-semibold text-stone-500 mb-1">No sectors configured</p>
        <p className="text-xs text-stone-400">Edit this service to add sector fares.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Service type */}
        <div className={cn(
          'rounded-2xl px-4 py-4 border shadow-sm flex flex-col gap-1',
          isIntl
            ? 'bg-gradient-to-br from-violet-50 to-white border-violet-200'
            : 'bg-gradient-to-br from-blue-50 to-white border-blue-200',
        )}>
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Type</p>
          <div className="flex items-center gap-2">
            {isIntl ? <Globe className="w-4 h-4 text-violet-500" /> : <MapPin className="w-4 h-4 text-blue-500" />}
            <p className={cn('text-sm font-bold', isIntl ? 'text-violet-700' : 'text-blue-700')}>
              {isIntl ? 'International' : 'National'}
            </p>
          </div>
          <p className="text-[10px] text-stone-400">
            {airlineName}
          </p>
        </div>

        {/* Fuel surcharge */}
        <div className="bg-gradient-to-br from-amber-50 to-white border border-amber-200 rounded-2xl px-4 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500 flex items-center gap-1">
            <Fuel className="w-3 h-3" /> Fuel Surcharge
          </p>
          <p className="text-2xl font-bold text-amber-700 tabular-nums">{partnerGroupFuelSurcharge}</p>
          <p className="text-[10px] text-amber-400">from partner group</p>
        </div>

        {/* Airport tax */}
        <div className="bg-gradient-to-br from-blue-50 to-white border border-blue-200 rounded-2xl px-4 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-blue-500 flex items-center gap-1">
            <Landmark className="w-3 h-3" /> Airport Tax
          </p>
          <p className="text-2xl font-bold text-blue-700 tabular-nums">{partnerGroupAirportTax}</p>
          <p className="text-[10px] text-blue-400">from partner group</p>
        </div>

        {/* VAT */}
        <div className="bg-white border border-stone-200 rounded-2xl px-4 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">VAT Rate</p>
          <p className="text-2xl font-bold text-stone-800 tabular-nums">{vatRate}%</p>
          <p className="text-[10px] text-stone-400">applied at save time</p>
        </div>
      </div>

      {/* Formula explanation */}
      <div className="flex items-start gap-3 bg-stone-50 border border-stone-200 rounded-xl px-4 py-3">
        <TrendingUp className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
        <p className="text-xs text-stone-500 leading-relaxed">
          <span className="font-semibold text-stone-700">Selling price formula: </span>
          Base fare + VAT ({vatRate}%) + Fuel surcharge + Airport tax
          {isIntl ? ' → converted to USD using Math.ceil' : ''}
          . Values auto-update when the partner group charges change.
        </p>
      </div>

      {/* Sector pricing table */}
      <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
          <Plane className="w-3.5 h-3.5 text-violet-500" />
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Sector Fare Table</span>
          <span className={cn(
            'ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full',
            isIntl ? 'bg-violet-100 text-violet-700' : 'bg-blue-100 text-blue-700',
          )}>
            {currency}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[600px]">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-100">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Sector</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Eco Base (NPR)</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-500 uppercase">Eco VAT</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Eco Selling</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Biz Base (NPR)</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-500 uppercase">Biz VAT</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widests text-emerald-600 uppercase">Biz Selling</th>
              </tr>
            </thead>
            <tbody>
              {sectors.map((s, idx) => (
                <tr key={s.id ?? idx} className={cn(
                  'border-b border-stone-50 last:border-0',
                  idx % 2 ? 'bg-stone-50/40' : 'bg-white',
                )}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Plane className="w-3 h-3 text-violet-400 shrink-0" />
                      <span className="font-mono font-bold text-stone-800 text-xs">
                        {s.from} → {s.to}
                      </span>
                    </div>
                    {s.airlineName && (
                      <p className="text-[10px] text-stone-400 mt-0.5 pl-5">{s.airlineName}</p>
                    )}
                  </td>
                  {/* Economy */}
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-stone-500 tabular-nums font-mono">
                      {s.economyNett > 0 ? s.economyNett.toLocaleString() : <span className="text-stone-300">—</span>}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-amber-600 tabular-nums font-mono">
                      {s.economyVat > 0 ? `+${s.economyVat.toLocaleString()}` : <span className="text-stone-300">—</span>}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    {s.economySelling > 0 ? (
                      <span className={cn(
                        'text-xs font-bold rounded-lg px-2 py-1 tabular-nums',
                        isIntl
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                          : 'bg-blue-50 border border-blue-200 text-blue-700',
                      )}>
                        {fmt(s.economySelling, currency)}
                      </span>
                    ) : <span className="text-stone-300">—</span>}
                  </td>
                  {/* Business */}
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-stone-500 tabular-nums font-mono">
                      {s.businessNett > 0 ? s.businessNett.toLocaleString() : <span className="text-stone-300">—</span>}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-xs text-amber-600 tabular-nums font-mono">
                      {s.businessVat > 0 ? `+${s.businessVat.toLocaleString()}` : <span className="text-stone-300">—</span>}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    {s.businessSelling > 0 ? (
                      <span className={cn(
                        'text-xs font-bold rounded-lg px-2 py-1 tabular-nums',
                        isIntl
                          ? 'bg-violet-50 border border-violet-200 text-violet-700'
                          : 'bg-indigo-50 border border-indigo-200 text-indigo-700',
                      )}>
                        {fmt(s.businessSelling, currency)}
                      </span>
                    ) : <span className="text-stone-300">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Grand total footer */}
      {sectors.length > 1 && (
        <div className="flex items-center justify-between px-5 py-3.5 bg-stone-900 rounded-2xl text-white">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
            Grand Total · {sectors.length} sectors
          </span>
          <div className="flex items-center gap-6">
            <div className="text-right">
              <p className="text-[10px] text-stone-400 font-medium">Economy</p>
              <p className="text-sm font-bold tabular-nums text-emerald-300">{fmt(totalEconomy, currency)}</p>
            </div>
            <div className="w-px h-8 bg-stone-700" />
            <div className="text-right">
              <p className="text-[10px] text-stone-400 font-medium">Business</p>
              <p className="text-sm font-bold tabular-nums text-violet-300">{fmt(totalBusiness, currency)}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}