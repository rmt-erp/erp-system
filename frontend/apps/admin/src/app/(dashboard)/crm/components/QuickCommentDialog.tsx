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
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { activitiesApi } from '@/lib/api/activitiesApi';
import { ActivityType } from '../../../types/crm-activity';
import type { TimelineEntityType } from './TaskFormDialog';

/**
 * Quick "Add comment" dialog for row-level actions (e.g. the Leads table's
 * "⋯" menu) where opening the full record just to post a comment would be
 * overkill. Posts the same Activity(type=NOTE) record that LeadDiscussionTab
 * reads, so the comment shows up in that lead's Discussion tab immediately.
 */
export function QuickCommentDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  entityLabel,
  onPosted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: TimelineEntityType;
  entityId: string;
  /** Display name shown in the dialog subtitle, e.g. the lead's full name. */
  entityLabel?: string;
  onPosted?: () => void;
}) {
  const { toast } = useToast();
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const fieldName = entityType === 'customer' ? 'customerId' : entityType === 'agent' ? 'agentId' : 'leadId';

  const handleSave = async () => {
    if (!comment.trim()) return;
    setSaving(true);
    try {
      await activitiesApi.create({
        [fieldName]: entityId,
        activityType: ActivityType.NOTE,
        subject: comment.trim().slice(0, 80),
        description: comment.trim(),
      } as any);
      toast({ title: 'Comment posted' });
      setComment('');
      onPosted?.();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: 'Failed to post comment', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add comment</DialogTitle>
          <DialogDescription>
            {entityLabel ? `Post a comment on ${entityLabel}'s discussion.` : 'Post a comment to the discussion.'}
          </DialogDescription>
        </DialogHeader>

        <Textarea
          rows={4}
          placeholder="Write a comment for the team…"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="text-sm"
        />

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || !comment.trim()}>
            {saving ? 'Posting…' : 'Post comment'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}