"use client";

import React, { useEffect, useState } from "react";
import { ArrowUp, ArrowDown, X, Plus, Search, Loader2 } from "lucide-react";
import { itineraryApi } from "@/lib/api/itineraryApi";

// ─────────────────────────────────────────────────────────────────────────────
// BookingPackageMergePanel — Edit Booking's "Itineraries in This Booking" card.
//
// Fully controlled and instant: every action here changes the booking's day
// list straight away (the page auto-saves it and keeps an undo history), so
// there is no "Apply" / "Revert" step any more. Any itinerary can be removed —
// including the last one, which leaves an empty booking — and itineraries can
// be added at the start or the end and re-ordered freely. Merging individual
// days (including a shared arrival day between two itineraries) is done in the
// "Itinerary Days" list below, by picking exactly the days to merge.
// ─────────────────────────────────────────────────────────────────────────────

export interface MergePanelPackage {
  id: string;
  title: string;
  destination: string | null;
  /** Number of days on the booking that hold this itinerary's days or items. */
  numberOfDays: number;
  /** True for an itinerary that wasn't on the booking when it was first created. */
  isNew: boolean;
  /**
   * False for an itinerary that no longer owns any day of its own (all its days
   * were merged into other itineraries' days and only its items remain) — there
   * is no day block left to move, so the arrows are disabled.
   */
  movable?: boolean;
}

interface Props {
  packages: MergePanelPackage[];
  /** Total days currently on the booking (shown in the summary line). */
  totalDays: number;
  /** An itinerary is being loaded — buttons are disabled meanwhile. */
  busy: boolean;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (id: string) => void;
  onAdd: (itineraryId: string, position: "start" | "end") => void;
}

function positionLabel(index: number, total: number): { text: string; bg: string; fg: string } {
  if (total === 1) return { text: "Only", bg: "#DBEAFE", fg: "#1D4ED8" };
  if (index === 0) return { text: "First", bg: "#DCFCE7", fg: "#15803D" };
  if (index === total - 1) return { text: "Last", bg: "#FEE2E2", fg: "#B91C1C" };
  return { text: "Middle", bg: "#FEF3C7", fg: "#B45309" };
}

const iconBtn = (disabled: boolean): React.CSSProperties => ({
  width: 28, height: 28, borderRadius: 8, border: "1px solid #E2E8F0", background: "#fff",
  display: "flex", alignItems: "center", justifyContent: "center",
  cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.4 : 1, color: "#334155",
});

export function BookingPackageMergePanel({ packages, totalDays, busy, onMove, onRemove, onAdd }: Props) {
  const [search, setSearch] = useState("");
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // The result list only needs to exist while the box is being used.
  const showResults = focused || search.trim().length > 0 || packages.length === 0;

  // Debounced search over Verified & Locked itineraries — same source the New Booking picker uses.
  useEffect(() => {
    if (!showResults) return;
    let cancelled = false;
    const handle = setTimeout(() => {
      setSearching(true);
      itineraryApi
        .list({ isLocked: true, ...(search.trim() ? { search: search.trim() } : {}) })
        .then((data) => { if (!cancelled) { setResults(data ?? []); setSearchError(null); } })
        .catch((e: any) => { if (!cancelled) setSearchError(e?.message ?? "Failed to load itineraries"); })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [search, showResults]);

  const inBooking = new Set(packages.map((p) => p.id));
  const available = results.filter((r) => !inBooking.has(r.id)).slice(0, 8);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {packages.length === 0 ? (
        <div style={{ border: "1px dashed #CBD5E1", borderRadius: 12, padding: "14px 12px", fontSize: 12, color: "#64748B", textAlign: "center" }}>
          No itineraries on this booking right now. Search below to add one.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {packages.map((p, i) => {
            const pos = positionLabel(i, packages.length);
            const canMove = p.movable !== false;
            return (
              <div
                key={p.id}
                style={{
                  display: "flex", alignItems: "center", gap: 10,
                  border: "1px solid #E2E8F0", borderRadius: 12, padding: "10px 12px",
                  background: p.isNew ? "#F0F9FF" : "#fff",
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", padding: "3px 8px", borderRadius: 6, background: pos.bg, color: pos.fg, flexShrink: 0 }}>
                  {pos.text}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {i + 1}. {p.title}
                    {p.isNew && (
                      <span style={{ marginLeft: 8, fontSize: 9.5, fontWeight: 800, color: "#0369A1", background: "#E0F2FE", padding: "2px 6px", borderRadius: 5 }}>NEW</span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: "#94A3B8" }}>
                    {p.numberOfDays} day{p.numberOfDays === 1 ? "" : "s"} on this booking{p.destination ? ` · ${p.destination}` : ""}
                  </div>
                </div>
                <button type="button" title="Move earlier" disabled={busy || !canMove || i === 0} onClick={() => onMove(i, -1)} style={iconBtn(busy || !canMove || i === 0)}>
                  <ArrowUp size={14} />
                </button>
                <button type="button" title="Move later" disabled={busy || !canMove || i === packages.length - 1} onClick={() => onMove(i, 1)} style={iconBtn(busy || !canMove || i === packages.length - 1)}>
                  <ArrowDown size={14} />
                </button>
                <button type="button" title="Remove this itinerary from the booking" disabled={busy} onClick={() => onRemove(p.id)} style={{ ...iconBtn(busy), color: "#B91C1C" }}>
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ fontSize: 11.5, color: "#64748B" }}>
        {packages.length} itinerar{packages.length === 1 ? "y" : "ies"} · {totalDays} day{totalDays === 1 ? "" : "s"} on the booking · changes save automatically
      </div>

      {/* Add another itinerary */}
      <div style={{ borderTop: "1px solid #F1F5F9", paddingTop: 12 }}>
        <div style={{ position: "relative" }}>
          {searching
            ? <Loader2 size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", marginTop: -7, animation: "spin 1s linear infinite" }} />
            : <Search size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 200)}
            placeholder="Add an itinerary — search verified & locked itineraries…"
            style={{ width: "100%", height: 38, borderRadius: 10, border: "1px solid #E2E8F0", padding: "0 12px 0 34px", fontSize: 13, outline: "none", boxSizing: "border-box" }}
          />
        </div>

        {showResults && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto", marginTop: 8 }}>
            {searchError && <div style={{ fontSize: 12, color: "#B91C1C" }}>{searchError}</div>}
            {!searching && !searchError && !available.length && (
              <div style={{ fontSize: 12, color: "#94A3B8" }}>No more locked itineraries to add.</div>
            )}
            {available.map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #F1F5F9", borderRadius: 10, padding: "8px 10px" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</div>
                  <div style={{ fontSize: 11, color: "#94A3B8" }}>
                    {(r.numberOfDays ?? r.days?.length ?? "?")} days{r.destination ? ` · ${r.destination}` : ""}
                  </div>
                </div>
                <button
                  type="button" disabled={busy} onClick={() => onAdd(r.id, "start")}
                  style={{ fontSize: 11, fontWeight: 700, color: "#1D4ED8", background: "#EFF6FF", border: "none", borderRadius: 7, padding: "6px 9px", cursor: busy ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 4 }}
                >
                  <Plus size={11} /> At start
                </button>
                <button
                  type="button" disabled={busy} onClick={() => onAdd(r.id, "end")}
                  style={{ fontSize: 11, fontWeight: 700, color: "#1D4ED8", background: "#EFF6FF", border: "none", borderRadius: 7, padding: "6px 9px", cursor: busy ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 4 }}
                >
                  <Plus size={11} /> At end
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}