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
import { communicationsApi } from '@/lib/api/activitiesApi';
import type { TimelineEntityType } from './TaskFormDialog';

const CALL_OUTCOMES = ['Connected', 'No answer', 'Voicemail', 'Wrong number', 'Rescheduled'];

/**
 * Div-based "New Call" / log-call composer — lives inline inside its own
 * tab instead of opening a modal. Same fields as the old
 * LogCommunicationDialog.
 */
export function InlineLogCallForm({
  entityType,
  entityId,
  onLogged,
}: {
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
      onLogged();
    } catch (e: any) {
      toast({ title: 'Failed to log call', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Log a call</h3>
        <p className="text-xs text-muted-foreground">
          Record a call you already had with this {entityType} — it'll show up in the timeline.
        </p>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
            <Label htmlFor="call-duration">Duration (sec)</Label>
            <Input
              id="call-duration"
              type="number"
              min={0}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="120"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="call-notes">Notes</Label>
          <Textarea
            id="call-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="What was discussed…"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
        <Button variant="outline" onClick={reset} disabled={saving}>Clear</Button>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? 'Logging…' : 'Log call'}
        </Button>
      </div>
    </div>
  );
}