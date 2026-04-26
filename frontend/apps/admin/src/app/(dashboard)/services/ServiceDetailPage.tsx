'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Edit3, Trash2, AlertCircle,
  BadgePercent, Plane, Truck, Users,
  Phone,
  FileText,
  Mail,
  Hash,
  Building2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  serviceApi,
  serviceInventoryApi,
  servicePartnerGroupApi,
  type Service,
  type GuideStaffRateRecord,
} from '@/lib/api/serviceApi';
import {
  useCurrencyConverter, getCurrSymbol, PriceCell, calcFIT, calcGIT,
} from '@/app/(dashboard)/vendors/components/vendorShared';
import { TransportPricingTab } from './components/TransportPricingTab';

// ── Types ─────────────────────────────────────────────────────────────────────

interface PartnerGroup {
  id:               string;
  name:             string;
  color:            string | null;
  fitMargin:        number;
  gitMargin:        number;
  commissionMargin: number;
  baseCommPct:      number;
  markupPercentage: number;
  partnerType:      string | null;
  code:             string | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return d; }
}

const STATUS_CFG: Record<string, { bar: string; badge: string; dot: string }> = {
  active:   { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  inactive: { bar: 'bg-stone-300',   badge: 'bg-stone-100 text-stone-500 border-stone-200',      dot: 'bg-stone-400'  },
  pending:  { bar: 'bg-amber-400',   badge: 'bg-amber-50 text-amber-700 border-amber-200',        dot: 'bg-amber-400'  },
};

const CATEGORY_EMOJI: Record<string, string> = {
  Transport:      '🚐',
  Airline:        '✈️',
  'Guide / Staff': '🧭',
};

// ── Primitives ────────────────────────────────────────────────────────────────

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md border',
      className,
    )}>
      {children}
    </span>
  );
}

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
      <div className="text-stone-200 mb-3">{icon}</div>
      <p className="text-xs text-stone-400 font-medium">{text}</p>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col h-full animate-pulse bg-stone-50">
      <div className="h-[140px] bg-white border-b border-stone-200 shrink-0" />
      <div className="flex-1 p-5 space-y-4">
        {[80, 140, 220, 160].map((h, i) => (
          <div key={i} className="rounded-2xl bg-stone-100" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}

function NetCell({ value, currency }: { value: number | null | undefined; currency: string }) {
  const sym = getCurrSymbol(currency);
  if (!value) return (
    <div className="rounded-lg px-2 py-1.5 text-xs text-center bg-stone-50 text-stone-300 border border-stone-100">—</div>
  );
  return (
    <div className="rounded-lg px-2 py-1.5 text-xs text-center bg-stone-50 text-stone-600 border border-stone-200 font-semibold tabular-nums">
      {sym} {value.toLocaleString()}
    </div>
  );
}

// ── TAB: Guide / Staff rates ──────────────────────────────────────────────────
function GuideStaffTab({
  rates,
  usdRate,
}: {
  rates:   GuideStaffRateRecord[];
  usdRate: number | null;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);

  function resolveFileUrl(url: string | null | undefined): string {
    if (!url) return '';
    if (url.startsWith('http')) return url;
    return `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}${url}`;
  }

  if (!rates || rates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
        <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center mb-4">
          <Users className="w-6 h-6 text-orange-300" />
        </div>
        <p className="text-sm font-semibold text-stone-500 mb-1">No guide / staff rates configured</p>
        <p className="text-xs text-stone-400">Edit this service to add guide pricing.</p>
      </div>
    );
  }

  const totalNpr = rates.reduce((s, r) => s + (r.totalNpr ?? 0), 0);
  const totalUsd = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);

  return (
    <div className="space-y-5">

      {/* ── Summary strip ── */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-stone-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Total Guides</p>
          <p className="text-3xl font-bold text-stone-900 tabular-nums">{rates.length}</p>
          <p className="text-[10px] text-stone-400">staff members</p>
        </div>
        <div className="bg-gradient-to-br from-orange-50 to-amber-50 border border-orange-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-orange-400">Total (NPR)</p>
          <p className="text-3xl font-bold text-orange-700 tabular-nums">
            {Math.round(totalNpr).toLocaleString()}
          </p>
          <p className="text-[10px] text-orange-400">Nepali Rupees</p>
        </div>
        <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col gap-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-500">Total (USD)</p>
          <p className="text-3xl font-bold text-emerald-700 tabular-nums">
            $ {totalUsd.toLocaleString()}
          </p>
          {usdRate && <p className="text-[10px] text-emerald-400">@ NPR {usdRate.toLocaleString()} / USD</p>}
        </div>
      </div>

      {/* ── Guide cards ── */}
      <div className="space-y-2">
        {rates.map((row, idx) => {
          const initials   = (row.guideName ?? '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
          const isExpanded = expanded === String(idx);
          const licenseUrl = resolveFileUrl((row as any).guideLicenseUrl);

          // Hue cycle for avatars
          const avatarColors = [
            'bg-orange-100 text-orange-700 border-orange-200',
            'bg-violet-100 text-violet-700 border-violet-200',
            'bg-emerald-100 text-emerald-700 border-emerald-200',
            'bg-blue-100 text-blue-700 border-blue-200',
            'bg-rose-100 text-rose-700 border-rose-200',
            'bg-amber-100 text-amber-700 border-amber-200',
          ];
          const avatarCls = avatarColors[idx % avatarColors.length];

          return (
            <div key={idx}
              className={cn(
                'bg-white border rounded-2xl overflow-hidden shadow-sm transition-all duration-200',
                isExpanded ? 'border-orange-300 shadow-md' : 'border-stone-200 hover:border-stone-300',
              )}
            >
              {/* ── Card header (always visible) ── */}
              <button
                type="button"
                onClick={() => setExpanded(isExpanded ? null : String(idx))}
                className="w-full flex items-center gap-4 px-5 py-4 text-left"
              >
                {/* Avatar */}
                <div className={cn(
                  'w-10 h-10 rounded-xl border-2 flex items-center justify-center text-sm font-bold shrink-0',
                  avatarCls,
                )}>
                  {initials}
                </div>

                {/* Name + meta */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-stone-900">{row.guideName}</p>
                    {(row as any).roleName && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700">
                        {(row as any).roleName}
                      </span>
                    )}
                    {(row as any).statusName && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                        ● {(row as any).statusName}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    {(row as any).contactNumber && (
                      <span className="text-[10px] text-stone-400 flex items-center gap-1">
                        <Phone className="w-2.5 h-2.5" />{(row as any).contactNumber}
                      </span>
                    )}
                    {(row as any).email && (
                      <span className="text-[10px] text-stone-400 flex items-center gap-1">
                        <Mail className="w-2.5 h-2.5" />{(row as any).email}
                      </span>
                    )}
                  </div>
                </div>

                {/* Pricing pills */}
                <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                  <div className="text-right">
                    <p className="text-[10px] text-stone-400 font-medium">
                      {row.numberOfDays}d × NPR {Number(row.paymentPerDay).toLocaleString()}
                    </p>
                    <p className="text-xs font-bold text-orange-700 tabular-nums">
                      NPR {Math.round(row.totalNpr ?? 0).toLocaleString()}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5 tabular-nums">
                    $ {(row.totalUsd ?? 0).toLocaleString()}
                  </span>
                  <div className={cn(
                    'w-5 h-5 rounded-full border flex items-center justify-center transition-transform duration-200 shrink-0',
                    isExpanded ? 'border-orange-300 bg-orange-50 rotate-180' : 'border-stone-200 bg-stone-50',
                  )}>
                    <svg className={cn('w-2.5 h-2.5', isExpanded ? 'text-orange-500' : 'text-stone-400')}
                      fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              </button>

              {/* ── Expanded detail ── */}
              {isExpanded && (
                <div className="border-t border-stone-100 bg-stone-50/50">

                  {/* Pricing breakdown */}
                  <div className="px-5 py-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Pay / Day',     value: `NPR ${Number(row.paymentPerDay).toLocaleString()}`,                  sub: 'base rate',         cls: 'text-stone-700' },
                      { label: 'Markup',         value: `${row.markupPercentage ?? 0}%`,                                      sub: 'from partner group', cls: 'text-amber-700'  },
                      { label: 'Rate w/ Markup', value: `NPR ${Math.round(row.baseRateWithMarkup ?? 0).toLocaleString()}`,   sub: 'per day',           cls: 'text-amber-700'  },
                      { label: 'Days',           value: String(row.numberOfDays ?? 1),                                        sub: 'total days',        cls: 'text-stone-700'  },
                    ].map(c => (
                      <div key={c.label} className="bg-white rounded-xl border border-stone-200 px-3 py-2.5">
                        <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1">{c.label}</p>
                        <p className={cn('text-sm font-bold tabular-nums', c.cls)}>{c.value}</p>
                        <p className="text-[9px] text-stone-400 mt-0.5">{c.sub}</p>
                      </div>
                    ))}
                  </div>

                  {/* Extra info */}
                  <div className="px-5 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">

                    {/* Contact / PAN / Banking */}
                    {((row as any).panNo || (row as any).bankingDetails || (row as any).contactNumber || (row as any).email) && (
                      <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-2">Details</p>
                        {(row as any).contactNumber && (
                          <div className="flex items-center gap-2.5">
                            <div className="w-6 h-6 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                              <Phone className="w-3 h-3 text-stone-400" />
                            </div>
                            <span className="text-xs text-stone-700 font-medium">{(row as any).contactNumber}</span>
                          </div>
                        )}
                        {(row as any).email && (
                          <div className="flex items-center gap-2.5">
                            <div className="w-6 h-6 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                              <Mail className="w-3 h-3 text-stone-400" />
                            </div>
                            <span className="text-xs text-stone-700 font-medium">{(row as any).email}</span>
                          </div>
                        )}
                        {(row as any).panNo && (
                          <div className="flex items-center gap-2.5">
                            <div className="w-6 h-6 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                              <Hash className="w-3 h-3 text-stone-400" />
                            </div>
                            <div>
                              <p className="text-[9px] text-stone-400 font-semibold uppercase tracking-wider">PAN</p>
                              <p className="text-xs text-stone-700 font-medium font-mono">{(row as any).panNo}</p>
                            </div>
                          </div>
                        )}
                        {(row as any).bankingDetails && (
                          <div className="flex items-start gap-2.5">
                            <div className="w-6 h-6 rounded-lg bg-stone-100 flex items-center justify-center shrink-0 mt-0.5">
                              <Building2 className="w-3 h-3 text-stone-400" />
                            </div>
                            <div>
                              <p className="text-[9px] text-stone-400 font-semibold uppercase tracking-wider mb-0.5">Banking</p>
                              <p className="text-xs text-stone-700 leading-relaxed whitespace-pre-line">{(row as any).bankingDetails}</p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* License */}
                    <div className="bg-white rounded-xl border border-stone-200 p-4">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-3">Guide License</p>
                      {licenseUrl ? (
                        <a
                          href={licenseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-colors group"
                        >
                          <div className="w-9 h-9 rounded-lg bg-emerald-100 border border-emerald-200 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4 text-emerald-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-emerald-800 truncate">
                              {licenseUrl.split('/').pop() ?? 'license-document'}
                            </p>
                            <p className="text-[10px] text-emerald-500 mt-0.5">Click to open ↗</p>
                          </div>
                        </a>
                      ) : (
                        <div className="flex items-center gap-3 p-3 rounded-xl bg-stone-50 border border-dashed border-stone-200">
                          <div className="w-9 h-9 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4 text-stone-300" />
                          </div>
                          <p className="text-xs text-stone-400">No license uploaded</p>
                        </div>
                      )}
                    </div>

                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Footer totals ── */}
      {rates.length > 1 && (
        <div className="flex items-center justify-between px-5 py-3.5 bg-stone-900 rounded-2xl text-white">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
            Grand Total · {rates.length} guides
          </span>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-[10px] text-stone-400 font-medium">NPR</p>
              <p className="text-sm font-bold tabular-nums text-orange-300">
                {Math.round(totalNpr).toLocaleString()}
              </p>
            </div>
            <div className="w-px h-8 bg-stone-700" />
            <div className="text-right">
              <p className="text-[10px] text-stone-400 font-medium">USD</p>
              <p className="text-sm font-bold tabular-nums text-emerald-300">
                $ {totalUsd.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

// ── TAB: Airline rates ────────────────────────────────────────────────────────

function AirlineRatesTab({ service, fitMargin, gitMargin, toUsd, currency }: {
  service:   Service;
  fitMargin: number;
  gitMargin: number;
  toUsd:     (v: number) => number | null;
  currency:  string;
}) {
  const mealRows = (service.airlineServices ?? []) as any[];
  const sectorMap: Record<string, any> = {};

  for (const row of mealRows) {
    const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
    if (!match) continue;
    const [, from, to, cls] = match;
    const key = `${from}-${to}`;
    if (!sectorMap[key]) {
      sectorMap[key] = {
        from, to,
        economyNett: 0, economyFIT: 0, economyGIT: 0,
        businessNett: 0, businessFIT: 0, businessGIT: 0,
      };
    }
    if (cls.toLowerCase() === 'economy') {
      sectorMap[key].economyNett = Number(row.nettRate ?? 0);
      sectorMap[key].economyFIT  = Number(row.fitRate  ?? 0);
      sectorMap[key].economyGIT  = Number(row.gitRate  ?? 0);
    } else {
      sectorMap[key].businessNett = Number(row.nettRate ?? 0);
      sectorMap[key].businessFIT  = Number(row.fitRate  ?? 0);
      sectorMap[key].businessGIT  = Number(row.gitRate  ?? 0);
    }
  }

  const sectors = Object.values(sectorMap);
  if (sectors.length === 0) {
    return <Empty icon={<Plane className="w-8 h-8" />} text="No sector fares configured." />;
  }

  return (
    <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
        <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">
          Sector × Class Fare Table
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[580px]">
          <thead>
            <tr className="bg-white border-b border-stone-100">
              <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-16">FROM</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-16">TO</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center" colSpan={3}>ECONOMY</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center" colSpan={3}>BUSINESS</th>
            </tr>
            <tr className="bg-stone-50/60 border-b border-stone-100">
              <th colSpan={2} />
              {['Net', 'FIT', 'GIT', 'Net', 'FIT', 'GIT'].map((h, i) => (
                <th key={i} className={cn(
                  'px-2 py-1.5 text-[10px] font-bold uppercase text-center min-w-[90px]',
                  h === 'FIT' ? 'text-amber-500' : h === 'GIT' ? 'text-blue-500' : 'text-stone-400',
                )}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sectors.map((s: any, idx: number) => {
              const eFIT = Number(s.economyFIT)  || (s.economyNett  ? calcFIT(s.economyNett,  fitMargin) : 0);
              const eGIT = Number(s.economyGIT)  || (s.economyNett  ? calcGIT(s.economyNett,  gitMargin) : 0);
              const bFIT = Number(s.businessFIT) || (s.businessNett ? calcFIT(s.businessNett, fitMargin) : 0);
              const bGIT = Number(s.businessGIT) || (s.businessNett ? calcGIT(s.businessNett, gitMargin) : 0);
              return (
                <tr key={idx} className={cn(
                  'border-b border-stone-50 last:border-0',
                  idx % 2 ? 'bg-stone-50/40' : 'bg-white',
                )}>
                  <td className="px-4 py-2.5 font-bold font-mono text-stone-800 text-xs">{s.from}</td>
                  <td className="px-3 py-2.5 font-bold font-mono text-stone-800 text-xs">{s.to}</td>
                  <td className="px-2 py-1.5"><NetCell value={s.economyNett  || null} currency={currency} /></td>
                  <td className="px-2 py-1.5"><PriceCell amount={eFIT} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                  <td className="px-2 py-1.5"><PriceCell amount={eGIT} currency={currency} toUsd={toUsd} colorCls="text-blue-700"  borderCls="border-blue-200"  bgCls="bg-blue-50"  /></td>
                  <td className="px-2 py-1.5"><NetCell value={s.businessNett || null} currency={currency} /></td>
                  <td className="px-2 py-1.5"><PriceCell amount={bFIT} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                  <td className="px-2 py-1.5"><PriceCell amount={bGIT} currency={currency} toUsd={toUsd} colorCls="text-blue-700"  borderCls="border-blue-200"  bgCls="bg-blue-50"  /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── TAB: Partner / Margin info ────────────────────────────────────────────────

function MarginTab({ group }: { group: PartnerGroup | null }) {
  if (!group) {
    return <Empty icon={<BadgePercent className="w-8 h-8" />} text="No partner group assigned." />;
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: 'FIT Margin',  value: `${group.fitMargin}%`,  sub: 'Individual traveller', cls: 'from-amber-50 border-amber-200 text-amber-700' },
          { label: 'GIT Margin',  value: `${group.gitMargin}%`,  sub: 'Group inclusive tour',  cls: 'from-blue-50 border-blue-200 text-blue-700'   },
        ].map(c => (
          <div key={c.label} className={cn('rounded-2xl border bg-gradient-to-br to-white px-4 py-3 shadow-sm', c.cls)}>
            <p className="text-[10px] font-bold uppercase tracking-widest opacity-60 mb-2">{c.label}</p>
            <p className="text-2xl font-bold tabular-nums">{c.value}</p>
            <p className="text-[10px] opacity-50 mt-0.5">{c.sub}</p>
          </div>
        ))}
      </div>
      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-100">
          <BadgePercent className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Partner Group</span>
        </div>
        <div className="p-4 grid grid-cols-2 gap-x-6 gap-y-4">
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Group Name</p>
            <p className="text-sm text-stone-800">{group.name}</p>
          </div>
          {group.code && (
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Code</p>
              <p className="text-sm font-mono text-stone-800">{group.code}</p>
            </div>
          )}
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Commission Margin</p>
            <p className="text-sm text-stone-800">{group.commissionMargin}%</p>
          </div>
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Base Commission</p>
            <p className="text-sm text-stone-800">{group.baseCommPct}%</p>
          </div>
          {group.partnerType && (
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Partner Type</p>
              <p className="text-sm text-stone-800">
                {group.partnerType === 'FLAT_RATE'    ? 'Flat Rate'
                  : group.partnerType === 'RATE_WITH_KM' ? 'Rate with KM'
                  : 'Local Vehicle'}
              </p>
            </div>
          )}
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Markup %</p>
            <p className="text-sm text-stone-800">{group.markupPercentage}%</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Tab configs ───────────────────────────────────────────────────────────────

type AnyTabId = 'transport_pricing' | 'airline_rates' | 'guide_staff' | 'margin';

function getTabsForCategory(name: string): { id: AnyTabId; label: string; icon: any }[] {
  if (name === 'Airline') return [
    { id: 'airline_rates', label: 'Sector Fares',      icon: Plane        },
    { id: 'margin',        label: 'Partner & Margins',  icon: BadgePercent },
  ];
  if (name === 'Guide / Staff') return [
    { id: 'guide_staff', label: 'Guide / Staff Rates', icon: Users        },
    { id: 'margin',      label: 'Partner & Margins',   icon: BadgePercent },
  ];
  return [
    { id: 'transport_pricing', label: 'Transport Pricing', icon: Truck        },
    { id: 'margin',            label: 'Partner & Margins',  icon: BadgePercent },
  ];
}

// ── Main component ────────────────────────────────────────────────────────────

interface ServiceDetailPageProps {
  serviceId: string;
  onDeleted?: () => void;
}

export default function ServiceDetailPage({ serviceId, onDeleted }: ServiceDetailPageProps) {
  const router = useRouter();

  const [service,       setService]       = useState<Service | null>(null);
  const [group,         setGroup]         = useState<PartnerGroup | null>(null);
  const [usdRate,       setUsdRate]       = useState<number | null>(null);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting,      setDeleting]      = useState(false);
  const [activeTab,     setActiveTab]     = useState<AnyTabId>('transport_pricing');

  const load = useCallback(async () => {
    if (!serviceId) return;
    setLoading(true); setError(null);
    try {
      const [svc, usd] = await Promise.all([
        serviceApi.get(serviceId),
        serviceInventoryApi.getUSDRate().catch(() => null),
      ]);
      setService(svc);
      setUsdRate(usd as number | null);

      if (svc.partnerGroupId) {
        const groups = await servicePartnerGroupApi.listByCat(svc.categoryId).catch(() => []);
        const grp    = (groups as PartnerGroup[]).find(g => g.id === svc.partnerGroupId) ?? null;
        setGroup(grp);
      } else {
        setGroup(null);
      }
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load service.');
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!service) return;
    const name = service.category?.name ?? '';
    if (name === 'Airline')        setActiveTab('airline_rates');
    else if (name === 'Guide / Staff') setActiveTab('guide_staff');
    else                           setActiveTab('transport_pricing');
  }, [service?.id]);

  const handleDelete = async () => {
    if (!deleteConfirm) { setDeleteConfirm(true); return; }
    setDeleting(true);
    try {
      await serviceApi.remove(serviceId);
      onDeleted?.();
    } catch (e: any) {
      setError(e?.message ?? 'Failed to delete.');
      setDeleting(false);
      setDeleteConfirm(false);
    }
  };

  const currency  = 'USD';
  const fitMargin = Number(group?.fitMargin ?? 0);
  const gitMargin = Number(group?.gitMargin ?? 0);
  const { toUsd } = useCurrencyConverter(currency, usdRate);

  if (loading) return <LoadingSkeleton />;

  if (error || !service) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="bg-white rounded-2xl border border-red-200 px-8 py-10 text-center max-w-sm shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-stone-800 mb-1">Failed to load service</p>
          <p className="text-xs text-stone-500 mb-5">{error ?? 'Service not found.'}</p>
          <button onClick={load}
            className="px-5 py-2 bg-slate-900 text-white text-sm rounded-xl hover:bg-slate-700 transition-colors">
            Try again
          </button>
        </div>
      </div>
    );
  }

  const catName   = service.category?.name ?? '';
  const catEmoji  = CATEGORY_EMOJI[catName] ?? '🚐';
  const statusCfg = STATUS_CFG[service.status] ?? STATUS_CFG.pending;
  const tabs      = getTabsForCategory(catName);

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-stone-50">

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div className="shrink-0 bg-white border-b border-stone-200 shadow-sm">
        <div className={cn('h-0.5 w-full', statusCfg.bar)} />

        <div className="flex items-start gap-3 px-4 sm:px-5 py-3.5">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-stone-100 to-stone-200 border border-stone-200 flex items-center justify-center text-xl shrink-0 shadow-sm">
            {catEmoji}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <h1 className="text-sm sm:text-base font-bold text-stone-900 leading-tight">{service.name}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span className="text-[10px] font-mono text-stone-400 bg-stone-50 px-1.5 py-0.5 rounded border border-stone-200">
                {service.code}
              </span>
              <Chip className={
                catName === 'Transport'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : catName === 'Airline'
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : 'bg-orange-50 text-orange-700 border-orange-200'
              }>
                {catName}
              </Chip>
              <span className={cn(
                'inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize',
                statusCfg.badge,
              )}>
                <span className={cn('w-1.5 h-1.5 rounded-full', statusCfg.dot)} />
                {service.status}
              </span>
              {group && (
                <span className="text-[10px] font-medium text-stone-500 bg-stone-50 border border-stone-200 px-1.5 py-0.5 rounded">
                  {group.name}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => router.push(`/services/edit/${serviceId}`)}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-700 transition-all shadow-sm">
              <Edit3 className="w-3 h-3" />
              <span className="hidden sm:inline">Edit</span>
            </button>
            <button onClick={handleDelete} disabled={deleting}
              className={cn(
                'flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-semibold transition-all shadow-sm',
                deleteConfirm
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'border border-stone-200 text-stone-500 hover:border-red-300 hover:text-red-600 hover:bg-red-50',
              )}>
              {deleting
                ? <span className="w-3 h-3 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                : <Trash2 className="w-3 h-3" />}
              <span className="hidden sm:inline">{deleteConfirm ? 'Confirm' : 'Delete'}</span>
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex overflow-x-auto border-t border-stone-100" style={{ scrollbarWidth: 'none' }}>
          {tabs.map(tab => {
            const Icon   = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-1.5 px-3 sm:px-4 py-3 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all border-b-2 -mb-px shrink-0',
                  active
                    ? 'text-slate-900 border-slate-900'
                    : 'text-stone-500 border-transparent hover:text-stone-700 hover:bg-stone-50/80',
                )}>
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Tab content ──────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-5 w-full max-w-5xl mx-auto">

          {activeTab === 'transport_pricing' && (
            <TransportPricingTab rates={(service.transportVendorRates ?? []) as any[]} />
          )}

          {activeTab === 'airline_rates' && (
            <AirlineRatesTab
              service={service}
              fitMargin={fitMargin}
              gitMargin={gitMargin}
              toUsd={toUsd}
              currency={currency}
            />
          )}

          {activeTab === 'guide_staff' && (
            <GuideStaffTab
              rates={(service.guideStaffRates ?? []) as GuideStaffRateRecord[]}
              usdRate={usdRate}
            />
          )}

          {activeTab === 'margin' && (
            <MarginTab group={group} />
          )}

          <div className="flex items-center justify-between text-[10px] text-stone-400 mt-6 pt-4 border-t border-stone-200">
            <span>Created {fmtDate(service.createdAt)}</span>
            <span>Updated {fmtDate(service.updatedAt)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}