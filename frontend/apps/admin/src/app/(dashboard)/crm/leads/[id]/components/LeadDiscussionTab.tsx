'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { activitiesApi } from '@/lib/api/activitiesApi';
import { ActivityType, Activity } from '../../../../../types/crm-activity';
import type { AppUser } from '@/lib/api/leadsApi';

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function userName(userId: string | null, users: AppUser[]) {
  if (!userId) return 'Someone';
  const u = users.find((x) => x.id === userId);
  return u ? `${u.firstName} ${u.lastName}` : 'Someone';
}

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

/**
 * Threaded discussion / comments feed for a lead — Zoho-style "Discussion"
 * tab. Distinct from LeadNotesTab (a single growing text blob on the lead
 * record itself): each comment here is its own Activity row
 * (activityType: NOTE, scoped to leadId), so comments have individual
 * authors, timestamps, and can be deleted independently. Reuses the same
 * /crm/activities endpoints the Timeline tab already talks to — no new
 * backend work required.
 */
export function LeadDiscussionTab({ leadId, users }: { leadId: string; users: AppUser[] }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [comment, setComment] = useState('');
  const [posting, setPosting] = useState(false);

  const queryKey = ['lead-discussion', leadId];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () =>
      activitiesApi.list({ leadId, activityType: ActivityType.NOTE, limit: 100 } as any),
    enabled: !!leadId,
  });

  const comments = (data?.data ?? []).slice().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const handlePost = async () => {
    if (!comment.trim()) return;
    setPosting(true);
    try {
      await activitiesApi.create({
        leadId,
        activityType: ActivityType.NOTE,
        subject: comment.trim().slice(0, 80),
        description: comment.trim(),
      });
      setComment('');
      qc.invalidateQueries({ queryKey });
      toast({ title: 'Comment posted' });
    } catch (e: any) {
      toast({ title: 'Failed to post comment', description: e?.message, variant: 'destructive' });
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (activity: Activity) => {
    try {
      await activitiesApi.remove(activity.id);
      qc.invalidateQueries({ queryKey });
      toast({ title: 'Comment removed' });
    } catch (e: any) {
      toast({ title: 'Failed to remove comment', description: e?.message, variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-semibold text-foreground">Discussion</p>
      </div>

      {/* Composer */}
      <div className="flex items-start gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
          {user ? initials(`${(user as any).firstName ?? ''} ${(user as any).lastName ?? ''}`) || 'Me' : 'Me'}
        </div>
        <div className="flex-1 space-y-2">
          <Textarea
            rows={2}
            placeholder="Post a comment for the team…"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="text-sm"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handlePost();
              }
            }}
          />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">Cmd/Ctrl + Enter to post</span>
            <Button size="sm" onClick={handlePost} disabled={posting || !comment.trim()}>
              <Send className="mr-1.5 h-3.5 w-3.5" />
              {posting ? 'Posting…' : 'Comment'}
            </Button>
          </div>
        </div>
      </div>

      {/* Feed */}
      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      )}

      {!isLoading && comments.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-10 text-center">
          <MessageSquare className="h-7 w-7 text-muted-foreground/50" />
          <p className="mt-2 text-sm font-medium text-foreground">No comments yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Start the discussion about this lead.</p>
        </div>
      )}

      {!isLoading && comments.length > 0 && (
        <div className="space-y-3">
          {comments.map((c) => {
            const author = userName(c.createdBy, users);
            return (
              <div key={c.id} className="flex items-start gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-bold text-muted-foreground">
                  {initials(author) || '?'}
                </div>
                <div className="min-w-0 flex-1 rounded-xl border border-border/80 bg-muted/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{author}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground">{timeAgo(c.createdAt)}</span>
                      <button
                        onClick={() => handleDelete(c)}
                        className="text-muted-foreground/60 transition-colors hover:text-destructive"
                        title="Delete comment"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-sm whitespace-pre-wrap text-foreground">{c.description || c.subject}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}