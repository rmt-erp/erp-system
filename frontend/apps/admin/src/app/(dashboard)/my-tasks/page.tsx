"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRightLeft, Ban, BadgeCheck, CheckCircle2, Circle, CircleDot, Hourglass, Inbox, MessageSquare, Search, XCircle,
} from "lucide-react";
import type { BookingTaskPriority, BookingTaskStatus } from "@/lib/api/bookingApi";
import { myTasksApi, taskHref, type MyTask } from "@/lib/api/myTaskApi";
import { cn } from "@/lib/utils";
import { isFinalBookingTask, isTaskSection, sectionTaskHeadline, TASK_SECTION_CHIP, TASK_SECTION_LABEL } from "@/lib/task-sections";

// ── Helpers ────────────────────────────────────────────────────────────────

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.round(diffMs / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

const STATUS_META: Record<
  BookingTaskStatus,
  { label: string; icon: typeof Circle; icon_cls: string; badge: string }
> = {
  todo: { label: "To do", icon: Circle, icon_cls: "text-slate-400", badge: "bg-slate-100 text-slate-600" },
  in_progress: { label: "On going", icon: CircleDot, icon_cls: "text-blue-500", badge: "bg-blue-50 text-blue-600" },
  confirmed: { label: "Confirmed", icon: BadgeCheck, icon_cls: "text-emerald-500", badge: "bg-emerald-50 text-emerald-700" },
  waitlisted: { label: "Waitlisted", icon: Hourglass, icon_cls: "text-amber-500", badge: "bg-amber-50 text-amber-700" },
  not_confirmed: { label: "Not able to confirm", icon: Ban, icon_cls: "text-rose-500", badge: "bg-rose-50 text-rose-700" },
  done: { label: "Resolved", icon: CheckCircle2, icon_cls: "text-emerald-500", badge: "bg-emerald-50 text-emerald-600" },
  cancelled: { label: "Cancelled", icon: XCircle, icon_cls: "text-slate-300", badge: "bg-slate-100 text-slate-400" },
};

const PRIORITY_META: Record<BookingTaskPriority, { label: string; cls: string }> = {
  low: { label: "Low", cls: "bg-slate-100 text-slate-500" },
  medium: { label: "Medium", cls: "bg-blue-50 text-blue-600" },
  high: { label: "High", cls: "bg-amber-50 text-amber-700" },
  urgent: { label: "Urgent", cls: "bg-rose-50 text-rose-600" },
};

const RELATION_LABEL: Record<MyTask["relation"], string> = {
  assigned_to_me: "Assigned to you",
  assigned_by_me: "Assigned by you",
  both: "Yours",
};

const isOpen = (t: MyTask) => t.status !== "done" && t.status !== "cancelled";

type FilterKey = "all" | "open" | "unseen" | "resolved";

// ── Row ────────────────────────────────────────────────────────────────────

function TaskRow({ task }: { task: MyTask }) {
  const status = STATUS_META[task.status];
  const priority = PRIORITY_META[task.priority];
  const StatusIcon = status.icon;
  const bookingLabel = [task.bookingNumber, task.customerName].filter(Boolean).join(" — ") || "Booking";
  // "Assign Task" from the booking's Itinerary table: the department's headline, with the band it came from.
  const section = isTaskSection(task.section) ? task.section : null;
  const sentByMe = task.relation === "assigned_by_me";
  const headline = isFinalBookingTask(task)
    ? task.title
    : section
    ? sentByMe
      ? `You assigned a ${TASK_SECTION_LABEL[section]} task for booking file ${task.bookingNumber ?? "—"}`
      : sectionTaskHeadline(task.bookingNumber)
    : task.title || "Task";
  const relationLabel = section && !sentByMe ? "Your department's task" : RELATION_LABEL[task.relation];
  const people = task.relation === "assigned_to_me"
    ? task.authorName ? `From ${task.authorName}` : null
    : task.assignees.length
      ? `To ${task.assignees.map((a) => a.name).join(", ")}`
      : null;

  return (
    <Link
      href={taskHref(task)}
      prefetch={false}
      className={cn(
        "group relative flex gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-orange-300 hover:bg-orange-50/30",
        task.unseen ? "border-orange-300 bg-orange-50/40" : "border-border",
      )}
    >
      <StatusIcon className={cn("mt-0.5 h-5 w-5 shrink-0", status.icon_cls)} />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold text-foreground">
            {headline}
          </span>
          {section && (
            <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", TASK_SECTION_CHIP[section])}>
              {TASK_SECTION_LABEL[section]}
              {task.itineraryTitle ? ` · ${task.itineraryTitle}` : ""}
            </span>
          )}
          {task.unseen && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              New
            </span>
          )}
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", status.badge)}>
            {status.label}
          </span>
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", priority.cls)}>
            {priority.label}
          </span>
        </div>

        {task.description && (
          <p className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{task.description}</p>
        )}

        {/* Latest thing that happened on the task — e.g. a status change made by the other side. */}
        {task.lastActivity && (
          <p
            className={cn(
              "mt-1.5 flex items-start gap-1.5 rounded-md px-2 py-1 text-[12px]",
              task.unseen && !task.lastActivity.byMe
                ? "bg-orange-100/70 font-medium text-orange-800"
                : "bg-muted/50 text-muted-foreground",
            )}
          >
            <ArrowRightLeft className="mt-0.5 h-3 w-3 shrink-0" />
            <span className="min-w-0">
              {task.lastActivity.kind === "message" && task.lastActivity.authorName
                ? `${task.lastActivity.byMe ? "You" : task.lastActivity.authorName}: `
                : ""}
              {task.lastActivity.message}
              <span className="ml-1.5 opacity-70">· {timeAgo(task.lastActivity.at)}</span>
            </span>
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
          <span className="font-medium text-foreground/80">{bookingLabel}</span>
          <span>{relationLabel}</span>
          {people && <span>{people}</span>}
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="h-3 w-3" />
            {task.replyCount}
          </span>
          <span>
            {task.lastReplyAt ? `Last reply ${timeAgo(task.lastReplyAt)}` : `Created ${timeAgo(task.createdAt)}`}
          </span>
        </div>
      </div>
    </Link>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function MyTasksPage() {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");

  const { data: tasks = [], isLoading, isError } = useQuery({
    queryKey: ["my-tasks", "list"],
    queryFn: () => myTasksApi.list(),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const counts = useMemo(
    () => ({
      all: tasks.length,
      open: tasks.filter(isOpen).length,
      unseen: tasks.filter((t) => t.unseen).length,
      resolved: tasks.filter((t) => !isOpen(t)).length,
    }),
    [tasks],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (filter === "open" && !isOpen(t)) return false;
      if (filter === "unseen" && !t.unseen) return false;
      if (filter === "resolved" && isOpen(t)) return false;
      if (!q) return true;
      const hay = [
        t.title, t.description, t.bookingNumber, t.customerName, t.authorName,
        t.section ? TASK_SECTION_LABEL[t.section] : null,
        ...t.departmentNames, ...t.assignees.map((a) => a.name),
      ].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [tasks, filter, query]);

  const FILTERS: { key: FilterKey; label: string }[] = [
    { key: "all", label: "All" },
    { key: "open", label: "Open" },
    { key: "unseen", label: "New activity" },
    { key: "resolved", label: "Resolved" },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 lg:p-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">My Tasks</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tasks you created or that were assigned to you or your department, across all bookings. Click one to open it — a task
          assigned from a booking&apos;s Itinerary table opens that exact section.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={cn(
                "rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors",
                filter === f.key
                  ? "border-orange-500 bg-orange-500 text-white"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
              <span className={cn("ml-1.5 text-[11px]", filter === f.key ? "text-white/80" : "text-muted-foreground/70")}>
                {counts[f.key]}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks…"
            className="h-9 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-sm outline-none focus:border-orange-400"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-muted/40" />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Couldn&apos;t load your tasks. Please try again in a moment.
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <Inbox className="h-8 w-8 text-muted-foreground/50" />
          <p className="text-sm font-medium text-foreground">
            {tasks.length === 0 ? "No tasks yet" : "No tasks match this view"}
          </p>
          <p className="text-[13px] text-muted-foreground">
            {tasks.length === 0
              ? "Tasks you create or that are assigned to you will show up here."
              : "Try a different filter or search term."}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
        </div>
      )}
    </div>
  );
}