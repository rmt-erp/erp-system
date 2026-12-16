"use client";

import { memo } from "react";
import { useMyTaskSummary } from "@/hooks/use-my-task-summary";
import { cn } from "@/lib/utils";

/**
 * Count pill rendered inside the "My Tasks" nav item.
 *  • number  = tasks the user has NOT opened yet (new tasks, or tasks with new activity since they last opened them).
 *    Opening a task marks it seen, so the number goes down by one; at 0 the pill disappears.
 *  • it blinks, since everything it counts is waiting to be opened.
 */
export const TaskNavBadge = memo(function TaskNavBadge({
  active = false,
  className,
}: {
  active?: boolean;
  className?: string;
}) {
  const { unseen } = useMyTaskSummary();
  const blinking = unseen > 0;

  if (!blinking) return null;

  return (
    <>
      <style>{`@keyframes my-tasks-blink{0%,100%{opacity:1}50%{opacity:.25}}`}</style>
      <span
        title={`${unseen} unopened task${unseen === 1 ? "" : "s"}`}
        className={cn(
          "ml-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-[18px]",
          blinking
            ? "bg-red-500 text-white"
            : active
              ? "bg-white/25 text-white"
              : "bg-orange-500/15 text-orange-600",
          className,
        )}
        style={blinking ? { animation: "my-tasks-blink 1s ease-in-out infinite" } : undefined}
      >
        {unseen > 99 ? "99+" : unseen}
      </span>
    </>
  );
});