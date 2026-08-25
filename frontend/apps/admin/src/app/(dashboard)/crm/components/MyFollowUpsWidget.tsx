'use client';

import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Phone, Mail, ClipboardList, CalendarClock, Users as MeetingIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { activitiesApi } from '@/lib/api/activitiesApi';
import { ActivityType } from '../../../types/crm-activity';

const ACTIVITY_ICON: Record<ActivityType, React.ElementType> = {
  [ActivityType.TASK]: ClipboardList,
  [ActivityType.CALL]: Phone,
  [ActivityType.MEETING]: MeetingIcon,
  [ActivityType.FOLLOW_UP]: CalendarClock,
  [ActivityType.EMAIL]: Mail,
  [ActivityType.NOTE]: ClipboardList,
};

function dueLabel(scheduledAt: string | null) {
  if (!scheduledAt) return null;
  const diffMs = new Date(scheduledAt).getTime() - Date.now();
  const isOverdue = diffMs < 0;
  const hours = Math.round(Math.abs(diffMs) / 3600000);
  const label = hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
  return { isOverdue, text: isOverdue ? `${label} overdue` : `Due in ${label}` };
}

/**
 * "My Follow-ups" — the current user's due/overdue tasks across all
 * customers and leads, meant to sit on the main dashboard. Pulls from the
 * same GET /crm/activities/due endpoint the Customer/Lead timelines write
 * to, so completing a task here keeps everything in sync.
 */
export function MyFollowUpsWidget() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ['my-follow-ups'],
    queryFn: () => activitiesApi.due(),
    staleTime: 60_000,
  });

  const refetch = () => qc.invalidateQueries({ queryKey: ['my-follow-ups'] });

  const handleComplete = async (id: string) => {
    try {
      await activitiesApi.complete(id);
      toast({ title: 'Task marked complete' });
      refetch();
    } catch (e: any) {
      toast({ title: 'Failed to update task', description: e?.message, variant: 'destructive' });
    }
  };

  return (
    <Can permission="crm.activities.view">
      <div className="card-enter overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border/70 bg-muted/20 px-5 py-4">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">My Follow-ups</h2>
            {!isLoading && tasks.length > 0 && (
              <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                {tasks.length}
              </span>
            )}
          </div>
          <Link
            href="/crm/leads"
            className="flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
          >
            View CRM
          </Link>
        </div>

        <div className="p-5">
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-14 w-full animate-pulse rounded-xl bg-muted/60" />
              ))}
            </div>
          ) : tasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
              <ClipboardCheck className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">You're all caught up — no due tasks.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {tasks.slice(0, 6).map((task) => {
                const Icon = ACTIVITY_ICON[task.activityType];
                const due = dueLabel(task.scheduledAt);
                const href = task.customerId
                  ? `/crm/customers/${task.customerId}`
                  : task.leadId
                    ? `/crm/leads?openLead=${task.leadId}`
                    : '/crm/leads';
                const entityName = task.customerName || task.leadName || 'Unlinked';
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-transparent px-3 py-2.5 transition-colors hover:border-border hover:bg-muted/40"
                  >
                    <Link href={href} className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{task.subject}</p>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="truncate">{entityName}</span>
                          {due && (
                            <span className={cn('shrink-0', due.isOverdue && 'font-semibold text-rose-600')}>
                              · {due.text}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                    <Can permission="crm.activities.manage">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 shrink-0 px-2 text-[11px]"
                        onClick={() => handleComplete(task.id)}
                      >
                        <CheckCircle2 className="mr-1 h-3 w-3" /> Done
                      </Button>
                    </Can>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Can>
  );
}