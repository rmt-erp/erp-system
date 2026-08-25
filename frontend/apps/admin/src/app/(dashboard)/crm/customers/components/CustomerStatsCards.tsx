'use client';

import { Users, Crown, Gem, Award } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CustomerSegment, LoyaltyTier, CustomerStats } from '../../../../types/customer';

function segmentCount(stats: CustomerStats | null, segment: CustomerSegment) {
  if (!stats) return 0;
  const row = stats.bySegment?.find((r) => r.segment === segment);
  return row ? Number(row.count) : 0;
}

function tierCount(stats: CustomerStats | null, tier: LoyaltyTier) {
  if (!stats) return 0;
  const row = stats.byTier?.find((r) => r.tier === tier);
  return row ? Number(row.count) : 0;
}

export function CustomerStatsCards({ stats, loading }: { stats: CustomerStats | null; loading: boolean }) {
  const total = stats
    ? stats.bySegment.reduce((sum, r) => sum + Number(r.count), 0)
    : 0;

  const cards = [
    { label: 'Total Customers', value: total, icon: Users, color: 'text-slate-600 bg-slate-100' },
    { label: 'VIP', value: segmentCount(stats, CustomerSegment.VIP), icon: Crown, color: 'text-purple-600 bg-purple-50' },
    { label: 'Premium', value: segmentCount(stats, CustomerSegment.PREMIUM), icon: Gem, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'Gold Tier+', value: tierCount(stats, LoyaltyTier.GOLD) + tierCount(stats, LoyaltyTier.PLATINUM), icon: Award, color: 'text-amber-600 bg-amber-50' },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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
