"use client";

import React, { useEffect, useState } from "react";
import { ArrowUp, ArrowDown, X, Plus, Search, Loader2, RotateCcw, CheckCircle2, CornerDownRight } from "lucide-react";
import { itineraryApi } from "@/lib/api/itineraryApi";

// ─────────────────────────────────────────────────────────────────────────────
// BookingPackageMergePanel — Edit Booking's "Add / Merge Itineraries" card.
//
// Fully controlled: the parent (bookings/[id]/edit/page.tsx) owns the draft
// order and does the actual combine when "Apply" is pressed. This component
// only renders the ordered list (First / Middle / Last), the reorder / remove /
// overlap controls and a search box over Verified & Locked itineraries.
// ─────────────────────────────────────────────────────────────────────────────

export interface MergePanelPackage {
  id: string;
  title: string;
  destination: string | null;
  numberOfDays: number;
  /** Resolved "Day 1 continues the previous package's last day" flag (always false for the first package). */
  overlap: boolean;
  /** True for a package that isn't on the saved booking yet. */
  isNew: boolean;
}

interface Props {
  packages: MergePanelPackage[];
  /** Draft differs from what's currently applied on the page → "Apply" is enabled. */
  draftDirty: boolean;
  /** What's applied on the page differs from what's saved on the booking. */
  appliedDiffersFromSaved: boolean;
  busy: boolean;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (id: string) => void;
  onToggleOverlap: (id: string, value: boolean) => void;
  onAdd: (itineraryId: string, position: "start" | "end") => void;
  onApply: () => void;
  onRevert: () => void;
}

function positionLabel(index: number, total: number): { text: string; bg: string; fg: string } {
  if (index === 0) return { text: "First", bg: "#DCFCE7", fg: "#15803D" };
  if (index === total - 1) return { text: "Last", bg: "#FEE2E2", fg: "#B91C1C" };
  return { text: "Middle", bg: "#FEF3C7", fg: "#B45309" };
}

const iconBtn = (disabled: boolean): React.CSSProperties => ({
  width: 28, height: 28, borderRadius: 8, border: "1px solid #E2E8F0", background: "#fff",
  display: "flex", alignItems: "center", justifyContent: "center",
  cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.4 : 1, color: "#334155",
});

export function BookingPackageMergePanel({
  packages, draftDirty, appliedDiffersFromSaved, busy,
  onMove, onRemove, onToggleOverlap, onAdd, onApply, onRevert,
}: Props) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Debounced search over Verified & Locked itineraries — same source the New Booking picker uses.
  useEffect(() => {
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
  }, [search]);

  const inDraft = new Set(packages.map((p) => p.id));
  const available = results.filter((r) => !inDraft.has(r.id)).slice(0, 8);
  const totalDays = packages.reduce((sum, p) => sum + p.numberOfDays, 0) - packages.filter((p, i) => i > 0 && p.overlap).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Ordered list */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {packages.map((p, i) => {
          const pos = positionLabel(i, packages.length);
          return (
            <div key={p.id} style={{ border: "1px solid #E2E8F0", borderRadius: 12, padding: "10px 12px", background: p.isNew ? "#F0F9FF" : "#fff" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", padding: "3px 8px", borderRadius: 6, background: pos.bg, color: pos.fg, flexShrink: 0 }}>
                  {packages.length === 1 ? "Only" : pos.text}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {i + 1}. {p.title}
                    {p.isNew && <span style={{ marginLeft: 8, fontSize: 9.5, fontWeight: 800, color: "#0369A1", background: "#E0F2FE", padding: "2px 6px", borderRadius: 5 }}>NEW</span>}
                  </div>
                  <div style={{ fontSize: 11, color: "#94A3B8" }}>
                    {p.numberOfDays} day{p.numberOfDays === 1 ? "" : "s"}{p.destination ? ` · ${p.destination}` : ""}
                  </div>
                </div>
                <button type="button" title="Move earlier" disabled={busy || i === 0} onClick={() => onMove(i, -1)} style={iconBtn(busy || i === 0)}><ArrowUp size={14} /></button>
                <button type="button" title="Move later" disabled={busy || i === packages.length - 1} onClick={() => onMove(i, 1)} style={iconBtn(busy || i === packages.length - 1)}><ArrowDown size={14} /></button>
                <button type="button" title="Remove from booking" disabled={busy || packages.length <= 1} onClick={() => onRemove(p.id)} style={{ ...iconBtn(busy || packages.length <= 1), color: "#B91C1C" }}><X size={14} /></button>
              </div>
              {i > 0 && (
                <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, marginLeft: 2, fontSize: 11.5, color: "#475569", cursor: "pointer" }}>
                  <CornerDownRight size={12} color="#94A3B8" />
                  <input type="checkbox" checked={p.overlap} disabled={busy} onChange={(e) => onToggleOverlap(p.id, e.target.checked)} />
                  Day 1 is the same calendar day as the previous package&apos;s last day (shared arrival day)
                </label>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 11.5, color: "#64748B" }}>
          {packages.length} package{packages.length === 1 ? "" : "s"} · {totalDays} day{totalDays === 1 ? "" : "s"} combined
        </span>
        <div style={{ flex: 1 }} />
        {(appliedDiffersFromSaved || draftDirty) && (
          <button type="button" onClick={onRevert} disabled={busy}
            style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#334155", background: "#F1F5F9", border: "none", borderRadius: 8, padding: "7px 12px", cursor: "pointer" }}>
            <RotateCcw size={13} /> Revert to saved
          </button>
        )}
        <button type="button" onClick={onApply} disabled={busy || !draftDirty}
          style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#fff", background: draftDirty ? "#1D4ED8" : "#CBD5E1", border: "none", borderRadius: 8, padding: "7px 14px", cursor: draftDirty && !busy ? "pointer" : "not-allowed" }}>
          {busy ? <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> : <CheckCircle2 size={13} />}
          Apply arrangement
        </button>
      </div>
      {(draftDirty || appliedDiffersFromSaved) && (
        <div style={{ fontSize: 11, color: "#B45309" }}>
          {draftDirty
            ? "Not applied yet — press “Apply arrangement” to update the days and costing below."
            : "Applied — click “Save Changes” at the top to store the new package order on the booking."}
        </div>
      )}

      {/* Add another package */}
      <div style={{ borderTop: "1px solid #F1F5F9", paddingTop: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 8 }}>
          Add another itinerary (Verified &amp; Locked only)
        </div>
        <div style={{ position: "relative", marginBottom: 8 }}>
          <Search size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search itineraries by title, destination…"
            style={{ width: "100%", height: 38, borderRadius: 10, border: "1px solid #E2E8F0", padding: "0 12px 0 34px", fontSize: 13, outline: "none", boxSizing: "border-box" }}
          />
        </div>
        {searchError && <div style={{ fontSize: 12, color: "#B91C1C" }}>{searchError}</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto" }}>
          {searching && <div style={{ fontSize: 12, color: "#94A3B8" }}>Searching…</div>}
          {!searching && !available.length && <div style={{ fontSize: 12, color: "#94A3B8" }}>No more locked itineraries to add.</div>}
          {available.map((r) => (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #F1F5F9", borderRadius: 10, padding: "8px 10px" }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</div>
                <div style={{ fontSize: 11, color: "#94A3B8" }}>
                  {(r.numberOfDays ?? r.days?.length ?? "?")} days{r.destination ? ` · ${r.destination}` : ""}
                </div>
              </div>
              <button type="button" disabled={busy} onClick={() => onAdd(r.id, "start")}
                style={{ fontSize: 11, fontWeight: 700, color: "#1D4ED8", background: "#EFF6FF", border: "none", borderRadius: 7, padding: "6px 9px", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                <Plus size={11} /> At start
              </button>
              <button type="button" disabled={busy} onClick={() => onAdd(r.id, "end")}
                style={{ fontSize: 11, fontWeight: 700, color: "#1D4ED8", background: "#EFF6FF", border: "none", borderRadius: 7, padding: "6px 9px", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                <Plus size={11} /> At end
              </button>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 8 }}>
          Added packages can be moved anywhere in the order above (first, middle or last) before you apply.
        </div>
      </div>
    </div>
  );
}