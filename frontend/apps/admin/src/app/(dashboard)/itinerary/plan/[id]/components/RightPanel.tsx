"use client";

// components/RightPanel.tsx
//
// Right-hand sidebar for the Itinerary Plan tab (section === "itinerary").
//
//   • Comment History card — every comment thread on this itinerary
//     (per-day + per-costing-item threads, same data CommentPopover uses)
//     flattened into one reverse-chronological feed, so the office can see
//     the full discussion history in one place instead of opening each
//     day's popover individually. Shares its react-query cache key with
//     CommentPopover, so posting here updates the little comment icons on
//     the day headers immediately, and vice versa.
//
//   • My Schedule card — the itinerary's actual day-by-day plan (every
//     hotel/transport/airline/guide/permit/activity selection), built from
//     the same live `days` data the center column renders. Clicking a day
//     jumps the center column to it via `onJumpToDay` (wired to the page's
//     existing `scrollToDay`).

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  History, Send, CheckCircle2, RotateCcw, CalendarClock, ChevronRight,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  itineraryCommentApi,
  type ItineraryComment,
  type ItineraryCommentMessage,
  type ItineraryCommentTarget,
} from "@/lib/api/itineraryCommentApi";
import { CommentPopover } from "../../../components/CommentPopover";
import { ItineraryDay } from "@/lib/api/itineraryApi";
import { buildDayScheduleItems } from "./ScheduleHelpers";
import { TYPE_META, DAY_COLORS } from "./types";

// ── Shared helpers (mirrors CommentPopover.tsx so every comment surface
// in the app reads the same way) ────────────────────────────────────────

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

/** The CommentPopover target that addresses exactly this thread. */
function threadToTarget(thread: ItineraryComment): ItineraryCommentTarget {
  if (thread.targetType === "day") {
    return { targetType: "day", dayNumber: thread.dayNumber };
  }
  return {
    targetType: "costing_item",
    itemType: thread.itemType as Exclude<ItineraryComment["itemType"], "">,
    itemKey: thread.itemKey,
    itemLabel: thread.itemLabel ?? undefined,
  };
}

interface FeedEntry {
  key: string;
  dayNumber: number;
  targetLabel: string;
  message: ItineraryCommentMessage;
  // Thread this message belongs to — the header "N open" badge counts THREADS
  // (same as the Verify & Lock gate), so each entry has to say which thread
  // it's in and whether that thread is still open, otherwise a lone open
  // thread is impossible to find in a feed that's mostly "resolved" notes.
  threadId: string;
  threadStatus: ItineraryComment["status"];
  isLatestInThread: boolean;
}

// ── CommentHistoryCard ───────────────────────────────────────────────────

function CommentHistoryCard({
  itineraryId, activeDay, onJumpToDay,
}: {
  itineraryId: string; activeDay: number; onJumpToDay: (dayNumber: number) => void;
}) {
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyThreadId, setBusyThreadId] = useState<string | null>(null);
  // "N open" badge → expands the list of threads that are still unresolved.
  const [showOpenList, setShowOpenList] = useState(false);

  const queryKey = ["itinerary-comments", itineraryId];
  const { data: comments = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => itineraryCommentApi.list(itineraryId),
    enabled: !!itineraryId,
  });

  const canComment = hasPermission("itinerary.edit");
  const invalidate = () => qc.invalidateQueries({ queryKey });

  const handlePost = async () => {
    if (!message.trim()) return;
    setBusy(true);
    try {
      await itineraryCommentApi.addComment(itineraryId, { targetType: "day", dayNumber: activeDay }, message.trim());
      setMessage("");
      invalidate();
    } catch (e: any) {
      toast({ title: "Failed to post comment", description: e?.response?.data?.message ?? e?.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  // Resolve / reopen a thread straight from the history feed. Costing-row
  // threads normally only have their resolve button on the Pricing tab, and a
  // thread whose costing row has since been renamed/removed has no icon
  // anywhere — without this, such a thread stays "open" forever, keeps the
  // badge lit and keeps blocking Verify & Lock with nothing to click.
  const handleThreadStatus = async (threadId: string, action: "resolve" | "reopen") => {
    setBusyThreadId(threadId);
    try {
      if (action === "resolve") await itineraryCommentApi.resolve(itineraryId, threadId);
      else await itineraryCommentApi.reopen(itineraryId, threadId);
      await invalidate();
    } catch (e: any) {
      toast({
        title: action === "resolve" ? "Failed to resolve" : "Failed to reopen",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      });
    } finally {
      setBusyThreadId(null);
    }
  };

  // Flatten every thread's messages into one reverse-chronological history feed.
  const feed: FeedEntry[] = comments
    .flatMap((thread: ItineraryComment) => {
      const msgs = thread.messages ?? [];
      return msgs.map((m, idx) => ({
        key: m.id,
        dayNumber: thread.targetType === "day" ? thread.dayNumber : (thread.dayNumber || activeDay),
        targetLabel: thread.targetType === "day" ? `Day ${thread.dayNumber}` : (thread.itemLabel || "Costing item"),
        message: m,
        threadId: thread.id,
        threadStatus: thread.status,
        isLatestInThread: idx === msgs.length - 1,
      }));
    })
    .sort((a, b) => new Date(b.message.createdAt).getTime() - new Date(a.message.createdAt).getTime());

  const openCount = comments.filter((c) => c.status === "open").length;

  // The threads behind the "N open" badge, newest activity first (the API
  // already returns them ordered by updatedAt DESC).
  const openThreads = comments.filter((c) => c.status === "open");

  // Nothing left to show once the last one is resolved — collapse the list so
  // it doesn't pop back open by itself if something is reopened later.
  useEffect(() => {
    if (openCount === 0) setShowOpenList(false);
  }, [openCount]);

  return (
    <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #F1F5F9", display: "flex", flexDirection: "column", maxHeight: 440, flexShrink: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", borderBottom: "1px solid #F8FAFC" }}>
        <div style={{ width: 30, height: 30, borderRadius: 9, background: "#EFF6FF", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <History size={15} color="#2563EB" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>Comment History</div>
          <div style={{ fontSize: 10.5, color: "#94A3B8" }}>
            {feed.length === 0 ? "No comments yet" : `${feed.length} comment${feed.length === 1 ? "" : "s"} · ${comments.length} thread${comments.length === 1 ? "" : "s"}`}
          </div>
        </div>
        {openCount > 0 && (
          <button
            type="button"
            onClick={() => setShowOpenList((v) => !v)}
            title={showOpenList ? "Hide the unresolved list" : "Show what's still unresolved"}
            aria-expanded={showOpenList}
            style={{
              fontSize: 10, fontWeight: 700, color: showOpenList ? "#fff" : "#DC2626",
              background: showOpenList ? "#DC2626" : "#FEF2F2", border: "none",
              borderRadius: 999, padding: "2px 8px", flexShrink: 0, cursor: "pointer",
            }}
          >
            {openCount} open
          </button>
        )}
      </div>

      {/* ── Unresolved threads ─────────────────────────────────────────────
          Each row is itself the trigger of that thread's own CommentPopover,
          so clicking it opens that exact comment thread (read, reply, mark
          resolved) — the same popover the day header / costing row icon opens. */}
      {showOpenList && openThreads.length > 0 && (
        <div style={{ borderBottom: "1px solid #F1F5F9", background: "#FFFBFB", padding: "8px 10px", display: "flex", flexDirection: "column", gap: 4, maxHeight: 190, overflowY: "auto", flexShrink: 0 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#B91C1C", textTransform: "uppercase", letterSpacing: "0.04em", padding: "0 4px 2px" }}>
            Not resolved yet — click one to open it
          </div>
          {openThreads.map((thread) => {
            const lastComment = [...(thread.messages ?? [])].reverse().find((m) => m.type === "comment") ?? thread.messages?.[thread.messages.length - 1];
            const label = thread.targetType === "day" ? `Day ${thread.dayNumber}` : (thread.itemLabel || "Costing item");
            return (
              <CommentPopover
                key={thread.id}
                itineraryId={itineraryId}
                target={threadToTarget(thread)}
                side="left"
                align="start"
                renderTrigger={() => (
                  <button
                    type="button"
                    title="Open this comment thread"
                    style={{
                      display: "flex", flexDirection: "column", gap: 2, width: "100%", textAlign: "left",
                      background: "#fff", border: "1px solid #FECACA", borderRadius: 10, padding: "6px 9px", cursor: "pointer",
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#DC2626", flexShrink: 0 }} />
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
                        {label}
                      </span>
                      {thread.targetType === "costing_item" && (
                        <span style={{ fontSize: 9.5, fontWeight: 600, color: "#64748B", background: "#F1F5F9", borderRadius: 999, padding: "0 6px", flexShrink: 0 }}>
                          {thread.itemType || "costing"}
                        </span>
                      )}
                      <span style={{ marginLeft: "auto", fontSize: 10, color: "#94A3B8", flexShrink: 0 }}>
                        {timeAgo(thread.updatedAt)}
                      </span>
                    </span>
                    {lastComment && (
                      <span style={{ fontSize: 11, color: "#64748B", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {lastComment.authorName ? `${lastComment.authorName}: ` : ""}{lastComment.text}
                      </span>
                    )}
                  </button>
                )}
              />
            );
          })}
        </div>
      )}

      <div style={{ flex: 1, overflowY: "auto", padding: "10px 14px", display: "flex", flexDirection: "column", gap: 12, minHeight: 80 }}>
        {isLoading && (
          <div style={{ fontSize: 12, color: "#94A3B8", textAlign: "center", padding: "16px 0" }}>Loading…</div>
        )}
        {!isLoading && feed.length === 0 && (
          <div style={{ fontSize: 12, color: "#94A3B8", textAlign: "center", padding: "16px 0", lineHeight: 1.5 }}>
            No comments yet.<br />Start a discussion on any day below.
          </div>
        )}
        {feed.map((entry) => {
          const isSystem = entry.message.type === "resolved" || entry.message.type === "reopened";
          const isOpenThread = entry.threadStatus === "open";
          return (
            <div key={entry.key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  onClick={() => onJumpToDay(entry.dayNumber || 1)}
                  style={{ fontSize: 10, fontWeight: 700, color: "#2563EB", background: "#EFF6FF", border: "none", borderRadius: 6, padding: "2px 7px", cursor: "pointer", minWidth: 0, maxWidth: "60%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                >
                  {entry.targetLabel}
                </button>
                {/* Status + action live on the newest message of each thread only,
                    so a thread shows exactly one badge however long it is. */}
                {entry.isLatestInThread && (
                  <>
                    <span style={{
                      fontSize: 9.5, fontWeight: 700, borderRadius: 999, padding: "1px 7px",
                      color: isOpenThread ? "#DC2626" : "#16A34A",
                      background: isOpenThread ? "#FEF2F2" : "#F0FDF4",
                    }}>
                      {isOpenThread ? "Open" : "Resolved"}
                    </span>
                    {canComment && (
                      <button
                        type="button"
                        disabled={busyThreadId === entry.threadId}
                        onClick={() => handleThreadStatus(entry.threadId, isOpenThread ? "resolve" : "reopen")}
                        style={{
                          marginLeft: "auto", fontSize: 10, fontWeight: 600, color: "#64748B",
                          background: "none", border: "none", padding: 0, textDecoration: "underline",
                          cursor: busyThreadId === entry.threadId ? "not-allowed" : "pointer",
                          opacity: busyThreadId === entry.threadId ? 0.5 : 1,
                        }}
                      >
                        {isOpenThread ? "Mark resolved" : "Reopen"}
                      </button>
                    )}
                  </>
                )}
              </div>
              {isSystem ? (
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: entry.message.type === "resolved" ? "#16A34A" : "#B45309" }}>
                  {entry.message.type === "resolved" ? <CheckCircle2 size={12} /> : <RotateCcw size={12} />}
                  <span style={{ fontWeight: 600 }}>{entry.message.authorName || "Someone"}</span>
                  <span>{entry.message.text}</span>
                  <span style={{ marginLeft: "auto", color: "#CBD5E1" }}>{timeAgo(entry.message.createdAt)}</span>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8 }}>
                  <div style={{ width: 22, height: 22, borderRadius: "50%", background: "#EFF6FF", color: "#2563EB", fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {initials(entry.message.authorName || "?")}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: "#1E293B" }}>{entry.message.authorName || "Someone"}</span>
                      <span style={{ fontSize: 10, color: "#94A3B8" }}>{timeAgo(entry.message.createdAt)}</span>
                    </div>
                    <p style={{ fontSize: 12.5, color: "#334155", margin: "2px 0 0", whiteSpace: "pre-wrap" }}>{entry.message.text}</p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {canComment && (
        <div style={{ borderTop: "1px solid #F8FAFC", padding: "10px 14px", display: "flex", gap: 6, flexShrink: 0 }}>
          <textarea
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={`Comment on Day ${activeDay}…`}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handlePost();
              }
            }}
            style={{ flex: 1, resize: "none", fontSize: 12.5, border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 8px", outline: "none", fontFamily: "inherit" }}
          />
          <button
            onClick={handlePost}
            disabled={busy || !message.trim()}
            title="Post comment"
            style={{
              alignSelf: "flex-end", width: 30, height: 30, borderRadius: 8, border: "none",
              background: "#2563EB", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
              cursor: busy || !message.trim() ? "not-allowed" : "pointer", opacity: busy || !message.trim() ? 0.5 : 1,
              flexShrink: 0,
            }}
          >
            <Send size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

// ── ScheduleCard ─────────────────────────────────────────────────────────

function ScheduleCard({
  days, activeDay, onJumpToDay,
}: {
  days: ItineraryDay[]; activeDay: number; onJumpToDay: (dayNumber: number) => void;
}) {
  return (
    <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #F1F5F9", display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", borderBottom: "1px solid #F8FAFC", flexShrink: 0 }}>
        <div style={{ width: 30, height: 30, borderRadius: 9, background: "#F0FDF4", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <CalendarClock size={15} color="#16A34A" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>My Schedule</div>
          <div style={{ fontSize: 10.5, color: "#94A3B8" }}>Full plan across all {days.length} day{days.length === 1 ? "" : "s"}</div>
        </div>
      </div>

      <div style={{ padding: "8px 10px 12px", display: "flex", flexDirection: "column", gap: 2, overflowY: "auto", flex: 1, minHeight: 0 }}>
        {days.length === 0 && (
          <div style={{ fontSize: 12, color: "#94A3B8", textAlign: "center", padding: "16px 0" }}>No days planned yet.</div>
        )}
        {days.map((day) => {
          const items = buildDayScheduleItems(day);
          const color = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
          const isActive = day.dayNumber === activeDay;
          return (
            <div key={day.dayNumber} style={{ borderRadius: 12, background: isActive ? "#F8FAFC" : "transparent", padding: 8 }}>
              <button
                onClick={() => onJumpToDay(day.dayNumber)}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", cursor: "pointer", padding: 0, textAlign: "left", marginBottom: items.length ? 6 : 0 }}
              >
                <div style={{ width: 22, height: 22, borderRadius: 7, background: color.accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, flexShrink: 0 }}>
                  {day.dayNumber}
                </div>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {day.title || `Day ${day.dayNumber}`}
                </span>
                <span style={{ fontSize: 10, color: "#94A3B8", fontWeight: 600, flexShrink: 0 }}>
                  {items.length} item{items.length === 1 ? "" : "s"}
                </span>
                <ChevronRight size={13} color="#CBD5E1" style={{ flexShrink: 0 }} />
              </button>
              {items.length === 0 ? (
                <div style={{ fontSize: 11, color: "#CBD5E1", paddingLeft: 30 }}>Nothing planned yet</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingLeft: 30 }}>
                  {items.map((it) => {
                    const meta = TYPE_META[it.type];
                    return (
                      <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <span style={{ fontSize: 9, fontWeight: 700, color: meta.text, background: meta.bg, borderRadius: 5, padding: "1px 6px", flexShrink: 0 }}>
                          {meta.label}
                        </span>
                        <span style={{ fontSize: 12, color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {it.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── RightPanel ────────────────────────────────────────────────────────────

export function RightPanel({
  itineraryId, days, activeDay, onJumpToDay,
}: {
  itineraryId: string;
  days: ItineraryDay[];
  activeDay: number;
  onJumpToDay: (dayNumber: number) => void;
}) {
  return (
    <aside
      style={{
        width: 340, flexShrink: 0, borderLeft: "1px solid #F1F5F9", background: "#F8FAFC",
        display: "flex", flexDirection: "column", overflowY: "auto", padding: 16, gap: 16, height: "100%",
      }}
    >
      <CommentHistoryCard itineraryId={itineraryId} activeDay={activeDay} onJumpToDay={onJumpToDay} />
      <ScheduleCard days={days} activeDay={activeDay} onJumpToDay={onJumpToDay} />
    </aside>
  );
}