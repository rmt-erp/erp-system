"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";
import { notificationsApi } from "@/lib/api/notificationsApi";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TYPE_DOT,
  categoryForType,
  type NotificationCategoryKey,
} from "@/lib/notifications/categories";
import { myTasksApi, type MyTask } from "@/lib/api/myTaskApi";
import type { BookingTaskStatus } from "@/lib/api/bookingApi";
import { communicationTaskHref } from "@/lib/task-sections";
import { useAuthStore } from "@/store/auth.store";
import { useDesktopNotifications } from "@/hooks/use-desktop-notifications";

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

const TASK_STATUS_LABEL: Record<BookingTaskStatus, string> = {
  todo: "To do",
  in_progress: "On going",
  confirmed: "Confirmed",
  waitlisted: "Waitlisted",
  not_confirmed: "Not able to confirm",
  done: "Resolved",
  cancelled: "Cancelled",
};

/** When something last happened on a thread — its newest line, else when the task was raised. */
const threadActivityAt = (t: MyTask) => t.lastActivity?.at ?? t.createdAt;

/** A resolved thread no longer counts as unread (same rule as the My Tasks navbar badge). */
const isUnreadThread = (t: MyTask) => t.unseen && t.status !== "done";

/**
 * Header bell — backed by GET /notifications instead of MOCK_NOTIFICATIONS.
 * Fed by the Phase 3 schedulers (lead follow-up, quotation expiry, document
 * expiry), the "lead assigned" / "quotation viewed" event hooks, itinerary
 * Verify & Lock requests/decisions, and itinerary/booking comment threads —
 * see NotificationService#notifyUser call sites.
 *
 * Pulls a slightly larger page (30) than it displays so the category pills
 * below have something to filter — the underlying list is still "recent
 * first," just grouped. Counts on each pill are scoped to this same page,
 * not the user's entire history (that's what the "View all" page's
 * pagination is for).
 *
 * The "Communication" pill is different: it lists every booking Communication
 * thread the signed-in user is on (GET /my-tasks — created by them, assigned
 * to them, or shared with their whole department), newest activity first.
 * Clicking one opens that thread on the booking's Communication tab.
 */
export function HeaderNotifications() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [category, setCategory] = useState<NotificationCategoryKey | "communication">("all");
  const [open, setOpen] = useState(false);
  // Subscribing to `user` re-renders once permissions load (hasPermission alone never changes identity).
  const authUser = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewCommunication = !!authUser && hasPermission("bookings.view");
  const qc = useQueryClient();
  // Watches the feed and raises browser / operating-system pop-ups for new items.
  const desktop = useDesktopNotifications();

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications", "bell"],
    queryFn: () => notificationsApi.list(30),
    enabled: mounted,
    refetchInterval: 60_000,
  });

  const { data: unreadCount = 0 } = useQuery({
    queryKey: ["notifications-unread-count"],
    queryFn: () => notificationsApi.unreadCount(),
    enabled: mounted,
    refetchInterval: 60_000,
  });

  // Same query as the My Tasks page. Only loaded while the menu is open, and refreshed each time it opens.
  const {
    data: threads = [],
    isLoading: threadsLoading,
    isError: threadsError,
  } = useQuery({
    queryKey: ["my-tasks", "list"],
    queryFn: () => myTasksApi.list(),
    enabled: mounted && open && canViewCommunication,
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const sortedThreads = [...threads].sort((a, b) => threadActivityAt(b).localeCompare(threadActivityAt(a)));
  const unreadThreads = threads.filter(isUnreadThread).length;
  const showCommunication = category === "communication";

  const refetch = () => {
    qc.invalidateQueries({ queryKey: ["notifications"] });
    qc.invalidateQueries({ queryKey: ["notifications-unread-count"] });
  };

  const handleOpenNotification = async (id: string) => {
    try {
      await notificationsApi.markRead(id);
      refetch();
    } catch {
      // Best-effort — a failed read-receipt shouldn't block navigation.
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      refetch();
    } catch {
      // no-op
    }
  };

  const visible =
    category === "all" ? notifications : notifications.filter((n) => categoryForType(n.type) === category);

  if (!mounted)
    return (
      <div className="h-10 w-10 rounded-md bg-sidebar-accent/30 animate-pulse" />
    );
  return (
    <DropdownMenu onOpenChange={(next) => { setOpen(next); if (next) { setCategory("all"); refetch(); } }}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-10 w-10 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/60"
        >
          <Bell className="size-6" />
          {unreadCount > 0 && (
            <Badge className="absolute -top-0.5 -right-1 h-5 min-w-5 px-1 flex items-center justify-center text-[11px] font-semibold leading-none bg-primary border-0">
              {unreadCount > 9 ? "9+" : unreadCount}
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-96">
        <div className="flex items-center justify-between px-2">
          <DropdownMenuLabel className="text-xs font-semibold p-0">
            Notifications
          </DropdownMenuLabel>
          {unreadCount > 0 && !showCommunication && (
            <button
              onClick={handleMarkAllRead}
              className="text-[11px] text-primary hover:underline"
            >
              Mark all read
            </button>
          )}
        </div>

        {desktop.permission === "default" && (
          <button
            type="button"
            onClick={desktop.enable}
            className="mx-2 mt-2 block w-[calc(100%-1rem)] rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-left text-[11px] font-medium text-primary hover:bg-primary/10"
          >
            Turn on desktop notifications
          </button>
        )}
        {(desktop.permission === "denied" || desktop.permission === "insecure") && (
          <p className="px-2 pt-2 text-[11px] text-muted-foreground">
            {desktop.permission === "denied"
              ? "Desktop notifications are blocked. Allow them in your browser's site settings."
              : "Desktop notifications need a secure (https) address."}
          </p>
        )}

        {/* Category pills — grouping recent/approved/pending-style events so
            requests, comments, and system alerts don't get lost in one long
            feed. "All" always shows everything in original recent-first order. */}
        <div className="flex gap-1 px-2 pt-2 pb-1 flex-wrap">
          {[{ key: "all" as const, label: "All" }, ...NOTIFICATION_CATEGORIES].map((c) => {
            const count =
              c.key === "all"
                ? notifications.length
                : notifications.filter((n) => categoryForType(n.type) === c.key).length;
            return (
              <button
                key={c.key}
                onClick={() => setCategory(c.key)}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors",
                  category === c.key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                )}
              >
                {c.label}
                {count > 0 && <span className="ml-1 opacity-70">{count}</span>}
              </button>
            );
          })}
          {canViewCommunication && (
            <button
              onClick={() => setCategory("communication")}
              className={cn(
                "px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors",
                showCommunication ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              )}
            >
              Communication
              {threads.length > 0 && <span className="ml-1 opacity-70">{threads.length}</span>}
              {unreadThreads > 0 && (
                <span
                  className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-red-500 align-middle"
                  aria-label={`${unreadThreads} unread`}
                />
              )}
            </button>
          )}
        </div>
        <DropdownMenuSeparator />

        <div className="max-h-96 overflow-y-auto">
          {showCommunication && sortedThreads.length === 0 && (
            <div className="px-2 py-6 text-center text-xs text-muted-foreground">
              {threadsLoading ? "Loading…" : threadsError ? "Could not load communication." : "No communication yet."}
            </div>
          )}

          {showCommunication &&
            sortedThreads.map((t) => {
              const unread = isUnreadThread(t);
              const last = t.lastActivity;
              const who = last
                ? last.kind === "system"
                  ? ""
                  : `${last.byMe ? "You" : last.authorName ?? "Someone"}: `
                : "";
              const preview = last ? `${who}${last.message}` : t.description;
              return (
                <DropdownMenuItem key={t.id} asChild className="cursor-pointer">
                  <Link href={communicationTaskHref(t.bookingId, t.id)} className="flex items-start gap-2.5 py-2.5">
                    <span
                      className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", unread ? "bg-red-500" : "bg-slate-300")}
                    />
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-xs truncate", unread ? "font-semibold" : "font-medium")}>
                        {[t.bookingNumber, t.customerName].filter(Boolean).join(" · ") || "Booking"}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">{t.title}</p>
                      {preview && (
                        <p className={cn("text-[11px] truncate", unread ? "text-foreground" : "text-muted-foreground")}>
                          {preview}
                        </p>
                      )}
                      <p className="text-[11px] text-muted-foreground">
                        {timeAgo(threadActivityAt(t))} · {TASK_STATUS_LABEL[t.status] ?? t.status}
                      </p>
                    </div>
                  </Link>
                </DropdownMenuItem>
              );
            })}

          {!showCommunication && visible.length === 0 && (
            <div className="px-2 py-6 text-center text-xs text-muted-foreground">
              You're all caught up.
            </div>
          )}

          {!showCommunication && visible.map((n) => (
            <DropdownMenuItem key={n.id} asChild className="cursor-pointer">
              <Link
                href={n.link ?? "#"}
                onClick={() => handleOpenNotification(n.id)}
                className="flex items-start gap-2.5 py-2.5"
              >
                <span
                  className={cn(
                    "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                    NOTIFICATION_TYPE_DOT[n.type] ?? "bg-slate-400",
                    n.isRead && "opacity-40"
                  )}
                />
                <div className="min-w-0">
                  <p className={cn("text-xs", n.isRead ? "font-normal text-muted-foreground" : "font-medium")}>
                    {n.title}
                  </p>
                  {n.message && (
                    <p className="text-[11px] text-muted-foreground truncate">{n.message}</p>
                  )}
                  <p className="text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
                </div>
              </Link>
            </DropdownMenuItem>
          ))}
        </div>

        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer justify-center">
          <Link
            href={showCommunication ? "/my-tasks" : "/notifications"}
            className="text-xs font-medium text-primary py-1.5"
          >
            {showCommunication ? "Open My Tasks" : "View all notifications"}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}