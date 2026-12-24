"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { notificationsApi, type AppNotification } from "@/lib/api/notificationsApi";
import { useAuthStore } from "@/store/auth.store";

/**
 * Pop-up notifications from the browser / operating system for the signed-in user.
 *
 * Every task, comment and alert in the app is already saved as an in-app notification (the header bell), so
 * this simply watches that feed and raises a system notification for each NEW unread one.
 *
 * Works while the app is open in a tab (also when the tab is in the background or the window is minimised).
 * Delivery with the app closed would need Web Push (service worker + server keys), which this does not do.
 * The browser asks the user once for permission, and only on HTTPS (or localhost).
 */

export type DesktopPermission = NotificationPermission | "unsupported" | "insecure";

const POLL_MS = 30_000;
/** More new items than this at once are shown as one summary instead of a stack of pop-ups. */
const MAX_SEPARATE = 3;

function readPermission(): DesktopPermission {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  if (!window.isSecureContext) return "insecure";
  return window.Notification.permission;
}

/** Ids already popped up by any open tab, so two tabs don't both announce the same thing. */
function claim(userId: string, items: AppNotification[]): AppNotification[] {
  const key = `desktop-notified:${userId}`;
  try {
    const done: string[] = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    const fresh = items.filter((n) => !done.includes(n.id));
    window.localStorage.setItem(key, JSON.stringify([...done, ...fresh.map((n) => n.id)].slice(-200)));
    return fresh;
  } catch {
    return items;
  }
}

function popUp(title: string, body: string | undefined, tag: string, onClick: () => void) {
  try {
    const popup = new window.Notification(title, { body, tag });
    popup.onclick = () => {
      window.focus();
      onClick();
      popup.close();
    };
  } catch {
    // Some mobile browsers only allow notifications from a service worker — the bell still shows everything.
  }
}

export function useDesktopNotifications() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const router = useRouter();
  const qc = useQueryClient();
  const [permission, setPermission] = useState<DesktopPermission>("unsupported");

  // Re-read on focus: the user may have changed it in the browser's site settings.
  useEffect(() => {
    const sync = () => setPermission(readPermission());
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);

  const { data } = useQuery({
    queryKey: ["desktop-notifications", userId],
    queryFn: () => notificationsApi.list(30),
    enabled: !!userId && permission === "granted",
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true, // the whole point: keep checking while the tab is hidden
    staleTime: 0,
    gcTime: 0,
  });

  // What already existed when watching started is never popped up (no burst of old items on login / reload).
  const baseline = useRef<{ userId: string; since: number; seen: Set<string> } | null>(null);

  useEffect(() => {
    if (!data || !userId) return;
    const at = (n: AppNotification) => new Date(n.createdAt).getTime();

    if (baseline.current?.userId !== userId) {
      baseline.current = { userId, since: Math.max(0, ...data.map(at)), seen: new Set(data.map((n) => n.id)) };
      return;
    }

    const { since, seen } = baseline.current;
    const added = data.filter((n) => !seen.has(n.id) && !n.isRead && at(n) >= since);
    data.forEach((n) => seen.add(n.id));
    if (added.length === 0) return;

    // Keep the bell in step with the pop-up.
    qc.invalidateQueries({ queryKey: ["notifications"] });
    qc.invalidateQueries({ queryKey: ["notifications-unread-count"] });

    const toShow = claim(userId, added);
    if (toShow.length > MAX_SEPARATE) {
      popUp(`${toShow.length} new notifications`, toShow[0].title, `summary-${toShow[0].id}`, () =>
        router.push("/notifications"),
      );
      return;
    }
    // Oldest first, so the newest ends up on top.
    [...toShow].reverse().forEach((n) => {
      popUp(n.title, n.message?.slice(0, 180) ?? undefined, n.id, () => {
        notificationsApi
          .markRead(n.id)
          .then(() => {
            qc.invalidateQueries({ queryKey: ["notifications"] });
            qc.invalidateQueries({ queryKey: ["notifications-unread-count"] });
          })
          .catch(() => {}); // a failed read-receipt shouldn't block opening it
        router.push(n.link ?? "/notifications");
      });
    });
  }, [data, userId, qc, router]);

  /** Must be called from a click — browsers ignore permission requests that aren't. */
  const enable = useCallback(async () => {
    if (readPermission() !== "default") return;
    const result = await window.Notification.requestPermission();
    setPermission(result);
    if (result === "granted") {
      popUp("Notifications are on", "You'll be told about new tasks, comments and alerts.", "enabled", () => {});
    }
  }, []);

  return { permission, enable };
}