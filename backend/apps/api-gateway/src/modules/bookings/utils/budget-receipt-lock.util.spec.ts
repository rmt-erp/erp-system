import { receiptNoOf, requiresReceiptNumber } from './budget-receipt-lock.util';

describe('budget receipt lock', () => {
  it('locks only "N days before arrival"', () => {
    expect(requiresReceiptNumber('20 days before arrival')).toBe(true);
    expect(requiresReceiptNumber('1 day before arrival')).toBe(true);
    expect(requiresReceiptNumber('2 days after departure')).toBe(false);
    expect(requiresReceiptNumber('50% advance before arrival')).toBe(false);
    expect(requiresReceiptNumber(null)).toBe(false);
  });

  it('reads the receipt number, ignoring blanks and zero', () => {
    expect(receiptNoOf({ receipt: { number: 'R-1' } })).toBe('R-1');
    expect(receiptNoOf({ final: { header: { receiptNo: '77' } } })).toBe('77');
    expect(receiptNoOf({ preliminary: { header: { receiptNo: '0' } } })).toBe('');
    expect(receiptNoOf(null)).toBe('');
  });
});