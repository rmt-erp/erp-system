import {
  activeStayFinalization,
  finalizedNightRooms,
  nightHasPax,
  nightRoomsSignature,
  withoutStayFinalized,
  withStayFinalized,
} from './stay-finalize.util';

const hotel = (rooms: any[]) => ({ vendorId: 'v1', vendorName: 'Hotel', _nightRooms: rooms });

describe('stay-finalize.util', () => {
  const rooms = [
    { roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] },
    { roomNo: 2, roomTypeName: 'Single', paxIds: ['c'] },
  ];

  it('signature ignores room numbers, room order and pax order', () => {
    const shuffled = [
      { roomNo: 7, roomTypeName: 'Single', paxIds: ['c'] },
      { roomNo: 3, roomTypeName: 'Twin', paxIds: ['b', 'a'] },
    ];
    expect(nightRoomsSignature(shuffled)).toBe(nightRoomsSignature(rooms));
  });

  it('signature changes when a pax or a room type changes', () => {
    expect(nightRoomsSignature([{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a'] }])).not.toBe(
      nightRoomsSignature([{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] }]),
    );
    expect(nightRoomsSignature([{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a'] }])).not.toBe(
      nightRoomsSignature([{ roomNo: 1, roomTypeName: 'Double', paxIds: ['a'] }]),
    );
  });

  it('a line is finalized only while its rooms still match', () => {
    const done = withStayFinalized(hotel(rooms), { id: 'u1', name: 'Asha' }, new Date('2026-12-09T10:00:00Z'));
    expect(activeStayFinalization(done)).toMatchObject({ byId: 'u1', byName: 'Asha', at: '2026-12-09T10:00:00.000Z' });
    // pax 3 leaves the night → the finalization no longer applies
    const changed = { ...done, _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] }] };
    expect(activeStayFinalization(changed)).toBeNull();
  });

  it('a line that was never finalized is not finalized', () => {
    expect(activeStayFinalization(hotel(rooms))).toBeNull();
    expect(activeStayFinalization(null)).toBeNull();
    expect(activeStayFinalization({ _stayFinalized: { signature: '' } })).toBeNull();
  });

  it('withStayFinalized / withoutStayFinalized do not change their input', () => {
    const h = hotel(rooms);
    const done = withStayFinalized(h, {});
    expect((h as any)._stayFinalized).toBeUndefined();
    const undone = withoutStayFinalized(done);
    expect(undone._stayFinalized).toBeUndefined();
    expect(done._stayFinalized).toBeDefined();
  });

  it('nightHasPax needs at least one pax in a room', () => {
    expect(nightHasPax(hotel(rooms))).toBe(true);
    expect(nightHasPax(hotel([{ roomNo: 1, roomTypeName: 'Twin', paxIds: [] }]))).toBe(false);
    expect(nightHasPax({})).toBe(false);
  });

  it('finalizedNightRooms drops rooms with nobody in them', () => {
    const out = finalizedNightRooms([
      { roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] },
      { roomNo: 2, roomTypeName: 'Single', paxIds: [] },
    ]);
    expect(out).toEqual([{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a', 'b'] }]);
  });
});