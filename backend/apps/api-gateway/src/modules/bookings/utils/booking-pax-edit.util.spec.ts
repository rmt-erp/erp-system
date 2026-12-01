import { planPaxEdits } from './booking-trip-amend.util';
import { RevisionValidationError } from './booking-revision.util';

const stored = () => [
  {
    id: 'p1', label: '1', paxName: 'Asha Rai', email: null, nationality: 'Nepali', gender: 'female', dob: '1990-01-01',
    passportNo: 'N123', passportExpiry: '2030-01-01', dietaryRestriction: null, roomTypeId: 'rt-1', roomTypeName: 'Double',
    preNight: { stay: true, roomNo: 1, roomTypeId: 'rt-1', roomTypeName: 'Double' },
  },
  {
    id: 'p2', label: '2', paxName: 'Bimal Rai', email: null, nationality: null, gender: 'male', dob: null,
    passportNo: null, passportExpiry: null, dietaryRestriction: 'Vegetarian', roomTypeId: null, roomTypeName: null,
    flightNumber: 'QR 647', flightDate: '2027-04-10', flightTime: '09:15',
  },
];
const asSent = (list: any[]) => JSON.parse(JSON.stringify(list));

describe('planPaxEdits', () => {
  it('reports no change when the same details come back', () => {
    const cur = stored();
    const plan = planPaxEdits(cur, asSent(cur));
    expect(plan.changed).toBe(false);
    expect(plan.changes).toEqual([]);
    expect(plan.paxDetails).toBe(cur);
  });

  it('treats a missing field on an older pax the same as an empty one', () => {
    const cur = stored();
    const sent = asSent(cur);
    sent[0].email = '';
    sent[1].maritalStatus = '';
    expect(planPaxEdits(cur, sent).changed).toBe(false);
  });

  it('applies an edit and keeps rooms, stays and labels untouched', () => {
    const cur = stored();
    const sent = asSent(cur);
    sent[0].paxName = 'Asha Rai Sharma';
    sent[0].passportNo = 'N999';
    sent[0].roomTypeId = 'hacked';
    sent[0].preNight = { stay: false, roomNo: null, roomTypeId: null, roomTypeName: null };
    sent[0].label = '9';
    const plan = planPaxEdits(cur, sent);
    expect(plan.changed).toBe(true);
    const p1 = plan.paxDetails[0];
    expect(p1.paxName).toBe('Asha Rai Sharma');
    expect(p1.passportNo).toBe('N999');
    expect(p1.roomTypeId).toBe('rt-1');
    expect(p1.preNight).toEqual({ stay: true, roomNo: 1, roomTypeId: 'rt-1', roomTypeName: 'Double' });
    expect(p1.label).toBe('1');
    // The other pax is returned exactly as stored.
    expect(plan.paxDetails[1]).toBe(cur[1]);
    expect(plan.changes).toEqual([
      { field: 'paxEdited', label: 'Traveller details updated', oldValue: 'Asha Rai', newValue: 'Asha Rai Sharma' },
    ]);
  });

  it('sets and clears the optional flight fields', () => {
    const cur = stored();
    const sent = asSent(cur);
    sent[0].departureFlightNumber = 'qr 648';
    sent[0].departureFlightDate = '2027-04-20';
    sent[1].flightNumber = '';
    sent[1].flightDate = null;
    sent[1].flightTime = null;
    const plan = planPaxEdits(cur, sent);
    expect(plan.changed).toBe(true);
    expect(plan.paxDetails[0].departureFlightNumber).toBe('qr 648');
    expect(plan.paxDetails[0].departureFlightDate).toBe('2027-04-20');
    expect('flightNumber' in plan.paxDetails[1]).toBe(false);
    expect('flightDate' in plan.paxDetails[1]).toBe(false);
    expect('flightTime' in plan.paxDetails[1]).toBe(false);
    expect(plan.changes).toHaveLength(2);
  });

  it('refuses a list with a traveller missing', () => {
    const cur = stored();
    expect(() => planPaxEdits(cur, asSent(cur).slice(0, 1))).toThrow(RevisionValidationError);
  });

  it('refuses a traveller that is not on the booking', () => {
    const cur = stored();
    const sent = asSent(cur);
    sent[1].id = 'someone-else';
    expect(() => planPaxEdits(cur, sent)).toThrow(RevisionValidationError);
  });

  it('refuses a duplicated id and a missing id', () => {
    const cur = stored();
    const dup = asSent(cur);
    dup[1].id = 'p1';
    expect(() => planPaxEdits(cur, dup)).toThrow(RevisionValidationError);
    const noId = asSent(cur);
    noId[0].id = '';
    expect(() => planPaxEdits(cur, noId)).toThrow(RevisionValidationError);
  });

  it('refuses edits for a booking that has no travellers saved', () => {
    expect(() => planPaxEdits([], [{ id: 'x', paxName: 'A' }])).toThrow(RevisionValidationError);
    expect(planPaxEdits(null, []).changed).toBe(false);
  });

  it('refuses a list that is not a list', () => {
    expect(() => planPaxEdits(stored(), 'nope' as any)).toThrow(RevisionValidationError);
  });
});