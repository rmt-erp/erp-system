"use client";

import React, { useState, useRef, useEffect } from "react";
import { Edit3, X, Check, Trash2, ChevronDown } from "lucide-react";
import {
  LocalDayItem,
  HotelInventorySlot,
  AssignedRoomType,
  VendorPackage,
  AssignedPackage,
  TYPE_META,
} from "./types";
import { RoomAssignmentEditor } from "./RoomAssignmentEditor";
import { PackageSelectionEditor } from "./PackageSelectionEditor";
import { VehicleAssignmentEditor, GuideAssignmentEditor } from "./AssignmentEditors";
import { apiClient } from "@/lib/api/client";
import { extractVendorPackages } from "./planHelpers";

// ─────────────────────────────────────────────────────────────────────────────
// EditableDayTitle
// ─────────────────────────────────────────────────────────────────────────────

export function EditableDayTitle({
  title,
  fallback,
  onSave,
}: {
  title: string | null;
  fallback: string;
  onSave: (v: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title ?? "");
  const mirrorRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const commit = () => {
    onSave(draft.trim() || "");
    setEditing(false);
  };

  useEffect(() => {
    if (editing && mirrorRef.current && inputRef.current) {
      const w = mirrorRef.current.offsetWidth;
      inputRef.current.style.width = `${Math.min(Math.max(w + 20, 80), 480)}px`;
    }
  }, [draft, editing]);

  if (editing) {
    return (
      <div
        style={{ display: "flex", alignItems: "center", gap: 6 }}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <span
          ref={mirrorRef}
          aria-hidden
          style={{
            position: "absolute",
            visibility: "hidden",
            whiteSpace: "pre",
            fontSize: 14,
            fontWeight: 700,
            padding: "3px 8px",
            pointerEvents: "none",
          }}
        >
          {draft || fallback}
        </span>
        <input
          ref={inputRef}
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setEditing(false);
          }}
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: "#0F172A",
            border: "1.5px solid #3B82F6",
            borderRadius: 8,
            padding: "3px 8px",
            outline: "none",
            background: "#fff",
            minWidth: 80,
            maxWidth: 480,
            width: 160,
            transition: "width 0.1s ease",
          }}
          placeholder={fallback}
        />
        <button
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            commit();
          }}
          style={{
            width: 26,
            height: 26,
            borderRadius: 7,
            background: "#3B82F6",
            border: "none",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#fff",
            flexShrink: 0,
          }}
        >
          <Check size={13} />
        </button>
        <button
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setEditing(false);
          }}
          style={{
            width: 26,
            height: 26,
            borderRadius: 7,
            background: "#F1F5F9",
            border: "none",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#64748B",
            flexShrink: 0,
          }}
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
      <span
        style={{
          fontSize: 14,
          fontWeight: 700,
          color: "#0F172A",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {title || fallback}
      </span>
      <button
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setDraft(title ?? "");
          setEditing(true);
        }}
        style={{
          background: "none",
          border: "none",
          cursor: "pointer",
          color: "#CBD5E1",
          padding: "2px 4px",
          borderRadius: 5,
          display: "flex",
          alignItems: "center",
          flexShrink: 0,
        }}
        onMouseEnter={(e) => (e.currentTarget.style.color = "#64748B")}
        onMouseLeave={(e) => (e.currentTarget.style.color = "#CBD5E1")}
      >
        <Edit3 size={12} />
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// DayItemRow
// ─────────────────────────────────────────────────────────────────────────────

interface DayItemRowProps {
  item: LocalDayItem;
  groupSize: number;
  gitFitType: "GIT" | "FIT";
  onDelete: () => void;
  onUpdateSelection: (updated: any) => void;
  dragState: { draggingId: string | null };
  onDragStart: (itemId: string) => void;
  onDragEnter: (itemId: string) => void;
  onDragEnd: () => void;
}

export function DayItemRow({
  item,
  groupSize,
  gitFitType,
  onDelete,
  onUpdateSelection,
  dragState,
  onDragStart,
  onDragEnter,
  onDragEnd,
}: DayItemRowProps) {
  const [expanded, setExpanded] = useState(false);
  const meta = TYPE_META[item.type];
  const sel = item.selectionData;
  const isDraggingThis = dragState.draggingId === item.id;

  // Determine which sub-editor to show
  // hasRoomEditor is true only if the hotel inventory actually has room types
  // (not just named inventory slots with empty seasons)
  const inventoryHasRoomTypes = (sel.hotelInventory ?? []).some(
    (slot: any) => slot.seasons?.some((s: any) => s.roomTypes?.length > 0) || slot.roomTypes?.length > 0
  );
  const hasRoomEditor = item.type === "hotel" && (
    (sel.hotelInventory && sel.hotelInventory.length > 0 && inventoryHasRoomTypes) ||
    (sel.rooms && sel.rooms.length > 0)
  );
  const hasPackageEditor = item.type === "hotel" && (
    sel.packages && sel.packages.length > 0
  );
  const hasSubEditor =
    hasRoomEditor || hasPackageEditor ||
    item.type === "transport" ||
    item.type === "guide";

  // Tab state for hotels that have both rooms and packages
  const hasBothRoomsAndPackages = hasRoomEditor && hasPackageEditor;
  // Default tab: "packages" if no usable rooms but has packages; otherwise "rooms"
  const defaultHotelTab = !hasRoomEditor && hasPackageEditor ? "packages" : "rooms";
  const [hotelTab, setHotelTab] = useState<"rooms" | "packages">(defaultHotelTab);

  // Lazy-fetch packages when a hotel is expanded but has no packages loaded yet.
  // This handles hotels that were added before package support, or hotels where
  // the list API didn't return the packages array.
  const packageFetchedRef = useRef(false);
  useEffect(() => {
    if (
      !expanded ||
      item.type !== "hotel" ||
      packageFetchedRef.current ||
      (sel.packages && sel.packages.length > 0) // already have packages
    ) return;

    packageFetchedRef.current = true;
    apiClient.get<any>(`/vendors/${sel.vendorId}`).then((res) => {
      const v = res.data;
      const fetchedPackages = extractVendorPackages(v);
      if (fetchedPackages.length > 0) {
        onUpdateSelection({
          ...sel,
          packages: fetchedPackages,
          // keep existing _assignedPackages if any
          _assignedPackages: sel._assignedPackages ?? [],
        });
      }
    }).catch(() => { /* silent — no packages available */ });
  }, [expanded, item.type, sel.vendorId]);

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", item.id);
        onDragStart(item.id);
      }}
      onDragEnd={(e) => {
        e.stopPropagation();
        onDragEnd();
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (dragState.draggingId && dragState.draggingId !== item.id) {
          onDragEnter(item.id);
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        border: `1px solid ${isDraggingThis ? meta.accent : "#F1F5F9"}`,
        borderRadius: 12,
        background: isDraggingThis ? meta.bg : "#fff",
        overflow: "hidden",
        opacity: isDraggingThis ? 0.5 : 1,
        transition: "opacity 0.15s, border 0.15s, background 0.15s",
        cursor: "grab",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 14px",
          cursor: hasSubEditor ? "pointer" : "default",
        }}
        onClick={() => hasSubEditor && setExpanded((v) => !v)}
      >
        {/* Drag handle */}
        <div
          style={{
            color: "#CBD5E1",
            display: "flex",
            flexDirection: "column",
            gap: 3,
            flexShrink: 0,
            padding: "4px 3px",
            borderRadius: 4,
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = "#64748B")}
          onMouseLeave={(e) => (e.currentTarget.style.color = "#CBD5E1")}
        >
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: "flex", gap: 3 }}>
              <div style={{ width: 3, height: 3, borderRadius: "50%", background: "currentColor" }} />
              <div style={{ width: 3, height: 3, borderRadius: "50%", background: "currentColor" }} />
            </div>
          ))}
        </div>

        <div style={{ width: 8, height: 8, borderRadius: "50%", background: meta.accent, flexShrink: 0 }} />

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: "#0F172A" }}>{item.name}</div>
          {item.summary && (
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 1 }}>{item.summary}</div>
          )}
        </div>

        <span
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: meta.text,
            background: meta.bg,
            padding: "2px 7px",
            borderRadius: 6,
            flexShrink: 0,
          }}
        >
          {meta.label}
        </span>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "#CBD5E1",
            padding: 4,
            borderRadius: 6,
            display: "flex",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = "#EF4444")}
          onMouseLeave={(e) => (e.currentTarget.style.color = "#CBD5E1")}
        >
          <Trash2 size={13} />
        </button>

        {hasSubEditor && (
          <div
            style={{
              color: "#CBD5E1",
              transition: "transform 0.2s",
              transform: expanded ? "rotate(180deg)" : "none",
            }}
          >
            <ChevronDown size={14} />
          </div>
        )}
      </div>

      {/* Sub-editors */}
      {expanded && hasSubEditor && (
        <div style={{ padding: "0 14px 12px" }}>
          {/* Hotel: tab switcher when both rooms + packages exist */}
          {item.type === "hotel" && (hasRoomEditor || hasPackageEditor) && (
            <>
              {hasBothRoomsAndPackages && (
                <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
                  {(["rooms", "packages"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setHotelTab(tab)}
                      style={{
                        fontSize: 11,
                        fontWeight: hotelTab === tab ? 700 : 500,
                        padding: "4px 12px",
                        borderRadius: 7,
                        border: hotelTab === tab ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
                        background: hotelTab === tab ? "#EEF2FF" : "#fff",
                        color: hotelTab === tab ? "#4F46E5" : "#64748B",
                        cursor: "pointer",
                        textTransform: "capitalize",
                      }}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              )}

              {/* Rooms tab */}
              {(hotelTab === "rooms" || !hasBothRoomsAndPackages) && hasRoomEditor && (
                <RoomAssignmentEditor
                  hotelInventory={
                    sel.hotelInventory && sel.hotelInventory.length > 0
                      ? sel.hotelInventory
                      : sel.rooms && sel.rooms.length > 0
                      ? [{ name: "Rooms", quantity: 1, roomTypes: sel.rooms }]
                      : []
                  }
                  selectedInventoryName={sel.selectedInventoryName ?? null}
                  selectedSeasonName={(sel as any)._selectedSeasonName ?? null}
                  assignedRoomTypes={sel._assignedRoomTypes ?? sel._assignedRooms ?? []}
                  groupSize={groupSize}
                  onUpdate={(newInventoryName, newAssignedRoomTypes, newSeasonName) =>
                    onUpdateSelection({
                      ...sel,
                      selectedInventoryName: newInventoryName,
                      _assignedRoomTypes: newAssignedRoomTypes,
                      _assignedRooms: newAssignedRoomTypes,
                      _selectedSeasonName: newSeasonName,
                      // Clear package selection when switching to rooms
                      _usePackagePricing: false,
                    })
                  }
                />
              )}

              {/* Packages tab */}
              {(hotelTab === "packages" || (!hasBothRoomsAndPackages && !hasRoomEditor)) && hasPackageEditor && (
                <PackageSelectionEditor
                  packages={sel.packages as VendorPackage[]}
                  assignedPackages={(sel._assignedPackages as AssignedPackage[]) ?? []}
                  groupSize={groupSize}
                  gitFitType={gitFitType}
                  onUpdate={(assigned) =>
                    onUpdateSelection({
                      ...sel,
                      _assignedPackages: assigned,
                      // Flag that package pricing should be used
                      _usePackagePricing: assigned.length > 0,
                    })
                  }
                />
              )}
            </>
          )}
          {item.type === "transport" && (
            <VehicleAssignmentEditor
              allRates={sel.allVehicleRates ?? []}
              selectedVehicleTypeId={sel.vehicleTypeId ?? null}
              vehicleQty={sel._vehicleQty ?? 1}
              groupSize={groupSize}
              onUpdate={(vtId, vtName, qty) =>
                onUpdateSelection({
                  ...sel,
                  vehicleTypeId: vtId,
                  vehicleTypeName: vtName,
                  _vehicleQty: qty,
                })
              }
            />
          )}
          {item.type === "guide" && (
            <GuideAssignmentEditor
              guideQty={sel._guideQty ?? 1}
              roleName={sel.roleName ?? null}
              guideRole={sel._guideRole ?? null}
              groupSize={groupSize}
              onUpdateQty={(qty) =>
                onUpdateSelection({ ...sel, _guideQty: qty })
              }
            />
          )}
        </div>
      )}
    </div>
  );
}