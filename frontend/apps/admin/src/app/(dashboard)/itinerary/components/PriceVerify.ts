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

import { applyRateValidity } from "./vendorValidity";
import { apiClient } from "@/lib/api/client";
import {
  buildHotelPricing,
  computeHotelSingleSupplementContribution,
  pickVehiclesForPax,
  getLocalManualTransport,
  localManualTransportCost,
  resolveTransportAgentNettUsd,
  type GitFitType,
  type SelectionPricing,
  type SingleSupplementBreakdown,
  type SingleSupplementHotelResult,
  type VehicleRate,
} from "./ResolvePricing";
import { uniqueSeasons } from "./HotelSeasons";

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
  fetchReal?: () => Promise<number[] | VerifyRealResult | null>;
  /** Transport only: how the sheet's own per-pax figures were reached (one per pax column). */
  usedWorkings?: TransportWorkings[];
  /**
   * Identity of everything the comparison depends on besides `key`: what the
   * sheet is charging, plus the exchange rate / VAT it was priced with.
   */
  fingerprint?: string;
}

/**
 * WHY a current price couldn't be read. "Unavailable" used to be one opaque
 * state, which made a deleted service, a missing permission, a busy server and
 * an old selection with no id all look identical ("no costing found").
 */
export type UnavailableReason =
  /** The selection has no vendor/service id (or activity name) we could look it up by. */
  | "no-reference"
  /** The vendor/service doesn't exist any more (deleted/archived) or the id is invalid. */
  | "not-found"
  /** 401/403 — session expired, or the user lacks Services/Vendors view permission. */
  | "forbidden"
  /** Network failure / timeout / 429 / 5xx even after retrying. Nothing was compared. */
  | "network"
  /** The item has no rate card to compare against (e.g. a packages-only hotel). */
  | "no-rate-card"
  /** The record loaded but the pricing maths couldn't run on it. */
  | "calc-error";

export const UNAVAILABLE_REASON_TEXT: Record<UnavailableReason, string> = {
  "no-reference":
    "This selection has no vendor/service reference saved on it (it predates the id needed to look it up). Re-adding the item will make it checkable.",
  "not-found":
    "The vendor/service this item points to could not be found — it may have been deleted or archived.",
  forbidden:
    "Your account isn't allowed to read this vendor/service (it needs Services/Vendors view access), or your session has expired.",
  network:
    "The server couldn't be reached or was too busy to answer, even after retrying. Nothing was compared.",
  "no-rate-card":
    "This item has no rate card to compare against (for example a packages-only hotel).",
  "calc-error":
    "The current record was read, but the pricing maths couldn't be run on it.",
};

/** Short label used in the sheet-wide summary. */
export const UNAVAILABLE_REASON_SHORT: Record<UnavailableReason, string> = {
  "no-reference": "no reference",
  "not-found": "not found",
  forbidden: "no access",
  network: "server busy",
  "no-rate-card": "no rate card",
  "calc-error": "unreadable data",
};

/** Reasons where trying again could plausibly give a different answer. */
export const RETRYABLE_REASONS: ReadonlySet<UnavailableReason> = new Set<UnavailableReason>([
  "network", "forbidden", "calc-error", "not-found",
]);

export class VerifyUnavailableError extends Error {
  readonly reason: UnavailableReason;
  constructor(reason: UnavailableReason, message?: string) {
    super(message ?? UNAVAILABLE_REASON_TEXT[reason]);
    this.name = "VerifyUnavailableError";
    this.reason = reason;
  }
}

/**
 * How a transport row's per-pax figure was reached, for ONE pax column:
 * which vehicle(s) were chosen, what each costs, the total, and what that
 * total was divided by. Shown next to the sheet's figure and the current
 * rate's figure so the office can see WHERE a difference comes from
 * (a different vehicle picked, a changed vehicle price, a changed capacity…).
 */
export interface TransportWorkingsVehicle {
  name: string;
  /** Seat capacity from Inventory → Vehicle Types (null for per-person local vehicles). */
  cap: number | null;
  qty: number;
  unitPrice: number;
  /** "Selling price", "Agent price (vendor-set)", "Agent price (nett $x +y%)"… */
  basis: string;
}

export interface TransportWorkings {
  /** Seats the vehicle(s) had to cover: paying pax + tour leader(s). */
  seats: number;
  /** Paying pax in this column. */
  pax: number;
  vehicles: TransportWorkingsVehicle[];
  total: number;
  /** What `total` is divided by (pax, or 1 for a per-person local rate that is already per head). */
  divisor: number;
  perPax: number;
  note?: string;
}

/** What `fetchReal` may hand back: bare per-column costs, or costs plus the workings behind them. */
export interface VerifyRealResult {
  costs: number[];
  workings?: TransportWorkings[];
}

/** A resolved comparison, cached per VerifyEntry.key. */
export interface VerifyResult {
  status: Exclude<VerifyStatus, "idle" | "loading">;
  realCosts: number[] | null;
  /** Set when status === "unavailable". */
  reason?: UnavailableReason;
  /** Transport only: how the CURRENT rate's per-pax figures were reached. */
  realWorkings?: TransportWorkings[];
  /**
   * Fingerprint of the inputs this verdict was computed for (see
   * VerifyEntry.fingerprint). If the sheet's own figures or the exchange rate
   * change afterwards, the verdict no longer describes what's on screen and is
   * treated as "not checked yet" instead of showing a stale tick.
   */
  fp?: string;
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
export function classify(
  used: number[],
  real: number[] | null,
  fp?: string,
  realWorkings?: TransportWorkings[],
): VerifyResult {
  if (!real) return { status: "unavailable", realCosts: null, reason: "calc-error", fp };
  return {
    status: maxDelta(used, real) > PRICE_MISMATCH_TOLERANCE_USD ? "mismatch" : "match",
    realCosts: real,
    realWorkings,
    fp,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Fetch layer
//
// Verifying a sheet touches the same vendor/service repeatedly (one itinerary
// commonly uses the same guide or vehicle on many days). The caches below keep
// that to ONE network call per record, and store the in-flight promise so N
// rows resolving at once still share a single request.
//
// Three things this layer guarantees that the previous version did not:
//
//  1. A FAILED request is never cached (unless the record genuinely doesn't
//     exist / isn't allowed). Previously one 429/500/timeout was swallowed to
//     `null` and cached for the life of the page, so every row using that
//     service reported "unavailable" until a full reload.
//  2. Requests run through a small concurrency limit and retry with backoff on
//     transient errors, so a sweep over a 60-row sheet can't flood the API and
//     get itself rate-limited.
//  3. Cache entries expire (CACHE_TTL_MS), so pressing "Check Pricing" after
//     someone edited a rate card reads the new rate, not a minutes-old one.
//
// Every failure surfaces as a VerifyUnavailableError carrying a reason, which
// the UI shows instead of a generic "couldn't be read".
// ─────────────────────────────────────────────────────────────────────────────

const CACHE_TTL_MS = 60_000;
const MAX_CONCURRENT_REQUESTS = 4;
const MAX_RETRIES = 2;

interface CacheEntry<T> { at: number; p: Promise<T> }

const serviceCache = new Map<string, CacheEntry<any>>();
const vendorCache = new Map<string, CacheEntry<any>>();
const activityLookupCache = new Map<string, CacheEntry<any>>();
let roomTypesCache: CacheEntry<any[]> | null = null;

/** Drops every cached record, so the next verification re-reads from the server. */
export function clearVerifyCache(): void {
  serviceCache.clear();
  vendorCache.clear();
  activityLookupCache.clear();
  roomTypesCache = null;
  vehicleTypesCache.entry = null;
}

/** Only permanent answers are worth remembering; transient failures must be retried next time. */
function shouldKeepFailure(e: unknown): boolean {
  return e instanceof VerifyUnavailableError && e.reason !== "network" && e.reason !== "calc-error";
}

function cached<T>(map: Map<string, CacheEntry<T>>, key: string, load: () => Promise<T>): Promise<T> {
  const hit = map.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.p;
  const entry: CacheEntry<T> = { at: Date.now(), p: load() };
  map.set(key, entry);
  entry.p.catch((e) => {
    if (!shouldKeepFailure(e) && map.get(key) === entry) map.delete(key);
  });
  return entry.p;
}

// Tiny semaphore: at most MAX_CONCURRENT_REQUESTS requests in flight at once.
let activeRequests = 0;
const waiting: Array<() => void> = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeRequests < MAX_CONCURRENT_REQUESTS) activeRequests++;
  else await new Promise<void>((resolve) => waiting.push(resolve)); // slot is handed to us on release
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else activeRequests--;
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function retryDelayMs(e: any, attempt: number): number {
  const header = Number(e?.response?.headers?.["retry-after"]);
  if (Number.isFinite(header) && header > 0) return Math.min(header * 1000, 5000);
  return 400 * attempt * attempt + Math.random() * 200; // ~0.6s, ~1.8s
}

function toUnavailable(e: any): VerifyUnavailableError {
  const status: number | undefined = e?.response?.status;
  if (status === 401 || status === 403) return new VerifyUnavailableError("forbidden");
  if (status === 400 || status === 404 || status === 410) return new VerifyUnavailableError("not-found");
  return new VerifyUnavailableError("network");
}

/** GET with concurrency limit + retry on transient failures. Throws VerifyUnavailableError. */
async function getJson(url: string, params?: Record<string, unknown>): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await withSlot(() => apiClient.get<any>(url, params ? { params } : undefined));
      return res.data;
    } catch (e: any) {
      const status: number | undefined = e?.response?.status;
      const transient = status === undefined || status === 408 || status === 429 || status >= 500;
      if (transient && attempt < MAX_RETRIES) {
        await sleep(retryDelayMs(e, attempt + 1));
        continue;
      }
      throw toUnavailable(e);
    }
  }
}

function fetchService(id: string): Promise<any> {
  return cached(serviceCache, id, async () => {
    const data = await getJson(`/services/${id}`);
    if (!data) throw new VerifyUnavailableError("not-found");
    return data;
  });
}

function fetchVendor(id: string): Promise<any> {
  return cached(vendorCache, id, async () => {
    const data = await getJson(`/vendors/${id}`);
    if (!data) throw new VerifyUnavailableError("not-found");
    return data;
  });
}

/**
 * Room capacities feed straight into hotel pricing. If this list can't be
 * loaded we must NOT quietly carry on with a default capacity of 2 — that
 * produces confident-looking but wrong "real" prices, i.e. false mismatches.
 */
function fetchRoomTypes(): Promise<any[]> {
  if (roomTypesCache && Date.now() - roomTypesCache.at < CACHE_TTL_MS) return roomTypesCache.p;
  const entry: CacheEntry<any[]> = {
    at: Date.now(),
    p: getJson("/inventory/room-types").then((d) => {
      const list = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
      return list.map((rt: any) => ({
        id: rt.id,
        name: rt.name,
        capacity: rt.capacity != null ? Number(rt.capacity) : null,
      }));
    }),
  };
  roomTypesCache = entry;
  entry.p.catch(() => {
    if (roomTypesCache === entry) roomTypesCache = null;
  });
  return entry.p;
}

/**
 * Vehicle capacities live in Inventory → Vehicle Types, NOT on the service's
 * rate rows. The plan page copies each rate's capacity onto the selection as
 * `_inventoryCap` when the vehicle is picked (see DayAccordion); the raw
 * service never has it. Returns null (and does not cache) if the list can't be
 * loaded, so the caller can fall back to the capacities recorded on the
 * selection instead of pricing every vehicle as "no capacity".
 */
const vehicleTypesCache: { entry: CacheEntry<any[] | null> | null } = { entry: null };

function fetchVehicleTypes(): Promise<any[] | null> {
  const hit = vehicleTypesCache.entry;
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.p;
  const entry: CacheEntry<any[] | null> = {
    at: Date.now(),
    p: getJson("/inventory/vehicle-types")
      .then((d) => (Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : []) as any[])
      .catch(() => null),
  };
  vehicleTypesCache.entry = entry;
  entry.p.then((v) => {
    if (v === null && vehicleTypesCache.entry === entry) vehicleTypesCache.entry = null;
  });
  return entry.p;
}

/**
 * Finds the Service behind an activity selection.
 *
 * Selections store `activityId`, which is the nested inventory Activity id
 * (serviceActivities[0].activityId) — NOT the Service id — whenever the
 * service has a nested activity. `/services/<activityId>` therefore 404s for
 * most activity rows, which is why they all came back "unavailable". Order:
 *   1. `_serviceId` / `serviceId` recorded on the selection (exact).
 *   2. `activityId` used directly (works when the service had no nested activity).
 *   3. Search Services by the activity's name, then pick the one whose nested
 *      activities contain this activityId, or failing that the single service
 *      whose name matches exactly. Ambiguous matches are refused rather than
 *      guessed, since a wrong service would produce a false mismatch.
 */
function fetchServiceForActivity(sel: any): Promise<any> {
  const explicitId: string | undefined = sel?._serviceId ?? sel?.serviceId;
  if (explicitId) return fetchService(String(explicitId));

  const activityId = sel?.activityId ? String(sel.activityId) : "";
  const name = String(sel?.activityName ?? "").trim();
  if (!activityId && !name) return Promise.reject(new VerifyUnavailableError("no-reference"));

  return cached(activityLookupCache, `${activityId}|${name.toLowerCase()}`, async () => {
    if (activityId) {
      try {
        return await fetchService(activityId);
      } catch (e) {
        if (!(e instanceof VerifyUnavailableError) || e.reason !== "not-found") throw e;
      }
    }
    if (!name) throw new VerifyUnavailableError("not-found");

    const list = await getJson("/services", { search: name, limit: 50 });
    const rows: any[] = Array.isArray(list?.data) ? list.data : Array.isArray(list) ? list : [];

    if (activityId) {
      const byActivity = rows.find((s) =>
        (s?.serviceActivities ?? []).some((a: any) => String(a?.activityId) === activityId),
      );
      if (byActivity) return byActivity;
    }
    const exact = rows.filter((s) => String(s?.name ?? "").trim().toLowerCase() === name.toLowerCase());
    if (exact.length === 1) return exact[0];

    throw new VerifyUnavailableError("not-found");
  });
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

  // Must stay identical to DayAccordion's add-time transform: seasons are
  // matched by NAME downstream, so colliding names are made unique and every
  // rate row of a slot contributes its seasons (see HotelSeasons.ts).
  const fallbackSeasons = uniqueSeasons(rateEntries.flatMap((r) => buildSeasonsForRate(r)));
  const hotelRoomsList: Array<{ name: string; quantity: number }> = vendor?.hotelRooms ?? [];

  if (hotelRoomsList.length > 0) {
    return hotelRoomsList.map((slot) => {
      const matchingRates = rateEntries.filter(
        (r: any) =>
          String(r.roomTypeName ?? "").trim().toLowerCase() === slot.name.trim().toLowerCase(),
      );
      return {
        name: slot.name,
        quantity: slot.quantity,
        seasons:
          matchingRates.length > 0
            ? uniqueSeasons(matchingRates.flatMap((r: any) => buildSeasonsForRate(r)))
            : fallbackSeasons,
        roomTypes: resolvedRoomTypes,
      };
    });
  }

  return [{ name: "Standard", quantity: 1, seasons: fallbackSeasons, roomTypes: resolvedRoomTypes }];
}

// ─────────────────────────────────────────────────────────────────────────────
// Single Supplement
//
// The Single Supplement row totals one contribution per hotel selection (see
// computeHotelSingleSupplementContribution / buildSingleSupplementBreakdown in
// ResolvePricing.ts — Case 1: a predefined "Single Supplement" room type used
// directly; Case 2: single room price − half the double room price). Verifying
// it means re-running that SAME per-hotel logic against each contributing
// hotel's CURRENT vendor rate card — the exact same vendor fetch + inventory
// rebuild fetchLivePricing's "hotel" case already does above — and comparing
// the result to the contribution the sheet is actually using.
//
// Package-priced hotels (case "package-predefined" / "package-calculated")
// have no vendor-side rate card behind their contribution — it comes from
// `_assignedPackages`, frozen on the selection — so, same as
// fetchLivePricing's hotel branch, there is nothing to compare there; that is
// reported as "no-rate-card", not silently skipped.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Recomputes ONE hotel's Single Supplement contribution against the vendor's
 * CURRENT rate card. Returns the same shape as
 * computeHotelSingleSupplementContribution — `included: false` (with a
 * `reason`) when this hotel doesn't, or no longer, contribute; `included:
 * true` with the fresh contribution otherwise.
 *
 * Throws VerifyUnavailableError when the current rate can't be established at
 * all (no vendor reference, vendor deleted, network/permission failure, or a
 * package-priced hotel with no vendor rate card to re-check).
 */
export async function fetchLiveSingleSupplementContribution(
  h: any,
  nprPerUsd: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
): Promise<SingleSupplementHotelResult> {
  try {
    if (!h?.vendorId) throw new VerifyUnavailableError("no-reference");

    // Same precedence computeHotelSingleSupplementContribution itself uses to
    // decide package vs. room pricing — a package-priced hotel's supplement
    // comes from `_assignedPackages`, frozen on the selection, so there's no
    // vendor-side rate card to re-fetch and compare it against.
    const assignedPackages: any[] = h._assignedPackages ?? [];
    const hasAssignedPackages = assignedPackages.some(
      (pkg: any) => pkg.selectedPricingRowIds?.length > 0 && pkg.pricingRows?.length > 0,
    );
    if (hasAssignedPackages) {
      throw new VerifyUnavailableError(
        "no-rate-card",
        "This hotel's supplement comes from an assigned package, which has no separate vendor-side rate card to re-check.",
      );
    }

    const [vRaw, roomTypes] = await Promise.all([fetchVendor(h.vendorId), fetchRoomTypes()]);
    // Re-check against the SAME rate validity the hotel was priced from
    const v = applyRateValidity(vRaw, h._rateValidityId);
    const freshInventory = buildHotelInventoryFromVendor(v, roomTypes);
    if (!freshInventory) throw new VerifyUnavailableError("no-rate-card");

    const freshSel = {
      ...h,
      hotelInventory: freshInventory,
      vendorCurrency: v.currency ?? h.vendorCurrency ?? "NPR",
      agentPricing: v.agentPricing ?? h.agentPricing ?? null,
      _nprPerUsd: nprPerUsd,
      _pricing: undefined,
    };
    return computeHotelSingleSupplementContribution(freshSel, nprPerUsd, gitFitType, selectedAgentNames);
  } catch (e) {
    if (e instanceof VerifyUnavailableError) throw e;
    // Anything else is the pricing maths tripping over an unexpected record shape.
    throw new VerifyUnavailableError("calc-error", e instanceof Error ? e.message : undefined);
  }
}

/**
 * Builds one VerifyEntry per hotel that actually contributes to the Single
 * Supplement total (`breakdown.rows` where `included === true` and there's a
 * vendor reference to check). Excluded rows carry no entry — there's nothing
 * to fetch for a hotel that isn't contributing; the popover shows those
 * straight from `breakdown.rows` instead (see SingleSupplementVerifyPopover
 * in PricingSheet.tsx).
 *
 * `days` is needed alongside `breakdown` because a SingleSupplementBreakdownRow
 * only carries the hotel's name/id/position — not the hotel selection object
 * itself (`hotelInventory`, `_assignedPackages`, etc.) that
 * fetchLiveSingleSupplementContribution needs to recompute against;
 * `_dayIndex`/`_selIndex` point back into `days` to find it.
 *
 * Each entry's `usedCosts`/`realCosts` is a single-element array — the
 * contribution is one flat number per hotel, not a per-pax-column figure —
 * so the Single Supplement row reads `usedCosts[0]`/`realCosts[0]` directly
 * rather than using the generic per-pax table other rows render.
 */
export function buildSingleSupplementVerifyEntries(
  days: any[],
  breakdown: SingleSupplementBreakdown,
  nprPerUsd: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
): VerifyEntry[] {
  const agentKey = (selectedAgentNames ?? []).join("\u0001");
  return breakdown.rows
    .filter((r) => r.included && !!r.vendorId)
    .map((r) => {
      const h = days[r._dayIndex]?.hotelSelections?.[r._selIndex];
      return {
        key: `singlesupp:${r.vendorId}:${r._dayIndex}:${r._selIndex}`,
        label: `Day ${r.dayNumber} — ${r.vendorName}`,
        usedCosts: [r.contribution],
        paxList: [1],
        isManual: false,
        sourceNote:
          r.case === "predefined"
            ? "Predefined Single Supplement room rate on this hotel's current rate card."
            : "This hotel's current single room rate minus half its current double room rate.",
        fingerprint: `${r.contribution.toFixed(2)}|${nprPerUsd}|${gitFitType}|${agentKey}`,
        fetchReal: async () => {
          if (!h) throw new VerifyUnavailableError("no-reference");
          const real = await fetchLiveSingleSupplementContribution(h, nprPerUsd, gitFitType, selectedAgentNames);
          if (!real.included) throw new VerifyUnavailableError("no-rate-card", real.reason);
          return [real.contribution];
        },
      };
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// Transport
//
// Transport is not "a price": each pax column picks the smallest vehicle that
// seats everyone (or combines vehicles), takes that vehicle's price, and
// divides it by the paying pax. So verifying a transport row means re-running
// THAT calculation on the vendor's current rates and showing the working, not
// comparing two stored numbers.
//
// The previous check silently ran a different calculation on the "real" side:
// the raw service rates carry no `_inventoryCap` (that capacity is copied on
// from Inventory → Vehicle Types by the plan page), so every rate looked
// capacity-less, the auto-fit branch was skipped, and a one-vehicle fallback
// ran instead — producing "differences" that were really two different formulas.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The same arithmetic as ResolvePricing's transportCostPerPax /
 * transportCostSingleVehicle, but returning the working (vehicles, prices,
 * divisor) instead of only the answer. Uses the same exported helpers
 * (pickVehiclesForPax, resolveTransportAgentNettUsd) so vehicle choice and agent
 * pricing can't drift; the sheet's authoritative per-pax figure is still
 * costPerPax() itself, and the popover flags any column where these workings
 * don't reproduce it.
 */
export function explainTransportCost(
  pricing: Extract<SelectionPricing, { type: "transport" }>,
  sel: any,
  pax: number,
  selectedAgentNames?: string[] | null,
  tourLeaderCount: number = 0,
): TransportWorkings {
  const seats = pax + Math.max(0, tourLeaderCount || 0);
  if (pax <= 0) return { seats, pax, vehicles: [], total: 0, divisor: pax, perPax: 0 };

  // Local Transport group: manual NPR rate (+ markup) from the Day Accordion
  // wins over the stored rate (mirrors transportCostPerPax).
  if (pricing.partnerType === "LOCAL_VEHICLE") {
    const manual = getLocalManualTransport(sel, pricing.nprPerUsd ?? sel?._nprPerUsd);
    if (manual) {
      const c = localManualTransportCost(manual, pax, tourLeaderCount);
      const name = sel?.vehicleTypeName ?? sel?.vendorName ?? "Local vehicle";
      const basis = manual.isLegacyUsd
        ? "Manual price (entered on the itinerary)"
        : `Manual NPR ${manual.nprRate} + ${manual.markupPct}% markup ÷ ${manual.nprPerUsd} NPR/USD`;
      if (manual.kind === "per_person") {
        return {
          seats, pax,
          vehicles: [{ name, cap: null, qty: 1, unitPrice: manual.price, basis }],
          total: manual.price,
          divisor: 1,
          perPax: c.perPax,
          note: "Manual per-person rate (NPR + markup) — already per head, not divided by pax. Takes priority over the service's stored rate.",
        };
      }
      return {
        seats, pax,
        vehicles: [{
          name,
          cap: manual.cap,
          qty: c.vehicles,
          unitPrice: manual.price,
          basis,
        }],
        total: c.total,
        divisor: pax,
        perPax: c.perPax,
        note: manual.isLegacyUsd
          ? "Manually entered price + vehicle capacity — takes priority over the service's stored rate."
          : "Manually entered NPR price + vehicle capacity (markup included) — takes priority over the service's stored rate.",
      };
    }
  }

  const allRates: VehicleRate[] = pricing.allRates ?? [];
  const overrideIds: string[] | null =
    Array.isArray(sel?._selectedVehicleTypeIds) && sel._selectedVehicleTypeIds.length > 0
      ? sel._selectedVehicleTypeIds
      : null;
  const overridden = overrideIds ? allRates.filter((r) => overrideIds.includes(r.vehicleTypeId)) : null;
  const rates: VehicleRate[] = overridden && overridden.length > 0 ? overridden : allRates;
  const ratesWithCap = rates.filter((r) => r._inventoryCap != null && r._inventoryCap > 0);

  const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null =
    sel?.agentPricing ?? null;
  const agentMarkupPct: number | null = selectedAgentNames?.length
    ? (agentPricingArr?.find((ap) => selectedAgentNames.includes(ap.agent))?.markup ?? null)
    : null;
  const nprPerUsd = pricing.nprPerUsd ?? sel?._nprPerUsd ?? 134;

  // ── No capacity data on any rate → single-vehicle fallback ────────────────
  if (ratesWithCap.length === 0) {
    let unit = pricing.pricePerVehicle;
    let basis = "Selling price";
    if (selectedAgentNames?.length) {
      if (pricing.agentPricePerVehicle != null) {
        unit = pricing.agentPricePerVehicle;
        basis = "Agent price (vendor-set)";
      } else if (agentMarkupPct != null) {
        const list: any[] = sel?.allVehicleRates ?? [];
        const selectedRate = list.find((r: any) => r.vehicleTypeId === sel?.vehicleTypeId) ?? list[0];
        const nett = selectedRate ? resolveTransportAgentNettUsd(selectedRate, nprPerUsd) : 0;
        unit = nett > 0 ? Math.ceil(nett * (1 + agentMarkupPct / 100)) : pricing.pricePerVehicle * (1 + agentMarkupPct / 100);
        basis = `Agent price (${agentMarkupPct}% markup)`;
      }
    }
    const qty = sel?._vehicleQty ?? 1;
    const chosen = allRates.find((r) => r.vehicleTypeId === sel?.vehicleTypeId) ?? allRates[0];
    const name = sel?.vehicleTypeName ?? chosen?.vehicleTypeName ?? sel?.vendorName ?? "Vehicle";

    if (pricing.partnerType === "LOCAL_VEHICLE") {
      const perPerson = (pricing.localPricingMode ?? "per_person") === "per_person";
      const total = unit * qty;
      return {
        seats, pax,
        vehicles: [{ name, cap: null, qty, unitPrice: unit, basis }],
        total,
        divisor: perPerson ? 1 : pax,
        perPax: perPerson ? total : total / pax,
        note: perPerson ? "Local vehicle, per-person rate — already per head, not divided by pax." : "Local vehicle, per-reservation rate — split across the pax.",
      };
    }

    const cap = pricing.vehicleCap;
    if (!cap || pricing.isReserved) {
      const total = unit * qty;
      return {
        seats, pax,
        vehicles: [{ name, cap: cap ?? null, qty, unitPrice: unit, basis }],
        total, divisor: pax, perPax: total / pax,
        note: "No vehicle capacity on record — quantity as saved on the item.",
      };
    }
    const needed = Math.ceil(seats / cap);
    const total = unit * needed;
    return {
      seats, pax,
      vehicles: [{ name, cap, qty: needed, unitPrice: unit, basis }],
      total, divisor: pax, perPax: total / pax,
    };
  }

  // ── Normal case: smallest vehicle that seats everyone, else combine ───────
  const sorted = [...ratesWithCap].sort((a, b) => (a._inventoryCap ?? 0) - (b._inventoryCap ?? 0));
  const picked = pickVehiclesForPax(sorted, seats);

  const grouped = new Map<string, TransportWorkingsVehicle>();
  let total = 0;
  for (const r of picked) {
    const base = r.reservationTotalUsd ?? r.totalUsd ?? 0;
    let price = base;
    let basis = "Selling price";
    if (selectedAgentNames?.length && r.agentTotalUsd != null) {
      price = Number(r.agentTotalUsd);
      basis = "Agent price (vendor-set)";
    } else if (agentMarkupPct != null) {
      const nett = resolveTransportAgentNettUsd(r, nprPerUsd);
      price = nett > 0 ? Math.ceil(nett * (1 + agentMarkupPct / 100)) : base * (1 + agentMarkupPct / 100);
      basis = `Agent price (nett $${nett.toFixed(2)} + ${agentMarkupPct}%)`;
    }
    total += price;
    const gKey = `${r.vehicleTypeId}|${price}`;
    const g = grouped.get(gKey);
    if (g) g.qty += 1;
    else grouped.set(gKey, { name: r.vehicleTypeName, cap: r._inventoryCap ?? null, qty: 1, unitPrice: price, basis });
  }

  return {
    seats, pax,
    vehicles: Array.from(grouped.values()),
    total,
    divisor: pax,
    perPax: total / pax,
  };
}

/**
 * Rebuilds a transport selection against the vendor's CURRENT rates, the way
 * the plan page builds it when a vehicle is first added: rates from the
 * service, capacities from Inventory → Vehicle Types (falling back to the
 * capacities recorded on the selection only if that list can't be loaded), and
 * the service's current agent pricing. Returns the pricing AND the refreshed
 * selection — the sheet's cost formula reads `sel.agentPricing` /
 * `sel.allVehicleRates`, so it must be run against the refreshed one.
 */
export async function fetchLiveTransport(
  sel: any,
  nprPerUsd: number,
  builders: LiveBuilders,
): Promise<{ pricing: SelectionPricing; sel: any }> {
  try {
    if (!sel?.vendorId) throw new VerifyUnavailableError("no-reference");
    const [svc, vehicleTypes] = await Promise.all([fetchService(sel.vendorId), fetchVehicleTypes()]);

    const rawRates: any[] = Array.isArray(svc?.transportVendorRates) ? svc.transportVendorRates : [];
    if (rawRates.length === 0) throw new VerifyUnavailableError("no-rate-card");

    const snapshotCaps = new Map<string, number | null>();
    for (const r of (sel.allVehicleRates ?? []) as any[]) snapshotCaps.set(r?.vehicleTypeId, r?._inventoryCap ?? null);

    const rates = rawRates.map((rate: any) => {
      let cap: number | null;
      if (vehicleTypes) {
        // Same lookup DayAccordion uses when the vehicle is added.
        const inv = vehicleTypes.find(
          (v: any) =>
            v?.id === rate.vehicleTypeId ||
            (v?.name && rate.vehicleTypeName && String(v.name).toLowerCase() === String(rate.vehicleTypeName).toLowerCase()),
        );
        const n = inv?.maxCapacity != null ? Number(inv.maxCapacity) : NaN;
        cap = Number.isFinite(n) ? n : null;
      } else {
        cap = snapshotCaps.get(rate.vehicleTypeId) ?? null;
      }
      return { ...rate, _inventoryCap: cap };
    });

    const freshSel = {
      ...sel,
      allVehicleRates: rates,
      agentPricing: svc?.agentPricing ?? sel.agentPricing ?? null,
      _nprPerUsd: nprPerUsd,
      _pricing: undefined,
    };
    return { pricing: builders.buildTransportPricing(freshSel, svc, nprPerUsd), sel: freshSel };
  } catch (e) {
    if (e instanceof VerifyUnavailableError) throw e;
    throw new VerifyUnavailableError("calc-error", e instanceof Error ? e.message : undefined);
  }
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
 *
 * Throws VerifyUnavailableError (with a reason) when the current rate can't be
 * established, so the UI can say why instead of a generic "couldn't be read".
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
        // Transport needs the refreshed SELECTION as well as the pricing (see
        // fetchLiveTransport) — callers that verify transport use that directly.
        return (await fetchLiveTransport(sel, nprPerUsd, builders)).pricing;
      }

      case "airline": {
        if (!sel?.vendorId) throw new VerifyUnavailableError("no-reference");
        const svc = await fetchService(sel.vendorId);
        return builders.buildSelectionPricing(
          "airline",
          { ...sel, _pricing: undefined },
          svc,
          nprPerUsd,
          vatPercentage,
        );
      }

      case "guide": {
        if (!sel?.serviceId) throw new VerifyUnavailableError("no-reference");
        const svc = await fetchService(sel.serviceId);
        return builders.buildGuidePricing(svc, nprPerUsd, vatPercentage);
      }

      case "permit": {
        if (!sel?.serviceId) throw new VerifyUnavailableError("no-reference");
        const svc = await fetchService(sel.serviceId);
        return builders.buildPermitPricing(svc, nprPerUsd);
      }

      case "activity": {
        const svc = await fetchServiceForActivity(sel);
        return builders.buildSelectionPricing("activity", sel, svc, nprPerUsd, vatPercentage);
      }

      case "activitySupplier": {
        if (!sel?.vendorId) throw new VerifyUnavailableError("no-reference");
        const v = await fetchVendor(sel.vendorId);
        // A supplier can have several activities configured; the selection
        // records which one by name. Match on that so a vendor with many
        // activities is compared against the right rate rather than its first.
        const rates: any[] = v.activityVendorRates ?? [];
        const wanted = sel.activityName ? String(sel.activityName).trim().toLowerCase() : "";
        let rate: any;
        if (wanted) {
          rate = rates.find((r: any) => String(r?.name ?? "").trim().toLowerCase() === wanted);
          // The selection names a specific activity that this supplier no
          // longer offers. Falling back to rates[0] would compare against a
          // DIFFERENT activity and report a bogus mismatch.
          if (!rate) throw new VerifyUnavailableError("not-found", `This supplier no longer has an activity called "${sel.activityName}".`);
        } else {
          rate = rates[0];
        }
        if (!rate) throw new VerifyUnavailableError("no-rate-card");
        return builders.buildActivitySupplierRatePricing(v, rate, nprPerUsd);
      }

      case "hotel": {
        if (!sel?.vendorId) throw new VerifyUnavailableError("no-reference");
        const [vRaw, roomTypes] = await Promise.all([fetchVendor(sel.vendorId), fetchRoomTypes()]);
        // Re-check against the SAME rate validity the hotel was priced from
        const v = applyRateValidity(vRaw, sel._rateValidityId);
        const freshInventory = buildHotelInventoryFromVendor(v, roomTypes);
        // Packages-only hotels price off `_assignedPackages` frozen on the
        // selection with no separate vendor-side rate card to re-read, so
        // there's nothing meaningful to compare.
        if (!freshInventory) throw new VerifyUnavailableError("no-rate-card");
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
        throw new VerifyUnavailableError("no-reference");
    }
  } catch (e) {
    if (e instanceof VerifyUnavailableError) throw e;
    // Anything else is the pricing maths tripping over an unexpected record shape.
    throw new VerifyUnavailableError("calc-error", e instanceof Error ? e.message : undefined);
  }
}