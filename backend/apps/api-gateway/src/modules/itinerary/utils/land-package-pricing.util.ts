import {
  GitFitType,
  SelectionPricing,
  buildHotelPricing,
  buildTransportPricing,
  buildPermitPricing,
  buildGuidePricing,
  costPerPax,
  hotelCostParts,
  hasPricedActivityPackages,
  activitySupplierPackageParts,
  computeSingleSupplement,
  computeTourLeaderHotelCosting,
  computeTourLeaderItemsCosting,
} from './resolve-pricing.util';
import { createMarkupRateResolver, MarkupPackage } from './booking-markup.util';

/**
 * A mountain flight whose base rate is in USD (foreigner / international / charter fare) is left out of the costing
 * altogether: not listed and not added to any price. An NPR (local) mountain flight is costed as usual. Mountain
 * flights are recognised by the word "mountain" in the service, sector or partner group name.
 * Keep in step with frontend .../itinerary/components/PricingSheet.tsx.
 */
function isUsdMountainFlight(sel: any, pricing: SelectionPricing): boolean {
  if (pricing.type !== 'airline' || !pricing.airlineType || pricing.airlineType === 'local') return false;
  return /\bmountain\b/i.test(`${sel.vendorName ?? ''} ${sel.sectorName ?? ''} ${sel.partnerGroupName ?? ''}`);
}

/**
 * Mirrors frontend/app/(dashboard)/itinerary/components/PricingSheet.tsx's
 * `buildPricing()` + the sheet's green "Total" row — same day-walking logic,
 * same per-selection rules, same git/fit resolution — but instead of returning
 * a full per-line breakdown for a spreadsheet UI, it only returns what the
 * "QUOTES FOR LAND PACKAGE" PDF section needs:
 *
 *   - `landPerPax[i]`   — the EXACT figure of the Pricing sheet's "Final Quotes"
 *                         row when markup is on, else its green "Total"
 *                         row, for pax column `i` (itinerary Pricing page AND a
 *                         booking's Cost Breakdown tab): the sum of the
 *                         Transport, Flights (domestic only), Accommodation,
 *                         Guide/Staff, Permit, Activity, Activity Supplier and
 *                         Partner Inbound sections + the Tour Leader cost.
 *                         The sheet displays it as `Math.round(...)`, so the PDF
 *                         does too (see fmtMoneyWhole in itinerary-pdf.service).
 *   - `flightLines` — one entry per individual International / Charter /
 *                         Foreigner airline selection (never summed together),
 *                         each with its own per-pax price and its own label.
 *                         These are the sheet's "Additional Costing" block —
 *                         the sheet keeps them OUT of the green Total, so they
 *                         are shown apart under "Additional Cost:" on the PDF.
 *                         Domestic flights are NOT in here: the sheet counts
 *                         them inside the green Total, so they are inside
 *                         `landPerPax` (listing them again here would charge
 *                         them twice).
 *   - `singleSupplementUsd` — via `computeSingleSupplement()`, same as the
 *                         Pricing page's "Single Supplement" figure.
 *
 * Every returned number is already resolved to USD internally (hotel/permit/
 * guide/transport pricing converts NPR line items via `toUSD` deep inside
 * ResolvePricing), so there's never a separate NPR figure to add on top.
 *
 * NOTE on data sources: airline/activity/activitySupplier selections are
 * read from their stored `_pricing` snapshot (set on the selection object by
 * the frontend at add-time), exactly like the Pricing page does. Hotel/
 * transport/permit/guide selections are instead rebuilt fresh from the stored
 * selection data with the live `nprPerUsd` rate, also exactly like the
 * Pricing page.
 *
 * NOTE on matching the green Total row exactly (keep in sync with
 * PricingSheet.buildPricing / PricingSheet's `grandTotals`):
 *  - GIT/FIT/NETT: an explicitly stored `itinerary.gitFitType` wins, otherwise
 *    `groupSize > 6 ? "git" : "fit"` — same as buildPricing.
 *  - Manual per-pax overrides (`_pricingOverrides`) typed on the sheet win for
 *    guides, Local Transport (LOCAL_VEHICLE), domestic flights and Partner
 *    Inbound items — same as the sheet.
 *  - Transport is costed for the paying pax only (no tour-leader seats).
 *  - Hotels are the sum of `hotelCostParts()` (room/package + meals/extras),
 *    exactly like the sheet's per-part rows.
 *  - Activity suppliers with priced packages use `activitySupplierPackageParts`.
 *  - Tour Leader Hotel Costing + Tour Leader Items Costing are added on top,
 *    per pax column, like `tourLeaderTotalPerPaxByCol`.
 */
export interface LandPackageQuotes {
  /** 1, 2, 3, … up to the itinerary's configured group size. */
  paxList: number[];
  /**
   * Per-person USD quote for each entry in `paxList`: the Pricing sheet's "Final Quotes" row when
   * markup is on, else its green "Total" row
   * (not yet rounded — the PDF rounds it to whole dollars exactly like the sheet does).
   */
  landPerPax: number[];
  /**
   * One entry per individual International / Charter / Foreigner airline selection that contributes a fare
   * (zero-priced ones are excluded) — never merged or summed together, so every selected flight gets
   * shown, and priced, on its own line on the PDF (see buildLandPackageSectionHtml).
   */
  flightLines: FlightLineItem[];
  /** USD single-room-supplement surcharge, per single room occupied. */
  singleSupplementUsd: number;
}

export interface FlightLineItem {
  /** True for an "international" airline selection, false for "local"/domestic. */
  isInternational: boolean;
  /** True for a "charter" flight (helicopter / custom route) selection. */
  isCharter?: boolean;
  /** True for a foreigner-group airline selection (flat per-person USD fare, shown under Additional Costing like on the Pricing sheet). */
  isForeigner?: boolean;
  /** The airline / operator (vendor) name of this selection. */
  vendorName?: string;
  /** Service the selection was made from — lets the PDF look up charter details (aircraft type) on the service record. */
  serviceId?: string | null;
  /** Sector the selection was made from (matches a sector on the service's airlineV2). */
  sectorId?: string | null;
  /** Office notes typed on the selection, e.g. charter terms. */
  notes?: string | null;
  /** Display label for this one selection, e.g. its sector/route name. */
  label: string;
  /** Per-person USD price for this single selection, for each entry in `paxList`. */
  perPax: number[];
}

/**
 * Same fallback the frontend's Pricing page uses when the live USD↔NPR rate
 * hasn't loaded yet (see `useState<number>(135)` in itinerary/pricing/[id]/
 * page.tsx). This backend bundle doesn't have a currency/settings module to
 * pull a live rate from, so it uses the same constant the office already
 * relies on as a fallback everywhere else in this pricing engine.
 */
export const DEFAULT_NPR_PER_USD = 135;

export function buildLandPackageQuotes(
  itinerary: {
    groupSize?: number;
    /** Explicit GIT/FIT/NETT override stored on the itinerary (booking: from its source itineraries). */
    gitFitType?: string | null;
    hasTourLeader?: boolean;
    tourLeaderCount?: number | null;
    /** Itinerary-level markup (booking: from its source itineraries) — drives the sheet's "Final Quotes" row. */
    hasMarkup?: boolean | null;
    markupPercent?: number | string | null;
    /** Booking only: set when its itineraries have different markups. */
    markupPackages?: MarkupPackage[];
    tourLeaderRooms?: Array<{ roomTypeName: string; capacity: number; quantity: number }> | null;
    selectedAgentIds?: string[] | null;
  },
  days: any[],
  agentNames: string[] = [],
  nprPerUsd: number = DEFAULT_NPR_PER_USD,
  /** Guide/staff only — current VAT % from Settings → Financial Policy. */
  vatPercentage: number = 0,
): LandPackageQuotes {
  const groupSize = Math.max(itinerary.groupSize || 1, 1);
  // Same rule PricingSheet.buildPricing() uses: an explicitly stored GIT/FIT/NETT
  // override wins, otherwise the >6-pax heuristic.
  const storedGitFit = (itinerary.gitFitType ?? '').toLowerCase();
  const gitFitType: GitFitType =
    storedGitFit === 'git' || storedGitFit === 'fit' || storedGitFit === 'nett'
      ? (storedGitFit as GitFitType)
      : groupSize > 6
        ? 'git'
        : 'fit';
  const selectedAgentIds: string[] = itinerary.selectedAgentIds ?? [];
  const resolvedAgentNames: string[] = agentNames.length > 0 ? agentNames : selectedAgentIds;
  const tourLeaderCount: number = itinerary.hasTourLeader ? (itinerary.tourLeaderCount ?? 0) : 0;

  const paxList = Array.from({ length: groupSize }, (_, i) => i + 1);
  const flightLines: FlightLineItem[] = [];

  // One accumulator per sheet section, summed in the SAME order the sheet's
  // `grandTotals` adds its section totals, so the result is bit-for-bit the
  // number the green Total row rounds.
  const zeros = () => paxList.map(() => 0);
  const transportTotal = zeros();
  const airlinesTotal = zeros(); // domestic flights only (the sheet's "Flights" section)
  const hotelsTotal = zeros();
  const guidesTotal = zeros();
  const permitsTotal = zeros();
  const activitiesTotal = zeros();
  const activitySuppliersTotal = zeros();
  const partnerInboundTotal = zeros();

  const isOverride = (o: number | null | undefined): o is number => o !== undefined && o !== null;

  // Set only when the booking's itineraries have different markups: each item is then marked up on its own.
  const markupRate = createMarkupRateResolver({ markupPackages: itinerary.markupPackages, days });
  const itemMarkup = zeros();
  const addCost = (total: number[], i: number, cost: number, dayIndex: number, key: string, selIndex: number) => {
    total[i] += cost;
    if (markupRate) itemMarkup[i] += cost * markupRate(dayIndex, key, selIndex);
  };

  for (const [dayIndex, day] of (days ?? []).entries()) {
    for (const [selIndex, t] of ((day.transportSelections ?? []) as any[]).entries()) {
      if (!t.vendorId) continue;
      const pricing = buildTransportPricing({ ...t, _nprPerUsd: nprPerUsd }, t, nprPerUsd);
      // Local Transport group (LOCAL_VEHICLE): a per-column price typed on the
      // sheet (`_pricingOverrides`) wins; otherwise costPerPax() applies the
      // manual NPR rate entered on the itinerary, or the stored rate. Every
      // other transport type ignores overrides — same as the sheet.
      const isLocalTransport = (pricing as any).partnerType === 'LOCAL_VEHICLE';
      const overrides: (number | null | undefined)[] = isLocalTransport ? (t._pricingOverrides ?? []) : [];
      paxList.forEach((pax, i) => {
        const cost = isOverride(overrides[i]) ? overrides[i]! : costPerPax(pricing, t, pax, gitFitType, resolvedAgentNames);
        addCost(transportTotal, i, cost, dayIndex, 'transportSelections', selIndex);
      });
    }

    for (const [selIndex, a] of ((day.airlineSelections ?? []) as any[]).entries()) {
      if (!a.vendorId || !a._pricing) continue;
      const pricing = a._pricing as SelectionPricing;
      if (pricing.type !== 'airline') continue;
      if (isUsdMountainFlight(a, pricing)) continue;

      const isIntl = pricing.airlineType === 'international' || pricing.airlineType === 'charter';
      const isForeigner = pricing.airlineType === 'foreigner';

      if (!isIntl && !isForeigner) {
        // Domestic (local, NPR; a legacy snapshot with no airlineType counts as
        // domestic too): the sheet keeps these in its normal Flights section,
        // so they are part of the green Total. A per-column override (the ✕ on
        // a Flights cell) wins over the computed fare.
        const overrides: (number | null | undefined)[] = a._pricingOverrides ?? [];
        paxList.forEach((pax, i) => {
          const cost = isOverride(overrides[i]) ? overrides[i]! : costPerPax(pricing, a, pax, gitFitType, resolvedAgentNames);
          addCost(airlinesTotal, i, cost, dayIndex, 'airlineSelections', selIndex);
        });
        continue;
      }

      // International / Charter / Foreigner → the sheet's "Additional Costing"
      // block, outside the green Total. Every contributing selection is its
      // own line item — never merged with another selection's price or label
      // — so each one is individually visible (and priced) on the PDF.
      if (!(pricing.pricePerPerson > 0)) continue;
      flightLines.push({
        isInternational: pricing.airlineType === 'international',
        isCharter: pricing.airlineType === 'charter',
        isForeigner: pricing.airlineType === 'foreigner',
        vendorName: a.vendorName || '',
        serviceId: a.serviceId ?? null,
        sectorId: a.sectorId ?? null,
        notes: a.notes ?? null,
        label: a.sectorName || a.vendorName || '',
        perPax: paxList.map((pax) => costPerPax(pricing, a, pax, gitFitType, resolvedAgentNames)),
      });
    }

    for (const [selIndex, h] of ((day.hotelSelections ?? []) as any[]).entries()) {
      if (!h.vendorId) continue;
      const pricing = buildHotelPricing({ ...h, _nprPerUsd: nprPerUsd }, nprPerUsd) as Extract<SelectionPricing, { type: 'hotel' }>;
      // The sheet shows a hotel as one row per part (room / package / meal) —
      // the parts add up to the hotel's total, and each part is its own cell.
      paxList.forEach((pax, i) => {
        const parts = hotelCostParts(pricing, h, pax, gitFitType, resolvedAgentNames, []);
        const cost = parts.reduce((s, p) => s + p.cost, 0);
        addCost(hotelsTotal, i, cost, dayIndex, 'hotelSelections', selIndex);
      });
    }

    for (const [selIndex, g] of ((day.guideSelections ?? []) as any[]).entries()) {
      if (!g.serviceId) continue;
      const pricing: SelectionPricing | undefined = g.guideStaffRates
        ? buildGuidePricing(g, nprPerUsd, vatPercentage)
        : (g._pricing as SelectionPricing | undefined);
      if (!pricing) continue;
      // A manual per-pax override (typed into a cell on the Pricing page)
      // always wins over the recomputed price for that column.
      const overrides: (number | null | undefined)[] = g._pricingOverrides ?? [];
      paxList.forEach((pax, i) => {
        const cost = isOverride(overrides[i]) ? overrides[i]! : costPerPax(pricing, g, pax, gitFitType, resolvedAgentNames);
        addCost(guidesTotal, i, cost, dayIndex, 'guideSelections', selIndex);
      });
    }

    for (const [selIndex, p] of ((day.permitSelections ?? []) as any[]).entries()) {
      if (!p.serviceId) continue;
      const pricing = p.permitRates
        ? buildPermitPricing(p, nprPerUsd)
        : (p._pricing as SelectionPricing | undefined);
      if (!pricing) continue;
      paxList.forEach((pax, i) => {
        addCost(permitsTotal, i, costPerPax(pricing, p, pax, gitFitType, resolvedAgentNames), dayIndex, 'permitSelections', selIndex);
      });
    }

    for (const [selIndex, ac] of ((day.activitySelections ?? []) as any[]).entries()) {
      if (!ac.activityId || !ac._pricing) continue;
      const pricing = ac._pricing as SelectionPricing;
      paxList.forEach((pax, i) => {
        addCost(activitiesTotal, i, costPerPax(pricing, ac, pax, gitFitType, resolvedAgentNames), dayIndex, 'activitySelections', selIndex);
      });
    }

    for (const [selIndex, sup] of ((day.activitySupplierSelections ?? []) as any[]).entries()) {
      if (!sup.vendorId || !sup._pricing) continue;

      // Supplier with packages ticked on the plan page: each priced package is
      // its own sheet row, costed from the package's selected rate row.
      if (hasPricedActivityPackages(sup)) {
        paxList.forEach((pax, i) => {
          const parts = activitySupplierPackageParts(sup, pax, resolvedAgentNames, [], nprPerUsd);
          const cost = parts.reduce((s, part) => s + part.cost, 0);
          addCost(activitySuppliersTotal, i, cost, dayIndex, 'activitySupplierSelections', selIndex);
        });
        continue;
      }

      const pricing = sup._pricing as SelectionPricing;
      // Partner Inbound items have their own section on the sheet (costPerPax()
      // already applies their per-pax prices / Super Admin overrides).
      const target = sup._isPartnerInbound === true ? partnerInboundTotal : activitySuppliersTotal;
      paxList.forEach((pax, i) => {
        addCost(target, i, costPerPax(pricing, sup, pax, gitFitType, resolvedAgentNames), dayIndex, 'activitySupplierSelections', selIndex);
      });
    }
  }

  // Sub Total, section by section — same order as the sheet's `grandTotals`.
  const grandTotals = paxList.map(
    (_, i) =>
      transportTotal[i] +
      airlinesTotal[i] +
      hotelsTotal[i] +
      guidesTotal[i] +
      permitsTotal[i] +
      activitiesTotal[i] +
      activitySuppliersTotal[i] +
      partnerInboundTotal[i],
  );

  // Tour Leader Hotel Costing + Tour Leader Items Costing — added on top of
  // the sub total, per pax column, exactly like the sheet's
  // `tourLeaderTotalPerPaxByCol`. The sheet passes its raw `agentNames` prop to
  // these two (not the id fallback), so this does too.
  const hasTourLeaderHotels = !!itinerary.hasTourLeader && (itinerary.tourLeaderRooms?.length ?? 0) > 0;
  const tourLeaderHotelLines = hasTourLeaderHotels
    ? computeTourLeaderHotelCosting(days ?? [], itinerary.tourLeaderRooms ?? [], nprPerUsd, gitFitType, agentNames, paxList)
    : [];

  const hasTourLeaderItems = !!itinerary.hasTourLeader && tourLeaderCount > 0;
  const tourLeaderItemLines = hasTourLeaderItems
    ? computeTourLeaderItemsCosting(days ?? [], tourLeaderCount, agentNames, paxList)
    : [];

  // Same rule as the sheet's "Markup → Final Quotes" rows: when markup is on and
  // above 0, Final Quotes = green Total × (1 + markup %). Otherwise the green
  // Total is the quote. Flight fares and the single supplement are not marked up,
  // exactly as on the sheet.
  const hasMarkup = !!itinerary.hasMarkup && Number(itinerary.markupPercent) > 0;
  const markupPercent = hasMarkup ? Number(itinerary.markupPercent) : 0;

  const tourLeaderMarkup = (i: number) =>
    !markupRate
      ? 0
      : tourLeaderHotelLines.reduce((sum, l) => sum + (l.costs[i] ?? 0) * markupRate(l._dayIndex, 'hotelSelections', l._selIndex), 0) +
        tourLeaderItemLines.reduce(
          (sum, l) => sum + (l.costs[i] ?? 0) * markupRate(l._dayIndex, `${l._selectionType}Selections`, l._selIndex),
          0,
        );

  // `markupPercent` is 0 when itineraries differ; `itemMarkup` / `tourLeaderMarkup` are 0 otherwise.
  const landPerPax = paxList.map(
    (_, i) =>
      (grandTotals[i] +
        (tourLeaderHotelLines.reduce((sum, l) => sum + (l.costs[i] ?? 0), 0) +
          tourLeaderItemLines.reduce((sum, l) => sum + (l.costs[i] ?? 0), 0))) *
        (1 + markupPercent / 100) +
      itemMarkup[i] +
      tourLeaderMarkup(i),
  );

  // The sheet's Single Supplement rows use its raw `agentNames` prop too.
  const singleSupplementUsd = computeSingleSupplement(days ?? [], nprPerUsd, gitFitType, agentNames);

  return {
    paxList,
    landPerPax,
    flightLines,
    singleSupplementUsd,
  };
}