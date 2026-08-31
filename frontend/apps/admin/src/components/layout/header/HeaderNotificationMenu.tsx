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

// Dot color per event type — same families as the CRM pipeline/badge
// colors elsewhere (amber for "needs attention soon", red for overdue,
// blue for informational).
const TYPE_DOT: Record<string, string> = {
  lead_followup_due: "bg-amber-500",
  lead_followup_overdue: "bg-red-500",
  quotation_expiring: "bg-amber-500",
  document_expiring: "bg-amber-500",
  lead_assigned: "bg-blue-500",
  quotation_viewed: "bg-emerald-500",
};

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
 * expiry) plus the "lead assigned" / "quotation viewed" event hooks — see
 * NotificationService#notifyUser call sites.
 */
export function HeaderNotifications() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const qc = useQueryClient();

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => notificationsApi.list(10),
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

  if (!mounted)
    return (
      <div className="h-8 w-8 rounded-md bg-sidebar-accent/30 animate-pulse" />
    );
  return (
    <DropdownMenu onOpenChange={(open) => open && refetch()}>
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

      <DropdownMenuContent align="end" className="w-80">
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
        <DropdownMenuSeparator />

        {notifications.length === 0 && (
          <div className="px-2 py-6 text-center text-xs text-muted-foreground">
            You're all caught up.
          </div>
        )}

        {notifications.map((n) => (
          <DropdownMenuItem key={n.id} asChild className="cursor-pointer">
            <Link
              href={n.link ?? "#"}
              onClick={() => handleOpenNotification(n.id)}
              className="flex items-start gap-2.5 py-2.5"
            >
              <span
                className={cn(
                  "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                  TYPE_DOT[n.type] ?? "bg-slate-400",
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}