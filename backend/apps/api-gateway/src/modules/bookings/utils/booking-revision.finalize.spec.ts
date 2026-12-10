import { daysEqual } from './booking-revision.util';
import { withStayFinalized } from './stay-finalize.util';
const hotel = { vendorId: 'h', _nightRooms: [{ roomNo: 1, roomTypeName: 'Twin', paxIds: ['a'] }] };
it('finalizing a night is not a change in a revision', () => {
  const before = [{ dayNumber: 1, _nightExtension: 'pre', hotelSelections: [hotel] }];
  const after = [{ dayNumber: 1, _nightExtension: 'pre', hotelSelections: [withStayFinalized(hotel, { id: 'u' })] }];
  expect(daysEqual(before, after)).toBe(true);
});
it('a real change still is', () => {
  const a = [{ dayNumber: 1, hotelSelections: [hotel] }];
  const b = [{ dayNumber: 1, hotelSelections: [{ ...hotel, vendorId: 'x' }] }];
  expect(daysEqual(a, b)).toBe(false);
});