'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, BadgeCheck, CalendarClock, CheckCircle2, ClipboardList, MessageCircle, RotateCcw, Truck } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { notificationsApi, type AppNotification } from '@/lib/api/notificationsApi';
import { isTaskNotificationType } from '@/lib/notifications/categories';

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function TaskTypeIcon({ type }: { type: string }) {
  switch (type) {
    case 'booking_task_hotel_final_due':
      return <CalendarClock className="h-3.5 w-3.5 text-amber-600" />;
    case 'booking_task_transport_allocation_reminder':
      return <Truck className="h-3.5 w-3.5 text-amber-600" />;
    case 'booking_task_status_changed':
      return <ArrowRightLeft className="h-3.5 w-3.5 text-orange-500" />;
    case 'booking_task_vendor_response':
      return <BadgeCheck className="h-3.5 w-3.5 text-orange-500" />;
    case 'booking_task_resolved':
    case 'booking_task_completed':
      return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />;
    case 'booking_task_reopened':
      return <RotateCcw className="h-3.5 w-3.5 text-amber-500" />;
    case 'booking_task_reply':
      return <MessageCircle className="h-3.5 w-3.5 text-sky-500" />;
    default:
      return <ClipboardList className="h-3.5 w-3.5 text-violet-500" />;
  }
}

/**
 * Dashboard "Task Updates" — the booking-task notifications that belong to the signed-in user:
 * a task assigned to them, replies, resolve / reopen, and — new — every status change on a task
 * they created or are assigned to (an Itinerary-table line going Pending → Confirmed, a
 * Department Dashboard row changing, the booking itself being confirmed …).
 *
 * Always the user's OWN feed (GET /notifications), also for Super Admin / Admin: the office-wide
 * admin feed deliberately leaves task notifications out (they are private to creator + assignees),
 * so an admin who created or was assigned a task would otherwise never see its updates here.
 *
 * Renders nothing until there is at least one task notification.
 */
export function TaskUpdatesWidget() {
  const qc = useQueryClient();
  const { hasHydrated } = useAuth();

  // `mounted` is false on the server AND on the client's hydration render, so both sides render the
  // same (empty) output first — same guard RecentCommentsWidget uses.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const ready = mounted && hasHydrated;

  const { data: notifications = [] } = useQuery({
    queryKey: ['notifications', 'task-updates'],
    queryFn: () => notificationsApi.list(40),
    enabled: ready,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const items = ready ? notifications.filter((n) => isTaskNotificationType(n.type)).slice(0, 6) : [];
  if (items.length === 0) return null;

  const unreadCount = items.filter((n) => !n.isRead).length;

  const handleOpen = async (n: AppNotification) => {
    if (n.isRead) return;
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
          <ClipboardList className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Task Updates</h2>
          {unreadCount > 0 && (
            <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">
              {unreadCount} new
            </span>
          )}
        </div>
        <Link
          href="/my-tasks"
          className="flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
        >
          My Tasks
        </Link>
      </div>

      <div className="space-y-1 p-5">
        {items.map((n) => (
          <Link
            key={n.id}
            href={n.link ?? '/my-tasks'}
            prefetch={false}
            onClick={() => handleOpen(n)}
            className="flex items-start gap-3 rounded-xl border border-transparent px-3 py-2.5 transition-colors hover:border-border hover:bg-muted/40"
          >
            <span className="mt-0.5 shrink-0">
              <TaskTypeIcon type={n.type} />
            </span>
            <div className="min-w-0 flex-1">
              <p className={n.isRead ? 'truncate text-sm text-muted-foreground' : 'truncate text-sm font-semibold text-foreground'}>
                {n.title}
              </p>
              {n.message && <p className="mt-0.5 truncate text-xs text-muted-foreground">{n.message}</p>}
              <p className="mt-0.5 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
            </div>
            {!n.isRead && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
          </Link>
        ))}
      </div>
    </div>
  );
}