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

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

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
 */
export function HeaderNotifications() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [category, setCategory] = useState<NotificationCategoryKey>("all");
  const qc = useQueryClient();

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
      <div className="h-8 w-8 rounded-md bg-sidebar-accent/30 animate-pulse" />
    );
  return (
    <DropdownMenu onOpenChange={(open) => { if (open) { setCategory("all"); refetch(); } }}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-8 w-8 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/60"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <Badge className="absolute -top-0.5 -right-0.5 h-4 w-4 p-0 flex items-center justify-center text-[9px] bg-primary border-0">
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
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllRead}
              className="text-[11px] text-primary hover:underline"
            >
              Mark all read
            </button>
          )}
        </div>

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
        </div>
        <DropdownMenuSeparator />

        <div className="max-h-96 overflow-y-auto">
          {visible.length === 0 && (
            <div className="px-2 py-6 text-center text-xs text-muted-foreground">
              You're all caught up.
            </div>
          )}

          {visible.map((n) => (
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
          <Link href="/notifications" className="text-xs font-medium text-primary py-1.5">
            View all notifications
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}