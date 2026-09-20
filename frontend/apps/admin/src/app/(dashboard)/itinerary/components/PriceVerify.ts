"use client";

// ─────────────────────────────────────────────────────────────────────────────
// PriceVerify
//
// "Is this row costing off the item's REAL price?"
//
// Every selection on an itinerary carries a pricing SNAPSHOT, frozen at the
// moment the item was added (or last re-saved). The costing sheet prices off
// that snapshot. Two things can make it drift away from the item's actual,
// current price:
//
//   1. A manual override  — somebody hand-typed a figure that now wins over
//      the rate card (international airline fares, per-column guide costs).
//   2. A stale snapshot   — the vendor/service rate card was edited AFTER this
//      item was added, so the sheet is still quoting the old number.
//
// This module re-fetches the item's CURRENT vendor/service record and re-runs
// the exact same pricing builders the app itself uses, producing a "real"
// per-pax-column cost array that can be shown side by side with what the sheet
// is actually using. Nothing here mutates the itinerary — it is read-only
// verification.
//
// Used by PricingSheet.tsx (see PriceVerifyPopover / VerifyEntry).
// ─────────────────────────────────────────────────────────────────────────────

import { apiClient } from "@/lib/api/client";
import { buildHotelPricing, SelectionPricing } from "./ResolvePricing";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

/** How a resolved comparison turned out. */
export type VerifyStatus =
  /** Not looked up yet (lazy — resolves when the popover is opened, or via "Check Pricing"). */
  | "idle"
  /** Lookup in flight. */
  | "loading"
  /** Used price and real price agree (within PRICE_MISMATCH_TOLERANCE_USD). */
  | "match"
  /** Used price and real price disagree — this is the thing worth looking at. */
  | "mismatch"
  /** The item's current price couldn't be determined (deleted service, network error,
   *  or a selection that predates the id we'd need to look it up by). Deliberately
   *  NOT reported as a mismatch — "unknown" must never masquerade as "wrong". */
  | "unavailable";

/**
 * One side-by-side comparison shown in the Verify Pricing popover: what this
 * item is actually being costed at, per pax column, vs. what the item's
 * current system rate produces for the same selection.
 *
 * One entry per contributing selection, so a merged "× N" row can still show
 * each instance separately.
 */
export interface VerifyEntry {
  /** Stable identity for this comparison — used to cache the resolved result. */
  key: string;
  /** Shown as a sub-heading when more than one instance is merged into a row. */
  label: string;
  /** Per-pax-column costs the sheet is actually using. */
  usedCosts: number[];
  /** The pax count each column represents — used for the popover's column labels. */
  paxList: number[];
  /** True when a hand-typed figure is overriding the rate card for this item. */
  isManual: boolean;
  /** Plain-English note about where the "real" figure comes from. */
  sourceNote: string;
  /**
   * Already-known real costs, for the one case that needs no lookup: an
   * international airline fare, where the rate-card price is kept right on the
   * pricing object next to the manual one. When set, `fetchReal` is not called.
   */
  realCosts?: number[] | null;
  /** Re-fetches the item's current rate and recomputes this selection against it. */
  fetchReal?: () => Promise<number[] | null>;
}

/** A resolved comparison, cached per VerifyEntry.key. */
export interface VerifyResult {
  status: Exclude<VerifyStatus, "idle" | "loading">;
  realCosts: number[] | null;
}

/**
 * Per-person tolerance before two prices are called different. Costing rounds
 * and converts currency in several places, so sub-dollar noise is expected and
 * is not a mistake worth flagging.
 */
export const PRICE_MISMATCH_TOLERANCE_USD = 0.5;

/** Largest per-column gap between two cost arrays, in USD. */
export function maxDelta(used: number[], real: number[] | null | undefined): number {
  if (!real) return 0;
  let worst = 0;
  const n = Math.max(used.length, real.length);
  for (let i = 0; i < n; i++) {
    worst = Math.max(worst, Math.abs((used[i] ?? 0) - (real[i] ?? 0)));
  }
  return worst;
}

/** Classifies a resolved lookup. `null` real costs means "couldn't determine". */
export function classify(used: number[], real: number[] | null): VerifyResult {
  if (!real) return { status: "unavailable", realCosts: null };
  return {
    status: maxDelta(used, real) > PRICE_MISMATCH_TOLERANCE_USD ? "mismatch" : "match",
    realCosts: real,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Fetch layer
//
// Verifying a sheet touches the same vendor/service repeatedly (one itinerary
// commonly uses the same guide or vehicle on many days). These caches keep
// that to ONE network call per record for the life of the page, which is what
// makes the "Check Pricing" sweep over every row cheap enough to be a button.
//
// The cache stores the in-flight promise, not just the result, so N rows
// resolving at once still share a single request.
// ─────────────────────────────────────────────────────────────────────────────

const serviceCache = new Map<string, Promise<any | null>>();
const vendorCache = new Map<string, Promise<any | null>>();
let roomTypesCache: Promise<any[]> | null = null;

/** Drops every cached record, so the next verification re-reads from the server. */
export function clearVerifyCache(): void {
  serviceCache.clear();
  vendorCache.clear();
  roomTypesCache = null;
}

function fetchService(id: string): Promise<any | null> {
  const hit = serviceCache.get(id);
  if (hit) return hit;
  const p = apiClient
    .get<any>(`/services/${id}`)
    .then((r) => r.data ?? null)
    .catch(() => null);
  serviceCache.set(id, p);
  return p;
}

function fetchVendor(id: string): Promise<any | null> {
  const hit = vendorCache.get(id);
  if (hit) return hit;
  const p = apiClient
    .get<any>(`/vendors/${id}`)
    .then((r) => r.data ?? null)
    .catch(() => null);
  vendorCache.set(id, p);
  return p;
}

function fetchRoomTypes(): Promise<any[]> {
  if (roomTypesCache) return roomTypesCache;
  roomTypesCache = apiClient
    .get<any>("/inventory/room-types")
    .then((r) => {
      const d = r.data;
      const list = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
      return list.map((rt: any) => ({
        id: rt.id,
        name: rt.name,
        capacity: rt.capacity != null ? Number(rt.capacity) : null,
      }));
    })
    .catch(() => []);
  return roomTypesCache;
}

// ─────────────────────────────────────────────────────────────────────────────
// Hotel inventory rebuild
//
// Unlike every other type, buildHotelPricing() reads its rates from
// `sel.hotelInventory` — a structure the ADD flow derives from the vendor and
// then freezes onto the selection. So re-fetching the vendor isn't enough on
// its own: the vendor's raw `roomTypeRates` have to be folded back into that
// same shape before the pricing builder can read them.
//
// This mirrors the transform in
//   itinerary/plan/[id]/components/DayAccordion.tsx → handleItemSelected("hotel")
// If that transform changes, change it here too — the two must agree or a
// correct hotel row will be reported as a mismatch.
// ─────────────────────────────────────────────────────────────────────────────

/** Capacity for a room/slot name, from the global Inventory → Room Types list. */
function resolveRoomCapacity(roomTypeName: string, inventoryRoomTypes: any[]): number {
  if (!roomTypeName) return 2;
  const match = inventoryRoomTypes.find(
    (rt) => String(rt?.name ?? "").toLowerCase() === roomTypeName.toLowerCase(),
  );
  return match?.capacity ?? 2;
}

/** Capacity implied by a rate tier's own name ("Double BB" → 2), else the slot's capacity. */
function inferCapacityFromTierName(name: string, fallback: number): number {
  const lower = name.toLowerCase();
  if (lower.includes("single")) return 1;
  if (lower.includes("double")) return 2;
  if (lower.includes("twin")) return 2;
  if (lower.includes("triple")) return 3;
  if (lower.includes("quad")) return 4;
  if (lower.includes("family")) return 4;
  return fallback;
}

/**
 * Rebuilds a hotel selection's `hotelInventory` from the vendor's CURRENT
 * rate card. Returns null when the vendor carries no room rates at all (a
 * packages-only hotel), since there is then nothing here to verify against.
 */
export function buildHotelInventoryFromVendor(
  vendor: any,
  inventoryRoomTypes: any[],
): any[] | null {
  const rateEntries: any[] = vendor?.roomTypeRates ?? [];
  if (rateEntries.length === 0) return null;

  const resolvedRoomTypes = rateEntries.map((r: any) => ({
    roomTypeName: r.roomTypeName,
    capacity: resolveRoomCapacity(r.roomTypeName, inventoryRoomTypes),
    nettPayable: r.nettPayable ?? {},
    fit: r.fit ?? {},
    git: r.git ?? {},
  }));

  // One independent seasons[] per rate entry (per physical room / inventory
  // slot) — never merged across slots, or two slots' same-named tiers would
  // collapse into one and the wrong slot's rate would win.
  function buildSeasonsForRate(r: any) {
    const roomCap = resolveRoomCapacity(r.roomTypeName, inventoryRoomTypes);
    const hasSeasonsData = Array.isArray(r.seasons) && r.seasons.length > 0;

    if (hasSeasonsData) {
      return r.seasons.map((season: any) => ({
        name: season.name ?? "Default",
        dateFrom: season.dateFrom,
        dateTo: season.dateTo,
        roomTypes: Object.keys(season.nettPayable ?? {}).map((tierName) => ({
          roomTypeName: tierName,
          capacity: inferCapacityFromTierName(tierName, roomCap),
          nettPayable: { [tierName]: Number(season.nettPayable?.[tierName] ?? 0) },
          fit: { [tierName]: Number(season.fit?.[tierName] ?? 0) },
          git: { [tierName]: Number(season.git?.[tierName] ?? 0) },
        })),
      }));
    }

    return [
      {
        name: "Default",
        roomTypes: Object.keys(r.nettPayable ?? {}).map((tierName) => ({
          roomTypeName: tierName,
          capacity: inferCapacityFromTierName(tierName, roomCap),
          nettPayable: { [tierName]: Number(r.nettPayable?.[tierName] ?? 0) },
          fit: { [tierName]: Number(r.fit?.[tierName] ?? 0) },
          git: { [tierName]: Number(r.git?.[tierName] ?? 0) },
        })),
      },
    ];
  }

  const fallbackSeasons = rateEntries.flatMap((r) => buildSeasonsForRate(r));
  const hotelRoomsList: Array<{ name: string; quantity: number }> = vendor?.hotelRooms ?? [];

  if (hotelRoomsList.length > 0) {
    return hotelRoomsList.map((slot) => {
      const matchingRate = rateEntries.find(
        (r: any) =>
          String(r.roomTypeName ?? "").trim().toLowerCase() === slot.name.trim().toLowerCase(),
      );
      return {
        name: slot.name,
        quantity: slot.quantity,
        seasons: matchingRate ? buildSeasonsForRate(matchingRate) : fallbackSeasons,
        roomTypes: resolvedRoomTypes,
      };
    });
  }

  return [{ name: "Standard", quantity: 1, seasons: fallbackSeasons, roomTypes: resolvedRoomTypes }];
}

// ─────────────────────────────────────────────────────────────────────────────
// Live pricing per item type
//
// Each function re-fetches the item's own source record and re-runs the SAME
// builder the app uses at add-time, so "real" is produced by identical maths
// to "used" — only the rate data differs. Any failure returns null, which the
// popover renders as "current rate unavailable" rather than as a mismatch.
// ─────────────────────────────────────────────────────────────────────────────

export type VerifiableType =
  | "hotel"
  | "transport"
  | "airline"
  | "guide"
  | "permit"
  | "activity"
  | "activitySupplier";

/**
 * Builders are passed in by the caller rather than imported here, so this
 * module never has to duplicate PricingSheet's knowledge of which builder
 * signature belongs to which type.
 */
export interface LiveBuilders {
  buildTransportPricing: (sel: any, raw: any, nprPerUsd?: number | null) => SelectionPricing;
  buildGuidePricing: (raw: any, nprPerUsd?: number | null, vat?: number | null) => SelectionPricing;
  buildPermitPricing: (raw: any, nprPerUsd?: number | null) => SelectionPricing;
  buildSelectionPricing: (
    type: VerifiableType,
    sel: any,
    raw: any,
    nprPerUsd?: number | null,
    vat?: number | null,
  ) => SelectionPricing;
  buildActivitySupplierRatePricing: (
    rawVendor: any,
    rate: any,
    nprPerUsd?: number | null,
  ) => SelectionPricing;
}

/**
 * Recomputes `sel` against its source record's CURRENT rates.
 * Returns null when the current rate can't be established.
 */
export async function fetchLivePricing(
  type: VerifiableType,
  sel: any,
  nprPerUsd: number,
  vatPercentage: number,
  builders: LiveBuilders,
): Promise<SelectionPricing | null> {
  try {
    switch (type) {
      case "transport": {
        if (!sel?.vendorId) return null;
        const svc = await fetchService(sel.vendorId);
        if (!svc) return null;
        // buildTransportPricing prefers the rate-table snapshot stored ON the
        // selection (allVehicleRates) over the raw service. That snapshot is
        // precisely what we're trying to check, so it has to be stripped —
        // otherwise this hands back the same frozen numbers already on the
        // sheet and every row reports a false "match".
        const cleanSel = { ...sel, allVehicleRates: undefined, _pricing: undefined };
        return builders.buildTransportPricing(cleanSel, svc, nprPerUsd);
      }

      case "airline": {
        if (!sel?.vendorId) return null;
        const svc = await fetchService(sel.vendorId);
        if (!svc) return null;
        return builders.buildSelectionPricing(
          "airline",
          { ...sel, _pricing: undefined },
          svc,
          nprPerUsd,
          vatPercentage,
        );
      }

      case "guide": {
        if (!sel?.serviceId) return null;
        const svc = await fetchService(sel.serviceId);
        if (!svc) return null;
        return builders.buildGuidePricing(svc, nprPerUsd, vatPercentage);
      }

      case "permit": {
        if (!sel?.serviceId) return null;
        const svc = await fetchService(sel.serviceId);
        if (!svc) return null;
        return builders.buildPermitPricing(svc, nprPerUsd);
      }

      case "activity": {
        // The activity selection stores `activityId` — the nested inventory
        // Activity id — not the Service id it came from. Newer selections also
        // carry `_serviceId` (see DayAccordion), which is what we actually need;
        // for older ones activityId only works when the service had no nested
        // activities. Anything else resolves to "unavailable", which is honest.
        const serviceId = sel?._serviceId ?? sel?.serviceId ?? sel?.activityId;
        if (!serviceId) return null;
        const svc = await fetchService(serviceId);
        if (!svc) return null;
        return builders.buildSelectionPricing("activity", sel, svc, nprPerUsd, vatPercentage);
      }

      case "activitySupplier": {
        if (!sel?.vendorId) return null;
        const v = await fetchVendor(sel.vendorId);
        if (!v) return null;
        // A supplier can have several activities configured; the selection
        // records which one by name. Match on that so a vendor with many
        // activities is compared against the right rate rather than its first.
        const rates: any[] = v.activityVendorRates ?? [];
        const rate =
          (sel.activityName
            ? rates.find(
                (r: any) =>
                  String(r?.name ?? "").trim().toLowerCase() ===
                  String(sel.activityName).trim().toLowerCase(),
              )
            : null) ?? rates[0];
        if (!rate) return null;
        return builders.buildActivitySupplierRatePricing(v, rate, nprPerUsd);
      }

      case "hotel": {
        if (!sel?.vendorId) return null;
        const [v, roomTypes] = await Promise.all([fetchVendor(sel.vendorId), fetchRoomTypes()]);
        if (!v) return null;
        const freshInventory = buildHotelInventoryFromVendor(v, roomTypes);
        // Packages-only hotels price off `_assignedPackages` frozen on the
        // selection with no separate vendor-side rate card to re-read, so
        // there's nothing meaningful to compare — report unavailable.
        if (!freshInventory) return null;
        return buildHotelPricing(
          {
            ...sel,
            hotelInventory: freshInventory,
            vendorCurrency: v.currency ?? sel.vendorCurrency ?? "NPR",
            agentPricing: v.agentPricing ?? sel.agentPricing ?? null,
            _nprPerUsd: nprPerUsd,
            _pricing: undefined,
          },
          nprPerUsd,
        );
      }

      default:
        return null;
    }
  } catch {
    return null;
  }
}