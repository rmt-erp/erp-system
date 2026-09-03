'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle, RotateCcw, ClipboardList, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Can } from '@/components/can';
import { useToast } from '@/hooks/use-toast';
import { activitiesApi } from '@/lib/api/activitiesApi';
import {
  ActivityType,
  ActivityStatus,
  ActivityPriority,
  ACTIVITY_STATUS_META,
  ACTIVITY_PRIORITY_META,
  Activity,
} from '../../../types/crm-activity';
import type { AppUser } from '@/lib/api/leadsApi';
import type { TimelineEntityType } from './TaskFormDialog';
import { InlineActivityForm } from './InlineActivityForm';

function entityIdField(entityType: TimelineEntityType): 'customerId' | 'leadId' | 'agentId' {
  if (entityType === 'customer') return 'customerId';
  if (entityType === 'lead') return 'leadId';
  return 'agentId';
}

const STATUS_FILTER_OPTIONS = ['all', ...Object.values(ActivityStatus)] as const;
const PRIORITY_FILTER_OPTIONS = ['all', ...Object.values(ActivityPriority)] as const;

function TaskRow({ task, users, onChangeStatus }: { task: Activity; users: AppUser[]; onChangeStatus: (id: string, status: ActivityStatus) => void }) {
  const assignee = users.find((u) => u.id === task.assignedTo);
  const statusMeta = ACTIVITY_STATUS_META[task.status];
  const priorityMeta = ACTIVITY_PRIORITY_META[task.priority];
  const isCompleted = task.status === ActivityStatus.COMPLETED;
  const isCancelled = task.status === ActivityStatus.CANCELLED;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-foreground">{task.subject}</p>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border}`}>
            {statusMeta.label}
          </span>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${priorityMeta.bg} ${priorityMeta.text} ${priorityMeta.border}`}>
            {priorityMeta.label}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {assignee ? `Assigned to ${assignee.firstName} ${assignee.lastName}` : 'Unassigned'}
          {task.scheduledAt && <> · Due {new Date(task.scheduledAt).toLocaleString()}</>}
        </p>
      </div>
      <Can permission="crm.activities.manage">
        <div className="flex shrink-0 gap-1.5">
          {!isCompleted && (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => onChangeStatus(task.id, ActivityStatus.COMPLETED)}>
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Complete
            </Button>
          )}
          {!isCancelled && !isCompleted && (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => onChangeStatus(task.id, ActivityStatus.CANCELLED)}>
              <XCircle className="mr-1 h-3.5 w-3.5" /> Cancel
            </Button>
          )}
          {(isCompleted || isCancelled) && (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => onChangeStatus(task.id, ActivityStatus.PENDING)}>
              <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reopen
            </Button>
          )}
        </div>
      </Can>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-10 text-center">
      <ClipboardList className="h-7 w-7 text-muted-foreground/50" />
      <p className="mt-2 text-xs text-muted-foreground">{text}</p>
    </div>
  );
}

/**
 * Tasks tab for the entity's Activity Timeline area:
 *  1. "All Tasks" — every task for this entity, with quick actions to mark
 *     complete / cancel / reopen inline (no modal).
 *  2. "Filter Tasks" — the same task pool filterable by status and priority.
 */
export function TasksPanel({
  entityType,
  entityId,
  users,
}: {
  entityType: TimelineEntityType;
  entityId: string;
  users: AppUser[];
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTER_OPTIONS)[number]>('all');
  const [priorityFilter, setPriorityFilter] = useState<(typeof PRIORITY_FILTER_OPTIONS)[number]>('all');
  const [showAddTask, setShowAddTask] = useState(false);

  const baseQueryKey = [`${entityType}-tasks`, entityId];

  const { data: allTasks, isLoading: loadingAll } = useQuery({
    queryKey: baseQueryKey,
    queryFn: () =>
      activitiesApi.list({
        [entityIdField(entityType)]: entityId,
        activityType: ActivityType.TASK,
        limit: 100,
      } as any),
    enabled: !!entityId,
  });

  const filterQueryKey = [`${entityType}-tasks-filtered`, entityId, statusFilter, priorityFilter];

  const { data: filteredTasks, isLoading: loadingFiltered } = useQuery({
    queryKey: filterQueryKey,
    queryFn: () =>
      activitiesApi.list({
        [entityIdField(entityType)]: entityId,
        activityType: ActivityType.TASK,
        status: statusFilter === 'all' ? undefined : (statusFilter as ActivityStatus),
        priority: priorityFilter === 'all' ? undefined : (priorityFilter as ActivityPriority),
        limit: 100,
      } as any),
    enabled: !!entityId,
  });

  const refetchAll = () => {
    qc.invalidateQueries({ queryKey: baseQueryKey });
    qc.invalidateQueries({ queryKey: [`${entityType}-tasks-filtered`, entityId] });
    qc.invalidateQueries({ queryKey: [`${entityType}-timeline`, entityId] });
  };

  const handleChangeStatus = async (id: string, status: ActivityStatus) => {
    try {
      if (status === ActivityStatus.COMPLETED) {
        await activitiesApi.complete(id);
      } else {
        await activitiesApi.update(id, { status });
      }
      toast({ title: 'Task updated' });
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Failed to update task', description: e?.message, variant: 'destructive' });
    }
  };

  const handleTaskCreated = (_activity: Activity) => {
    refetchAll();
    setShowAddTask(false);
  };

  return (
    <div className="space-y-6">
      {/* Add Task — inline, no popup. Toggled open with the button below. */}
      <div className="space-y-3">
        {!showAddTask && (
          <Can permission="crm.activities.manage">
            <Button size="sm" onClick={() => setShowAddTask(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Add task
            </Button>
          </Can>
        )}
        {showAddTask && (
          <div className="space-y-2">
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => setShowAddTask(false)}>
                <X className="mr-1 h-3.5 w-3.5" /> Close
              </Button>
            </div>
            <InlineActivityForm
              entityType={entityType}
              entityId={entityId}
              users={users}
              activityType={ActivityType.TASK}
              onCreated={handleTaskCreated}
            />
          </div>
        )}
      </div>

      {/* Section 1: all tasks, quick complete/cancel/reopen actions */}
      <div className="space-y-3 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
        <div>
          <h3 className="text-sm font-semibold text-foreground">All Tasks</h3>
          <p className="text-xs text-muted-foreground">Every task for this {entityType}. Mark tasks complete or cancelled as you go.</p>
        </div>
        {loadingAll && (
          <div className="space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        )}
        {!loadingAll && (allTasks?.data?.length ?? 0) === 0 && <EmptyState text="No tasks yet for this record." />}
        {!loadingAll && (allTasks?.data?.length ?? 0) > 0 && (
          <div className="space-y-2.5">
            {allTasks!.data.map((task) => (
              <TaskRow key={task.id} task={task} users={users} onChangeStatus={handleChangeStatus} />
            ))}
          </div>
        )}
      </div>

      {/* Section 2: filterable task list */}
      <div className="space-y-3 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Filter Tasks</h3>
            <p className="text-xs text-muted-foreground">Narrow tasks down by status or priority.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {Object.values(ActivityStatus).map((s) => (
                  <SelectItem key={s} value={s}>{ACTIVITY_STATUS_META[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={priorityFilter} onValueChange={(v) => setPriorityFilter(v as any)}>
              <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All priorities</SelectItem>
                {Object.values(ActivityPriority).map((p) => (
                  <SelectItem key={p} value={p}>{ACTIVITY_PRIORITY_META[p].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {loadingFiltered && (
          <div className="space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        )}
        {!loadingFiltered && (filteredTasks?.data?.length ?? 0) === 0 && <EmptyState text="No tasks match these filters." />}
        {!loadingFiltered && (filteredTasks?.data?.length ?? 0) > 0 && (
          <div className="space-y-2.5">
            {filteredTasks!.data.map((task) => (
              <TaskRow key={task.id} task={task} users={users} onChangeStatus={handleChangeStatus} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}