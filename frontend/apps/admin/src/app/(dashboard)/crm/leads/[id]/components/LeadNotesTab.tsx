'use client';

import { useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { leadsApi } from '@/lib/api/leadsApi';
import { Lead } from '../../../../../types/lead';

export function LeadNotesTab({ lead, onChanged }: { lead: Lead; onChanged: (lead: Lead) => void }) {
  const { toast } = useToast();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!note.trim()) return;
    setSaving(true);
    try {
      const combined = lead.notes ? `${lead.notes}\n\n${note.trim()}` : note.trim();
      const updated = await leadsApi.update(lead.id, { notes: combined });
      onChanged(updated);
      setNote('');
      toast({ title: 'Note added' });
    } catch (e: any) {
      toast({ title: 'Failed to add note', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
      <p className="text-sm font-semibold text-foreground">Notes</p>

      {lead.notes ? (
        <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm whitespace-pre-wrap text-foreground">
          {lead.notes}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No notes yet.</p>
      )}

      <div className="flex items-start gap-2 pt-1">
        <Textarea
          rows={3}
          placeholder="Log a call outcome or a general note…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="text-sm"
        />
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={handleSave} disabled={saving || !note.trim()}>
          <PhoneCall className="mr-1.5 h-3.5 w-3.5" />
          {saving ? 'Saving…' : 'Add note'}
        </Button>
      </div>
    </div>
  );
}