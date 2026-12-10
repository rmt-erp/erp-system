import 'reflect-metadata';
import { collectVendorLines } from './vendor-email-lines.util';
import { buildStayGroupDetailsHtml } from '../booking-vendor-email.templates';
import { withStayFinalized } from './stay-finalize.util';

const hotel = (extra: Record<string, unknown> = {}) => ({
  vendorId: 'h1',
  vendorName: 'Hotel One',
  _nightRoomsChosen: true,
  _assignedRoomTypes: [
    { roomTypeName: 'Twin', _quantity: 1 },
    { roomTypeName: 'Single', _quantity: 1 },
  ],
  _nightRooms: [
    { roomNo: 1, roomTypeName: 'Twin', paxIds: ['p1', 'p2'] },
    { roomNo: 2, roomTypeName: 'Single', paxIds: [] },
  ],
  ...extra,
});

const booking = (preHotel: any) =>
  ({
    departureDate: '2026-11-10',
    returnDate: '2026-11-13',
    itinerarySnapshot: [
      { dayNumber: 1, _nightExtension: 'pre', hotelSelections: [preHotel] },
      { dayNumber: 2, hotelSelections: [{ vendorId: 'h1', vendorName: 'Hotel One', _assignedRoomTypes: [{ roomTypeName: 'Twin', _quantity: 1 }] }] },
      { dayNumber: 3, hotelSelections: [] },
    ],
  }) as any;

const ctx: any = {
  bookingFileName: 'TRIP',
  bookingReference: 'QT-1',
  paxCount: 3,
  tourLeader: null,
  membersByRoomType: new Map(),
  occupancyByRoomType: new Map(),
  paxNameById: new Map([['p1', 'Asha Rai'], ['p2', 'Binod Rai'], ['p3', 'Chitra Rai']]),
};

const preLine = (b: any) => collectVendorLines(b, 'stay').find((l) => l.nightKind === 'pre')!;

// "Finalize Booking" is switched off for now: whether a night was finalized no longer decides if its table is listed, and
// every row of the Pre / Post night tables carries the name of a group member.
describe('Pre / Post night tables (Finalize Booking switched off)', () => {
  it('not finalized: the night is listed, with only the rows that have a group member name', () => {
    const b = booking(hotel());
    expect(preLine(b).nightRooms).toHaveLength(2);
    const html = buildStayGroupDetailsHtml(collectVendorLines(b, 'stay'), ctx);
    expect(html).toContain('PRE NIGHT');
    expect(html).toContain('Asha Rai');
    expect(html).toContain('Binod Rai');
    // The empty Single room has nobody in it → no row, no block.
    expect(html).not.toContain('SINGLE');
    expect(html).not.toContain('&nbsp;');
    // Pax 3 is not staying this night.
    expect(html).not.toContain('Chitra Rai');
  });

  it('a pax without a name (or an unknown pax id) gets no row', () => {
    const b = booking(hotel({ _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['p1', 'p-unnamed', 'p-gone'] }] }));
    const named: any = { ...ctx, paxNameById: new Map([['p1', 'Asha Rai'], ['p-unnamed', '   ']]) };
    const html = buildStayGroupDetailsHtml(collectVendorLines(b, 'stay'), named);
    expect(html).toContain('Asha Rai');
    expect(html.match(/<tr>/g)).toHaveLength(3); // 2 header rows + 1 member row
    expect(html).not.toContain('>Pax<');
    expect(html).not.toContain('&nbsp;');
  });

  it('a room with no named member at all leaves out the whole table', () => {
    const b = booking(hotel({ _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['p-gone'] }] }));
    const html = buildStayGroupDetailsHtml(collectVendorLines(b, 'stay'), ctx);
    expect(html).not.toContain('PRE NIGHT');
  });

  it('a night whose room list has nobody in it is not listed either', () => {
    const b = booking(hotel({ _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: [] }] }));
    const html = buildStayGroupDetailsHtml(collectVendorLines(b, 'stay'), ctx);
    expect(html).not.toContain('PRE NIGHT');
  });

  it('an older night without any room list keeps the old table (when the rooming list has named members)', () => {
    const { _nightRooms, ...old } = hotel() as any;
    const withMembers: any = { ...ctx, membersByRoomType: new Map([['Twin', ['Asha Rai', 'Binod Rai']], ['Single', []]]) };
    const html = buildStayGroupDetailsHtml(collectVendorLines(booking(old), 'stay'), withMembers);
    expect(html).toContain('PRE NIGHT');
    expect(html).toContain('Asha Rai');
    // The Single room type has no named member in the rooming list → no blank row for it.
    expect(html).not.toContain('SINGLE');
    expect(html).not.toContain('&nbsp;');
  });

  it('an older night without any room list and without named members has no table', () => {
    const { _nightRooms, ...old } = hotel() as any;
    const html = buildStayGroupDetailsHtml(collectVendorLines(booking(old), 'stay'), ctx);
    expect(html).not.toContain('PRE NIGHT');
  });

  it('pre and post nights are both listed, finalized or not', () => {
    const b = booking(withStayFinalized(hotel(), { id: 'u' }));
    b.itinerarySnapshot.push({ dayNumber: 4, _nightExtension: 'post', hotelSelections: [hotel({ _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['p3'] }] })] });
    const html = buildStayGroupDetailsHtml(collectVendorLines(b, 'stay'), ctx);
    expect(html).toContain('PRE NIGHT');
    expect(html).toContain('POST NIGHT');
    expect(html).toContain('Chitra Rai');
  });

  it('finalized: only rooms with pax; pax 3 (not staying) has no row, empty room is gone', () => {
    const line = preLine(booking(withStayFinalized(hotel(), { id: 'u', name: 'Asha' })));
    expect(line.nightRooms).toEqual([{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['p1', 'p2'] }]);
    const html = buildStayGroupDetailsHtml(collectVendorLines(booking(withStayFinalized(hotel(), { id: 'u', name: 'Asha' })), 'stay'), ctx);
    expect(html).toContain('Asha Rai');
    expect(html).toContain('Binod Rai');
    expect(html).not.toContain('Chitra Rai');
    expect(html).not.toContain('SINGLE');
  });

  it('finalized, then a pax changes: it is no longer finalized and lists as before', () => {
    const done = withStayFinalized(hotel(), { id: 'u', name: 'Asha' });
    const changed = { ...done, _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['p1'] }, { roomNo: 2, roomTypeName: 'Single', paxIds: [] }] };
    expect(preLine(booking(changed)).nightRooms).toHaveLength(2);
  });

  it('the main itinerary stay lines are untouched', () => {
    const lines = collectVendorLines(booking(withStayFinalized(hotel(), {})), 'stay');
    expect(lines.find((l) => !l.nightKind)!.nightRooms).toBeNull();
  });
});