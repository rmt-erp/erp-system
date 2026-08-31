'use client';

import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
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
import { ActivityType, ACTIVITY_TYPE_META, Activity } from '../../../types/crm-activity';

export type TimelineEntityType = 'customer' | 'lead' | 'agent';

/** Maps a TimelineEntityType to the FK field name expected by the create DTOs. */
function entityIdField(entityType: TimelineEntityType): 'customerId' | 'leadId' | 'agentId' {
  if (entityType === 'customer') return 'customerId';
  if (entityType === 'lead') return 'leadId';
  return 'agentId';
}

/**
 * Create a task / call reminder / follow-up against either a customer or a
 * lead. Generalized from the customer-only AddTaskDialog so it can be reused
 * from the Lead detail sheet too — pass `entityType` + `entityId` and this
 * sets the right FK (customerId or leadId) on the create payload.
 *
 * `defaultType` + `lockType` let callers open this pre-set as a dedicated
 * "New Meeting" or "New Task" dialog (Zoho-style explicit actions) instead of
 * always showing the generic type dropdown.
 */
export function TaskFormDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  onAdded,
  defaultType = ActivityType.FOLLOW_UP,
  lockType = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: TimelineEntityType;
  entityId: string;
  onAdded: (activity: Activity) => void;
  /** Activity type to pre-select when the dialog opens. */
  defaultType?: ActivityType;
  /** When true, hides the type dropdown and keeps `defaultType` fixed (used for dedicated "New Meeting"/"New Task" entry points). */
  lockType?: boolean;
}) {
  const { toast } = useToast();
  const [activityType, setActivityType] = useState<ActivityType>(defaultType);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [saving, setSaving] = useState(false);

  // Keep the selected type in sync if the dialog is reopened with a different defaultType (e.g. one "New Meeting" button, one "New Task" button sharing this dialog).
  useEffect(() => {
    if (open) setActivityType(defaultType);
  }, [open, defaultType]);

  const reset = () => {
    setActivityType(defaultType);
    setSubject('');
    setDescription('');
    setScheduledAt('');
  };

  const DIALOG_COPY: Partial<Record<ActivityType, { title: string; description: string; cta: string }>> = {
    [ActivityType.MEETING]: {
      title: 'New meeting',
      description: `Schedule a meeting for this ${entityType}.`,
      cta: 'Create meeting',
    },
    [ActivityType.TASK]: {
      title: 'New task',
      description: `Create a task for this ${entityType}.`,
      cta: 'Create task',
    },
  };
  const copy = DIALOG_COPY[activityType] ?? {
    title: 'New task / follow-up',
    description: `Schedule a call, meeting, or reminder for this ${entityType}.`,
    cta: 'Create',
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
        // The <input type="datetime-local"> value has no seconds/timezone
        // (e.g. "2025-09-01T10:00"), which class-validator's @IsDateString()
        // rejects as an incomplete ISO 8601 string — convert to a full ISO
        // string before sending.
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
      } as any);
      toast({ title: activityType === ActivityType.MEETING ? 'Meeting scheduled' : 'Task created' });
      onAdded(activity);
      reset();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: 'Failed to save', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {!lockType && (
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={activityType} onValueChange={(v) => setActivityType(v as ActivityType)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.values(ActivityType).map((t) => (
                    <SelectItem key={t} value={t}>{ACTIVITY_TYPE_META[t].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="subject">
              {activityType === ActivityType.MEETING ? 'Meeting subject *' : 'Subject *'}
            </Label>
            <Input
              id="subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={activityType === ActivityType.MEETING ? 'Itinerary walkthrough call' : 'Call about renewal quote'}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="scheduledAt">{activityType === ActivityType.MEETING ? 'Meeting date & time' : 'Scheduled for'}</Label>
            <Input id="scheduledAt" type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="description">Notes</Label>
            <Textarea id="description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : copy.cta}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}