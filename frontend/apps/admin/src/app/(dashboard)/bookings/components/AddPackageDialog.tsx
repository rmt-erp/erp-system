"use client";

import React, { useEffect, useState } from "react";
import { Loader2, PackagePlus, Plus, Search, X } from "lucide-react";
import { itineraryApi } from "@/lib/api/itineraryApi";

// ─────────────────────────────────────────────────────────────────────────────
// AddPackageDialog — opened by the "Add package" button on a booking day.
//
// Lists every Verified & Locked itinerary (the same source the New Booking
// picker and the Edit page's "Itineraries in This Booking" panel use) and
// hands the chosen one back. The caller does the actual merge — see
// `insertItineraryAtDay` in bookings/[id]/edit/components/booking-days.ts:
//   • the package's Day 1 merges into the day this was opened from,
//   • its remaining days follow as new days right after it,
//   • the booking's later days move down.
// ─────────────────────────────────────────────────────────────────────────────

interface Props {
  /** The booking day the package is being added to. */
  dayNumber: number;
  /** Itineraries already on the booking — hidden so one can't be added twice. */
  excludeIds: string[];
  /** The chosen itinerary is being loaded / merged — buttons are disabled meanwhile. */
  busy: boolean;
  /** Error from the last attempt (shown inside the dialog). */
  error: string | null;
  onClose: () => void;
  onPick: (itineraryId: string) => void;
}

export function AddPackageDialog({ dayNumber, excludeIds, busy, error, onClose, onPick }: Props) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Debounced search over Verified & Locked itineraries.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const handle = setTimeout(() => {
      itineraryApi
        .list({ isLocked: true, ...(search.trim() ? { search: search.trim() } : {}) })
        .then((data) => {
          if (cancelled) return;
          setResults(data ?? []);
          setLoadError(null);
        })
        .catch((e: any) => {
          if (!cancelled) setLoadError(e?.message ?? "Failed to load itineraries");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, search ? 300 : 0);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [search]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const exclude = new Set(excludeIds);
  const available = results.filter((r) => !exclude.has(r.id));

  return (
    <div
      onClick={() => {
        if (!busy) onClose();
      }}
      style={{
        position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,0.45)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add a package"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff", borderRadius: 16, width: "100%", maxWidth: 520, maxHeight: "88vh",
          display: "flex", flexDirection: "column", boxShadow: "0 20px 50px rgba(15,23,42,0.25)",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, padding: "16px 18px 8px" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 800, color: "#0F172A" }}>
              <PackagePlus size={16} color="#2563EB" /> Add package to Day {dayNumber}
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4, lineHeight: 1.45 }}>
              Day 1 of the package is merged into Day {dayNumber}. Its other days are added right after it
              (Day {dayNumber + 1}, {dayNumber + 2}…) and your later days move down.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            style={{ border: "none", background: "transparent", color: "#94A3B8", cursor: busy ? "not-allowed" : "pointer", padding: 2 }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: "6px 18px 8px" }}>
          <div style={{ position: "relative" }}>
            {loading ? (
              <Loader2 size={14} color="#94A3B8" className="animate-spin" style={{ position: "absolute", left: 12, top: "50%", marginTop: -7 }} />
            ) : (
              <Search size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
            )}
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search locked itineraries…"
              style={{ width: "100%", height: 38, borderRadius: 10, border: "1px solid #E2E8F0", padding: "0 12px 0 34px", fontSize: 13, outline: "none", boxSizing: "border-box" }}
            />
          </div>
        </div>

        <div style={{ padding: "0 18px 4px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 6, minHeight: 120 }}>
          {(loadError || error) && (
            <div style={{ fontSize: 12, color: "#B91C1C", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 10, padding: "8px 12px" }}>
              {error ?? loadError}
            </div>
          )}
          {!loading && !loadError && available.length === 0 && (
            <div style={{ fontSize: 12, color: "#94A3B8", padding: "18px 0", textAlign: "center" }}>
              {results.length > 0 ? "Every matching locked itinerary is already on this booking." : "No locked itineraries found."}
            </div>
          )}
          {available.map((r) => {
            const n = r.numberOfDays ?? r.days?.length;
            return (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid #F1F5F9", borderRadius: 10, padding: "9px 10px" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</div>
                  <div style={{ fontSize: 11, color: "#94A3B8" }}>
                    {n ?? "?"} day{n === 1 ? "" : "s"}
                    {r.destination ? ` · ${r.destination}` : ""}
                    {typeof n === "number" && n > 1 ? ` · adds ${n - 1} new day${n - 1 === 1 ? "" : "s"}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onPick(r.id)}
                  style={{
                    display: "flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700,
                    color: "#1D4ED8", background: "#EFF6FF", border: "none", borderRadius: 8, padding: "7px 11px",
                    cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.6 : 1, flexShrink: 0,
                  }}
                >
                  {busy ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} />} Add
                </button>
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", padding: "10px 18px 14px" }}>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            style={{ fontSize: 12, fontWeight: 700, color: "#475569", background: "#F1F5F9", border: "none", borderRadius: 8, padding: "8px 14px", cursor: busy ? "not-allowed" : "pointer" }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}