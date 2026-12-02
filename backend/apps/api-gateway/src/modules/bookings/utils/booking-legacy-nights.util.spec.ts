import { canonicalizeLegacyNights, hasLegacyNights, isNewShape } from './booking-legacy-nights.util';
import { remapLineStatusKeys, remapPackageOffsets } from './booking-additional.util';

const hotel = (name = 'Hyatt') => ({ vendorId: `h-${name}`, vendorName: name });
const core = (n: number, extra: any = {}) => ({
  dayNumber: n,
  title: `Day ${n}`,
  activities: [],
  images: [],
  hotelSelections: n < 3 ? [hotel()] : [],
  transportSelections: [],
  airlineSelections: [],
  guideSelections: [],
  permitSelections: [],
  activitySelections: [],
  activitySupplierSelections: [],
  packageItineraryId: 'pkg-1',
  packageTitle: 'Nepal',
  ...extra,
});
const nightDay = (kind: 'pre' | 'post', n: number) => ({
  dayNumber: n,
  title: `${kind === 'pre' ? 'Pre' : 'Post'}-night · Hyatt`,
  activities: [],
  images: [],
  hotelSelections: [hotel()],
  transportSelections: [],
  airlineSelections: [],
  guideSelections: [],
  permitSelections: [],
  activitySelections: [],
  activitySupplierSelections: [],
  _nightExtension: kind,
});
const blank = (n: number) => ({ dayNumber: n, title: 'Pre-night stay' });

describe('hasLegacyNights / isNewShape', () => {
  it('is true for nights kept in addedItems', () => {
    expect(hasLegacyNights({ 1: nightDay('pre', 1), _insertedDayNumbers: [1] }, [core(1)])).toBe(true);
  });
  it('is false once the booking is in the Edit page shape', () => {
    const added = { _editor: { version: 2, originalDays: [] }, 1: nightDay('pre', 1) };
    expect(isNewShape(added, [core(1)])).toBe(true);
    expect(hasLegacyNights(added, [core(1)])).toBe(false);
  });
  it('is false when addedItems has no night', () => {
    expect(hasLegacyNights({ 2: { dayNumber: 2, hotelSelections: [hotel('X')] } }, [core(1), core(2)])).toBe(false);
    expect(hasLegacyNights({}, [core(1)])).toBe(false);
    expect(hasLegacyNights(null, [core(1)])).toBe(false);
  });
});

describe('canonicalizeLegacyNights', () => {
  const trip = [core(1), core(2), core(3), core(4)];

  it('post night only: appended, tagged, nothing renumbered', () => {
    const r = canonicalizeLegacyNights({
      itinerarySnapshot: trip,
      addedItems: { 5: nightDay('post', 5) },
      departureDate: '2027-04-01',
      returnDate: '2027-04-05',
      originalItineraryIds: ['pkg-1'],
    });
    expect(r.status).toBe('converted');
    if (r.status !== 'converted') return;
    expect(r.days.map((d) => d.dayNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(r.days[4]._nightExtension).toBe('post');
    expect(r.days.slice(0, 4).every((d) => !d._nightExtension)).toBe(true);
    expect(r.mapping.size).toBe(0);
    expect(r.postNights).toBe(1);
    expect(r.preNights).toBe(0);
  });

  it('pre nights: put in front, tagged, original days move later and the map says how', () => {
    const r = canonicalizeLegacyNights({
      itinerarySnapshot: trip,
      addedItems: { 1: nightDay('pre', 1), 2: nightDay('pre', 2), _insertedDayNumbers: [1, 2] },
      departureDate: '2027-03-30',
      returnDate: '2027-04-04',
      originalItineraryIds: ['pkg-1'],
    });
    expect(r.status).toBe('converted');
    if (r.status !== 'converted') return;
    expect(r.days.map((d) => d.dayNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r.days.map((d) => d._nightExtension ?? null)).toEqual(['pre', 'pre', null, null, null, null]);
    expect(r.days.slice(2).map((d) => d.title)).toEqual(['Day 1', 'Day 2', 'Day 3', 'Day 4']);
    expect([...r.mapping.entries()]).toEqual([[1, 3], [2, 4], [3, 5], [4, 6]]);
    expect(r.preNights).toBe(2);
  });

  it('pre + post nights together, plus an extra item added to an original day', () => {
    // New Booking numbering: 2 pre nights, then Day 1..4 become 3..6, post night is 7. The extra hotel sits on new Day 4.
    const extra = { dayNumber: 4, hotelSelections: [hotel('Extra')], transportSelections: [], airlineSelections: [], guideSelections: [], permitSelections: [], activitySelections: [], activitySupplierSelections: [] };
    const r = canonicalizeLegacyNights({
      itinerarySnapshot: trip,
      addedItems: { 1: nightDay('pre', 1), 2: nightDay('pre', 2), 4: extra, 7: nightDay('post', 7), _insertedDayNumbers: [1, 2] },
      departureDate: '2027-03-30',
      returnDate: '2027-04-05',
      originalItineraryIds: ['pkg-1'],
    });
    expect(r.status).toBe('converted');
    if (r.status !== 'converted') return;
    expect(r.days).toHaveLength(7);
    expect(r.days.map((d) => d._nightExtension ?? null)).toEqual(['pre', 'pre', null, null, null, null, 'post']);
    // new Day 4 = original Day 2, which had a hotel; the extra hotel is added on top of it.
    expect(r.days[3].title).toBe('Day 2');
    expect(r.days[3].hotelSelections.map((h: any) => h.vendorName)).toEqual(['Hyatt', 'Extra']);
    expect(r.preNights).toBe(2);
    expect(r.postNights).toBe(1);
  });

  it('drops blank placeholder days that only exist because the dates are longer, but only at the end', () => {
    const r = canonicalizeLegacyNights({
      itinerarySnapshot: trip,
      addedItems: { 5: nightDay('post', 5) },
      departureDate: '2027-04-01',
      returnDate: '2027-04-12',
    });
    expect(r.status).toBe('converted');
    if (r.status !== 'converted') return;
    expect(r.days).toHaveLength(5);
  });

  it('writes the Edit page shape and keeps the baseline', () => {
    const r = canonicalizeLegacyNights({
      itinerarySnapshot: trip,
      addedItems: { 5: nightDay('post', 5) },
      originalItineraryIds: ['pkg-1', 'pkg-2'],
      departureDate: '2027-04-01',
      returnDate: '2027-04-05',
    });
    expect(r.status).toBe('converted');
    if (r.status !== 'converted') return;
    expect(isNewShape(r.addedItems, r.days)).toBe(true);
    expect(r.addedItems._editor.originalItineraryIds).toEqual(['pkg-1', 'pkg-2']);
    expect(r.addedItems._editor.originalDays).toEqual(r.days);
    expect(JSON.stringify(r.days)).not.toContain('__old');
    expect(JSON.stringify(r.days)).not.toContain('__implied');
  });

  it('never mutates its input', () => {
    const snap = JSON.parse(JSON.stringify(trip));
    const added = { 1: nightDay('pre', 1), _insertedDayNumbers: [1] };
    const addedCopy = JSON.parse(JSON.stringify(added));
    canonicalizeLegacyNights({ itinerarySnapshot: snap, addedItems: added, departureDate: '2027-03-31', returnDate: '2027-04-04' });
    expect(snap).toEqual(trip);
    expect(added).toEqual(addedCopy);
  });

  it('is skipped (left untouched) when it is not an old-shape booking with nights', () => {
    expect(canonicalizeLegacyNights({ itinerarySnapshot: trip, addedItems: {} })).toEqual({ status: 'skipped', reason: 'not-legacy' });
    expect(canonicalizeLegacyNights({ itinerarySnapshot: trip, addedItems: { _editor: { version: 2 }, 5: nightDay('post', 5) } })).toEqual({
      status: 'skipped',
      reason: 'not-legacy',
    });
  });

  it('is skipped when it has persisted deleted days, no days, corrupt days or odd day numbers', () => {
    const added = { 5: nightDay('post', 5) };
    expect(canonicalizeLegacyNights({ itinerarySnapshot: trip, addedItems: added, deletedDayNumbers: [2] })).toEqual({ status: 'skipped', reason: 'has-deleted-days' });
    expect(canonicalizeLegacyNights({ itinerarySnapshot: [], addedItems: added })).toEqual({ status: 'skipped', reason: 'no-days' });
    expect(canonicalizeLegacyNights({ itinerarySnapshot: [[], []] as any, addedItems: added })).toEqual({ status: 'skipped', reason: 'corrupt-days' });
    expect(canonicalizeLegacyNights({ itinerarySnapshot: [{ dayNumber: 'x' }] as any, addedItems: added })).toEqual({ status: 'skipped', reason: 'bad-day-numbers' });
  });

  it('its map moves statuses and package offsets exactly like an additional booking does', () => {
    const r = canonicalizeLegacyNights({
      itinerarySnapshot: trip,
      addedItems: { 1: nightDay('pre', 1), _insertedDayNumbers: [1] },
      departureDate: '2027-03-31',
      returnDate: '2027-04-04',
    });
    expect(r.status).toBe('converted');
    if (r.status !== 'converted') return;
    expect(remapLineStatusKeys({ 'HTL:1:0': 'confirmed', 'HTL:2:0': 'pending' }, r.mapping)).toEqual({ 'HTL:2:0': 'confirmed', 'HTL:3:0': 'pending' });
    expect(remapPackageOffsets([{ dayOffset: 0 }, { dayOffset: 2 }], r.mapping)).toEqual([{ dayOffset: 1 }, { dayOffset: 3 }]);
  });

  it('the pre-night tag is what the Itinerary tab splits on', () => {
    const r = canonicalizeLegacyNights({
      itinerarySnapshot: trip,
      addedItems: { 1: nightDay('pre', 1), 6: nightDay('post', 6), _insertedDayNumbers: [1] },
      departureDate: '2027-03-31',
      returnDate: '2027-04-05',
    });
    if (r.status !== 'converted') throw new Error('expected converted');
    const main = r.days.filter((d) => !d._nightExtension);
    const additional = r.days.filter((d) => d._nightExtension);
    expect(main).toHaveLength(4);
    expect(additional.map((d) => d._nightExtension)).toEqual(['pre', 'post']);
    // blank() is the placeholder the New Booking page sends in its own preview only; it never reaches the server.
    expect(blank(1).title).toBe('Pre-night stay');
  });
});