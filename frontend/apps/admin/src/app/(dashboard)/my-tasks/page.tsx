"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft, Ban, BadgeCheck, CalendarDays, CheckCircle2, Circle, CircleDot, Hourglass, Inbox, Loader2, MessageSquare, Search, ShieldCheck, Trash2, XCircle,
} from "lucide-react";
import type { BookingTaskPriority, BookingTaskStatus } from "@/lib/api/bookingApi";
import { bookingTasksApi } from "@/lib/api/bookingTasksApi";
import { myTasksApi, taskHref, taskItinerary, type MyTask } from "@/lib/api/myTaskApi";
import { cn } from "@/lib/utils";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { useCanDeleteTasks } from "@/hooks/use-can-delete-tasks";
import { useAuthStore } from "@/store/auth.store";
import { toast } from "@/hooks/use-toast";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { extraSaleVerifyHref, isExtraSaleVerifyTask } from "@/lib/extra-sales-verification";
import { MarginRequestsPanel } from "./MarginRequestsPanel";
import {
  DEFAULT_TASK_DATE_FILTER, HISTORY_TAB_STATUS_OPTIONS, TASKS_TAB_STATUS_OPTIONS, TASK_DATE_PRESETS,
  isDateFilterActive, isTasksTabStatusFilter, taskDateMatches, taskStatusMatches,
  type TaskDateFilter, type TaskDatePreset, type TaskStatusFilter,
} from "@/lib/task-filters";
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

/** A task the signed-in user is personally on — created by them or assigned to them by name (department-shared tasks don't count). */
const isMyOwnTask = (t: MyTask, userId?: string | null) =>
  !!userId && (t.authorId === userId || t.assignees.some((a) => a.id === userId));

const isOpen = (t: MyTask) => t.status !== "done" && t.status !== "cancelled";

// Clicking a task card opens the task itself — the same place as its "Open task" link (the booking's Itinerary
// section for a section task, otherwise its chat on the Communication tab).

type FilterKey = "all" | "open" | "unseen" | "booking";

// ── Dates ──────────────────────────────────────────────────────────────────

/** yyyy-MM-dd → a local Date (never shifted by the time zone); null when missing or not a date. */
function parseDay(v?: string | null): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

const fmtDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The booking's arrival date (what the Bookings table calls the arrival / departure date). */
const arrivalOf = (t: MyTask): Date | null => parseDay(t.bookingDepartureDate);

/** Newest sent first — the order of the "All" list. */
const bySentNewestFirst = (a: MyTask, b: MyTask) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

/**
 * The order of the "Booking date" list: bookings arriving today or later come first, the nearest one first
 * (1 Jul, then 2 Aug, …); bookings whose arrival has already passed follow, the most recent first; a booking with
 * no date goes last. Tasks of the same date keep the newest-sent first.
 */
function bookingDateOrder(todayMs: number) {
  const rank = (ms: number | null) => (ms === null ? 2 : ms >= todayMs ? 0 : 1);
  return (a: MyTask, b: MyTask) => {
    const am = arrivalOf(a)?.getTime() ?? null;
    const bm = arrivalOf(b)?.getTime() ?? null;
    const ra = rank(am);
    const rb = rank(bm);
    if (ra !== rb) return ra - rb;
    if (am !== null && bm !== null && am !== bm) return ra === 0 ? am - bm : bm - am;
    return bySentNewestFirst(a, b);
  };
}
type ViewKey = "tasks" | "history";

/** "027QT00123" — or, when the booking has a file name of its own, "FileName (027QT00123)". */
function bookingFileLabel(t: MyTask) {
  const number = t.bookingNumber;
  const file = t.bookingFileName;
  if (number && file && number !== file) return `${file} (${number})`;
  return number || file || "Booking";
}

// ── Grouping ───────────────────────────────────────────────────────────────
// "Assign Task" on a block-booking ITINERARY card creates one ordinary task per selected block booking (so
// each can be tracked and resolved on its own). In My Tasks they are shown as ONE card for the itinerary,
// listing the booking files (QT numbers) the request was sent for. A group is the same sender, section,
// itinerary, priority and instruction, created together (within GROUP_WINDOW_MS) for different bookings.

const GROUP_WINDOW_MS = 30_000;

type Entry = { key: string; tasks: MyTask[] };

const canGroup = (t: MyTask) =>
  t.bookingType === "block" && isTaskSection(t.section) && !!t.authorId && !isFinalBookingTask(t);

const groupKeyOf = (t: MyTask) =>
  [
    t.authorId ?? "",
    t.section ?? "",
    taskItinerary(t).id ?? "",
    t.priority,
    t.description ?? "",
    t.dueDate ?? "",
    t.departmentNames.join(","),
  ].join("|");

function groupTasks(tasks: MyTask[]): Entry[] {
  const entries: Entry[] = [];
  const buckets = new Map<string, { entry: Entry; at: number }[]>();
  for (const t of tasks) {
    if (!canGroup(t)) {
      entries.push({ key: t.id, tasks: [t] });
      continue;
    }
    const key = groupKeyOf(t);
    const at = new Date(t.createdAt).getTime();
    const list = buckets.get(key) ?? [];
    const hit = list.find(
      (b) => Math.abs(at - b.at) <= GROUP_WINDOW_MS && !b.entry.tasks.some((x) => x.bookingId === t.bookingId),
    );
    if (hit) {
      hit.entry.tasks.push(t);
    } else {
      const entry: Entry = { key: t.id, tasks: [t] };
      entries.push(entry);
      list.push({ entry, at });
      buckets.set(key, list);
    }
  }
  return entries;
}

/** Clicking a task counts as having looked at it — clears the "New" mark and the navbar blink. */
function useMarkSeen() {
  const qc = useQueryClient();
  return (tasks: MyTask[]) => {
    const unseen = tasks.filter((t) => t.unseen);
    if (!unseen.length) return;
    Promise.allSettled(unseen.map((t) => bookingTasksApi.getOne(t.bookingId, t.id))).then(() => {
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
    });
  };
}

// ── Row ────────────────────────────────────────────────────────────────────

function TaskRow({ task, showArrival = false }: { task: MyTask; showArrival?: boolean }) {
  const markSeen = useMarkSeen();
  const isSuperAdmin = useIsSuperAdmin();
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
    <div
      className={cn(
        "group relative rounded-xl border bg-card transition-colors hover:border-orange-300 hover:bg-orange-50/30",
        task.unseen ? "border-orange-300 bg-orange-50/40" : "border-border",
      )}
    >
    {/* Opens the task itself — the same place as "Open task" below. */}
    <Link
      href={taskHref(task)}
      prefetch={false}
      onClick={() => markSeen([task])}
      className="flex gap-3 p-4"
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
          {showArrival && (
            <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
              <CalendarDays className="h-3 w-3" />
              {arrivalOf(task) ? `Arrival ${fmtDay(arrivalOf(task)!)}` : "Arrival date not set"}
            </span>
          )}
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
    {/* The booking's own task view (Itinerary section / task chat) is still one click away. */}
    <div className="-mt-1.5 flex flex-wrap items-center gap-3 px-4 pb-3 pl-12">
      <Link
        href={taskHref(task)}
        prefetch={false}
        className="text-[12px] font-medium text-orange-600 hover:underline"
      >
        Open task &rsaquo;
      </Link>
      {/* "Verification approval required" task of an extra sale (Super Admin): opens the extra sale to verify it. */}
      {isExtraSaleVerifyTask(task) && isSuperAdmin && isOpen(task) && (
        <Link
          href={extraSaleVerifyHref(task.bookingId)}
          prefetch={false}
          onClick={() => markSeen([task])}
          className="inline-flex items-center gap-1.5 rounded-md bg-orange-500 px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-orange-600"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Proceed to verify
        </Link>
      )}
    </div>
    </div>
  );
}

// ── Group card (one itinerary-level request sent for several block bookings) ──

function TaskGroupCard({ tasks, showArrival = false }: { tasks: MyTask[]; showArrival?: boolean }) {
  const markSeen = useMarkSeen();
  const head = tasks[0];
  const section = isTaskSection(head.section) ? head.section : null;
  const itinerary = taskItinerary(head);
  const sentByMe = head.relation === "assigned_by_me";
  const openCount = tasks.filter(isOpen).length;
  const unseen = tasks.some((t) => t.unseen);
  const priority = PRIORITY_META[head.priority];
  const StatusIcon = openCount === 0 ? CheckCircle2 : tasks.every((t) => t.status === "todo") ? Circle : CircleDot;
  const iconCls = openCount === 0 ? "text-emerald-500" : tasks.every((t) => t.status === "todo") ? "text-slate-400" : "text-blue-500";
  const sectionLabel = section ? TASK_SECTION_LABEL[section] : "";
  const forItinerary = itinerary.title ? ` for itinerary ${itinerary.title}` : " for these block bookings";
  const headline = sentByMe
    ? `You assigned a ${sectionLabel} task${forItinerary}`
    : `You have a new ${sectionLabel} task${forItinerary}`;
  const relationLabel = !sentByMe ? "Your department's task" : RELATION_LABEL[head.relation];
  const people = head.relation === "assigned_to_me"
    ? head.authorName ? `From ${head.authorName}` : null
    : head.assignees.length
      ? `To ${head.assignees.map((a) => a.name).join(", ")}`
      : null;
  const replies = tasks.reduce((n, t) => n + t.replyCount, 0);
  const latest = tasks
    .filter((t) => t.lastActivity)
    .sort((a, b) => new Date(b.lastActivity!.at).getTime() - new Date(a.lastActivity!.at).getTime())[0];

  return (
    <div
      className={cn(
        "group relative rounded-xl border bg-card transition-colors hover:border-orange-300 hover:bg-orange-50/30",
        unseen ? "border-orange-300 bg-orange-50/40" : "border-border",
      )}
    >
      <Link
        href={taskHref(head)}
        prefetch={false}
        onClick={() => markSeen(tasks)}
        className="flex gap-3 p-4 pb-2"
      >
        <StatusIcon className={cn("mt-0.5 h-5 w-5 shrink-0", iconCls)} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">{headline}</span>
            {section && (
              <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", TASK_SECTION_CHIP[section])}>
                {sectionLabel}
              </span>
            )}
            {unseen && (
              <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                New
              </span>
            )}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                openCount === 0 ? "bg-emerald-50 text-emerald-600" : "bg-blue-50 text-blue-600",
              )}
            >
              {openCount === 0 ? "All resolved" : `${openCount} of ${tasks.length} open`}
            </span>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", priority.cls)}>{priority.label}</span>
          </div>

          {head.description && (
            <p className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{head.description}</p>
          )}

          {latest?.lastActivity && (
            <p className="mt-1.5 flex items-start gap-1.5 rounded-md bg-muted/50 px-2 py-1 text-[12px] text-muted-foreground">
              <ArrowRightLeft className="mt-0.5 h-3 w-3 shrink-0" />
              <span className="min-w-0">
                <span className="font-medium">{latest.bookingNumber ?? bookingFileLabel(latest)}: </span>
                {latest.lastActivity.message}
                <span className="ml-1.5 opacity-70">· {timeAgo(latest.lastActivity.at)}</span>
              </span>
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
            {showArrival && (() => {
              const days = tasks.map(arrivalOf).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime());
              const first = days[0];
              const last = days[days.length - 1];
              return (
                <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
                  <CalendarDays className="h-3 w-3" />
                  {!first ? "Arrival date not set" : first.getTime() === last.getTime() ? `Arrival ${fmtDay(first)}` : `Arrivals ${fmtDay(first)} – ${fmtDay(last)}`}
                </span>
              );
            })()}
            <span>{relationLabel}</span>
            {people && <span>{people}</span>}
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3 w-3" />
              {replies}
            </span>
            <span>Created {timeAgo(head.createdAt)}</span>
          </div>
        </div>
      </Link>

      {/* The booking files (QT numbers) this request was sent for — each opens that booking's own task. */}
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3 pl-12">
        <span className="text-[11px] font-semibold text-muted-foreground">
          Booking files ({tasks.length}):
        </span>
        {tasks.map((t) => {
          const st = STATUS_META[t.status];
          const Icon = st.icon;
          return (
            <Link
              key={t.id}
              href={taskHref(t)}
              prefetch={false}
              title={`${[t.bookingFileName, t.customerName].filter(Boolean).join(" — ") || "Booking"} · ${st.label} — open this booking's task`}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-semibold text-foreground/80 transition-colors hover:border-orange-300 hover:text-orange-700"
            >
              <Icon className={cn("h-3 w-3", st.icon_cls)} />
              {bookingFileLabel(t)}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function MyTasksPage() {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  // "Tasks" = the working list, split by the chips below (All / Open / New activity / Booking date);
  // "History" = every task, most recently updated first.
  const [view, setView] = useState<ViewKey>("tasks");
  // Status (the real task statuses) and created-date filters; they apply to whichever tab is open.
  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>("all");
  const [dateFilter, setDateFilter] = useState<TaskDateFilter>(DEFAULT_TASK_DATE_FILTER);

  // Delete controls — only for the one person allowed to delete tasks (the API checks this too).
  const canDelete = useCanDeleteTasks();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const qc = useQueryClient();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { data: tasks = [], isLoading, isError } = useQuery({
    queryKey: ["my-tasks", "list"],
    queryFn: () => myTasksApi.list(),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  // Start of today (local), used to tell upcoming bookings from past ones. Re-read whenever the list refreshes, so
  // it rolls over at midnight without a page reload.
  const todayStart = useMemo(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  // The API returns every task (other screens, e.g. the Operation desk, need them all), so each list is made here.
  // All: every task, in the order it was sent (newest first).
  const tasksBySent = useMemo(() => [...tasks].sort(bySentNewestFirst), [tasks]);
  // Open: only the tasks that are still open (not resolved, not cancelled), in the API's order (new activity first).
  const openTasks = useMemo(() => tasks.filter(isOpen), [tasks]);
  // New activity: the open tasks somebody else did something on since the user last looked.
  const unseenTasks = useMemo(() => openTasks.filter((t) => t.unseen), [openTasks]);
  // Booking date: every task, ordered by the arrival date of its booking — nearest first.
  const tasksByBookingDate = useMemo(() => [...tasks].sort(bookingDateOrder(todayStart)), [tasks, todayStart]);
  // History: every task, most recently updated first.
  const historyTasks = useMemo(() => [...tasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [tasks]);

  // One card per itinerary-level request (see groupTasks); every other task stays its own card.
  const historyEntries = useMemo(() => groupTasks(historyTasks), [historyTasks]);
  const counts = useMemo(
    () => ({
      all: groupTasks(tasksBySent).length,
      open: groupTasks(openTasks).length,
      unseen: groupTasks(unseenTasks).length,
      booking: groupTasks(tasksByBookingDate).length,
    }),
    [tasksBySent, openTasks, unseenTasks, tasksByBookingDate],
  );

  // Open and New activity only ever hold unresolved tasks, so a Resolved / Cancelled / Unresolved filter can't apply there.
  const openOnlyChip = view === "tasks" && (filter === "open" || filter === "unseen");
  const statusOptions = openOnlyChip ? TASKS_TAB_STATUS_OPTIONS : HISTORY_TAB_STATUS_OPTIONS;

  const filtersActive = statusFilter !== "all" || isDateFilterActive(dateFilter);
  const clearFilters = () => {
    setStatusFilter("all");
    setDateFilter(DEFAULT_TASK_DATE_FILTER);
  };
  const changeFilter = (next: FilterKey) => {
    setFilter(next);
    if ((next === "open" || next === "unseen") && !isTasksTabStatusFilter(statusFilter)) setStatusFilter("all");
  };
  const changeView = (next: ViewKey) => {
    setView(next);
    if (next === "tasks" && (filter === "open" || filter === "unseen") && !isTasksTabStatusFilter(statusFilter)) {
      setStatusFilter("all");
    }
  };

  // The tasks of the list that is showing; status / date filters are applied to them first, then the rest are
  // grouped into cards as before.
  const filteredEntries = useMemo(() => {
    const base =
      view === "history"
        ? historyTasks
        : filter === "open"
        ? openTasks
        : filter === "unseen"
        ? unseenTasks
        : filter === "booking"
        ? tasksByBookingDate
        : tasksBySent;
    return groupTasks(
      filtersActive
        ? base.filter((t) => taskStatusMatches(statusFilter, t.status) && taskDateMatches(t.createdAt, dateFilter))
        : base,
    );
  }, [view, filter, historyTasks, openTasks, unseenTasks, tasksByBookingDate, tasksBySent, filtersActive, statusFilter, dateFilter]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return filteredEntries;
    return filteredEntries.filter((e) =>
      e.tasks.some((t) => {
        const hay = [
          t.title, t.description, t.bookingNumber, t.bookingFileName, t.customerName, t.authorName,
          t.itineraryTitle, t.bookingItineraryTitle,
          STATUS_META[t.status]?.label, PRIORITY_META[t.priority]?.label,
          t.section ? TASK_SECTION_LABEL[t.section] : null,
          ...t.departmentNames, ...t.assignees.map((a) => a.name),
        ].filter(Boolean).join(" ").toLowerCase();
        return hay.includes(q);
      }),
    );
  }, [filteredEntries, query]);

  // ── Delete (single / multi) ──────────────────────────────────────────────
  const ownIdsOf = (e: Entry) => e.tasks.filter((t) => isMyOwnTask(t, userId)).map((t) => t.id);
  const selectableIds = useMemo(
    () => visible.flatMap((e) => e.tasks.filter((t) => isMyOwnTask(t, userId)).map((t) => t.id)),
    [visible, userId],
  );
  // Only ids that still exist (a refresh may have dropped some).
  const selectedIds = useMemo(() => {
    const live = new Set(tasks.map((t) => t.id));
    return [...selected].filter((id) => live.has(id));
  }, [selected, tasks]);
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id));

  const toggleIds = (ids: string[]) =>
    setSelected((prev) => {
      const next = new Set(prev);
      const every = ids.length > 0 && ids.every((id) => next.has(id));
      for (const id of ids) {
        if (every) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };

  const deleteMutation = useMutation({
    mutationFn: (ids: string[]) => myTasksApi.deleteMany(ids),
    onSuccess: ({ deleted, skipped }) => {
      toast({
        title: deleted === 1 ? "Task deleted" : `${deleted} tasks deleted`,
        description: skipped > 0 ? `${skipped} could not be deleted (not your task).` : undefined,
      });
      setConfirmOpen(false);
      stopSelecting();
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
    },
    onError: (err: unknown) =>
      toast({
        title: "Couldn't delete the tasks",
        description: err instanceof Error && err.message ? err.message : undefined,
        variant: "destructive",
      }),
  });

  const FILTERS: { key: FilterKey; label: string }[] = [
    { key: "all", label: "All" },
    { key: "open", label: "Open" },
    { key: "unseen", label: "New activity" },
    { key: "booking", label: "Booking date" },
  ];
  // How many tasks exist at all — tells "nothing here yet" apart from "nothing matches this view".
  const totalForView = view === "history" ? historyEntries.length : counts.all;
  const showArrival = view === "tasks" && filter === "booking";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 lg:p-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">My Tasks</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tasks you created or that were assigned to you or your department, across all bookings. <strong>All</strong> lists every
          task in the order it was sent, <strong>Open</strong> only the ones still open, and <strong>Booking date</strong> orders
          them by the arrival date of their booking, nearest first. Click a task to open it — the booking&apos;s own task
          section. A request sent for several block bookings of an itinerary is shown as one card listing its booking files;
          each file opens that booking&apos;s own task.
        </p>
      </div>

      {/* Partner Inbound margin-change requests (renders nothing when there are none). */}
      <MarginRequestsPanel />

      {/* Tasks (unresolved only) / History (every task) */}
      <div className="flex gap-1 self-start rounded-lg bg-muted p-1 w-fit">
        {([
          { key: "tasks", label: "Tasks", count: counts.all },
          { key: "history", label: "History", count: historyEntries.length },
        ] as const).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => changeView(t.key)}
            className={cn(
              "rounded-md px-4 py-1.5 text-[13px] font-medium transition-colors",
              view === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            <span className="ml-1.5 text-[11px] text-muted-foreground/70">{t.count}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {view === "tasks" && FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => changeFilter(f.key)}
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
            placeholder={view === "tasks" ? "Search tasks…" : "Search history…"}
            className="h-9 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-sm outline-none focus:border-orange-400"
          />
        </div>
      </div>

      {/* Status (the real task statuses) + created-date filters */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as TaskStatusFilter)}
          aria-label="Filter by status"
          className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm text-foreground outline-none focus:border-orange-400"
        >
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select
          value={dateFilter.preset}
          onChange={(e) => setDateFilter((f) => ({ ...f, preset: e.target.value as TaskDatePreset }))}
          aria-label="Filter by created date"
          className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm text-foreground outline-none focus:border-orange-400"
        >
          {TASK_DATE_PRESETS.map((o) => (
            <option key={o.value} value={o.value}>{o.value === "any" ? "Created: any date" : o.label}</option>
          ))}
        </select>
        {dateFilter.preset === "custom" && (
          <>
            <input
              type="date"
              value={dateFilter.from}
              max={dateFilter.to || undefined}
              onChange={(e) => setDateFilter((f) => ({ ...f, from: e.target.value }))}
              aria-label="Created from"
              className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm text-foreground outline-none focus:border-orange-400"
            />
            <span className="text-[12px] text-muted-foreground">to</span>
            <input
              type="date"
              value={dateFilter.to}
              min={dateFilter.from || undefined}
              onChange={(e) => setDateFilter((f) => ({ ...f, to: e.target.value }))}
              aria-label="Created to"
              className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm text-foreground outline-none focus:border-orange-400"
            />
          </>
        )}
        {filtersActive && (
          <button type="button" onClick={clearFilters} className="text-[12.5px] font-medium text-orange-600 hover:underline">
            Clear filters
          </button>
        )}
      </div>

      {/* Delete controls — shown only to the user who is allowed to delete tasks. */}
      {canDelete && (
        <div className="flex flex-wrap items-center gap-2">
          {!selecting ? (
            <button
              type="button"
              onClick={() => setSelecting(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-[12.5px] font-medium text-foreground hover:border-red-300 hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Select tasks to delete
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setSelected(allSelected ? new Set() : new Set(selectableIds))}
                disabled={selectableIds.length === 0}
                className="inline-flex h-9 items-center rounded-lg border border-border bg-card px-3 text-[12.5px] font-medium text-foreground hover:border-orange-300 disabled:opacity-50"
              >
                {allSelected ? "Clear selection" : `Select all (${selectableIds.length})`}
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={selectedIds.length === 0 || deleteMutation.isPending}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-[12.5px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete{selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}
              </button>
              <button type="button" onClick={stopSelecting} className="text-[12.5px] font-medium text-muted-foreground hover:text-foreground">
                Cancel
              </button>
              <span className="text-[12px] text-muted-foreground">
                Only tasks you created or that are assigned to you can be selected.
              </span>
            </>
          )}
        </div>
      )}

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
            {totalForView === 0
              ? view === "history" ? "No task history yet" : "No tasks yet"
              : "No tasks match this view"}
          </p>
          <p className="text-[13px] text-muted-foreground">
            {totalForView === 0
              ? view === "history"
                ? "Every task you create or that is assigned to you will be listed here."
                : "Tasks you create or that are assigned to you will show up here."
              : "Try a different filter or search term."}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {showArrival && (
            <p className="text-[12px] text-muted-foreground">
              Ordered by the booking&apos;s arrival date — the nearest upcoming booking first, then bookings that have already
              arrived, and bookings with no date last.
            </p>
          )}
          {visible.map((e) => {
            const card =
              e.tasks.length > 1
                ? <TaskGroupCard key={e.key} tasks={e.tasks} showArrival={showArrival} />
                : <TaskRow key={e.key} task={e.tasks[0]} showArrival={showArrival} />;
            if (!(canDelete && selecting)) return card;
            const ownIds = ownIdsOf(e);
            return (
              <div key={e.key} className="flex items-start gap-2.5">
                <Checkbox
                  className="mt-5"
                  aria-label="Select task"
                  disabled={ownIds.length === 0}
                  checked={ownIds.length > 0 && ownIds.every((id) => selected.has(id))}
                  onCheckedChange={() => toggleIds(ownIds)}
                />
                <div className="min-w-0 flex-1">{card}</div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={confirmOpen} onOpenChange={(o) => { if (!deleteMutation.isPending) setConfirmOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {selectedIds.length === 1 ? "this task" : `${selectedIds.length} tasks`}?</DialogTitle>
            <DialogDescription>
              {selectedIds.length === 1 ? "The task and its conversation" : "The selected tasks and their conversations"} will be
              permanently removed for everyone on {selectedIds.length === 1 ? "it" : "them"}. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              disabled={deleteMutation.isPending}
              className="inline-flex h-9 items-center rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => deleteMutation.mutate(selectedIds)}
              disabled={deleteMutation.isPending || selectedIds.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {deleteMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}