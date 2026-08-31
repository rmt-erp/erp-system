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
import { communicationsApi } from '@/lib/api/activitiesApi';
import type { TimelineEntityType } from './TaskFormDialog';

const CALL_OUTCOMES = ['Connected', 'No answer', 'Voicemail', 'Wrong number', 'Rescheduled'];

/**
 * Logs a call already had with a customer/lead/agent via the
 * /crm/communications/log-call endpoint.
 *
 * This used to also support logging emails manually, but that's gone —
 * every actual send from the itinerary/quotation/booking email flows
 * already writes a row to the EmailLog table, and TimelineFeed reads that
 * directly (see emailLogEvents() there) instead of asking someone to
 * re-type a summary of an email that was already sent. Calls still don't
 * have any automatic source, so they stay manually logged here.
 */
export function LogCommunicationDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  onLogged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: TimelineEntityType;
  entityId: string;
  onLogged: () => void;
}) {
  const { toast } = useToast();
  const [duration, setDuration] = useState('');
  const [outcome, setOutcome] = useState(CALL_OUTCOMES[0]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setDuration('');
    setOutcome(CALL_OUTCOMES[0]);
    setNotes('');
  };

  const idField =
    entityType === 'customer'
      ? { customerId: entityId }
      : entityType === 'lead'
        ? { leadId: entityId }
        : { agentId: entityId };

  const handleSave = async () => {
    setSaving(true);
    try {
      await communicationsApi.logCall({
        ...idField,
        duration: duration ? Number(duration) : 0,
        outcome,
        notes: notes.trim() || undefined,
      });
      toast({ title: 'Call logged' });
      reset();
      onOpenChange(false);
      onLogged();
    } catch (e: any) {
      toast({ title: 'Failed to log call', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log a call</DialogTitle>
          <DialogDescription>
            Record a call you already had with this {entityType} — it'll show up in the timeline.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Outcome</Label>
              <Select value={outcome} onValueChange={setOutcome}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CALL_OUTCOMES.map((o) => (
                    <SelectItem key={o} value={o}>{o}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="duration">Duration (sec)</Label>
              <Input id="duration" type="number" min={0} value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="120" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="call-notes">Notes</Label>
            <Textarea id="call-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What was discussed…" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Logging…' : 'Log call'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}