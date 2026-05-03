'use client';

import { Users, TrendingUp, DollarSign, Banknote } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface GuideStaffRateRecord {
  guideName:          string;
  roleId?:            string | null;
  roleName?:          string | null;
  paymentPerDay:      number;
  numberOGuideDays:   number;
  markupPercentage:   number;
  baseRateWithMarkup: number;
  totalNpr:           number;
  totalUsd:           number;
  guideLicenseUrl?:   string | null;
}

export function GuideStaffTab({
  rates,
  usdRate,
}: {
  rates:   GuideStaffRateRecord[];
  usdRate: number | null;
}) {
  if (!rates || rates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-slate-200 rounded-xl bg-slate-50">
        <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center mb-3">
          <Users className="w-5 h-5 text-slate-400" strokeWidth={1.5} />
        </div>
        <p className="text-sm font-medium text-slate-500 mb-1">No guide / staff rates configured</p>
        <p className="text-xs text-slate-400">Edit this service to add guide pricing.</p>
      </div>
    );
  }

  const totalNpr = rates.reduce((s, r) => s + (r.totalNpr ?? 0), 0);
  const totalUsd = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);

  return (
    <div className="space-y-4">
      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-3">
        <SummaryCard
          icon={Users}
          label="Total Roles"
          value={String(rates.length)}
          sub="rate entries"
          variant="neutral"
        />
        <SummaryCard
          icon={Banknote}
          label="Total (NPR)"
          value={Math.round(totalNpr).toLocaleString()}
          sub="Nepali Rupees"
          variant="amber"
        />
        <SummaryCard
          icon={DollarSign}
          label="Total (USD)"
          value={`$\u2009${totalUsd.toLocaleString()}`}
          sub={usdRate ? `@ NPR ${usdRate.toLocaleString()} / USD` : undefined}
          variant="emerald"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        {/* Table header bar */}
        <div className="flex items-center gap-2 px-4 py-3 bg-slate-50 border-b border-slate-200">
          <TrendingUp className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
          <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Rate Table</span>
          {usdRate && (
            <span className="ml-auto text-[10px] font-semibold text-slate-400 tabular-nums">
              1 USD = NPR {usdRate.toLocaleString()}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[420px]">
            <thead>
              <tr className="border-b border-slate-100 bg-white">
                <Th align="left">Role</Th>
                <Th align="right">Base Rate / Day</Th>
                <Th align="right" accent="amber">With Markup</Th>
                <Th align="right">Markup %</Th>
                <Th align="right" accent="emerald">Total (USD)</Th>
              </tr>
            </thead>
            <tbody>
              {rates.map((row, idx) => {
                const displayRole = row.roleName || row.guideName || '—';
                return (
                  <tr
                    key={idx}
                    className={cn(
                      'border-b border-slate-50 last:border-0 transition-colors hover:bg-slate-50/60',
                      idx % 2 ? 'bg-slate-50/30' : 'bg-white',
                    )}
                  >
                    <td className="px-4 py-3 text-sm font-semibold text-slate-800">{displayRole}</td>
                    <td className="px-4 py-3 text-right text-xs text-slate-500 tabular-nums font-medium">
                      NPR {Number(row.paymentPerDay).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Badge variant="amber">
                        NPR {Math.round(row.baseRateWithMarkup ?? 0).toLocaleString()}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-slate-400 tabular-nums">
                      {row.markupPercentage ?? 0}%
                    </td>
                    <td className="px-4 py-3 text-right">
                      {usdRate ? (
                        <Badge variant="emerald">
                          $ {(row.totalUsd ?? 0).toLocaleString()}
                        </Badge>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Grand total footer */}
        {rates.length > 1 && (
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 border-t border-slate-700">
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Grand Total · {rates.length} rates
            </span>
            <div className="flex items-center gap-5">
              <div className="text-right">
                <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-widest mb-0.5">NPR</p>
                <p className="text-sm font-bold tabular-nums text-amber-300">
                  {Math.round(totalNpr).toLocaleString()}
                </p>
              </div>
              <div className="w-px h-8 bg-slate-700" />
              <div className="text-right">
                <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-widest mb-0.5">USD</p>
                <p className="text-sm font-bold tabular-nums text-emerald-300">
                  $ {totalUsd.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SummaryCard({
  icon: Icon,
  label,
  value,
  sub,
  variant,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub?: string;
  variant: 'neutral' | 'amber' | 'emerald';
}) {
  const styles = {
    neutral: {
      wrapper: 'bg-white border-slate-200',
      icon:    'bg-slate-100 text-slate-500',
      label:   'text-slate-400',
      value:   'text-slate-900',
      sub:     'text-slate-400',
    },
    amber: {
      wrapper: 'bg-amber-50 border-amber-200',
      icon:    'bg-amber-100 text-amber-600',
      label:   'text-amber-500',
      value:   'text-amber-800',
      sub:     'text-amber-400',
    },
    emerald: {
      wrapper: 'bg-emerald-50 border-emerald-200',
      icon:    'bg-emerald-100 text-emerald-600',
      label:   'text-emerald-500',
      value:   'text-emerald-800',
      sub:     'text-emerald-400',
    },
  }[variant];

  return (
    <div className={cn('border rounded-xl px-4 py-4 flex flex-col gap-2.5', styles.wrapper)}>
      <div className="flex items-center gap-2">
        <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', styles.icon)}>
          <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
        </div>
        <p className={cn('text-[10px] font-bold uppercase tracking-widest', styles.label)}>{label}</p>
      </div>
      <p className={cn('text-2xl font-bold tabular-nums leading-none', styles.value)}>{value}</p>
      {sub && <p className={cn('text-[10px]', styles.sub)}>{sub}</p>}
    </div>
  );
}

function Th({
  children,
  align = 'left',
  accent,
}: {
  children: React.ReactNode;
  align?: 'left' | 'right';
  accent?: 'amber' | 'emerald';
}) {
  return (
    <th
      className={cn(
        'px-4 py-2.5 text-[10px] font-bold tracking-widest uppercase',
        align === 'right' ? 'text-right' : 'text-left',
        accent === 'amber'   && 'text-amber-600',
        accent === 'emerald' && 'text-emerald-600',
        !accent              && 'text-slate-400',
      )}
    >
      {children}
    </th>
  );
}

function Badge({
  children,
  variant,
}: {
  children: React.ReactNode;
  variant: 'amber' | 'emerald';
}) {
  return (
    <span
      className={cn(
        'inline-block text-xs font-semibold rounded-lg px-2 py-1 tabular-nums',
        variant === 'amber'
          ? 'text-amber-700 bg-amber-50 border border-amber-200'
          : 'text-emerald-700 bg-emerald-50 border border-emerald-200',
      )}
    >
      {children}
    </span>
  );
}