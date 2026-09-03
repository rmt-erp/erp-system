'use client';

import { cn } from '@/lib/utils';
import {
  Check,
  MoreHorizontal,
  Phone,
  Mail,
  MapPin,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  Filter,
} from 'lucide-react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { formatDateForDisplay } from '@/lib/date-format';
import {
  Lead,
  leadFullName,
  LeadTemperature,
  LeadStatus,
  LeadSource,
  LEAD_TEMPERATURE_META,
  LEAD_STATUS_META,
  LEAD_SOURCE_META,
} from '../../../../types/lead';
import { TemperatureBadge, StatusBadge, SourceBadge } from './Badges';
import type { AppUser } from '@/lib/api/leadsApi';
import type { LeadFiltersState } from './filter-state';

// ── Follow-up health (Zoho-style colored date indicator) ────────────────────
// green  = on track (3+ days away, or no urgency)
// yellow = due today / due within the next 2 days
// red    = overdue
// gray   = no follow-up date set
type FollowUpHealth = 'green' | 'yellow' | 'red' | 'none';

function getFollowUpHealth(date: string | null): FollowUpHealth {
  if (!date) return 'none';
  const d = new Date(date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDate = new Date(d);
  dueDate.setHours(0, 0, 0, 0);
  const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000);
  if (diffDays < 0) return 'red';
  if (diffDays <= 2) return 'yellow';
  return 'green';
}

const HEALTH_DOT: Record<FollowUpHealth, string> = {
  green: 'bg-emerald-500',
  yellow: 'bg-amber-500',
  red: 'bg-rose-500',
  none: 'bg-muted-foreground/30',
};

const HEALTH_RING: Record<FollowUpHealth, string> = {
  green: 'ring-emerald-500/20',
  yellow: 'ring-amber-500/20',
  red: 'ring-rose-500/20',
  none: 'ring-transparent',
};

function FollowUpIndicatorCell({ date }: { date: string | null }) {
  const health = getFollowUpHealth(date);
  if (!date) {
    return (
      <div className="flex items-center gap-2">
        <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full ring-4', HEALTH_DOT.none, HEALTH_RING.none)} />
        <span className="text-xs text-muted-foreground">No follow-up</span>
      </div>
    );
  }
  const label =
    health === 'red' ? 'Overdue' : health === 'yellow' ? 'Due soon' : 'On track';
  return (
    <div className="flex items-center gap-2">
      <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full ring-4', HEALTH_DOT[health], HEALTH_RING[health])} />
      <div className="flex flex-col leading-tight">
        <span className="text-xs font-medium text-foreground">{formatDateForDisplay(date)}</span>
        <span
          className={cn(
            'text-[10px] font-semibold',
            health === 'red' && 'text-rose-600',
            health === 'yellow' && 'text-amber-600',
            health === 'green' && 'text-emerald-600',
          )}
        >
          {label}
        </span>
      </div>
    </div>
  );
}

function AssigneeChip({ userId, users }: { userId: string | null; users: AppUser[] }) {
  if (!userId) return <span className="text-xs text-muted-foreground">Unassigned</span>;
  const user = users.find((u) => u.id === userId);
  const name = user ? `${user.firstName} ${user.lastName}` : 'Unknown';
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[9px] font-bold text-primary">
        {initials || '?'}
      </div>
      <span className="truncate text-xs text-foreground">{name}</span>
    </div>
  );
}

// ── Generic Zoho-style column header menu: sort asc/desc + optional quick filter ──
function ColumnHeaderMenu({
  label,
  sortKey,
  sortBy,
  sortOrder,
  onSort,
  filterOptions,
  activeValues,
  onToggleFilter,
  align = 'start',
}: {
  label: string;
  sortKey?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  onSort?: (col: string, order: 'ASC' | 'DESC') => void;
  filterOptions?: { value: string; label: string; dot?: string }[];
  activeValues?: string[];
  onToggleFilter?: (value: string) => void;
  align?: 'start' | 'end';
}) {
  const isSortedCol = !!sortKey && sortBy === sortKey;
  const filterActive = !!activeValues && activeValues.length > 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="group flex w-full items-center gap-1 whitespace-nowrap text-left">
          <span>{label}</span>
          {isSortedCol &&
            (sortOrder === 'ASC' ? (
              <ArrowUp className="h-3 w-3 text-foreground" />
            ) : (
              <ArrowDown className="h-3 w-3 text-foreground" />
            ))}
          {filterActive && <Filter className="h-3 w-3 text-primary" />}
          <ChevronDown className="h-3 w-3 text-muted-foreground/50 opacity-0 transition-opacity group-hover:opacity-100" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-52">
        {sortKey && onSort && (
          <>
            <DropdownMenuItem onClick={() => onSort(sortKey, 'ASC')}>
              <ArrowUp className="mr-2 h-3.5 w-3.5" /> Sort Ascending
              {sortBy === sortKey && sortOrder === 'ASC' && <Check className="ml-auto h-3.5 w-3.5" />}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onSort(sortKey, 'DESC')}>
              <ArrowDown className="mr-2 h-3.5 w-3.5" /> Sort Descending
              {sortBy === sortKey && sortOrder === 'DESC' && <Check className="ml-auto h-3.5 w-3.5" />}
            </DropdownMenuItem>
          </>
        )}
        {filterOptions && onToggleFilter && (
          <>
            {sortKey && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-[10px] tracking-wide text-muted-foreground uppercase">
              Filter by {label}
            </DropdownMenuLabel>
            <div className="max-h-56 overflow-y-auto">
              {filterOptions.map((opt) => (
                <DropdownMenuCheckboxItem
                  key={opt.value}
                  checked={activeValues?.includes(opt.value)}
                  onCheckedChange={() => onToggleFilter(opt.value)}
                  onSelect={(e) => e.preventDefault()}
                >
                  <span className="flex items-center gap-2">
                    {opt.dot && <span className={cn('h-2 w-2 rounded-full', opt.dot)} />}
                    {opt.label}
                  </span>
                </DropdownMenuCheckboxItem>
              ))}
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const TEMPERATURE_OPTIONS = Object.values(LeadTemperature).map((t) => ({
  value: t,
  label: LEAD_TEMPERATURE_META[t].label,
  dot:
    t === LeadTemperature.HOT ? 'bg-red-500' : t === LeadTemperature.WARM ? 'bg-amber-500' : 'bg-sky-500',
}));

const STATUS_OPTIONS = Object.values(LeadStatus).map((s) => ({
  value: s,
  label: LEAD_STATUS_META[s].label,
}));

const SOURCE_OPTIONS = Object.values(LeadSource).map((s) => ({
  value: s,
  label: LEAD_SOURCE_META[s]?.label ?? s,
}));

// ── Inline-editable Temperature cell: click the badge to see all values and
// update the lead's temperature directly from the table. ────────────────────
function TemperatureCell({
  lead,
  onUpdate,
}: {
  lead: Lead;
  onUpdate?: (lead: Lead, value: LeadTemperature) => void;
}) {
  return (
    <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={!onUpdate}>
          <TemperatureBadge temperature={lead.temperature} size="sm" onClick={onUpdate ? () => {} : undefined} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-40">
          <DropdownMenuLabel className="text-[10px] tracking-wide text-muted-foreground uppercase">
            Set temperature
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {TEMPERATURE_OPTIONS.map((opt) => (
            <DropdownMenuItem
              key={opt.value}
              onClick={() => onUpdate?.(lead, opt.value as LeadTemperature)}
            >
              <span className={cn('mr-2 h-2 w-2 rounded-full', opt.dot)} />
              {opt.label}
              {lead.temperature === opt.value && <Check className="ml-auto h-3.5 w-3.5" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// ── Inline-editable Stage cell: click the badge to see all stages and move
// the lead directly from the table. ──────────────────────────────────────────
function StageCell({
  lead,
  onUpdate,
}: {
  lead: Lead;
  onUpdate?: (lead: Lead, value: LeadStatus) => void;
}) {
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={!onUpdate}>
          <StatusBadge status={lead.status} size="sm" onClick={onUpdate ? () => {} : undefined} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuLabel className="text-[10px] tracking-wide text-muted-foreground uppercase">
            Move to stage
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <div className="max-h-64 overflow-y-auto">
            {STATUS_OPTIONS.map((opt) => (
              <DropdownMenuItem
                key={opt.value}
                onClick={() => onUpdate?.(lead, opt.value as LeadStatus)}
              >
                {opt.label}
                {lead.status === opt.value && <Check className="ml-auto h-3.5 w-3.5" />}
              </DropdownMenuItem>
            ))}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function LeadTable({
  leads,
  loading,
  users,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onOpenLead,
  onEditLead,
  onDeleteLead,
  onConvertLead,
  onLogComment,
  onCreateMeeting,
  onCreateTask,
  onUpdateTemperature,
  onUpdateStage,
  sortBy,
  sortOrder,
  onSort,
  filters,
  onFilterChange,
}: {
  leads: Lead[];
  loading: boolean;
  users: AppUser[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onOpenLead: (lead: Lead) => void;
  onEditLead: (lead: Lead) => void;
  onDeleteLead: (lead: Lead) => void;
  onConvertLead: (lead: Lead) => void;
  onLogComment?: (lead: Lead) => void;
  onCreateMeeting?: (lead: Lead) => void;
  onCreateTask?: (lead: Lead) => void;
  onUpdateTemperature?: (lead: Lead, value: LeadTemperature) => void;
  onUpdateStage?: (lead: Lead, value: LeadStatus) => void;
  sortBy: string;
  sortOrder: 'ASC' | 'DESC';
  onSort: (col: string, order: 'ASC' | 'DESC') => void;
  filters?: LeadFiltersState;
  onFilterChange?: (patch: Partial<LeadFiltersState>) => void;
}) {
  const allSelected = leads.length > 0 && selectedIds.length === leads.length;

  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  const toggleTemperature = (value: string) =>
    filters &&
    onFilterChange?.({ temperatures: toggle(filters.temperatures, value as LeadTemperature) });
  const toggleStatus = (value: string) =>
    filters && onFilterChange?.({ statuses: toggle(filters.statuses, value as LeadStatus) });
  const toggleSource = (value: string) =>
    filters && onFilterChange?.({ sources: toggle(filters.sources, value as LeadSource) });
  const toggleOwner = (value: string) =>
    onFilterChange?.({ assignedTo: filters?.assignedTo === value ? 'all' : value });

  const ownerOptions = users.map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName}` }));

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      {/* Table itself already scrolls horizontally (see components/ui/table.tsx).
          A second overflow-x-auto wrapper used to sit here — it caused
          nested/duplicate scrollbars and, more importantly, broke `sticky`
          positioning for the Actions column below, since `sticky` anchors to
          the *nearest* scrolling ancestor, which needs to be Table's own
          container. */}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 bg-card">
              <button
                onClick={onToggleSelectAll}
                className={cn(
                  'flex h-4 w-4 items-center justify-center rounded border transition-all',
                  allSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                )}
              >
                {allSelected && <Check className="h-3 w-3" />}
              </button>
            </TableHead>

            <TableHead className="min-w-[150px] bg-card">
              <ColumnHeaderMenu
                label="Follow-up"
                sortKey="nextFollowUpDate"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={onSort}
              />
            </TableHead>

            <TableHead className="min-w-[160px] bg-card">
              <ColumnHeaderMenu label="Lead" sortKey="firstName" sortBy={sortBy} sortOrder={sortOrder} onSort={onSort} />
            </TableHead>

            <TableHead className="bg-card">Contact</TableHead>
            <TableHead className="bg-card">Destination</TableHead>

            <TableHead className="bg-card text-center">
              <div className="flex justify-center">
                <ColumnHeaderMenu
                  label="Temperature"
                  filterOptions={TEMPERATURE_OPTIONS}
                  activeValues={filters?.temperatures}
                  onToggleFilter={toggleTemperature}
                />
              </div>
            </TableHead>

            <TableHead className="bg-card">
              <ColumnHeaderMenu
                label="Stage"
                filterOptions={STATUS_OPTIONS}
                activeValues={filters?.statuses}
                onToggleFilter={toggleStatus}
              />
            </TableHead>

            <TableHead className="bg-card">
              <ColumnHeaderMenu
                label="Source"
                filterOptions={SOURCE_OPTIONS}
                activeValues={filters?.sources}
                onToggleFilter={toggleSource}
              />
            </TableHead>

            <TableHead className="bg-card">
              <ColumnHeaderMenu
                label="Owner"
                filterOptions={ownerOptions}
                activeValues={filters?.assignedTo && ownerOptions.some((o) => o.value === filters.assignedTo) ? [filters.assignedTo] : []}
                onToggleFilter={toggleOwner}
              />
            </TableHead>

            <TableHead className="bg-card">
              <ColumnHeaderMenu label="Created" sortKey="createdAt" sortBy={sortBy} sortOrder={sortOrder} onSort={onSort} />
            </TableHead>

            {/* Sticky Actions column — stays pinned to the right edge of the
                table so the "⋯" menu is always reachable without scrolling
                all the way across. */}
            <TableHead className="sticky right-0 z-20 w-10 border-l border-border bg-card" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading &&
            Array.from({ length: 6 }).map((_, i) => (
              <TableRow key={i}>
                {Array.from({ length: 11 }).map((__, j) => (
                  <TableCell key={j}>
                    <div className="h-4 w-full max-w-24 animate-pulse rounded bg-muted" />
                  </TableCell>
                ))}
              </TableRow>
            ))}

          {!loading && leads.length === 0 && (
            <TableRow>
              <TableCell colSpan={11} className="py-16 text-center text-sm text-muted-foreground">
                No leads match your filters.
              </TableCell>
            </TableRow>
          )}

          {!loading &&
            leads.map((lead) => {
              const rowSelected = selectedIds.includes(lead.id);
              return (
                <TableRow
                  key={lead.id}
                  className={cn('group cursor-pointer', rowSelected && 'bg-primary/5')}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => onToggleSelect(lead.id)}
                      className={cn(
                        'flex h-4 w-4 items-center justify-center rounded border transition-all',
                        rowSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                      )}
                    >
                      {rowSelected && <Check className="h-3 w-3" />}
                    </button>
                  </TableCell>

                  <TableCell onClick={() => onOpenLead(lead)}>
                    <FollowUpIndicatorCell date={lead.nextFollowUpDate} />
                  </TableCell>

                  <TableCell onClick={() => onOpenLead(lead)}>
                    <div className="font-medium text-foreground">{leadFullName(lead)}</div>
                    <div className="text-[11px] text-muted-foreground">{lead.leadNumber}</div>
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)}>
                    <div className="flex flex-col gap-0.5 text-[11px] text-muted-foreground">
                      {lead.email && (
                        <span className="flex items-center gap-1 truncate">
                          <Mail className="h-3 w-3 shrink-0" /> {lead.email}
                        </span>
                      )}
                      {lead.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3 shrink-0" /> {lead.phone}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)}>
                    {lead.destination ? (
                      <span className="flex items-center gap-1 text-xs text-foreground">
                        <MapPin className="h-3 w-3 shrink-0 text-muted-foreground" /> {lead.destination}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    <TemperatureCell lead={lead} onUpdate={onUpdateTemperature} />
                  </TableCell>
                  <TableCell>
                    <StageCell lead={lead} onUpdate={onUpdateStage} />
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)}>
                    <SourceBadge source={lead.source} />
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)}>
                    <AssigneeChip userId={lead.assignedTo} users={users} />
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)} className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateForDisplay(lead.createdAt)}
                  </TableCell>
                  <TableCell
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      'sticky right-0 z-10 border-l border-border',
                      rowSelected ? 'bg-primary/5' : 'bg-card group-hover:bg-muted/50',
                    )}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onOpenLead(lead)}>View details</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onEditLead(lead)}>Edit lead</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {onLogComment && (
                          <DropdownMenuItem onClick={() => onLogComment(lead)}>Comments</DropdownMenuItem>
                        )}
                        {onCreateMeeting && (
                          <DropdownMenuItem onClick={() => onCreateMeeting(lead)}>Create meeting</DropdownMenuItem>
                        )}
                        {onCreateTask && (
                          <DropdownMenuItem onClick={() => onCreateTask(lead)}>Create task</DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => onConvertLead(lead)}>Convert to customer</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => onDeleteLead(lead)} className="text-destructive focus:text-destructive">
                          Delete lead
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
        </TableBody>
      </Table>
    </div>
  );
}