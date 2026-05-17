/**
 * Itinerary pricing calculation utilities.
 *
 * Rules:
 *  Hotel    — per-room price divided by room capacity → per-person price
 *  Transport— total price divided by vehicle capacity (reserved = fixed)
 *  Guide    — total pay divided by PAX
 *  Airline  — fixed per person (no division)
 *  Permit   — fixed per person (no division)
 *  Activity — fixed per person (no division)
 */

import type {
  ItineraryDay,
  PricingBreakdown,
  HotelPricingRow,
  TransportPricingRow,
  AirlinePricingRow,
  GuidePricingRow,
  PermitPricingRow,
  ActivityPricingRow,
} from "./types";

export function computePricingBreakdown(
  days: ItineraryDay[],
  groupSize: number,
  hasGitFit: boolean,
  hasAgent: boolean,
): PricingBreakdown {
  const hotels: HotelPricingRow[]     = [];
  const transports: TransportPricingRow[] = [];
  const airlines: AirlinePricingRow[] = [];
  const guides: GuidePricingRow[]     = [];
  const permits: PermitPricingRow[]   = [];
  const activities: ActivityPricingRow[] = [];

  for (const day of days) {
    // ── Hotels ────────────────────────────────────────────────────────────────
    for (const hotel of day.hotelSelections ?? []) {
      const agentPricing = (hotel as any).agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      const agentMarkupPct = agentPricing?.[0]?.markup ?? null;

      // Only price the selected room; fall back to all rooms if none selected
      const selectedRoomIdx: number | null = (hotel as any)._selectedRoomIdx ?? null;
      const roomsToPrice = selectedRoomIdx !== null
        ? [hotel.rooms[selectedRoomIdx]].filter(Boolean)
        : hotel.rooms;

      // Meal cost from saved selections
      const selMealIdxs: number[] = (hotel as any)._selectedMealIdxs ?? [];
      const mealLines: any[]      = (hotel as any).mealLines ?? [];
      const mealTotal = mealLines.reduce((sum: number, m: any, mi: number) => {
        if (!m.mandatory && !selMealIdxs.includes(mi)) return sum;
        if (hasGitFit && groupSize >= 10 && m.gitRate > 0) return sum + m.gitRate;
        if (hasGitFit && m.fitRate > 0) return sum + m.fitRate;
        return sum + m.nettRate;
      }, 0);

      // Package cost from saved selections
      const selPkgIdx: number | null      = (hotel as any)._selectedPkgIdx ?? null;
      const selPkgBasisIdx: number | null = (hotel as any)._selectedPkgBasisIdx ?? null;
      const pkgLines: any[]               = (hotel as any).packageLines ?? [];
      let pkgTotal = 0;
      if (selPkgIdx !== null && pkgLines[selPkgIdx]) {
        const pkg = pkgLines[selPkgIdx];
        const pricingRows: any[] = pkg.pricing ?? [];
        const row = selPkgBasisIdx !== null ? pricingRows[selPkgBasisIdx] : null;
        if (row) {
          if (hasGitFit && groupSize >= 10 && row.git > 0) pkgTotal = row.git;
          else if (hasGitFit && row.fit > 0) pkgTotal = row.fit;
          else pkgTotal = row.nett;
        }
      }

      for (const room of roomsToPrice) {
        const cap = Math.max(room.capacity, 1);

        // Base room price by tier
        let baseRoomPrice: number;
        if (hasGitFit && groupSize >= 10 && room.gitPrice > 0) {
          baseRoomPrice = room.gitPrice;
        } else if (hasGitFit && room.fitPrice > 0) {
          baseRoomPrice = room.fitPrice;
        } else {
          baseRoomPrice = room.nettPayable;
        }

        // Apply agent markup to room only (meals/pkg are additive)
        let roomPrice: number;
        let pricingType: 'nett' | 'fit' | 'git' | 'agent' = 'nett';

        if (hasAgent && room.agentPriceOverride != null) {
          roomPrice   = room.agentPriceOverride;
          pricingType = 'agent';
        } else if (hasAgent && agentMarkupPct != null) {
          roomPrice   = baseRoomPrice * (1 + agentMarkupPct / 100);
          pricingType = 'agent';
        } else if (hasGitFit) {
          if (groupSize >= 10 && room.gitPrice > 0) {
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
        const totalRoomPrice = roomPrice + mealTotal + pkgTotal;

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
          perPersonPrice:     totalRoomPrice / cap,
          pricingType,
          currency:           hotel.currency ?? 'USD',
          agentPricing:       (hotel as any).agentPricing   ?? null,
          mealLines:          (hotel as any).mealLines       ?? null,
          productLines:       (hotel as any).productLines    ?? null,
          packageLines:       (hotel as any).packageLines    ?? null,
        });
      }
    }
    // ── Transport ──────────────────────────────────────────────────────────────
    for (const transport of day.transportSelections ?? []) {
      const cap = transport.capacity ?? null;
      const isReserved = transport.isReserved ?? false;

      // Reserved vehicles: price is fixed regardless of pax
      const perPersonPrice = isReserved
        ? null
        : cap && cap > 0
        ? transport.totalPrice / cap
        : null;

      transports.push({
        dayNumber: day.dayNumber,
        vendorName: transport.vendorName,
        vehicleType: transport.vehicleTypeName ?? "Vehicle",
        capacity: cap,
        isReserved,
        totalPrice: transport.totalPrice,
        perPersonPrice,
        currency: transport.currency ?? 'USD',
        allVehicleRates: transport.allVehicleRates?.map((r: any) => ({
          vehicleTypeId: r.vehicleTypeId,
          vehicleTypeName: r.vehicleTypeName,
          totalUsd: r.totalUsd ?? 0,
          pricingType: r.pricingType ?? undefined,
        })),
        selectedVehicleTypeId: transport.vehicleTypeId ?? undefined,
      });
    }

    // ── Airlines ───────────────────────────────────────────────────────────────
    for (const airline of day.airlineSelections ?? []) {
      airlines.push({
        dayNumber: day.dayNumber,
        vendorName: airline.vendorName,
        sectorName: airline.sectorName ?? "—",
        sellingPrice: airline.sellingPrice,
        agentPrice: hasAgent ? (airline.agentPrice ?? null) : null,
        currency: airline.currency ?? 'NPR',
      });
    }

    // ── Guides ─────────────────────────────────────────────────────────────────
    for (const guide of day.guideSelections ?? []) {
      const pax = Math.max(groupSize, 1);
      guides.push({
        dayNumber: day.dayNumber,
        serviceName: guide.serviceName,
        roleName: guide.roleName ?? null,
        paymentPerDay: guide.paymentPerDay,
        totalPrice: guide.totalPrice,
        perPersonPrice: guide.totalPrice / pax,
        currency: guide.currency ?? 'USD',
      });
    }

    // ── Permits ────────────────────────────────────────────────────────────────
    for (const permit of day.permitSelections ?? []) {
      permits.push({
        dayNumber: day.dayNumber,
        serviceName: permit.serviceName,
        permitName: permit.permitName ?? null,
        totalNpr: permit.totalNpr,
        totalUsd: permit.totalUsd,
        currency: 'USD',
      });
    }

    // ── Activities ─────────────────────────────────────────────────────────────
    for (const activity of day.activitySelections ?? []) {
      activities.push({
        dayNumber: day.dayNumber,
        activityName: activity.activityName,
        sellingPrice: activity.sellingPrice ?? null,
        agentPrice: hasAgent ? (activity.agentPrice ?? null) : null,
        currency: activity.currency ?? 'NPR',
      });
    }
  }

  return { hotels, transports, airlines, guides, permits, activities };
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