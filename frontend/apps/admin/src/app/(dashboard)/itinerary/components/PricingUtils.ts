import type {
  ItineraryDay,
  PricingBreakdown,
  HotelPricingRow,
  TransportPricingRow,
  AirlinePricingRow,
  GuidePricingRow,
  PermitPricingRow,
  ActivityPricingRow,
  ActivitySupplierPricingRow,
} from "./types";
import { resolveTransportAgentNettUsd, resolvePermitAgentNettUsd, toUSD } from "./ResolvePricing";

export function normalizeTransportPricingType(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const key = raw.toLowerCase().replace(/[^a-z0-9]/g, "_");
  const MAP: Record<string, string> = {
    per_person:   "Per Person",
    perperson:    "Per Person",
    reservation:  "Reserved",
    reserved:     "Reserved",
    agent:        "Agent",
    agent_price:  "Agent",
    nett:         "Nett",
    net:          "Nett",
    fit:          "FIT",
    git:          "GIT",
    default:      "Standard",
    standard:     "Standard",
    fixed:        "Fixed",
    group:        "Group",
  };
  return MAP[key] ?? "Other";
}


export function resolveAgentMarkup(
  agentPricing: Array<{ agent: string; currency: string; markup: number }> | null | undefined,
  // Agent NAMES (not IDs) — agentPricing[].agent stores the name string, same as ResolvePricing.ts
  selectedAgentNames: string[],
): number | null {
  if (!agentPricing?.length || !selectedAgentNames.length) return null;
  for (const ap of agentPricing) {
    if (selectedAgentNames.includes(ap.agent)) return ap.markup;
  }
  return null;
}

// Hotels assigned to this partner group use a different room-cost
// calculation (see calcGroupARoomPrice below). Match is case-insensitive
// and ignores surrounding whitespace.
const PARTNER_GROUP_A_NAME = 'group a';

export function isPartnerGroupA(partnerGroupName?: string | null): boolean {
  return (partnerGroupName ?? '').trim().toLowerCase() === PARTNER_GROUP_A_NAME;
}

/**
 * Partner Group A room pricing:
 *   - 1 pax  -> 1 room  (single room price)
 *   - 2 pax  -> 1 room  (room of capacity 2)
 *   - 3 pax  -> 2 rooms (2 x room of capacity 2)
 *   - 4 pax  -> 2 rooms
 *   - 5 pax  -> 3 rooms
 *   - 6 pax  -> 3 rooms
 *   - 7 pax  -> 4 rooms
 *   ... i.e. roomsNeeded = ceil(groupSize / roomCapacity), minimum 1
 *
 * The total room cost (roomPrice * roomsNeeded) is then split across all
 * pax to get the per-person room price.
 *   e.g. roomPrice = 100, groupSize = 3, capacity = 2
 *        -> roomsNeeded = ceil(3 / 2) = 2
 *        -> total = 100 * 2 = 200
 *        -> perPerson = 200 / 3 = 66.667
 */
export function calcGroupARoomPrice(
  roomPrice: number,
  groupSize: number,
  roomCapacity: number,
): { totalRoomPrice: number; perPersonPrice: number; roomsNeeded: number } {
  const cap = Math.max(roomCapacity, 1);
  const pax = Math.max(groupSize, 1);
  const roomsNeeded = Math.max(1, Math.ceil(pax / cap));
  const totalRoomPrice = roomPrice * roomsNeeded;
  return { totalRoomPrice, perPersonPrice: totalRoomPrice / pax, roomsNeeded };
}

export function computePricingBreakdown(
  days: ItineraryDay[],
  groupSize: number,
  hasGitFit: boolean,
  hasAgent: boolean,
  // Agent NAMES (not IDs) — must be resolved from IDs by the caller before passing here.
  // agentPricing[].agent on each service stores the name string, so we match by name.
  selectedAgentNames?: string[] | null,
  // NPR→USD rate, needed to derive the transport agent "nett" the same way
  // the Service Detail → Agent tab does (see resolveTransportAgentNettUsd).
  // Falls back to 134 if not supplied.
  nprPerUsd?: number | null,
): PricingBreakdown {
  const hotels: HotelPricingRow[]     = [];
  const transports: TransportPricingRow[] = [];
  const airlines: AirlinePricingRow[] = [];
  const guides: GuidePricingRow[]     = [];
  const permits: PermitPricingRow[]   = [];
  const activities: ActivityPricingRow[] = [];
  const activitySuppliers: ActivitySupplierPricingRow[] = [];

  for (const day of days) {
    // ── Hotels ────────────────────────────────────────────────────────────────
    for (const hotel of day.hotelSelections ?? []) {
      const agentPricing = (hotel as any).agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      // Use matched agent markup when selectedAgentNames are provided; fall back to first entry
      const agentMarkupPct = resolveAgentMarkup(agentPricing, selectedAgentNames ?? [])
        ?? (hasAgent ? (agentPricing?.[0]?.markup ?? null) : null);

      // Pick the room to price:
      //   1. If a specific room index was manually selected, use that.
      //   2. Otherwise use _assignedRoomTypes (exact room names like "Single EP", "Double BB")
      //      to find the right room by capacity — this correctly handles hotels where multiple
      //      rooms share the same capacity (EP, BB, MAP, AP variants).
      //   3. Final fallback: capacity-only search on hotel.rooms.
      const selectedRoomIdx: number | null = (hotel as any)._selectedRoomIdx ?? null;
      let roomsToPrice: typeof hotel.rooms;
      if (selectedRoomIdx !== null) {
        roomsToPrice = [hotel.rooms[selectedRoomIdx]].filter(Boolean);
      } else {
        const allRooms: typeof hotel.rooms = hotel.rooms ?? [];
        const assignedRooms: Array<{ roomTypeName: string; capacity: number }> =
          (hotel as any)._assignedRoomTypes ?? (hotel as any)._assignedRooms ?? [];

        const targetCap = groupSize === 1 ? 1 : 2;
        // Try to find the exact assigned room name with the target capacity
        const assignedName = assignedRooms.find(r => r.capacity === targetCap)?.roomTypeName;
        const byName = assignedName ? allRooms.find((r: any) => r.roomTypeName === assignedName) : null;

        if (byName) {
          roomsToPrice = [byName];
        } else if (groupSize === 1) {
          // Single pax: prefer cap-1, fallback cap-2
          const picked =
            allRooms.find((r: any) => (r.capacity ?? 2) === 1) ??
            allRooms.find((r: any) => (r.capacity ?? 2) === 2) ??
            allRooms[0];
          roomsToPrice = picked ? [picked] : allRooms;
        } else {
          // Multiple pax: prefer cap-2, fallback smallest cap >= 2
          const picked =
            allRooms.find((r: any) => (r.capacity ?? 2) === 2) ??
            [...allRooms].sort((a: any, b: any) => (a.capacity ?? 2) - (b.capacity ?? 2)).find((r: any) => (r.capacity ?? 2) >= 2) ??
            allRooms[0];
          roomsToPrice = picked ? [picked] : allRooms;
        }
      }

      // Whether we have a matched agent with specific pricing for this hotel
      const hasAgentMatch = agentMarkupPct != null;

      // Meal cost from saved selections (legacy mealLines path)
      // When agent pricing is active, always use nettRate as the base (agent pricing
      // is independent of GIT/FIT tiers — it's a direct nett-based negotiated rate).
      const selMealIdxs: number[] = (hotel as any)._selectedMealIdxs ?? [];
      const mealLines: any[]      = (hotel as any).mealLines ?? [];
      const legacyMealTotal = mealLines.reduce((sum: number, m: any, mi: number) => {
        if (!m.mandatory && !selMealIdxs.includes(mi)) return sum;
        if (hasAgentMatch) return sum + m.nettRate;
        if (hasGitFit && groupSize > 6 && m.gitRate > 0) return sum + m.gitRate;
        if (hasGitFit && m.fitRate > 0) return sum + m.fitRate;
        return sum + m.nettRate;
      }, 0);

      // New: Meals & Extras tab selections from _vendorMealExtras / _selectedMealExtraIds.
      // Auto-included meals (matched by room name code e.g. BB, HB) are already in the
      // room price and must NOT be double-counted — only the newly selected extras add cost.
      const vendorMealExtras: any[] = (hotel as any)._vendorMealExtras ?? [];
      const selectedMealExtraIds: string[] = (hotel as any)._selectedMealExtraIds ?? [];
      const assignedRoomTypes: Array<{ roomTypeName: string }> =
        (hotel as any)._assignedRoomTypes ?? (hotel as any)._assignedRooms ?? [];

      // Detect auto-included meal codes from room names (BB, HB, FB, etc.)
      const MEAL_PLAN_CODES_LOCAL = [
        { keywords: ["BB", "B&B", "BED AND BREAKFAST", "BREAKFAST INCLUDED"], code: "BB" },
        { keywords: ["HB", "HALF BOARD", "HALF-BOARD"], code: "HB" },
        { keywords: ["FB", "FULL BOARD", "FULL-BOARD"], code: "FB" },
        { keywords: ["AI", "ALL INCLUSIVE", "ALL-INCLUSIVE"], code: "AI" },
        { keywords: ["BD", "MAP", "MODIFIED AMERICAN PLAN"], code: "BD" },
        { keywords: ["LI", "LUNCH INCLUDED", "WITH LUNCH"], code: "LI" },
        { keywords: ["DI", "DINNER INCLUDED", "WITH DINNER"], code: "DI" },
        { keywords: ["RO", "ROOM ONLY", "EP", "EUROPEAN PLAN"], code: "RO" },
      ];
      const autoCodes = Array.from(new Set(
        assignedRoomTypes.flatMap((r) => {
          const upper = r.roomTypeName.toUpperCase();
          return MEAL_PLAN_CODES_LOCAL
            .filter((plan) => plan.keywords.some((kw) => {
              if (kw.includes(" ") || kw.includes("-") || kw.includes("&")) return upper.includes(kw);
              const re = new RegExp(`(?<![A-Z])${kw}(?![A-Z])`, "i");
              return re.test(upper);
            }))
            .map((plan) => plan.code);
        })
      ));

      function isAutoIncluded(mealName: string): boolean {
        const upper = mealName.trim().toUpperCase();
        for (const code of autoCodes) {
          const plan = MEAL_PLAN_CODES_LOCAL.find((p) => p.code === code);
          if (!plan) continue;
          if (plan.keywords.some((kw) => kw === upper)) return true;
        }
        return false;
      }

      // mealExtraServices rates are stored in the vendor's own currency
      // (NPR or USD) — convert to USD, same as the vendor detail page does.
      const vendorCurrency: string = (hotel as any).vendorCurrency ?? (hotel as any).currency ?? "NPR";
      const extraMealTotal = vendorMealExtras
        .filter((m: any) => {
          const id = m.id ?? m.name;
          if (!selectedMealExtraIds.includes(id)) return false;
          // Skip auto-included meals — their cost is baked into the room rate
          if (isAutoIncluded(m.name)) return false;
          return true;
        })
        .reduce((sum: number, m: any) => {
          const raw =
            hasAgentMatch ? (m.nettRate ?? 0) :
            hasGitFit && groupSize > 6 && m.gitRate > 0 ? m.gitRate :
            hasGitFit && m.fitRate > 0 ? m.fitRate :
            (m.nettRate ?? 0);
          return sum + toUSD(raw, vendorCurrency, nprPerUsd);
        }, 0);

      const mealTotal = legacyMealTotal + extraMealTotal;

      // Package cost from saved selections
      // Same rule: agent pricing uses nett basis.
      const selPkgIdx: number | null      = (hotel as any)._selectedPkgIdx ?? null;
      const selPkgBasisIdx: number | null = (hotel as any)._selectedPkgBasisIdx ?? null;
      const pkgLines: any[]               = (hotel as any).packageLines ?? [];
      let pkgTotal = 0;
      if (selPkgIdx !== null && pkgLines[selPkgIdx]) {
        const pkg = pkgLines[selPkgIdx];
        const pricingRows: any[] = pkg.pricing ?? [];
        const row = selPkgBasisIdx !== null ? pricingRows[selPkgBasisIdx] : null;
        if (row) {
          if (hasAgentMatch) pkgTotal = row.nett;
          else if (hasGitFit && groupSize > 6 && row.git > 0) pkgTotal = row.git;
          else if (hasGitFit && row.fit > 0) pkgTotal = row.fit;
          else pkgTotal = row.nett;
        }
      }

      for (const room of roomsToPrice) {
        const cap = Math.max(room.capacity, 1);

        // Apply agent markup directly on nett — agent selling price is nett-based,
        // not derived from GIT/FIT. This is the "agent specific costing" path.
        let roomPrice: number;
        let pricingType: 'nett' | 'fit' | 'git' | 'agent' = 'nett';

        if (room.agentPriceOverride != null && hasAgentMatch) {
          // Explicit per-room override takes highest priority
          roomPrice   = room.agentPriceOverride;
          pricingType = 'agent';
        } else if (hasAgentMatch) {
          // Agent selling price = nett × (1 + markup%)
          roomPrice   = room.nettPayable * (1 + agentMarkupPct / 100);
          pricingType = 'agent';
        } else if (hasGitFit) {
          if (groupSize > 6 && room.gitPrice > 0) {
            roomPrice   = room.gitPrice;
            pricingType = 'git';
          } else if (room.fitPrice > 0) {
            roomPrice   = room.fitPrice;
            pricingType = 'fit';
          } else {
            roomPrice = room.nettPayable;
          }
        } else {
          roomPrice = room.nettPayable;
        }

        // Total = room + meals + package
        let totalRoomPrice = roomPrice + mealTotal + pkgTotal;
        let perPersonPrice = totalRoomPrice / cap;

        // Partner Group A hotels: room cost is based on how many rooms of
        // this capacity are actually needed for the group size, then split
        // across all pax. Meals/packages stay as-is (added once, not per room).
        const partnerGroupName = (hotel as any).partnerGroupName as string | null | undefined;
        if (isPartnerGroupA(partnerGroupName)) {
          const groupA = calcGroupARoomPrice(roomPrice, groupSize, cap);
          totalRoomPrice = groupA.totalRoomPrice + mealTotal + pkgTotal;
          perPersonPrice = totalRoomPrice / Math.max(groupSize, 1);
        }

        hotels.push({
          dayNumber:          day.dayNumber,
          vendorName:         hotel.vendorName,
          roomTypeName:       room.roomTypeName,
          capacity:           cap,
          nettPayable:        room.nettPayable,
          fitPrice:           room.fitPrice,
          gitPrice:           room.gitPrice,
          agentPriceOverride: room.agentPriceOverride ?? null,
          totalRoomPrice,
          perPersonPrice,
          pricingType,
          currency:           hotel.currency ?? 'USD',
          agentPricing:       (hotel as any).agentPricing   ?? null,
          mealLines:          (hotel as any).mealLines       ?? null,
          productLines:       (hotel as any).productLines    ?? null,
          packageLines:       (hotel as any).packageLines    ?? null,
          partnerGroupName:   partnerGroupName ?? null,
        });
      }
    }
    // ── Transport ──────────────────────────────────────────────────────────────
    for (const transport of day.transportSelections ?? []) {
      const cap = transport.capacity ?? null;
      const isReserved = transport.isReserved ?? false;

      // Resolve agent-specific markup for this transport vendor
      const transportAgentPricing = (transport as any).agentPricing as
        Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      const transportAgentMarkup = resolveAgentMarkup(transportAgentPricing, selectedAgentNames ?? []);

      // Pick the selected vehicle rate for base pricing
      const allRates: any[] = (transport as any).allVehicleRates ?? [];
      const selectedRate = allRates.find((r: any) => r.vehicleTypeId === (transport as any).vehicleTypeId)
        ?? allRates[0];

      // Base price: prefer vehicle rate's actual price (transport.totalPrice is saved as 0)
      const baseTotalPrice = selectedRate?.reservationTotalUsd ?? selectedRate?.totalUsd ?? transport.totalPrice ?? 0;

      // Effective total price: agent override on rate > agent nett-based markup > base price.
      // The agent markup is applied to the "nett" (baseRate × vehicleMarkup × km), the same
      // value the Service Detail → Agent tab uses — NOT to baseTotalPrice, which already has
      // the group/partner margin baked in. Applying markup to baseTotalPrice would double-count
      // that margin and produce a figure that doesn't match the Agent tab.
      let effectiveTotalPrice = baseTotalPrice;
      if (transportAgentMarkup != null) {
        if (selectedRate?.agentTotalUsd != null) {
          effectiveTotalPrice = Number(selectedRate.agentTotalUsd);
        } else {
          const nett = resolveTransportAgentNettUsd(selectedRate, nprPerUsd ?? 134);
          effectiveTotalPrice = nett > 0
            ? Math.ceil(nett * (1 + transportAgentMarkup / 100))
            : baseTotalPrice * (1 + transportAgentMarkup / 100);
        }
      }

      // Reserved vehicles: price is fixed regardless of pax
      const perPersonPrice = isReserved
        ? null
        : cap && cap > 0
        ? effectiveTotalPrice / cap
        : null;

      transports.push({
        dayNumber: day.dayNumber,
        vendorName: transport.vendorName,
        vehicleType: transport.vehicleTypeName ?? "Vehicle",
        capacity: cap,
        isReserved,
        totalPrice: effectiveTotalPrice,
        perPersonPrice,
        currency: transport.currency ?? 'USD',
        allVehicleRates: allRates.map((r: any) => ({
          vehicleTypeId: r.vehicleTypeId,
          vehicleTypeName: r.vehicleTypeName,
          totalUsd: r.totalUsd ?? 0,
          pricingType: normalizeTransportPricingType(r.pricingType),
        })),
        selectedVehicleTypeId: (transport as any).vehicleTypeId ?? undefined,
      });
    }

    // ── Airlines ───────────────────────────────────────────────────────────────
    for (const airline of day.airlineSelections ?? []) {
      // When agent-specific pricing is available, agentPrice IS the selling price —
      // use it directly instead of the standard sellingPrice.
      const agentPricingArr = (airline as any).agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      const airlineAgentMarkup = resolveAgentMarkup(agentPricingArr, selectedAgentNames ?? []);
      const effectiveSellingPrice =
        airlineAgentMarkup != null && airline.agentPrice != null
          ? airline.agentPrice
          : airline.sellingPrice;

      airlines.push({
        dayNumber: day.dayNumber,
        vendorName: airline.vendorName,
        sectorName: airline.sectorName ?? "—",
        sellingPrice: effectiveSellingPrice,
        agentPrice: airlineAgentMarkup != null ? (airline.agentPrice ?? null) : (hasAgent ? (airline.agentPrice ?? null) : null),
        currency: airline.currency ?? 'NPR',
      });
    }

    // ── Guides ─────────────────────────────────────────────────────────────────
    for (const guide of day.guideSelections ?? []) {
      const pax = Math.max(groupSize, 1);
      // Agent-specific guide pricing: if the guide selection carries an agentPrice,
      // use that as the totalPrice when an agent is matched.
      const agentPricingArr = (guide as any).agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      const guideAgentMarkup = resolveAgentMarkup(agentPricingArr, selectedAgentNames ?? []);
      const effectiveTotalPrice =
        guideAgentMarkup != null && (guide as any).agentPrice != null
          ? (guide as any).agentPrice
          : guide.totalPrice;

      guides.push({
        dayNumber: day.dayNumber,
        serviceName: guide.serviceName,
        roleName: guide.roleName ?? null,
        paymentPerDay: guide.paymentPerDay,
        totalPrice: effectiveTotalPrice,
        perPersonPrice: effectiveTotalPrice / pax,
        currency: guide.currency ?? 'USD',
      });
    }

    // ── Permits ────────────────────────────────────────────────────────────────
    for (const permit of day.permitSelections ?? []) {
      // Agent-specific permit pricing: nett = base price converted to USD FIRST
      // (honoring the rate's isUsd flag), THEN agent markup applied — matching
      // the Service Detail → Agent tab's formula exactly (see
      // resolvePermitAgentNettUsd). Do not apply markup before conversion —
      // that rounds differently and drifts from what the Agent tab shows.
      const agentPricingArr = (permit as any).agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      const permitAgentMarkup = resolveAgentMarkup(agentPricingArr, selectedAgentNames ?? []);
      const permitRate = ((permit as any).permitRates ?? [])[0];

      let effectiveTotalUsd = permit.totalUsd;
      if (permitAgentMarkup != null && permitRate) {
        const nett = resolvePermitAgentNettUsd(Number(permitRate.basePrice ?? 0), !!permitRate.isUsd, nprPerUsd);
        if (nett > 0) effectiveTotalUsd = Math.ceil(nett * (1 + permitAgentMarkup / 100));
      }

      permits.push({
        dayNumber: day.dayNumber,
        serviceName: permit.serviceName,
        permitName: permit.permitName ?? null,
        totalNpr: permit.totalNpr,
        totalUsd: effectiveTotalUsd,
        currency: 'USD',
      });
    }

    // ── Activities ─────────────────────────────────────────────────────────────
    for (const activity of day.activitySelections ?? []) {
      // Agent-specific activity pricing: use agentPrice as sellingPrice when matched.
      const agentPricingArr = (activity as any).agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      const activityAgentMarkup = resolveAgentMarkup(agentPricingArr, selectedAgentNames ?? []);
      const effectiveSellingPrice =
        activityAgentMarkup != null && activity.agentPrice != null
          ? activity.agentPrice
          : (activity.sellingPrice ?? null);

      activities.push({
        dayNumber: day.dayNumber,
        activityName: activity.activityName,
        sellingPrice: effectiveSellingPrice,
        agentPrice: activityAgentMarkup != null ? (activity.agentPrice ?? null) : (hasAgent ? (activity.agentPrice ?? null) : null),
        currency: activity.currency ?? 'NPR',
      });
    }

    // ── Activity Suppliers ─────────────────────────────────────────────────────
    for (const sup of day.activitySupplierSelections ?? []) {
      const agentPricingArr = (sup as any).agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      const supAgentMarkup = resolveAgentMarkup(agentPricingArr, selectedAgentNames ?? []);
      const effectiveTotalUsd =
        supAgentMarkup != null && (sup as any).agentPrice != null
          ? (sup as any).agentPrice
          : sup.totalUsd;

      activitySuppliers.push({
        dayNumber: day.dayNumber,
        vendorName: sup.vendorName,
        activityName: sup.activityName ?? null,
        totalUsd: effectiveTotalUsd,
        agentPrice: supAgentMarkup != null ? (sup as any).agentPrice ?? null : (hasAgent ? (sup as any).agentPrice ?? null : null),
        currency: 'USD',
      });
    }
  }

  return { hotels, transports, airlines, guides, permits, activities, activitySuppliers };
}

export function fmtCurrency(amount: number, currency = 'NPR'): string {
  if (currency === 'USD') {
    return `$${amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${currency} ${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}