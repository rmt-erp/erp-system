'use client';

import { Flame, Thermometer, Snowflake, Users, TrendingUp, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LeadStats, LeadTemperature } from '../../../../types/lead';

function statCount(stats: LeadStats | null, key: 'byTemperature', value: string) {
  if (!stats) return 0;
  const row = stats[key]?.find((r: any) => r.temperature === value);
  return row ? Number(row.count) : 0;
}

export function LeadStatsCards({ stats, loading }: { stats: LeadStats | null; loading: boolean }) {
  const cards = [
    {
      label: 'Total Leads',
      value: stats?.total ?? 0,
      icon: Users,
      color: 'text-slate-600 bg-slate-100',
    },
    {
      label: 'Hot',
      value: statCount(stats, 'byTemperature', LeadTemperature.HOT),
      icon: Flame,
      color: 'text-red-600 bg-red-50',
    },
    {
      label: 'Warm',
      value: statCount(stats, 'byTemperature', LeadTemperature.WARM),
      icon: Thermometer,
      color: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Cold',
      value: statCount(stats, 'byTemperature', LeadTemperature.COLD),
      icon: Snowflake,
      color: 'text-sky-600 bg-sky-50',
    },
    {
      label: 'Conversion Rate',
      value: `${stats?.conversionRate ?? 0}%`,
      icon: TrendingUp,
      color: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Overdue Follow-ups',
      value: stats?.overdueFollowUps ?? 0,
      icon: Clock,
      color: 'text-rose-600 bg-rose-50',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {cards.map((c) => (
        <div key={c.label} className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
          <div className="flex items-center gap-2">
            <div className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', c.color)}>
              <c.icon className="h-3.5 w-3.5" />
            </div>
            <span className="truncate text-[11px] font-medium text-muted-foreground">{c.label}</span>
          </div>
          <div className="mt-2 text-xl font-bold tabular-nums text-foreground">
            {loading ? <span className="inline-block h-5 w-10 animate-pulse rounded bg-muted" /> : c.value}
          </div>
        </div>
      ))}
    </div>
  );
}