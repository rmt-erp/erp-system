import { RevisionValidationError } from './booking-revision.util';
import {
  additionalKindOfDay,
  insertionIndex,
  normalizeAdditionDay,
  planAdditions,
  remapCostingDays,
  remapDayKeyedObject,
  remapDayList,
  remapLineStatusKeys,
  remapPackageOffsets,
  remapTicketingKey,
  renumberDays,
} from './booking-additional.util';

const hotel = (extra: any = {}) => ({ vendorId: 'h1', vendorName: 'Hyatt', ...extra });
const transport = () => ({ vendorId: 't1', serviceId: 't1', vendorName: 'Airport Arrival - Kathmandu' });
const core = (n: number, extra: any = {}) => ({ dayNumber: n, title: `Day ${n}`, hotelSelections: [hotel()], ...extra });

const night = (kind: 'pre_night' | 'post_night') => ({ kind, day: { title: 'Night', hotelSelections: [hotel()] } });
const airport = (kind: 'airport_arrival' | 'airport_departure') => ({
  kind,
  day: { title: kind, transportSelections: [transport()] },
});

describe('additional booking: placement', () => {
  const base = [core(1), core(2), core(3)];

  it('puts an arrival first and shifts every original day', () => {
    const plan = planAdditions(base, [airport('airport_arrival')], '2026-05-10', '2026-05-12');
    expect(plan.days.map((d) => d.dayNumber)).toEqual([1, 2, 3, 4]);
    expect(additionalKindOfDay(plan.days[0])).toBe('airport_arrival');
    expect([...plan.mapping.entries()]).toEqual([[1, 2], [2, 3], [3, 4]]);
    expect(plan.newDayNumbers).toEqual([1]);
    expect(plan.departureDate).toBe('2026-05-09');
    expect(plan.returnDate).toBe('2026-05-12');
  });

  it('puts a post night after the last original day and moves nothing', () => {
    const plan = planAdditions(base, [night('post_night')], '2026-05-10', '2026-05-12');
    expect(plan.mapping.size).toBe(0);
    expect(plan.days[3]._nightExtension).toBe('post');
    expect(plan.returnDate).toBe('2026-05-13');
    expect(plan.departureDate).toBe('2026-05-10');
  });

  it('keeps the order arrival, pre, original, post, departure however they are added', () => {
    const plan = planAdditions(
      base,
      [airport('airport_departure'), night('post_night'), night('pre_night'), airport('airport_arrival')],
      '2026-05-10',
      '2026-05-12',
    );
    expect(plan.days.map(additionalKindOfDay)).toEqual([
      'airport_arrival', 'pre_night', null, null, null, 'post_night', 'airport_departure',
    ]);
    expect(plan.days.map((d) => d.dayNumber)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([...plan.mapping.entries()]).toEqual([[1, 3], [2, 4], [3, 5]]);
    expect(plan.frontCount).toBe(2);
    expect(plan.backCount).toBe(2);
    expect(plan.departureDate).toBe('2026-05-08');
    expect(plan.returnDate).toBe('2026-05-14');
  });

  it('adds a second pre night after the existing pre night, and a second arrival after the first', () => {
    const days = [
      { ...core(1), _airportTransfer: 'arrival' },
      { ...core(2), _nightExtension: 'pre' },
      core(3),
    ];
    expect(insertionIndex(days, 'pre_night')).toBe(2);
    expect(insertionIndex(days, 'airport_arrival')).toBe(1);
    expect(insertionIndex(days, 'post_night')).toBe(3);
    expect(insertionIndex(days, 'airport_departure')).toBe(3);
  });

  it('inserts a post night before an existing departure', () => {
    const days = [core(1), core(2), { ...core(3), _airportTransfer: 'departure' }];
    expect(insertionIndex(days, 'post_night')).toBe(2);
    const plan = planAdditions(days, [night('post_night')], null, null);
    expect([...plan.mapping.entries()]).toEqual([[3, 4]]);
    expect(plan.departureDate).toBeNull();
  });

  it('does not reorder a night that sits in the middle of the trip', () => {
    const days = [core(1), { ...core(2), _nightExtension: 'pre' }, core(3)];
    expect(insertionIndex(days, 'pre_night')).toBe(0);
  });

  it('does not touch the original days content', () => {
    const plan = planAdditions(base, [airport('airport_arrival')], null, null);
    const { dayNumber: _a, ...a } = plan.days[1];
    const { dayNumber: _b, ...b } = base[0];
    expect(a).toEqual(b);
    expect(base.map((d) => d.dayNumber)).toEqual([1, 2, 3]);
  });

  it('sets hotel check-in / check-out of a new night only when the hotel carries dates', () => {
    const withDates = { kind: 'pre_night' as const, day: { hotelSelections: [hotel({ checkIn: '2026-05-10', checkOut: '2026-05-11' }), hotel()] } };
    const plan = planAdditions(base, [withDates], '2026-05-10', '2026-05-12');
    expect(plan.days[0].hotelSelections[0].checkIn).toBe('2026-05-09');
    expect(plan.days[0].hotelSelections[0].checkOut).toBe('2026-05-10');
    expect(plan.days[0].hotelSelections[1].checkIn).toBeUndefined();
  });

  it('rejects an empty request and a night without a hotel / an airport day without transport', () => {
    expect(() => planAdditions(base, [], null, null)).toThrow(RevisionValidationError);
    expect(() => normalizeAdditionDay('pre_night', { transportSelections: [transport()] })).toThrow(RevisionValidationError);
    expect(() => normalizeAdditionDay('airport_arrival', { hotelSelections: [hotel()] })).toThrow(RevisionValidationError);
    expect(() => normalizeAdditionDay('nope' as any, {})).toThrow(RevisionValidationError);
  });

  it('forces the marker to match the kind', () => {
    const d = normalizeAdditionDay('airport_arrival', { transportSelections: [transport()], _nightExtension: 'pre' });
    expect(d._nightExtension).toBeUndefined();
    expect(d._airportTransfer).toBe('arrival');
    expect(d.title).toBe('Airport arrival');
  });
});

describe('additional booking: day-number maps', () => {
  const map = new Map([[1, 3], [2, 4]]);

  it('renumbers days', () => {
    expect(renumberDays([{ dayNumber: 1 }, { dayNumber: 2 }, { dayNumber: 9 }], map).map((d) => d.dayNumber)).toEqual([3, 4, 9]);
  });

  it('remaps line status keys and leaves the rest alone', () => {
    expect(remapLineStatusKeys({ 'HOTEL:1:0': 'confirmed', 'TRANSPORT:2:1': 'pending', odd: 'x' }, map)).toEqual({
      'HOTEL:3:0': 'confirmed',
      'TRANSPORT:4:1': 'pending',
      odd: 'x',
    });
    expect(remapLineStatusKeys({ 'HOTEL:7:0': 'x' }, map)).toBeNull();
    expect(remapLineStatusKeys({}, new Map())).toBeNull();
  });

  it('remaps day-keyed objects, lists, costing lines, package offsets and ticketing keys', () => {
    expect(remapDayKeyedObject({ '1': { title: 'a' }, '5': { title: 'b' } }, map)).toEqual({ '3': { title: 'a' }, '5': { title: 'b' } });
    expect(remapDayList([1, 2, 8], map)).toEqual([3, 4, 8]);
    expect(remapCostingDays({ lines: [{ dayNumber: 2 }, { dayNumber: null }] }, map)).toEqual({ lines: [{ dayNumber: 4 }, { dayNumber: null }] });
    expect(remapPackageOffsets([{ dayOffset: 0 }, { dayOffset: 1 }], map)).toEqual([{ dayOffset: 2 }, { dayOffset: 3 }]);
    expect(remapTicketingKey('2:0', map)).toBe('4:0');
    expect(remapTicketingKey('9:0', map)).toBe('9:0');
  });
});
