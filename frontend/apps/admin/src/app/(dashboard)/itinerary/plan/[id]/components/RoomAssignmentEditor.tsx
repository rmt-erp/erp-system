"use client";

import React from "react";
import { Check } from "lucide-react";
import {
  HotelInventorySlot,
  ResolvedRoomType,
  AssignedRoomType,
} from "./types";

interface RoomAssignmentEditorProps {
  hotelInventory: HotelInventorySlot[];
  selectedInventoryName: string | null;
  selectedSeasonName?: string | null;   // ← NEW: restore previously saved season
  assignedRoomTypes: AssignedRoomType[];
  // ← NEW: once true, the default-room auto-assign effect never fires again for
  // this hotel selection — persisted on `sel` so it survives tab-switch remounts
  // and correctly remembers a user's deliberate "deselect all rooms" action.
  hasAutoAssigned?: boolean;
  groupSize: number;
  onUpdate: (
    selectedInventoryName: string | null,
    assignedRoomTypes: AssignedRoomType[],
    selectedSeasonName: string | null,   // ← NEW: propagate season on every update
    autoAssigned?: boolean,              // ← NEW: persist "auto-assign has run" flag
  ) => void;
}

export function RoomAssignmentEditor({
  hotelInventory,
  selectedInventoryName,
  selectedSeasonName: savedSeasonName,   // ← renamed to avoid shadowing local state
  assignedRoomTypes,
  hasAutoAssigned = false,
  groupSize,
  onUpdate,
}: RoomAssignmentEditorProps) {
  const effectiveName =
    selectedInventoryName ?? hotelInventory[0]?.name ?? null;

  const currentSlot =
    hotelInventory.find((s) => s.name === effectiveName) ??
    hotelInventory[0] ??
    null;

  // ← FIX: initialise from saved season (prop), fall back to seasons[0]
  const [selectedSeasonName, setSelectedSeasonName] = React.useState<
    string | null
  >(() => savedSeasonName ?? currentSlot?.seasons[0]?.name ?? null);

  const currentSeason =
    currentSlot?.seasons.find((s) => s.name === selectedSeasonName) ??
    currentSlot?.seasons[0] ??
    null;

  const availableRoomTypes: ResolvedRoomType[] =
    currentSeason?.roomTypes ?? [];

  const autoSelectKey = `${effectiveName ?? ""}::${selectedSeasonName ?? ""}`;
  const lastAutoSelectKey = React.useRef<string | null>(null);

  if (
    !hasAutoAssigned &&
    lastAutoSelectKey.current !== autoSelectKey &&
    availableRoomTypes.length > 0 &&
    assignedRoomTypes.length === 0
  ) {
    lastAutoSelectKey.current = autoSelectKey;
    const filteredRoomTypes = availableRoomTypes.filter(
      (r) => !r.roomTypeName.toLowerCase().includes("extra"),
    );
    const effectiveRoomTypes = filteredRoomTypes.length
      ? filteredRoomTypes
      : availableRoomTypes;
    const defaultRoom =
      effectiveRoomTypes.find((r) => r.capacity === 2) ??
      effectiveRoomTypes[0];
    if (defaultRoom) {
      const qty = Math.ceil(groupSize / defaultRoom.capacity);
      Promise.resolve().then(() => {
        onUpdate(
          effectiveName,
          [{ roomTypeName: defaultRoom.roomTypeName, capacity: defaultRoom.capacity, _quantity: qty }],
          selectedSeasonName,
          true, // mark auto-assign as having run — never re-trigger after this
        );
      });
    }
  }

  const selectInventory = (slotName: string) => {
    if (slotName === effectiveName) return;
    const slot = hotelInventory.find((s) => s.name === slotName);
    if (!slot) return;
    const newSeasonName = slot.seasons[0]?.name ?? null;
    setSelectedSeasonName(newSeasonName);
    // Switching inventory resets room choice — allow auto-assign to run again
    // for the new inventory (pass false), since this isn't a deliberate "clear".
    onUpdate(slotName, [], newSeasonName, false);
  };

  const selectSeason = (seasonName: string) => {
    if (seasonName === selectedSeasonName) return;
    setSelectedSeasonName(seasonName);
    // Switching season resets room choice — allow auto-assign to run again.
    onUpdate(effectiveName, [], seasonName, false);   // ← FIX: pass new season, clear rooms
  };

  const isRoomTypeSelected = (rtName: string) =>
    assignedRoomTypes.some((r) => r.roomTypeName === rtName);

  const getRoomTypeQty = (rtName: string) =>
    assignedRoomTypes.find((r) => r.roomTypeName === rtName)?._quantity ?? 0;

  const toggleRoomType = (rt: ResolvedRoomType) => {
    if (isRoomTypeSelected(rt.roomTypeName)) {
      // User is deliberately deselecting a room → always mark autoAssigned=true
      // so the effect above never snaps a default room back in, even if this
      // leaves assignedRoomTypes empty.
      onUpdate(
        effectiveName,
        assignedRoomTypes.filter((r) => r.roomTypeName !== rt.roomTypeName),
        selectedSeasonName,
        true,
      );
    } else {
      // Only one room type per capacity tier is meaningful here — the
      // costing page picks a single "cap 1" / "cap 2" line by capacity
      // (see hotelCostPerPax's findLineForCap). If we simply appended the
      // newly-checked room type while an older one of the SAME capacity
      // (e.g. the auto-assigned default) was still selected, both would show
      // as "checked" in this dropdown, but costing would keep matching the
      // OLDER entry (it's earlier in the array) — the room type looked
      // overridden in the UI but the price never changed. Replacing any
      // existing room of the same capacity makes the checkbox behave like a
      // true override for that tier, while still allowing different
      // capacities (e.g. a cap-1 + a cap-2 room) to coexist.
      const withoutSameCapacity = assignedRoomTypes.filter((r) => r.capacity !== rt.capacity);
      onUpdate(
        effectiveName,
        [...withoutSameCapacity, { roomTypeName: rt.roomTypeName, capacity: rt.capacity, _quantity: 1 }],
        selectedSeasonName,
        true,
      );
    }
  };

  const updateQty = (rtName: string, delta: number) => {
    const updated = assignedRoomTypes.map((r) =>
      r.roomTypeName === rtName
        ? { ...r, _quantity: Math.max(1, (r._quantity ?? 1) + delta) }
        : r,
    );
    onUpdate(effectiveName, updated, selectedSeasonName, true);
  };

  const totalPaxCovered = assignedRoomTypes.reduce(
    (sum, r) => sum + (r._quantity ?? 1) * (r.capacity || 1),
    0,
  );

  if (hotelInventory.length === 0) {
    return (
      <div style={{ marginTop: 8, padding: "10px 12px", background: "#F8FAFC", borderRadius: 10, border: "1px solid #E2E8F0" }}>
        <div style={{ fontSize: 11, color: "#94A3B8" }}>No room inventory configured for this hotel.</div>
      </div>
    );
  }

  const labelStyle: React.CSSProperties = {
    fontSize: 10, color: "#64748B", fontWeight: 600, marginBottom: 5,
    textTransform: "uppercase", letterSpacing: "0.06em",
  };

  const chipBtn = (
    key: string,
    active: boolean,
    onClick: () => void,
    label: React.ReactNode,
    sub?: React.ReactNode,
  ) => (
    <button
      key={key}
      onClick={onClick}
      style={{
        fontSize: 11, fontWeight: active ? 700 : 500, padding: "4px 10px",
        borderRadius: 7, border: active ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
        background: active ? "#EEF2FF" : "#fff", color: active ? "#4F46E5" : "#334155",
        cursor: "pointer", display: "flex", alignItems: "center", gap: 4,
      }}
    >
      {label}
      {sub && <span style={{ fontWeight: 400, color: "#94A3B8", marginLeft: 2 }}>{sub}</span>}
    </button>
  );

  return (
    <div style={{ marginTop: 8, padding: "10px 12px", background: "#F8FAFC", borderRadius: 10, border: "1px solid #E2E8F0" }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 10 }}>
        Room Assignment — {groupSize} PAX
      </div>

      {/* Inventory selector */}
      <div style={{ marginBottom: 10 }}>
        <div style={labelStyle}>Room Inventory</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
          {hotelInventory.map((slot) =>
            chipBtn(slot.name, effectiveName === slot.name, () => selectInventory(slot.name), slot.name, `(${slot.quantity} avail)`),
          )}
        </div>
      </div>

      {/* Season selector */}
      {currentSlot && (currentSlot.seasons.length > 1 || (currentSlot.seasons[0]?.name && currentSlot.seasons[0].name !== "Default")) && (
        <div style={{ marginBottom: 10 }}>
          <div style={labelStyle}>Season</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {currentSlot.seasons.map((s) => {
              const dateHint = s.dateFrom && s.dateTo ? ` ${s.dateFrom.slice(0, 7)} → ${s.dateTo.slice(0, 7)}` : "";
              return chipBtn(s.name, selectedSeasonName === s.name, () => selectSeason(s.name), s.name, dateHint || undefined);
            })}
          </div>
        </div>
      )}

      {/* Room types */}
      <div style={{ marginBottom: 8 }}>
        <div style={labelStyle}>Room Types</div>
        {availableRoomTypes.length === 0 ? (
          <div style={{ fontSize: 11, color: "#94A3B8", padding: "6px 0" }}>No room types in this season.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {availableRoomTypes.map((rt) => {
              const isSel = isRoomTypeSelected(rt.roomTypeName);
              const qty = getRoomTypeQty(rt.roomTypeName);
              return (
                <div
                  key={rt.roomTypeName}
                  onClick={() => toggleRoomType(rt)}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 8, border: isSel ? "1.5px solid #4F46E5" : "1px solid #E2E8F0", background: isSel ? "#EEF2FF" : "#fff", cursor: "pointer" }}
                >
                  <div style={{ width: 14, height: 14, borderRadius: 3, flexShrink: 0, border: isSel ? "none" : "2px solid #CBD5E1", background: isSel ? "#4F46E5" : "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {isSel && <Check size={9} color="#fff" />}
                  </div>
                  <span style={{ flex: 1, fontSize: 12, fontWeight: isSel ? 700 : 500, color: isSel ? "#4F46E5" : "#334155" }}>
                    {rt.roomTypeName}
                    <span style={{ fontWeight: 400, color: "#94A3B8", marginLeft: 4 }}>({rt.capacity} cap)</span>
                  </span>
                  {isSel && (
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }} onClick={(e) => e.stopPropagation()}>
                      <button onClick={(e) => { e.stopPropagation(); updateQty(rt.roomTypeName, -1); }} style={{ width: 20, height: 20, borderRadius: 4, border: "1px solid #CBD5E1", background: "#fff", cursor: "pointer", fontSize: 14, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>−</button>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", minWidth: 16, textAlign: "center" }}>{qty}</span>
                      <button onClick={(e) => { e.stopPropagation(); updateQty(rt.roomTypeName, 1); }} style={{ width: 20, height: 20, borderRadius: 4, border: "1px solid #CBD5E1", background: "#fff", cursor: "pointer", fontSize: 14, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
                      <span style={{ fontSize: 11, color: "#64748B", marginLeft: 2 }}>{qty * rt.capacity} pax</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Summary */}
      <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid #E2E8F0", fontSize: 11, color: totalPaxCovered >= groupSize ? "#16A34A" : "#F97316", fontWeight: 600 }}>
        {assignedRoomTypes.length > 0
          ? assignedRoomTypes.map((r) => `${r._quantity ?? 1}× ${r.roomTypeName}`).join(" + ")
          : "None selected"}
        {" = "}
        {totalPaxCovered} pax covered
        {totalPaxCovered < groupSize && (
          <span style={{ color: "#EF4444", marginLeft: 4 }}>(need {groupSize - totalPaxCovered} more)</span>
        )}
      </div>
    </div>
  );
}