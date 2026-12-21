// ─────────────────────────────────────────────────────────────────────────────
// Plan page helpers — room, vehicle, guide capacity utilities + API fetch fns
// ─────────────────────────────────────────────────────────────────────────────

import { apiClient } from "@/lib/api/client";
import { fetchServiceCategories, servicePartnerGroupApi } from "@/lib/api/serviceApi";
import {
  AssignedPackage,
  AssignedRoomType,
  InventoryRoomType,
  PackageAssignedRoom,
  ResolvedRoomType,
  SelectOption,
  PAGE_SIZE,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Room helpers
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Vendor package extraction
//
// Packages live in vendor.additionalProducts[] filtered by unit === "__package__".
// Each entry has a pricing[] array whose rows may lack an `id` field — we
// generate stable synthetic IDs from index so toggle/select logic works.
// ─────────────────────────────────────────────────────────────────────────────

export function extractVendorPackages(vendor: any): import("./types").VendorPackage[] {
  const products: any[] = vendor?.additionalProducts ?? vendor?.packages ?? [];
  return products
    .filter((p: any) => p.unit === "__package__" || p.unit == null && p.pricing)
    .map((p: any, pkgIdx: number) => {
      const pricing = (p.pricing ?? []).map((row: any, rowIdx: number) => ({
        id: row.id ?? `${pkgIdx}-${rowIdx}`,
        label: row.label ?? "",
        nett: Number(row.nett ?? 0),
        fit:  Number(row.fit  ?? 0),
        git:  Number(row.git  ?? 0),
      }));
      return {
        id: p.id ?? String(pkgIdx),
        name: p.name ?? `Package ${pkgIdx + 1}`,
        duration: p.duration ?? "",
        description: p.description ?? "",
        inclusions: p.inclusions ?? [],
        pricing,
        days: (p.days ?? []).map((d: any, dIdx: number) => ({
          id: d.id ?? String(dIdx),
          dayNumber: d.dayNumber ?? dIdx + 1,
          title: d.title ?? `Day ${dIdx + 1}`,
          activities: d.activities ?? [],
        })),
        validFrom: p.validFrom ?? undefined,
        validUntil: p.validUntil ?? undefined,
        assignedRoom: normalizePackageAssignedRoom(p.assignedRoom ?? p.assigned_room),
      };
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// Package-included room ("Assign Room" on the vendor's package)
//
// A hotel package can bundle a room (room inventory + room type, nett/FIT/GIT per
// room per night). When such a package is selected on the plan page, that room
// REPLACES the auto-assigned capacity-2 room. The room is stored on the assigned
// package (`_assignedPackages[].assignedRoom`) so the pricing sheet, booking and
// vendor email can read it from one place.
// ─────────────────────────────────────────────────────────────────────────────

export function normalizePackageAssignedRoom(raw: any): PackageAssignedRoom | null {
  if (!raw || typeof raw !== "object") return null;
  const roomType = String(raw.roomType ?? raw.room_type ?? "").trim();
  if (!roomType) return null;
  return {
    roomName: String(raw.roomName ?? raw.room_name ?? "").trim(),
    roomType,
    nett: Number(raw.nett ?? 0) || 0,
    fit: Number(raw.fit ?? 0) || 0,
    git: Number(raw.git ?? 0) || 0,
  };
}

/** Nights a package's bundled room covers: every day except the last (2N/3D → 2). */
export function packageRoomNights(pkg: { days?: unknown[] | null }): number {
  const days = Array.isArray(pkg?.days) ? pkg.days.length : 0;
  return Math.max(days - 1, 0);
}

/** First selected package that bundles a room, or null. */
export function getPackageRoom(
  assignedPackages: AssignedPackage[] | null | undefined,
): { room: PackageAssignedRoom; packageId: string; packageName: string; nights: number } | null {
  for (const a of assignedPackages ?? []) {
    const room = normalizePackageAssignedRoom(a?.assignedRoom);
    if (room) {
      return {
        room,
        packageId: a.packageId,
        packageName: a.packageName,
        nights: Number(a.assignedRoomNights ?? 0) || 0,
      };
    }
  }
  return null;
}

/** "Room Inventory · Room Type" label, e.g. "Sun 1 · Deluxe Twin". */
export function packageRoomLabel(room: PackageAssignedRoom | null | undefined): string {
  return room ? [room.roomName, room.roomType].filter(Boolean).join(" · ") : "";
}

/** One-line summary of the selected packages, with the bundled room appended when there is one. */
export function summarizeAssignedPackages(assignedPackages: AssignedPackage[] | null | undefined): string {
  return (assignedPackages ?? [])
    .map((p) => {
      const label = packageRoomLabel(normalizePackageAssignedRoom(p?.assignedRoom));
      return label ? `${p.packageName} — ${label}` : p.packageName;
    })
    .join(", ");
}

function findInventoryRoomCapacity(sel: any, roomType: string): number | null {
  const target = roomType.trim().toLowerCase();
  const matchIn = (list: any[] | undefined | null) =>
    (list ?? []).find((r: any) => String(r?.roomTypeName ?? "").trim().toLowerCase() === target);

  for (const slot of sel?.hotelInventory ?? []) {
    for (const season of slot?.seasons ?? []) {
      const hit = matchIn(season?.roomTypes);
      if (hit && Number(hit.capacity) > 0) return Number(hit.capacity);
    }
    const hit = matchIn(slot?.roomTypes);
    if (hit && Number(hit.capacity) > 0) return Number(hit.capacity);
  }
  const flat = matchIn(sel?.rooms);
  if (flat && Number(flat.capacity) > 0) return Number(flat.capacity);
  return null;
}

/**
 * Returns the fields to merge onto a hotel selection after its packages change.
 *
 *  • A selected package bundles a room → that room (inventory + room type) replaces the
 *    auto-assigned one. The previous room choice is remembered so it can be restored.
 *  • The bundled package is no longer selected → the remembered room choice is restored.
 *  • Nothing room-related is involved → returns {} (selection untouched, old behaviour).
 */
export function buildPackageRoomPatch(
  sel: any,
  nextAssigned: AssignedPackage[],
  groupSize: number,
): Record<string, any> {
  const pkgRoom = getPackageRoom(nextAssigned);

  if (pkgRoom) {
    const { room } = pkgRoom;
    const capacity = findInventoryRoomCapacity(sel, room.roomType) ?? inferCapacityFromTierName(room.roomType, 2);
    const quantity = Math.max(1, Math.ceil(Math.max(groupSize, 1) / Math.max(capacity, 1)));
    const rooms: AssignedRoomType[] = [
      { roomTypeName: room.roomType, capacity, _quantity: quantity },
    ];
    const inventoryExists =
      !!room.roomName && (sel?.hotelInventory ?? []).some((slot: any) => slot?.name === room.roomName);
    const alreadyApplied = !!sel?._packageRoomApplied;

    return {
      selectedInventoryName: inventoryExists ? room.roomName : (sel?.selectedInventoryName ?? null),
      _assignedRoomTypes: rooms,
      _assignedRooms: rooms,
      // Marked done so RoomAssignmentEditor's auto-assign never swaps a default room back in.
      _roomsAutoAssigned: true,
      _packageRoomApplied: true,
      _prePackageRoomState: alreadyApplied
        ? sel._prePackageRoomState ?? null
        : {
            selectedInventoryName: sel?.selectedInventoryName ?? null,
            _assignedRoomTypes: sel?._assignedRoomTypes ?? sel?._assignedRooms ?? [],
            _roomsAutoAssigned: sel?._roomsAutoAssigned ?? false,
          },
    };
  }

  if (sel?._packageRoomApplied) {
    const prev = sel._prePackageRoomState;
    return {
      selectedInventoryName: prev ? prev.selectedInventoryName ?? null : sel.selectedInventoryName ?? null,
      _assignedRoomTypes: prev ? prev._assignedRoomTypes ?? [] : [],
      _assignedRooms: prev ? prev._assignedRoomTypes ?? [] : [],
      _roomsAutoAssigned: prev ? !!prev._roomsAutoAssigned : false,
      _packageRoomApplied: false,
      _prePackageRoomState: null,
    };
  }

  return {};
}

// ─────────────────────────────────────────────────────────────────────────────
// Activity supplier rate extraction
//
// vendor.activityVendorRates[] holds the "children" of an activity supplier —
// multiple named activities, each with its own baseRate/sellingRate. Mapped
// here into a stable shape (with a synthetic key when the row has no `_key`)
// so the day-plan picker can let the user select one or many of them.
// ─────────────────────────────────────────────────────────────────────────────

export function extractActivitySupplierRates(vendor: any): import("./types").ActivitySupplierRate[] {
  const rates: any[] = vendor?.activityVendorRates ?? [];
  return rates.map((r: any, idx: number) => ({
    key: r?._key ?? String(idx),
    name: r?.name ?? `Activity ${idx + 1}`,
    description: r?.description ?? null,
    validFrom: r?.validFrom ?? null,
    validTo: r?.validTo ?? null,
    baseRate: Number(r?.baseRate ?? 0),
    sellingRate: Number(r?.sellingRate ?? 0),
    markup: Number(r?.markup ?? 0),
  }));
}

export function autoAssignRooms(
  roomTypes: ResolvedRoomType[],
  groupSize: number,
): AssignedRoomType[] {
  if (!roomTypes.length || groupSize < 1) return [];

  const filtered = roomTypes.filter(
    (r) => !r.roomTypeName.toLowerCase().includes("extra"),
  );
  const types = filtered.length ? filtered : roomTypes;

  if (groupSize === 1) {
    const single =
      types.find((r) => r.capacity === 1) ??
      types.find((r) => r.capacity === 2) ??
      types[0];
    return single
      ? [{ roomTypeName: single.roomTypeName, capacity: single.capacity, _quantity: 1 }]
      : [];
  }

  const doubleRoom = types.find((r) => r.capacity === 2);
  if (doubleRoom) {
    const qty = Math.ceil(groupSize / 2);
    return [
      { roomTypeName: doubleRoom.roomTypeName, capacity: doubleRoom.capacity, _quantity: qty },
    ];
  }

  const sorted = [...types].sort((a, b) => a.capacity - b.capacity);
  const best =
    sorted.find((r) => r.capacity >= 2) ?? sorted[sorted.length - 1];
  const qty = Math.ceil(groupSize / (best.capacity || 1));
  return [
    { roomTypeName: best.roomTypeName, capacity: best.capacity, _quantity: qty },
  ];
}

/**
 * Auto-select packages for a hotel based on group size.
 * For 1 pax: prefer pricing rows whose label contains "single" (case-insensitive).
 * For 2+ pax: prefer "twin" or "double" (include check).
 * Falls back to first pricing row if no match.
 */
export function autoSelectPackagePricingRows(
  pricingRows: { id: string; label: string }[],
  groupSize: number,
): string[] {
  if (!pricingRows.length) return [];

  if (groupSize === 1) {
    const single = pricingRows.find((r) =>
      r.label.toLowerCase().includes("single"),
    );
    return [single ? single.id : pricingRows[0].id];
  }

  // 2+ pax: prefer twin or double
  const twin = pricingRows.find(
    (r) =>
      r.label.toLowerCase().includes("twin") ||
      r.label.toLowerCase().includes("double"),
  );
  return [twin ? twin.id : pricingRows[0].id];
}

export function resolveRoomCapacity(
  roomTypeName: string,
  inventoryRoomTypes: InventoryRoomType[],
): number {
  if (!roomTypeName) return 2;
  const match = inventoryRoomTypes.find(
    (rt) => rt.name.toLowerCase() === roomTypeName.toLowerCase(),
  );
  return match?.capacity ?? 2;
}

export function inferCapacityFromTierName(name: string, fallback: number): number {
  const lower = name.toLowerCase();
  if (lower.includes("single")) return 1;
  if (lower.includes("double")) return 2;
  if (lower.includes("twin")) return 2;
  if (lower.includes("triple")) return 3;
  if (lower.includes("quad")) return 4;
  if (lower.includes("family")) return 4;
  return fallback;
}

// ─────────────────────────────────────────────────────────────────────────────
// Hotel filter
// Hotels are included if they have:
//   a) valid room type rates with GIT/FIT pricing, OR
//   b) packages (vendor.packages array with at least one pricing row)
// ─────────────────────────────────────────────────────────────────────────────

export function filterHotels(
  vendors: any[],
  gitFitType: "GIT" | "FIT",
  _hasAgent: boolean,
  groupSize: number,
  inventoryRoomTypes: InventoryRoomType[],
  _selectedAgentIds?: string[],
): any[] {
  const minCap = groupSize >= 2 ? 2 : 1;

  return vendors.filter((v) => {
    const rooms: any[] = v.roomTypeRates ?? [];
    const packages: any[] = (v.additionalProducts ?? v.packages ?? []).filter(
      (p: any) => p.unit === "__package__",
    );

    // ── Path A: standard room rates with GIT/FIT pricing ──────────────────
    if (rooms.length > 0) {
      const hasValidRoom = rooms.some(
        (r) => resolveRoomCapacity(r.roomTypeName, inventoryRoomTypes) >= minCap,
      );

      if (hasValidRoom) {
        const hasFitPricing = rooms.some((r: any) => {
          const fitVal = r.fit;
          return (
            fitVal &&
            (typeof fitVal === "object"
              ? Object.values(fitVal).some((x: any) => Number(x) > 0)
              : Number(fitVal) > 0)
          );
        });
        const hasGitPricing = rooms.some((r: any) => {
          const gitVal = r.git;
          return (
            gitVal &&
            (typeof gitVal === "object"
              ? Object.values(gitVal).some((x: any) => Number(x) > 0)
              : Number(gitVal) > 0)
          );
        });

        if (gitFitType === "GIT" && hasGitPricing) return true;
        if (gitFitType === "FIT" && hasFitPricing) return true;
        // Room rates exist but no matching GIT/FIT pricing — still fall through
        // to check packages before rejecting
      }
    }

    // ── Path B: package-based hotels ──────────────────────────────────────
    // The list API endpoint often does NOT include the packages array (only the
    // detail endpoint does). So we check two conditions:
    //   1. packages array is present and has pricing rows  → definitely include
    //   2. packages array is absent/empty AND no room rates at all → still include,
    //      because the hotel may have packages that weren't returned by the list API.
    //      The detail fetch (on selection) will reveal the actual data.
    const hasPackagePricing = packages.some(
      (pkg: any) => Array.isArray(pkg.pricing) && pkg.pricing.length > 0,
    );
    if (hasPackagePricing) return true;

    // No room rates and no packages visible from list response — include anyway.
    // Package-only hotels don't embed their packages in the list response, so we
    // cannot reject them here. The worst case is the user selects a hotel and sees
    // "no rooms configured" — which is handled gracefully in the UI.
    if (rooms.length === 0) return true;

    return false;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Vehicle / Guide helpers
// ─────────────────────────────────────────────────────────────────────────────

export function findClosestVehicle(
  vehicleTypes: any[],
  groupSize: number,
): any | null {
  if (!vehicleTypes.length) return null;
  const withCap = vehicleTypes.filter(
    (v) => v.maxCapacity != null && v.maxCapacity > 0,
  );
  if (!withCap.length) return null;
  const fits = withCap
    .filter((v) => v.maxCapacity >= groupSize)
    .sort((a, b) => a.maxCapacity - b.maxCapacity);
  if (fits.length) return fits[0];
  return withCap.sort((a, b) => b.maxCapacity - a.maxCapacity)[0];
}

export function calcVehicleQty(vehicleCap: number, groupSize: number): number {
  return Math.ceil(groupSize / vehicleCap);
}

export function calcGuideQty(role: any, groupSize: number): number {
  const cap = role?.maxCapacity;
  if (!cap || cap <= 0) return 1;
  return Math.ceil(groupSize / cap);
}

// ─────────────────────────────────────────────────────────────────────────────
// List unwrap helper
// ─────────────────────────────────────────────────────────────────────────────

export function unwrapList<T>(responseData: any): T[] {
  if (!responseData) return [];
  if (Array.isArray(responseData)) return responseData as T[];
  if (Array.isArray(responseData.data)) return responseData.data as T[];
  return [];
}

// ─────────────────────────────────────────────────────────────────────────────
// Service category cache
// ─────────────────────────────────────────────────────────────────────────────

let _serviceCategoryCache: { id: string; name: string }[] | null = null;

async function getServiceCategories(): Promise<{ id: string; name: string }[]> {
  // NOTE: check `!== null`, not truthiness — an empty array `[]` is truthy in
  // JS, so a plain `if (_serviceCategoryCache)` check would permanently cache
  // a transient failure (e.g. a request that raced ahead of auth on first
  // load) as "no categories", silently disabling categoryId filtering (and
  // therefore the activity group ↔ service link) for the rest of the session.
  if (_serviceCategoryCache !== null) return _serviceCategoryCache;
  try {
    const cats = await fetchServiceCategories();
    _serviceCategoryCache = Array.isArray(cats) && cats.length > 0 ? cats : null;
  } catch {
    _serviceCategoryCache = null;
  }
  return _serviceCategoryCache ?? [];
}

export async function resolveCategoryId(
  keyword: string,
): Promise<string | undefined> {
  const cats = await getServiceCategories();
  const match = cats.find((c) =>
    c.name.toLowerCase().includes(keyword.toLowerCase()),
  );
  return match?.id;
}

let _vendorCategoryCache: { id: string; name: string }[] | null = null;

async function getVendorCategories(): Promise<{ id: string; name: string }[]> {
  if (_vendorCategoryCache !== null) return _vendorCategoryCache;
  try {
    const res = await apiClient.get<any>("/inventory/vendor-categories");
    const cats = unwrapList<any>(res.data);
    _vendorCategoryCache = cats.length > 0 ? cats : null;
  } catch {
    _vendorCategoryCache = null;
  }
  return _vendorCategoryCache ?? [];
}

export async function resolveVendorCategoryId(
  keyword: string,
): Promise<string | undefined> {
  const cats = await getVendorCategories();
  return cats.find((c) => c.name.toLowerCase().includes(keyword.toLowerCase()))
    ?.id;
}

// ─────────────────────────────────────────────────────────────────────────────
// API fetch functions
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchInventoryRoomTypes(): Promise<InventoryRoomType[]> {
  try {
    const res = await apiClient.get<any>("/inventory/room-types");
    return unwrapList<any>(res.data).map((rt: any) => ({
      id: rt.id,
      name: rt.name,
      capacity: rt.capacity != null ? Number(rt.capacity) : null,
      sortOrder: rt.sortOrder ?? 0,
    }));
  } catch {
    return [];
  }
}

export async function fetchHotels(
  search: string,
  gitFitType: "GIT" | "FIT",
  hasAgent: boolean,
  groupSize: number,
  inventoryRoomTypes: InventoryRoomType[],
  selectedAgentIds?: string[],
  page = 1,
  limit = PAGE_SIZE,
): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveVendorCategoryId("hotel");
  const params: Record<string, any> = { page, limit };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const res = await apiClient.get<any>("/vendors", { params });
  const raw = res.data;
  const all = unwrapList<any>(raw);
  const total: number = raw?.total ?? all.length;
  const hotels = categoryId
    ? all
    : all.filter((v: any) =>
        v.category?.name?.toLowerCase().includes("hotel"),
      );
  const filtered = filterHotels(
    hotels,
    gitFitType,
    hasAgent,
    groupSize,
    inventoryRoomTypes,
    selectedAgentIds,
  );
  return {
    items: filtered.map((v: any) => ({
      id: v.id,
      label: v.name,
      badge: v.code,
      subtitle: v.city ?? undefined,
      raw: v,
    })),
    total: filtered.length + Math.max(0, total - all.length),
  };
}

export async function fetchVendorsByCategory(
  categoryKeyword: string,
  search = "",
  page = 1,
  limit = PAGE_SIZE,
): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveVendorCategoryId(categoryKeyword);
  const params: Record<string, any> = { page, limit };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const res = await apiClient.get<any>("/vendors", { params });
  const raw = res.data;
  const all = unwrapList<any>(raw);
  const total: number = raw?.total ?? all.length;
  const filtered = categoryId
    ? all
    : all.filter((v: any) =>
        v.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()),
      );
  return {
    items: filtered.map((v: any) => ({
      id: v.id,
      label: v.name,
      badge: v.code,
      subtitle: v.city ?? undefined,
      raw: v,
    })),
    total: categoryId ? total : filtered.length,
  };
}

export async function fetchServicesByCategory(
  categoryKeyword: string,
  search = "",
  page = 1,
  limit = PAGE_SIZE,
  partnerGroupId?: string | null,
  // International airline services have no partner group to filter by
  // (partnerGroupId is null on those rows) — pass "international" here
  // instead of a partnerGroupId to fetch them directly by AirlineV2 type.
  airlineType?: string | null,
): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveCategoryId(categoryKeyword);
  const params: Record<string, any> = { page, limit };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  if (partnerGroupId) params.partnerGroupId = partnerGroupId;
  if (airlineType) params.airlineType = airlineType;
  const res = await apiClient.get<any>("/services", { params });
  const raw = res.data;
  const all = unwrapList<any>(raw);
  const total: number = raw?.total ?? all.length;
  const filtered = categoryId
    ? all
    : all.filter((s: any) =>
        s.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()),
      );
  return {
    items: filtered.map((s: any) => ({
      id: s.id,
      label: s.name,
      badge: s.code,
      raw: s,
    })),
    total: categoryId ? total : filtered.length,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Airline partner groups
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Fetch airline partner groups (Service > Partner Group > Airline module).
 * Each group is tagged with `airlineType`: 'local' (domestic) or 'foreigner'.
 * Groups with no tag default to 'local' so legacy groups still display.
 *
 * Synthetic "International" and "Charter Flight" tiles are always appended, regardless of what
 * comes back from the partner-group API. International airline services
 * are created without any Partner Group at all (see the Add Service page —
 * selecting "International" skips group selection entirely), so there is
 * no real group row to represent them. Without this synthetic tile those
 * services would be permanently unreachable from the itinerary's Add
 * Airline picker even though they exist and are active.
 */
export async function fetchAirlinePartnerGroups(): Promise<
  { id: string; name: string; airlineType: "local" | "foreigner" | "international" | "charter"; code?: string | null }[]
> {
  const internationalTile = {
    id: "__international__",
    name: "International",
    airlineType: "international" as const,
    code: null,
  };
  // Charter flights (helicopter / custom route) — same idea as International:
  // no partner group, so a synthetic tile keeps them reachable from the picker.
  const charterTile = {
    id: "__charter__",
    name: "Charter Flight",
    airlineType: "charter" as const,
    code: null,
  };

  try {
    const categoryId = await resolveCategoryId("airline");
    if (!categoryId) return [internationalTile, charterTile];
    const groups: any[] = await servicePartnerGroupApi.listByCat(categoryId);
    return [
      ...groups.map((g) => ({
        id: g.id,
        name: g.name,
        airlineType: (g.airlineType === "foreigner" ? "foreigner" : "local") as "local" | "foreigner",
        code: g.code ?? null,
      })),
      internationalTile,
      charterTile,
    ];
  } catch {
    return [internationalTile, charterTile];
  }
}

export async function fetchGuideServices(
  search = "",
  page = 1,
  limit = PAGE_SIZE,
): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveCategoryId("guide");
  const params: Record<string, any> = { page, limit };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const res = await apiClient.get<any>("/services", { params });
  const raw = res.data;
  const all = unwrapList<any>(raw);
  const total: number = raw?.total ?? all.length;
  const guides = categoryId
    ? all
    : all.filter((s: any) =>
        s.category?.name?.toLowerCase().includes("guide"),
      );
  return {
    items: guides.map((s: any) => {
      const firstRate = s.guideStaffRates?.[0];
      return {
        id: s.id,
        label: s.name,
        badge: s.code,
        subtitle: firstRate?.roleName ? `Role: ${firstRate.roleName}` : undefined,
        raw: s,
      };
    }),
    total: categoryId ? total : guides.length,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Inventory activity groups (master list) — GET /inventory/activities
//
// This is the source-of-truth list of activity groups configured in the
// Inventory module (e.g. "Trekking", "Rafting", "Cultural"). Activity groups
// must always show this full master list first — even groups that don't yet
// have any service tagged against them — so a group is never "missing" just
// because no service has been linked to it yet.
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchInventoryActivityGroups(): Promise<
  { id: string; productName: string; sortOrder: number }[]
> {
  try {
    const res = await apiClient.get<any>("/inventory/activities");
    return unwrapList<any>(res.data)
      .filter((a: any) => a.isActive !== false)
      .map((a: any, idx: number) => ({
        id: a.id,
        productName: a.productName,
        sortOrder: a.sortOrder ?? idx,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.productName.localeCompare(b.productName));
  } catch {
    return [];
  }
}

export async function fetchActivityGroups(
  search = "",
): Promise<{
  groups: { group: string; services: SelectOption[] }[];
  total: number;
}> {
  // ── Step 1: master activity groups, straight from Inventory ─────────────
  // Kept in its own try/catch so that a failure further down (Step 2, linking
  // services to groups) can never wipe out groups we already have — without
  // this, any hiccup fetching/paginating services would silently reset the
  // whole result to `{ groups: [], total: 0 }`, which looks exactly like
  // "only the empty groups show up and clicking one shows nothing".
  let inventoryGroups: { id: string; productName: string; sortOrder: number }[] = [];
  try {
    inventoryGroups = await fetchInventoryActivityGroups();
  } catch {
    return { groups: [], total: 0 };
  }

  try {
    // ── Step 2: fetch every service tagged with activities, so we know which
    // services belong under which group ─────────────────────────────────────
    const categoryId = await resolveCategoryId("activities");
    const BATCH = 100;
    let currentPage = 1;
    let totalFetched = 0;
    let grandTotal = 0;
    const allServices: any[] = [];

    while (true) {
      const params: Record<string, any> = { page: currentPage, limit: BATCH };
      if (categoryId) params.categoryId = categoryId;
      const res = await apiClient.get<any>("/services", { params });
      const raw = res.data;
      const batch = unwrapList<any>(raw);
      grandTotal = raw?.total ?? batch.length;
      allServices.push(...batch);
      totalFetched += batch.length;
      if (totalFetched >= grandTotal || batch.length === 0) break;
      currentPage++;
    }

    const services_all = allServices.filter(
      (s: any) => s.serviceActivities && s.serviceActivities.length > 0,
    );

    // ── Resolve which Inventory group a serviceActivity entry belongs to.
    // `activityId` (and its mirrored `activityName`) is the actual foreign key
    // back to the Inventory Activity record — that's the reliable link.
    // `group` on the service is a separate free-form label a service editor
    // typed in, so it won't always match the Inventory master list; it's only
    // used as a last-resort bucket name when nothing else matches. ──────────
    // Keys are normalized (String() + trim) so a UUID stored as a number-like
    // value, or a value with stray whitespace from an older data-entry form,
    // still matches instead of silently falling through to "no services".
    const norm = (v: unknown) => String(v ?? "").trim();
    const groupsById = new Map(
      inventoryGroups.map((g) => [norm(g.id), g.productName]),
    );
    const groupsByNameLower = new Map(
      inventoryGroups.map((g) => [norm(g.productName).toLowerCase(), g.productName]),
    );

    function resolveGroupName(act: any): string {
      const byId = norm(act.activityId);
      if (byId && groupsById.has(byId)) {
        return groupsById.get(byId)!;
      }
      const byName = norm(act.activityName).toLowerCase();
      if (byName && groupsByNameLower.has(byName)) {
        return groupsByNameLower.get(byName)!;
      }
      const byGroup = norm(act.group).toLowerCase();
      if (byGroup && groupsByNameLower.has(byGroup)) {
        return groupsByNameLower.get(byGroup)!;
      }
      return norm(act.group) || norm(act.activityName) || "Other";
    }

    // group name (lowercased) -> { display name, services }
    const groupMap = new Map<string, { name: string; services: SelectOption[] }>();
    for (const svc of services_all) {
      for (const act of svc.serviceActivities ?? []) {
        const grp = resolveGroupName(act);
        const key = grp.toLowerCase();
        if (!groupMap.has(key)) groupMap.set(key, { name: grp, services: [] });
        const entry = groupMap.get(key)!;
        if (!entry.services.find((e) => e.id === svc.id)) {
          entry.services.push({
            id: svc.id,
            label: svc.name,
            badge: svc.code,
            subtitle: act.activityName && act.activityName !== svc.name ? act.activityName : undefined,
            raw: svc,
          });
        }
      }
    }

    // ── Step 3: merge — every Inventory group is shown (even with 0 services
    // so far); any group label on a service that isn't in the Inventory
    // master list still surfaces, so nothing is silently dropped ────────────
    const seenKeys = new Set<string>();
    const merged: { group: string; services: SelectOption[]; sortOrder: number }[] = [];

    inventoryGroups.forEach((g, idx) => {
      const key = g.productName.toLowerCase();
      seenKeys.add(key);
      merged.push({
        group: g.productName,
        services: groupMap.get(key)?.services ?? [],
        sortOrder: g.sortOrder ?? idx,
      });
    });

    groupMap.forEach((entry, key) => {
      if (!seenKeys.has(key)) {
        merged.push({ group: entry.name, services: entry.services, sortOrder: 9999 });
      }
    });

    // ── Step 4: search filters on group name or a service inside the group ──
    // A group stays when its own name matches OR at least one of its services
    // matches. The services INSIDE a kept group are narrowed to the matching
    // ones too, so opening a group after searching shows only what was searched
    // for (not the group's full list). If only the group's NAME matched (none of
    // its services did), all of its services are kept so the group isn't empty.
    const q = search.trim().toLowerCase();
    const serviceMatches = (s: SelectOption) =>
      [s.label, s.badge, s.subtitle].some((v) => String(v ?? "").toLowerCase().includes(q));
    const filtered = q
      ? merged
          .map((g) => {
            const matched = g.services.filter(serviceMatches);
            const nameMatches = g.group.toLowerCase().includes(q);
            if (matched.length > 0) return { ...g, services: matched };
            if (nameMatches) return g;
            return null;
          })
          .filter((g): g is (typeof merged)[number] => g !== null)
      : merged;

    filtered.sort((a, b) => a.sortOrder - b.sortOrder || a.group.localeCompare(b.group));

    return {
      groups: filtered.map(({ group, services }) => ({ group, services })),
      total: filtered.length,
    };
  } catch {
    // Step 2 (linking services to groups) failed — still show the Inventory
    // groups we already have rather than an empty list. Groups will just
    // show 0 services until the next search/retry succeeds.
    const q = search.trim().toLowerCase();
    const fallback = (q
      ? inventoryGroups.filter((g) => g.productName.toLowerCase().includes(q))
      : inventoryGroups
    )
      .slice()
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.productName.localeCompare(b.productName));
    return {
      groups: fallback.map((g) => ({ group: g.productName, services: [] })),
      total: fallback.length,
    };
  }
}

export async function fetchActivitySupplierVendors(
  search = "",
  page = 1,
  limit = PAGE_SIZE,
): Promise<{ items: SelectOption[]; total: number }> {
  const mapVendor = (v: any): SelectOption => {
    const rate = (v.activityVendorRates ?? [])[0];
    return {
      id: v.id,
      label: v.name,
      badge: v.code,
      subtitle: rate?.name ?? undefined,
      raw: v,
    };
  };

  // Try the category route first — cheapest and lets the backend paginate.
  // Uses the exact "activity supplier" name rather than a short "activit"
  // stem — the categories table also has a plain "Activities" category
  // (for services), and the stem matched both ambiguously, sometimes
  // resolving to the wrong one depending on API return order.
  const categoryId = await resolveVendorCategoryId("activity supplier");
  if (categoryId) {
    const params: Record<string, any> = { page, limit, categoryId };
    if (search) params.search = search;
    const res = await apiClient.get<any>("/vendors", { params });
    const raw = res.data;
    const all = unwrapList<any>(raw);
    const total: number = raw?.total ?? all.length;
    if (total > 0) {
      return { items: all.map(mapVendor), total };
    }
    // categoryId resolved but genuinely has 0 vendors tagged with it — fall
    // through to the data-driven scan below rather than reporting "no results".
  }

  // ── Fallback / safety net: the category couldn't be resolved, or resolved
  // to a category with no vendors under it (e.g. vendors were saved before a
  // category rename, or the category naming doesn't contain "activit" at
  // all). Scan every vendor and identify activity suppliers by the data they
  // actually carry — `activityVendorRates` is the field populated
  // specifically for activity vendors — in addition to loose name matching,
  // so nothing gets missed no matter how the category is labelled. ─────────
  const BATCH = 100;
  let currentPage = 1;
  let totalFetched = 0;
  let grandTotal = 0;
  const allVendors: any[] = [];

  while (true) {
    const params: Record<string, any> = { page: currentPage, limit: BATCH };
    if (search) params.search = search;
    const res = await apiClient.get<any>("/vendors", { params });
    const raw = res.data;
    const batch = unwrapList<any>(raw);
    grandTotal = raw?.total ?? batch.length;
    allVendors.push(...batch);
    totalFetched += batch.length;
    if (totalFetched >= grandTotal || batch.length === 0) break;
    currentPage++;
  }

  // Partner Inbound vendors also carry `activityVendorRates` (their margin is
  // stored there), so they must be excluded here or they would leak into the
  // Activity Supplier list.
  const filtered = allVendors.filter(
    (v: any) =>
      !isPartnerInboundVendor(v) &&
      (v.category?.name?.toLowerCase().includes("activit") ||
        (Array.isArray(v.activityVendorRates) && v.activityVendorRates.length > 0)),
  );

  return {
    items: filtered.map(mapVendor),
    total: filtered.length,
  };
}

function isPartnerInboundVendor(v: any): boolean {
  return String(v?.category?.name ?? "").toLowerCase().includes("partner inbound");
}

/**
 * Vendors in the "Partner Inbound" category, for the Add Item picker.
 * The subtitle shows the vendor's saved margin (activityVendorRates[0].markup).
 */
export async function fetchPartnerInboundVendors(
  search = "",
  page = 1,
  limit = PAGE_SIZE,
): Promise<{ items: SelectOption[]; total: number }> {
  const mapVendor = (v: any): SelectOption => {
    const margin = Number((v.activityVendorRates ?? [])[0]?.markup ?? 0);
    return {
      id: v.id,
      label: v.name,
      badge: v.code,
      subtitle: margin > 0 ? `Margin ${margin}%` : undefined,
      raw: v,
    };
  };

  const categoryId = await resolveVendorCategoryId("partner inbound");
  if (categoryId) {
    const params: Record<string, any> = { page, limit, categoryId };
    if (search) params.search = search;
    const res = await apiClient.get<any>("/vendors", { params });
    const raw = res.data;
    const all = unwrapList<any>(raw);
    const total: number = raw?.total ?? all.length;
    return { items: all.map(mapVendor), total };
  }

  // Category couldn't be resolved — scan vendors and keep only those whose
  // category is Partner Inbound (never guess from activityVendorRates).
  const BATCH = 100;
  let currentPage = 1;
  let totalFetched = 0;
  const allVendors: any[] = [];
  while (true) {
    const params: Record<string, any> = { page: currentPage, limit: BATCH };
    if (search) params.search = search;
    const res = await apiClient.get<any>("/vendors", { params });
    const raw = res.data;
    const batch = unwrapList<any>(raw);
    const grandTotal: number = raw?.total ?? batch.length;
    allVendors.push(...batch);
    totalFetched += batch.length;
    if (totalFetched >= grandTotal || batch.length === 0) break;
    currentPage++;
  }
  const filtered = allVendors.filter(isPartnerInboundVendor);
  return { items: filtered.map(mapVendor), total: filtered.length };
}

export async function fetchInventoryVehicleTypes(): Promise<any[]> {
  try {
    const res = await apiClient.get<any>("/inventory/vehicle-types");
    return unwrapList<any>(res.data).filter((v: any) => v.isActive !== false);
  } catch {
    return [];
  }
}

export async function fetchInventoryGuideRoles(): Promise<any[]> {
  try {
    const res = await apiClient.get<any>("/inventory/guide-roles");
    return unwrapList<any>(res.data).filter((r: any) => r.isActive !== false);
  } catch {
    return [];
  }
}