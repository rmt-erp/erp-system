'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, CheckCircle2, RotateCcw, AtSign } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { notificationsApi, type AppNotification, type AdminAppNotification } from '@/lib/api/notificationsApi';
import { categoryForType, isTaskNotificationType } from '@/lib/notifications/categories';

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function CommentTypeIcon({ type }: { type: string }) {
  if (type === 'itinerary_comment_mentioned') return <AtSign className="h-3.5 w-3.5 text-violet-500" />;
  if (type === 'itinerary_comment_resolved') return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />;
  if (type === 'itinerary_comment_reopened') return <RotateCcw className="h-3.5 w-3.5 text-amber-500" />;
  return <MessageCircle className="h-3.5 w-3.5 text-sky-500" />;
}

/**
 * Dashboard "Recent Comments" widget — surfaces comment/mention activity
 * (itinerary_comment_commented / _resolved / _reopened / _mentioned, and
 * booking_comment_commented — see ItineraryCommentService#notifyThreadEvent
 * and lib/notifications/categories.ts) right on the dashboard, the same way
 * ItineraryRequestsWidget surfaces Verify & Lock requests, instead of
 * requiring everyone to open the header bell to notice a new comment.
 *
 * Feed source depends on role:
 *  - Super Admin / Admin: the office-wide feed (GET /notifications/admin/all
 *    — every user's notifications, see NotificationsController#listAllForAdmin).
 *    Comment notifications are only ever sent to the itinerary's owner and
 *    whoever has posted in that specific thread (see
 *    ItineraryCommentService#notifyThreadEvent) — an admin isn't
 *    automatically a participant on every itinerary, so reading their own
 *    personal feed here only ever showed comments on threads THEY happened
 *    to touch, which in practice looked like "only my own comments show
 *    up." The admin-wide feed fixes that: every user's comment activity is
 *    visible here regardless of whether the admin personally participated.
 *  - Everyone else: their own personal feed (GET /notifications), same as
 *    the header bell — unchanged.
 *
 * Either way this is filtered down to the "comments" category client-side
 * via the shared categoryForType(), so this list, the bell, and the
 * /notifications page can never drift out of sync on what counts as a
 * "comment" notification.
 */
export function RecentCommentsWidget() {
  const qc = useQueryClient();
  const { user, isSuperAdmin, hasRole, hasHydrated } = useAuth();

  // Hydration guard. The server can never know the viewer's role, and the
  // shared TanStack Query cache can already hold (or be mid-fetch for) this
  // exact query by the time this component hydrates — e.g. dashboard/page.tsx
  // runs the same ['notifications', ...] query, and the auth store's
  // rehydrate() can flip `hasHydrated` before this Suspense boundary
  // hydrates. Reading either of those on the first client render made it
  // disagree with the server HTML (server: "no comments" empty state,
  // client: loading skeleton). `mounted` is always false for the server
  // render AND the client's hydration render, and only flips after the
  // first commit, so both sides render the identical skeleton first.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const ready = mounted && hasHydrated;

  const isAdminRole = ready && (isSuperAdmin || hasRole('admin'));

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: isAdminRole ? ['notifications', 'admin-all'] : ['notifications', 'bell'],
    queryFn: (): Promise<(AppNotification | AdminAppNotification)[]> =>
      isAdminRole ? notificationsApi.listAllForAdmin(30) : notificationsApi.list(30),
    enabled: ready,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  // Until `ready`, always show the skeleton — never the empty state or any
  // cached rows — so the first client render matches the server HTML.
  const showSkeleton = !ready || isLoading;

  const comments = ready
    ? notifications
        // Task notifications have their own widget (TaskUpdatesWidget) — don't show them twice.
        .filter((n) => categoryForType(n.type) === 'comments' && !isTaskNotificationType(n.type))
        .slice(0, 6)
    : [];

  const unreadCount = comments.filter((n) => !n.isRead).length;

  const handleOpen = async (n: AppNotification | AdminAppNotification) => {
    // Admin-wide items belong to whoever they were sent to. The backend
    // scopes markRead to (id, current user's id) anyway, so only bother
    // calling it when it's actually the viewer's own notification —
    // otherwise it's a guaranteed no-op.
    if (!user || n.userId !== user.id) return;
    try {
      await notificationsApi.markRead(n.id);
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    } catch {
      // Best-effort — a failed read-receipt shouldn't block navigation.
    }
  };

  return (
    <div className="card-enter overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <div className="flex items-center justify-between border-b border-border/70 bg-muted/20 px-5 py-4">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">
            {isAdminRole ? 'Recent Comments — Team-wide' : 'Recent Comments'}
          </h2>
          {unreadCount > 0 && (
            <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
              {unreadCount} new
            </span>
          )}
        </div>
        <Link
          href="/notifications"
          className="flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
        >
          View all
        </Link>
      </div>

      <div className="p-5">
        {showSkeleton ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 w-full animate-pulse rounded-xl bg-muted/60" />
            ))}
          </div>
        ) : comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
            <MessageCircle className="h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {isAdminRole ? 'No comment activity across the team yet.' : 'No comment activity yet.'}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {comments.map((n) => {
              const recipientName = isAdminRole ? (n as AdminAppNotification).recipientName : null;
              return (
                <Link
                  key={n.id}
                  href={n.link ?? '#'}
                  onClick={() => handleOpen(n)}
                  className="flex items-start gap-3 rounded-xl border border-transparent px-3 py-2.5 transition-colors hover:border-border hover:bg-muted/40"
                >
                  <span className="mt-0.5 shrink-0">
                    <CommentTypeIcon type={n.type} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={n.isRead ? 'truncate text-sm text-muted-foreground' : 'truncate text-sm font-semibold text-foreground'}>
                      {n.title}
                    </p>
                    {recipientName && (
                      <p className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground/80">
                        For {recipientName}
                      </p>
                    )}
                    {n.message && (
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{n.message}</p>
                    )}
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
                  </div>
                  {!n.isRead && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}