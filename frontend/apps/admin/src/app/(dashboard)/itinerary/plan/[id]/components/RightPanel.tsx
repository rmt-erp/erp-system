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

import { useState } from "react";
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
} from "@/lib/api/itineraryCommentApi";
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

interface FeedEntry {
  key: string;
  dayNumber: number;
  targetLabel: string;
  message: ItineraryCommentMessage;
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

  // Flatten every thread's messages into one reverse-chronological history feed.
  const feed: FeedEntry[] = comments
    .flatMap((thread: ItineraryComment) =>
      thread.messages.map((m) => ({
        key: m.id,
        dayNumber: thread.targetType === "day" ? thread.dayNumber : (thread.dayNumber || activeDay),
        targetLabel: thread.targetType === "day" ? `Day ${thread.dayNumber}` : (thread.itemLabel || "Costing item"),
        message: m,
      })),
    )
    .sort((a, b) => new Date(b.message.createdAt).getTime() - new Date(a.message.createdAt).getTime());

  const openCount = comments.filter((c) => c.status === "open").length;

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
          <span style={{ fontSize: 10, fontWeight: 700, color: "#DC2626", background: "#FEF2F2", borderRadius: 999, padding: "2px 8px", flexShrink: 0 }}>
            {openCount} open
          </span>
        )}
      </div>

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
          return (
            <div key={entry.key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <button
                onClick={() => onJumpToDay(entry.dayNumber || 1)}
                style={{ alignSelf: "flex-start", fontSize: 10, fontWeight: 700, color: "#2563EB", background: "#EFF6FF", border: "none", borderRadius: 6, padding: "2px 7px", cursor: "pointer" }}
              >
                {entry.targetLabel}
              </button>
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