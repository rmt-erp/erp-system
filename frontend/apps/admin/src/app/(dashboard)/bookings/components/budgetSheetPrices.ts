import { buildPricing, type LineItem } from '@/app/(dashboard)/itinerary/components/PricingSheet';
import {
  computeTourLeaderHotelCosting,
  computeTourLeaderItemsCosting,
} from '@/app/(dashboard)/itinerary/components/ResolvePricing';
import type { BudgetLineRef } from '@/lib/booking-budget';

/** Every list of selections on a day — all emptied except the one line being checked. */
const NO_SELECTIONS = {
  transportSelections: [], airlineSelections: [], hotelSelections: [], guideSelections: [],
  permitSelections: [], activitySelections: [], activitySupplierSelections: [],
};

/**
 * "Does the Pricing Sheet show this line above 0 in the booking's pax column?"
 *
 * The line is put on the sheet on its own and priced by the sheet's own functions, so the answer always matches what the
 * booking page's Cost Breakdown shows (manual "set to $0" prices included). A line the sheet does not list counts as 0.
 */
export function pricingSheetChecker(
  itinerary: any,
  nprPerUsd: number,
  agentNames: string[],
  vatRate: number,
  paxSize: number,
): (line: BudgetLineRef) => boolean {
  const column = Math.max(1, paxSize) - 1;
  const paxList = Array.from({ length: column + 1 }, (_, i) => i + 1);
  const stored = itinerary?.gitFitType?.toLowerCase();
  const gitFitType = stored === 'git' || stored === 'fit' || stored === 'nett' ? stored : paxSize > 6 ? 'git' : 'fit';

  const above0 = (rows: { costs: number[] }[]) => Math.abs(rows.reduce((s, r) => s + (r.costs[column] ?? 0), 0)) >= 0.005;

  return ({ kind, day, sel, meal, pkg, room }) => {
    const dayWith = (field: keyof typeof NO_SELECTIONS, value: any) => ({ ...day, ...NO_SELECTIONS, [field]: [value] });
    const sheet = (field: keyof typeof NO_SELECTIONS, value: any) =>
      buildPricing({ ...itinerary, days: [dayWith(field, value)] }, nprPerUsd, agentNames, undefined, vatRate, column + 1);
    const isPackageRow = (r: LineItem) => r.label.includes(' – Package: ');

    switch (kind) {
      case 'room':
        return above0(sheet('hotelSelections', sel).hotels.filter((r) => !r._addOn && !isPackageRow(r)));
      case 'meal': {
        const only = { ...sel, _assignedPackages: [], _vendorMealExtras: [meal], _selectedMealExtraIds: [meal?.id ?? meal?.name] };
        return above0(sheet('hotelSelections', only).hotels.filter((r) => r._addOn));
      }
      case 'package': {
        const only = { ...sel, _assignedPackages: [pkg], _selectedMealExtraIds: [] };
        return above0(sheet('hotelSelections', only).hotels.filter(isPackageRow));
      }
      case 'transport':
        return above0(sheet('transportSelections', sel).transport);
      case 'airline': {
        const s = sheet('airlineSelections', sel);
        return above0([...s.airlines, ...s.additionalAirlines]);
      }
      case 'guide':
        return above0(sheet('guideSelections', sel).guides);
      case 'permit':
        return above0(sheet('permitSelections', sel).permits);
      case 'supplier': {
        const s = sheet('activitySupplierSelections', sel);
        return above0([...s.activitySuppliers, ...s.partnerInbound]);
      }
      case 'tl-room':
        return above0(computeTourLeaderHotelCosting([dayWith('hotelSelections', sel)], [room], nprPerUsd, gitFitType, agentNames, paxList));
      case 'tl-permit':
      case 'tl-supplier': {
        const field = kind === 'tl-permit' ? 'permitSelections' : 'activitySupplierSelections';
        const leaders = Number(itinerary?.tourLeaderCount) || 0;
        return above0(computeTourLeaderItemsCosting([dayWith(field, sel)], leaders, agentNames, paxList));
      }
    }
  };
}