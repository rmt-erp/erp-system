// ─────────────────────────────────────────────────────────────────────────────
// PricingBreakdown
//
// Produces the plain-English lines shown in the Pricing Sheet's hover
// tooltips — for every cost cell, explains WHICH price basis was pulled
// (Agent vs Selling), WHICH vehicle/room/rate-tier was selected, and WHAT
// the total was divided by to reach the per-pax figure shown.
//
// Deliberately reuses the exact exported helpers ResolvePricing.ts's own
// costPerPax() family calls internally (pickVehiclesForPax, resolveRoomUsdPrice,
// resolveExtraMealCostPerPerson, packageCostPerPax, permitCostPerPax,
// activitySupplierCostPerPax, lookupGuidePaxRate, isPorterSelection, etc.)
// rather than re-deriving the numbers independently — so the tooltip text
// can never show a different figure than the cell itself. Where a value is
// simple enough to restate directly (e.g. ceil(nett × (1+markup%))), the
// same formula/rounding is applied here as in ResolvePricing.ts.
// ─────────────────────────────────────────────────────────────────────────────

import {
  SelectionPricing,
  GitFitType,
  VehicleRate,
  RoomPriceLine,
  GuidePaxRate,
  PackageBasisLite,
  pickVehiclesForPax,
  getLocalManualTransport,
  localManualTransportCost,
  resolveTransportAgentNettUsd,
  resolveRoomUsdPrice,
  resolveExtraMealCostPerPerson,
  packageCostPerPax,
  packageRoomCharge,
  isPackageRoomPriced,
  isPricedHotelPackage,
  isExtraBed,
  findHotelRoomLine,
  permitCostPerPax,
  activitySupplierCostPerPax,
  isPorterSelection,
  hotelCostParts,
  type HotelCostPart,
} from "./ResolvePricing";
import { fmtUSD } from "./PricingSheet";
import {
  isPartnerInboundSelection,
  getBasePriceForPax,
  getEffectiveMarginPct,
  getPriceWithMargin,
  getPriceOverrideForPax,
} from "../plan/[id]/components/PartnerInbound";
import { resolveAgentMarkup } from "./PricingUtils";

/**
 * Builds the tooltip lines for one pricing-sheet cell.
 *
 * Mirrors the exact call signature `costPerPax()` is invoked with at each
 * call site in PricingSheet.tsx's buildPricing() — same args, same order —
 * so callers can literally copy their `costPerPax(...)` line and swap the
 * function name to get the matching explanation.
 */
export function buildCostBreakdown(
  pricing: SelectionPricing,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
  tourLeaderCount?: number | null,
  packageBases?: PackageBasisLite[] | null,
): string[] {
  if (pax <= 0) return ["No pax in this column — nothing to price."];

  switch (pricing.type) {
    case "transport":
      return breakdownTransport(pricing, sel, pax, selectedAgentNames, tourLeaderCount ?? 0);
    case "hotel":
      return breakdownHotel(pricing, sel, pax, gitFitType, selectedAgentNames, packageBases);
    case "airline":
      return breakdownAirline(pricing, pax);
    case "guide":
      return breakdownGuide(pricing, sel, pax, selectedAgentNames);
    case "permit":
      return breakdownPermit(pricing, selectedAgentNames);
    case "activity":
      return [`Flat activity selling price: ${fmtUSD(pricing.pricePerPerson)} per person (same for every pax column).`];
    case "activitySupplier":
      if (isPartnerInboundSelection(sel)) {
        const manual = getPriceOverrideForPax(sel, pax);
        if (manual !== null) {
          return [`Manually set to ${fmtUSD(manual)} per person for ${pax} pax (Super Admin) — replaces the entered price + margin for this column.`];
        }
        const base = getBasePriceForPax(sel, pax);
        const margin = getEffectiveMarginPct(sel);
        return base > 0
          ? [`Partner Inbound price for ${pax} pax: ${fmtUSD(base)} + ${margin}% margin = ${fmtUSD(getPriceWithMargin(sel, pax))} per person.`]
          : [`Partner Inbound: no price entered for ${pax} pax — enter it on the day item.`];
      }
      return breakdownActivitySupplier(pricing, sel, selectedAgentNames);
    default:
      return [];
  }
}

function priceBasisLabel(selectedAgentNames?: string[] | null, matched?: boolean): string {
  return selectedAgentNames?.length && matched ? "Agent Price" : "Selling Price";
}

// ── Transport ────────────────────────────────────────────────────────────

/** NPR amount, grouped, no currency prefix — used in manual local-transport workings. */
function fmtNprPlain(n: number): string {
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function breakdownTransport(
  pricing: Extract<SelectionPricing, { type: "transport" }>,
  sel: any,
  pax: number,
  selectedAgentNames: string[] | null | undefined,
  tourLeaderCount: number,
): string[] {
  const vehicleSelectionPax = pax + Math.max(0, tourLeaderCount || 0);
  const allRates: VehicleRate[] = pricing.allRates ?? [];

  // Local Transport group: manual NPR rate (+ markup) typed in the Day
  // Accordion takes priority over the stored rate (see getLocalManualTransport).
  if (pricing.partnerType === "LOCAL_VEHICLE") {
    const manual = getLocalManualTransport(sel, pricing.nprPerUsd ?? sel?._nprPerUsd);
    if (manual) {
      const c = localManualTransportCost(manual, pax, tourLeaderCount);
      if (manual.isLegacyUsd) {
        return [
          `Local Transport — manual price entered on the itinerary: ${fmtUSD(manual.price)} per vehicle, vehicle carries ${manual.cap} pax.`,
          c.vehicles > 1
            ? `${c.seats} seat(s) needed → ${c.vehicles} vehicles × ${fmtUSD(manual.price)} = ${fmtUSD(c.total)}, ÷ ${pax} pax.`
            : `${c.seats} seat(s) fit in 1 vehicle: ${fmtUSD(c.total)} ÷ ${pax} pax.`,
          `= ${fmtUSD(c.perPax)} per person`,
        ];
      }
      const npr = manual.nprRate ?? 0;
      const withMarkupNpr = npr * (1 + manual.markupPct / 100);
      const conv = `NPR ${fmtNprPlain(withMarkupNpr)} ÷ ${manual.nprPerUsd} NPR/USD`;
      if (manual.kind === "per_person") {
        return [
          `Local Transport — manual per-person rate: NPR ${fmtNprPlain(npr)} per person + ${manual.markupPct}% markup = NPR ${fmtNprPlain(withMarkupNpr)}.`,
          `${conv} = ${fmtUSD(manual.price)} per person (charged per head — not divided by pax).`,
          `= ${fmtUSD(c.perPax)} per person`,
        ];
      }
      return [
        `Local Transport — manual per-vehicle rate: NPR ${fmtNprPlain(npr)} per vehicle + ${manual.markupPct}% markup = NPR ${fmtNprPlain(withMarkupNpr)}; vehicle carries ${manual.cap} pax.`,
        `${conv} = ${fmtUSD(manual.price)} per vehicle.`,
        c.vehicles > 1
          ? `${c.seats} seat(s) needed → ${c.vehicles} vehicles × ${fmtUSD(manual.price)} = ${fmtUSD(c.total)}, ÷ ${pax} pax.`
          : `${c.seats} seat(s) fit in 1 vehicle: ${fmtUSD(c.total)} ÷ ${pax} pax.`,
        `= ${fmtUSD(c.perPax)} per person`,
      ];
    }
  }

  const overrideIds: string[] | null =
    Array.isArray(sel?._selectedVehicleTypeIds) && sel._selectedVehicleTypeIds.length > 0
      ? sel._selectedVehicleTypeIds
      : null;
  const overriddenRates = overrideIds ? allRates.filter((r) => overrideIds.includes(r.vehicleTypeId)) : null;
  const rates: VehicleRate[] = overriddenRates && overriddenRates.length > 0 ? overriddenRates : allRates;
  const ratesWithCap = rates.filter((r) => r._inventoryCap != null && r._inventoryCap > 0);

  const tlNote = tourLeaderCount > 0
    ? [`Vehicle sized for ${pax} pax + ${tourLeaderCount} tour leader(s) = ${vehicleSelectionPax} seat(s), but the cost below is still split across the ${pax} paying pax only.`]
    : [];

  // ── No capacity data → single-vehicle / local-vehicle fallback ─────────
  if (ratesWithCap.length === 0) {
    const lines: string[] = [];
    const agentMarkupPct = resolveAgentMarkup(sel.agentPricing, selectedAgentNames ?? []);
    const usingAgent = selectedAgentNames?.length && (pricing.agentPricePerVehicle != null || agentMarkupPct != null);
    const qty = sel._vehicleQty ?? 1;

    if (pricing.partnerType === "LOCAL_VEHICLE") {
      const mode = pricing.localPricingMode ?? "per_person";
      lines.push(`Local Transport vehicle — ${priceBasisLabel(selectedAgentNames, !!usingAgent)} pulled.`);
      if (mode === "per_person") {
        lines.push(`Per-person rate ${fmtUSD(pricing.pricePerVehicle)} × qty ${qty} = ${fmtUSD(pricing.pricePerVehicle * qty)} (already per-head, not divided by pax again).`);
      } else {
        lines.push(`Per-reservation rate ${fmtUSD(pricing.pricePerVehicle)} × qty ${qty} = ${fmtUSD(pricing.pricePerVehicle * qty)}, ÷ ${pax} pax.`);
      }
      return [...tlNote, ...lines];
    }

    lines.push(`Vehicle price basis: ${priceBasisLabel(selectedAgentNames, !!usingAgent)}${pricing.pricePerVehicle ? ` (${fmtUSD(pricing.pricePerVehicle)}/vehicle)` : ""}.`);
    if (!pricing.vehicleCap || pricing.isReserved) {
      lines.push(`Reserved / uncapped vehicle: (price × qty ${qty}) ÷ ${pax} pax.`);
    } else {
      const needed = Math.ceil(vehicleSelectionPax / pricing.vehicleCap);
      lines.push(`Vehicle capacity ${pricing.vehicleCap} → ${needed} vehicle(s) needed for ${vehicleSelectionPax} seat(s), × qty ${qty}, ÷ ${pax} paying pax.`);
    }
    return [...tlNote, ...lines];
  }

  // ── Multi-rate auto-fit path (the normal case) ──────────────────────────
  const sorted = [...ratesWithCap].sort((a, b) => (a._inventoryCap ?? 0) - (b._inventoryCap ?? 0));
  const agentMarkupPct = resolveAgentMarkup(sel.agentPricing, selectedAgentNames ?? []);
  const nprPerUsd = pricing.nprPerUsd ?? sel._nprPerUsd ?? 134;

  const picked = pickVehiclesForPax(sorted, vehicleSelectionPax);

  const lines: string[] = [...tlNote];
  let totalCost = 0;
  const vehicleLines: string[] = [];

  for (const r of picked) {
    const base = r.reservationTotalUsd ?? r.totalUsd ?? 0;
    let price = base;
    let basis = "Selling Price";
    if (selectedAgentNames?.length && r.agentTotalUsd != null) {
      price = Number(r.agentTotalUsd);
      basis = "Agent Price (vendor-set)";
    } else if (selectedAgentNames?.length && agentMarkupPct != null) {
      const nett = resolveTransportAgentNettUsd(r, nprPerUsd);
      price = nett > 0 ? Math.ceil(nett * (1 + agentMarkupPct / 100)) : base * (1 + agentMarkupPct / 100);
      basis = `Agent Price (nett ${fmtUSD(nett)} × 1+${agentMarkupPct}% markup)`;
    }
    totalCost += price;
    vehicleLines.push(`${r.vehicleTypeName} (cap ${r._inventoryCap}) — ${basis}: ${fmtUSD(price)}`);
  }

  lines.push(
    picked.length > 1
      ? `${vehicleSelectionPax} seat(s) needed → ${picked.length} vehicles combined:`
      : `Smallest vehicle that fits ${vehicleSelectionPax} seat(s) picked:`,
  );
  lines.push(...vehicleLines.map((l) => `  ${l}`));
  lines.push(`Total ${fmtUSD(totalCost)} ÷ ${pax} paying pax = ${fmtUSD(pax > 0 ? totalCost / pax : 0)}`);
  return lines;
}

// ── Hotel ────────────────────────────────────────────────────────────────

function breakdownHotel(
  pricing: Extract<SelectionPricing, { type: "hotel" }>,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  selectedAgentNames: string[] | null | undefined,
  packageBases?: PackageBasisLite[] | null,
): string[] {
  const isGit = gitFitType === "git";
  const isFit = gitFitType === "fit";
  const nprRate: number = pricing.nprPerUsd ?? sel._nprPerUsd ?? 134;

  const agentMarkupPct = resolveAgentMarkup(sel.agentPricing, selectedAgentNames ?? []);
  const basisLabel = priceBasisLabel(selectedAgentNames, agentMarkupPct != null);

  const vendorCurrency: string = (pricing as any).vendorCurrency ?? sel.vendorCurrency ?? "NPR";
  const isVendorNPR = vendorCurrency.toUpperCase() !== "USD";

  const assignedRooms: Array<{ roomTypeName: string; capacity: number }> =
    sel._assignedRoomTypes ?? sel._assignedRooms ?? [];

  const extraMealCostPerPerson = resolveExtraMealCostPerPerson(
    sel, assignedRooms, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct,
  );
  const mealLine = extraMealCostPerPerson > 0
    ? [`+ Meals/extras (non-auto-included, per person): ${fmtUSD(extraMealCostPerPerson)}`]
    : [];

  // ── Package pricing path ────────────────────────────────────────────
  const assignedPackages: any[] = sel._assignedPackages ?? [];
  const hasAssignedPackages = assignedPackages.some(isPricedHotelPackage);
  const hasPackageRoom = assignedPackages.some(isPackageRoomPriced);
  const hasRoomPrices = Object.keys(pricing.roomPrices).length > 0;

  // Package only: the hotel has no room rates, no room is selected alongside the package, or the
  // package itself bundles the room (priced from that room, never charged as a second room).
  if (hasAssignedPackages && (hasPackageRoom || !hasRoomPrices || assignedRooms.length === 0)) {
    const pkgTotal = packageCostPerPax(sel, pax, isGit, isFit, nprRate, agentMarkupPct, packageBases ?? null);
    const pkgNames = assignedPackages.map((p: any) => p.packageName).filter(Boolean).join(", ");
    // Packages with an included room: show the room working instead of the per-person row text.
    const roomPkgLines: string[] = [];
    for (const pkg of assignedPackages) {
      const c = packageRoomCharge(sel, pkg, pax, isGit, isFit, nprRate, agentMarkupPct);
      if (!c) continue;
      roomPkgLines.push(
        `Package "${pkg.packageName}" includes room "${c.roomLabel}" (cap ${c.capacity}) — ${basisLabel}. Per-person package rates are not used.`,
        agentMarkupPct != null
          ? `Agent nett ${fmtUSD(pkg.assignedRoom?.nett ?? 0)} × 1+${agentMarkupPct}% markup = ${fmtUSD(c.nightlyUsd)} per room per night`
          : `${isGit ? "GIT" : isFit ? "FIT" : "Nett"} rate for this room: ${fmtUSD(c.nightlyUsd)} per room per night`,
        `${fmtUSD(c.nightlyUsd)} × ${c.nights} night${c.nights !== 1 ? "s" : ""} = ${fmtUSD(c.roomTotalUsd)} per room`,
        pax === 1
          ? `1 pax takes the whole room → ${fmtUSD(c.perPersonUsd)} (not divided).`
          : c.groupA
          ? `Partner Group A: ${c.roomsNeeded} room(s) for ${pax} pax → ${fmtUSD(c.roomTotalUsd)} × ${c.roomsNeeded} ÷ ${pax} = ${fmtUSD(c.perPersonUsd)}`
          : `Per-person share: ${fmtUSD(c.roomTotalUsd)} ÷ ${c.divisor} = ${fmtUSD(c.perPersonUsd)}`,
      );
    }
    if (roomPkgLines.length > 0 && assignedPackages.every((p: any) => !isPricedHotelPackage(p) || isPackageRoomPriced(p))) {
      return [
        ...roomPkgLines,
        ...mealLine,
        `= ${fmtUSD(pkgTotal + extraMealCostPerPerson)} for this column.`,
      ];
    }
    return [
      `Package pricing (${pkgNames || "assigned package"}) — ${basisLabel}.`,
      agentMarkupPct != null
        ? "Agent nett rate used for the matching pax row, no GIT/FIT tier applied."
        : `${isGit ? "GIT" : isFit ? "FIT" : "Nett"} tier used for the row matching ${pax} pax.`,
      `Package total per person: ${fmtUSD(pkgTotal)}`,
      ...mealLine,
      `= ${fmtUSD(pkgTotal + extraMealCostPerPerson)} for this column.`,
    ];
  }

  // Room AND package both selected: each is charged, so show the working for both.
  if (hasAssignedPackages) {
    const noMeals = { ...sel, _selectedMealExtraIds: [] as string[] };
    const roomLines = breakdownHotel(pricing, { ...noMeals, _assignedPackages: [] }, pax, gitFitType, selectedAgentNames, packageBases);
    const packageLines = breakdownHotel(
      pricing, { ...noMeals, _assignedRoomTypes: [], _assignedRooms: [] }, pax, gitFitType, selectedAgentNames, packageBases,
    );
    const combined = hotelCostParts(pricing, sel, pax, gitFitType, selectedAgentNames, packageBases)
      .reduce((sum, part) => sum + part.cost, 0);
    return [
      "Room and package are both selected — both are charged, each on its own row.",
      ...roomLines,
      ...packageLines,
      ...mealLine,
      `= ${fmtUSD(combined)} for this column.`,
    ];
  }

  const allLines = Object.values(pricing.roomPrices) as RoomPriceLine[];
  const lines = allLines.filter((r) => !isExtraBed(r.roomTypeName));
  const effectiveLines = lines.length ? lines : allLines;

  if (!effectiveLines.length) {
    return [
      "No room-price data configured for this hotel — charging meals/extras only.",
      ...mealLine,
      `= ${fmtUSD(extraMealCostPerPerson)} for this column.`,
    ];
  }

  function findLineForCap(targetCap: number): RoomPriceLine {
    // Same lookup the price itself uses (selected room → same meal plan → capacity-only),
    // so the "Room pulled" text always matches the amount charged.
    return findHotelRoomLine(pricing.roomPrices, effectiveLines, assignedRooms, targetCap);
  }

  if (assignedRooms.length === 0 && !hasAssignedPackages) {
    return [
      "Rooms deliberately deselected on this hotel — charging meals/extras only.",
      ...mealLine,
      `= ${fmtUSD(extraMealCostPerPerson)} for this column.`,
    ];
  }

  if (pax === 1) {
    const singleLine = findLineForCap(1) ?? findLineForCap(2) ?? lines[0];
    const roomPrice = resolveRoomUsdPrice(singleLine, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct);
    return [
      `Room pulled: "${singleLine.roomTypeName}" (single occupancy, cap ${singleLine.capacity}) — ${basisLabel}.`,
      agentMarkupPct != null
        ? `Agent nett ${fmtUSD(singleLine.nett)} × 1+${agentMarkupPct}% markup = ${fmtUSD(roomPrice)}`
        : `${isGit ? "GIT" : isFit ? "FIT" : "Nett"} rate for this room: ${fmtUSD(roomPrice)}`,
      ...mealLine,
      `= ${fmtUSD(roomPrice + extraMealCostPerPerson)} for this column (not divided — one pax, one room).`,
    ];
  }

  const doubleLine = findLineForCap(2);
  const doubleRoomPrice = resolveRoomUsdPrice(doubleLine, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct);
  const rateLine = agentMarkupPct != null
    ? `Agent nett ${fmtUSD(doubleLine.nett)} × 1+${agentMarkupPct}% markup = ${fmtUSD(doubleRoomPrice)} per room`
    : `${isGit ? "GIT" : isFit ? "FIT" : "Nett"} rate for this room: ${fmtUSD(doubleRoomPrice)} per room`;

  const partnerGroupName: string | null | undefined = sel.partnerGroupName;
  if ((partnerGroupName ?? "").trim().toLowerCase() === "group a") {
    const cap = Math.max(doubleLine?.capacity ?? 2, 1);
    const roomsNeeded = Math.max(1, Math.ceil(pax / cap));
    const perPax = (doubleRoomPrice * roomsNeeded) / pax;
    return [
      `Room pulled: "${doubleLine.roomTypeName}" (cap ${cap}) — ${basisLabel}. Partner Group A: rooms scale with group size.`,
      rateLine,
      `${roomsNeeded} room(s) needed for ${pax} pax → ${fmtUSD(doubleRoomPrice)} × ${roomsNeeded} = ${fmtUSD(doubleRoomPrice * roomsNeeded)}, ÷ ${pax} pax = ${fmtUSD(perPax)}`,
      ...mealLine,
      `= ${fmtUSD(perPax + extraMealCostPerPerson)} for this column.`,
    ];
  }

  return [
    `Room pulled: "${doubleLine.roomTypeName}" (double occupancy, cap ${doubleLine.capacity}) — ${basisLabel}.`,
    rateLine,
    `Per-person share: ${fmtUSD(doubleRoomPrice)} ÷ 2 = ${fmtUSD(doubleRoomPrice / 2)} (flat regardless of total pax beyond 2)`,
    ...mealLine,
    `= ${fmtUSD(doubleRoomPrice / 2 + extraMealCostPerPerson)} for this column.`,
  ];
}

/**
 * Tooltip lines for ONE separately-shown hotel row (room / package / meal) —
 * see hotelCostParts() in ResolvePricing.ts. The room and package rows reuse
 * breakdownHotel() on a copy of the selection with the meals/extras removed
 * (and, for a package row, only that one package), so the working shown is
 * exactly that row's own figure instead of the combined hotel total.
 */
export function buildHotelPartBreakdown(
  pricing: Extract<SelectionPricing, { type: "hotel" }>,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  selectedAgentNames: string[] | null | undefined,
  part: HotelCostPart,
  packageBases?: PackageBasisLite[] | null,
): string[] {
  if (pax <= 0) return ["No pax in this column — nothing to price."];

  if (part.kind === "meal") {
    const agentMarkupPct = resolveAgentMarkup(sel.agentPricing, selectedAgentNames ?? []);
    const basisLabel = priceBasisLabel(selectedAgentNames, agentMarkupPct != null);
    const vendorCurrency: string = (pricing as any).vendorCurrency ?? sel.vendorCurrency ?? "NPR";
    const isVendorNPR = vendorCurrency.toUpperCase() !== "USD";
    const nprRate: number = pricing.nprPerUsd ?? sel._nprPerUsd ?? 134;
    return [
      `Meal / extra "${part.label}" — ${basisLabel} rate${isVendorNPR ? ` (vendor rate in NPR ÷ ${nprRate})` : ""}.`,
      `= ${fmtUSD(part.cost)} per person (same for every pax column, not divided by pax).`,
    ];
  }

  const withoutMeals = { ...sel, _selectedMealExtraIds: [] as string[] };
  if (part.kind === "package") {
    const idx = Number(part.key.split(":")[1]);
    const pkg = (sel._assignedPackages ?? [])[idx];
    // This row is the package alone — take the selected room(s) out so only the package is explained.
    return breakdownHotel(
      pricing,
      pkg
        ? { ...withoutMeals, _assignedPackages: [pkg], _assignedRoomTypes: [], _assignedRooms: [] }
        : withoutMeals,
      pax, gitFitType, selectedAgentNames, packageBases,
    );
  }
  // The room row is the room alone — take the packages out so only the room is explained.
  return breakdownHotel(pricing, { ...withoutMeals, _assignedPackages: [] }, pax, gitFitType, selectedAgentNames, packageBases);
}

// ── Airline ──────────────────────────────────────────────────────────────

function breakdownAirline(
  pricing: Extract<SelectionPricing, { type: "airline" }>,
  pax: number,
): string[] {
  if (pricing.airlineType === "foreigner") {
    return [
      `Foreigner sector fare: ${fmtUSD(pricing.pricePerPerson)} per person`,
      `Charged per person, not split across pax → ${fmtUSD(pricing.pricePerPerson)} for this column`,
    ];
  }
  if (pricing.airlineType === "international" || pricing.airlineType === "charter") {
    const margin = pricing.marginPerPerson ?? 0;
    const base = pricing.basePricePerPerson ?? pricing.pricePerPerson;
    const fareLabel = pricing.airlineType === "charter" ? "Charter fare" : "International fare";
    return [
      pricing.isManualPrice
        ? `${fareLabel} — manually entered: ${fmtUSD(base)} per person`
        : `${fareLabel} — indicative service price (not yet confirmed): ${fmtUSD(base)} per person`,
      ...(margin > 0 ? [`+ margin: ${fmtUSD(margin)} per person → total ${fmtUSD(pricing.pricePerPerson)} per person`] : []),
      `Charged per person, not split across pax → ${fmtUSD(pricing.pricePerPerson)} for this column`,
    ];
  }
  return [
    `Domestic fare total: ${fmtUSD(pricing.pricePerPerson)}`,
    `÷ ${pax} pax = ${fmtUSD(pax > 0 ? pricing.pricePerPerson / pax : 0)}`,
  ];
}

// ── Guide / Porter ───────────────────────────────────────────────────────

function breakdownGuide(
  pricing: Extract<SelectionPricing, { type: "guide" }>,
  sel: any,
  pax: number,
  selectedAgentNames: string[] | null | undefined,
): string[] {
  let paxRates: GuidePaxRate[] = pricing.paxRates ?? [];
  let pricePerGuide = pricing.pricePerGuide;
  let usedAgentTable: string | null = null;

  if (selectedAgentNames?.length) {
    for (const name of selectedAgentNames) {
      const agentRates = pricing.agentPaxRates?.[name];
      const agentFlat = pricing.agentPricePerGuide?.[name];
      if ((agentRates && agentRates.length > 0) || agentFlat != null) {
        if (agentRates && agentRates.length > 0) paxRates = agentRates;
        if (agentFlat != null) pricePerGuide = agentFlat;
        usedAgentTable = name;
        break;
      }
    }
  }

  const isPorter = isPorterSelection(sel);
  const roleWord = isPorter ? "Porter" : "Guide";
  const basisLine = usedAgentTable
    ? `Agent Price — using ${usedAgentTable}'s own pax-rate table.`
    : "Selling Price — standard pax-rate table.";

  if (paxRates.length > 0) {
    const sorted = [...paxRates].sort((a, b) => a.pax - b.pax);
    const exact = sorted.find((r) => r.pax === pax);
    if (exact) {
      return [basisLine, `Exact match: ${exact.pax}-pax row = ${fmtUSD(exact.totalUsd)} (already the total for this column, not divided further).`];
    }
    const covering = sorted.find((r) => r.pax >= pax);
    if (covering) {
      return [
        basisLine,
        `No exact ${pax}-pax row — used the next-largest covering row: ${covering.pax}-pax = ${fmtUSD(covering.totalUsd)}.`,
      ];
    }
    const maxRow = sorted[sorted.length - 1];
    if (isPorter) {
      const baseRow = sorted[0];
      const portersNeeded = Math.ceil(pax / maxRow.pax);
      const totalCost = portersNeeded * baseRow.totalUsd;
      return [
        basisLine,
        `Overflow (${pax} pax exceeds max table row of ${maxRow.pax}): ${portersNeeded} porter(s) needed, using the base (${baseRow.pax}-pax) rate ${fmtUSD(baseRow.totalUsd)} each.`,
        `${portersNeeded} × ${fmtUSD(baseRow.totalUsd)} = ${fmtUSD(totalCost)}, ÷ ${pax} pax = ${fmtUSD(Math.round((totalCost / pax) * 100) / 100)}`,
      ];
    }
    const guidesNeeded = Math.ceil(pax / maxRow.pax);
    const totalCost = guidesNeeded * maxRow.totalUsd;
    return [
      basisLine,
      `Overflow (${pax} pax exceeds max table row of ${maxRow.pax} pax): ${guidesNeeded} guide(s) needed at the ${maxRow.pax}-pax rate ${fmtUSD(maxRow.totalUsd)} each.`,
      `${guidesNeeded} × ${fmtUSD(maxRow.totalUsd)} = ${fmtUSD(totalCost)}, ÷ ${pax} pax = ${fmtUSD(Math.round((totalCost / pax) * 100) / 100)}`,
    ];
  }

  const guideRole = sel._guideRole ?? null;
  const maxCap: number | null = (pricing as any).maxCapacity ?? guideRole?.maxCapacity ?? null;
  const qty = sel._guideQty ?? 1;
  if (!maxCap) {
    return [
      `${basisLine} No pax-rate table — flat rate ${fmtUSD(pricePerGuide)} per ${roleWord.toLowerCase()}.`,
      `${fmtUSD(pricePerGuide)} × qty ${qty} = ${fmtUSD(pricePerGuide * qty)}, ÷ ${pax} pax = ${fmtUSD((pricePerGuide * qty) / pax)}`,
    ];
  }
  const guidesNeeded = Math.ceil(pax / maxCap);
  return [
    `${basisLine} No pax-rate table — flat rate ${fmtUSD(pricePerGuide)} per ${roleWord.toLowerCase()}, capacity ${maxCap}/${roleWord.toLowerCase()}.`,
    `${guidesNeeded} ${roleWord.toLowerCase()}(s) needed for ${pax} pax: ${fmtUSD(pricePerGuide)} × ${guidesNeeded} = ${fmtUSD(pricePerGuide * guidesNeeded)}, ÷ ${pax} pax = ${fmtUSD((pricePerGuide * guidesNeeded) / pax)}`,
  ];
}

// ── Permit ───────────────────────────────────────────────────────────────

function breakdownPermit(
  pricing: Extract<SelectionPricing, { type: "permit" }>,
  selectedAgentNames: string[] | null | undefined,
): string[] {
  let matchedAgent: string | null = null;
  if (selectedAgentNames?.length && pricing.agentPrices) {
    for (const name of selectedAgentNames) {
      if (pricing.agentPrices[name] != null) { matchedAgent = name; break; }
    }
  }
  const value = permitCostPerPax(pricing, selectedAgentNames);
  return matchedAgent
    ? [`Agent Price for ${matchedAgent}: ${fmtUSD(value)} (flat, same for every pax — not divided).`]
    : [`Selling Price: ${fmtUSD(value)} (flat, same for every pax — not divided).`];
}

// ── Activity Supplier ────────────────────────────────────────────────────

function breakdownActivitySupplier(
  pricing: Extract<SelectionPricing, { type: "activitySupplier" }>,
  sel: any,
  selectedAgentNames: string[] | null | undefined,
): string[] {
  let matchedAgent: string | null = null;
  if (selectedAgentNames?.length && pricing.agentPrices) {
    for (const name of selectedAgentNames) {
      if (pricing.agentPrices[name] != null) { matchedAgent = name; break; }
    }
  }
  const value = activitySupplierCostPerPax(pricing, sel, selectedAgentNames);
  return matchedAgent
    ? [`Agent Price for ${matchedAgent} (matched on this supplier's Agent tab): ${fmtUSD(value)} (flat, not divided by pax).`]
    : [`Selling Price (no matching agent configured on this supplier): ${fmtUSD(value)} (flat, not divided by pax).`];
}