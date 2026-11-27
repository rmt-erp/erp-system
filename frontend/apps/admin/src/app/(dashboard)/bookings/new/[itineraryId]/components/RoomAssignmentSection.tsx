"use client";

import React from "react";
import { BedDouble, Plus, Trash2 } from "lucide-react";
import type { BookingPaxDetail, BookingRoomAssignment } from "@/lib/api/bookingApi";
import type { InventoryRoomTypeItem } from "@/lib/api/vendorApi";

const cardStyle: React.CSSProperties = {
  background: "#F8FAFC",
  border: "1px solid #E2E8F0",
  borderRadius: 12,
  padding: 16,
};

const fieldLabelStyle: React.CSSProperties = {
  fontSize: 10, fontWeight: 700, color: "#64748B", textTransform: "uppercase",
  letterSpacing: "0.04em", marginBottom: 5, display: "block",
};

const inputStyle: React.CSSProperties = {
  width: "100%", height: 36, borderRadius: 8, border: "1px solid #E2E8F0",
  padding: "0 10px", fontSize: 12.5, color: "#0F172A", outline: "none",
  boxSizing: "border-box", background: "#fff",
};

const chipBase: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 10px",
  borderRadius: 999, fontSize: 11.5, fontWeight: 600, cursor: "pointer",
  border: "1px solid #E2E8F0", userSelect: "none",
};

interface RoomAssignmentSectionProps {
  paxList: BookingPaxDetail[];
  roomTypes: InventoryRoomTypeItem[];
  rooms: BookingRoomAssignment[];
  onChange: (rooms: BookingRoomAssignment[]) => void;
}

/**
 * Lets the office connect and share rooms across the trip's pax: pick a room
 * type from inventory (Single, Twin, Double, Triple, …), then tap which pax
 * are sharing that room — e.g. Pax 1 alone in a Single, Pax 2 + 3 sharing a
 * Twin, Pax 4 + 5 + 6 sharing a Triple. A room type is only "for one pax" if
 * it's a Single and only one pax is ticked; every other room type is meant
 * to connect multiple pax together rather than being booked per-pax.
 */
export function RoomAssignmentSection({ paxList, roomTypes, rooms, onChange }: RoomAssignmentSectionProps) {
  const assignedPaxIds = new Set(rooms.flatMap((r) => r.paxIds));

  function addRoom() {
    const nextId = `room-${rooms.length + 1}-${Date.now().toString(36)}`;
    onChange([...rooms, { id: nextId, roomTypeId: null, roomTypeName: null, paxIds: [] }]);
  }

  function updateRoom(index: number, patch: Partial<BookingRoomAssignment>) {
    const next = rooms.slice();
    next[index] = { ...next[index], ...patch };
    onChange(next);
  }

  function removeRoom(index: number) {
    onChange(rooms.filter((_, i) => i !== index));
  }

  function toggleRoomTypeChange(index: number, roomTypeId: string) {
    const rt = roomTypes.find((r) => r.id === roomTypeId);
    updateRoom(index, { roomTypeId: rt?.id ?? null, roomTypeName: rt?.name ?? null });
  }

  function togglePax(index: number, paxId: string) {
    const room = rooms[index];
    const has = room.paxIds.includes(paxId);
    updateRoom(index, {
      paxIds: has ? room.paxIds.filter((id) => id !== paxId) : [...room.paxIds, paxId],
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {rooms.length === 0 && (
        <div style={{ fontSize: 12, color: "#94A3B8", textAlign: "center", padding: "8px 0" }}>
          No rooms added yet. Add a room and link the pax sharing it.
        </div>
      )}

      {rooms.map((room, i) => {
        const roomType = roomTypes.find((rt) => rt.id === room.roomTypeId);
        const overCapacity = !!roomType?.capacity && room.paxIds.length > roomType.capacity;

        return (
          <div key={room.id} style={cardStyle}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 10, marginBottom: 12 }}>
              <div style={{ flex: 1 }}>
                <label style={fieldLabelStyle}>Room Type</label>
                <select
                  style={inputStyle}
                  value={room.roomTypeId ?? ""}
                  onChange={(e) => toggleRoomTypeChange(i, e.target.value)}
                >
                  <option value="">Select room type…</option>
                  {roomTypes.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.name}{rt.capacity ? ` (up to ${rt.capacity} pax)` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={() => removeRoom(i)}
                title="Remove room"
                style={{
                  height: 36, width: 36, borderRadius: 8, border: "1px solid #FECACA",
                  background: "#FEF2F2", color: "#DC2626", display: "flex",
                  alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0,
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>

            <label style={fieldLabelStyle}>
              Connect pax sharing this room{roomType?.capacity ? ` (up to ${roomType.capacity})` : ""}
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {paxList.map((pax) => {
                const selected = room.paxIds.includes(pax.id);
                const takenElsewhere = !selected && assignedPaxIds.has(pax.id);
                return (
                  <div
                    key={pax.id}
                    onClick={() => togglePax(i, pax.id)}
                    title={takenElsewhere ? "Already connected to another room" : undefined}
                    style={{
                      ...chipBase,
                      background: selected ? "#1D4ED8" : takenElsewhere ? "#F1F5F9" : "#fff",
                      color: selected ? "#fff" : takenElsewhere ? "#94A3B8" : "#334155",
                      borderColor: selected ? "#1D4ED8" : "#E2E8F0",
                    }}
                  >
                    Pax {pax.label}{pax.paxName ? ` · ${pax.paxName}` : ""}
                  </div>
                );
              })}
            </div>

            {overCapacity && (
              <div style={{ marginTop: 8, fontSize: 11, color: "#B91C1C" }}>
                {room.paxIds.length} pax connected, but {roomType?.name} only holds {roomType?.capacity}. Add another room or move someone to a different room.
              </div>
            )}
          </div>
        );
      })}

      <button
        onClick={addRoom}
        style={{
          display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
          background: "#EFF6FF", color: "#1D4ED8", border: "1px dashed #BFDBFE",
          borderRadius: 10, padding: "9px 14px", fontSize: 12.5, fontWeight: 700, cursor: "pointer",
        }}
      >
        <Plus size={14} /> Add Room
      </button>

      {rooms.length > 0 && (
        <div
          style={{
            display: "flex", alignItems: "center", gap: 6, fontSize: 11,
            color: assignedPaxIds.size < paxList.length ? "#B45309" : "#94A3B8",
          }}
        >
          <BedDouble size={12} />
          {assignedPaxIds.size} of {paxList.length} pax connected to a room
          {assignedPaxIds.size < paxList.length && " — the rest still need a room"}
        </div>
      )}
    </div>
  );
}

/**
 * For a given pax id, builds the read-only label shown on their card in
 * PaxDetailsForm, e.g. "Twin · shared with Pax 2" or "Single (solo)".
 * Returns null if that pax hasn't been connected to a room yet.
 */
export function buildRoomLabelLookup(
  paxList: BookingPaxDetail[],
  rooms: BookingRoomAssignment[],
): (paxId: string) => string | null {
  const labelById = new Map(paxList.map((p) => [p.id, p.label] as const));
  return (paxId: string) => {
    const room = rooms.find((r) => r.paxIds.includes(paxId));
    if (!room || !room.roomTypeName) return null;
    const others = room.paxIds.filter((id) => id !== paxId).map((id) => labelById.get(id) ?? id);
    if (others.length === 0) return `${room.roomTypeName} (solo)`;
    return `${room.roomTypeName} · shared with Pax ${others.join(", ")}`;
  };
}

/**
 * Keeps room assignments consistent with the current pax list: drops any
 * pax ids that no longer exist (e.g. after shrinking Pax Size), and drops
 * any room that's left with no pax and no room type selected.
 */
export function pruneRoomAssignments(
  rooms: BookingRoomAssignment[],
  paxList: BookingPaxDetail[],
): BookingRoomAssignment[] {
  const validIds = new Set(paxList.map((p) => p.id));
  return rooms
    .map((r) => ({ ...r, paxIds: r.paxIds.filter((id) => validIds.has(id)) }))
    .filter((r) => r.paxIds.length > 0 || r.roomTypeId);
}