"use client";

import React, { useState } from "react";
import { X, Check, UserCog } from "lucide-react";
import { ItineraryTourLeaderRoom, buildOptimalTourLeaderRooms, sanitizeTourLeaderRooms } from "../../../components/types";
import { InventoryRoomType, HotelCapacityTier } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// TourLeaderRoomModal
//
// Popup shown after the user sets "No. of Tour Leaders". Lets them pick which
// room capacity tier(s) cover the tour leader(s) — e.g. Capacity 1, Capacity 2,
// Capacity 3 — sourced from the same global Room Types inventory used for
// hotel room assignment. Quantities are AUTO-COMPUTED from the selected
// capacity tier(s) + tour leader count (largest tier filled first, remainder
// rounded up on the smallest selected tier) so there's no manual quantity
// entry and no risk of over/under-counting rooms. Quantities are
// capacity-driven (not tied to one specific hotel) since the same config is
// re-applied against whichever hotel is booked on each day in the costing
// sheet.
// ─────────────────────────────────────────────────────────────────────────────

interface TourLeaderRoomModalProps {
  inventoryRoomTypes: InventoryRoomType[];
  /** Capacity tiers sourced from the itinerary's actual booked hotels (costing
   * hotel section) — the real rooms/prices already selected. When this has
   * entries, it takes priority over inventoryRoomTypes so the tour leader's
   * "Capacity 1" / "Capacity 2" picks resolve to the exact same room the
   * costing sheet will use, instead of a disconnected global list. */
  hotelCapacityTiers?: HotelCapacityTier[];
  tourLeaderCount: number;
  initialRooms: ItineraryTourLeaderRoom[];
  onSave: (rooms: ItineraryTourLeaderRoom[]) => void;
  onClose: () => void;
}

export function TourLeaderRoomModal({
  inventoryRoomTypes,
  hotelCapacityTiers = [],
  tourLeaderCount,
  initialRooms,
  onSave,
  onClose,
}: TourLeaderRoomModalProps) {
  // Prefer real capacity tiers sourced from the booked hotels' costing data
  // (the exact rooms/prices already selected in the costing hotel section).
  // Only fall back to the abstract global Room Types list when no hotel has
  // been booked yet (e.g. itinerary has no days/hotels assigned at all).
  const usingHotelTiers = hotelCapacityTiers.length > 0;

  // De-dupe inventory room types by capacity — show one chip per distinct
  // capacity tier (Capacity 1, Capacity 2, Capacity 3…), using the first
  // matching room type name as the representative label/value.
  const capacityTiers = React.useMemo(() => {
    if (usingHotelTiers) {
      return hotelCapacityTiers
        .filter((t) => t.capacity != null && t.capacity > 0)
        .sort((a, b) => a.capacity - b.capacity)
        .map((t) => ({ capacity: t.capacity, name: t.roomTypeName, isAssigned: t.isAssigned, vendorName: t.vendorName }));
    }
    const byCap = new Map<number, InventoryRoomType>();
    for (const rt of inventoryRoomTypes) {
      if (rt.capacity == null || rt.capacity <= 0) continue;
      if (!byCap.has(rt.capacity)) byCap.set(rt.capacity, rt);
    }
    return Array.from(byCap.values())
      .sort((a, b) => (a.capacity ?? 0) - (b.capacity ?? 0))
      .map((rt) => ({ capacity: rt.capacity ?? 1, name: rt.name, isAssigned: false, vendorName: undefined as string | undefined }));
  }, [usingHotelTiers, hotelCapacityTiers, inventoryRoomTypes]);

  const capacityToRoomTypeName = React.useMemo(() => {
    const m = new Map<number, string>();
    for (const rt of capacityTiers) m.set(rt.capacity, rt.name);
    return m;
  }, [capacityTiers]);

  // Only the SELECTION (which capacity tiers are chosen) is user-driven.
  // Quantities are always re-derived from selectedCaps + tourLeaderCount.
  const [selectedCaps, setSelectedCaps] = useState<number[]>(() => {
    const clean = sanitizeTourLeaderRooms(initialRooms);
    return clean.length > 0 ? clean.map((r) => r.capacity) : [];
  });

  const rooms = React.useMemo(
    () => buildOptimalTourLeaderRooms(selectedCaps, tourLeaderCount, capacityToRoomTypeName),
    [selectedCaps, tourLeaderCount, capacityToRoomTypeName],
  );

  // Recompute happens automatically: `rooms` is derived from
  // selectedCaps + tourLeaderCount via the memo above, so adjusting the
  // tour leader count (even while this modal is open) keeps quantities correct.

  const isSelected = (capacity: number) => selectedCaps.includes(capacity);
  const getQty = (capacity: number) => rooms.find((r) => r.capacity === capacity)?.quantity ?? 0;

  const toggleTier = (rt: { capacity: number }) => {
    const cap = rt.capacity;
    setSelectedCaps((prev) =>
      prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap],
    );
  };

  const totalCovered = rooms.reduce((sum, r) => sum + r.quantity * r.capacity, 0);
  const isValid = rooms.length > 0 && totalCovered >= tourLeaderCount;

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 100,
        display: "flex", alignItems: "center", justifyContent: "center",
        background: "rgba(15,23,42,0.45)", backdropFilter: "blur(4px)",
      }}
    >
      <div
        style={{
          background: "#fff", borderRadius: 20, width: 440,
          boxShadow: "0 24px 80px rgba(0,0,0,0.18)", overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "18px 20px 14px", borderBottom: "1px solid #F1F5F9",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 30, height: 30, borderRadius: 9, background: "#EEF2FF", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <UserCog size={15} color="#4F46E5" />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#0F172A" }}>Room Type for Tour Leader</div>
              <div style={{ fontSize: 11, color: "#94A3B8" }}>
                {tourLeaderCount} tour leader{tourLeaderCount !== 1 ? "s" : ""} to accommodate
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ border: "none", background: "none", cursor: "pointer", color: "#94A3B8", display: "flex" }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: "16px 20px 8px" }}>
          {capacityTiers.length === 0 ? (
            <div style={{ fontSize: 12, color: "#94A3B8", padding: "12px 0", textAlign: "center" }}>
              No room types found yet. Assign a hotel & room in the costing section first, or add room types under Settings.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {capacityTiers.map((rt) => {
                const cap = rt.capacity;
                const sel = isSelected(cap);
                const qty = getQty(cap);
                return (
                  <div
                    key={cap}
                    onClick={() => toggleTier(rt)}
                    style={{
                      display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                      borderRadius: 10, cursor: "pointer",
                      border: sel ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
                      background: sel ? "#EEF2FF" : "#fff",
                    }}
                  >
                    <div
                      style={{
                        width: 16, height: 16, borderRadius: 4, flexShrink: 0,
                        border: sel ? "none" : "2px solid #CBD5E1",
                        background: sel ? "#4F46E5" : "none",
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}
                    >
                      {sel && <Check size={10} color="#fff" />}
                    </div>
                    <span style={{ flex: 1, fontSize: 13, fontWeight: sel ? 700 : 500, color: sel ? "#4F46E5" : "#334155" }}>
                      Capacity {cap}
                      <span style={{ fontWeight: 400, color: "#94A3B8", marginLeft: 6 }}>
                        ({rt.name}{usingHotelTiers && rt.isAssigned ? " — selected in costing" : ""})
                      </span>
                    </span>
                    {sel && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span
                          style={{
                            fontSize: 11, fontWeight: 700, color: "#4F46E5",
                            background: "#fff", border: "1px solid #C7D2FE", borderRadius: 6,
                            padding: "2px 8px",
                          }}
                          title="Quantity is auto-calculated from the tour leader count"
                        >
                          {qty}× room{qty !== 1 ? "s" : ""}
                        </span>
                        <span style={{ fontSize: 11, color: "#64748B" }}>{qty * cap} cap</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Summary */}
          <div
            style={{
              marginTop: 14, paddingTop: 10, borderTop: "1px solid #E2E8F0",
              fontSize: 11, fontWeight: 600,
              color: isValid ? "#16A34A" : "#F97316",
            }}
          >
            {rooms.length > 0
              ? rooms.map((r) => `${r.quantity}× Capacity ${r.capacity}`).join(" + ")
              : "None selected"}
            {" = "}
            {totalCovered} covered
            {totalCovered < tourLeaderCount && (
              <span style={{ color: "#EF4444", marginLeft: 4 }}>
                (need {tourLeaderCount - totalCovered} more)
              </span>
            )}
          </div>
        </div>

        {/* Footer */}
        <div style={{ display: "flex", gap: 8, padding: "14px 20px 18px" }}>
          <button
            onClick={onClose}
            style={{
              flex: 1, height: 38, borderRadius: 10, border: "1px solid #E2E8F0",
              background: "#fff", color: "#64748B", fontSize: 13, fontWeight: 600, cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(rooms)}
            disabled={rooms.length === 0}
            style={{
              flex: 1, height: 38, borderRadius: 10, border: "none",
              background: rooms.length === 0 ? "#F1F5F9" : "#0F172A",
              color: rooms.length === 0 ? "#94A3B8" : "#fff",
              fontSize: 13, fontWeight: 700, cursor: rooms.length === 0 ? "not-allowed" : "pointer",
            }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}