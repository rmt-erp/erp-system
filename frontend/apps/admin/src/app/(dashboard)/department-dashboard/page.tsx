"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ClipboardList, MessageSquare, LayoutGrid, ArrowRightLeft } from "lucide-react";
import { myTasksApi, taskHref, type MyTask } from "@/lib/api/myTaskApi";
import { isFinalBookingTask, isTaskSection, sectionTaskHeadline, TASK_SECTION_LABEL } from "@/lib/task-sections";
import { Can } from "@/components/can";
import { BookingsListSection } from "@/app/(dashboard)/bookings/components/BookingsListSection";
import { OperationDeskPanel } from "./OperationDeskPanel";

// ─────────────────────────────────────────────────────────────────────────────
// My Tasks — first thing on the page, and only rendered when there are tasks
// ─────────────────────────────────────────────────────────────────────────────

function PanelCard({
  title, Icon, color, count, action, children,
}: {
  title: string;
  Icon: React.ElementType;
  color: string;
  count?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #F1F5F9", display: "flex", flexDirection: "column", minWidth: 0, marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: "1px solid #F1F5F9" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 26, height: 26, borderRadius: 8, background: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon size={13} color={color} />
          </div>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>{title}</span>
          {count != null && (
            <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B", background: "#F1F5F9", borderRadius: 20, padding: "1px 8px" }}>{count}</span>
          )}
        </div>
        {action}
      </div>
      <div style={{ maxHeight: 320, overflowY: "auto" }}>{children}</div>
    </div>
  );
}

const TASK_STATUS: Record<string, { label: string; bg: string; text: string }> = {
  todo:        { label: "To do",       bg: "#F1F5F9", text: "#64748B" },
  in_progress: { label: "On going",    bg: "#EFF6FF", text: "#2563EB" },
  confirmed:   { label: "Confirmed",   bg: "#ECFDF5", text: "#059669" },
  waitlisted:  { label: "Waitlisted",  bg: "#FFFBEB", text: "#B45309" },
  not_confirmed: { label: "Not able to confirm", bg: "#FFF1F2", text: "#E11D48" },
  done:        { label: "Resolved",    bg: "#ECFDF5", text: "#059669" },
  cancelled:   { label: "Cancelled",   bg: "#F1F5F9", text: "#94A3B8" },
};

const TASK_PRIORITY: Record<string, { label: string; bg: string; text: string }> = {
  low:    { label: "Low",    bg: "#F1F5F9", text: "#64748B" },
  medium: { label: "Medium", bg: "#EFF6FF", text: "#2563EB" },
  high:   { label: "High",   bg: "#FFFBEB", text: "#B45309" },
  urgent: { label: "Urgent", bg: "#FFF1F2", text: "#E11D48" },
};

const TASK_RELATION: Record<MyTask["relation"], string> = {
  assigned_to_me: "Assigned to you",
  assigned_by_me: "Created by you",
  both: "Created by & assigned to you",
};

const isOpenTask = (t: MyTask) => t.status !== "done" && t.status !== "cancelled";

function timeAgoShort(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function TaskPill({ meta }: { meta: { label: string; bg: string; text: string } }) {
  return (
    <span style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, background: meta.bg, color: meta.text, fontSize: 10.5, fontWeight: 700 }}>
      {meta.label}
    </span>
  );
}

/**
 * Every task the signed-in user created or is assigned to (same data as the My Tasks page).
 * Sits at the top of the dashboard and renders NOTHING while loading, on error, or when there are no tasks.
 */
function TasksPanel() {
  const { data: allTasks = [] } = useQuery({
    queryKey: ["my-tasks", "list"],
    queryFn: () => myTasksApi.list(),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  // Resolved tasks drop off the dashboard automatically (the shared query still returns them for other panels).
  const tasks = useMemo(() => allTasks.filter((t) => t.status !== "done"), [allTasks]);

  // Needs-attention first: new activity, then open tasks, then newest.
  const sorted = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        if (a.unseen !== b.unseen) return a.unseen ? -1 : 1;
        const ao = isOpenTask(a), bo = isOpenTask(b);
        if (ao !== bo) return ao ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [tasks],
  );

  const openCount = useMemo(() => tasks.filter(isOpenTask).length, [tasks]);

  if (tasks.length === 0) return null;

  return (
    <PanelCard
      title="My Tasks"
      Icon={ClipboardList}
      color="#F97316"
      count={openCount}
      action={
        <Link href="/my-tasks" style={{ fontSize: 12, fontWeight: 600, color: "#3B82F6", textDecoration: "none" }}>
          View all
        </Link>
      }
    >
      <div>
          {sorted.map((t) => {
            const bookingLabel = [t.bookingNumber, t.customerName].filter(Boolean).join(" — ") || "Booking";
            // "Assign Task" from the booking's Itinerary table → "You have a new task for booking file …"
            // (clicking it opens that booking's Itinerary tab at the exact section).
            const section = isTaskSection(t.section) ? t.section : null;
            const sentByMe = t.relation === "assigned_by_me";
            const headline = isFinalBookingTask(t)
              ? t.title
              : section
              ? sentByMe
                ? `You assigned a ${TASK_SECTION_LABEL[section]} task for booking file ${t.bookingNumber ?? "—"}`
                : sectionTaskHeadline(t.bookingNumber)
              : t.title || "Task";
            return (
              <Link
                key={t.id}
                href={taskHref(t)}
                prefetch={false}
                style={{ display: "block", padding: "10px 16px", borderBottom: "1px solid #F8FAFC", textDecoration: "none", background: t.unseen ? "#FFF7ED" : "transparent" }}
              >
                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>
                    {headline}
                  </span>
                  {section && (
                    <span style={{ background: "#FFEDD5", color: "#C2410C", borderRadius: 20, padding: "1px 8px", fontSize: 10.5, fontWeight: 700 }}>
                      {TASK_SECTION_LABEL[section]}
                      {t.itineraryTitle ? ` · ${t.itineraryTitle}` : ""}
                    </span>
                  )}
                  {t.unseen && (
                    <span style={{ background: "#EF4444", color: "#fff", borderRadius: 20, padding: "1px 7px", fontSize: 9.5, fontWeight: 800, textTransform: "uppercase" }}>New</span>
                  )}
                  <TaskPill meta={TASK_STATUS[t.status] ?? TASK_STATUS.todo} />
                  <TaskPill meta={TASK_PRIORITY[t.priority] ?? TASK_PRIORITY.medium} />
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 10px", marginTop: 4, fontSize: 11.5, color: "#94A3B8" }}>
                  <span style={{ fontWeight: 600, color: "#64748B" }}>{bookingLabel}</span>
                  <span>{section && !sentByMe ? "Your department's task" : TASK_RELATION[t.relation]}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <MessageSquare size={11} /> {t.replyCount}
                  </span>
                </div>
                {/* Latest update on the task — e.g. "Priya changed Hotel X status: Pending → Confirmed". */}
                {t.lastActivity && (
                  <div
                    style={{
                      display: "flex", alignItems: "flex-start", gap: 6, marginTop: 6, padding: "4px 8px", borderRadius: 6, fontSize: 11.5,
                      background: t.unseen && !t.lastActivity.byMe ? "#FFEDD5" : "#F8FAFC",
                      color: t.unseen && !t.lastActivity.byMe ? "#9A3412" : "#64748B",
                      fontWeight: t.unseen && !t.lastActivity.byMe ? 600 : 400,
                    }}
                  >
                    <ArrowRightLeft size={11} style={{ marginTop: 2, flexShrink: 0 }} />
                    <span>
                      {t.lastActivity.kind === "message" && t.lastActivity.authorName
                        ? `${t.lastActivity.byMe ? "You" : t.lastActivity.authorName}: `
                        : ""}
                      {t.lastActivity.message}
                      <span style={{ marginLeft: 6, opacity: 0.7 }}>· {timeAgoShort(t.lastActivity.at)}</span>
                    </span>
                  </div>
                )}
              </Link>
            );
          })}
      </div>
    </PanelCard>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page: My Tasks (only if any) → the same bookings table as the Bookings page
// ─────────────────────────────────────────────────────────────────────────────

export default function DepartmentDashboardPage() {
  const qc = useQueryClient();
  // The refresh icon spins while anything is loading. That count is always 0 during server rendering but
  // can already be > 0 on the browser's first render, so only trust it after mount (avoids a hydration mismatch).
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const fetching = useIsFetching() > 0 && mounted;

  return (
    <div style={{ fontFamily: "'DM Sans', 'Segoe UI', sans-serif", padding: "28px 32px", maxWidth: 1280, margin: "0 auto" }}>
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>

      {/* ── Header ── */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: "#64748B18", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <LayoutGrid size={17} color="#64748B" />
            </div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: "#0F172A" }}>Department Dashboard</h1>
          </div>
          <p style={{ color: "#64748B", fontSize: 13, margin: 0 }}>Your tasks and the bookings you are working on.</p>
        </div>

        <button
          onClick={() => {
            qc.invalidateQueries({ queryKey: ["my-tasks"] });
            qc.invalidateQueries({ queryKey: ["bookings"] });
            qc.invalidateQueries({ queryKey: ["booking-suppliers"] });
          }}
          title="Refresh"
          style={{ width: 36, height: 36, borderRadius: 10, border: "1.5px solid #E2E8F0", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <RefreshCw size={14} color="#64748B" style={fetching ? { animation: "spin 1s linear infinite" } : undefined} />
        </button>
      </div>

      {/* ── Operation desk: bookings handed to the signed-in Operation member + their hand-off progress (Operation only) ── */}
      <OperationDeskPanel />

      {/* ── My Tasks (hidden when there are none) ── */}
      <TasksPanel />

      {/* ── Bookings — the very same table as the Bookings page ── */}
      <Can
        permission="bookings.view"
        fallback={
          <div style={{ textAlign: "center", padding: "48px 0", color: "#94A3B8", border: "2px dashed #E2E8F0", borderRadius: 16, fontSize: 13 }}>
            You don&apos;t have permission to view bookings.
          </div>
        }
      >
        <BookingsListSection />
      </Can>
    </div>
  );
}