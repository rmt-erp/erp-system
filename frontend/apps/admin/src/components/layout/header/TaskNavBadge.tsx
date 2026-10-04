"use client";

import { memo } from "react";
import { useMyTaskSummary } from "@/hooks/use-my-task-summary";
import { cn } from "@/lib/utils";

/**
 * Count pill rendered inside the "My Tasks" nav item.
 *  • number  = open tasks (to do + in progress)
 *  • blinking = at least one task has activity the user hasn't opened yet
 * With nothing open but something unseen (e.g. a "resolved" notice) it
 * shows just a blinking dot, so the nudge is never lost.
 */
export const TaskNavBadge = memo(function TaskNavBadge({
  active = false,
  className,
}: {
  active?: boolean;
  className?: string;
}) {
  const { open, unseen } = useMyTaskSummary();
  const blinking = unseen > 0;

  if (open === 0 && !blinking) return null;

  return (
    <>
      <style>{`@keyframes my-tasks-blink{0%,100%{opacity:1}50%{opacity:.25}}`}</style>
      <span
        title={
          blinking
            ? `${unseen} task${unseen === 1 ? "" : "s"} with new activity`
            : `${open} open task${open === 1 ? "" : "s"}`
        }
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
        {open > 0 ? (open > 99 ? "99+" : open) : "•"}
      </span>
    </>
  );
});