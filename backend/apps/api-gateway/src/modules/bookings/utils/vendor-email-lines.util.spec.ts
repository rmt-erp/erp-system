import { mainItineraryDates } from './vendor-email-lines.util';

const day = (dayNumber: number, extra: Record<string, unknown> = {}) => ({ dayNumber, hotelSelections: [], ...extra });

describe('mainItineraryDates', () => {
  const own = [day(1), day(2), day(3), day(4), day(5)];

  it('returns the booking dates unchanged when there are no pre / post nights', () => {
    expect(mainItineraryDates(own, '2026-11-10', '2026-11-14')).toEqual({ start: '2026-11-10', end: '2026-11-14' });
  });

  it('a post night does not move the itinerary departure', () => {
    const days = [...own, day(6, { _nightExtension: 'post' })];
    expect(mainItineraryDates(days, '2026-11-10', '2026-11-15')).toEqual({ start: '2026-11-10', end: '2026-11-14' });
  });

  it('a pre night does not move the itinerary arrival', () => {
    const days = [day(1, { _nightExtension: 'pre' }), ...own.map((d) => ({ ...d, dayNumber: d.dayNumber + 1 }))];
    expect(mainItineraryDates(days, '2026-11-09', '2026-11-14')).toEqual({ start: '2026-11-10', end: '2026-11-14' });
  });

  it('pre + post nights together', () => {
    const days = [day(1, { _nightExtension: 'pre' }), ...own.map((d) => ({ ...d, dayNumber: d.dayNumber + 1 })), day(7, { _nightExtension: 'post' })];
    expect(mainItineraryDates(days, '2026-11-09', '2026-11-15')).toEqual({ start: '2026-11-10', end: '2026-11-14' });
  });

  it('an Airport departure day stored after the post nights is not the itinerary\'s last day', () => {
    const days = [...own, day(6, { _nightExtension: 'post' }), day(7, { _airportTransfer: 'departure' })];
    expect(mainItineraryDates(days, '2026-11-10', '2026-11-16').end).toBe('2026-11-14');
  });

  it('several post nights', () => {
    const days = [...own, day(6, { _nightExtension: 'post' }), day(7, { _nightExtension: 'post' })];
    expect(mainItineraryDates(days, '2026-11-10', '2026-11-16').end).toBe('2026-11-14');
  });
});
