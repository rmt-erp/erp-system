"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Plus, ChevronDown, Image as ImageIcon, X, Loader2, Trash2, PackagePlus } from "lucide-react";
import { Itinerary, ItineraryDay, ItineraryDayImage } from "@/lib/api/itineraryApi";
import { apiClient } from "@/lib/api/client";
import { uploadItineraryDayImages } from "@/lib/api/inventory";
import {
  buildSelectionPricing,
  buildHotelPricing,
  buildTransportPricing,
  buildActivitySupplierRatePricing,
  activitySupplierCostPerPax,
  syncActivitySupplierPackages,
  localManualSummaryLabel,
} from "../../../components/ResolvePricing";
import { uniqueSeasons } from "../../../components/HotelSeasons";
import { applyRateValidity, pickValidityIdForDate, itineraryDayDate } from "../../../components/vendorValidity";
import {
  LocalDayItem,
  AddItemType,
  HotelInventorySlot,
  AssignedRoomType,
  ResolvedRoomType,
  InventoryRoomType,
  ActivitySupplierRateWithPrice,
  DAY_COLORS,
} from "./types";
import {
  autoAssignRooms,
  resolveRoomCapacity,
  inferCapacityFromTierName,
  findClosestVehicle,
  calcVehicleQty,
  calcGuideQty,
  extractVendorPackages,
  extractActivitySupplierRates,
  summarizeAssignedPackages,
} from "./planHelpers";
import { EditableDayTitle, DayItemRow } from "./DayItemRow";
import {
  buildPartnerInboundSelection,
  applyPartnerInboundPatch,
  getEffectiveMarginPct,
} from "./PartnerInbound";
import { TypePickerModal, ItemSearchModal, ActivitySupplierRateModal } from "./Modals";
import { GlobalItemSearchModal } from "./GlobalItemSearchModal";
import { CommentPopover } from "../../../components/CommentPopover";
// Shows the package's own title + activities for a day created by a multi-day
// hotel package (see lib/package-days.ts). Renders nothing for any other day.
import { PackageDayInfoBlock } from "../../../../bookings/new/[itineraryId]/components/BookingDayAccordion";

// Comment threads are backend rows keyed by a real Itinerary UUID.
// DayAccordion is also reused against client-only "synthetic" itineraries
// that never round-trip through the backend (see ServiceItemsBuilder and
// BookingAddedServicesAccordion — both use plain string ids like
// "service-only" or "booking-added-<bookingId>" instead of a UUID). Firing
// the comments fetch for one of those ids 400s on the backend's UUID
// validation, so it's gated here rather than in every caller.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isRealItineraryId(id: string | null | undefined): boolean {
  return !!id && UUID_RE.test(id);
}

// Generates a short unique key used to distinguish multiple instances of the
// SAME vendor/service added to the same day (e.g. two rooms of the same
// hotel, two rotations of the same guide). Stored on the selection object as
// `_instanceKey` so rows, drag-order, delete, and update can all target the
// exact instance instead of accidentally matching every row that shares the
// same vendorId/serviceId.
function genInstanceKey(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

interface DayAccordionProps {
  day: ItineraryDay;
  itinerary: Itinerary;
  isOpen: boolean;
  isActive: boolean;
  onToggle: () => void;
  onActivate: () => void;
  onUpdateDay: (d: ItineraryDay) => void;
  onReorderDay: (from: number, to: number) => void;
  vehicleTypes: any[];
  guideRoles: any[];
  gitFitType: "GIT" | "FIT";
  inventoryRoomTypes: InventoryRoomType[];
  dragDayRef: React.MutableRefObject<number | null>;
  dayWrapRef: React.MutableRefObject<Record<number, HTMLDivElement | null>>;
  nprPerUsd: number;
  /** Agent names selected on the itinerary (resolved from selectedAgentIds) */
  selectedAgentNames?: string[] | null;
  /**
   * Whether the caller is allowed to delete THIS day outright (as opposed to
   * just clearing its items). Left `false`/unset by every existing caller
   * (ServiceItemsBuilder, BookingAddedServicesAccordion) so they render
   * exactly as before — only the itinerary plan page opts in, gated there
   * on the `itinerary.deleteDay` permission (Super Admin / Admin /
   * Administrator — see usePermission('itinerary.deleteDay')) and on the
   * itinerary not being locked.
   */
  canDelete?: boolean;
  /** Deletes this day. Only ever called when `canDelete` is true. */
  onDeleteDay?: (dayNumber: number) => void;
  /**
   * Optional override for the confirm() prompt shown before calling
   * `onDeleteDay`. Defaults to the itinerary-plan-page wording ("...the days
   * after it will shift up..."), which isn't accurate for a caller that only
   * ever allows deleting a trailing day with nothing after it (see
   * BookingAddedServicesAccordion) — such callers can pass their own message.
   */
  deleteConfirmMessage?: string;
  /**
   * Booking pages (New Booking's service builder, Edit Booking) pass this to
   * swap the "Add images" button for an "Add package" button. Called with the
   * day it was clicked on; the caller opens its package picker and merges the
   * chosen itinerary in. Left unset on the itinerary plan page, which keeps
   * "Add images" exactly as before.
   */
  onAddPackage?: (day: ItineraryDay) => void;
  /** Hides "Add images" without adding anything in its place. */
  hideAddImages?: boolean;
  /**
   * Shows a search icon in the "Add item" type picker that opens a single
   * search across all item types (vendors, services, package names).
   * Off by default so other screens that reuse DayAccordion (booking pages)
   * are unchanged; the itinerary plan page turns it on.
   */
  enableItemSearch?: boolean;
  /**
   * Opened from a notification: the `_instanceKey` of the day item to expand and
   * scroll to (e.g. a Partner Inbound margin request). Only set on the matching day.
   */
  focusItemKey?: string | null;
  /**
   * Shows only the items and the "Add item" button: no day header, card border
   * or collapse. Used by Create Extra Sale, where "Day 1" confused users.
   * Off by default so every other screen is unchanged.
   */
  bare?: boolean;
  /** With `bare`, hides "Add item" (the follow-on days of a hotel package). */
  hideAddItem?: boolean;
  /**
   * Booking pages only (create / edit / amend): domestic flights get flight number, departure date, arrival date
   * and flight time inputs. Off by default, so the itinerary plan page is unchanged.
   */
  bookingFlightFields?: boolean;
}

export function DayAccordion({
  day,
  itinerary,
  isOpen,
  isActive,
  onToggle,
  onActivate,
  onUpdateDay,
  onReorderDay,
  vehicleTypes,
  guideRoles,
  gitFitType,
  inventoryRoomTypes,
  dragDayRef,
  dayWrapRef: externalDayWrapRef,
  nprPerUsd,
  selectedAgentNames,
  canDelete = false,
  onDeleteDay,
  deleteConfirmMessage,
  onAddPackage,
  hideAddImages = false,
  enableItemSearch = false,
  focusItemKey = null,
  bare = false,
  hideAddItem = false,
  bookingFlightFields = false,
}: DayAccordionProps) {
  const { bg, accent } = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
  const [localItems, setLocalItems] = useState<LocalDayItem[]>([]);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [addingTypeState, setAddingType] = useState<AddItemType | null>(null);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  // Holds a just-picked Activity Supplier vendor that has MORE THAN ONE
  // configured activity, while the user chooses which one(s) to add via
  // ActivitySupplierRateModal. Null the rest of the time.
  const [pendingActivitySupplier, setPendingActivitySupplier] = useState<{
    vendorId: string;
    vendorName: string;
    vendor: any;
    rates: ActivitySupplierRateWithPrice[];
  } | null>(null);
  const [isDayDragOver, setIsDayDragOver] = useState(false);
  const internalWrapRef = useRef<HTMLDivElement>(null);
  const dayHandleRef = useRef<HTMLDivElement>(null);
  const skipNextRebuild = useRef(false);
  const groupSize = itinerary.groupSize;
  // Tour leader(s) always travel with the group — bump the pax considered ONLY
  // when auto-selecting which vehicle fits everyone at add-time. Does not
  // affect groupSize itself or any per-person price split (handled separately
  // in the costing sheet via ResolvePricing's transportCostPerPax).
  const vehicleSelectionPax = groupSize + (itinerary.hasTourLeader ? (itinerary.tourLeaderCount ?? 0) : 0);

  const [itemDragState, setItemDragState] = useState<{ draggingId: string | null }>({ draggingId: null });
  const itemDragOrder = useRef<LocalDayItem[]>([]);

  // Day images (free-standing photos, independent of hotel/transport/etc. items)
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const dayImages: ItineraryDayImage[] = (day as any).images ?? [];

  const handleAddImagesClick = () => {
    imageInputRef.current?.click();
  };

  const handleImagesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ""; // allow re-selecting the same file(s) later
    if (files.length === 0) return;
    setIsUploadingImages(true);
    try {
      const { urls } = await uploadItineraryDayImages(files);
      const newImages: ItineraryDayImage[] = urls.map((url) => ({
        id: `img-${Date.now()}-${Math.round(Math.random() * 1e9)}`,
        url,
      }));
      onUpdateDay({ ...day, images: [...dayImages, ...newImages] } as any);
    } catch (err) {
      console.error("Failed to upload images", err);
    } finally {
      setIsUploadingImages(false);
    }
  };

  const handleDeleteImage = (imageId: string) => {
    onUpdateDay({ ...day, images: dayImages.filter((img) => img.id !== imageId) } as any);
  };

  // Build local items from day data
  useEffect(() => {
    if (skipNextRebuild.current) {
      skipNextRebuild.current = false;
      return;
    }

    const items: LocalDayItem[] = [];

    for (const h of day.hotelSelections ?? []) {
      if (!h.vendorId) continue;
      const assigned: AssignedRoomType[] =
        (h as any)._assignedRoomTypes ?? (h as any)._assignedRooms ?? [];
      const assignedPkgs: any[] = (h as any)._assignedPackages ?? [];
      let summary: string;
      if (assignedPkgs.length > 0) {
        summary = summarizeAssignedPackages(assignedPkgs);
      } else if (assigned.length > 0) {
        summary = assigned
          .map((r) => `${r._quantity ?? 1}× ${r.roomTypeName} (cap ${r.capacity ?? "?"})`)
          .join(", ");
      } else {
        summary = "No rooms/packages assigned";
      }
      // _instanceKey (present on every newly-added selection) disambiguates
      // multiple rows for the same vendor; legacy rows without it fall back
      // to the old vendorId-based id.
      const hKey = (h as any)._instanceKey;
      items.push({ id: hKey ? `h-${hKey}` : `h-${h.vendorId}`, type: "hotel", name: h.vendorName, summary, selectionData: h });
    }
    for (const t of day.transportSelections ?? []) {
      if (!t.vendorId) continue;
      const qty = (t as any)._vehicleQty ?? 1;
      const vName = t.vehicleTypeName ?? "Vehicle";
      const tKey = (t as any)._instanceKey;
      // Local Transport group items are priced per person or per
      // reservation, not by vehicle count — show the chosen mode instead of
      // the generic "qty × vehicle" summary used for capacity-based rates.
      const tRates: any[] = (t as any).allVehicleRates ?? [];
      const tSelRate = tRates.find((r: any) => r.vehicleTypeId === (t as any).vehicleTypeId) ?? tRates[0];
      const isLocalVehicle = tSelRate?.partnerType === "LOCAL_VEHICLE";
      const summary = isLocalVehicle
        ? (localManualSummaryLabel(t) ??
          ((t as any).localPricingMode === "reservation" ? "Per Reservation" : "Per Person"))
        : `${qty}× ${vName}`;
      items.push({ id: tKey ? `t-${tKey}` : `t-${t.vendorId}`, type: "transport", name: t.vendorName, summary, selectionData: t });
    }
    for (const a of day.airlineSelections ?? []) {
      if (!a.vendorId) continue;
      const aKey = (a as any)._instanceKey;
      const aType = (a as any)._selectedAirlineType;
      const summary = `${a.sectorName ?? "Flight"}${aType === "charter" ? " · Charter (fare editable)" : aType === "international" ? " · International (fare editable)" : ""}`;
      const flight = [(a as any).flightNumber, (a as any).flightDate, (a as any).flightTime].filter(Boolean).join(" · ");
      items.push({ id: aKey ? `a-${aKey}` : `a-${a.vendorId}`, type: "airline", name: a.vendorName, summary: flight ? `${summary} · ${flight}` : summary, selectionData: a });
    }
    for (const g of day.guideSelections ?? []) {
      if (!g.serviceId) continue;
      const qty = (g as any)._guideQty ?? 1;
      const gKey = (g as any)._instanceKey;
      items.push({ id: gKey ? `g-${gKey}` : `g-${g.serviceId}`, type: "guide", name: g.serviceName, summary: `${qty}× ${g.roleName ?? "Guide"}`, selectionData: g });
    }
    for (const p of day.permitSelections ?? []) {
      if (!p.serviceId) continue;
      const pKey = (p as any)._instanceKey;
      items.push({ id: pKey ? `p-${pKey}` : `p-${p.serviceId}`, type: "permit", name: p.serviceName, summary: p.permitName ?? "Permit", selectionData: p });
    }
    for (const ac of day.activitySelections ?? []) {
      if (!ac.activityId) continue;
      const desc = (ac as any).description;
      const acKey = (ac as any)._instanceKey;
      items.push({ id: acKey ? `ac-${acKey}` : `ac-${ac.activityId}`, type: "activity", name: ac.activityName ?? "Activity", summary: desc ?? "Activity", selectionData: ac });
    }
    for (const sup of day.activitySupplierSelections ?? []) {
      if (!sup.vendorId) continue;
      // Entries created via the multi-activity picker carry a _rateKey so
      // several activities from the SAME vendor can coexist as separate rows;
      // _instanceKey (present on every newly-added selection, including
      // repeated adds of the same vendor+rate) takes priority when present.
      // Legacy entries with neither fall back to the original id shape.
      const supKey = (sup as any)._instanceKey;
      const rateKey = (sup as any)._rateKey;
      const itemId = supKey
        ? `as-${supKey}`
        : rateKey != null
        ? `as-${sup.vendorId}-${rateKey}`
        : `as-${sup.vendorId}`;
      // Partner Inbound items share this array (so every booking / PDF /
      // amend pipeline that walks it keeps working) but show as their own type.
      if ((sup as any)._isPartnerInbound === true) {
        items.push({ id: itemId, type: "partnerInbound", name: sup.vendorName, summary: `Partner Inbound · ${getEffectiveMarginPct(sup)}% margin`, selectionData: sup });
      } else {
        items.push({ id: itemId, type: "activitySupplier", name: sup.vendorName, summary: sup.activityName ?? "Activity Supplier", selectionData: sup })
      };
    }

    const savedOrder: string[] | null | undefined = (day as any)._itemOrder;
    let orderedItems = items;
    if (savedOrder && savedOrder.length > 0) {
      const orderMap = new Map(savedOrder.map((id: string, idx: number) => [id, idx]));
      orderedItems = [...items].sort((a, b) => {
        const ai = orderMap.has(a.id) ? orderMap.get(a.id)! : 9999;
        const bi = orderMap.has(b.id) ? orderMap.get(b.id)! : 9999;
        return ai - bi;
      });
    }

    // Deduplicate by id — guards against duplicate vendorId/serviceId entries
    // that can appear when state updates race with each other
    const seen = new Set<string>();
    const dedupedItems = orderedItems.filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });

    setLocalItems(dedupedItems);
    itemDragOrder.current = dedupedItems;
  }, [day]);

  // Day drag handle
  useEffect(() => {
    const handle = dayHandleRef.current;
    const wrap = internalWrapRef.current;
    if (!handle || !wrap) return;
    const onDown = () => { wrap.draggable = true; };
    const onUp = () => { wrap.draggable = false; };
    handle.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    return () => {
      handle.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const handleDeleteItem = (itemId: string) => {
    const item = localItems.find((i) => i.id === itemId);
    if (!item) return;
    let updated = { ...day };
    // Match on object identity (the exact selection instance), not on
    // vendorId/serviceId — several rows can now share the same vendor/service,
    // and deleting one must not remove its siblings.
    if (item.type === "hotel")     updated.hotelSelections     = (day.hotelSelections ?? []).filter((h) => h !== item.selectionData);
    if (item.type === "transport") updated.transportSelections = (day.transportSelections ?? []).filter((t) => t !== item.selectionData);
    if (item.type === "airline")   updated.airlineSelections   = (day.airlineSelections ?? []).filter((a) => a !== item.selectionData);
    if (item.type === "guide")     updated.guideSelections     = (day.guideSelections ?? []).filter((g) => g !== item.selectionData);
    if (item.type === "permit")    updated.permitSelections    = (day.permitSelections ?? []).filter((p) => p !== item.selectionData);
    if (item.type === "activity")  updated.activitySelections  = (day.activitySelections ?? []).filter((a) => a !== item.selectionData);
    if (item.type === "activitySupplier" || item.type === "partnerInbound") {
      updated.activitySupplierSelections = (day.activitySupplierSelections ?? []).filter((s: any) => s !== item.selectionData);
    }
    const prevOrder: string[] = (day as any)._itemOrder ?? [];
    (updated as any)._itemOrder = prevOrder.filter((id) => id !== itemId);
    onUpdateDay(updated);
  };

  const handleUpdateSelection = (item: LocalDayItem, updated: any) => {
    let updatedDay = { ...day };

    if (item.type === "hotel") {
      const merged = { ...item.selectionData, ...updated };
      merged._nprPerUsd = nprPerUsd;
      merged._pricing = buildHotelPricing(merged, nprPerUsd);
      // Match by object identity — multiple hotel rows can share a vendorId,
      // so update only the exact instance being edited.
      updatedDay.hotelSelections = (day.hotelSelections ?? []).map((h) =>
        h === item.selectionData ? merged : h,
      );
    } else if (item.type === "transport") {
      const merged = { ...item.selectionData, ...updated };
      merged._nprPerUsd = nprPerUsd;
      // Use buildTransportPricing (not a manual object) so the agent price is
      // computed with the same nett-based formula as the Agent tab and stays
      // in sync with the current exchange rate — see resolveTransportAgentNettUsd.
      merged._pricing = buildTransportPricing(merged, merged, nprPerUsd);
      updatedDay.transportSelections = (day.transportSelections ?? []).map((t) =>
        t === item.selectionData ? merged : t,
      );
    } else if (item.type === "guide") {
      const merged = { ...item.selectionData, ...updated };
      if (merged._pricing) {
        merged._pricing = {
          ...merged._pricing,
          maxCapacity: merged._guideRole?.maxCapacity ?? null,
        };
      }
      updatedDay.guideSelections = (day.guideSelections ?? []).map((g) =>
        g === item.selectionData ? merged : g,
      );
    } else if (item.type === "activitySupplier") {
      // Ticking / un-ticking packages changes what this row is called and what
      // it costs — keep activityName, _pricing and totalUsd in step with
      // _assignedPackages (and restore the original activity when none left).
      const merged = syncActivitySupplierPackages(
        { ...item.selectionData, ...updated, _nprPerUsd: nprPerUsd },
        groupSize,
        nprPerUsd,
        selectedAgentNames,
      );
      updatedDay.activitySupplierSelections = (day.activitySupplierSelections ?? []).map((s: any) =>
        s === item.selectionData ? merged : s,
      );
    } else if (item.type === "partnerInbound") {
      // Per-item margin / per-pax prices / single supplement. Stays on this
      // day item only — never written back to the vendor.
      const merged = applyPartnerInboundPatch(item.selectionData, updated, groupSize);
      updatedDay.activitySupplierSelections = (day.activitySupplierSelections ?? []).map((s: any) =>
        s === item.selectionData ? merged : s,
      );
    } else if (item.type === "airline") {
      // International fare edits arrive with `_manualPricePerPerson` and a
      // fully-formed `_pricing` already built by AirlineFareEditor/DayItemRow
      // — just merge and persist, matching the exact selection instance
      // (several rows can share the same vendorId/serviceId).
      const merged = { ...item.selectionData, ...updated };
      updatedDay.airlineSelections = (day.airlineSelections ?? []).map((a) =>
        a === item.selectionData ? merged : a,
      );
    }

    onUpdateDay(updatedDay);
  };

  // Guides / porters: the collapsed row's "N×" must match what the expanded
  // editor (GuideAssignmentEditor) computes — ceil(pax / role max capacity).
  // The count stored on the selection (_guideQty) can lag behind (it is only
  // re-synced once the row is expanded), so the row summary is derived live
  // from the current group size instead. Display only: nothing is written to
  // the selection here, and rows without a role capacity keep the stored qty.
  const withLiveGuideQty = (item: LocalDayItem): LocalDayItem => {
    if (item.type !== "guide") return item;
    const g: any = item.selectionData;
    const maxCap = Number(g?._guideRole?.maxCapacity);
    if (!(maxCap > 0) || !(groupSize > 0)) return item;
    const qty = Math.max(1, Math.ceil(groupSize / maxCap));
    return { ...item, summary: `${qty}× ${g?.roleName ?? "Guide"}` };
  };

  // Item drag handlers
  const handleItemDragStart = useCallback(
    (itemId: string) => {
      setItemDragState({ draggingId: itemId });
      itemDragOrder.current = [...localItems];
    },
    [localItems],
  );

  const handleItemDragEnter = useCallback(
    (targetId: string) => {
      const fromId = itemDragState.draggingId;
      if (!fromId || fromId === targetId) return;
      setLocalItems((prev) => {
        const arr = [...prev];
        const fi = arr.findIndex((x) => x.id === fromId);
        const ti = arr.findIndex((x) => x.id === targetId);
        if (fi < 0 || ti < 0) return prev;
        const [moved] = arr.splice(fi, 1);
        arr.splice(ti, 0, moved);
        itemDragOrder.current = arr;
        return arr;
      });
    },
    [itemDragState.draggingId],
  );

  const handleItemDragEnd = useCallback(() => {
    setItemDragState({ draggingId: null });
    const newOrder = itemDragOrder.current.map((item) => item.id);
    skipNextRebuild.current = true;
    onUpdateDay({ ...day, _itemOrder: newOrder } as any);
  }, [day, onUpdateDay]);

  // `typeOverride` is used by the global search, which already knows each
  // result's type; the per-type picker omits it and falls back to the state.
  const handleItemSelected = async (opt: any, typeOverride?: AddItemType) => {
    const addingType = typeOverride ?? addingTypeState;
    setAddingType(null);
    let updated = { ...day };

    if (addingType === "hotel") {
      try {
        const vRes = await apiClient.get<any>(`/vendors/${opt.id}`);
        // Hotels with several rate validities: price off the validity that covers
        // this day's date (falls back to the base rates — the old behaviour — when
        // the itinerary has no start date or no validity covers it).
        const validityId = pickValidityIdForDate(
          vRes.data,
          itineraryDayDate((itinerary as any)?.startDate, day.dayNumber),
        );
        const v = applyRateValidity(vRes.data, validityId);

        const vendorPackages = extractVendorPackages(v);
        const hasPackages = vendorPackages.length > 0;
        const hasRoomRates =
          Array.isArray(v.roomTypeRates) && v.roomTypeRates.length > 0;

        // ── Packages path ────────────────────────────────────────────────
        // Use packages-only mode when: has packages AND no room TYPE rates.
        // Note: a hotel may have hotelRooms (inventory slot names) but still
        // have no roomTypeRates — in that case packages should be shown.
        if (hasPackages && !hasRoomRates) {
          const hotelSel: any = {
            vendorId: opt.id,
            vendorName: opt.label,
            _instanceKey: genInstanceKey(),
            _rateValidityId: validityId,
            packages: vendorPackages,
            _assignedPackages: [], // user will select packages from PackageSelectionEditor
            rooms: [],
            // Still store hotelRooms as hotelInventory so the UI can show
            // room inventory names if needed, but no room types = no room editor
            hotelInventory: (v.hotelRooms ?? []).map((slot: any) => ({
              name: slot.name,
              quantity: slot.quantity,
              seasons: [],
              roomTypes: [],
            })),
            selectedInventoryName: null,
            _assignedRoomTypes: [],
            _assignedRooms: [],
            currency: "USD",
            agentId: null,
            agentName: null,
            agentPricing: v.agentPricing ?? null,
            vendorCurrency: v.currency ?? "NPR",
            isTrekkingLodge: v.isTrekkingLodge ?? false,
            partnerGroupId: v.partnerGroupId ?? null,
            partnerGroupName: v.partnerGroupName ?? null,
            // Meals & Extras from vendor
            _vendorMealExtras: (v.mealExtraServices ?? []).filter((m: any) => m.name?.trim()),
            _selectedMealExtraIds: [] as string[],
          };
          hotelSel._nprPerUsd = nprPerUsd;
          hotelSel._pricing = buildHotelPricing(hotelSel, nprPerUsd);
          updated.hotelSelections = [
            ...(day.hotelSelections ?? []),
            hotelSel,
          ];
          const prevOrder: string[] = (day as any)._itemOrder ?? [];
          (updated as any)._itemOrder = [...prevOrder, `h-${opt.id}`];
          onUpdateDay(updated);
          return;
        }

        // ── Room rates path (existing logic) ─────────────────────────────
        // IMPORTANT: `v.roomTypeRates` is an array with ONE ENTRY PER PHYSICAL
        // ROOM / INVENTORY SLOT (e.g. "Sun 1", "Sun 2", "Moon 1", "Moon 2" —
        // see Vendor Step 2 "Hotel Inventory"). Each entry's `roomTypeName` is
        // that SLOT's name, and its own `seasons[]` holds that slot's season
        // + tier (Single BB / Double BB / Extra Bed BB / …) pricing — i.e.
        // pricing is per-slot, not shared hotel-wide.
        //
        // The old code below used to walk EVERY slot's seasons into one
        // shared `seasonMap` keyed only by season NAME, and dedup room tiers
        // by TIER NAME across slots. That silently collapsed e.g. "Sun 1"'s
        // and "Sun 2"'s "Double BB" rates into a single entry — whichever
        // slot happened to be processed first "won" for every slot, so
        // selecting "Sun 2" in the dropdown could still price using "Sun 1"'s
        // rate. Each slot must keep its OWN seasons/room-types instead.
        const resolvedRoomTypes: ResolvedRoomType[] = (
          v.roomTypeRates ?? []
        ).map((r: any) => ({
          roomTypeName: r.roomTypeName,
          capacity: resolveRoomCapacity(r.roomTypeName, inventoryRoomTypes),
          nettPayable: r.nettPayable ?? {},
          fit: r.fit ?? {},
          git: r.git ?? {},
        }));

        // Build one independent seasons[] array per rate entry (per slot) —
        // no cross-slot merging.
        function buildSeasonsForRate(r: any): { name: string; dateFrom?: string; dateTo?: string; roomTypes: ResolvedRoomType[] }[] {
          const roomCap = resolveRoomCapacity(r.roomTypeName, inventoryRoomTypes);
          const hasSeasonsData = Array.isArray(r.seasons) && r.seasons.length > 0;

          if (hasSeasonsData) {
            return r.seasons.map((season: any) => {
              const roomTypes: ResolvedRoomType[] = Object.keys(season.nettPayable ?? {}).map((tierName) => ({
                roomTypeName: tierName,
                capacity: inferCapacityFromTierName(tierName, roomCap),
                nettPayable: { [tierName]: Number(season.nettPayable?.[tierName] ?? 0) },
                fit: { [tierName]: Number(season.fit?.[tierName] ?? 0) },
                git: { [tierName]: Number(season.git?.[tierName] ?? 0) },
              }));
              return { name: season.name ?? "Default", dateFrom: season.dateFrom, dateTo: season.dateTo, roomTypes };
            });
          }

          const roomTypes: ResolvedRoomType[] = Object.keys(r.nettPayable ?? {}).map((tierName) => ({
            roomTypeName: tierName,
            capacity: inferCapacityFromTierName(tierName, roomCap),
            nettPayable: { [tierName]: Number(r.nettPayable?.[tierName] ?? 0) },
            fit: { [tierName]: Number(r.fit?.[tierName] ?? 0) },
            git: { [tierName]: Number(r.git?.[tierName] ?? 0) },
          }));
          return [{ name: "Default", roomTypes }];
        }

        const rateEntries: any[] = v.roomTypeRates ?? [];
        // Fallback bucket used only when a hotelRooms slot has no matching
        // rate entry at all (kept identical to the old cross-slot fallback
        // so hotels without per-slot rates still show something).
        // uniqueSeasons(): seasons are looked up by NAME everywhere downstream
        // (RoomAssignmentEditor, buildHotelPricing). Two seasons that share a
        // name (e.g. both still called "Default Season") used to collapse into
        // the first one — hiding the other season's price entirely.
        const fallbackSeasons = uniqueSeasons(
          rateEntries.length > 0
            ? rateEntries.flatMap((r) => buildSeasonsForRate(r))
            : [],
        );

        const hotelRoomsList: Array<{ name: string; quantity: number }> =
          v.hotelRooms ?? [];

        const hotelInventory: HotelInventorySlot[] =
          hotelRoomsList.length > 0
            ? hotelRoomsList.map((slot) => {
                // ALL rate rows for this slot (not just the first) — if a
                // slot's seasons were stored across more than one row, only
                // the first row's season used to be picked up.
                const matchingRates = rateEntries.filter(
                  (r: any) => r.roomTypeName?.trim().toLowerCase() === slot.name.trim().toLowerCase(),
                );
                const slotSeasons =
                  matchingRates.length > 0
                    ? uniqueSeasons(matchingRates.flatMap((r: any) => buildSeasonsForRate(r)))
                    : fallbackSeasons;
                return {
                  name: slot.name,
                  quantity: slot.quantity,
                  seasons: slotSeasons,
                  roomTypes: resolvedRoomTypes,
                };
              })
            : resolvedRoomTypes.length > 0 || fallbackSeasons.length > 0
            ? [
                {
                  name: "Standard",
                  quantity: 1,
                  seasons: fallbackSeasons,
                  roomTypes: resolvedRoomTypes,
                },
              ]
            : [];

        const selectedInventoryName = hotelInventory[0]?.name ?? null;
        // Track the EXACT season the default room comes from, so the
        // dropdown (inventory / season / room-type chips) and the pricing
        // snapshot below all agree on the same season from the very start —
        // previously `_selectedSeasonName` was left unset at add-time, so it
        // only existed implicitly (as a same-index fallback) until the user
        // touched the editor, which could drift out of sync from what was
        // actually auto-assigned.
        const firstSeasonName = hotelInventory[0]?.seasons[0]?.name ?? null;
        const firstSeasonRoomTypes =
          hotelInventory[0]?.seasons[0]?.roomTypes ?? resolvedRoomTypes;
        const autoRooms = autoAssignRooms(firstSeasonRoomTypes, groupSize);

        const flatRooms = resolvedRoomTypes.map((rt) => ({
          roomTypeName: rt.roomTypeName,
          capacity: rt.capacity,
          nettPayable: 0,
          fitPrice: 0,
          gitPrice: 0,
        }));

        const hotelSel: any = {
          vendorId: opt.id,
          vendorName: opt.label,
          _instanceKey: genInstanceKey(),
          _rateValidityId: validityId,
          rooms: flatRooms,
          hotelInventory,
          selectedInventoryName,
          _selectedSeasonName: firstSeasonName,
          _assignedRoomTypes: autoRooms,
          _assignedRooms: autoRooms,
          // Rooms were already auto-assigned above — mark it done so the
          // RoomAssignmentEditor's own auto-assign effect never re-runs and
          // silently reintroduces a default room after the user has since
          // changed or cleared the selection.
          _roomsAutoAssigned: autoRooms.length > 0,
          // attach packages too (vendor may have both)
          packages: hasPackages ? vendorPackages : [],
          _assignedPackages: [],
          currency: "USD",
          agentId: null,
          agentName: null,
          agentPricing: v.agentPricing ?? null,
          vendorCurrency: v.currency ?? "NPR",
          isTrekkingLodge: v.isTrekkingLodge ?? false,
          partnerGroupId: v.partnerGroupId ?? null,
          partnerGroupName: v.partnerGroupName ?? null,
          // Meals & Extras from vendor
          _vendorMealExtras: (v.mealExtraServices ?? []).filter((m: any) => m.name?.trim()),
          _selectedMealExtraIds: [] as string[],
        };
        hotelSel._nprPerUsd = nprPerUsd;
        hotelSel._pricing = buildHotelPricing(hotelSel, nprPerUsd);
        updated.hotelSelections = [...(day.hotelSelections ?? []), hotelSel];
      } catch {
        updated.hotelSelections = [
          ...(day.hotelSelections ?? []),
          {
            vendorId: opt.id,
            vendorName: opt.label,
            _instanceKey: genInstanceKey(),
            rooms: [],
            packages: [],
            _assignedPackages: [],
            hotelInventory: [],
            selectedInventoryName: null,
            _assignedRoomTypes: [],
            _assignedRooms: [],
            currency: "USD",
            agentId: null,
            agentName: null,
            _pricing: { type: "hotel", roomPrices: {} },
          } as any,
        ];
      }
    }

    if (addingType === "transport") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rates = (res.data.transportVendorRates ?? []).map((rate: any) => {
          const invType = vehicleTypes.find(
            (v) =>
              v.id === rate.vehicleTypeId ||
              v.name?.toLowerCase() === rate.vehicleTypeName?.toLowerCase(),
          );
          return { ...rate, _inventoryCap: invType?.maxCapacity ?? null };
        });

        // Local Transport group services (LOCAL_VEHICLE partnerType) are
        // priced per person or per reservation, not by vehicle capacity —
        // always prefer that rate when the service has one, so the
        // capacity-matching below (meant for FLAT_RATE/RATE_WITH_KM/4WD
        // vehicles) never picks a different row for it.
        const localRate = rates.find((r: any) => r.partnerType === "LOCAL_VEHICLE");

        let bestRate: any;
        let cap: number | null;
        let qty: number;

        if (localRate) {
          bestRate = localRate;
          cap = null;
          qty = 1;
        } else {
          const closestInvType = findClosestVehicle(
            rates
              .map((r: any) => ({ ...r, maxCapacity: r._inventoryCap }))
              .filter((r: any) => r.maxCapacity),
            vehicleSelectionPax,
          );
          bestRate = closestInvType
            ? rates.find((r: any) => r._inventoryCap === closestInvType.maxCapacity) ?? rates[0]
            : rates[0];
          cap = bestRate?._inventoryCap ?? null;
          qty = cap ? calcVehicleQty(cap, vehicleSelectionPax) : 1;
        }

        const transportSel: any = {
          vendorId: opt.id,
          vendorName: opt.label,
          // opt.id is the Service's own id (fetched above via /services/${opt.id}) —
          // store it as serviceId too so itinerary-pdf.service.ts can resolve this
          // selection's description via transportVendorRates. Previously only
          // vendorId was set, so the backend's serviceId-based lookup always missed.
          serviceId: opt.id,
          _instanceKey: genInstanceKey(),
          vehicleTypeId: bestRate?.vehicleTypeId ?? null,
          vehicleTypeName: bestRate?.vehicleTypeName ?? null,
          totalPrice: 0,
          isReserved: false,
          currency: "USD",
          allVehicleRates: rates,
          _vehicleQty: qty,
          _vehicleCap: cap,
          _nprPerUsd: nprPerUsd,
          agentPricing: res.data?.agentPricing ?? null,
          // Local Transport group default: "Per Person" — matches the label
          // shown in the vendor/service pricing setup ("Local Vehicle (Per
          // Person)"). The user can switch to "Per Reservation" from the
          // item's editor once it's added to the day.
          localPricingMode: localRate ? "per_person" : undefined,
        };
        transportSel._pricing = buildSelectionPricing("transport", transportSel, res.data, nprPerUsd);
        updated.transportSelections = [...(day.transportSelections ?? []), transportSel];
      } catch {
        updated.transportSelections = [
          ...(day.transportSelections ?? []),
          {
            vendorId: opt.id, vendorName: opt.label, serviceId: opt.id, totalPrice: 0, isReserved: false,
            _instanceKey: genInstanceKey(),
            currency: "USD", _vehicleQty: 1,
            _pricing: { type: "transport", pricePerVehicle: 0, vehicleCap: null, isReserved: false, agentPricePerVehicle: null },
          } as any,
        ];
      }
    }

    if (addingType === "airline") {
      const selectedAirlineType: "local" | "foreigner" | "international" | "charter" =
        opt.raw?._selectedAirlineType ?? "local";
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const sector = res.data.airlineV2?.sectors?.[0];
        const airlineSel: any = {
          vendorId: opt.id,
          vendorName: opt.label,
          // opt.id is the Service's own id (fetched above via /services/${opt.id}) —
          // there's no separate Vendor record for an airline, so store it as
          // serviceId as well so the PDF builder can fall back to the Service's
          // own notes for a description (same pattern as Guide).
          serviceId: opt.id,
          _instanceKey: genInstanceKey(),
          sectorId: sector?.inventorySectorId ?? sector?.id,
          sectorName: sector?.sectorName ?? null,
          sellingPrice: 0,
          currency: "USD",
          partnerGroupId: res.data?.partnerGroupId ?? null,
          partnerGroupName: res.data?.partnerGroupName ?? null,
          _selectedAirlineType: selectedAirlineType,
        };
        // Pass the live nprPerUsd — a domestic ("local") sector's fare is
        // stored in NPR and must be converted at add-time so the snapshot
        // captured on the selection (never rebuilt afterwards on this page —
        // see PricingSheet's airline block) isn't stuck at $0.
        airlineSel._pricing = buildSelectionPricing("airline", airlineSel, res.data, nprPerUsd);
        updated.airlineSelections = [...(day.airlineSelections ?? []), airlineSel];
      } catch {
        updated.airlineSelections = [
          ...(day.airlineSelections ?? []),
          {
            vendorId: opt.id,
            vendorName: opt.label,
            serviceId: opt.id,
            _instanceKey: genInstanceKey(),
            sellingPrice: 0,
            currency: "USD",
            _selectedAirlineType: selectedAirlineType,
            _pricing: { type: "airline", pricePerPerson: 0, airlineType: selectedAirlineType },
          },
        ];
      }
    }

    if (addingType === "guide") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rate = res.data.guideStaffRates?.[0];
        const roleName: string | null = rate?.roleName ?? null;
        const matchedRole =
          guideRoles.find(
            (r) =>
              (roleName && r.name?.toLowerCase() === roleName.toLowerCase()) ||
              (rate?.roleId && r.id === rate.roleId),
          ) ?? null;
        if (
          matchedRole &&
          matchedRole.minCapacity != null &&
          matchedRole.minCapacity > groupSize
        )
          return;
        const qty = matchedRole ? calcGuideQty(matchedRole, groupSize) : 1;
        const guideSel: any = {
          serviceId: opt.id,
          serviceName: opt.label,
          _instanceKey: genInstanceKey(),
          roleId: rate?.roleId ?? null,
          roleName,
          paymentPerDay: 0,
          totalPrice: 0,
          currency: "USD",
          _guideQty: qty,
          _guideRole: matchedRole,
          guideStaffRates: res.data.guideStaffRates ?? [],
          agentPricing: res.data?.agentPricing ?? null,
        };
        guideSel._pricing = buildSelectionPricing("guide", guideSel, res.data, nprPerUsd);
        (guideSel._pricing as any).maxCapacity = matchedRole?.maxCapacity ?? null;
        updated.guideSelections = [...(day.guideSelections ?? []), guideSel];
      } catch {
        updated.guideSelections = [
          ...(day.guideSelections ?? []),
          { serviceId: opt.id, serviceName: opt.label, _instanceKey: genInstanceKey(), paymentPerDay: 0, totalPrice: 0, currency: "USD", _guideQty: 1, _pricing: { type: "guide", pricePerGuide: 0, maxCapacity: null } } as any,
        ];
      }
    }

    if (addingType === "permit") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rate = res.data.permitRates?.[0];
        const permitSel: any = {
          serviceId: opt.id,
          serviceName: opt.label,
          _instanceKey: genInstanceKey(),
          permitName: rate?.name ?? null,
          totalNpr: 0,
          totalUsd: 0,
          permitRates: res.data.permitRates ?? [],
          agentPricing: res.data?.agentPricing ?? null,
        };
        permitSel._pricing = buildSelectionPricing("permit", permitSel, res.data, nprPerUsd);
        updated.permitSelections = [...(day.permitSelections ?? []), permitSel];
      } catch {
        updated.permitSelections = [
          ...(day.permitSelections ?? []),
          { serviceId: opt.id, serviceName: opt.label, _instanceKey: genInstanceKey(), totalNpr: 0, totalUsd: 0, _pricing: { type: "permit", pricePerPerson: 0 } },
        ];
      }
    }

    if (addingType === "activity") {
      const svc = opt.raw;
      // opt.id is the Service's own id — the real inventory Activity id (what
      // itinerary-pdf.service.ts looks descriptions up by) lives nested at
      // serviceActivities[0].activityId instead. Falling back to opt.id keeps
      // old behavior if a service was ever configured without one, though the
      // description just won't resolve in that case.
      const activityId = svc?.serviceActivities?.[0]?.activityId ?? opt.id;
      const actSel: any = {
        activityId,
        // The Service's own id. `activityId` above is the nested inventory
        // Activity id (used for PDF descriptions), NOT something
        // /services/:id can look up — the Pricing sheet's "Check Pricing"
        // needs this to find the service and compare against its live rate
        // (see PriceVerify#fetchServiceForActivity).
        _serviceId: opt.id,
        activityName: opt.label,
        _instanceKey: genInstanceKey(),
        description: svc?.serviceActivities?.[0]?.description ?? null,
        currency: "USD",
      };
      actSel._pricing = buildSelectionPricing("activity", actSel, svc);
      updated.activitySelections = [...(day.activitySelections ?? []), actSel];
    }

    if (addingType === "activitySupplier") {
      try {
        const res = await apiClient.get<any>(`/vendors/${opt.id}`);
        const v = res.data;
        const rates = extractActivitySupplierRates(v);

        // Vendor has multiple activities configured — let the user pick one
        // or many instead of silently taking the first one. Resolve each
        // rate's ACTUAL price up front (agent price if the itinerary's agent
        // matches this vendor's Agent tab pricing, else selling price) so the
        // picker shows exactly what will be charged. The actual day update
        // happens in handleActivitySupplierRatesConfirmed once confirmed.
        if (rates.length > 1) {
          const ratesWithPrices: ActivitySupplierRateWithPrice[] = rates.map((r) => {
            const pricing = buildActivitySupplierRatePricing(v, r, nprPerUsd);
            const resolvedPrice = activitySupplierCostPerPax(pricing, null, selectedAgentNames);
            return { ...r, resolvedPrice, isAgentPrice: resolvedPrice !== pricing.pricePerPerson };
          });
          setPendingActivitySupplier({ vendorId: opt.id, vendorName: opt.label, vendor: v, rates: ratesWithPrices });
          return;
        }

        // Single (or zero) activity — keep the original one-step add behavior.
        // (Duplicates of the same vendor are now allowed — each gets its own
        // _instanceKey below.)
        const rate = rates[0];
        const supInstanceKey = genInstanceKey();
        const supSel: any = {
          vendorId: opt.id,
          vendorName: opt.label,
          _instanceKey: supInstanceKey,
          activityName: rate?.name ?? null,
          totalUsd: 0,
          currency: "USD",
          agentPricing: v.agentPricing ?? null,
        };
        supSel._pricing = buildSelectionPricing("activitySupplier", supSel, v, nprPerUsd);
        supSel.totalUsd = supSel._pricing.pricePerPerson;
        // Vendor packages (if any) — the row becomes a dropdown on the plan
        // page and ticked packages are costed on the pricing sheet.
        supSel.packages = extractVendorPackages(v);
        supSel.vendorCurrency = v.currency ?? "NPR";
        supSel._assignedPackages = [];
        supSel._nprPerUsd = nprPerUsd;
        updated.activitySupplierSelections = [...(day.activitySupplierSelections ?? []), supSel];
      } catch {
        const fallbackInstanceKey = genInstanceKey();
        updated.activitySupplierSelections = [
          ...(day.activitySupplierSelections ?? []),
          { vendorId: opt.id, vendorName: opt.label, _instanceKey: fallbackInstanceKey, activityName: null, totalUsd: 0, currency: "USD", _pricing: { type: "activitySupplier", pricePerPerson: 0 } },
        ];
      }
    }

    if (addingType === "partnerInbound") {
      let vendor: any = opt.raw ?? null;
      try {
        // Always read the vendor record so the margin is the saved one.
        const res = await apiClient.get<any>(`/vendors/${opt.id}`);
        vendor = res.data ?? vendor;
      } catch {
        /* fall back to the list row (opt.raw) — margin may then be 0 */
      }
      const piSel = buildPartnerInboundSelection({
        vendor,
        vendorId: opt.id,
        vendorName: opt.label,
        instanceKey: genInstanceKey(),
        groupSize,
        nprPerUsd,
      });
      updated.activitySupplierSelections = [...(day.activitySupplierSelections ?? []), piSel];
    }

    // Append the new item's ID to _itemOrder so insertion order is preserved.
    // Without this, items are grouped by type (all hotels, then all transports…).
    // Read back the just-added selection's _instanceKey (set above) so the
    // order id matches the id the localItems builder will assign it.
    const lastAdded: any =
      addingType === "hotel"     ? updated.hotelSelections?.[updated.hotelSelections.length - 1] :
      addingType === "transport" ? updated.transportSelections?.[updated.transportSelections.length - 1] :
      addingType === "airline"   ? updated.airlineSelections?.[updated.airlineSelections.length - 1] :
      addingType === "guide"     ? updated.guideSelections?.[updated.guideSelections.length - 1] :
      addingType === "permit"    ? updated.permitSelections?.[updated.permitSelections.length - 1] :
      addingType === "activity"  ? updated.activitySelections?.[updated.activitySelections.length - 1] :
      addingType === "activitySupplier" ? updated.activitySupplierSelections?.[updated.activitySupplierSelections.length - 1] :
      addingType === "partnerInbound" ? updated.activitySupplierSelections?.[updated.activitySupplierSelections.length - 1] :
      null;
    const newItemId =
      lastAdded?._instanceKey
        ? { hotel: "h", transport: "t", airline: "a", guide: "g", permit: "p", activity: "ac", activitySupplier: "as", partnerInbound: "as" }[addingType as string] + `-${lastAdded._instanceKey}`
        : null;
    if (newItemId) {
      const prevOrder: string[] = (day as any)._itemOrder ?? [];
      (updated as any)._itemOrder = [...prevOrder, newItemId];
    }

    onUpdateDay(updated);
  };

  // Called when the user confirms their choice(s) in ActivitySupplierRateModal.
  // Adds one activitySupplierSelections entry per selected activity, each
  // priced individually: agent price if the itinerary's agent matches the
  // vendor's Agent tab pricing, otherwise the plain selling price (same
  // resolution rule as activitySupplierCostPerPax in ResolvePricing.ts).
  const handleActivitySupplierRatesConfirmed = (selected: ActivitySupplierRateWithPrice[]) => {
    if (!pendingActivitySupplier) return;
    const { vendorId, vendorName, vendor } = pendingActivitySupplier;
    const existing = day.activitySupplierSelections ?? [];
    const vendorPackages = extractVendorPackages(vendor);
    const newSelections: any[] = [];
    const newItemIds: string[] = [];

    for (const rate of selected) {
      // Duplicates of the same vendor + activity are allowed — each pick
      // becomes its own row via a unique _instanceKey.
      const instanceKey = genInstanceKey();
      const supSel: any = {
        vendorId,
        vendorName,
        _instanceKey: instanceKey,
        activityName: rate.name,
        totalUsd: rate.resolvedPrice,
        currency: "USD",
        agentPricing: vendor.agentPricing ?? null,
        _rateKey: rate.key,
        // Same package dropdown as the single-activity path above.
        packages: vendorPackages,
        vendorCurrency: vendor.currency ?? "NPR",
        _assignedPackages: [],
        _nprPerUsd: nprPerUsd,
      };
      // Keep the full pricing snapshot (agentPrices map, etc.) so costing
      // stays correct later if the itinerary's selected agent changes.
      supSel._pricing = buildActivitySupplierRatePricing(vendor, rate, nprPerUsd);
      newSelections.push(supSel);
      newItemIds.push(`as-${instanceKey}`);
    }

    if (newSelections.length > 0) {
      const updatedDay = { ...day, activitySupplierSelections: [...existing, ...newSelections] } as typeof day;
      const prevOrder: string[] = (day as any)._itemOrder ?? [];
      (updatedDay as any)._itemOrder = [...prevOrder, ...newItemIds];
      onUpdateDay(updatedDay);
    }
    setPendingActivitySupplier(null);
  };

  return (
    <>
      <div
        ref={(el) => {
          (internalWrapRef as any).current = el;
          externalDayWrapRef.current[day.dayNumber] = el;
        }}
        draggable={false}
        onDragStart={(e) => {
          if (dragDayRef.current === null) { e.preventDefault(); e.stopPropagation(); return; }
          e.stopPropagation();
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(day.dayNumber));
        }}
        onDragEnd={() => {
          dragDayRef.current = null;
          if (internalWrapRef.current) internalWrapRef.current.draggable = false;
          setIsDayDragOver(false);
        }}
        onDragOver={(e) => {
          if (itemDragState.draggingId !== null) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setIsDayDragOver(true);
        }}
        onDragLeave={() => setIsDayDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDayDragOver(false);
          if (itemDragState.draggingId !== null) return;
          if (dragDayRef.current !== null && dragDayRef.current !== day.dayNumber) {
            onReorderDay(dragDayRef.current, day.dayNumber);
          }
          dragDayRef.current = null;
          if (internalWrapRef.current) internalWrapRef.current.draggable = false;
        }}
        style={bare ? undefined : {
          border: isDayDragOver
            ? `2px dashed ${accent}`
            : isActive
            ? `1.5px solid ${accent}`
            : "1.5px solid #F1F5F9",
          borderRadius: 16,
          overflow: "hidden",
          background: isDayDragOver ? bg : "#fff",
          boxShadow: isActive && !isDayDragOver ? `0 0 0 4px ${accent}18` : "none",
          transition: "all 0.2s",
        }}
      >
        {/* Header */}
        {!bare && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "14px 16px",
            cursor: "pointer",
            background: isOpen ? bg : "#FAFAFA",
            userSelect: "none",
          }}
          onClick={() => { onToggle(); onActivate(); }}
        >
          <div
            ref={dayHandleRef}
            onMouseDown={(e) => {
              e.stopPropagation();
              dragDayRef.current = day.dayNumber;
              if (internalWrapRef.current) internalWrapRef.current.draggable = true;
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              color: "#CBD5E1",
              display: "flex",
              flexDirection: "column",
              gap: 3,
              flexShrink: 0,
              cursor: "grab",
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

          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: accent,
              color: "#fff",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              lineHeight: 1,
            }}
          >
            <span style={{ fontSize: 16, fontWeight: 800 }}>{day.dayNumber}</span>
            <span style={{ fontSize: 9, opacity: 0.85 }}>DAY</span>
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <EditableDayTitle
              title={day.title ?? null}
              fallback={`Day ${day.dayNumber}`}
              onSave={(v) => onUpdateDay({ ...day, title: v || null })}
            />
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>
              {localItems.length} item{localItems.length !== 1 ? "s" : ""}
              {dayImages.length > 0 && ` · ${dayImages.length} photo${dayImages.length !== 1 ? "s" : ""}`}
            </div>
          </div>

          {/* Delete this specific day — Super Admin / Admin / Administrator
              only (see usePermission('itinerary.deleteDay') in the parent
              page), and only once `onDeleteDay` is actually wired up. Stops
              propagation so it never also toggles the accordion open/closed. */}
          {canDelete && onDeleteDay && (
            <button
              type="button"
              title={`Delete Day ${day.dayNumber}`}
              onClick={(e) => {
                e.stopPropagation();
                const message =
                  deleteConfirmMessage ??
                  `Delete Day ${day.dayNumber}? Every item added to this day will be removed, and the days after it will shift up to fill the gap. This can't be undone.`;
                if (window.confirm(message)) {
                  onDeleteDay(day.dayNumber);
                }
              }}
              style={{
                display: "flex", alignItems: "center", justifyContent: "center",
                width: 30, height: 30, borderRadius: 8, border: "1px solid #FEE2E2",
                background: "#FFF1F2", color: "#E11D48", cursor: "pointer", flexShrink: 0,
              }}
            >
              <Trash2 size={13} />
            </button>
          )}

          {/* Comment / issue thread for this day — red dot while unresolved,
              green once every issue on it is marked resolved. Locking the
              itinerary is blocked while any day (or costing row) thread is
              still open — see ItineraryService#lockItinerary. Only shown for
              a real, saved itinerary — synthetic/client-only itineraries
              (see isRealItineraryId above) have no comment threads at all. */}
          {isRealItineraryId(itinerary.id) && (
            <CommentPopover
              itineraryId={itinerary.id}
              target={{ targetType: "day", dayNumber: day.dayNumber }}
            />
          )}

          <div
            style={{
              color: "#94A3B8",
              transform: isOpen ? "rotate(180deg)" : "none",
              transition: "transform 0.2s",
            }}
          >
            <ChevronDown size={16} />
          </div>
        </div>
        )}

        {/* Items */}
        {(bare || isOpen) && (
          <div
            style={{
              padding: bare ? 0 : "12px 16px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            {/* Hotel-package day: what the package covers on this day. */}
            <PackageDayInfoBlock infos={(day as any)._packageDays} />

            {localItems.length === 0 && !((day as any)._packageDays ?? []).length && !(bare && hideAddItem) && (
              <div
                style={{
                  textAlign: "center",
                  padding: "16px 0",
                  color: "#CBD5E1",
                  fontSize: 13,
                }}
              >
                {bare ? "No services added yet." : "No items yet. Add one below."}
              </div>
            )}

            {localItems.map((item) => (
              <DayItemRow
                key={item.id}
                item={withLiveGuideQty(item)}
                groupSize={groupSize}
                gitFitType={gitFitType}
                onDelete={() => handleDeleteItem(item.id)}
                onUpdateSelection={(upd) => handleUpdateSelection(item, upd)}
                dragState={itemDragState}
                onDragStart={handleItemDragStart}
                onDragEnter={handleItemDragEnter}
                onDragEnd={handleItemDragEnd}
                selectedAgentNames={selectedAgentNames}
                tourLeaderCount={itinerary.hasTourLeader ? (itinerary.tourLeaderCount ?? 0) : 0}
                nprPerUsd={nprPerUsd}
                bookingFlightFields={bookingFlightFields}
                // Margin-change requests exist only on the itinerary plan page (the one that
                // turns item search on) — every other screen reusing this accordion is unchanged.
                marginRequestContext={enableItemSearch ? { itineraryId: itinerary.id, dayNumber: day.dayNumber } : null}
                autoExpand={!!focusItemKey && (item.selectionData as any)?._instanceKey === focusItemKey}
              />
            ))}

            {dayImages.length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 8,
                  padding: "4px 2px 2px",
                }}
              >
                {dayImages.map((img) => (
                  <div
                    key={img.id}
                    style={{
                      position: "relative",
                      width: 72,
                      height: 72,
                      borderRadius: 10,
                      overflow: "hidden",
                      border: "1.5px solid #F1F5F9",
                      flexShrink: 0,
                    }}
                  >
                    <img
                      src={img.url}
                      alt={img.caption ?? "Day photo"}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteImage(img.id);
                      }}
                      title="Remove image"
                      style={{
                        position: "absolute",
                        top: 3,
                        right: 3,
                        width: 18,
                        height: 18,
                        borderRadius: "50%",
                        border: "none",
                        background: "rgba(15,23,42,0.65)",
                        color: "#fff",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 0,
                      }}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {!(bare && hideAddItem) && (
              <button
                type="button"
                onClick={() => setShowTypePicker(true)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 14px",
                  borderRadius: 10,
                  border: "1.5px dashed #E2E8F0",
                  background: "none",
                  cursor: "pointer",
                  color: "#94A3B8",
                  fontSize: 12,
                  fontWeight: 600,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = accent;
                  e.currentTarget.style.color = accent;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "#E2E8F0";
                  e.currentTarget.style.color = "#94A3B8";
                }}
              >
                <Plus size={14} /> Add item
              </button>
              )}

              {onAddPackage && (
                <button
                  type="button"
                  onClick={() => onAddPackage(day)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "9px 14px",
                    borderRadius: 10,
                    border: "1.5px dashed #E2E8F0",
                    background: "none",
                    cursor: "pointer",
                    color: "#94A3B8",
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = accent;
                    e.currentTarget.style.color = accent;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "#E2E8F0";
                    e.currentTarget.style.color = "#94A3B8";
                  }}
                >
                  <PackagePlus size={14} /> Add package
                </button>
              )}
              {!onAddPackage && !hideAddImages && (
                <>
                <button
                  onClick={handleAddImagesClick}
                  disabled={isUploadingImages}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "9px 14px",
                    borderRadius: 10,
                    border: "1.5px dashed #E2E8F0",
                    background: "none",
                    cursor: isUploadingImages ? "default" : "pointer",
                    color: "#94A3B8",
                    fontSize: 12,
                    fontWeight: 600,
                    opacity: isUploadingImages ? 0.7 : 1,
                  }}
                  onMouseEnter={(e) => {
                    if (isUploadingImages) return;
                    e.currentTarget.style.borderColor = accent;
                    e.currentTarget.style.color = accent;
                  }}
                  onMouseLeave={(e) => {
                    if (isUploadingImages) return;
                    e.currentTarget.style.borderColor = "#E2E8F0";
                    e.currentTarget.style.color = "#94A3B8";
                  }}
                >
                  {isUploadingImages ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Uploading...
                    </>
                  ) : (
                    <>
                      <ImageIcon size={14} /> Add images
                    </>
                  )}
                </button>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImagesSelected}
                  style={{ display: "none" }}
                />
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {showTypePicker && (
        <TypePickerModal
          onSelect={(t) => { setAddingType(t); setShowTypePicker(false); }}
          onClose={() => setShowTypePicker(false)}
          onSearch={
            enableItemSearch
              ? () => { setShowTypePicker(false); setShowGlobalSearch(true); }
              : undefined
          }
        />
      )}
      {enableItemSearch && showGlobalSearch && (
        <GlobalItemSearchModal
          onSelect={(opt, t) => { setShowGlobalSearch(false); handleItemSelected(opt, t); }}
          onBack={() => { setShowGlobalSearch(false); setShowTypePicker(true); }}
          onClose={() => setShowGlobalSearch(false)}
          gitFitType={gitFitType}
          hasAgent={itinerary.hasAgentPricing}
          groupSize={groupSize}
          inventoryRoomTypes={inventoryRoomTypes}
          selectedAgentIds={itinerary.selectedAgentIds ?? []}
        />
      )}
      {addingTypeState && (
        <ItemSearchModal
          type={addingTypeState}
          onSelect={handleItemSelected}
          onBack={() => { setAddingType(null); setShowTypePicker(true); }}
          onClose={() => setAddingType(null)}
          gitFitType={gitFitType}
          hasAgent={itinerary.hasAgentPricing}
          groupSize={groupSize}
          inventoryRoomTypes={inventoryRoomTypes}
          selectedAgentIds={itinerary.selectedAgentIds ?? []}
        />
      )}
      {pendingActivitySupplier && (
        <ActivitySupplierRateModal
          vendorName={pendingActivitySupplier.vendorName}
          rates={pendingActivitySupplier.rates}
          onConfirm={handleActivitySupplierRatesConfirmed}
          onClose={() => setPendingActivitySupplier(null)}
        />
      )}
    </>
  );
}