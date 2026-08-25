'use client';

import { useState } from 'react';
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

export type TimelineEntityType = 'customer' | 'lead';

/**
 * Create a task / call reminder / follow-up against either a customer or a
 * lead. Generalized from the customer-only AddTaskDialog so it can be reused
 * from the Lead detail sheet too — pass `entityType` + `entityId` and this
 * sets the right FK (customerId or leadId) on the create payload.
 */
export function TaskFormDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: TimelineEntityType;
  entityId: string;
  onAdded: (activity: Activity) => void;
}) {
  const { toast } = useToast();
  const [activityType, setActivityType] = useState<ActivityType>(ActivityType.FOLLOW_UP);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setActivityType(ActivityType.FOLLOW_UP);
    setSubject('');
    setDescription('');
    setScheduledAt('');
  };

  const handleSave = async () => {
    if (!subject.trim()) {
      toast({ title: 'Subject is required', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const activity = await activitiesApi.create({
        [entityType === 'customer' ? 'customerId' : 'leadId']: entityId,
        activityType,
        subject: subject.trim(),
        description: description.trim() || undefined,
        // The <input type="datetime-local"> value has no seconds/timezone
        // (e.g. "2025-09-01T10:00"), which class-validator's @IsDateString()
        // rejects as an incomplete ISO 8601 string — convert to a full ISO
        // string before sending.
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
      } as any);
      toast({ title: 'Task created' });
      onAdded(activity);
      reset();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: 'Failed to create task', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New task / follow-up</DialogTitle>
          <DialogDescription>
            Schedule a call, meeting, or reminder for this {entityType}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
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
          <div className="space-y-1.5">
            <Label htmlFor="subject">Subject *</Label>
            <Input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Call about renewal quote" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="scheduledAt">Scheduled for</Label>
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
            {saving ? 'Creating…' : 'Create task'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}