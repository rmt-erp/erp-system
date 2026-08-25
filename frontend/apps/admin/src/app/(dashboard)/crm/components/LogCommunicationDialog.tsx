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
 * Logs a call or email against a customer or lead via the (previously wired
 * but never called from the UI) /crm/communications/log-call and /log-email
 * endpoints. Opens pre-set to whichever channel the trigger button used.
 */
export function LogCommunicationDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  channel,
  onLogged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: TimelineEntityType;
  entityId: string;
  channel: 'call' | 'email';
  onLogged: () => void;
}) {
  const { toast } = useToast();
  const [duration, setDuration] = useState('');
  const [outcome, setOutcome] = useState(CALL_OUTCOMES[0]);
  const [notes, setNotes] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setDuration('');
    setOutcome(CALL_OUTCOMES[0]);
    setNotes('');
    setSubject('');
    setMessage('');
  };

  const idField = entityType === 'customer' ? { customerId: entityId } : { leadId: entityId };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (channel === 'call') {
        await communicationsApi.logCall({
          ...idField,
          duration: duration ? Number(duration) : 0,
          outcome,
          notes: notes.trim() || undefined,
        });
        toast({ title: 'Call logged' });
      } else {
        if (!subject.trim() || !message.trim()) {
          toast({ title: 'Subject and message are required', variant: 'destructive' });
          setSaving(false);
          return;
        }
        await communicationsApi.logEmail({
          ...idField,
          subject: subject.trim(),
          message: message.trim(),
        });
        toast({ title: 'Email logged' });
      }
      reset();
      onOpenChange(false);
      onLogged();
    } catch (e: any) {
      toast({ title: `Failed to log ${channel}`, description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{channel === 'call' ? 'Log a call' : 'Log an email'}</DialogTitle>
          <DialogDescription>
            Record a {channel} you already had with this {entityType} — it'll show up in the timeline.
          </DialogDescription>
        </DialogHeader>

        {channel === 'call' ? (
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
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="email-subject">Subject *</Label>
              <Input id="email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Re: Your travel quote" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email-message">Message *</Label>
              <Textarea id="email-message" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Summary of what was sent…" />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Logging…' : `Log ${channel}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}