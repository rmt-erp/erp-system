'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { useToast } from '@/hooks/use-toast';
import { leadsApi, usersApi, convertLeadToCustomer } from '@/lib/api/leadsApi';
import { Lead, LeadStatus, LeadTemperature, LEAD_STATUS_META } from '../../../../types/lead';
import { LeadHeader } from './components/LeadHeader';
import { LeadInfoPanel } from './components/LeadInfoPanel';
import { LeadNotesTab } from './components/LeadNotesTab';
import { LeadDiscussionTab } from './components/LeadDiscussionTab';
import { TimelineFeed } from '../../components/TImeLIneFeed';
import { TasksPanel } from '../../components/TasksPanel';
import { InlineActivityForm } from '../../components/InlineActivityForm';
import { InlineLogCallForm } from '../../components/InlineLogCallForm';
import { ActivityType } from '../../../../types/crm-activity';

type TabKey = 'timeline' | 'discussion' | 'notes' | 'tasks' | 'new_call' | 'new_meeting' | 'new_task';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'discussion', label: 'Discussion' },
  { key: 'notes', label: 'Notes' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'new_call', label: 'New Call' },
  { key: 'new_meeting', label: 'New Meeting' },
  { key: 'new_task', label: 'New Task' },
];

export default function LeadDetailPage() {
  const params = useParams<{ id: string }>();
  const leadId = params.id;
  const router = useRouter();
  const qc = useQueryClient();
  const { toast } = useToast();

  const [tab, setTab] = useState<TabKey>('timeline');
  const [converting, setConverting] = useState(false);
  const [busyField, setBusyField] = useState<string | null>(null);

  const { data: lead, isLoading } = useQuery({
    queryKey: ['lead', leadId],
    queryFn: () => leadsApi.get(leadId),
    enabled: !!leadId,
  });

  const { data: users = [] } = useQuery({
    queryKey: ['users-directory'],
    queryFn: () => usersApi.list(),
  });

  const applyUpdate = (updated: Lead) => {
    qc.setQueryData(['lead', leadId], updated);
    qc.invalidateQueries({ queryKey: ['leads'] });
    qc.invalidateQueries({ queryKey: ['leads-stats'] });
  };

  /** Re-fetch the Timeline tab's feed and the Tasks tab's lists after a
   *  New Call / New Meeting / New Task composer saves — these query keys
   *  match the ones TimelineFeed and TasksPanel use internally. */
  const refreshActivityData = () => {
    qc.invalidateQueries({ queryKey: ['lead-timeline', leadId] });
    qc.invalidateQueries({ queryKey: ['lead-tasks', leadId] });
    qc.invalidateQueries({ queryKey: ['lead-tasks-filtered', leadId] });
  };

  const handleTemperature = async (temperature: LeadTemperature) => {
    if (!lead || temperature === lead.temperature) return;
    setBusyField('temperature');
    try {
      const updated = await leadsApi.update(lead.id, { temperature });
      applyUpdate(updated);
      toast({ title: `Marked as ${temperature}` });
    } catch (e: any) {
      toast({ title: 'Failed to update temperature', description: e?.message, variant: 'destructive' });
    } finally {
      setBusyField(null);
    }
  };

  const handleStage = async (status: LeadStatus) => {
    if (!lead || status === lead.status) return;
    setBusyField('status');
    try {
      const updated = await leadsApi.updateStatus(lead.id, status);
      applyUpdate(updated);
      toast({ title: `Stage moved to ${LEAD_STATUS_META[status].label}` });
    } catch (e: any) {
      toast({ title: 'Failed to update stage', description: e?.message, variant: 'destructive' });
    } finally {
      setBusyField(null);
    }
  };

  const handleAssign = async (userId: string) => {
    if (!lead) return;
    setBusyField('assign');
    try {
      const updated = await leadsApi.assign(lead.id, userId);
      applyUpdate(updated);
      toast({ title: 'Lead assigned' });
    } catch (e: any) {
      toast({ title: 'Failed to assign lead', description: e?.message, variant: 'destructive' });
    } finally {
      setBusyField(null);
    }
  };

  const handleConvert = async () => {
    if (!lead) return;
    setConverting(true);
    try {
      const updated = await convertLeadToCustomer(lead);
      applyUpdate(updated);
      toast({ title: 'Lead converted to customer' });
    } catch (e: any) {
      toast({
        title: 'Failed to convert lead',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setConverting(false);
    }
  };

  return (
    <Can
      permission="crm.leads.view"
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <AccessDeniedFallback mode="inline" action="view this lead" />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {isLoading || !lead ? (
          <div className="space-y-4">
            <div className="h-40 animate-pulse rounded-2xl bg-muted" />
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
          </div>
        ) : (
          <>
            <LeadHeader
              lead={lead}
              onEdit={() => router.push(`/crm/leads/${lead.id}/edit`)}
              onConvert={handleConvert}
              converting={converting}
            />

            {/* Zoho-style two column record layout: persistent left info rail + tabbed activity area */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
              <div className="lg:sticky lg:top-20 lg:self-start">
                <LeadInfoPanel
                  lead={lead}
                  users={users}
                  busyField={busyField}
                  onTemperature={handleTemperature}
                  onStage={handleStage}
                  onAssign={handleAssign}
                />
              </div>

              <div className="min-w-0 space-y-4">
                {/* Tab bar */}
                <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1 shadow-sm">
                  {TABS.map((t) => (
                    <button
                      key={t.key}
                      onClick={() => setTab(t.key)}
                      className={cn(
                        'shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors',
                        tab === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {tab === 'timeline' && (
                  <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
                    {/* New Call / New Meeting / New Task now live in their own tabs
                        above (with inline, non-modal composers), so the quick-action
                        buttons + popup dialogs this component normally renders are
                        hidden here. */}
                    <TimelineFeed entityType="lead" entityId={lead.id} showQuickActions={false} />
                  </div>
                )}
                {tab === 'discussion' && <LeadDiscussionTab leadId={lead.id} users={users} />}
                {tab === 'notes' && <LeadNotesTab lead={lead} onChanged={applyUpdate} />}
                {tab === 'tasks' && <TasksPanel entityType="lead" entityId={lead.id} users={users} />}
                {tab === 'new_call' && (
                  <InlineLogCallForm
                    entityType="lead"
                    entityId={lead.id}
                    onLogged={() => {
                      refreshActivityData();
                      setTab('timeline');
                    }}
                  />
                )}
                {tab === 'new_meeting' && (
                  <InlineActivityForm
                    entityType="lead"
                    entityId={lead.id}
                    users={users}
                    activityType={ActivityType.MEETING}
                    onCreated={() => {
                      refreshActivityData();
                      setTab('timeline');
                    }}
                  />
                )}
                {tab === 'new_task' && (
                  <InlineActivityForm
                    entityType="lead"
                    entityId={lead.id}
                    users={users}
                    activityType={ActivityType.TASK}
                    onCreated={() => {
                      refreshActivityData();
                      setTab('tasks');
                    }}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </Can>
  );
}