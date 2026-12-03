import { RevisionValidationError } from './booking-revision.util';
import {
  additionPaxIds,
  additionalKindOfDay,
  insertionIndex,
  normalizeAdditionDay,
  planAdditions,
  planNightRemovals,
  applyTransferUpdates,
  transferUpdateNotes,
  syncPaxWithRemovals,
  remapCostingDays,
  remapDayKeyedObject,
  remapDayList,
  remapLineStatusKeys,
  remapPackageOffsets,
  remapTicketingKey,
  renumberDays,
  roomTypeIdsByName,
  syncPaxWithAdditions,
  additionDateOf,
  transportFlightPaxIds,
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

describe('additional booking: rooms of a night', () => {
  it('keeps the chosen category, room types and number of rooms on the new night', () => {
    const rooms = [
      { roomTypeName: 'Twin', capacity: 2, _quantity: 2 },
      { roomTypeName: 'Single', capacity: 1, _quantity: 1 },
    ];
    const day = normalizeAdditionDay('pre_night', {
      hotelSelections: [hotel({ selectedInventoryName: 'Deluxe', _assignedRoomTypes: rooms, _assignedRooms: [] })],
    });
    const h = day.hotelSelections[0];
    expect(h.selectedInventoryName).toBe('Deluxe');
    expect(h._assignedRoomTypes).toEqual(rooms);
    expect(h._assignedRooms).toEqual(rooms);
  });

  it('cleans up bad room entries: no name dropped, quantity a whole number from 1 to 50, one entry per type', () => {
    const day = normalizeAdditionDay('post_night', {
      hotelSelections: [
        hotel({
          _assignedRoomTypes: [
            { roomTypeName: '  ', capacity: 2, _quantity: 3 },
            { roomTypeName: 'Twin', capacity: 'x', _quantity: 0 },
            { roomTypeName: 'Twin', capacity: 2, _quantity: 4 },
            { roomTypeName: 'Suite', capacity: 2, _quantity: 999.9 },
            { roomTypeName: 'Single', capacity: 1, _quantity: 'many' },
          ],
        }),
      ],
    });
    expect(day.hotelSelections[0]._assignedRoomTypes).toEqual([
      { roomTypeName: 'Twin', capacity: 1, _quantity: 1 },
      { roomTypeName: 'Suite', capacity: 2, _quantity: 50 },
      { roomTypeName: 'Single', capacity: 1, _quantity: 1 },
    ]);
  });

  it('leaves a hotel without a room list untouched', () => {
    const day = normalizeAdditionDay('pre_night', { hotelSelections: [hotel()] });
    expect(day.hotelSelections[0]._assignedRoomTypes).toBeUndefined();
  });

  it('carries the rooms through planAdditions', () => {
    const rooms = [{ roomTypeName: 'Twin', capacity: 2, _quantity: 2 }];
    const plan = planAdditions(
      [core(1), core(2)],
      [{ kind: 'pre_night', day: { hotelSelections: [hotel({ selectedInventoryName: 'Deluxe', _assignedRoomTypes: rooms })] } }],
      '2026-05-10',
      '2026-05-11',
    );
    expect(plan.days[0].hotelSelections[0]._assignedRoomTypes).toEqual(rooms);
    expect(plan.days[0].hotelSelections[0].selectedInventoryName).toBe('Deluxe');
  });
});

describe('additional booking: the date the user chose', () => {
  const hotel = { vendorId: 'h1', vendorName: 'Hyatt', checkIn: '2027-04-01', checkOut: '2027-04-02' };
  const trip = [{ dayNumber: 1, title: 'Day 1', hotelSelections: [hotel] }];
  const night = (date?: string) => ({
    kind: 'pre_night' as const,
    day: { title: 'Pre-night', hotelSelections: [{ ...hotel }], ...(date ? { _additionalDate: date } : {}) },
  });

  it('puts the hotel check-in / check-out of the night on the chosen date, whatever the date is', () => {
    const plan = planAdditions(trip, [night('2027-02-10')], '2027-04-01', '2027-04-02');
    expect(plan.days[0].hotelSelections[0].checkIn).toBe('2027-02-10');
    expect(plan.days[0].hotelSelections[0].checkOut).toBe('2027-02-11');
    expect(plan.days[0]._additionalDate).toBe('2027-02-10');
  });

  it('keeps the date of its place in the trip when no date was chosen', () => {
    const plan = planAdditions(trip, [night()], '2027-04-01', '2027-04-02');
    expect(plan.days[0].hotelSelections[0].checkIn).toBe('2027-03-31');
    expect(plan.days[0]._additionalDate).toBeUndefined();
  });

  it('refuses a date that is not a real calendar date', () => {
    expect(() => planAdditions(trip, [night('2027-13-45')], '2027-04-01', '2027-04-02')).toThrow(RevisionValidationError);
    expect(additionDateOf({ _additionalDate: '2027-02-30' })).toBeNull();
    expect(additionDateOf({ _additionalDate: '2027-02-28' })).toBe('2027-02-28');
  });

  it('cleans the pax sharing of a night: one entry per room type, a pax once, no empty entries', () => {
    const raw = {
      kind: 'pre_night' as const,
      day: {
        title: 'Pre-night',
        hotelSelections: [
          {
            ...hotel,
            _nightRoomSharing: [
              { roomTypeName: 'Twin', paxIds: ['a', 'a', 'b'] },
              { roomTypeName: 'Twin', paxIds: ['c'] },
              { roomTypeName: '', paxIds: ['d'] },
              { roomTypeName: 'Single', paxIds: [] },
            ],
          },
        ],
      },
    };
    const plan = planAdditions(trip, [raw], '2027-04-01', '2027-04-02');
    expect(plan.days[0].hotelSelections[0]._nightRoomSharing).toEqual([{ roomTypeName: 'Twin', paxIds: ['a', 'b'] }]);
  });

  it('keeps the room-by-room list of a night, refuses a pax in two rooms, and never refuses a room for being too full', () => {
    const twin = { ...hotel, _assignedRoomTypes: [{ roomTypeName: 'Twin', capacity: 2, _quantity: 2 }] };
    const night = (rooms: any[]) => ({ kind: 'pre_night' as const, day: { title: 'Pre-night', hotelSelections: [{ ...twin, _nightRooms: rooms }] } });
    const ok = planAdditions(trip, [night([{ roomNo: 2, roomTypeName: 'Twin', paxIds: ['c'] }, { roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] }])], '2027-04-01', '2027-04-02');
    expect(ok.days[0].hotelSelections[0]._nightRooms).toEqual([
      { roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] },
      { roomNo: 2, roomTypeName: 'Twin', paxIds: ['c'] },
    ]);
    expect(() => planAdditions(trip, [night([{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a'] }, { roomNo: 2, roomTypeName: 'Twin', paxIds: ['a'] }])], '2027-04-01', '2027-04-02')).toThrow(RevisionValidationError);
    // No capacity limit: three pax in a twin is accepted as listed.
    const crowded = planAdditions(trip, [night([{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b', 'c'] }])], '2027-04-01', '2027-04-02');
    expect(crowded.days[0].hotelSelections[0]._nightRooms).toEqual([{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b', 'c'] }]);
    expect(() => planAdditions(trip, [night([{ roomNo: 1, roomTypeName: 'Suite', paxIds: ['a'] }])], '2027-04-01', '2027-04-02')).toThrow(RevisionValidationError);
  });
});

describe('additional booking: each pax\'s flight on an airport transfer', () => {
  const trip = [core(1), core(2)];
  const withFlights = (paxFlights: any, kind: 'airport_arrival' | 'airport_departure' = 'airport_arrival') => ({
    kind,
    day: { title: 'Transfer', transportSelections: [{ ...transport(), _paxFlights: paxFlights }] },
  });
  const flightsOf = (plan: ReturnType<typeof planAdditions>, dayIndex = 0) => plan.days[dayIndex].transportSelections[0]._paxFlights;

  it('keeps a different flight for every pax, tidying the flight number', () => {
    const plan = planAdditions(
      trip,
      [
        withFlights([
          { paxId: 'a', flightNumber: ' qr   647 ', flightDate: '2027-04-12', flightTime: '14:30' },
          { paxId: 'b', flightNumber: 'EK 2512', flightDate: '2027-04-13', flightTime: '09:05' },
          { paxId: 'c' },
        ]),
      ],
      '2027-04-14',
      '2027-04-15',
    );
    expect(flightsOf(plan)).toEqual([
      { paxId: 'a', flightNumber: 'QR 647', flightDate: '2027-04-12', flightTime: '14:30' },
      { paxId: 'b', flightNumber: 'EK 2512', flightDate: '2027-04-13', flightTime: '09:05' },
      { paxId: 'c' },
    ]);
  });

  it('lets pax share a flight (same values on several pax)', () => {
    const same = { flightNumber: 'QR 647', flightDate: '2027-04-12', flightTime: '14:30' };
    const plan = planAdditions(trip, [withFlights([{ paxId: 'a', ...same }, { paxId: 'b', ...same }])], '2027-04-14', '2027-04-15');
    expect(flightsOf(plan).map((e: any) => e.paxId)).toEqual(['a', 'b']);
  });

  it('works the same on an airport departure and leaves a transfer without pax flights untouched', () => {
    const dep = planAdditions(trip, [withFlights([{ paxId: 'a', flightNumber: 'qr 1' }], 'airport_departure')], '2027-04-14', '2027-04-15');
    expect(flightsOf(dep, dep.days.length - 1)).toEqual([{ paxId: 'a', flightNumber: 'QR 1' }]);
    const plain = planAdditions(trip, [airport('airport_arrival')], '2027-04-14', '2027-04-15');
    expect(plain.days[0].transportSelections[0]._paxFlights).toBeUndefined();
  });

  it('drops entries without a pax id and an empty list', () => {
    const plan = planAdditions(trip, [withFlights([{ flightNumber: 'QR 1' }, { paxId: '  ' }])], '2027-04-14', '2027-04-15');
    expect(plan.days[0].transportSelections[0]._paxFlights).toBeUndefined();
  });

  it('refuses a pax with two flights, a bad date, a bad time and a too long flight number', () => {
    const run = (paxFlights: any) => () => planAdditions(trip, [withFlights(paxFlights)], '2027-04-14', '2027-04-15');
    expect(run([{ paxId: 'a', flightNumber: 'QR 1' }, { paxId: 'a', flightNumber: 'QR 2' }])).toThrow(RevisionValidationError);
    expect(run([{ paxId: 'a', flightDate: '2027-13-45' }])).toThrow(RevisionValidationError);
    expect(run([{ paxId: 'a', flightDate: '12/04/2027' }])).toThrow(RevisionValidationError);
    expect(run([{ paxId: 'a', flightTime: '25:00' }])).toThrow(RevisionValidationError);
    expect(run([{ paxId: 'a', flightTime: '9:05' }])).toThrow(RevisionValidationError);
    expect(run([{ paxId: 'a', flightNumber: 'X'.repeat(21) }])).toThrow(RevisionValidationError);
  });

  it('lists the pax placed on a transfer and, with rooms, on a whole addition', () => {
    const plan = planAdditions(trip, [withFlights([{ paxId: 'a' }, { paxId: 'b' }])], '2027-04-14', '2027-04-15');
    expect(transportFlightPaxIds(plan.days[0])).toEqual(['a', 'b']);
    expect(additionPaxIds(plan.days[0])).toEqual(['a', 'b']);
    const twin = { ...hotel(), _assignedRoomTypes: [{ roomTypeName: 'Twin', capacity: 2, _quantity: 1 }] };
    const nightPlan = planAdditions(
      trip,
      [{ kind: 'pre_night' as const, day: { title: 'Pre', hotelSelections: [{ ...twin, _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['c', 'd'] }] }] } }],
      '2027-04-14',
      '2027-04-15',
    );
    expect(additionPaxIds(nightPlan.days[0])).toEqual(['c', 'd']);
  });
});

describe('additional booking: writing rooms and flights onto the pax', () => {
  const TWIN = '11111111-1111-4111-8111-111111111111';
  const paxList = () => [
    { id: 'a', label: '1', paxName: 'Asha', roomTypeId: TWIN, roomTypeName: 'Twin' },
    { id: 'b', label: '2', paxName: 'Bimal', roomTypeId: TWIN, roomTypeName: 'Twin' },
    { id: 'c', label: '3', paxName: 'Chen', roomTypeId: null, roomTypeName: null },
  ];
  const flightDay = (kind: 'airport_arrival' | 'airport_departure', flights: any[]) => ({
    kind,
    day: { title: kind, transportSelections: [{ ...transport(), _paxFlights: flights }] },
  });
  const run = (additions: any[], pax: any[] = paxList()) => {
    const plan = planAdditions([core(1), core(2)], additions, '2027-04-10', '2027-04-11');
    return { plan, sync: syncPaxWithAdditions(pax, plan.days, plan.newDayNumbers) };
  };

  it('saves each pax\'s own arrival flight on the pax', () => {
    const { sync } = run([
      flightDay('airport_arrival', [
        { paxId: 'a', flightNumber: 'qr  647', flightDate: '2027-04-09', flightTime: '14:30' },
        { paxId: 'b', flightNumber: 'EK 2512', flightDate: '2027-04-09', flightTime: '09:05' },
      ]),
    ]);
    expect(sync.changed).toBe(true);
    const [a, b, c] = sync.paxDetails;
    expect(a).toMatchObject({ flightNumber: 'QR 647', flightDate: '2027-04-09', flightTime: '14:30' });
    expect(b).toMatchObject({ flightNumber: 'EK 2512', flightTime: '09:05' });
    expect(c.flightNumber).toBeUndefined(); // not on the transfer → untouched
  });

  it('replaces the whole old flight, never mixing an old date with a new number', () => {
    const pax = paxList();
    (pax[0] as any).flightDate = '2027-01-01';
    (pax[0] as any).flightTime = '08:00';
    const { sync } = run([flightDay('airport_arrival', [{ paxId: 'a', flightNumber: 'QR 647' }])], pax);
    expect(sync.paxDetails[0].flightNumber).toBe('QR 647');
    expect(sync.paxDetails[0].flightDate).toBeUndefined();
    expect(sync.paxDetails[0].flightTime).toBeUndefined();
  });

  it('keeps arrival and departure flights apart: a departure goes to its own slot and never replaces the arrival flight', () => {
    const { sync } = run([
      flightDay('airport_departure', [
        { paxId: 'a', flightNumber: 'QR 648', flightDate: '2027-04-12', flightTime: '20:00' },
        { paxId: 'b', flightNumber: 'QR 648', flightDate: '2027-04-12', flightTime: '20:00' },
      ]),
      flightDay('airport_arrival', [{ paxId: 'a', flightNumber: 'QR 647', flightDate: '2027-04-09', flightTime: '14:30' }]),
    ]);
    // a: has both flights, whatever the order of the additions
    expect(sync.paxDetails[0]).toMatchObject({ flightNumber: 'QR 647', flightDate: '2027-04-09', flightTime: '14:30' });
    expect(sync.paxDetails[0]).toMatchObject({ departureFlightNumber: 'QR 648', departureFlightDate: '2027-04-12', departureFlightTime: '20:00' });
    // b: only a departure → the arrival flight stays empty
    expect(sync.paxDetails[1]).toMatchObject({ departureFlightNumber: 'QR 648', departureFlightDate: '2027-04-12', departureFlightTime: '20:00' });
    expect(sync.paxDetails[1].flightNumber).toBeUndefined();
    expect(sync.paxDetails[1].flightDate).toBeUndefined();
    expect(sync.paxDetails[1].flightTime).toBeUndefined();
  });

  it('adding a departure leaves an existing arrival flight untouched', () => {
    const pax = paxList();
    (pax[0] as any).flightNumber = 'QR 647';
    (pax[0] as any).flightDate = '2027-04-09';
    const { sync } = run([flightDay('airport_departure', [{ paxId: 'a', flightNumber: 'QR 648' }])], pax);
    expect(sync.paxDetails[0].flightNumber).toBe('QR 647');
    expect(sync.paxDetails[0].flightDate).toBe('2027-04-09');
    expect(sync.paxDetails[0].departureFlightNumber).toBe('QR 648');
    expect(sync.changed).toBe(true);
  });

  it('adding an arrival leaves an existing departure flight untouched', () => {
    const pax = paxList();
    (pax[0] as any).departureFlightNumber = 'QR 648';
    (pax[0] as any).departureFlightDate = '2027-04-12';
    const { sync } = run([flightDay('airport_arrival', [{ paxId: 'a', flightNumber: 'QR 647' }])], pax);
    expect(sync.paxDetails[0].departureFlightNumber).toBe('QR 648');
    expect(sync.paxDetails[0].departureFlightDate).toBe('2027-04-12');
    expect(sync.paxDetails[0].flightNumber).toBe('QR 647');
  });

  it('replaces the whole old departure flight, never mixing an old date with a new number', () => {
    const pax = paxList();
    (pax[0] as any).departureFlightDate = '2027-01-01';
    (pax[0] as any).departureFlightTime = '08:00';
    const { sync } = run([flightDay('airport_departure', [{ paxId: 'a', flightNumber: 'QR 648' }])], pax);
    expect(sync.paxDetails[0].departureFlightNumber).toBe('QR 648');
    expect(sync.paxDetails[0].departureFlightDate).toBeUndefined();
    expect(sync.paxDetails[0].departureFlightTime).toBeUndefined();
  });

  it('saves the pre night rooms on the pax, with the room type id the booking already knows', () => {
    const { sync, plan } = run([
      {
        kind: 'pre_night',
        day: {
          title: 'Pre',
          hotelSelections: [
            hotel({
              _assignedRoomTypes: [{ roomTypeName: 'Twin', capacity: 2, _quantity: 1 }, { roomTypeName: 'Single', capacity: 1, _quantity: 1 }],
              _nightRooms: [
                { roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] },
                { roomNo: 2, roomTypeName: 'Single', paxIds: ['c'] },
              ],
            }),
          ],
        },
      },
    ]);
    const [a, b, c] = sync.paxDetails;
    expect(a.preNight).toEqual({ stay: true, roomNo: 1, roomTypeId: TWIN, roomTypeName: 'Twin' });
    expect(b.preNight.roomNo).toBe(1); // same room number = shared room
    expect(c.preNight).toEqual({ stay: true, roomNo: 2, roomTypeId: null, roomTypeName: 'Single' });
    expect(a.postNight).toBeUndefined();
    expect(sync.notes.get(plan.newDayNumbers[0])?.length).toBe(3);
  });

  it('a post night only touches postNight, and a pax not placed in a room is untouched', () => {
    const { sync } = run([
      {
        kind: 'post_night',
        day: {
          title: 'Post',
          hotelSelections: [hotel({ _assignedRoomTypes: [{ roomTypeName: 'Twin', capacity: 2, _quantity: 1 }], _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a'] }] })],
        },
      },
    ]);
    expect(sync.paxDetails[0].postNight.stay).toBe(true);
    expect(sync.paxDetails[0].preNight).toBeUndefined();
    expect(sync.paxDetails[1].postNight).toBeUndefined();
  });

  it('numbers new rooms after the rooms of pax that keep an earlier stay', () => {
    const pax = paxList();
    (pax[2] as any).preNight = { stay: true, roomNo: 1, roomTypeId: null, roomTypeName: 'Single' };
    const { sync } = run([
      {
        kind: 'pre_night',
        day: { title: 'Pre', hotelSelections: [hotel({ _assignedRoomTypes: [{ roomTypeName: 'Twin', capacity: 2, _quantity: 1 }], _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] }] })] },
      },
    ], pax);
    expect(sync.paxDetails[2].preNight.roomNo).toBe(1);
    expect(sync.paxDetails[0].preNight.roomNo).toBe(2);
    expect(sync.paxDetails[1].preNight.roomNo).toBe(2);
  });

  it('does nothing without pax, and does not mutate its input', () => {
    const plan = planAdditions([core(1)], [flightDay('airport_arrival', [{ paxId: 'a', flightNumber: 'QR 1' }])], null, null);
    expect(syncPaxWithAdditions([], plan.days, plan.newDayNumbers).changed).toBe(false);
    const pax = paxList();
    const copy = JSON.stringify(pax);
    syncPaxWithAdditions(pax, plan.days, plan.newDayNumbers);
    expect(JSON.stringify(pax)).toBe(copy);
  });

  it('finds a room type id by name from the pax and the room assignments', () => {
    const m = roomTypeIdsByName(paxList(), [{ roomTypeName: 'Double', roomTypeId: '22222222-2222-4222-8222-222222222222' }]);
    expect(m.get('Twin')).toBe(TWIN);
    expect(m.get('Double')).toBe('22222222-2222-4222-8222-222222222222');
  });
});

describe('additional booking: removing saved pre / post nights', () => {
  const pre = (n: number) => ({ dayNumber: n, title: 'Pre', _nightExtension: 'pre', hotelSelections: [hotel()] });
  const post = (n: number) => ({ dayNumber: n, title: 'Post', _nightExtension: 'post', hotelSelections: [hotel()] });
  // pre night (1), original 2..4, post night (5)
  const days = [pre(1), core(2), core(3), core(4), post(5)];

  it('takes a pre night out and renumbers the days that stay', () => {
    const removal = planNightRemovals(days, [1]);
    expect(removal.removed.map((r) => [r.dayNumber, r.kind])).toEqual([[1, 'pre_night']]);
    expect(removal.frontRemoved).toBe(1);
    expect(removal.backRemoved).toBe(0);
    const plan = planAdditions(removal.days, [], '2026-05-09', '2026-05-13', { allowEmpty: true, removedFront: 1, removedBack: 0 });
    expect(plan.days.map((d) => d.dayNumber)).toEqual([1, 2, 3, 4]);
    expect([...plan.mapping.entries()]).toEqual([[2, 1], [3, 2], [4, 3], [5, 4]]);
    // the trip starts one day later again
    expect(plan.departureDate).toBe('2026-05-10');
    expect(plan.returnDate).toBe('2026-05-13');
    expect(plan.frontDelta).toBe(-1);
  });

  it('a post night removal moves nothing and pulls the return date back', () => {
    const removal = planNightRemovals(days, [5]);
    const plan = planAdditions(removal.days, [], '2026-05-09', '2026-05-13', { allowEmpty: true, removedFront: 0, removedBack: 1 });
    expect(plan.mapping.size).toBe(0);
    expect(plan.returnDate).toBe('2026-05-12');
    expect(plan.backDelta).toBe(-1);
  });

  it('editing = remove + add in one plan: dates and numbers come out right', () => {
    const removal = planNightRemovals(days, [1]);
    const plan = planAdditions(removal.days, [night('pre_night')], '2026-05-09', '2026-05-13', { removedFront: 1, removedBack: 0 });
    expect(plan.days.map((d) => d.dayNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(plan.newDayNumbers).toEqual([1]);
    expect(plan.departureDate).toBe('2026-05-09'); // unchanged: one out, one in
    expect(plan.frontDelta).toBe(0);
  });

  it('refuses an original day, a missing day and a bad number', () => {
    expect(() => planNightRemovals(days, [3])).toThrow(RevisionValidationError);
    expect(() => planNightRemovals(days, [99])).toThrow(/not in this booking/);
    expect(() => planNightRemovals(days, [0])).toThrow(RevisionValidationError);
    expect(() => planNightRemovals(days, ['x'])).toThrow(RevisionValidationError);
    expect(() => planNightRemovals(days, [3])).toThrow(/cannot be removed here/);
  });

  it('takes an airport arrival / departure out too, and moves the travel dates like a pre / post night', () => {
    const arrival = { dayNumber: 1, _airportTransfer: 'arrival', title: 'A', transportSelections: [transport()] };
    const departure = { dayNumber: 7, _airportTransfer: 'departure', title: 'D', transportSelections: [transport()] };
    const withAirport = [arrival, ...days.map((d) => ({ ...d, dayNumber: d.dayNumber + 1 })), departure];

    const front = planNightRemovals(withAirport, [1]);
    expect(front.removed.map((r) => [r.dayNumber, r.kind])).toEqual([[1, 'airport_arrival']]);
    expect(front.frontRemoved).toBe(1);
    expect(front.backRemoved).toBe(0);
    const frontPlan = planAdditions(front.days, [], '2026-05-09', '2026-05-13', { allowEmpty: true, removedFront: front.frontRemoved, removedBack: front.backRemoved });
    expect(frontPlan.days.map((d) => d.dayNumber)).toEqual([1, 2, 3, 4, 5, 6]); // 7 days → 6 after the arrival is gone
    expect(frontPlan.departureDate).toBe('2026-05-10');

    const back = planNightRemovals(withAirport, [7]);
    expect(back.removed.map((r) => r.kind)).toEqual(['airport_departure']);
    expect(back.backRemoved).toBe(1);
    expect(back.frontRemoved).toBe(0);
    const backPlan = planAdditions(back.days, [], '2026-05-09', '2026-05-13', { allowEmpty: true, removedFront: 0, removedBack: 1 });
    expect(backPlan.mapping.size).toBe(0);
    expect(backPlan.returnDate).toBe('2026-05-12');
  });

  it('editing a transfer = remove it + add its new version: dates and numbers do not move', () => {
    const arrival = { dayNumber: 1, _airportTransfer: 'arrival', title: 'A', _additionalDate: '2026-05-08', transportSelections: [transport()] };
    const current = [arrival, ...days.map((d) => ({ ...d, dayNumber: d.dayNumber + 1 }))];
    const removal = planNightRemovals(current, [1]);
    const plan = planAdditions(removal.days, [airport('airport_arrival')], '2026-05-08', '2026-05-13', { removedFront: removal.frontRemoved, removedBack: removal.backRemoved });
    expect(plan.frontDelta).toBe(0);
    expect(plan.departureDate).toBe('2026-05-08');
    expect(plan.newDayNumbers).toEqual([1]);
  });

  it('listing a day twice removes it once', () => {
    expect(planNightRemovals(days, [1, 1]).removed).toHaveLength(1);
  });

  it('clears the stay of pax who were only in the removed night, and keeps the others', () => {
    const roomed = (n: number, ids: string[]) => ({
      ...pre(n),
      hotelSelections: [hotel({ _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ids }] })],
    });
    const removedDay = roomed(1, ['a', 'b']);
    const keptDay = { ...roomed(2, ['b']), dayNumber: 2 };
    const pax = [
      { id: 'a', paxName: 'A', preNight: { stay: true, roomNo: 1, roomTypeName: 'Twin', roomTypeId: null } },
      { id: 'b', paxName: 'B', preNight: { stay: true, roomNo: 1, roomTypeName: 'Twin', roomTypeId: null } },
      { id: 'c', paxName: 'C' },
    ];
    const r = syncPaxWithRemovals(pax, [removedDay], [keptDay, core(3)]);
    expect(r.changed).toBe(true);
    expect(r.paxDetails[0].preNight.stay).toBe(false);
    expect(r.paxDetails[1].preNight.stay).toBe(true);
    expect(r.paxDetails[2].preNight).toBeUndefined();
  });

  it('when no pre night is left, every pax stay of that kind is cleared', () => {
    const pax = [{ id: 'a', preNight: { stay: true, roomNo: 1 }, postNight: { stay: true, roomNo: 1 } }];
    const r = syncPaxWithRemovals(pax, [pre(1)], [core(2)]);
    expect(r.paxDetails[0].preNight.stay).toBe(false);
    expect(r.paxDetails[0].postNight.stay).toBe(true);
  });
});


describe('additional booking: nights go by date inside their run', () => {
  const dated = (kind: 'pre' | 'post', n: number, date: string) => ({
    dayNumber: n,
    title: `${kind} ${date}`,
    _nightExtension: kind,
    _additionalDate: date,
    hotelSelections: [hotel()],
  });
  const nightOn = (kind: 'pre_night' | 'post_night', date: string) => ({
    kind,
    day: { title: 'Night', _additionalDate: date, hotelSelections: [hotel()] },
  });

  it('an edited pre night keeps its place: removed, re-added on its date, between the others', () => {
    const days = [dated('pre', 1, '2027-04-10'), dated('pre', 2, '2027-04-11'), dated('pre', 3, '2027-04-12'), core(4), core(5)];
    const removal = planNightRemovals(days, [2]);
    const plan = planAdditions(removal.days, [nightOn('pre_night', '2027-04-11')], '2027-04-13', '2027-04-14', { removedFront: 1 });
    expect(plan.days.map((d) => d._additionalDate ?? null).slice(0, 3)).toEqual(['2027-04-10', '2027-04-11', '2027-04-12']);
    expect(plan.newDayNumbers).toEqual([2]);
  });

  it('a new pre night on an earlier date goes in front of the later ones', () => {
    const days = [dated('pre', 1, '2027-04-11'), core(2)];
    const plan = planAdditions(days, [nightOn('pre_night', '2027-04-10')], '2027-04-12', '2027-04-13');
    expect(plan.days.map((d) => d._additionalDate ?? null).slice(0, 2)).toEqual(['2027-04-10', '2027-04-11']);
  });

  it('post nights are ordered by date too, and a later date goes last', () => {
    const days = [core(1), dated('post', 2, '2027-04-14'), dated('post', 3, '2027-04-16')];
    const mid = planAdditions(days, [nightOn('post_night', '2027-04-15')], '2027-04-12', '2027-04-13');
    expect(mid.days.slice(1).map((d) => d._additionalDate)).toEqual(['2027-04-14', '2027-04-15', '2027-04-16']);
    const last = planAdditions(days, [nightOn('post_night', '2027-04-20')], '2027-04-12', '2027-04-13');
    expect(last.days.slice(1).map((d) => d._additionalDate)).toEqual(['2027-04-14', '2027-04-16', '2027-04-20']);
  });

  it('nights without a recorded date never decide, and an undated addition still goes last', () => {
    const days = [{ dayNumber: 1, title: 'old pre', _nightExtension: 'pre', hotelSelections: [hotel()] }, core(2)];
    const plan = planAdditions(days, [nightOn('pre_night', '2027-04-10')], '2027-04-12', '2027-04-13');
    expect(plan.days[1]._additionalDate).toBe('2027-04-10');
    const noDate = planAdditions([dated('pre', 1, '2027-04-11'), core(2)], [night('pre_night')], '2027-04-12', '2027-04-13');
    expect(noDate.days[1]._nightExtension).toBe('pre');
    expect(noDate.days[1]._additionalDate).toBeUndefined();
  });
});

describe('additional booking: who takes a saved airport transfer', () => {
  const line = (extra: any = {}) => ({ ...transport(), ...extra });
  const arrival = (n: number, extra: any = {}) => ({ dayNumber: n, title: 'A', _airportTransfer: 'arrival', transportSelections: [line(extra)] });
  const ids = new Set(['a', 'b', 'c']);

  it('puts pax on a transfer with their own flights and fills the line flight when everyone shares one', () => {
    const days = [arrival(1), core(2)];
    const res = applyTransferUpdates(
      days,
      [{ dayNumber: 1, paxFlights: [{ paxId: 'a', flightNumber: 'qr  647', flightDate: '2027-04-12', flightTime: '14:30' }, { paxId: 'b', flightNumber: 'QR 647', flightDate: '2027-04-12', flightTime: '14:30' }] }],
      ids,
    );
    const l = res.days[0].transportSelections[0];
    expect(l._paxFlights.map((e: any) => e.paxId)).toEqual(['a', 'b']);
    expect(l._paxFlights[0].flightNumber).toBe('QR 647');
    expect(l.flightNumber).toBe('QR 647');
    expect(res.changes).toHaveLength(1);
    expect(res.changes[0].kind).toBe('airport_arrival');
    // the transfer itself is untouched, and so is the input
    expect(l.serviceId).toBe('t1');
    expect(days[0].transportSelections[0]._paxFlights).toBeUndefined();
  });

  it('clears the line flight when pax fly different flights, and drops the list when nobody is left', () => {
    const days = [arrival(1, { flightNumber: 'OLD 1', _paxFlights: [{ paxId: 'a', flightNumber: 'OLD 1' }] })];
    const two = applyTransferUpdates(days, [{ dayNumber: 1, paxFlights: [{ paxId: 'a', flightNumber: 'QR 1' }, { paxId: 'b', flightNumber: 'QR 2' }] }], ids);
    expect(two.days[0].transportSelections[0].flightNumber).toBeUndefined();
    expect(two.days[0].transportSelections[0]._paxFlights).toHaveLength(2);

    const none = applyTransferUpdates(days, [{ dayNumber: 1, paxFlights: [] }], ids);
    expect(none.days[0].transportSelections[0]._paxFlights).toBeUndefined();
    expect(none.changes[0].after.size).toBe(0);
    expect(none.changes[0].before.has('a')).toBe(true);
  });

  it('refuses a night, a missing day, a pax that is not on the booking, a pax listed twice and a day listed twice', () => {
    const days = [arrival(1), { dayNumber: 2, _nightExtension: 'pre', hotelSelections: [hotel()] }];
    expect(() => applyTransferUpdates(days, [{ dayNumber: 2, paxFlights: [] }], ids)).toThrow(RevisionValidationError);
    expect(() => applyTransferUpdates(days, [{ dayNumber: 9, paxFlights: [] }], ids)).toThrow(RevisionValidationError);
    expect(() => applyTransferUpdates(days, [{ dayNumber: 1, paxFlights: [{ paxId: 'zzz' }] }], ids)).toThrow(/not on this booking/);
    expect(() => applyTransferUpdates(days, [{ dayNumber: 1, paxFlights: [{ paxId: 'a' }, { paxId: 'a' }] }], ids)).toThrow(/more than one flight/);
    expect(() => applyTransferUpdates(days, [{ dayNumber: 1, paxFlights: [] }, { dayNumber: 1, paxFlights: [] }], ids)).toThrow(/more than once/);
    expect(() => applyTransferUpdates(days, [{ dayNumber: 1, paxFlights: [{ paxId: 'a', flightTime: '25:99' }] }], ids)).toThrow(/invalid time/);
  });

  it('describes who was put on, taken off, and whose flight changed', () => {
    const days = [arrival(1, { _paxFlights: [{ paxId: 'a', flightNumber: 'QR 1' }, { paxId: 'b', flightNumber: 'QR 2' }] })];
    const res = applyTransferUpdates(days, [{ dayNumber: 1, paxFlights: [{ paxId: 'a', flightNumber: 'QR 9' }, { paxId: 'c', flightNumber: 'QR 3' }] }], ids);
    const notes = transferUpdateNotes(res.changes[0], [{ id: 'a', label: '1', paxName: 'Asha' }, { id: 'b', label: '2' }, { id: 'c', label: '3' }]);
    expect(notes).toEqual([
      'Asha: airport arrival flight QR 9',
      'Pax 3: put on the airport arrival · QR 3',
      'Pax 2: taken off the airport arrival',
    ]);
  });

  it('flows into the pax details like a new transfer (the flight of the pax who were put on)', () => {
    const pax = [{ id: 'a', label: '1' }, { id: 'b', label: '2' }];
    const days = [arrival(1)];
    const res = applyTransferUpdates(days, [{ dayNumber: 1, paxFlights: [{ paxId: 'a', flightNumber: 'QR 5', flightDate: '2027-04-12', flightTime: '09:15' }] }], ids);
    const sync = syncPaxWithAdditions(pax, res.days, [1]);
    expect(sync.changed).toBe(true);
    expect(sync.paxDetails[0]).toMatchObject({ flightNumber: 'QR 5', flightDate: '2027-04-12', flightTime: '09:15' });
    expect(sync.paxDetails[1].flightNumber).toBeUndefined();
  });
});