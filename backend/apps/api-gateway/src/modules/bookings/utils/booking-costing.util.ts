import { BookingCostingLine, BookingCostingSummary } from '../entities/booking.entity';

/**
 * Walks itinerary.days[] (the same shape produced by ItineraryService) and
 * builds a flat costing breakdown. This intentionally mirrors the fields the
 * itinerary builder already stores (sellingPrice / totalPrice / nettPayable
 * etc.) rather than re-deriving pricing rules, so the numbers always match
 * what the office configured on the itinerary itself.
 *
 * NOTE: hotel/transport/guide totals that are "per booking" vs "per person"
 * are taken as-is from the itinerary selection (totalPrice / room nett
 * price), multiplied by room/unit counts already encoded on the selection.
 * If you need pax-based scaling beyond what's stored on the itinerary,
 * extend the relevant branch below.
 */
export function calculateItineraryCosting(
  days: any[],
  groupSize: number,
  fallbackCurrency = 'USD',
): BookingCostingSummary {
  const lines: BookingCostingLine[] = [];

  for (const day of days ?? []) {
    const dayNumber = day.dayNumber ?? null;

    // Free-form day activities (custom line items the office added directly)
    for (const act of day.activities ?? []) {
      if (act?.sellingPrice == null) continue;
      lines.push({
        category: (act.type as any) ?? 'custom',
        dayNumber,
        label: act.title ?? act.refName ?? 'Activity',
        currency: act.currency ?? fallbackCurrency,
        unitPrice: Number(act.sellingPrice) || 0,
        quantity: 1,
        total: Number(act.sellingPrice) || 0,
      });
    }

    // Hotel selections — sum each room line's nett payable * room count is not
    // tracked per-day (capacity describes pax/room), so we cost per room line.
    for (const hotel of day.hotelSelections ?? []) {
      for (const room of hotel.rooms ?? []) {
        const unit = Number(room.agentPriceOverride ?? room.fitPrice ?? room.nettPayable) || 0;
        lines.push({
          category: 'hotel',
          dayNumber,
          label: `${hotel.vendorName} — ${room.roomTypeName}`,
          currency: hotel.currency ?? fallbackCurrency,
          unitPrice: unit,
          quantity: 1,
          total: unit,
        });
      }
    }

    for (const t of day.transportSelections ?? []) {
      const total = Number(t.totalPrice) || 0;
      lines.push({
        category: 'transport',
        dayNumber,
        label: t.serviceName ?? t.vendorName,
        currency: t.currency ?? fallbackCurrency,
        unitPrice: total,
        quantity: 1,
        total,
      });
    }

    for (const a of day.airlineSelections ?? []) {
      const unit = Number(a.sellingPrice) || 0;
      lines.push({
        category: 'airline',
        dayNumber,
        label: `${a.vendorName}${a.flightNumber ? ' ' + a.flightNumber : ''}`,
        currency: a.currency ?? fallbackCurrency,
        unitPrice: unit,
        quantity: groupSize || 1,
        total: unit * (groupSize || 1),
      });
    }

    for (const g of day.guideSelections ?? []) {
      const total = Number(g.totalPrice) || 0;
      lines.push({
        category: 'guide',
        dayNumber,
        label: g.serviceName,
        currency: g.currency ?? fallbackCurrency,
        unitPrice: total,
        quantity: 1,
        total,
      });
    }

    for (const p of day.permitSelections ?? []) {
      const total = Number(p.totalUsd ?? p.totalNpr) || 0;
      lines.push({
        category: 'permit',
        dayNumber,
        label: p.serviceName ?? p.permitName ?? 'Permit',
        currency: p.currency ?? (p.totalUsd ? 'USD' : 'NPR'),
        unitPrice: total,
        quantity: 1,
        total,
      });
    }

    for (const act of day.activitySelections ?? []) {
      const unit = Number(act.sellingPrice) || 0;
      lines.push({
        category: 'activity',
        dayNumber,
        label: act.activityName,
        currency: act.currency ?? fallbackCurrency,
        unitPrice: unit,
        quantity: groupSize || 1,
        total: unit * (groupSize || 1),
      });
    }

    for (const sup of day.activitySupplierSelections ?? []) {
      const total = Number(sup.totalUsd) || 0;
      lines.push({
        category: 'activity',
        dayNumber,
        label: sup.activityName ?? sup.vendorName,
        currency: sup.currency ?? 'USD',
        unitPrice: total,
        quantity: 1,
        total,
      });
    }
  }

  const totalsByCurrency: Record<string, number> = {};
  for (const line of lines) {
    totalsByCurrency[line.currency] = (totalsByCurrency[line.currency] ?? 0) + line.total;
  }

  return {
    lines,
    totalsByCurrency,
    groupSize,
    generatedAt: new Date().toISOString(),
  };
}