"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { notificationsApi } from "@/lib/api/notificationsApi";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TYPE_DOT,
  categoryForType,
  type NotificationCategoryKey,
} from "@/lib/notifications/categories";

const PAGE_SIZE = 20;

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
 * Full notification history — the bell dropdown only shows the most recent
 * 30, this is the "everything, paginated" view it links out to. Same
 * category grouping (Requests / Comments / System) as the dropdown, backed
 * by the same shared config in lib/notifications/categories.ts so the two
 * surfaces never drift out of sync.
 */
export default function NotificationsPage() {
  const [category, setCategory] = useState<NotificationCategoryKey>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const qc = useQueryClient();

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ["notifications", "full", visibleCount],
    queryFn: () => notificationsApi.list(visibleCount, 0),
  });

  const { data: total = 0 } = useQuery({
    queryKey: ["notifications-total-count"],
    queryFn: () => notificationsApi.count(),
  });

  const refetch = () => {
    qc.invalidateQueries({ queryKey: ["notifications"] });
    qc.invalidateQueries({ queryKey: ["notifications-unread-count"] });
    qc.invalidateQueries({ queryKey: ["notifications-total-count"] });
  };

  const handleOpen = async (id: string) => {
    try {
      await notificationsApi.markRead(id);
      refetch();
    } catch {
      // best-effort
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

  const hasMore = notifications.length < total;

  return (
    <div className="min-h-full">
      <div className="border-b border-slate-200 bg-white">
        <div className="max-w-4xl mx-auto px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-slate-400" />
            <div>
              <h1 className="text-xl font-bold text-slate-900">Notifications</h1>
              {total > 0 && <p className="text-xs text-slate-400 mt-0.5">{total} total</p>}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={handleMarkAllRead} className="text-xs h-8">
            Mark all read
          </Button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-6 space-y-4">
        {/* Category filters */}
        <div className="flex gap-1.5 flex-wrap">
          {[{ key: "all" as const, label: "All" }, ...NOTIFICATION_CATEGORIES].map((c) => (
            <button
              key={c.key}
              onClick={() => setCategory(c.key)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors",
                category === c.key
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* List card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="py-16 flex items-center justify-center">
              <div className="space-y-3 text-center">
                <div className="w-8 h-8 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-400">Loading notifications…</p>
              </div>
            </div>
          ) : visible.length === 0 ? (
            <div className="py-20 text-center">
              <Inbox className="w-10 h-10 text-slate-200 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-500">You're all caught up</p>
              <p className="text-xs text-slate-400 mt-1">
                {category === "all" ? "No notifications yet." : "Nothing in this category yet."}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visible.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.link ?? "#"}
                    onClick={() => handleOpen(n.id)}
                    className="flex items-start gap-3 px-5 py-4 hover:bg-slate-50 transition-colors"
                  >
                    <span
                      className={cn(
                        "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                        NOTIFICATION_TYPE_DOT[n.type] ?? "bg-slate-400",
                        n.isRead && "opacity-40"
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-sm", n.isRead ? "font-normal text-slate-500" : "font-medium text-slate-900")}>
                        {n.title}
                      </p>
                      {n.message && (
                        <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{n.message}</p>
                      )}
                      <p className="text-[11px] text-slate-400 mt-1">{timeAgo(n.createdAt)}</p>
                    </div>
                    {!n.isRead && <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Pagination fetches more of the unfiltered feed, so "Load more" only
            makes sense on the All tab — a filtered tab would need its own
            counted pagination to avoid showing a wrong "more" state. */}
        {!isLoading && hasMore && category === "all" && (
          <div className="flex justify-center">
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            >
              Load more
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}