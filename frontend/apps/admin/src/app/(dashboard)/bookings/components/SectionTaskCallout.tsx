"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CheckCircle2, ClipboardList, MessageSquare, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import type { BookingTaskPriority, BookingTaskStatus } from "@/lib/api/bookingApi";
import { bookingTasksApi } from "@/lib/api/bookingTasksApi";
import { VendorResponseControl } from "./VendorResponseControl";
import {
  communicationTaskHref,
  isFinalBookingTask,
  sectionTaskHeadline,
  TASK_SECTION_CHIP,
  TASK_SECTION_LABEL,
} from "@/lib/task-sections";

const STATUS: Record<BookingTaskStatus, { label: string; cls: string }> = {
  todo: { label: "To do", cls: "bg-slate-100 text-slate-600" },
  in_progress: { label: "On going", cls: "bg-blue-50 text-blue-600" },
  confirmed: { label: "Confirmed", cls: "bg-emerald-50 text-emerald-700" },
  waitlisted: { label: "Waitlisted", cls: "bg-amber-50 text-amber-700" },
  not_confirmed: { label: "Not able to confirm", cls: "bg-rose-50 text-rose-700" },
  done: { label: "Resolved", cls: "bg-emerald-50 text-emerald-600" },
  cancelled: { label: "Cancelled", cls: "bg-slate-100 text-slate-400" },
};

const PRIORITY: Record<BookingTaskPriority, { label: string; cls: string }> = {
  low: { label: "Low", cls: "bg-slate-100 text-slate-500" },
  medium: { label: "Medium", cls: "bg-blue-50 text-blue-600" },
  high: { label: "High", cls: "bg-amber-50 text-amber-700" },
  urgent: { label: "Urgent", cls: "bg-rose-50 text-rose-600" },
};

function formatDue(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Shown above the Itinerary table when someone arrives from a section-task
 * notification / My Tasks card (?tab=itinerary&section=…&task=…). The table
 * has already scrolled to and highlighted the section; this card says what
 * was asked, who asked, and lets the department resolve it right here.
 *
 * Fetching the task also marks it as seen on the server, so the blinking
 * "My Tasks" navbar item stops as soon as the department opens the spot.
 */
export function SectionTaskCallout({
  bookingId,
  bookingNumber,
  taskId,
}: {
  bookingId: string;
  bookingNumber?: string | null;
  taskId: string;
}) {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [dismissed, setDismissed] = useState(false);

  const queryKey = ["booking-task", bookingId, taskId];
  const { data: task, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => bookingTasksApi.getOne(bookingId, taskId),
    retry: false,
  });

  // The fetch above marked the task as seen — refresh the navbar blink and the task lists.
  useEffect(() => {
    if (task) qc.invalidateQueries({ queryKey: ["my-tasks"] });
  }, [task, qc]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey });
    qc.invalidateQueries({ queryKey: ["booking-tasks", bookingId] });
    qc.invalidateQueries({ queryKey: ["my-tasks"] });
  };

  const resolve = useMutation({
    mutationFn: () => bookingTasksApi.resolve(bookingId, taskId),
    onSuccess: () => {
      toast({ title: "Task marked as resolved" });
      refresh();
    },
    onError: (e: any) =>
      toast({ title: "Could not resolve the task", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
  });

  const reopen = useMutation({
    mutationFn: () => bookingTasksApi.reopen(bookingId, taskId),
    onSuccess: () => {
      toast({ title: "Task reopened" });
      refresh();
    },
    onError: (e: any) =>
      toast({ title: "Could not reopen the task", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
  });

  if (dismissed) return null;

  if (isLoading) {
    return <div className="mb-4 h-20 animate-pulse rounded-xl border border-orange-100 bg-orange-50/40" />;
  }
  if (isError || !task) {
    // Not found / not yours to see — stay quiet rather than show a scary error above the table.
    return null;
  }

  const section = task.section;
  const closed = task.status === "done" || task.status === "cancelled";
  const iAmAssigner = !!user && task.authorId === user.id;
  // The department the request was sent to (or someone named on it) records the vendor's answer.
  const inRoutedDepartment =
    !!user && !!section && !!user.department?.id && (task.departmentIds ?? []).includes(user.department.id);
  const namedOnTask = !!user && (task.assignees ?? []).some((a) => a.id === user.id);
  // Automatic "Final booking due" task: no vendor answer to record, and the department itself may close it.
  const isAuto = isFinalBookingTask(task);
  const canRespond = !closed && !!section && !isAuto && (inRoutedDepartment || namedOnTask);
  const status = STATUS[task.status];
  const priority = PRIORITY[task.priority];
  const deptNames = (task.departmentNames ?? []).join(" / ");

  return (
    <div
      className={`mb-4 rounded-xl border p-4 shadow-sm ${
        closed ? "border-slate-200 bg-slate-50" : "border-orange-300 bg-orange-50/60"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${closed ? "bg-slate-200 text-slate-500" : "bg-orange-500 text-white"}`}>
          <ClipboardList className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {isAuto
                ? task.title
                : iAmAssigner
                ? `You assigned this task to ${deptNames || "the department"}`
                : sectionTaskHeadline(bookingNumber)}
            </h3>
            {section && (
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TASK_SECTION_CHIP[section]}`}>
                {TASK_SECTION_LABEL[section]}
              </span>
            )}
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.cls}`}>{status.label}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${priority.cls}`}>{priority.label}</span>
          </div>

          {task.description && (
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-700">{task.description}</p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
            {!iAmAssigner && (task.authorName || task.authorEmail) && (
              <span>
                From <strong className="font-semibold text-slate-700">{task.authorName || task.authorEmail}</strong>
              </span>
            )}
            {task.dueDate && (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="h-3 w-3" /> Due {formatDue(task.dueDate)}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3 w-3" /> {task.replyCount} repl{task.replyCount === 1 ? "y" : "ies"}
            </span>
            {section && !closed && (
              <span className="text-orange-700">The {TASK_SECTION_LABEL[section]} columns below are highlighted.</span>
            )}
          </div>

          {canRespond && (
            <VendorResponseControl bookingId={bookingId} taskId={taskId} status={task.status} onChanged={refresh} />
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
              <Link href={communicationTaskHref(bookingId, taskId)} prefetch={false}>
                <MessageSquare className="h-3.5 w-3.5" /> Open conversation
              </Link>
            </Button>
            {!closed ? (
              // Only the person who created the request can mark it resolved (the API enforces the same rule).
              iAmAssigner || (isAuto && inRoutedDepartment) ? (
                <Button
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => resolve.mutate()}
                  disabled={resolve.isPending}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Mark resolved
                </Button>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Only {task.authorName || "the person who sent this request"} can mark it resolved.
                </span>
              )
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs"
                onClick={() => reopen.mutate()}
                disabled={reopen.isPending}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reopen
              </Button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-slate-600"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}