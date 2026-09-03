'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { useToast } from '@/hooks/use-toast';
import { CheckCircle2, XCircle, Users as MeetingIcon } from 'lucide-react';
import { activitiesApi } from '@/lib/api/activitiesApi';
import {
  ActivityType,
  ActivityStatus,
  ACTIVITY_STATUS_META,
  Activity,
} from '../../../types/crm-activity';
import type { AppUser } from '@/lib/api/leadsApi';
import { InlineActivityForm } from './InlineActivityForm';

function MeetingRow({ meeting, users, onChangeStatus }: { meeting: Activity; users: AppUser[]; onChangeStatus: (id: string, status: ActivityStatus) => void }) {
  const assignee = users.find((u) => u.id === meeting.assignedTo);
  const statusMeta = ACTIVITY_STATUS_META[meeting.status];
  const isDone = meeting.status === ActivityStatus.COMPLETED || meeting.status === ActivityStatus.CANCELLED;

  return (
    <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">{meeting.subject}</p>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border}`}>
          {statusMeta.label}
        </span>
      </div>
      {meeting.description && <p className="mt-1 text-xs text-muted-foreground">{meeting.description}</p>}
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        {assignee ? `Assigned to ${assignee.firstName} ${assignee.lastName}` : 'Unassigned'}
        {meeting.scheduledAt && <> · {new Date(meeting.scheduledAt).toLocaleString()}</>}
      </p>
      {!isDone && (
        <Can permission="crm.activities.manage">
          <div className="mt-2 flex gap-1.5">
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => onChangeStatus(meeting.id, ActivityStatus.COMPLETED)}>
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Complete
            </Button>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => onChangeStatus(meeting.id, ActivityStatus.CANCELLED)}>
              <XCircle className="mr-1 h-3.5 w-3.5" /> Cancel
            </Button>
          </div>
        </Can>
      )}
    </div>
  );
}

/**
 * Right-side drawer opened from the Leads table's "⋯" menu → "New meeting".
 * Replaces the old TaskFormDialog popup: shows this lead's past meetings
 * plus an inline meeting form, all in one panel — no modal.
 */
export function MeetingDrawer({
  open,
  onOpenChange,
  leadId,
  leadLabel,
  users,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: string | null;
  leadLabel?: string;
  users: AppUser[];
  onCreated?: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const queryKey = ['lead-meetings', leadId];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => activitiesApi.list({ leadId: leadId!, activityType: ActivityType.MEETING, limit: 50 }),
    enabled: open && !!leadId,
  });

  const refetch = () => {
    qc.invalidateQueries({ queryKey });
    qc.invalidateQueries({ queryKey: ['lead-timeline', leadId] });
    onCreated?.();
  };

  const handleChangeStatus = async (id: string, status: ActivityStatus) => {
    try {
      if (status === ActivityStatus.COMPLETED) {
        await activitiesApi.complete(id);
      } else {
        await activitiesApi.update(id, { status });
      }
      toast({ title: 'Meeting updated' });
      refetch();
    } catch (e: any) {
      toast({ title: 'Failed to update meeting', description: e?.message, variant: 'destructive' });
    }
  };

  const meetings = data?.data ?? [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border px-5 py-4">
          <SheetTitle>Meetings</SheetTitle>
          <SheetDescription>
            {leadLabel ? `Past meetings and new meeting form for ${leadLabel}` : 'Past meetings and new meeting form'}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="space-y-6 p-5">
            {leadId && (
              <InlineActivityForm
                entityType="lead"
                entityId={leadId}
                users={users}
                activityType={ActivityType.MEETING}
                onCreated={refetch}
              />
            )}

            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <MeetingIcon className="h-3.5 w-3.5 text-muted-foreground" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Past meetings</h3>
              </div>

              {isLoading && (
                <div className="space-y-2">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
                  ))}
                </div>
              )}

              {!isLoading && meetings.length === 0 && (
                <p className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                  No meetings scheduled yet.
                </p>
              )}

              {!isLoading && meetings.length > 0 && (
                <div className="space-y-2.5">
                  {meetings.map((m) => (
                    <MeetingRow key={m.id} meeting={m} users={users} onChangeStatus={handleChangeStatus} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}