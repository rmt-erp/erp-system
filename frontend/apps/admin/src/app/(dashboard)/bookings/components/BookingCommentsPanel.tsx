'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import { bookingApi } from '@/lib/api/bookingApi';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';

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
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'
  );
}

/**
 * Discussion / comment history for a single booking — shown as its own tab
 * on the booking detail page (reached by clicking a row in the Department
 * Dashboard). Every comment ever posted stays visible (append-only feed);
 * only the original author can remove their own comment. Backed by
 * GET/POST/DELETE /bookings/:id/comments (BookingCommentService).
 */
export function BookingCommentsPanel({ bookingId }: { bookingId: string }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [message, setMessage] = useState('');
  const [posting, setPosting] = useState(false);

  const queryKey = ['booking-comments', bookingId];

  const { data: comments = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => bookingApi.listComments(bookingId),
    enabled: !!bookingId,
  });

  const handlePost = async () => {
    if (!message.trim()) return;
    setPosting(true);
    try {
      await bookingApi.createComment(bookingId, message.trim());
      setMessage('');
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast({ title: 'Failed to post comment', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await bookingApi.removeComment(bookingId, id);
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast({ title: 'Failed to remove comment', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    }
  };

  const myName = user ? `${(user as any).firstName ?? ''} ${(user as any).lastName ?? ''}`.trim() : '';

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-slate-400" />
        <p className="text-sm font-semibold text-slate-800">Comments</p>
        {comments.length > 0 && (
          <span className="ml-auto text-[11px] text-slate-400">{comments.length} comment{comments.length === 1 ? '' : 's'}</span>
        )}
      </div>

      {/* Composer */}
      <div className="flex items-start gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-blue-600">
          {myName ? initials(myName) : 'Me'}
        </div>
        <div className="flex-1 space-y-2">
          <textarea
            rows={2}
            placeholder="Write a comment about this booking…"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-300"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handlePost();
              }
            }}
          />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">Cmd/Ctrl + Enter to post</span>
            <button
              onClick={handlePost}
              disabled={posting || !message.trim()}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {posting ? 'Posting…' : 'Comment'}
            </button>
          </div>
        </div>
      </div>

      {/* Feed */}
      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      )}

      {!isLoading && comments.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
          <MessageSquare className="h-7 w-7 text-slate-200" />
          <p className="mt-2 text-sm font-medium text-slate-600">No comments yet</p>
          <p className="mt-1 text-xs text-slate-400">Be the first to leave a note on this booking.</p>
        </div>
      )}

      {!isLoading && comments.length > 0 && (
        <div className="space-y-3">
          {comments.map((c) => {
            const author = c.authorName || c.authorEmail || 'Someone';
            const isMine = !!user && !!c.authorId && c.authorId === (user as any).id;
            return (
              <div key={c.id} className="flex items-start gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-500">
                  {initials(author)}
                </div>
                <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">{author}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-400">{timeAgo(c.createdAt)}</span>
                      {isMine && (
                        <button
                          onClick={() => handleDelete(c.id)}
                          className="text-slate-300 transition-colors hover:text-rose-500"
                          title="Delete comment"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{c.message}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}