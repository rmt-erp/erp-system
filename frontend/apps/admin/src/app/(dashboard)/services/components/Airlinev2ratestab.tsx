'use client';

import { useMemo, useState } from 'react';
import { Plane, Info, AlertTriangle, Clock, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsSales } from '@/hooks/use-is-sales';
import type { AirlineV2 } from './Servicesharedairlinev2';
import { calcAirlineSectorPrices, isFlatUsdAirline, DEFAULT_FLAT_MARKUP_PCT, CHARTER_AIRCRAFT_OPTIONS } from './Servicesharedairlinev2';

interface Props {
  airlineV2: AirlineV2;
  usdRate?:  number | null;
}

function fmtNPR(n: number) { return `NPR ${Math.ceil(n).toLocaleString('en-NP')}`; }
function fmtUSD(n: number) { return `$${Math.ceil(n).toLocaleString('en-US')}`; }

/** Returns 'expired' | 'expiring-soon' | 'valid' | 'no-date' */
function getValidityStatus(validUntil: string | null | undefined): 'expired' | 'expiring-soon' | 'valid' | 'no-date' {
  if (!validUntil) return 'no-date';
  const end  = new Date(validUntil);
  const now  = new Date();
  if (isNaN(end.getTime())) return 'no-date';
  if (end < now) return 'expired';
  const msIn14Days = 14 * 24 * 60 * 60 * 1000;
  if (end.getTime() - now.getTime() <= msIn14Days) return 'expiring-soon';
  return 'valid';
}

function fmtValidUntil(validUntil: string | null | undefined): string {
  if (!validUntil) return '—';
  try {
    return new Date(validUntil).toLocaleDateString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return validUntil; }
}

/** Sectors with several validity periods share an inventory sector id (or charter route name). */
function sectorGroupKey(s: { inventorySectorId?: string; sectorName?: string; id?: string }, isCharter: boolean, idx: number): string {
  if (s.inventorySectorId) return `inv:${s.inventorySectorId}`;
  if (isCharter && s.sectorName?.trim()) return `name:${s.sectorName.trim().toLowerCase()}`;
  return `row:${s.id ?? idx}`;
}

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function PricePill({ value, fmt, variant }: {
  value:   number;
  fmt:     (n: number) => string;
  variant: 'emerald' | 'indigo' | 'sky' | 'rose' | 'violet';
}) {
  const cls = {
    emerald: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    indigo:  'bg-indigo-50 border-indigo-200 text-indigo-700',
    sky:     'bg-sky-50 border-sky-200 text-sky-700',
    rose:    'bg-rose-50 border-rose-200 text-rose-700',
    violet:  'bg-violet-50 border-violet-200 text-violet-700',
  }[variant];
  if (!value || value <= 0) return <span className="text-stone-300 text-xs">—</span>;
  return (
    <span className={cn('text-xs font-semibold rounded-md px-2.5 py-1 tabular-nums border font-mono', cls)}>
      {fmt(value)}
    </span>
  );
}

export function AirlineV2RatesTab({ airlineV2, usdRate }: Props) {
  const isSales = useIsSales();   // Sales dept: no Base / Charter price, Fuel, Airport, VAT% or Markup% columns
  const [tableCollapsed, setTableCollapsed] = useState(false);
  const { sectors, serviceType, vatRate, markupPct, airlineType } = airlineV2;
  const isCommission    = serviceType === 'commission';
  const isForeigner     = airlineType === 'foreigner';
  const isCharter       = airlineType === 'charter';
  const isInternational = isFlatUsdAirline(airlineType); // international OR charter — flat USD + markup%
  const hideCostColumns = isSales;   // Sales dept: no Base/Charter price, Fuel, Airport, VAT% or Markup% columns
  const vat             = vatRate ?? 13;
  const fmt             = isForeigner || isInternational ? fmtUSD : fmtNPR;
  const resolvedUsdRate = usdRate ?? null;
  const hasUsdRate      = !!resolvedUsdRate && resolvedUsdRate > 0;

  if (!sectors?.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <Plane className="w-8 h-8 text-stone-300 mb-3" />
        <p className="text-sm font-medium text-stone-500">No sectors configured</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to add sector fares.</p>
      </div>
    );
  }

  const enriched = useMemo(() => sectors.map(s => {
    // For international use per-sector markupPct; fall back to top-level markupPct then 10
    const effectiveMarkup = isInternational
      ? (s.markupPct ?? markupPct ?? DEFAULT_FLAT_MARKUP_PCT)
      : (markupPct ?? 0);

    const calc = calcAirlineSectorPrices({
      baseFareRate:      s.baseFareRate,
      fuelSurchargeRate: s.fuelSurchargeRate,
      airportTaxRate:    s.airportTaxRate,
      vatPct:            s.vatRateSnapshot ?? vat,
      markupPct:         effectiveMarkup,
      usdRate:           resolvedUsdRate,
      airlineType,
    });
    return {
      ...s,
      effectiveMarkup,
      sellingNPR:       calc.sellingNPR,
      sellingUSD:       calc.sellingUSD,
      agentPriceNPR:    calc.agentPriceNPR,
      agentPriceUSD:    calc.agentPriceUSD,
      rmtPriceNPR:      calc.rmtPriceNPR,
      rmtPriceUSD:      calc.rmtPriceUSD,
      commissionAmount: calc.commissionAmount,
      validityStatus:   getValidityStatus(s.validUntil),
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [sectors, vat, markupPct, resolvedUsdRate, airlineType]);

  // ── Group validity periods of the same sector: newest validity first ────────
  const groupedRows = (() => {
    const groups = new Map<string, typeof enriched>();
    enriched.forEach((r, i) => {
      const k = sectorGroupKey(r, isCharter, i);
      const arr = groups.get(k);
      if (arr) arr.push(r); else groups.set(k, [r]);
    });
    const out: { key: string; rows: typeof enriched }[] = [];
    groups.forEach((rows, key) => {
      const sorted = rows
        .map((r, i) => ({ r, i }))
        .sort((a, b) => {
          const fa = a.r.validFrom ?? '';
          const fb = b.r.validFrom ?? '';
          if (fa !== fb) return fb.localeCompare(fa);
          const ua = a.r.validUntil ?? '';
          const ub = b.r.validUntil ?? '';
          if (ua !== ub) return ub.localeCompare(ua);
          return a.i - b.i;
        })
        .map(x => x.r);
      out.push({ key, rows: sorted });
    });
    return out;
  })();

  const today = todayISO();

  // Per sector group: the row that is "in force" — current one, else the nearest upcoming,
  // else the most recent one. Used for totals and for the "Current / Previous" tags.
  const activeRowIdOf = new Map<string, string | undefined>();
  groupedRows.forEach(g => {
    const current  = g.rows.find(r => (!r.validFrom || r.validFrom <= today) && (!r.validUntil || r.validUntil >= today));
    const upcoming = [...g.rows].reverse().find(r => r.validFrom && r.validFrom > today);
    activeRowIdOf.set(g.key, (current ?? upcoming ?? g.rows[0])?.id);
  });
  const activeRows = groupedRows.flatMap(g => g.rows.filter(r => r.id === activeRowIdOf.get(g.key)).slice(0, 1));

  // A validity period that has been followed by a newer one is "previous" — it must not
  // raise expiry warnings, because the sector is already covered.
  const isSuperseded = (r: (typeof enriched)[number], rows: typeof enriched) =>
    rows.length > 1 && rows.some(o => o !== r && (o.validFrom ?? '') > (r.validFrom ?? ''));

  const supersededIds = new Set<string>();
  groupedRows.forEach(g => g.rows.forEach(r => { if (isSuperseded(r, g.rows)) supersededIds.add(r.id); }));

  const expiredSectors      = enriched.filter(s => s.validityStatus === 'expired'       && !supersededIds.has(s.id));
  const expiringSoonSectors = enriched.filter(s => s.validityStatus === 'expiring-soon' && !supersededIds.has(s.id));

  // Totals count one row per sector (the one in force) so extra validities never double-count
  const totalSellingNPR = activeRows.reduce((acc, r) => acc + r.sellingNPR, 0);
  const totalSellingUSD = activeRows.reduce((acc, r) => acc + r.sellingUSD, 0);
  const totalAgentNPR   = activeRows.reduce((acc, r) => acc + r.agentPriceNPR, 0);
  const totalAgentUSD   = activeRows.reduce((acc, r) => acc + r.agentPriceUSD, 0);

  const currencyLabel = isForeigner || isInternational ? 'USD' : 'NPR';

  // ── Airline type display label ──────────────────────────────────────────────
  const airlineTypeLabel = isCharter
    ? 'Charter'
    : isInternational
    ? 'International'
    : isForeigner
      ? 'Foreigner'
      : airlineType
        ? 'Domestic'
        : '—';

  const sectorCount = groupedRows.length;
  const airlineTypeSub = isInternational
    ? `${sectorCount} sector${sectorCount !== 1 ? 's' : ''} · USD`
    : `${sectorCount} sector${sectorCount !== 1 ? 's' : ''} · ${currencyLabel}`;

  // ── Table badge label ───────────────────────────────────────────────────────
  const tableBadgeLabel = isCharter
    ? 'Charter Flight · USD'
    : isInternational
    ? 'International Sector · USD'
    : isForeigner
      ? 'Foreigner Fare Base · USD'
      : 'Domestic Fare Base · NPR';

  const tableBadgeCls = isCharter
    ? 'bg-amber-50 text-amber-700 border-amber-200'
    : isInternational
    ? 'bg-sky-50 text-sky-700 border-sky-200'
    : isForeigner
      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
      : 'bg-sky-50 text-sky-700 border-sky-200';

  // Check if any sector has terms & conditions
  const hasSectorTerms = enriched.some(s => s.termAndCondition);

  return (
    <div className="space-y-4">

      {/* ── Expiry banners ─────────────────────────────────────────────── */}

      {expiredSectors.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-red-50 border border-red-200 rounded-xl">
          <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-red-700 mb-1">
              {expiredSectors.length === 1
                ? '1 sector fare has expired'
                : `${expiredSectors.length} sector fares have expired`}
            </p>
            <p className="text-[11px] text-red-500 leading-relaxed">
              The following sector{expiredSectors.length !== 1 ? 's are' : ' is'} past their validity date and{' '}
              <span className="font-semibold">should not be used for new bookings</span> until updated:{' '}
              <span className="font-mono font-semibold">
                {expiredSectors.map(s => s.sectorName || 'Unnamed').join(', ')}
              </span>
            </p>
          </div>
        </div>
      )}

      {expiringSoonSectors.length > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-amber-700 mb-1">
              {expiringSoonSectors.length === 1
                ? '1 sector fare expires within 14 days'
                : `${expiringSoonSectors.length} sector fares expire within 14 days`}
            </p>
            <p className="text-[11px] text-amber-600 leading-relaxed">
              <span className="font-mono font-semibold">
                {expiringSoonSectors.map(s => s.sectorName || 'Unnamed').join(', ')}
              </span>
              {' — '}consider updating these fares before they lapse.
            </p>
          </div>
        </div>
      )}

      {/* ── Summary cards ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Airline type</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Plane className="w-3.5 h-3.5 text-indigo-500" />
            <p className="text-sm font-semibold text-indigo-700">{airlineTypeLabel}</p>
          </div>
          <p className="text-[10px] text-stone-400 mt-1">{airlineTypeSub}</p>
        </div>

        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          {isInternational ? (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Markup rate</p>
              <p className="text-2xl font-semibold text-sky-700 tabular-nums mt-0.5">Per sector</p>
              <p className="text-[10px] text-stone-400">Base fare + markup = selling</p>
            </>
          ) : (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">VAT rate</p>
              <p className="text-2xl font-semibold text-stone-800 tabular-nums mt-0.5">{vat}%</p>
              <p className="text-[10px] text-stone-400">Financial policy</p>
            </>
          )}
        </div>

        <div className="bg-stone-50 border border-stone-100 rounded-xl px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">Service type</p>
          {isInternational ? (
            <>
              <p className="text-sm font-semibold mt-0.5 text-sky-700">{isCharter ? 'Charter' : 'International'}</p>
              <p className="text-[10px] text-stone-400 mt-0.5">{isCharter ? 'Charter price + markup → USD only' : 'Base + markup → USD only'}</p>
            </>
          ) : (
            <>
              <p className={cn('text-sm font-semibold mt-0.5', isCommission ? 'text-rose-700' : 'text-emerald-700')}>
                {isCommission ? 'Commission' : 'Non-Commission'}
              </p>
              {isCommission && markupPct != null && (
                <p className="text-[10px] text-stone-400 mt-0.5">{markupPct}% of selling price</p>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Formula note ───────────────────────────────────────────────── */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-stone-50 border border-stone-200 rounded-lg">
        <Info className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
        <p className="text-[11px] text-stone-500 leading-relaxed">
          {isInternational ? (
            <>
              <span className="font-semibold text-stone-600">Selling price (USD):</span>{' '}
              {isCharter ? 'Charter price' : 'Base fare'} (USD) + per-sector markup% = Selling price (USD). No VAT, no currency conversion.
            </>
          ) : (
            <>
              <span className="font-semibold text-stone-600">Selling price:</span>{' '}
              Base + VAT({vat}%) + Fuel + VAT(Fuel) + Airport
              {isCommission && (
                <>
                  {' · '}
                  <span className="font-semibold text-stone-600">Agent price:</span>{' '}
                  Selling − ({markupPct ?? 0}% of Selling)
                  {' · '}
                  <span className="font-semibold text-stone-600">RMT price:</span>{' '}
                  Base fare − {markupPct ?? 0}% commission, then the same VAT, fuel and airport charges
                </>
              )}
              {' → '}
              {isForeigner
                ? 'All amounts in USD · math.ceil applied.'
                : `Selling in NPR (math.ceil)${hasUsdRate ? ` · USD = ceil(NPR ÷ ${Number(resolvedUsdRate).toLocaleString()})` : ' · configure USD rate for USD equivalent'}.`
              }
            </>
          )}
        </p>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────── */}
      <div className="border border-stone-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setTableCollapsed(c => !c)}
          aria-expanded={!tableCollapsed}
          className={cn(
            'w-full flex items-center gap-2 px-4 py-3 bg-stone-50 text-left',
            !tableCollapsed && 'border-b border-stone-200',
          )}
        >
          <Plane className="w-3.5 h-3.5 text-stone-400" />
          <span className="text-xs font-semibold text-stone-600">Sector fare table</span>
          <span className={cn('ml-auto text-[10px] font-semibold px-2 py-0.5 rounded border', tableBadgeCls)}>
            {tableBadgeLabel}
          </span>
          <ChevronDown className={cn('w-4 h-4 text-stone-400 transition-transform', !tableCollapsed && 'rotate-180')} />
        </button>

        {!tableCollapsed && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[700px]">
            <thead>
              <tr className="border-b border-stone-100 bg-white">
                <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">
                  Sector
                </th>
                {!hideCostColumns && (
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-500 uppercase">
                    {isCharter ? 'Charter price' : 'Base'} ({isInternational ? 'USD' : currencyLabel})
                  </th>
                )}
                {/* Fuel & airport columns — hidden for international (and for Sales) */}
                {!isInternational && !hideCostColumns && (
                  <>
                    <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-amber-500 uppercase">
                      Fuel ({currencyLabel})
                    </th>
                    <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-sky-500 uppercase">
                      Airport ({currencyLabel})
                    </th>
                  </>
                )}
                {/* VAT% — hidden for international (and for Sales) */}
                {!isInternational && !hideCostColumns && (
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">
                    VAT%
                  </th>
                )}
                {/* Markup% — shown for international (per sector) */}
                {isInternational && !hideCostColumns && (
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-sky-500 uppercase">
                    Markup%
                  </th>
                )}
                <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">
                  Selling price
                </th>
                {/* Agent price column — only for commission (never for international) */}
                {isCommission && !isInternational && (
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-rose-500 uppercase">
                    Agent price
                  </th>
                )}
                {/* RMT price column — same visibility as Agent price */}
                {isCommission && !isInternational && (
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-violet-500 uppercase">
                    RMT price
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {groupedRows.flatMap(g => g.rows.map(r => ({ r, multi: g.rows.length > 1, groupKey: g.key }))).map(({ r: s, multi, groupKey }, idx) => {
                const isExpired      = s.validityStatus === 'expired';
                const isExpiringSoon = s.validityStatus === 'expiring-soon';
                const isPrevious     = multi && supersededIds.has(s.id);
                const isInForce      = multi && activeRowIdOf.get(groupKey) === s.id;

                return (
                  <tr
                    key={s.id ?? idx}
                    className={cn(
                      'border-b border-stone-50 last:border-0 transition-colors',
                      isExpired
                        ? 'bg-red-50/60 hover:bg-red-50'
                        : isExpiringSoon
                          ? 'bg-amber-50/40 hover:bg-amber-50/60'
                          : 'hover:bg-stone-50/50',
                    )}
                  >
                    {/* Sector name + validity */}
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className={cn(
                            'font-mono font-semibold text-xs',
                            isExpired ? 'text-red-700' : 'text-stone-800',
                          )}>
                            {s.sectorName || '—'}
                          </span>
                          {isCharter && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200">
                              {CHARTER_AIRCRAFT_OPTIONS.find(o => o.value === s.aircraftType)?.label ?? 'Helicopter'}
                            </span>
                          )}
                          {isInForce && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 uppercase tracking-wide">
                              {s.validFrom && s.validFrom > today ? 'Upcoming' : 'Current'}
                            </span>
                          )}
                          {isPrevious && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-500 uppercase tracking-wide">
                              Previous
                            </span>
                          )}
                          {isExpired && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase tracking-wide">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              Expired
                            </span>
                          )}
                          {isExpiringSoon && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase tracking-wide">
                              <Clock className="w-2.5 h-2.5" />
                              Expiring soon
                            </span>
                          )}
                        </div>
                        {(s.validFrom || s.validUntil) && (
                          <span className={cn(
                            'text-[9px]',
                            isExpired        ? 'text-red-400'
                            : isExpiringSoon ? 'text-amber-500'
                            : 'text-stone-400',
                          )}>
                            {s.validFrom ?? '?'} → {fmtValidUntil(s.validUntil)}
                            {isExpired && (
                              <span className="ml-1 font-semibold text-red-500">· expired</span>
                            )}
                          </span>
                        )}
                        {/* Per-sector terms & conditions snippet */}
                        {s.termAndCondition && (
                          <span className="text-[9px] text-stone-400 italic truncate max-w-[200px]" title={s.termAndCondition}>
                            T&C: {s.termAndCondition}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Base fare */}
                    {!hideCostColumns && (
                      <td className="px-3 py-3 text-right">
                        <span className={cn('text-xs font-mono tabular-nums', isExpired ? 'text-red-400' : 'text-stone-600')}>
                          {isInternational
                            ? fmtUSD(s.baseFareRate)
                            : fmt(s.baseFareRate)
                          }
                        </span>
                      </td>
                    )}

                    {/* Fuel surcharge — hidden for international (and for Sales) */}
                    {!isInternational && !hideCostColumns && (
                      <td className="px-3 py-3 text-right">
                        <span className={cn('text-xs font-mono tabular-nums', isExpired ? 'text-red-300' : 'text-amber-600')}>
                          {fmt(s.fuelSurchargeRate)}
                        </span>
                      </td>
                    )}

                    {/* Airport charge — hidden for international (and for Sales) */}
                    {!isInternational && !hideCostColumns && (
                      <td className="px-3 py-3 text-right">
                        <span className={cn('text-xs font-mono tabular-nums', isExpired ? 'text-red-300' : 'text-sky-600')}>
                          {fmt(s.airportTaxRate)}
                        </span>
                      </td>
                    )}

                    {/* VAT % — hidden for international (and for Sales) */}
                    {!isInternational && !hideCostColumns && (
                      <td className="px-3 py-3 text-right">
                        <span className="text-xs text-stone-400 font-mono">
                          {s.vatRateSnapshot ?? vat}%
                        </span>
                      </td>
                    )}

                    {/* Markup % — per sector for international */}
                    {isInternational && !hideCostColumns && (
                      <td className="px-3 py-3 text-right">
                        <span className="text-xs text-sky-600 font-mono font-semibold">
                          {s.effectiveMarkup}%
                        </span>
                      </td>
                    )}

                    {/* ── Selling price cell ── */}
                    <td className="px-3 py-3 text-right">
                      {isExpired ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-[9px] font-semibold text-red-400 uppercase tracking-wide">Do not use</span>
                          <span className="text-xs font-mono text-red-300 line-through tabular-nums">
                            {fmtUSD(s.sellingUSD)}
                          </span>
                          {!isForeigner && !isInternational && s.sellingNPR > 0 && (
                            <span className="text-[9px] font-mono text-red-300/70 line-through tabular-nums">
                              {fmtNPR(s.sellingNPR)}
                            </span>
                          )}
                        </div>
                      ) : isInternational ? (
                        <PricePill value={s.sellingUSD} fmt={fmtUSD} variant="emerald" />
                      ) : isForeigner ? (
                        <PricePill value={s.sellingUSD} fmt={fmtUSD} variant="emerald" />
                      ) : (
                        <div className="flex flex-col items-end gap-1">
                          {hasUsdRate && s.sellingUSD > 0 ? (
                            <PricePill value={s.sellingUSD} fmt={fmtUSD} variant="sky" />
                          ) : !hasUsdRate ? (
                            <span className="text-[9px] text-stone-300 italic">USD rate N/A</span>
                          ) : null}
                          {s.sellingNPR > 0 && (
                            <span className="text-[9px] font-mono text-stone-400 tabular-nums">{fmtNPR(s.sellingNPR)}</span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* ── Agent price cell (commission only, never international) ── */}
                    {isCommission && !isInternational && (
                      <td className="px-3 py-3 text-right">
                        {isExpired ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="text-[9px] font-semibold text-red-400 uppercase tracking-wide">Do not use</span>
                            {isForeigner ? (
                              <span className="text-xs font-mono text-red-300 line-through tabular-nums">{fmtUSD(s.agentPriceUSD)}</span>
                            ) : (
                              <>
                                {hasUsdRate && s.agentPriceUSD > 0 && (
                                  <span className="text-xs font-mono text-red-300 line-through tabular-nums">{fmtUSD(s.agentPriceUSD)}</span>
                                )}
                                {s.agentPriceNPR > 0 && (
                                  <span className="text-[9px] font-mono text-red-300/70 line-through tabular-nums">{fmtNPR(s.agentPriceNPR)}</span>
                                )}
                              </>
                            )}
                          </div>
                        ) : isForeigner ? (
                          <PricePill value={s.agentPriceUSD} fmt={fmtUSD} variant="rose" />
                        ) : (
                          <div className="flex flex-col items-end gap-1">
                            {hasUsdRate && s.agentPriceUSD > 0 ? (
                              <PricePill value={s.agentPriceUSD} fmt={fmtUSD} variant="rose" />
                            ) : !hasUsdRate ? (
                              <span className="text-[9px] text-stone-300 italic">USD rate N/A</span>
                            ) : null}
                            {s.agentPriceNPR > 0 && (
                              <span className="text-[9px] font-mono text-rose-400 tabular-nums">{fmtNPR(s.agentPriceNPR)}</span>
                            )}
                          </div>
                        )}
                      </td>
                    )}

                    {/* ── RMT price cell (commission only, never international) ── */}
                    {isCommission && !isInternational && (
                      <td className="px-3 py-3 text-right">
                        {isExpired ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="text-[9px] font-semibold text-red-400 uppercase tracking-wide">Do not use</span>
                            {isForeigner ? (
                              <span className="text-xs font-mono text-red-300 line-through tabular-nums">{fmtUSD(s.rmtPriceUSD)}</span>
                            ) : (
                              <>
                                {hasUsdRate && s.rmtPriceUSD > 0 && (
                                  <span className="text-xs font-mono text-red-300 line-through tabular-nums">{fmtUSD(s.rmtPriceUSD)}</span>
                                )}
                                {s.rmtPriceNPR > 0 && (
                                  <span className="text-[9px] font-mono text-red-300/70 line-through tabular-nums">{fmtNPR(s.rmtPriceNPR)}</span>
                                )}
                              </>
                            )}
                          </div>
                        ) : isForeigner ? (
                          <PricePill value={s.rmtPriceUSD} fmt={fmtUSD} variant="violet" />
                        ) : (
                          <div className="flex flex-col items-end gap-1">
                            {hasUsdRate && s.rmtPriceUSD > 0 ? (
                              <PricePill value={s.rmtPriceUSD} fmt={fmtUSD} variant="violet" />
                            ) : !hasUsdRate ? (
                              <span className="text-[9px] text-stone-300 italic">USD rate N/A</span>
                            ) : null}
                            {s.rmtPriceNPR > 0 && (
                              <span className="text-[9px] font-mono text-violet-400 tabular-nums">{fmtNPR(s.rmtPriceNPR)}</span>
                            )}
                          </div>
                        )}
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

      {/* ── Footer totals ───────────────────────────────────────────────── */}
      {enriched.length > 0 && (
        <div className={cn(
          'flex items-center justify-between px-5 py-3.5 rounded-xl text-white',
          expiredSectors.length > 0 ? 'bg-red-900' : 'bg-stone-900',
        )}>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
              Total · {sectorCount} sector{sectorCount !== 1 ? 's' : ''}
            </span>
            {expiredSectors.length > 0 && (
              <span className="text-[10px] text-red-400 flex items-center gap-1">
                <AlertTriangle className="w-2.5 h-2.5" />
                {expiredSectors.length} expired sector{expiredSectors.length !== 1 ? 's' : ''} included in total
              </span>
            )}
          </div>

          <div className="flex items-center gap-8">
            {/* International — always USD selling */}
            {isInternational ? (
              <div className="text-right">
                <p className="text-[10px] text-stone-400 mb-0.5">Total selling (USD)</p>
                <p className="text-sm font-semibold tabular-nums text-emerald-300 font-mono">
                  {fmtUSD(totalSellingUSD)}
                </p>
              </div>
            ) : isForeigner ? (
              <div className="text-right">
                <p className="text-[10px] text-stone-400 mb-0.5">Total selling (USD)</p>
                <p className="text-sm font-semibold tabular-nums text-emerald-300 font-mono">
                  {fmtUSD(totalSellingUSD)}
                </p>
              </div>
            ) : (
              <>
                <div className="text-right">
                  <p className="text-[10px] text-stone-400 mb-0.5">Total selling (NPR)</p>
                  <p className="text-sm font-semibold tabular-nums text-sky-300 font-mono">
                    {fmtNPR(totalSellingNPR)}
                  </p>
                </div>
                {hasUsdRate ? (
                  <div className="text-right">
                    <p className="text-[10px] text-stone-400 mb-0.5">≈ Total selling (USD)</p>
                    <p className="text-sm font-semibold tabular-nums text-emerald-300 font-mono">
                      {fmtUSD(totalSellingUSD)}
                    </p>
                  </div>
                ) : (
                  <div className="text-right">
                    <p className="text-[10px] text-stone-400 mb-0.5">≈ Total selling (USD)</p>
                    <p className="text-xs text-stone-500 italic">USD rate not configured</p>
                  </div>
                )}
              </>
            )}

            {/* Agent price totals — only for commission, never international */}
            {isCommission && !isInternational && (
              <>
                <div className="w-px h-8 bg-stone-700" />
                {isForeigner ? (
                  <div className="text-right">
                    <p className="text-[10px] text-rose-400 mb-0.5">Total agent price (USD)</p>
                    <p className="text-sm font-semibold tabular-nums text-rose-300 font-mono">
                      {fmtUSD(totalAgentUSD)}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="text-right">
                      <p className="text-[10px] text-rose-400 mb-0.5">Total agent price (NPR)</p>
                      <p className="text-sm font-semibold tabular-nums text-rose-300 font-mono">
                        {fmtNPR(totalAgentNPR)}
                      </p>
                    </div>
                    {hasUsdRate && (
                      <div className="text-right">
                        <p className="text-[10px] text-rose-400 mb-0.5">≈ Agent price (USD)</p>
                        <p className="text-sm font-semibold tabular-nums text-rose-300 font-mono">
                          {fmtUSD(totalAgentUSD)}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Per-sector Terms & Conditions ───────────────────────────────── */}
      {hasSectorTerms && (
        <div className="space-y-2">
          {enriched
            .filter(s => s.termAndCondition)
            .map((s, i) => (
              <div key={s.id ?? i} className="px-4 py-3 bg-stone-50 border border-stone-200 rounded-xl">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1">
                  <span className="font-mono text-stone-600">{s.sectorName || 'Sector'}</span>
                  {' '}· Terms &amp; Conditions
                </p>
                <p className="text-xs text-stone-600 leading-relaxed whitespace-pre-line">
                  {s.termAndCondition}
                </p>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}