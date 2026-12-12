import type { AirlineSectorV2, AirlineV2 } from '../../services/entities/service.entity';

/**
 * RMT price of an airline sector — the reference shown to Ticketing next to "Actual fare".
 *
 * Calculated live from the fares saved on the airline service, so every airline (old or new) has it without being
 * re-saved. MUST mirror the RMT part of calcAirlineSectorPrices in the front end
 * (services/components/Servicesharedairlinev2.tsx): the agent price formula, but the commission is NOT divided by 2.
 */
export interface AirlineRmt {
  /** Rounded up, like the service page. */
  amount: number;
  /** Before rounding — used to work out the USD equivalent the same way the service page does. */
  rawAmount: number;
  currency: 'NPR' | 'USD';
}

export interface AirlineRmtResult {
  rmt: AirlineRmt | null;
  /** Why there is no RMT price (null when there is one). */
  note: string | null;
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

/** The sector the itinerary picked — by id, else by name, else the only sector the service has. */
function sectorsOf(av2: AirlineV2, sectorId: string | null, sectorName: string | null): AirlineSectorV2[] {
  const all = av2.sectors ?? [];
  if (sectorId) {
    const byId = all.filter((s) => s.inventorySectorId === sectorId || s.id === sectorId);
    if (byId.length) return byId;
  }
  if (sectorName) return all.filter((s) => norm(s.sectorName) === norm(sectorName));
  const distinct = new Set(all.map((s) => s.inventorySectorId || norm(s.sectorName) || s.id));
  return distinct.size === 1 ? all : [];
}

/**
 * @param date yyyy-MM-dd of the flight — picks the validity period of the sector that covers it.
 */
export function airlineRmtPrice(
  av2: AirlineV2 | null | undefined,
  sectorId: string | null,
  sectorName: string | null,
  date: string,
): AirlineRmtResult {
  const none = (note: string): AirlineRmtResult => ({ rmt: null, note });
  if (!av2?.sectors?.length) return none('No fare saved for this airline');
  // Only commission fares priced with VAT (local / foreigner) have an RMT price.
  if (av2.serviceType !== 'commission' || (av2.airlineType !== 'local' && av2.airlineType !== 'foreigner')) {
    return none('No RMT price (not a commission fare)');
  }

  const matches = sectorsOf(av2, sectorId, sectorName);
  if (!matches.length) return none('No saved fare for this sector');

  // Newest validity first; an open-ended date never excludes.
  const sector = matches
    .filter((s) => (!s.validFrom || s.validFrom <= date) && (!s.validUntil || s.validUntil >= date))
    .sort((a, b) => String(b.validFrom ?? '').localeCompare(String(a.validFrom ?? '')))[0];
  if (!sector) return none('No fare valid on the travel date');

  const base = Number(sector.baseFareRate) || 0;
  if (base <= 0) return none('No base fare saved for this sector');
  const fuel = Number(sector.fuelSurchargeRate) || 0;
  const airport = Number(sector.airportTaxRate) || 0;
  const vatPct = Number(sector.vatRateSnapshot ?? av2.vatRate ?? 13);
  const commissionPct = Number(av2.markupPct ?? 0);

  const reducedBase = base - (base * commissionPct) / 100;
  const rawAmount = reducedBase + (reducedBase * vatPct) / 100 + fuel + (fuel * vatPct) / 100 + airport;

  return {
    rmt: { amount: Math.ceil(rawAmount), rawAmount, currency: av2.airlineType === 'local' ? 'NPR' : 'USD' },
    note: null,
  };
}