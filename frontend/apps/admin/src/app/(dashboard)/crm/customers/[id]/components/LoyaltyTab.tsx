'use client';

import { Award } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Customer, LoyaltyTier, LOYALTY_TIER_META, nextLoyaltyTier } from '../../../../../types/customer';
import { LoyaltyTierBadge } from '../../components/CustomerBadges';

export function LoyaltyTab({ customer }: { customer: Customer }) {
  const next = nextLoyaltyTier(customer.loyaltyTier);
  const nextMeta = next ? LOYALTY_TIER_META[next] : null;
  const currentThreshold = LOYALTY_TIER_META[customer.loyaltyTier].threshold;
  const progress = nextMeta
    ? Math.min(
        100,
        Math.round(
          ((customer.loyaltyPoints - currentThreshold) / (nextMeta.threshold - currentThreshold)) * 100,
        ),
      )
    : 100;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-border/80 bg-card p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Current tier</p>
            <div className="mt-1.5">
              <LoyaltyTierBadge tier={customer.loyaltyTier} />
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-muted-foreground">Points balance</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{customer.loyaltyPoints.toLocaleString()}</p>
          </div>
        </div>

        {nextMeta ? (
          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Progress to {nextMeta.label}</span>
              <span>{customer.loyaltyPoints.toLocaleString()} / {nextMeta.threshold.toLocaleString()} pts</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : (
          <p className="mt-5 flex items-center gap-1.5 text-xs font-medium text-cyan-700">
            <Award className="h-3.5 w-3.5" /> Highest tier reached — Platinum
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Object.values(LoyaltyTier).map((tier) => {
          const meta = LOYALTY_TIER_META[tier];
          const active = tier === customer.loyaltyTier;
          return (
            <div
              key={tier}
              className={cn(
                'rounded-xl border p-3.5 text-center shadow-sm',
                active ? cn(meta.bg, meta.border, 'ring-1 ring-inset ring-current') : 'border-border/80 bg-card',
              )}
            >
              <p className={cn('text-xs font-semibold', active ? meta.text : 'text-muted-foreground')}>{meta.label}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">{meta.threshold.toLocaleString()}+ pts</p>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Tiers upgrade automatically as points accrue (Bronze → Silver at 2,000 → Gold at 5,000 → Platinum at
        10,000). Use "Adjust loyalty" on the profile header to earn or redeem points; the backend recalculates
        the tier on every adjustment.
      </p>
    </div>
  );
}
