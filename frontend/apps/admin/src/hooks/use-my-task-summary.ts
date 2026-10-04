"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { myTasksApi, type MyTasksSummary } from "@/lib/api/myTaskApi";
import { useAuthStore } from "@/store/auth.store";

export const MY_TASKS_SUMMARY_KEY = ["my-tasks", "summary"] as const;

const EMPTY: MyTasksSummary = { total: 0, open: 0, unseen: 0 };

/**
 * Open / unseen task counts for the signed-in user — feeds the navbar badge
 * and the blink. Polls every 30s, refetches when the tab regains focus, and
 * refetches on every route change so opening a task (which marks it seen on
 * the server) clears the blink as soon as you navigate.
 */
export function useMyTaskSummary(enabled = true): MyTasksSummary {
  const user = useAuthStore((s) => s.user);
  const pathname = usePathname();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: [...MY_TASKS_SUMMARY_KEY, user?.id ?? "anon"],
    queryFn: () => myTasksApi.summary(),
    enabled: enabled && !!user,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });

  useEffect(() => {
    qc.invalidateQueries({ queryKey: MY_TASKS_SUMMARY_KEY });
  }, [pathname, qc]);

  return data ?? EMPTY;
}