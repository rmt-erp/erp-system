'use client';

import { cn } from '@/lib/utils';
import { Flame, Thermometer, Snowflake } from 'lucide-react';
import {
  LeadTemperature,
  LeadStatus,
  LEAD_TEMPERATURE_META,
  LEAD_STATUS_META,
  LEAD_SOURCE_META,
  LeadSource,
} from '../../../../types/lead';

const TEMPERATURE_ICON: Record<LeadTemperature, React.ElementType> = {
  [LeadTemperature.HOT]: Flame,
  [LeadTemperature.WARM]: Thermometer,
  [LeadTemperature.COLD]: Snowflake,
};

export function TemperatureBadge({
  temperature,
  size = 'default',
  onClick,
}: {
  temperature: LeadTemperature;
  size?: 'sm' | 'default';
  onClick?: () => void;
}) {
  const meta = LEAD_TEMPERATURE_META[temperature];
  const Icon = TEMPERATURE_ICON[temperature];
  const Comp = onClick ? 'button' : 'span';
  return (
    <Comp
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap',
        meta.bg,
        meta.text,
        meta.border,
        size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
        onClick && 'cursor-pointer transition-transform hover:scale-105',
      )}
    >
      <Icon className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      {meta.label}
    </Comp>
  );
}

export function StatusBadge({
  status,
  size = 'default',
  onClick,
}: {
  status: LeadStatus;
  size?: 'sm' | 'default';
  onClick?: () => void;
}) {
  const meta = LEAD_STATUS_META[status];
  const Comp = onClick ? 'button' : 'span';
  return (
    <Comp
      onClick={onClick}
      className={cn(
        'inline-flex items-center rounded-full border font-medium whitespace-nowrap',
        meta.bg,
        meta.text,
        meta.border,
        size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
        onClick && 'cursor-pointer transition-transform hover:scale-105',
      )}
    >
      {meta.label}
    </Comp>
  );
}

export function SourceBadge({ source }: { source: LeadSource }) {
  return (
    <span className="inline-flex items-center rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground whitespace-nowrap">
      {LEAD_SOURCE_META[source]?.label ?? source}
    </span>
  );
}