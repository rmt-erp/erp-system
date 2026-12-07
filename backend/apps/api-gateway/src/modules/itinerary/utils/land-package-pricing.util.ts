import {
  GitFitType,
  SelectionPricing,
  buildHotelPricing,
  buildTransportPricing,
  buildPermitPricing,
  buildGuidePricing,
  costPerPax,
  computeSingleSupplement,
  computeTourLeaderHotelCosting,
  computeTourLeaderItemsCosting,
} from './resolve-pricing.util';

/**
 * Mirrors frontend/app/(dashboard)/itinerary/components/PricingSheet.tsx's
 * `buildPricing()` — same day-walking logic, same `costPerPax()` calls, same
 * git/fit resolution (`groupSize > 6 ? "git" : "fit"`) — but instead of
 * returning a full per-line breakdown for a spreadsheet UI, it only returns
 * what the "QUOTES FOR LAND PACKAGE" PDF section needs:
 *
 *   - `landPerPax[i]`   — everything EXCEPT flights (hotel, transport, guide,
 *                         permit, activity, activity supplier), summed per
 *                         pax count. This is the "01/02/03… Paying Pax
 *                         Group: USD X.XX per person" figure.
 *   - `flightLines` — one entry per individual airline selection (never
 *                         summed together), each with its own per-pax price
 *                         and its own label. Shown as its own line under
 *                         "Additional Cost:", tagged "Domestic Flight Fare"
 *                         or "International Flight Fare" depending on the
 *                         selection's type — flights are quoted apart from
 *                         the land package, same as the office's Word-doc
 *                         quotes.
 *   - `singleSupplementUsd` — via `computeSingleSupplement()`, same as the
 *                         Pricing page's "Single Supplement" figure.
 *
 * Every returned number is already resolved to USD internally (hotel/permit/
 * guide/transport pricing converts NPR line items via `toUSD` deep inside
 * ResolvePricing.ts), so there's never a separate NPR figure to add on top —
 * that's what makes the "USD 0.00 + NPR 0.00" bug in the old naive costing
 * calculator go away.
 *
 * NOTE on data sources: airline/activity/activitySupplier selections are
 * read from their stored `_pricing` snapshot (set on the selection object by
 * the frontend at add-time — see ResolvePricing.ts's buildSelectionPricing
 * doc comment), exactly like the Pricing page does. Hotel/transport/permit/
 * guide selections are instead rebuilt fresh from the stored selection data
 * with the live `nprPerUsd` rate, also exactly like the Pricing page.
 *
 * NOTE on matching the Pricing page's green "QUOTE" row exactly:
 *  - Guide rows honor `g._pricingOverrides` (the same per-pax manual
 *    overrides the Pricing page lets staff type into a guide cell) instead
 *    of always recomputing from the pricing snapshot — otherwise a manual
 *    override made on the Pricing page silently disappears from the PDF.
 *  - Tour Leader Hotel Costing and Tour Leader Items Costing (the two
 *    "Total Tour Leader Cost (Per Person)" blocks on the Pricing page) are
 *    added into `landPerPax` exactly like `grandTotalForPax()` /
 *    `buildCostingLinesFromPricing()` do on the frontend. Skipping these
 *    (as the previous version of this file did) undercounts the quote by
 *    the full tour-leader hotel + permit/airline/activity-supplier cost
 *    whenever `itinerary.hasTourLeader` is set — the PDF total would then
 *    never match the Pricing page's QUOTE row for any itinerary with a
 *    tour leader.
 */
export interface LandPackageQuotes {
  /** 1, 2, 3, … up to the itinerary's configured group size. */
  paxList: number[];
  /** Per-person USD land-package total for each entry in `paxList` (excludes flights). */
  landPerPax: number[];
  /**
   * One entry per individual airline selection that contributes a fare
   * (foreigner-group selections and zero-priced ones are excluded) — never
   * merged or summed together, so every selected flight gets shown, and
   * priced, on its own line on the PDF (see buildLandPackageSectionHtml).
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

/**
 * Manual local-transport rate (Local Transport / LOCAL_VEHICLE only) — backend
 * mirror of getLocalManualTransport() in the frontend's ResolvePricing.ts.
 * Rate is kept in NPR, markup % defaults to 20, result is a USD SELLING price.
 */
const LOCAL_MANUAL_DEFAULT_MARKUP_PCT = 20;

function resolveLocalManualTransport(
  sel: any,
  nprPerUsd: number,
): { kind: 'per_person' | 'per_vehicle'; price: number; cap: number } | null {
  const rate = nprPerUsd > 0 ? nprPerUsd : DEFAULT_NPR_PER_USD;
  const rawMarkup = sel?._localManualMarkupPct;
  const parsedMarkup = rawMarkup === null || rawMarkup === undefined || rawMarkup === '' ? NaN : Number(rawMarkup);
  const markupPct = Number.isFinite(parsedMarkup) && parsedMarkup >= 0 ? parsedMarkup : LOCAL_MANUAL_DEFAULT_MARKUP_PCT;
  const toUsd = (npr: number) => (npr * (1 + markupPct / 100)) / rate;
  const cap = Math.floor(Number(sel?._localManualPax));
  const capOk = Number.isFinite(cap) && cap >= 1;

  if (sel?.localPricingMode === 'reservation') {
    const npr = Number(sel?._localManualVehicleNpr);
    if (Number.isFinite(npr) && npr > 0 && capOk) return { kind: 'per_vehicle', price: toUsd(npr), cap };
  } else {
    const npr = Number(sel?._localManualPerPersonNpr);
    if (Number.isFinite(npr) && npr > 0) return { kind: 'per_person', price: toUsd(npr), cap: 0 };
  }

  // Legacy USD per-vehicle price saved before NPR support.
  const legacy = Number(sel?._localManualPrice);
  if (Number.isFinite(legacy) && legacy > 0 && capOk) return { kind: 'per_vehicle', price: legacy, cap };
  return null;
}

export function buildLandPackageQuotes(
  itinerary: {
    groupSize?: number;
    hasTourLeader?: boolean;
    tourLeaderCount?: number | null;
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
  // Same rule PricingSheet.buildPricing() uses — NOT itinerary.gitFitType.
  const gitFitType: GitFitType = groupSize > 6 ? 'git' : 'fit';
  const selectedAgentIds: string[] = itinerary.selectedAgentIds ?? [];
  const resolvedAgentNames: string[] = agentNames.length > 0 ? agentNames : selectedAgentIds;
  const tourLeaderCount: number = itinerary.hasTourLeader ? (itinerary.tourLeaderCount ?? 0) : 0;

  const paxList = Array.from({ length: groupSize }, (_, i) => i + 1);
  const landPerPax = paxList.map(() => 0);
  const flightLines: FlightLineItem[] = [];

  const addToLand = (pricing: SelectionPricing, sel: any, extraTourLeader?: number) => {
    paxList.forEach((pax, i) => {
      landPerPax[i] += costPerPax(pricing, sel, pax, gitFitType, resolvedAgentNames, extraTourLeader);
    });
  };

  // Same shape as PricingSheet.tsx's guide loop: a manual per-pax override
  // (typed into a cell on the Pricing page) always wins over the recomputed
  // price for that column.
  const addGuideToLand = (pricing: SelectionPricing, sel: any) => {
    const overrides: (number | null | undefined)[] = sel._pricingOverrides ?? [];
    paxList.forEach((pax, i) => {
      const override = overrides[i];
      landPerPax[i] += override !== undefined && override !== null
        ? override
        : costPerPax(pricing, sel, pax, gitFitType, resolvedAgentNames);
    });
  };

  for (const day of days ?? []) {
    for (const t of day.transportSelections ?? []) {
      if (!t.vendorId) continue;
      const pricing = buildTransportPricing({ ...t, _nprPerUsd: nprPerUsd }, t, nprPerUsd);

      // Local Transport group (LOCAL_VEHICLE) only — mirrors the Pricing
      // Sheet: a per-column price typed on the sheet (`_pricingOverrides`)
      // wins, then a manual rate entered on the itinerary, kept in NPR with a
      // markup % (default 20) and converted to USD with `nprPerUsd`:
      //   Per Person      → `_localManualPerPersonNpr`, charged per head (NOT
      //                     divided by pax)
      //   Per Reservation → `_localManualVehicleNpr` + `_localManualPax`, as
      //                     many vehicles as needed, ÷ pax
      // Legacy USD per-vehicle prices (`_localManualPrice` / `_localManualPax`)
      // saved before NPR support are still honoured. With nothing set — and
      // for every other transport type — behaviour is exactly what it was
      // before. Same maths as the frontend's getLocalManualTransport() /
      // localManualTransportCost() in ResolvePricing.ts.
      const rateList: any[] = t.allVehicleRates ?? [];
      const selectedRate = rateList.find((r: any) => r.vehicleTypeId === t.vehicleTypeId) ?? rateList[0];
      if (selectedRate?.partnerType === 'LOCAL_VEHICLE') {
        const overrides: (number | null | undefined)[] = t._pricingOverrides ?? [];
        const manual = resolveLocalManualTransport(t, nprPerUsd);
        const hasAnyOverride = overrides.some((o) => o !== undefined && o !== null);
        if (manual || hasAnyOverride) {
          paxList.forEach((pax, i) => {
            const override = overrides[i];
            if (override !== undefined && override !== null) {
              landPerPax[i] += override;
            } else if (manual) {
              // The Pricing Sheet charges transport for paying pax only (no
              // tour leader seats), so none are added here either.
              landPerPax[i] += manual.kind === 'per_person'
                ? manual.price
                : (manual.price * Math.max(1, Math.ceil(pax / manual.cap))) / pax;
            } else {
              landPerPax[i] += costPerPax(pricing, t, pax, gitFitType, resolvedAgentNames, tourLeaderCount);
            }
          });
          continue;
        }
      }

      addToLand(pricing, t, tourLeaderCount);
    }

    for (const a of day.airlineSelections ?? []) {
      if (!a.vendorId || !a._pricing) continue;
      const pricing = a._pricing as SelectionPricing;
      const contributesFlight = pricing.type === 'airline' && pricing.pricePerPerson > 0;
      if (!contributesFlight) continue;

      // Every contributing airline selection becomes its own line item —
      // never merged with another selection's price or label, even when two
      // selections share the same sector name or are both "domestic" — so
      // each one is individually visible (and individually priced) on the
      // PDF (see buildLandPackageSectionHtml).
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

    for (const h of day.hotelSelections ?? []) {
      if (!h.vendorId) continue;
      const pricing: SelectionPricing = buildHotelPricing({ ...h, _nprPerUsd: nprPerUsd }, nprPerUsd);
      addToLand(pricing, h);
    }

    for (const g of day.guideSelections ?? []) {
      if (!g.serviceId) continue;
      const pricing: SelectionPricing | undefined = g.guideStaffRates
        ? buildGuidePricing(g, nprPerUsd, vatPercentage)
        : (g._pricing as SelectionPricing | undefined);
      if (!pricing) continue;
      addGuideToLand(pricing, g);
    }

    for (const p of day.permitSelections ?? []) {
      if (!p.serviceId) continue;
      const pricing = p.permitRates
        ? buildPermitPricing(p, nprPerUsd)
        : (p._pricing as SelectionPricing | undefined);
      if (!pricing) continue;
      addToLand(pricing, p);
    }

    for (const ac of day.activitySelections ?? []) {
      if (!ac.activityId || !ac._pricing) continue;
      addToLand(ac._pricing as SelectionPricing, ac);
    }

    for (const sup of day.activitySupplierSelections ?? []) {
      if (!sup.vendorId || !sup._pricing) continue;
      addToLand(sup._pricing as SelectionPricing, sup);
    }
  }

  // Tour Leader Hotel Costing + Tour Leader Items Costing — added on top of
  // the section subtotal, per pax column, exactly like grandTotalForPax() /
  // buildCostingLinesFromPricing() do on the Pricing page. Without this, an
  // itinerary with a tour leader shows a land-package total here that's
  // lower than the Pricing page's actual QUOTE row by the full tour-leader
  // hotel + permit/airline/activity-supplier cost.
  const hasTourLeaderHotels = !!itinerary.hasTourLeader && (itinerary.tourLeaderRooms?.length ?? 0) > 0;
  const tourLeaderHotelLines = hasTourLeaderHotels
    ? computeTourLeaderHotelCosting(days ?? [], itinerary.tourLeaderRooms ?? [], nprPerUsd, gitFitType, resolvedAgentNames, paxList)
    : [];

  const hasTourLeaderItems = !!itinerary.hasTourLeader && tourLeaderCount > 0;
  const tourLeaderItemLines = hasTourLeaderItems
    ? computeTourLeaderItemsCosting(days ?? [], tourLeaderCount, resolvedAgentNames, paxList)
    : [];

  paxList.forEach((_, i) => {
    landPerPax[i] +=
      tourLeaderHotelLines.reduce((sum, l) => sum + (l.costs[i] ?? 0), 0) +
      tourLeaderItemLines.reduce((sum, l) => sum + (l.costs[i] ?? 0), 0);
  });

  const singleSupplementUsd = computeSingleSupplement(days ?? [], nprPerUsd, gitFitType, resolvedAgentNames);

  return {
    paxList,
    landPerPax,
    flightLines,
    singleSupplementUsd,
  };
}