'use client';

import { Check, Flame, Thermometer, Snowflake, X, User, Users, UserX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';
import {
  LeadSource,
  LeadStatus,
  LeadTemperature,
  LEAD_STATUS_META,
  LEAD_SOURCE_META,
  LeadStats,
} from '../../../../types/lead';
import { LeadFiltersState, hasActiveFilters } from './filter-state';
import type { AppUser } from '@/lib/api/leadsApi';

const TEMPERATURES: { id: LeadTemperature; label: string; icon: React.ElementType; dot: string }[] = [
  { id: LeadTemperature.HOT, label: 'Hot', icon: Flame, dot: 'bg-red-500' },
  { id: LeadTemperature.WARM, label: 'Warm', icon: Thermometer, dot: 'bg-amber-500' },
  { id: LeadTemperature.COLD, label: 'Cold', icon: Snowflake, dot: 'bg-sky-500' },
];

const STAGES = Object.values(LeadStatus);
const SOURCES = Object.values(LeadSource);

const FOLLOW_UPS: { id: LeadFiltersState['followUp']; label: string }[] = [
  { id: 'all', label: 'All leads' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Due today' },
  { id: 'this_week', label: 'Due this week' },
  { id: 'no_followup', label: 'No follow-up set' },
];

function countFor(stats: LeadStats | null, key: 'byTemperature' | 'byStatus' | 'bySource', value: string) {
  if (!stats) return undefined;
  const row = stats[key]?.find((r: any) => (r.temperature ?? r.status ?? r.source) === value);
  return row ? Number(row.count) : 0;
}

function FilterCheckboxRow({
  active,
  onClick,
  children,
  count,
  dot,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  count?: number;
  dot?: string;
}) {
  return (
    <button
      onClick={onClick}
      className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/40"
    >
      <div
        className={cn(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-all',
          active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-transparent group-hover:border-muted-foreground',
        )}
      >
        {active && <Check className="h-3 w-3" />}
      </div>
      {dot && <span className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />}
      <span className="flex-1 truncate text-[13px] font-medium text-foreground">{children}</span>
      {typeof count === 'number' && (
        <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
    </button>
  );
}

function RadioRow({
  active,
  onClick,
  children,
  icon: Icon,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  icon?: React.ElementType;
}) {
  return (
    <button
      onClick={onClick}
      className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/40"
    >
      <div
        className={cn(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-all',
          active ? 'border-primary' : 'border-border group-hover:border-muted-foreground',
        )}
      >
        {active && <div className="h-2 w-2 rounded-full bg-primary" />}
      </div>
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
      <span className="flex-1 truncate text-[13px] font-medium text-foreground">{children}</span>
    </button>
  );
}

export function LeadFilterSidebar({
  filters,
  onChange,
  onClear,
  stats,
  users,
}: {
  filters: LeadFiltersState;
  onChange: (patch: Partial<LeadFiltersState>) => void;
  onClear: () => void;
  stats: LeadStats | null;
  users: AppUser[];
}) {
  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  return (
    <div className="relative w-full shrink-0 space-y-6 rounded-2xl border border-border/80 bg-card p-5 shadow-sm lg:sticky lg:top-24 lg:h-[calc(100vh-6rem)] lg:w-[272px] lg:overflow-y-auto">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-foreground">Filters</h3>
        {hasActiveFilters(filters) && (
          <button
            onClick={onClear}
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-destructive"
          >
            <X className="h-3 w-3" /> Clear all
          </button>
        )}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filters.search}
          onChange={(e) => onChange({ search: e.target.value })}
          placeholder="Search leads..."
          className="h-8 pl-8 text-sm"
        />
      </div>

      {/* Temperature */}
      <div className="space-y-2">
        <p className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Lead Temperature</p>
        <div className="space-y-0.5">
          {TEMPERATURES.map((t) => (
            <FilterCheckboxRow
              key={t.id}
              dot={t.dot}
              active={filters.temperatures.includes(t.id)}
              onClick={() => onChange({ temperatures: toggle(filters.temperatures, t.id) })}
              count={countFor(stats, 'byTemperature', t.id)}
            >
              {t.label}
            </FilterCheckboxRow>
          ))}
        </div>
      </div>

      {/* Pipeline stage */}
      <div className="space-y-2 border-t border-border/70 pt-4">
        <p className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Pipeline Stage</p>
        <div className="space-y-0.5">
          {STAGES.map((s) => (
            <FilterCheckboxRow
              key={s}
              active={filters.statuses.includes(s)}
              onClick={() => onChange({ statuses: toggle(filters.statuses, s) })}
              count={countFor(stats, 'byStatus', s)}
            >
              {LEAD_STATUS_META[s].label}
            </FilterCheckboxRow>
          ))}
        </div>
      </div>

      {/* Assigned to */}
      <div className="space-y-2 border-t border-border/70 pt-4">
        <p className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Assigned To</p>
        <div className="space-y-0.5">
          <RadioRow icon={Users} active={filters.assignedTo === 'all'} onClick={() => onChange({ assignedTo: 'all' })}>
            All leads
          </RadioRow>
          <RadioRow icon={User} active={filters.assignedTo === 'me'} onClick={() => onChange({ assignedTo: 'me' })}>
            Assigned to me
          </RadioRow>
          <RadioRow icon={UserX} active={filters.assignedTo === 'unassigned'} onClick={() => onChange({ assignedTo: 'unassigned' })}>
            Unassigned
          </RadioRow>
          {users.slice(0, 8).map((u) => (
            <RadioRow
              key={u.id}
              active={filters.assignedTo === u.id}
              onClick={() => onChange({ assignedTo: u.id })}
            >
              {u.firstName} {u.lastName}
            </RadioRow>
          ))}
        </div>
      </div>

      {/* Follow-up */}
      <div className="space-y-2 border-t border-border/70 pt-4">
        <p className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Follow-up</p>
        <div className="space-y-0.5">
          {FOLLOW_UPS.map((f) => (
            <RadioRow key={f.id} active={filters.followUp === f.id} onClick={() => onChange({ followUp: f.id })}>
              {f.label}
            </RadioRow>
          ))}
        </div>
      </div>

      {/* Source */}
      <div className="space-y-2 border-t border-border/70 pt-4">
        <p className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Lead Source</p>
        <div className="space-y-0.5">
          {SOURCES.map((s) => (
            <FilterCheckboxRow
              key={s}
              active={filters.sources.includes(s)}
              onClick={() => onChange({ sources: toggle(filters.sources, s) })}
              count={countFor(stats, 'bySource', s)}
            >
              {LEAD_SOURCE_META[s].label}
            </FilterCheckboxRow>
          ))}
        </div>
      </div>
    </div>
  );
}