'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  LayoutGrid,
  List as ListIcon,
  ChevronLeft,
  ChevronRight,
  Users2,
  Flame,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { ConfirmDialog } from '@/components/confirm-model';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { leadsApi, usersApi } from '@/lib/api/leadsApi';
import { Lead, LeadStatus, LeadTemperature, LEAD_STATUS_META, LEAD_TEMPERATURE_META, leadFullName } from '../../../types/lead';
import { LeadFilterSidebar } from './components/LeadFIlterSiderbar';
import { LeadStatsCards } from './components/LeadStatsCard';
import { LeadTable } from './components/LeadTable';
import { LeadKanban } from './components/LeadKanBan';
import { DEFAULT_LEAD_FILTERS, LeadFiltersState, toLeadQuery } from './components/filter-state';
import { LeadCommentsDrawer } from './components/LeadCommentsDrawer';
import { MeetingDrawer } from '../components/MeetingDrawer';
import { TaskDrawer } from '../components/TaskDrawer';

type ViewMode = 'list' | 'kanban';

export default function LeadsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [view, setView] = useState<ViewMode>('list');
  const [filters, setFilters] = useState<LeadFiltersState>(DEFAULT_LEAD_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<'createdAt' | 'nextFollowUpDate' | 'updatedAt' | 'firstName'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('DESC');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // Row-level quick actions (Leads table "⋯" menu → comment / meeting / task
  // without leaving the list view).
  const [commentTarget, setCommentTarget] = useState<Lead | null>(null);
  const [meetingTarget, setMeetingTarget] = useState<Lead | null>(null);
  const [taskTarget, setTaskTarget] = useState<Lead | null>(null);

  // Debounce the sidebar search box so we don't refetch on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(filters.search), 350);
    return () => clearTimeout(t);
  }, [filters.search]);

  useEffect(() => setPage(1), [
    filters.temperatures,
    filters.statuses,
    filters.sources,
    filters.assignedTo,
    filters.followUp,
    debouncedSearch,
  ]);

  const query = useMemo(
    () => ({
      ...toLeadQuery({ ...filters, search: debouncedSearch }),
      sortBy,
      sortOrder,
      page,
      limit: view === 'kanban' ? 200 : 20,
    }),
    [filters, debouncedSearch, sortBy, sortOrder, page, view],
  );

  const { data, isLoading } = useQuery({
    queryKey: ['leads', query],
    queryFn: () => leadsApi.list(query),
  });

  const { data: stats } = useQuery({
    queryKey: ['leads-stats'],
    queryFn: () => leadsApi.stats(),
  });

  const { data: users = [] } = useQuery({
    queryKey: ['users-directory'],
    queryFn: () => usersApi.list(),
  });

  const leads = data?.data ?? [];
  const meta = data?.meta;

  const refetchAll = () => {
    qc.invalidateQueries({ queryKey: ['leads'] });
    qc.invalidateQueries({ queryKey: ['leads-stats'] });
  };

  // ── selection ──────────────────────────────────────────────────────────
  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  const toggleSelectAll = () =>
    setSelectedIds((prev) => (prev.length === leads.length ? [] : leads.map((l) => l.id)));

  const handleSort = (col: string, order?: 'ASC' | 'DESC') => {
    if (order) {
      setSortBy(col as any);
      setSortOrder(order);
      return;
    }
    // Fallback toggle behavior (e.g. if a caller doesn't pass an explicit order)
    if (sortBy === col) {
      setSortOrder((o) => (o === 'ASC' ? 'DESC' : 'ASC'));
    } else {
      setSortBy(col as any);
      setSortOrder('ASC');
    }
  };

  // ── row actions ────────────────────────────────────────────────────────
  const openLead = (lead: Lead) => {
    router.push(`/crm/leads/${lead.id}`);
  };

  // Deep-link support: /crm/leads?openLead=<id> (used by the dashboard's
  // "My Follow-ups" widget) now just forwards straight to the lead's page.
  useEffect(() => {
    const openLeadId = searchParams.get('openLead');
    if (!openLeadId) return;
    router.replace(`/crm/leads/${openLeadId}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const openCreate = () => {
    router.push('/crm/leads/new');
  };
  const openEdit = (lead: Lead) => {
    router.push(`/crm/leads/${lead.id}/edit`);
  };

  const handleConvertFromTable = async (lead: Lead) => {
    openLead(lead);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await leadsApi.remove(deleteTarget.id);
      toast({ title: 'Lead deleted' });
      setDeleteTarget(null);
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Failed to delete lead', description: e?.message, variant: 'destructive' });
    }
  };

  const handleChangeStage = async (lead: Lead, status: LeadStatus) => {
    if (lead.status === status) return;
    try {
      await leadsApi.updateStatus(lead.id, status);
      toast({ title: `Moved to ${LEAD_STATUS_META[status].label}` });
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Failed to move lead', description: e?.message, variant: 'destructive' });
    }
  };

  // Inline "Temperature" update from the table's dropdown (see LeadTable's
  // TemperatureCell). Reuses the generic lead update endpoint since there's
  // no single-lead temperature route (only the bulk one used above).
  const handleChangeTemperature = async (lead: Lead, temperature: LeadTemperature) => {
    if (lead.temperature === temperature) return;
    try {
      await leadsApi.update(lead.id, { temperature });
      toast({ title: `Marked as ${LEAD_TEMPERATURE_META[temperature].label}` });
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Failed to update temperature', description: e?.message, variant: 'destructive' });
    }
  };

  // ── bulk actions ───────────────────────────────────────────────────────
  const handleBulkTemperature = async (temperature: LeadTemperature) => {
    try {
      const res = await leadsApi.bulkTemperature(selectedIds, temperature);
      toast({ title: `Updated ${res.updated} lead(s) to ${temperature}` });
      setSelectedIds([]);
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Bulk update failed', description: e?.message, variant: 'destructive' });
    }
  };

  const handleBulkAssign = async (userId: string) => {
    try {
      const res = await leadsApi.bulkAssign(selectedIds, userId);
      toast({ title: `Assigned ${res.updated} lead(s)` });
      setSelectedIds([]);
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Bulk assign failed', description: e?.message, variant: 'destructive' });
    }
  };

  const handleBulkDelete = async () => {
    try {
      const res = await leadsApi.bulkDelete(selectedIds);
      toast({ title: `Deleted ${res.deleted} lead(s)` });
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Bulk delete failed', description: e?.message, variant: 'destructive' });
    }
  };

  return (
    <Can
      permission="crm.leads.view"
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <AccessDeniedFallback mode="inline" action="view leads" />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Leads</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {meta ? `${meta.total} lead${meta.total === 1 ? '' : 's'}` : 'Manage your travel inquiry pipeline'}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="flex items-center rounded-lg border border-border bg-card p-0.5 shadow-sm">
              <button
                onClick={() => setView('list')}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                  view === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <ListIcon className="h-3.5 w-3.5" /> List
              </button>
              <button
                onClick={() => setView('kanban')}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                  view === 'kanban' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Pipeline
              </button>
            </div>
            <Can permission="crm.leads.create">
              <Button onClick={openCreate} className="shadow-sm">
                <Plus className="mr-1.5 h-4 w-4" /> New Lead
              </Button>
            </Can>
          </div>
        </div>

        <LeadStatsCards stats={stats ?? null} loading={!stats} />

        <div className="flex flex-col gap-6 lg:flex-row">
          <LeadFilterSidebar
            filters={filters}
            onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))}
            onClear={() => setFilters(DEFAULT_LEAD_FILTERS)}
            stats={stats ?? null}
            users={users}
          />

          <div className="min-w-0 flex-1 space-y-3">
            {/* Bulk action bar */}
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 shadow-sm">
                <span className="text-xs font-semibold text-foreground">{selectedIds.length} selected</span>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm">
                      <Flame className="mr-1.5 h-3.5 w-3.5" /> Set temperature
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onClick={() => handleBulkTemperature(LeadTemperature.HOT)}>Hot</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleBulkTemperature(LeadTemperature.WARM)}>Warm</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleBulkTemperature(LeadTemperature.COLD)}>Cold</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm">
                      <Users2 className="mr-1.5 h-3.5 w-3.5" /> Assign to
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="max-h-64 overflow-y-auto">
                    <DropdownMenuLabel>Assign selected leads</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {users.map((u) => (
                      <DropdownMenuItem key={u.id} onClick={() => handleBulkAssign(u.id)}>
                        {u.firstName} {u.lastName}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                <Can permission="crm.leads.delete">
                  <Button variant="destructive" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                  </Button>
                </Can>

                <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelectedIds([])}>
                  Clear selection
                </Button>
              </div>
            )}

            {view === 'list' ? (
              <>
                <LeadTable
                  leads={leads}
                  loading={isLoading}
                  users={users}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                  onToggleSelectAll={toggleSelectAll}
                  onOpenLead={openLead}
                  onEditLead={openEdit}
                  onDeleteLead={setDeleteTarget}
                  onConvertLead={handleConvertFromTable}
                  onLogComment={setCommentTarget}
                  onCreateMeeting={setMeetingTarget}
                  onCreateTask={setTaskTarget}
                  onUpdateTemperature={handleChangeTemperature}
                  onUpdateStage={handleChangeStage}
                  sortBy={sortBy}
                  sortOrder={sortOrder}
                  onSort={handleSort}
                  filters={filters}
                  onFilterChange={(patch) => setFilters((f) => ({ ...f, ...patch }))}
                />

                {meta && meta.totalPages > 1 && (
                  <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-4 py-3 text-xs text-muted-foreground shadow-sm">
                    <span>
                      Page {meta.page} of {meta.totalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="icon-sm"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        disabled={page >= meta.totalPages}
                        onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <LeadKanban leads={leads} users={users} onOpenLead={openLead} onChangeStage={handleChangeStage} />
            )}
          </div>
        </div>
      </div>

      {/* Row-level quick actions from the table's "⋯" menu */}
      <LeadCommentsDrawer
        open={!!commentTarget}
        onOpenChange={(o) => !o && setCommentTarget(null)}
        leadId={commentTarget?.id ?? null}
        leadLabel={commentTarget ? leadFullName(commentTarget) : undefined}
        users={users}
      />
      <MeetingDrawer
        open={!!meetingTarget}
        onOpenChange={(o) => !o && setMeetingTarget(null)}
        leadId={meetingTarget?.id ?? null}
        leadLabel={meetingTarget ? leadFullName(meetingTarget) : undefined}
        users={users}
      />
      <TaskDrawer
        open={!!taskTarget}
        onOpenChange={(o) => !o && setTaskTarget(null)}
        leadId={taskTarget?.id ?? null}
        leadLabel={taskTarget ? leadFullName(taskTarget) : undefined}
        users={users}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this lead?"
        description={deleteTarget ? `${deleteTarget.firstName} ${deleteTarget.lastName ?? ''} (${deleteTarget.leadNumber}) will be permanently removed.` : undefined}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        title={`Delete ${selectedIds.length} lead(s)?`}
        description="This action cannot be undone."
        confirmLabel="Delete all"
        variant="danger"
        onConfirm={handleBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </Can>
  );
}