"use client";

import React, { useState } from "react";
import { X, Check, UserCog } from "lucide-react";
import { ItineraryTourLeaderRoom } from "../../../components/types";
import { InventoryRoomType } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// TourLeaderRoomModal
//
// Popup shown after the user sets "No. of Tour Leaders". Lets them pick which
// room capacity tier(s) cover the tour leader(s) — e.g. Capacity 1, Capacity 2,
// Capacity 3 — sourced from the same global Room Types inventory used for
// hotel room assignment. Quantities are capacity-driven (not tied to one
// specific hotel) since the same config is re-applied against whichever
// hotel is booked on each day in the costing sheet.
// ─────────────────────────────────────────────────────────────────────────────

interface TourLeaderRoomModalProps {
  inventoryRoomTypes: InventoryRoomType[];
  tourLeaderCount: number;
  initialRooms: ItineraryTourLeaderRoom[];
  onSave: (rooms: ItineraryTourLeaderRoom[]) => void;
  onClose: () => void;
}

export function TourLeaderRoomModal({
  inventoryRoomTypes,
  tourLeaderCount,
  initialRooms,
  onSave,
  onClose,
}: TourLeaderRoomModalProps) {
  const [rooms, setRooms] = useState<ItineraryTourLeaderRoom[]>(
    initialRooms.length > 0 ? initialRooms : [],
  );

  // De-dupe inventory room types by capacity — show one chip per distinct
  // capacity tier (Capacity 1, Capacity 2, Capacity 3…), using the first
  // matching room type name as the representative label/value.
  const capacityTiers = React.useMemo(() => {
    const byCap = new Map<number, InventoryRoomType>();
    for (const rt of inventoryRoomTypes) {
      if (rt.capacity == null || rt.capacity <= 0) continue;
      if (!byCap.has(rt.capacity)) byCap.set(rt.capacity, rt);
    }
    return Array.from(byCap.values()).sort((a, b) => (a.capacity ?? 0) - (b.capacity ?? 0));
  }, [inventoryRoomTypes]);

  const isSelected = (capacity: number) => rooms.some((r) => r.capacity === capacity);
  const getQty = (capacity: number) => rooms.find((r) => r.capacity === capacity)?.quantity ?? 0;

  const toggleTier = (rt: InventoryRoomType) => {
    const cap = rt.capacity ?? 1;
    if (isSelected(cap)) {
      setRooms((prev) => prev.filter((r) => r.capacity !== cap));
    } else {
      setRooms((prev) => [...prev, { roomTypeName: rt.name, capacity: cap, quantity: 1 }]);
    }
  };

  const updateQty = (capacity: number, delta: number) => {
    setRooms((prev) =>
      prev.map((r) => (r.capacity === capacity ? { ...r, quantity: Math.max(1, r.quantity + delta) } : r)),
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
              No room types found in inventory. Add room types under Settings first.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {capacityTiers.map((rt) => {
                const cap = rt.capacity ?? 1;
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
                        ({rt.name})
                      </span>
                    </span>
                    {sel && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }} onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={(e) => { e.stopPropagation(); updateQty(cap, -1); }}
                          style={{ width: 22, height: 22, borderRadius: 5, border: "1px solid #CBD5E1", background: "#fff", cursor: "pointer", fontSize: 14, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center" }}
                        >
                          −
                        </button>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", minWidth: 18, textAlign: "center" }}>{qty}</span>
                        <button
                          onClick={(e) => { e.stopPropagation(); updateQty(cap, 1); }}
                          style={{ width: 22, height: 22, borderRadius: 5, border: "1px solid #CBD5E1", background: "#fff", cursor: "pointer", fontSize: 14, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center" }}
                        >
                          +
                        </button>
                        <span style={{ fontSize: 11, color: "#64748B", marginLeft: 2 }}>{qty * cap} cap</span>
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