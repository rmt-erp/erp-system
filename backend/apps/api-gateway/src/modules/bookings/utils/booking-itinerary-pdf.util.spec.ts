import {
  bookingGroupSize,
  combinePricingMeta,
  normalizeWorkingDays,
  resolveBookingWorkingDays,
} from './booking-itinerary-pdf.util';

const day = (n: number, extra: any = {}) => ({ dayNumber: n, title: `Day ${n}`, ...extra });
const titles = (days: any[]) => days.map((d) => d.title);
const numbers = (days: any[]) => days.map((d) => d.dayNumber);

describe('normalizeWorkingDays', () => {
  it('sorts, renumbers 1..N and guarantees every selection array', () => {
    const out = normalizeWorkingDays([day(5, { title: 'B' }), day(2, { title: 'A' })]);
    expect(numbers(out)).toEqual([1, 2]);
    expect(titles(out)).toEqual(['A', 'B']);
    expect(out[0].hotelSelections).toEqual([]);
    expect(out[0].activities).toEqual([]);
    expect(out[0].images).toEqual([]);
  });

  it('mirrors package tags under both spellings and drops non-objects', () => {
    const out = normalizeWorkingDays([null, day(1, { packageItineraryId: 'p1', packageTitle: 'Nepal' })] as any);
    expect(out).toHaveLength(1);
    expect(out[0]._packageItineraryId).toBe('p1');
    expect(out[0].packageItineraryId).toBe('p1');
    expect(out[0]._packageTitle).toBe('Nepal');
  });

  it('copes with null / undefined', () => {
    expect(normalizeWorkingDays(null)).toEqual([]);
    expect(normalizeWorkingDays(undefined)).toEqual([]);
  });
});

describe('resolveBookingWorkingDays — new editor shape (_editor.version 2)', () => {
  it('uses the snapshot directly as the working days', () => {
    const out = resolveBookingWorkingDays({
      itinerarySnapshot: [day(1), day(2), day(3)],
      addedItems: { _editor: { version: 2 } },
      deletedDayNumbers: [2], // ignored in the new shape
    });
    expect(numbers(out)).toEqual([1, 2, 3]);
  });

  it('repairs a corrupt snapshot from _editor.originalDays', () => {
    const out = resolveBookingWorkingDays({
      itinerarySnapshot: [null, 'x'],
      addedItems: { _editor: { version: 2, originalDays: [day(1, { title: 'Real' })] } },
    });
    expect(titles(out)).toEqual(['Real']);
  });
});

describe('resolveBookingWorkingDays — old shape', () => {
  it('drops deleted days and renumbers', () => {
    const out = resolveBookingWorkingDays({
      itinerarySnapshot: [day(1), day(2), day(3)],
      deletedDayNumbers: [2],
    });
    expect(titles(out)).toEqual(['Day 1', 'Day 3']);
    expect(numbers(out)).toEqual([1, 2]);
  });

  it('leaves a blank day where one was inserted and shifts the rest down', () => {
    const out = resolveBookingWorkingDays({
      itinerarySnapshot: [day(1), day(2)],
      addedItems: { _insertedDayNumbers: [1] },
    });
    expect(numbers(out)).toEqual([1, 2, 3]);
    expect(out[0]._manualDay).toBe(true);
    expect(out[1].title).toBe('Day 1');
    expect(out[2].title).toBe('Day 2');
  });

  it('merges added selections onto the matching day', () => {
    const hotel = { vendorId: 'h1' };
    const out = resolveBookingWorkingDays({
      itinerarySnapshot: [day(1, { hotelSelections: [{ vendorId: 'h0' }] })],
      addedItems: { 1: { hotelSelections: [hotel] } },
    });
    expect(out[0].hotelSelections).toEqual([{ vendorId: 'h0' }, hotel]);
  });

  it('adds days implied by the travel dates', () => {
    const out = resolveBookingWorkingDays({
      itinerarySnapshot: [day(1), day(2)],
      departureDate: '2026-03-01',
      returnDate: '2026-03-05',
    });
    expect(out).toHaveLength(5);
    expect(out[4]._manualDay).toBe(true);
  });

  it('falls back to the source itinerary days when the snapshot is empty', () => {
    const out = resolveBookingWorkingDays({ itinerarySnapshot: [] }, [day(1, { title: 'Live' })]);
    expect(titles(out)).toEqual(['Live']);
  });

  it('does not mutate its input', () => {
    const snapshot = [day(1), day(2)];
    const before = JSON.stringify(snapshot);
    resolveBookingWorkingDays({ itinerarySnapshot: snapshot, deletedDayNumbers: [1] });
    expect(JSON.stringify(snapshot)).toBe(before);
  });
});

describe('combinePricingMeta', () => {
  const room = (name: string) => ({ roomTypeName: name, capacity: 1, quantity: 1 });

  it('unions agents and de-duplicates', () => {
    const m = combinePricingMeta([{ selectedAgentIds: ['a', 'b'] }, { selectedAgentIds: ['b', 'c'] }]);
    expect(m.selectedAgentIds).toEqual(['a', 'b', 'c']);
  });

  it('turns the tour leader on if any source has one, summing count and joining rooms', () => {
    const m = combinePricingMeta([
      { hasTourLeader: true, tourLeaderCount: 1, tourLeaderRooms: [room('Single')] },
      { hasTourLeader: false, tourLeaderCount: 5, tourLeaderRooms: [room('Ignored')] },
      { hasTourLeader: true, tourLeaderCount: 2, tourLeaderRooms: [room('Twin')] },
    ]);
    expect(m.hasTourLeader).toBe(true);
    expect(m.tourLeaderCount).toBe(3);
    expect(m.tourLeaderRooms.map((r) => r.roomTypeName)).toEqual(['Single', 'Twin']);
  });

  it('is all-off with no sources or no tour leader', () => {
    expect(combinePricingMeta([])).toEqual({ selectedAgentIds: [], hasTourLeader: false, tourLeaderCount: 0, tourLeaderRooms: [] });
    expect(combinePricingMeta([{ hasTourLeader: false, tourLeaderCount: 4 }]).tourLeaderCount).toBe(0);
  });
});

describe('bookingGroupSize', () => {
  it('prefers paxSize, then adults, never below 1', () => {
    expect(bookingGroupSize({ paxSize: 6, adultsCount: 2 })).toBe(6);
    expect(bookingGroupSize({ paxSize: null, adultsCount: 2 })).toBe(2);
    expect(bookingGroupSize({ paxSize: 0 })).toBe(1);
    expect(bookingGroupSize({})).toBe(1);
  });
});