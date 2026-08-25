'use client';

import { cn } from '@/lib/utils';
import { Crown, Gem, User, UserPlus, UserX, Building2, Award } from 'lucide-react';
import {
  CustomerSegment,
  LoyaltyTier,
  CUSTOMER_SEGMENT_META,
  LOYALTY_TIER_META,
} from '../../../../types/customer';

const SEGMENT_ICON: Record<CustomerSegment, React.ElementType> = {
  [CustomerSegment.VIP]: Crown,
  [CustomerSegment.PREMIUM]: Gem,
  [CustomerSegment.REGULAR]: User,
  [CustomerSegment.FIRST_TIME]: UserPlus,
  [CustomerSegment.INACTIVE]: UserX,
  [CustomerSegment.CORPORATE]: Building2,
};

export function SegmentBadge({ segment, size = 'default' }: { segment: CustomerSegment; size?: 'sm' | 'default' }) {
  const meta = CUSTOMER_SEGMENT_META[segment];
  const Icon = SEGMENT_ICON[segment];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap',
        meta.bg,
        meta.text,
        meta.border,
        size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
      )}
    >
      <Icon className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      {meta.label}
    </span>
  );
}

export function LoyaltyTierBadge({ tier, size = 'default' }: { tier: LoyaltyTier; size?: 'sm' | 'default' }) {
  const meta = LOYALTY_TIER_META[tier];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap',
        meta.bg,
        meta.text,
        meta.border,
        size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
      )}
    >
      <Award className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      {meta.label}
    </span>
  );
}

export function ActiveBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        isActive
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-gray-200 bg-gray-50 text-gray-500',
      )}
    >
      {isActive ? 'Active' : 'Inactive'}
    </span>
  );
}
