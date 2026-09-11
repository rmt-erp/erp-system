// backend/scripts/backfill-materialize-pricing.ts
//
// One-off backfill for itineraries/bookings saved BEFORE materializeDaysPricing
// existed. Those records still have totalPrice/sellingPrice/totalNpr+totalUsd/
// room.nettPayable stuck at 0 (or a stale value) on every selection, which is
// why the Department Dashboard's "Nett Payable"/"Total Price" columns show
// 0.00 for bookings created before the pricing fix — the dashboard reads
// those raw fields directly and they were never populated to begin with.
//
// This script:
//   1. Re-materializes every Itinerary's `days` (fixes the live itinerary,
//      the Pricing Sheet, and any FUTURE booking created from it).
//   2. Re-materializes every Booking's frozen `itinerarySnapshot` directly
//      (fixes the Department Dashboard for bookings that already exist,
//      without touching anything else about the booking).
//
// It never re-fetches vendor/service rates — it only recomputes from data
// already stored on each selection (hotelInventory/allVehicleRates snapshots,
// or the cached `_pricing` snapshot), so it's safe to run even if the
// underlying vendor/service records have since changed or been deleted.
//
// ── Usage ────────────────────────────────────────────────────────────────
//   cd backend
//   npx ts-node -r tsconfig-paths/register scripts/backfill-materialize-pricing.ts           # dry run (default)
//   npx ts-node -r tsconfig-paths/register scripts/backfill-materialize-pricing.ts --apply    # actually writes changes
//
// (Adjust the ts-node invocation to match however you already run
// migrations/CLI scripts in this project — it only needs `AppDataSource`
// from libs/database/src/data-source.ts to be reachable.)

import 'reflect-metadata';
import { AppDataSource } from '../libs/database/src/data-source';
import { Itinerary } from '../apps/api-gateway/src/modules/itinerary/entities/itinerary.entity';
import { Booking } from '../apps/api-gateway/src/modules/bookings/entities/booking.entity';
import { Agent } from '../apps/api-gateway/src/modules/inventory/entities/inventory.entity';
import { Currency, FiscalYear, ExchangeRate } from '@app/settings';
import { materializeDaysPricing } from '../apps/api-gateway/src/modules/itinerary/utils/resolve-pricing.util';
import { DEFAULT_NPR_PER_USD } from '../apps/api-gateway/src/modules/itinerary/utils/land-package-pricing.util';
import { In } from 'typeorm';

const APPLY = process.argv.includes('--apply');

async function resolveNprPerUsd(ds: typeof AppDataSource): Promise<number> {
  // Same "best fiscal year" fallback chain as ItineraryPdfService#resolveNprPerUsd
  // — keeps this backfill consistent with what the office sees on the
  // Pricing page and in generated PDFs.
  try {
    const fiscalYearRepo = ds.getRepository(FiscalYear);
    const currencyRepo = ds.getRepository(Currency);
    const exchangeRateRepo = ds.getRepository(ExchangeRate);

    const fiscalYears = await fiscalYearRepo.find();
    if (!fiscalYears.length) return DEFAULT_NPR_PER_USD;

    const bestFy =
      fiscalYears.find((fy: any) => fy.isActive && !fy.isClosed) ??
      fiscalYears.find((fy: any) => !fy.isClosed) ??
      [...fiscalYears].sort(
        (a: any, b: any) => new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime(),
      )[0];
    if (!bestFy) return DEFAULT_NPR_PER_USD;

    const usd = await currencyRepo.findOne({ where: { code: 'USD' } });
    if (!usd) return DEFAULT_NPR_PER_USD;

    const rate = await exchangeRateRepo.findOne({
      where: { fiscalYearId: (bestFy as any).id, currencyId: usd.id },
    } as any);
    const value = (rate as any)?.rateToNpr != null ? Number((rate as any).rateToNpr) : null;
    return value && value > 0 ? value : DEFAULT_NPR_PER_USD;
  } catch {
    return DEFAULT_NPR_PER_USD;
  }
}

async function resolveAgentNames(ds: typeof AppDataSource, selectedAgentIds: string[] | null | undefined): Promise<string[]> {
  if (!selectedAgentIds?.length) return [];
  const agentRepo = ds.getRepository(Agent);
  const agents = await agentRepo.find({ where: { id: In(selectedAgentIds) } });
  return agents.map((a: any) => a.name);
}

async function main() {
  await AppDataSource.initialize();
  console.log(APPLY ? '⚠️  Running in APPLY mode — writes will be saved.' : 'ℹ️  Running in DRY-RUN mode — nothing will be saved. Pass --apply to write changes.');

  const nprPerUsd = await resolveNprPerUsd(AppDataSource);
  console.log(`Using nprPerUsd = ${nprPerUsd}`);

  const itineraryRepo = AppDataSource.getRepository(Itinerary);
  const bookingRepo = AppDataSource.getRepository(Booking);

  // ── 1. Itineraries ─────────────────────────────────────────────────────
  const itineraries = await itineraryRepo.find();
  let itinerariesChanged = 0;

  for (const itinerary of itineraries) {
    if (!Array.isArray(itinerary.days) || itinerary.days.length === 0) continue;
    const agentNames = await resolveAgentNames(AppDataSource, itinerary.selectedAgentIds);
    const materialized = materializeDaysPricing(itinerary.days, itinerary.groupSize || 1, nprPerUsd, agentNames);

    const changed = JSON.stringify(materialized) !== JSON.stringify(itinerary.days);
    if (!changed) continue;

    itinerariesChanged += 1;
    console.log(`Itinerary ${itinerary.id} (${itinerary.title}) — pricing changed`);
    if (APPLY) {
      itinerary.days = materialized;
      await itineraryRepo.save(itinerary);
    }
  }

  // ── 2. Bookings (frozen snapshots) ──────────────────────────────────────
  const bookings = await bookingRepo.find();
  let bookingsChanged = 0;

  // Cache itinerary -> agent names lookups since many bookings share a source itinerary.
  const agentNamesByItineraryId = new Map<string, string[]>();

  for (const booking of bookings) {
    const snapshot = booking.itinerarySnapshot;
    if (!Array.isArray(snapshot) || snapshot.length === 0) continue;

    // Service-only bookings (see the AllowServiceOnlyBookings migration)
    // are created directly from selected vendors/services with no source
    // itinerary at all, so `itineraryId` is null for them. There's no
    // itinerary to pull agent names from in that case — just fall back to
    // whatever agent names are already on the booking/snapshot itself by
    // passing an empty list, same as resolveAgentNames does for any
    // itinerary with no selected agents.
    let agentNames: string[];
    if (!booking.itineraryId) {
      agentNames = [];
    } else {
      const cached = agentNamesByItineraryId.get(booking.itineraryId);
      if (cached !== undefined) {
        agentNames = cached;
      } else {
        const sourceItinerary = await itineraryRepo.findOne({ where: { id: booking.itineraryId } });
        agentNames = await resolveAgentNames(AppDataSource, sourceItinerary?.selectedAgentIds);
        agentNamesByItineraryId.set(booking.itineraryId, agentNames);
      }
    }

    const materialized = materializeDaysPricing(snapshot, booking.paxSize || 1, nprPerUsd, agentNames);
    const changed = JSON.stringify(materialized) !== JSON.stringify(snapshot);
    if (!changed) continue;

    bookingsChanged += 1;
    console.log(`Booking ${booking.bookingNumber} (${booking.id}) — pricing changed`);
    if (APPLY) {
      booking.itinerarySnapshot = materialized;
      await bookingRepo.save(booking);
    }
  }

  console.log('──────────────────────────────────────────');
  console.log(`Itineraries scanned: ${itineraries.length}, changed: ${itinerariesChanged}`);
  console.log(`Bookings scanned: ${bookings.length}, changed: ${bookingsChanged}`);
  console.log(APPLY ? 'Changes written.' : 'Dry run only — re-run with --apply to write these changes.');

  await AppDataSource.destroy();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});