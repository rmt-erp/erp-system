/**
 * Budget lock for agents who pay BEFORE arrival: the booking's budget stays locked until a Super Admin / Admin
 * has entered the receipt number. "After departure" (and any free-text terms) never lock.
 */

/** Text made by the Payment Terms drop-downs on the agent form, e.g. "20 days before arrival". */
const BEFORE_ARRIVAL = /^\s*(?:[1-9]\d?|100)\s+days?\s+before\s+arrival\s*$/i;

export const requiresReceiptNumber = (paymentTerms: string | null | undefined): boolean =>
  BEFORE_ARRIVAL.test(paymentTerms ?? '');

/** A usable receipt number; blank or only zeros counts as "not entered". */
const clean = (v: unknown): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^0*$/.test(s) ? '' : s;
};

/** The booking's receipt number: the one an admin entered, else one already typed on a saved budget. */
export const receiptNoOf = (budgetData: Record<string, any> | null | undefined): string =>
  clean(budgetData?.receipt?.number) ||
  clean(budgetData?.preliminary?.header?.receiptNo) ||
  clean(budgetData?.final?.header?.receiptNo);

export const isUsableReceiptNo = (v: string): boolean => clean(v) !== '';