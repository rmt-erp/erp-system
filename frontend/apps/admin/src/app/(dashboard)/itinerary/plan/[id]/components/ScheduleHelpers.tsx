// components/ScheduleHelpers.ts
//
// Read-only helper that flattens a single ItineraryDay's various selection
// arrays (hotel/transport/airline/guide/permit/activity/activitySupplier)
// into one ordered list of display items — the same shape DayAccordion
// builds internally for its own editable item list, minus anything
// editing-specific. Used by RightPanel's "My Schedule" card to show every
// day's plan at a glance without duplicating DayAccordion's stateful logic.
//
// IMPORTANT: keep the id-building rules here (instance keys, fallback ids,
// _itemOrder sort, de-dupe) in sync with DayAccordion.tsx's own item loop —
// they must agree so an item clicked here matches the same row there.

import { ItineraryDay } from "@/lib/api/itineraryApi";
import { AddItemType } from "./types";
import { summarizeAssignedPackages } from "./planHelpers";
import { localManualSummaryLabel } from "../../../components/ResolvePricing";

export interface DayScheduleItem {
  id: string;
  type: AddItemType;
  name: string;
  summary: string;
}

export function buildDayScheduleItems(day: ItineraryDay): DayScheduleItem[] {
  const items: DayScheduleItem[] = [];

  for (const h of day.hotelSelections ?? []) {
    if (!h.vendorId) continue;
    const assigned: any[] = (h as any)._assignedRoomTypes ?? (h as any)._assignedRooms ?? [];
    const assignedPkgs: any[] = (h as any)._assignedPackages ?? [];
    let summary: string;
    if (assignedPkgs.length > 0) {
      summary = summarizeAssignedPackages(assignedPkgs);
    } else if (assigned.length > 0) {
      summary = assigned
        .map((r: any) => `${r._quantity ?? 1}× ${r.roomTypeName} (cap ${r.capacity ?? "?"})`)
        .join(", ");
    } else {
      summary = "No rooms/packages assigned";
    }
    const hKey = (h as any)._instanceKey;
    items.push({ id: hKey ? `h-${hKey}` : `h-${h.vendorId}`, type: "hotel", name: h.vendorName, summary });
  }

  for (const t of day.transportSelections ?? []) {
    if (!t.vendorId) continue;
    const qty = (t as any)._vehicleQty ?? 1;
    const vName = t.vehicleTypeName ?? "Vehicle";
    const tKey = (t as any)._instanceKey;
    const tRates: any[] = (t as any).allVehicleRates ?? [];
    const tSelRate = tRates.find((r: any) => r.vehicleTypeId === (t as any).vehicleTypeId) ?? tRates[0];
    const isLocalVehicle = tSelRate?.partnerType === "LOCAL_VEHICLE";
    const summary = isLocalVehicle
      ? (localManualSummaryLabel(t) ??
          ((t as any).localPricingMode === "reservation" ? "Per Reservation" : "Per Person"))
      : `${qty}× ${vName}`;
    items.push({ id: tKey ? `t-${tKey}` : `t-${t.vendorId}`, type: "transport", name: t.vendorName, summary });
  }

  for (const a of day.airlineSelections ?? []) {
    if (!a.vendorId) continue;
    const aKey = (a as any)._instanceKey;
    const aType = (a as any)._selectedAirlineType;
    const summary = `${a.sectorName ?? "Flight"}${aType === "charter" ? " · Charter (fare editable)" : aType === "international" ? " · International (fare editable)" : ""}`;
    items.push({ id: aKey ? `a-${aKey}` : `a-${a.vendorId}`, type: "airline", name: a.vendorName, summary });
  }

  for (const g of day.guideSelections ?? []) {
    if (!g.serviceId) continue;
    const qty = (g as any)._guideQty ?? 1;
    const gKey = (g as any)._instanceKey;
    items.push({
      id: gKey ? `g-${gKey}` : `g-${g.serviceId}`,
      type: "guide",
      name: g.serviceName,
      summary: `${qty}× ${g.roleName ?? "Guide"}`,
    });
  }

  for (const p of day.permitSelections ?? []) {
    if (!p.serviceId) continue;
    const pKey = (p as any)._instanceKey;
    items.push({
      id: pKey ? `p-${pKey}` : `p-${p.serviceId}`,
      type: "permit",
      name: p.serviceName,
      summary: p.permitName ?? "Permit",
    });
  }

  for (const ac of day.activitySelections ?? []) {
    if (!ac.activityId) continue;
    const desc = (ac as any).description;
    const acKey = (ac as any)._instanceKey;
    items.push({
      id: acKey ? `ac-${acKey}` : `ac-${ac.activityId}`,
      type: "activity",
      name: ac.activityName ?? "Activity",
      summary: desc ?? "Activity",
    });
  }

  for (const sup of day.activitySupplierSelections ?? []) {
    if (!sup.vendorId) continue;
    const supKey = (sup as any)._instanceKey;
    const rateKey = (sup as any)._rateKey;
    const itemId = supKey
      ? `as-${supKey}`
      : rateKey != null
      ? `as-${sup.vendorId}-${rateKey}`
      : `as-${sup.vendorId}`;
    if ((sup as any)._isPartnerInbound === true) {
      items.push({ id: itemId, type: "partnerInbound", name: sup.vendorName, summary: "Partner Inbound" });
    } else {
      items.push({ id: itemId, type: "activitySupplier", name: sup.vendorName, summary: sup.activityName ?? "Activity Supplier" });
    }
  }

  // Respect the same manual drag-order used by DayAccordion, when present.
  const savedOrder: string[] | null | undefined = (day as any)._itemOrder;
  let ordered = items;
  if (savedOrder && savedOrder.length > 0) {
    const orderMap = new Map(savedOrder.map((id: string, idx: number) => [id, idx]));
    ordered = [...items].sort((a, b) => {
      const ai = orderMap.has(a.id) ? orderMap.get(a.id)! : 9999;
      const bi = orderMap.has(b.id) ? orderMap.get(b.id)! : 9999;
      return ai - bi;
    });
  }

  const seen = new Set<string>();
  return ordered.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}