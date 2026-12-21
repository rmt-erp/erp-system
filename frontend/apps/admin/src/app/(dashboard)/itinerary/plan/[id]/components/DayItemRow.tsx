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
import { PartnerInboundEditor } from "./PartnerInboundEditor";
import { VehicleAssignmentEditor, GuideAssignmentEditor, LocalVehiclePricingEditor, AirlineFareEditor, TransportFlightFields, AirlineFlightFields } from "./AssignmentEditors";
import { apiClient } from "@/lib/api/client";
import { extractVendorPackages, buildPackageRoomPatch, getPackageRoom, packageRoomLabel } from "./planHelpers";
import { toUSD, buildHotelPricing } from "../../../components/ResolvePricing";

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
// MealsExtrasEditor
// Shows vendor meal/extra services; auto-detects included meals from room name.
// Auto-included meals are shown as badges (no price added).
// User can multi-select additional meals/extras whose prices add to hotel cost.
// ─────────────────────────────────────────────────────────────────────────────

const MEAL_PLAN_CODES: Array<{ keywords: string[]; code: string; label: string }> = [
  { keywords: ["BB", "B&B", "BED AND BREAKFAST", "BREAKFAST INCLUDED"], code: "BB", label: "Bed & Breakfast" },
  { keywords: ["HB", "HALF BOARD", "HALF-BOARD"], code: "HB", label: "Half Board" },
  { keywords: ["FB", "FULL BOARD", "FULL-BOARD"], code: "FB", label: "Full Board" },
  { keywords: ["AI", "ALL INCLUSIVE", "ALL-INCLUSIVE"], code: "AI", label: "All Inclusive" },
  { keywords: ["BD", "MAP", "MODIFIED AMERICAN PLAN"], code: "BD", label: "Breakfast & Dinner" },
  { keywords: ["LI", "LUNCH INCLUDED", "WITH LUNCH"], code: "LI", label: "Lunch Included" },
  { keywords: ["DI", "DINNER INCLUDED", "WITH DINNER"], code: "DI", label: "Dinner Included" },
  { keywords: ["RO", "ROOM ONLY", "EP", "EUROPEAN PLAN"], code: "RO", label: "Room Only" },
];

function detectAutoMealCodes(roomTypeName: string): string[] {
  const upper = roomTypeName.toUpperCase();
  const found: string[] = [];
  for (const plan of MEAL_PLAN_CODES) {
    const matched = plan.keywords.some((kw) => {
      if (kw.includes(" ") || kw.includes("-") || kw.includes("&")) return upper.includes(kw);
      const re = new RegExp(`(?<![A-Z])${kw}(?![A-Z])`, "i");
      return re.test(upper);
    });
    if (matched && !found.includes(plan.code)) found.push(plan.code);
  }
  return found;
}

function mealNameMatchesCode(mealName: string, codes: string[]): boolean {
  if (!codes.length) return false;
  const upper = mealName.trim().toUpperCase();
  for (const code of codes) {
    const plan = MEAL_PLAN_CODES.find((p) => p.code === code);
    if (!plan) continue;
    if (plan.keywords.some((kw) => kw === upper || mealName.trim() === plan.label)) return true;
  }
  return false;
}

function MealsExtrasEditor({
  vendorMealExtras,
  selectedIds,
  assignedRoomTypes,
  hasAgentPricing,
  gitFitType,
  groupSize,
  vendorCurrency,
  nprPerUsd,
  onUpdate,
}: {
  vendorMealExtras: any[];
  selectedIds: string[];
  assignedRoomTypes: Array<{ roomTypeName: string }>;
  hasAgentPricing: boolean;
  gitFitType: "GIT" | "FIT";
  groupSize: number;
  vendorCurrency?: string;
  nprPerUsd?: number | null;
  onUpdate: (ids: string[]) => void;
}) {
  // Detect meal plan codes from all assigned room names
  const autoCodes = Array.from(
    new Set(assignedRoomTypes.flatMap((r) => detectAutoMealCodes(r.roomTypeName)))
  );

  const toggleId = (id: string) => {
    if (selectedIds.includes(id)) {
      onUpdate(selectedIds.filter((x) => x !== id));
    } else {
      onUpdate([...selectedIds, id]);
    }
  };

  const getPrice = (meal: any): number => {
    // Rates on mealExtraServices are stored in the vendor's own currency
    // (NPR or USD) — convert to USD before displaying/summing, same as
    // the vendor detail page's Meals & Services tab does.
    // FIT applies at pax <= 6, GIT applies at pax > 6 — derive this
    // directly from the actual group size rather than the incoming
    // gitFitType, which can carry a stored per-itinerary override that
    // doesn't always agree with the real pax count.
    const useGitRate = groupSize > 6;
    const raw =
      hasAgentPricing && meal.nettRate > 0 ? meal.nettRate :
      useGitRate && meal.gitRate > 0 ? meal.gitRate :
      !useGitRate && meal.fitRate > 0 ? meal.fitRate :
      meal.nettRate ?? 0;
    return toUSD(raw, vendorCurrency, nprPerUsd);
  };

  const selectedTotal = vendorMealExtras
    .filter((m) => selectedIds.includes(m.id ?? m.name))
    .reduce((sum, m) => {
      const isAuto = mealNameMatchesCode(m.name, autoCodes);
      return isAuto ? sum : sum + getPrice(m);
    }, 0);

  if (vendorMealExtras.length === 0) {
    return (
      <div style={{ marginTop: 8, padding: "10px 12px", background: "#F8FAFC", borderRadius: 10, border: "1px solid #E2E8F0" }}>
        <div style={{ fontSize: 11, color: "#94A3B8" }}>No meals or extras configured for this hotel.</div>
      </div>
    );
  }

  return (
    <div style={{ marginTop: 8, padding: "10px 12px", background: "#F8FAFC", borderRadius: 10, border: "1px solid #E2E8F0" }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 10 }}>
        Meals & Extras
        {autoCodes.length > 0 && (
          <span style={{ marginLeft: 6, fontSize: 9, fontWeight: 600, color: "#059669", background: "#ECFDF5", borderRadius: 5, padding: "1px 6px", border: "1px solid #A7F3D0" }}>
            {autoCodes.join(", ")} auto-included
          </span>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {vendorMealExtras.map((meal: any) => {
          const id = meal.id ?? meal.name;
          const isAuto = mealNameMatchesCode(meal.name, autoCodes);
          const isSelected = isAuto || selectedIds.includes(id);
          const price = getPrice(meal);
          const priceLabel = price > 0 ? `$${price.toFixed(2)}` : "—";
          const unit = meal.unit ?? "per person";

          return (
            <div
              key={id}
              onClick={() => !isAuto && toggleId(id)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "7px 10px",
                borderRadius: 8,
                border: isAuto
                  ? "1.5px solid #A7F3D0"
                  : isSelected
                  ? "1.5px solid #059669"
                  : "1px solid #E2E8F0",
                background: isAuto ? "#ECFDF5" : isSelected ? "#ECFDF5" : "#fff",
                cursor: isAuto ? "default" : "pointer",
                opacity: 1,
              }}
            >
              <div style={{
                width: 14, height: 14, borderRadius: 3, flexShrink: 0,
                border: isSelected ? "none" : "2px solid #CBD5E1",
                background: isSelected ? (isAuto ? "#A7F3D0" : "#059669") : "none",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                {isSelected && <Check size={9} color={isAuto ? "#059669" : "#fff"} />}
              </div>
              <span style={{ flex: 1, fontSize: 12, fontWeight: isSelected ? 600 : 500, color: isSelected ? "#065F46" : "#334155" }}>
                {meal.emoji ? `${meal.emoji} ` : ""}{meal.name}
              </span>
              {isAuto ? (
                <span style={{ fontSize: 10, fontWeight: 700, color: "#059669", background: "#D1FAE5", borderRadius: 5, padding: "1px 6px" }}>
                  Included
                </span>
              ) : (
                <span style={{ fontSize: 11, fontWeight: 600, color: isSelected ? "#059669" : "#64748B" }}>
                  {priceLabel}
                  <span style={{ fontSize: 10, fontWeight: 400, color: "#94A3B8", marginLeft: 2 }}>/{unit}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>

      {selectedIds.length > 0 && selectedTotal > 0 && (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid #D1FAE5", fontSize: 11, color: "#059669", fontWeight: 700 }}>
          + ${selectedTotal.toFixed(2)} / person added to hotel cost
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Activity Supplier packages — lazy loader
//
// New supplier rows carry their vendor's packages from add-time (`sel.packages`).
// Rows added BEFORE package support don't, so the vendor is fetched once
// (cached per vendor across rows/days) purely for display — nothing is written
// to the itinerary until the user actually ticks a package.
// ─────────────────────────────────────────────────────────────────────────────

interface ActivityVendorPackageInfo {
  packages: VendorPackage[];
  currency: string;
}

const activityVendorPackageCache = new Map<string, Promise<ActivityVendorPackageInfo | null>>();

function loadActivityVendorPackages(vendorId: string): Promise<ActivityVendorPackageInfo | null> {
  const cached = activityVendorPackageCache.get(vendorId);
  if (cached) return cached;
  const pending: Promise<ActivityVendorPackageInfo | null> = apiClient
    .get<any>(`/vendors/${vendorId}`)
    .then((res: any): ActivityVendorPackageInfo => ({
      packages: extractVendorPackages(res.data),
      currency: String(res.data?.currency ?? "NPR"),
    }))
    .catch((): null => {
      activityVendorPackageCache.delete(vendorId); // allow a retry next time
      return null;
    });
  activityVendorPackageCache.set(vendorId, pending);
  return pending;
}

// ─────────────────────────────────────────────────────────────────────────────
// DayItemRow
// ─────────────────────────────────────────────────────────────────────────────

interface DayItemRowProps {
  /** Booking pages only: show flight number / departure & arrival date / time on domestic flights. */
  bookingFlightFields?: boolean;
  item: LocalDayItem;
  groupSize: number;
  gitFitType: "GIT" | "FIT";
  onDelete: () => void;
  onUpdateSelection: (updated: any) => void;
  dragState: { draggingId: string | null };
  onDragStart: (itemId: string) => void;
  onDragEnter: (itemId: string) => void;
  onDragEnd: () => void;
  /** Agent names selected on the itinerary (resolved from selectedAgentIds) */
  selectedAgentNames?: string[] | null;
  /** Tour leaders travel with the group — used by the transport item's
   * vehicle picker so its auto-fit checklist matches the costing sheet. */
  tourLeaderCount?: number;
  /** NPR per USD — used to show activity-package rates in USD. */
  nprPerUsd?: number | null;
  /** Plan page only — lets a Partner Inbound item send / show margin-change requests. */
  marginRequestContext?: { itineraryId: string; dayNumber: number } | null;
  /** Opened from a notification (e.g. a margin request): expand this item, scroll to it and outline it. */
  autoExpand?: boolean;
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
  selectedAgentNames,
  tourLeaderCount = 0,
  nprPerUsd,
  marginRequestContext = null,
  autoExpand = false,
  bookingFlightFields = false,
}: DayItemRowProps) {
  const [expanded, setExpanded] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  // Deep link from a notification: open this item and bring it into view.
  useEffect(() => {
    if (!autoExpand) return;
    setExpanded(true);
    const t = setTimeout(() => rowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    return () => clearTimeout(t);
  }, [autoExpand]);
  const meta = TYPE_META[item.type];
  const sel = item.selectionData;
  const isDraggingThis = dragState.draggingId === item.id;

  // ── Activity Supplier packages ───────────────────────────────────────────
  // Packages come from the selection itself (stored at add-time) or, for older
  // rows, are fetched once for display. A supplier with packages becomes a
  // dropdown listing them; ticked packages are costed on the pricing sheet.
  const [fetchedActivityPkgs, setFetchedActivityPkgs] = useState<ActivityVendorPackageInfo | null>(null);
  const selHasStoredPackages = Array.isArray(sel.packages);
  useEffect(() => {
    if (item.type !== "activitySupplier" || !sel.vendorId || selHasStoredPackages) return;
    let cancelled = false;
    loadActivityVendorPackages(sel.vendorId).then((info) => {
      if (!cancelled && info) setFetchedActivityPkgs(info);
    });
    return () => { cancelled = true; };
  }, [item.type, sel.vendorId, selHasStoredPackages]);

  const activityPackages: VendorPackage[] =
    item.type !== "activitySupplier"
      ? []
      : selHasStoredPackages
      ? (sel.packages as VendorPackage[])
      : fetchedActivityPkgs?.packages ?? [];
  const activityVendorCurrency: string =
    sel.vendorCurrency ?? fetchedActivityPkgs?.currency ?? "NPR";
  const hasActivityPackageEditor = item.type === "activitySupplier" && activityPackages.length > 0;
  const activityAssignedCount: number = Array.isArray(sel._assignedPackages) ? sel._assignedPackages.length : 0;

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

  // Meals & Extras: available when vendor has mealExtraServices (must be before hasSubEditor)
  const vendorMealExtras: any[] = sel._vendorMealExtras ?? [];
  const hasMealsEditor = item.type === "hotel" && vendorMealExtras.length > 0;

  // International + Charter share the editable-fare (price + margin %) editor.
  const isInternationalAirline =
    item.type === "airline" &&
    (sel._selectedAirlineType === "international" || sel._selectedAirlineType === "charter");

  // Booking pages: flight number / dates / time of a DOMESTIC flight (international and charter are not domestic).
  const hasFlightDetailsEditor = bookingFlightFields && item.type === "airline" && !isInternationalAirline;

  const hasSubEditor =
    hasFlightDetailsEditor || hasRoomEditor || hasPackageEditor || hasMealsEditor || hasActivityPackageEditor ||
    item.type === "partnerInbound" ||
    item.type === "transport" ||
    item.type === "guide" ||
    isInternationalAirline;

  // Tab state for hotels that have both rooms and packages
  const hasBothRoomsAndPackages = hasRoomEditor && hasPackageEditor;
  // Default tab: "packages" if no usable rooms but has packages; otherwise "rooms"
  const defaultHotelTab = !hasRoomEditor && hasPackageEditor ? "packages" : "rooms";
  const [hotelTab, setHotelTab] = useState<"rooms" | "packages" | "meals">(defaultHotelTab);

  // Rooms currently selected on this hotel stay (empty = no room, e.g. only meals / extras were picked).
  const selectedRooms: Array<{ roomTypeName: string; capacity?: number; _quantity?: number }> =
    item.type === "hotel" ? (sel._assignedRoomTypes ?? sel._assignedRooms ?? []) : [];
  // Inventory slot (e.g. "Sun 1") the selected rooms belong to — shown beside the room chips so it is
  // visible even while the row is collapsed. Same fallback RoomAssignmentEditor uses.
  const selectedInventoryLabel: string | null =
    item.type === "hotel"
      ? ((sel.selectedInventoryName as string | null | undefined) ?? sel.hotelInventory?.[0]?.name ?? null)
      : null;
  const hasAssignedPackages = item.type === "hotel" && Array.isArray(sel._assignedPackages) && sel._assignedPackages.length > 0;

  // Single place that writes a new room selection onto the hotel and rebuilds its price snapshot.
  // Used by the Rooms tab editor and by the removable room chips in the row header.
  const commitRoomSelection = (
    newInventoryName: string | null,
    newAssignedRoomTypes: any[],
    newSeasonName: string | null,
    autoAssigned?: boolean,
  ) => {
    const merged = {
      ...sel,
      selectedInventoryName: newInventoryName,
      _assignedRoomTypes: newAssignedRoomTypes,
      _assignedRooms: newAssignedRoomTypes,
      _selectedSeasonName: newSeasonName,
      _roomsAutoAssigned: autoAssigned ?? false,
      _usePackagePricing: false,
      // A manual room change takes over from any package-bundled room.
      _packageRoomApplied: false,
      _prePackageRoomState: null,
    };
    // Rebuild the hotel's price snapshot from the NEW inventory/season/room-type selection — without this,
    // the costing page keeps using whatever room-type pricing was captured at add-time.
    merged._pricing = buildHotelPricing(merged, merged._nprPerUsd);
    onUpdateSelection(merged);
  };

  // Remove one selected room type (the "×" on its chip). Marks auto-assign as done so a default room is never snapped back in.
  const removeSelectedRoom = (roomTypeName: string) => {
    commitRoomSelection(
      sel.selectedInventoryName ?? null,
      selectedRooms.filter((r) => r.roomTypeName !== roomTypeName),
      (sel as any)._selectedSeasonName ?? null,
      true,
    );
  };

  // Lazy-fetch packages & meal/extras when a hotel is expanded but has no data loaded yet.
  // This handles hotels that were added before package support, or hotels where
  // the list API didn't return the packages array.
  const packageFetchedRef = useRef(false);
  useEffect(() => {
    if (
      !expanded ||
      item.type !== "hotel" ||
      packageFetchedRef.current ||
      ((sel.packages && sel.packages.length > 0) && sel._vendorMealExtras != null)
    ) return;

    packageFetchedRef.current = true;
    apiClient.get<any>(`/vendors/${sel.vendorId}`).then((res) => {
      const v = res.data;
      const fetchedPackages = extractVendorPackages(v);
      const fetchedMeals = (v.mealExtraServices ?? []).filter((m: any) => m.name?.trim());
      const updates: Record<string, any> = {};
      if (fetchedPackages.length > 0) {
        updates.packages = fetchedPackages;
        updates._assignedPackages = sel._assignedPackages ?? [];
      }
      if (sel._vendorMealExtras == null) {
        updates._vendorMealExtras = fetchedMeals;
        updates._selectedMealExtraIds = sel._selectedMealExtraIds ?? [];
      }
      if (Object.keys(updates).length > 0) {
        onUpdateSelection({ ...sel, ...updates });
      }
    }).catch(() => { /* silent — no data available */ });
  }, [expanded, item.type, sel.vendorId]);

  return (
    <div
      ref={rowRef}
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
          {item.type === "hotel" && !hasAssignedPackages && selectedRooms.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 5, marginTop: 4 }}>
              {selectedInventoryLabel && (
                <span
                  title={`Room inventory: ${selectedInventoryLabel}`}
                  style={{
                    display: "inline-flex", alignItems: "center",
                    fontSize: 11, fontWeight: 600, color: "#475569",
                    background: "#F1F5F9", border: "1px solid #CBD5E1",
                    borderRadius: 6, padding: "1px 7px",
                  }}
                >
                  {selectedInventoryLabel}
                </span>
              )}
              {selectedRooms.map((r) => (
                <span
                  key={r.roomTypeName}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    fontSize: 11, fontWeight: 600, color: "#4F46E5",
                    background: "#EEF2FF", border: "1px solid #C7D2FE",
                    borderRadius: 6, padding: "1px 4px 1px 7px",
                  }}
                >
                  {r._quantity ?? 1}× {r.roomTypeName}
                  <button
                    type="button"
                    title={`Remove ${r.roomTypeName}`}
                    aria-label={`Remove ${r.roomTypeName}`}
                    draggable={false}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeSelectedRoom(r.roomTypeName);
                    }}
                    style={{
                      background: "none", border: "none", cursor: "pointer", color: "#818CF8",
                      padding: 1, borderRadius: 4, display: "flex", lineHeight: 1,
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = "#EF4444")}
                    onMouseLeave={(e) => (e.currentTarget.style.color = "#818CF8")}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            item.summary && (
              <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 1 }}>{item.summary}</div>
            )
          )}
        </div>

        {hasActivityPackageEditor && (
          <span
            title="This supplier has packages — expand to choose"
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: activityAssignedCount > 0 ? "#fff" : meta.text,
              background: activityAssignedCount > 0 ? meta.accent : "#fff",
              border: `1px solid ${meta.accent}`,
              padding: "1px 7px",
              borderRadius: 6,
              flexShrink: 0,
            }}
          >
            {activityAssignedCount > 0
              ? `${activityAssignedCount}/${activityPackages.length} packages`
              : `${activityPackages.length} package${activityPackages.length !== 1 ? "s" : ""}`}
          </span>
        )}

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
          {/* Hotel: tab switcher */}
          {item.type === "hotel" && (hasRoomEditor || hasPackageEditor || hasMealsEditor) && (
            <>
              {/* Show tabs when there are multiple sections to switch between */}
              {(hasRoomEditor || hasPackageEditor || hasMealsEditor) && (
                <div style={{ display: "flex", gap: 4, marginBottom: 8, flexWrap: "wrap" }}>
                  {(hasRoomEditor || hasPackageEditor) && (
                    <>
                      {hasRoomEditor && (
                        <button
                          onClick={() => setHotelTab("rooms")}
                          style={{
                            fontSize: 11,
                            fontWeight: hotelTab === "rooms" ? 700 : 500,
                            padding: "4px 12px",
                            borderRadius: 7,
                            border: hotelTab === "rooms" ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
                            background: hotelTab === "rooms" ? "#EEF2FF" : "#fff",
                            color: hotelTab === "rooms" ? "#4F46E5" : "#64748B",
                            cursor: "pointer",
                          }}
                        >
                          Rooms
                        </button>
                      )}
                      {hasPackageEditor && (
                        <button
                          onClick={() => setHotelTab("packages")}
                          style={{
                            fontSize: 11,
                            fontWeight: hotelTab === "packages" ? 700 : 500,
                            padding: "4px 12px",
                            borderRadius: 7,
                            border: hotelTab === "packages" ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
                            background: hotelTab === "packages" ? "#EEF2FF" : "#fff",
                            color: hotelTab === "packages" ? "#4F46E5" : "#64748B",
                            cursor: "pointer",
                          }}
                        >
                          Packages
                        </button>
                      )}
                    </>
                  )}
                  {hasMealsEditor && (
                    <button
                      onClick={() => setHotelTab("meals")}
                      style={{
                        fontSize: 11,
                        fontWeight: hotelTab === "meals" ? 700 : 500,
                        padding: "4px 12px",
                        borderRadius: 7,
                        border: hotelTab === "meals" ? "1.5px solid #059669" : "1px solid #E2E8F0",
                        background: hotelTab === "meals" ? "#ECFDF5" : "#fff",
                        color: hotelTab === "meals" ? "#059669" : "#64748B",
                        cursor: "pointer",
                      }}
                    >
                      Meals & Extras
                      {(sel._selectedMealExtraIds ?? []).length > 0 && (
                        <span style={{
                          marginLeft: 5, fontSize: 10, fontWeight: 700,
                          background: "#059669", color: "#fff",
                          borderRadius: 10, padding: "1px 5px",
                        }}>
                          +{(sel._selectedMealExtraIds ?? []).length}
                        </span>
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Rooms tab — this single block handles BOTH the "has tabs"
                  case and the "rooms only, no tab switcher" case. There used
                  to be a second, near-identical block gated on
                  `!hasPackageEditor && !hasMealsEditor && hasRoomEditor`, but
                  that condition is also true whenever hotelTab === "rooms"
                  (the default tab when there are no packages/meals), so both
                  blocks rendered at the same time — the duplicate
                  room-inventory table bug. Keeping only one block fixes it. */}
              {hotelTab === "rooms" && hasRoomEditor && (sel as any)._packageRoomApplied && getPackageRoom(sel._assignedPackages) && (
                <div
                  style={{
                    marginBottom: 8, padding: "8px 10px", borderRadius: 8,
                    background: "#ECFDF5", border: "1px solid #A7F3D0",
                    fontSize: 11, color: "#047857", fontWeight: 600,
                  }}
                >
                  Room provided by package “{getPackageRoom(sel._assignedPackages)!.packageName}”:{" "}
                  {packageRoomLabel(getPackageRoom(sel._assignedPackages)!.room)}.
                  <span style={{ fontWeight: 400, marginLeft: 4 }}>
                    Deselect the package to choose a different room.
                  </span>
                </div>
              )}
              {hotelTab === "rooms" && hasRoomEditor && (
                <div
                  style={(sel as any)._packageRoomApplied ? { pointerEvents: "none", opacity: 0.6 } : undefined}
                  aria-disabled={(sel as any)._packageRoomApplied ? true : undefined}
                >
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
                  hasAutoAssigned={(sel as any)._roomsAutoAssigned ?? false}
                  groupSize={groupSize}
                  onUpdate={commitRoomSelection}
                />
                </div>
              )}

              {/* Packages tab */}
              {(hotelTab === "packages" || (!hasBothRoomsAndPackages && !hasRoomEditor && !hasMealsEditor)) && hasPackageEditor && (
                <PackageSelectionEditor
                  packages={sel.packages as VendorPackage[]}
                  assignedPackages={(sel._assignedPackages as AssignedPackage[]) ?? []}
                  groupSize={groupSize}
                  gitFitType={gitFitType}
                  onUpdate={(assigned) => {
                    const merged: any = {
                      ...sel,
                      _assignedPackages: assigned,
                      _usePackagePricing: assigned.length > 0,
                    };
                    // A package that bundles a room replaces the auto-assigned room (and
                    // deselecting it restores the previous room). {} when no room is involved.
                    const roomPatch = buildPackageRoomPatch(sel, assigned, groupSize);
                    if (Object.keys(roomPatch).length > 0) {
                      Object.assign(merged, roomPatch);
                      merged._pricing = buildHotelPricing(merged, merged._nprPerUsd);
                    }
                    onUpdateSelection(merged);
                  }}
                  vendorAgentPricing={(sel.agentPricing as Array<{ agent: string; currency: string; markup: number }>) ?? null}
                  selectedAgentNames={selectedAgentNames}
                />
              )}

              {/* Meals & Extras tab */}
              {hotelTab === "meals" && hasMealsEditor && (
                <MealsExtrasEditor
                  vendorMealExtras={vendorMealExtras}
                  selectedIds={(sel._selectedMealExtraIds as string[]) ?? []}
                  assignedRoomTypes={(sel._assignedRoomTypes ?? sel._assignedRooms ?? []) as Array<{ roomTypeName: string }>}
                  hasAgentPricing={!!(
                    selectedAgentNames?.length &&
                    (sel.agentPricing as Array<{ agent: string }> | null | undefined)?.some(
                      (ap) => selectedAgentNames!.some((name) => name.toLowerCase() === ap.agent.toLowerCase())
                    )
                  )}
                  gitFitType={gitFitType}
                  groupSize={groupSize}
                  vendorCurrency={sel.vendorCurrency}
                  nprPerUsd={sel._nprPerUsd}
                  onUpdate={(ids) =>
                    onUpdateSelection({
                      ...sel,
                      _selectedMealExtraIds: ids,
                    })
                  }
                />
              )}
            </>
          )}
          {/* Partner Inbound: margin (Super Admin editable), price per pax size, single supplement */}
          {item.type === "partnerInbound" && (
            <PartnerInboundEditor
              sel={sel}
              groupSize={groupSize}
              onUpdate={(patch) => onUpdateSelection(patch)}
              marginRequestContext={marginRequestContext}
              highlight={autoExpand}
            />
          )}
          {/* Activity Supplier: package dropdown */}
          {item.type === "activitySupplier" && hasActivityPackageEditor && (
            <PackageSelectionEditor
              variant="activity"
              packages={activityPackages}
              assignedPackages={(sel._assignedPackages as AssignedPackage[]) ?? []}
              groupSize={groupSize}
              gitFitType={gitFitType}
              onUpdate={(assigned) =>
                onUpdateSelection({
                  ...sel,
                  // Persist what the costing needs (the vendor's packages +
                  // currency) only once the user actually picks something.
                  packages: activityPackages,
                  vendorCurrency: activityVendorCurrency,
                  _assignedPackages: assigned,
                })
              }
              vendorAgentPricing={(sel.agentPricing as Array<{ agent: string; currency: string; markup: number }>) ?? null}
              selectedAgentNames={selectedAgentNames}
              vendorCurrency={activityVendorCurrency}
              nprPerUsd={nprPerUsd ?? sel._nprPerUsd ?? null}
            />
          )}
          {item.type === "transport" && (() => {
            // Local Transport group services (partnerType === "LOCAL_VEHICLE")
            // are priced per person or per reservation, not by vehicle
            // capacity — show the pricing-mode picker instead of the
            // capacity/vehicle-type checklist used for everything else.
            const allRates: any[] = sel.allVehicleRates ?? [];
            const selectedRate = allRates.find((r: any) => r.vehicleTypeId === sel.vehicleTypeId) ?? allRates[0];
            const isLocalVehicle = selectedRate?.partnerType === "LOCAL_VEHICLE";

            // Optional flight details (date / 24h time / number), shown under
            // either editor below and saved on the transport selection.
            const flightFields = (
              <TransportFlightFields
                flightDate={sel.flightDate ?? null}
                flightTime={sel.flightTime ?? null}
                flightNumber={sel.flightNumber ?? null}
                onUpdate={(patch) => onUpdateSelection({ ...sel, ...patch })}
              />
            );

            if (isLocalVehicle) {
              return (
                <>
                <LocalVehiclePricingEditor
                  rate={selectedRate}
                  mode={sel.localPricingMode === "reservation" ? "reservation" : "per_person"}
                  groupSize={groupSize}
                  onUpdate={(mode) =>
                    onUpdateSelection({
                      ...sel,
                      localPricingMode: mode,
                    })
                  }
                  manualPerPersonNpr={sel._localManualPerPersonNpr ?? null}
                  manualVehicleNpr={sel._localManualVehicleNpr ?? null}
                  manualPax={sel._localManualPax ?? null}
                  manualMarkupPct={sel._localManualMarkupPct ?? null}
                  legacyManualUsd={sel._localManualPrice ?? null}
                  nprPerUsd={nprPerUsd ?? sel._nprPerUsd ?? null}
                  onUpdateManual={({ perPersonNpr, vehicleNpr, pax: paxPerVehicle, markupPct }) =>
                    onUpdateSelection({
                      ...sel,
                      _localManualPerPersonNpr: perPersonNpr,
                      _localManualVehicleNpr: vehicleNpr,
                      _localManualPax: paxPerVehicle,
                      _localManualMarkupPct: markupPct,
                      // An NPR rate replaces any earlier USD manual price; with
                      // no NPR rate entered (e.g. only the markup was edited, or
                      // everything was cleared) keep / clear the legacy value
                      // accordingly so an old saved USD price is never lost by
                      // accident.
                      _localManualPrice:
                        (perPersonNpr != null && perPersonNpr > 0) || (vehicleNpr != null && vehicleNpr > 0)
                          ? null
                          : (perPersonNpr == null && vehicleNpr == null && paxPerVehicle == null && markupPct == null)
                            ? null
                            : (sel._localManualPrice ?? null),
                    })
                  }
                />
                {flightFields}
                </>
              );
            }

            return (
              <>
              <VehicleAssignmentEditor
                allRates={allRates}
                selectedVehicleTypeId={sel.vehicleTypeId ?? null}
                selectedVehicleTypeIds={sel._selectedVehicleTypeIds ?? null}
                vehicleQty={sel._vehicleQty ?? 1}
                groupSize={groupSize}
                tourLeaderCount={tourLeaderCount}
                onUpdate={(vtId, vtName, qty, selectedIds) =>
                  onUpdateSelection({
                    ...sel,
                    vehicleTypeId: vtId,
                    vehicleTypeName: vtName,
                    _vehicleQty: qty,
                    _selectedVehicleTypeIds: selectedIds,
                  })
                }
              />
              {flightFields}
              </>
            );
          })()}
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
          {hasFlightDetailsEditor && (
            <AirlineFlightFields
              flightNumber={sel.flightNumber ?? null}
              flightDate={sel.flightDate ?? null}
              flightArrivalDate={sel.flightArrivalDate ?? null}
              flightTime={sel.flightTime ?? null}
              onUpdate={(patch) => onUpdateSelection({ ...sel, ...patch })}
            />
          )}
          {isInternationalAirline && (
            <AirlineFareEditor
              // Base price BEFORE margin — falls back to the old
              // (pre-margin) pricePerPerson for selections saved before this
              // field existed, so nothing already saved looks wrong.
              pricePerPerson={sel._pricing?.basePricePerPerson ?? sel._pricing?.pricePerPerson ?? 0}
              marginPerPerson={sel._pricing?.marginPerPerson ?? 0}
              isManualPrice={!!sel._pricing?.isManualPrice || sel._manualPricePerPerson != null}
              sectorName={sel.sectorName}
              airlineType={sel._selectedAirlineType === "charter" ? "charter" : "international"}
              onUpdate={(manualPrice, margin) => {
                // Clearing the price override (manualPrice === null) falls
                // back to the service's own indicative price, not the just-
                // cleared figure. Clearing the margin (margin === null)
                // resets it to 0 — margin has no "indicative" fallback.
                const basePricePerPerson = manualPrice ?? sel._pricing?.indicativePricePerPerson ?? 0;
                const marginPerPerson = margin ?? 0;
                onUpdateSelection({
                  ...sel,
                  _manualPricePerPerson: manualPrice,
                  _marginPerPerson: margin,
                  _pricing: {
                    ...sel._pricing,
                    type: "airline",
                    airlineType: sel._selectedAirlineType === "charter" ? "charter" : "international",
                    basePricePerPerson,
                    marginPerPerson,
                    // The TOTAL — this is what every costing/verify/PDF
                    // consumer reads as `pricePerPerson`, so price + margin
                    // flows through everywhere automatically.
                    pricePerPerson: basePricePerPerson + marginPerPerson,
                    isManualPrice: manualPrice != null,
                  },
                });
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}