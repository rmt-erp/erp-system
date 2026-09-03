'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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

function entityIdField(entityType: TimelineEntityType): 'customerId' | 'leadId' | 'agentId' {
  if (entityType === 'customer') return 'customerId';
  if (entityType === 'lead') return 'leadId';
  return 'agentId';
}

/**
 * Div-based "New Task" / "New Meeting" composer — lives inline inside its
 * own tab instead of opening a modal. Same fields/validation as the old
 * TaskFormDialog, plus assignedTo/priority/status which the task tab needs.
 */
export function InlineActivityForm({
  entityType,
  entityId,
  users,
  activityType,
  onCreated,
}: {
  entityType: TimelineEntityType;
  entityId: string;
  users: AppUser[];
  activityType: ActivityType.TASK | ActivityType.MEETING;
  onCreated: (activity: Activity) => void;
}) {
  const { toast } = useToast();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [priority, setPriority] = useState<ActivityPriority>(ActivityPriority.MEDIUM);
  const [status, setStatus] = useState<ActivityStatus>(ActivityStatus.PENDING);
  const [saving, setSaving] = useState(false);

  const isMeeting = activityType === ActivityType.MEETING;

  const reset = () => {
    setSubject('');
    setDescription('');
    setScheduledAt('');
    setAssignedTo('');
    setPriority(ActivityPriority.MEDIUM);
    setStatus(ActivityStatus.PENDING);
  };

  const handleSave = async () => {
    if (!subject.trim()) {
      toast({ title: 'Subject is required', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const activity = await activitiesApi.create({
        [entityIdField(entityType)]: entityId,
        activityType,
        subject: subject.trim(),
        description: description.trim() || undefined,
        // <input type="datetime-local"> has no seconds/timezone, which
        // @IsDateString() rejects as an incomplete ISO 8601 string.
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        assignedTo: assignedTo || undefined,
        priority,
        status,
      } as any);
      toast({ title: isMeeting ? 'Meeting scheduled' : 'Task created' });
      onCreated(activity);
      reset();
    } catch (e: any) {
      toast({ title: 'Failed to save', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
      <div>
        <h3 className="text-sm font-semibold text-foreground">{isMeeting ? 'New meeting' : 'New task'}</h3>
        <p className="text-xs text-muted-foreground">
          {isMeeting ? `Schedule a meeting for this ${entityType}.` : `Create a task for this ${entityType}.`}
        </p>
      </div>

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${activityType}-subject`}>{isMeeting ? 'Meeting subject *' : 'Subject *'}</Label>
          <Input
            id={`${activityType}-subject`}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={isMeeting ? 'Itinerary walkthrough call' : 'Call about renewal quote'}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${activityType}-scheduledAt`}>{isMeeting ? 'Meeting date & time' : 'Scheduled for'}</Label>
            <Input
              id={`${activityType}-scheduledAt`}
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Assigned to</Label>
            <Select value={assignedTo || '__unassigned__'} onValueChange={(v) => setAssignedTo(v === '__unassigned__' ? '' : v)}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Unassigned" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__unassigned__">Unassigned</SelectItem>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>{u.firstName} {u.lastName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Priority</Label>
            <Select value={priority} onValueChange={(v) => setPriority(v as ActivityPriority)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.values(ActivityPriority).map((p) => (
                  <SelectItem key={p} value={p}>{ACTIVITY_PRIORITY_META[p].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as ActivityStatus)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.values(ActivityStatus).map((s) => (
                  <SelectItem key={s} value={s}>{ACTIVITY_STATUS_META[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${activityType}-description`}>Notes</Label>
          <Textarea
            id={`${activityType}-description`}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
        <Button variant="outline" onClick={reset} disabled={saving}>Clear</Button>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : isMeeting ? 'Create meeting' : 'Create task'}
        </Button>
      </div>
    </div>
  );
}