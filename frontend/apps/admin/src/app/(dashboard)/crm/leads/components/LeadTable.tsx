'use client';

import { cn } from '@/lib/utils';
import { Check, MoreHorizontal, Phone, Mail, MapPin, ArrowUpDown } from 'lucide-react';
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
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { formatDateForDisplay } from '@/lib/date-format';
import { Lead, leadFullName } from '../../../../types/lead';
import { TemperatureBadge, StatusBadge, SourceBadge } from './Badges';
import type { AppUser } from '@/lib/api/leadsApi';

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

function FollowUpCell({ date }: { date: string | null }) {
  if (!date) return <span className="text-xs text-muted-foreground">—</span>;
  const d = new Date(date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const isOverdue = d < today;
  return (
    <span className={cn('text-xs font-medium', isOverdue ? 'text-rose-600' : 'text-foreground')}>
      {formatDateForDisplay(date)}
      {isOverdue && <span className="ml-1 rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-semibold text-rose-700">Overdue</span>}
    </span>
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
  sortBy,
  sortOrder,
  onSort,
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
  sortBy: string;
  sortOrder: 'ASC' | 'DESC';
  onSort: (col: string) => void;
}) {
  const allSelected = leads.length > 0 && selectedIds.length === leads.length;

  const SortHead = ({ col, children }: { col: string; children: React.ReactNode }) => (
    <TableHead
      className="cursor-pointer select-none whitespace-nowrap"
      onClick={() => onSort(col)}
    >
      <span className="flex items-center gap-1">
        {children}
        <ArrowUpDown className={cn('h-3 w-3', sortBy === col ? 'text-foreground' : 'text-muted-foreground/40')} />
      </span>
    </TableHead>
  );

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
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
              <SortHead col="firstName">Lead</SortHead>
              <TableHead>Contact</TableHead>
              <TableHead>Destination</TableHead>
              <TableHead>Temperature</TableHead>
              <TableHead>Stage</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Owner</TableHead>
              <SortHead col="nextFollowUpDate">Next Follow-up</SortHead>
              <SortHead col="createdAt">Created</SortHead>
              <TableHead className="w-10" />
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
              leads.map((lead) => (
                <TableRow
                  key={lead.id}
                  className={cn('cursor-pointer', selectedIds.includes(lead.id) && 'bg-primary/5')}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => onToggleSelect(lead.id)}
                      className={cn(
                        'flex h-4 w-4 items-center justify-center rounded border transition-all',
                        selectedIds.includes(lead.id) ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                      )}
                    >
                      {selectedIds.includes(lead.id) && <Check className="h-3 w-3" />}
                    </button>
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
                  <TableCell onClick={() => onOpenLead(lead)}>
                    <TemperatureBadge temperature={lead.temperature} size="sm" />
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)}>
                    <StatusBadge status={lead.status} size="sm" />
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)}>
                    <SourceBadge source={lead.source} />
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)}>
                    <AssigneeChip userId={lead.assignedTo} users={users} />
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)}>
                    <FollowUpCell date={lead.nextFollowUpDate} />
                  </TableCell>
                  <TableCell onClick={() => onOpenLead(lead)} className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateForDisplay(lead.createdAt)}
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onOpenLead(lead)}>View details</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onEditLead(lead)}>Edit lead</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onConvertLead(lead)}>Convert to customer</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => onDeleteLead(lead)} className="text-destructive focus:text-destructive">
                          Delete lead
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}