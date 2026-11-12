"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Briefcase, Send } from "lucide-react";
import { myTasksApi, type MyTask } from "@/lib/api/myTaskApi";
import { useAuthStore } from "@/store/auth.store";
import { useIsOperation } from "@/hooks/use-operation-access";
import {
  OPERATION_HANDOFF_SECTIONS,
  TASK_SECTION_LABEL,
  communicationTaskHref,
  type TaskSection,
} from "@/lib/task-sections";

/**
 * The Operation Team's own view of the Department Dashboard: "Operation desk".
 *
 * One row per booking Sales has handed to the signed-in Operation member (an OPEN "Operation Team" task), with the
 * hand-off progress to Reservation, Transport, Ticketing and Permit — "Not sent yet" until the member sends the request,
 * then the department's own status ("To do", "On going", "Confirmed" …) and finally "Resolved".
 *
 * Built only from the "My Tasks" list (the same cached query as the My Tasks panel), so it costs no extra request.
 * Renders NOTHING for anyone who is not an Operation member, while loading, or when no booking has been handed over.
 */

const HANDOFF_LABEL: Record<string, string> = {
  stay: "Reservation",
  transport: "Transport",
  flight: "Ticketing",
  permit: "Permit",
};

type ChipTone = { bg: string; text: string };
const TONE_NONE: ChipTone = { bg: "#FFF7ED", text: "#C2410C" };
const TONE_SENT: ChipTone = { bg: "#F1F5F9", text: "#64748B" };
const TONE_ONGOING: ChipTone = { bg: "#EFF6FF", text: "#2563EB" };
const TONE_GOOD: ChipTone = { bg: "#ECFDF5", text: "#059669" };
const TONE_WAIT: ChipTone = { bg: "#FFFBEB", text: "#B45309" };
const TONE_BAD: ChipTone = { bg: "#FFF1F2", text: "#E11D48" };

const isOpen = (t: Pick<MyTask, "status">) => t.status !== "done" && t.status !== "cancelled";

/** What a hand-off chip says, from the requests this member sent for one section of one booking. */
function handoffState(requests: MyTask[]): { label: string; tone: ChipTone } {
  const live = requests.filter((t) => t.status !== "cancelled");
  if (live.length === 0) return { label: "Not sent yet", tone: TONE_NONE };
  const open = live.filter(isOpen).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  if (open.length === 0) return { label: "Resolved", tone: TONE_GOOD };
  switch (open[0].status) {
    case "in_progress":
      return { label: "On going", tone: TONE_ONGOING };
    case "confirmed":
      return { label: "Confirmed", tone: TONE_GOOD };
    case "waitlisted":
      return { label: "Waitlisted", tone: TONE_WAIT };
    case "not_confirmed":
      return { label: "Not able to confirm", tone: TONE_BAD };
    default:
      return { label: "Sent", tone: TONE_SENT };
  }
}

export function OperationDeskPanel() {
  const isOperation = useIsOperation();
  const userId = useAuthStore((s) => s.user?.id ?? null);

  const { data: tasks = [] } = useQuery({
    queryKey: ["my-tasks", "list"],
    queryFn: () => myTasksApi.list(),
    enabled: isOperation,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const rows = useMemo(() => {
    if (!isOperation) return [];
    // Hand-off requests this member sent, grouped by booking.
    const sentByBooking = new Map<string, MyTask[]>();
    for (const t of tasks) {
      if (!t.section || t.section === "operation") continue;
      if (!userId || t.authorId !== userId) continue;
      sentByBooking.set(t.bookingId, [...(sentByBooking.get(t.bookingId) ?? []), t]);
    }
    return tasks
      .filter((t) => {
        if (t.section !== "operation" || !isOpen(t)) return false;
        const named = (t.assignees ?? []).length > 0;
        // Named on the task, or nobody named (then it is the whole Operation department's).
        return named ? !!userId && t.assignees.some((a) => a.id === userId) : t.relation !== "assigned_by_me";
      })
      .map((task) => {
        const sent = sentByBooking.get(task.bookingId) ?? [];
        const chips = OPERATION_HANDOFF_SECTIONS.map((section: TaskSection) => ({
          section,
          ...handoffState(sent.filter((r) => r.section === section)),
        }));
        return { task, chips, waiting: chips.filter((c) => c.label === "Not sent yet").length };
      })
      .sort(
        (a, b) =>
          Number(b.task.unseen) - Number(a.task.unseen) ||
          b.waiting - a.waiting ||
          new Date(b.task.updatedAt).getTime() - new Date(a.task.updatedAt).getTime(),
      );
  }, [isOperation, tasks, userId]);

  if (!isOperation || rows.length === 0) return null;

  const totalWaiting = rows.reduce((n, r) => n + r.waiting, 0);

  return (
    <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #F1F5F9", marginBottom: 20, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: "12px 16px", borderBottom: "1px solid #F1F5F9" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 26, height: 26, borderRadius: 8, background: "#6366F118", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Briefcase size={13} color="#6366F1" />
          </div>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>Operation desk</span>
          <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B", background: "#F1F5F9", borderRadius: 20, padding: "1px 8px" }}>{rows.length}</span>
        </div>
        <span style={{ fontSize: 11.5, color: totalWaiting > 0 ? "#C2410C" : "#059669", fontWeight: 600 }}>
          {totalWaiting > 0
            ? `${totalWaiting} request${totalWaiting === 1 ? "" : "s"} still to send to departments`
            : "Every department has been sent its request"}
        </span>
      </div>

      <div style={{ maxHeight: 360, overflowY: "auto" }}>
        {rows.map(({ task, chips }) => {
          const label = [task.bookingNumber, task.customerName].filter(Boolean).join(" — ") || "Booking";
          return (
            <div key={task.id} style={{ padding: "10px 16px", borderBottom: "1px solid #F8FAFC", background: task.unseen ? "#FFF7ED" : "transparent" }}>
              <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, justifyContent: "space-between" }}>
                <div style={{ minWidth: 0 }}>
                  <Link
                    href={`/bookings/${task.bookingId}?tab=itinerary`}
                    prefetch={false}
                    style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", textDecoration: "none" }}
                  >
                    {label}
                  </Link>
                  <div style={{ fontSize: 11.5, color: "#94A3B8", marginTop: 2 }}>
                    Handed over by {task.authorName || "Sales"}
                    {task.unseen && (
                      <span style={{ marginLeft: 8, background: "#EF4444", color: "#fff", borderRadius: 20, padding: "1px 7px", fontSize: 9.5, fontWeight: 800, textTransform: "uppercase" }}>New</span>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10, fontSize: 11.5 }}>
                  <Link href={communicationTaskHref(task.bookingId, task.id)} prefetch={false} style={{ color: "#3B82F6", fontWeight: 600, textDecoration: "none" }}>
                    Chat with Sales
                  </Link>
                  <Link href={`/bookings/${task.bookingId}?tab=itinerary`} prefetch={false} style={{ color: "#3B82F6", fontWeight: 600, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <Send size={11} /> Send requests
                  </Link>
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {chips.map((c) => (
                  <span
                    key={c.section}
                    title={`${HANDOFF_LABEL[c.section] ?? TASK_SECTION_LABEL[c.section]}: ${c.label}`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 9px", borderRadius: 20, background: c.tone.bg, color: c.tone.text, fontSize: 10.5, fontWeight: 700 }}
                  >
                    {HANDOFF_LABEL[c.section] ?? TASK_SECTION_LABEL[c.section]}
                    <span style={{ fontWeight: 600, opacity: 0.85 }}>· {c.label}</span>
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}