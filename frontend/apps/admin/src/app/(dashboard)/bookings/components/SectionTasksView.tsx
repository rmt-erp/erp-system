"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ChevronDown, ClipboardList, ExternalLink, Layers, MessageSquare } from "lucide-react";
import type { BookingTaskPriority, BookingTaskStatus } from "@/lib/api/bookingApi";
import { bookingTasksApi, type BookingTaskItem } from "@/lib/api/bookingTasksApi";
import { useAuth } from "@/hooks/use-auth";
import { communicationTaskHref, ITINERARY_SCOPE_LABEL, TASK_SECTION_LABEL, taskScopeOf, type ItineraryScope, type TaskSection } from "@/lib/task-sections";
import { TaskThread } from "./BookingTasksPanel";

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

const isClosed = (s: BookingTaskStatus) => s === "done" || s === "cancelled";

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function formatDue(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * The tasks that were assigned from ONE coloured band of the booking's Itinerary table (Stay, Transport,
 * Flight, Guide, Permit, Activities, Activity Suppliers) — shown inside the band's "Assign Task" dialog
 * (and, for people who can't assign from that band, behind its "Tasks" button).
 *
 * Each task shows who sent it, which department / people it went to, its status and priority, and opens
 * its conversation right here — the same thread the Communication tab shows. The list is whatever the API
 * returns for this user: tasks they are on, plus everything an Admin or department head oversees (those
 * are view-only, exactly like in the Communication tab).
 */
export function SectionTasksView({
  bookingId,
  section,
  itineraryScope,
  onCreateNew,
}: {
  bookingId: string;
  section: TaskSection;
  /** Only list tasks assigned from this half of the Itinerary tab (Main / Additional). Omit to list both. */
  itineraryScope?: ItineraryScope;
  /** Assign mode only: a shortcut back to the "New task" form (shown in the empty state). */
  onCreateNew?: () => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showClosed, setShowClosed] = useState(false);

  // Same query (and cache entry) the Communication tab and the Itinerary table already run.
  const queryKey = ["booking-tasks", bookingId];
  const { data: all = [], isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => bookingTasksApi.list(bookingId),
    staleTime: 10_000,
    refetchInterval: 20_000,
  });

  const mine = all.filter((t) => t.section === section && (!itineraryScope || taskScopeOf(t) === itineraryScope));
  const activity = (t: BookingTaskItem) => t.lastReplyAt ?? t.createdAt;
  const open = mine.filter((t) => !isClosed(t.status)).sort((a, b) => activity(b).localeCompare(activity(a)));
  const closed = mine.filter((t) => isClosed(t.status)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderTask = (task: BookingTaskItem) => {
    const status = STATUS[task.status] ?? STATUS.todo;
    const priority = PRIORITY[task.priority] ?? PRIORITY.medium;
    const assignees = task.assignees ?? [];
    const isOpen = expanded.has(task.id);

    // Same rule as the Communication tab (and the API): the sender, the named people and — when nobody
    // is named — the whole department it went to can take part. Everyone else is view-only.
    const isOwner =
      !!user && (task.authorId === user.id || assignees.some((a) => a.id === user.id) || task.assigneeId === user.id);
    // A request sent to named people is private to them — the rest of the department is not "on" it.
    const nobodyNamed = assignees.length === 0 && !task.assigneeId;
    const isDepartmentMember =
      nobodyNamed && !!user && !!user.department?.id && (task.departmentIds ?? []).includes(user.department.id);
    const canParticipate = isOwner || isDepartmentMember;
    const fromMe = !!user && task.authorId === user.id;

    return (
      <div key={task.id} className="rounded-xl border border-slate-200 bg-slate-50">
        <div className="p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.cls}`}>{status.label}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${priority.cls}`}>{priority.label}</span>
            {task.itineraryTitle && (
              <span
                title="The itinerary this request was sent for"
                className="inline-flex max-w-[14rem] items-center gap-1 truncate rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600"
              >
                <Layers className="h-3 w-3 shrink-0" />
                <span className="truncate">{task.itineraryTitle}</span>
              </span>
            )}
            {!canParticipate && (
              <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-400">
                View-only
              </span>
            )}
          </div>

          {task.description && (
            <p className={`mt-2 whitespace-pre-wrap text-sm text-slate-700 ${isClosed(task.status) ? "opacity-60" : ""}`}>
              {task.description}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
            <span>
              {fromMe ? "Sent by you" : <>From <strong className="font-semibold text-slate-700">{task.authorName || task.authorEmail || "Someone"}</strong></>}
              {" · "}
              {timeAgo(task.createdAt)}
            </span>
            <span>
              To{" "}
              <strong className="font-semibold text-slate-700">
                {(task.departmentNames ?? []).join(" / ") || task.title}
              </strong>
              {" — "}
              {assignees.length > 0 ? assignees.map((a) => a.name).join(", ") : "whole department"}
            </span>
            {task.dueDate && (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="h-3 w-3" /> Due {formatDue(task.dueDate)}
              </span>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggle(task.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                isOpen ? "border-blue-200 bg-blue-50 text-blue-600" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {isOpen ? "Hide conversation" : task.replyCount > 0 ? `Conversation (${task.replyCount})` : "Conversation"}
              <ChevronDown className={`h-3 w-3 transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            <Link
              href={communicationTaskHref(bookingId, task.id)}
              prefetch={false}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-600"
            >
              <ExternalLink className="h-3 w-3" /> Open in Communication
            </Link>
          </div>
        </div>

        {isOpen && (
          <TaskThread
            bookingId={bookingId}
            task={task}
            currentUserId={user?.id}
            canParticipate={canParticipate}
            onChanged={() => qc.invalidateQueries({ queryKey })}
          />
        )}
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
        Couldn&apos;t load the tasks for this booking. Close this and try again.
      </div>
    );
  }

  if (mine.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-8 text-center">
        <ClipboardList className="h-6 w-6 text-slate-200" />
        <p className="mt-2 text-sm font-medium text-slate-600">No {TASK_SECTION_LABEL[section]} tasks yet</p>
        <p className="mt-1 max-w-xs text-xs text-slate-400">
          Tasks assigned from the {TASK_SECTION_LABEL[section]} band of the {itineraryScope ? ITINERARY_SCOPE_LABEL[itineraryScope].toLowerCase() : "itinerary"} show up here, with their conversation.
        </p>
        {onCreateNew && (
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100"
          >
            Assign a task
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {open.length === 0 && <p className="text-xs text-slate-400">All {TASK_SECTION_LABEL[section]} tasks are resolved.</p>}
      {open.map(renderTask)}

      {closed.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowClosed((v) => !v)}
            className="flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showClosed ? "rotate-180" : ""}`} />
            {showClosed ? "Hide" : "Show"} {closed.length} resolved / cancelled
          </button>
          {showClosed && <div className="mt-2 space-y-2.5">{closed.map(renderTask)}</div>}
        </div>
      )}
    </div>
  );
}