'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  CheckCircle2,
  Phone,
  Mail,
  ClipboardList,
  CalendarClock,
  StickyNote,
  Users as MeetingIcon,
  PhoneCall,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { useToast } from '@/hooks/use-toast';
import { timelineApi, activitiesApi } from '@/lib/api/activitiesApi';
import { ActivityStatus, ActivityType, ACTIVITY_STATUS_META, TimelineEntry } from '../../../types/crm-activity';
import { TaskFormDialog, type TimelineEntityType } from './TaskFormDialog';
import { LogCommunicationDialog } from './LogCommunicationDialog';

const ACTIVITY_ICON: Record<ActivityType, React.ElementType> = {
  [ActivityType.TASK]: ClipboardList,
  [ActivityType.CALL]: Phone,
  [ActivityType.MEETING]: MeetingIcon,
  [ActivityType.FOLLOW_UP]: CalendarClock,
  [ActivityType.EMAIL]: Mail,
  [ActivityType.NOTE]: StickyNote,
};

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function TimelineItem({ entry, onCompleted }: { entry: TimelineEntry; onCompleted: (id: string) => void }) {
  if (entry.kind === 'activity') {
    const Icon = ACTIVITY_ICON[entry.activityType];
    const statusMeta = ACTIVITY_STATUS_META[entry.status];
    const isDone = entry.status === ActivityStatus.COMPLETED || entry.status === ActivityStatus.CANCELLED;
    return (
      <div className="flex gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground">{entry.subject}</p>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border}`}>
              {statusMeta.label}
            </span>
          </div>
          {entry.description && <p className="mt-1 text-xs text-muted-foreground">{entry.description}</p>}
          {entry.outcome && <p className="mt-1 text-xs italic text-muted-foreground">Outcome: {entry.outcome}</p>}
          <div className="mt-2 flex items-center justify-between">
            <p className="text-[11px] text-muted-foreground">
              {entry.scheduledAt ? `Scheduled ${new Date(entry.scheduledAt).toLocaleString()}` : timeAgo(entry.timestamp)}
            </p>
            {!isDone && (
              <Can permission="crm.activities.manage">
                <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={() => onCompleted(entry.id)}>
                  <CheckCircle2 className="mr-1 h-3 w-3" /> Mark done
                </Button>
              </Can>
            )}
          </div>
        </div>
      </div>
    );
  }

  const Icon = entry.communicationType === 'call' ? Phone : Mail;
  return (
    <div className="flex gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-600">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium capitalize text-foreground">
            {entry.direction} {entry.communicationType}
          </p>
          {entry.callOutcome && (
            <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {entry.callOutcome}
            </span>
          )}
        </div>
        {entry.subject && <p className="mt-1 text-xs font-medium text-foreground">{entry.subject}</p>}
        {entry.message && <p className="mt-1 text-xs text-muted-foreground">{entry.message}</p>}
        <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
          <span>{timeAgo(entry.timestamp)}</span>
          {entry.callDuration != null && <span>{entry.callDuration}s</span>}
          {entry.openedAt && <span>Opened</span>}
        </div>
      </div>
    </div>
  );
}

/**
 * Unified activity timeline (tasks + calls + emails) for a customer or lead.
 * Reused as-is from the Customer 360 "Timeline" tab and the Lead detail
 * sheet — pass `entityType` + `entityId` and the query key/actions adjust
 * automatically. Includes quick actions to add a follow-up task or log a
 * call/email that already happened.
 */
export function TimelineFeed({
  entityType,
  entityId,
  compact = false,
}: {
  entityType: TimelineEntityType;
  entityId: string;
  /** Tighter heading/spacing for use inside a sheet rather than a full tab. */
  compact?: boolean;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [logChannel, setLogChannel] = useState<'call' | 'email' | null>(null);

  const queryKey = [`${entityType}-timeline`, entityId];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => timelineApi.get(entityType, entityId),
    enabled: !!entityId,
  });

  const refetch = () => qc.invalidateQueries({ queryKey });

  const handleComplete = async (activityId: string) => {
    try {
      await activitiesApi.complete(activityId);
      toast({ title: 'Task marked complete' });
      refetch();
    } catch (e: any) {
      toast({ title: 'Failed to update task', description: e?.message, variant: 'destructive' });
    }
  };

  const entries = data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className={compact ? 'text-xs font-semibold uppercase tracking-wider text-muted-foreground' : 'text-sm font-semibold text-foreground'}>
            {compact ? 'Timeline' : 'Activity Timeline'}
          </h3>
          {!compact && <p className="text-xs text-muted-foreground">Tasks, calls, and emails logged for this {entityType}.</p>}
        </div>
        <Can permission="crm.activities.manage">
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setLogChannel('call')}>
              <PhoneCall className="mr-1.5 h-3.5 w-3.5" /> Log call
            </Button>
            <Button size="sm" variant="outline" onClick={() => setLogChannel('email')}>
              <Mail className="mr-1.5 h-3.5 w-3.5" /> Log email
            </Button>
            <Button size="sm" onClick={() => setTaskDialogOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> New task
            </Button>
          </div>
        </Can>
      </div>

      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      )}

      {!isLoading && entries.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-12 text-center">
          <ClipboardList className="h-8 w-8 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium text-foreground">No activity yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Tasks, calls, and emails will show up here as they happen.</p>
        </div>
      )}

      {!isLoading && entries.length > 0 && (
        <div className="space-y-3">
          {entries.map((entry) => (
            <TimelineItem key={`${entry.kind}-${entry.id}`} entry={entry} onCompleted={handleComplete} />
          ))}
        </div>
      )}

      <TaskFormDialog
        open={taskDialogOpen}
        onOpenChange={setTaskDialogOpen}
        entityType={entityType}
        entityId={entityId}
        onAdded={() => refetch()}
      />
      <LogCommunicationDialog
        open={logChannel !== null}
        onOpenChange={(o) => !o && setLogChannel(null)}
        entityType={entityType}
        entityId={entityId}
        channel={logChannel ?? 'call'}
        onLogged={() => refetch()}
      />
    </div>
  );
}