'use client';

import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Send, CheckCircle2, RotateCcw } from 'lucide-react';
import {
  Popover, PopoverContent, PopoverTrigger,
} from '@/components/ui/popover';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import {
  itineraryCommentApi, findThreadForTarget,
  type ItineraryCommentTarget, type ItineraryComment,
} from '@/lib/api/itineraryCommentApi';

// ── Shared helpers (mirrors BookingCommentsPanel.tsx's timeAgo/initials so
// every comment surface in the app reads the same way) ─────────────────────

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

function initials(name: string) {
  return (
    name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?'
  );
}

// ── CommentIcon ──────────────────────────────────────────────────────────────
// The little bubble that sits on the day accordion header and on each
// costing row. Red dot = at least one unresolved issue on this thread;
// green dot = a thread exists and every issue on it is resolved; no dot =
// no thread yet (nothing has been raised here).

function CommentIcon({ status, count }: { status: ItineraryComment['status'] | 'none'; count: number }) {
  const dotColor = status === 'open' ? '#DC2626' : status === 'resolved' ? '#16A34A' : null;
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <MessageCircle
        size={16}
        style={{ color: status === 'none' ? '#94A3B8' : '#475569' }}
      />
      {dotColor && (
        <span
          style={{
            position: 'absolute', top: -2, right: -2,
            width: 8, height: 8, borderRadius: '50%',
            background: dotColor, border: '1.5px solid #fff',
          }}
        />
      )}
      {count > 0 && (
        <span
          style={{
            position: 'absolute', top: -6, right: -10,
            fontSize: 9, fontWeight: 700, color: '#64748B',
            minWidth: 12,
          }}
        >
          {count > 9 ? '9+' : count}
        </span>
      )}
    </span>
  );
}

// ── CommentPopover ───────────────────────────────────────────────────────────
//
// Drop this next to a day header or a costing row. It owns its own fetch of
// the itinerary's full comment list (cheap — one small table, cached by
// react-query per itineraryId) and finds its own thread out of that list,
// so multiple instances on one page share a single network request instead
// of each firing its own.
//
// Usage:
//   <CommentPopover itineraryId={id} target={{ targetType: 'day', dayNumber: 3 }} />
//   <CommentPopover itineraryId={id} target={{ targetType: 'costing_item', itemType: 'hotel', itemKey, itemLabel }} />

export function CommentPopover({
  itineraryId,
  target,
  disabled,
  renderTrigger,
  side,
  align = 'start',
}: {
  itineraryId: string;
  target: ItineraryCommentTarget;
  /** Set true to still show the icon/history but hide the composer + resolve/reopen actions (read-only view). */
  disabled?: boolean;
  /**
   * Replaces the default comment-bubble icon with your own trigger (e.g. a row
   * in a list of unresolved threads). Must return ONE element that can take a
   * ref and an onClick (a <button> is ideal) — the popover opens when it's
   * clicked. Receives this thread's live status and message count.
   */
  renderTrigger?: (info: { status: ItineraryComment['status'] | 'none'; count: number; open: boolean }) => ReactNode;
  /** Which side of the trigger the popover opens on (default: Radix's own choice, flipping if there's no room). */
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
}) {
  const { toast } = useToast();
  const { user, hasPermission } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // A multi-package booking preview (see combineItinerariesForBooking)
  // synthesizes a comma-joined `id` out of every source itinerary's real
  // UUID, purely so an incidental `itinerary.id` read elsewhere renders
  // something rather than undefined — it was never meant to be sent to the
  // backend as an actual itinerary id. PricingSheet's comment icons read
  // straight off `itinerary.id` though, so on a combined booking's Costing
  // Sheet this component would otherwise fire `/itineraries/<a,b,c>/comments`
  // and fail UUID validation. Comments only ever belong to ONE real
  // itinerary, so there's no single thread to show here anyway — treat
  // this the same as having no itineraryId at all rather than erroring.
  const isSingleItineraryId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itineraryId);

  const queryKey = ['itinerary-comments', itineraryId];

  const { data: comments = [] } = useQuery({
    queryKey,
    queryFn: () => itineraryCommentApi.list(itineraryId),
    enabled: !!itineraryId && isSingleItineraryId,
  });

  const thread = findThreadForTarget(comments, target);
  const status: ItineraryComment['status'] | 'none' = thread?.status ?? 'none';
  const openCount = thread?.status === 'open' ? 1 : 0;
  const canAct = !disabled && isSingleItineraryId && hasPermission('itinerary.edit');

  const invalidate = () => qc.invalidateQueries({ queryKey });

  const handlePost = async () => {
    if (!message.trim()) return;
    setBusy(true);
    try {
      await itineraryCommentApi.addComment(itineraryId, target, message.trim());
      setMessage('');
      invalidate();
    } catch (e: any) {
      toast({ title: 'Failed to post comment', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async () => {
    if (!thread) return;
    setBusy(true);
    try {
      await itineraryCommentApi.resolve(itineraryId, thread.id);
      invalidate();
      toast({ title: 'Marked as resolved' });
    } catch (e: any) {
      toast({ title: 'Failed to resolve', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    if (!thread) return;
    setBusy(true);
    try {
      await itineraryCommentApi.reopen(itineraryId, thread.id);
      invalidate();
    } catch (e: any) {
      toast({ title: 'Failed to reopen', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const label = target.targetType === 'day' ? `Day ${target.dayNumber}` : (target.itemLabel || thread?.itemLabel);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {renderTrigger ? (
          renderTrigger({ status, count: thread?.messages?.length ?? 0, open })
        ) : (
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            title={status === 'open' ? 'Unresolved comments' : status === 'resolved' ? 'Comments resolved' : 'Add a comment'}
            style={{
              background: 'transparent', border: 'none', padding: 4, cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', borderRadius: 6,
            }}
          >
            <CommentIcon status={status} count={thread?.messages?.length ?? 0} />
          </button>
        )}
      </PopoverTrigger>

      <PopoverContent
        side={side}
        align={align}
        onClick={(e) => e.stopPropagation()}
        style={{ width: 340, padding: 0, maxHeight: 420, display: 'flex', flexDirection: 'column' }}
      >
        {/* Header */}
        <div style={{ padding: '12px 14px', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: 8 }}>
          <MessageCircle size={14} style={{ color: '#64748B' }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: '#1E293B' }}>
            {label ? `Comments — ${label}` : 'Comments'}
          </span>
          <span
            style={{
              marginLeft: 'auto', fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999,
              background: status === 'open' ? '#FEF2F2' : status === 'resolved' ? '#F0FDF4' : '#F1F5F9',
              color: status === 'open' ? '#DC2626' : status === 'resolved' ? '#16A34A' : '#64748B',
            }}
          >
            {status === 'open' ? 'Unresolved' : status === 'resolved' ? 'Resolved' : 'No issues'}
          </span>
        </div>

        {/* History */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 240 }}>
          {(!thread || thread.messages.length === 0) && (
            <p style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', padding: '16px 0' }}>
              No comments yet.
            </p>
          )}
          {thread?.messages.map((m) => {
            const isSystem = m.type === 'resolved' || m.type === 'reopened';
            if (isSystem) {
              return (
                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: m.type === 'resolved' ? '#16A34A' : '#B45309' }}>
                  {m.type === 'resolved' ? <CheckCircle2 size={12} /> : <RotateCcw size={12} />}
                  <span style={{ fontWeight: 600 }}>{m.authorName || 'Someone'}</span>
                  <span>{m.text}</span>
                  <span style={{ marginLeft: 'auto', color: '#CBD5E1' }}>{timeAgo(m.createdAt)}</span>
                </div>
              );
            }
            return (
              <div key={m.id} style={{ display: 'flex', gap: 8 }}>
                <div style={{
                  width: 22, height: 22, borderRadius: '50%', background: '#EFF6FF', color: '#2563EB',
                  fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>
                  {initials(m.authorName || '?')}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: '#1E293B' }}>{m.authorName || 'Someone'}</span>
                    <span style={{ fontSize: 10, color: '#94A3B8' }}>{timeAgo(m.createdAt)}</span>
                  </div>
                  <p style={{ fontSize: 12.5, color: '#334155', margin: '2px 0 0', whiteSpace: 'pre-wrap' }}>{m.text}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Actions + composer */}
        {canAct && (
          <div style={{ borderTop: '1px solid #E2E8F0', padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {thread && (
              <button
                onClick={thread.status === 'open' ? handleResolve : handleReopen}
                disabled={busy}
                style={{
                  alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6,
                  fontSize: 11.5, fontWeight: 700, padding: '5px 10px', borderRadius: 8, border: 'none',
                  cursor: busy ? 'not-allowed' : 'pointer',
                  background: thread.status === 'open' ? '#F0FDF4' : '#FFFBEB',
                  color: thread.status === 'open' ? '#16A34A' : '#B45309',
                }}
              >
                {thread.status === 'open' ? <CheckCircle2 size={13} /> : <RotateCcw size={13} />}
                {thread.status === 'open' ? 'Mark resolved' : 'Reopen issue'}
              </button>
            )}
            <div style={{ display: 'flex', gap: 6 }}>
              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Add a comment…"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handlePost();
                  }
                }}
                style={{
                  flex: 1, resize: 'none', fontSize: 12.5, border: '1px solid #E2E8F0',
                  borderRadius: 8, padding: '6px 8px', outline: 'none',
                }}
              />
              <button
                onClick={handlePost}
                disabled={busy || !message.trim()}
                title="Post comment"
                style={{
                  alignSelf: 'flex-end', width: 30, height: 30, borderRadius: 8, border: 'none',
                  background: '#2563EB', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: busy || !message.trim() ? 'not-allowed' : 'pointer', opacity: busy || !message.trim() ? 0.5 : 1,
                  flexShrink: 0,
                }}
              >
                <Send size={13} />
              </button>
            </div>
          </div>
        )}

        {!canAct && !isSingleItineraryId && (
          <div style={{ borderTop: '1px solid #E2E8F0', padding: '10px 14px', fontSize: 11, color: '#94A3B8', textAlign: 'center' }}>
            Comments aren't available on a combined multi-package preview — open the individual package's itinerary to comment.
          </div>
        )}

        {!canAct && isSingleItineraryId && !user && (
          <div style={{ borderTop: '1px solid #E2E8F0', padding: '10px 14px', fontSize: 11, color: '#94A3B8', textAlign: 'center' }}>
            Sign in to comment.
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}