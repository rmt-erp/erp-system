/**
 * Traveller name = first name + LAST NAME.
 *
 * `paxName` stays the one full-name string that every e-mail, voucher, PDF, Excel and list reads, so none of them
 * change. When a pax is saved with a `firstName` / `lastName`, `paxName` is built from them here ("Asha" + "RAI" →
 * "Asha RAI") and the last name is always stored in capital letters.
 *
 * A pax that arrives WITHOUT either part (every booking saved before the split, or any caller that still sends only
 * `paxName`) is left exactly as it is: nothing is split, rewritten or upper-cased behind anybody's back.
 */

const clean = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** Full name from the two parts: first name as typed, last name in capitals, one space between, no stray spaces. */
export function composePaxName(firstName?: unknown, lastName?: unknown): string {
  return [clean(firstName), clean(lastName).toUpperCase()].filter(Boolean).join(' ');
}

/** True when the caller sent a first and / or last name part (even an empty one). */
export const hasPaxNameParts = (raw: any): boolean =>
  typeof raw?.firstName === 'string' || typeof raw?.lastName === 'string';

/**
 * The name fields to store for one pax. With name parts: the cleaned parts + the rebuilt full name. Without: only the
 * `paxName` as sent (untouched) and NO firstName / lastName keys, so an old pax keeps exactly the shape it had.
 */
export function paxNameFields(raw: any): { paxName: string; firstName?: string; lastName?: string } {
  if (!hasPaxNameParts(raw)) {
    return { paxName: typeof raw?.paxName === 'string' ? raw.paxName : '' };
  }
  return {
    paxName: composePaxName(raw.firstName, raw.lastName),
    firstName: clean(raw.firstName),
    lastName: clean(raw.lastName).toUpperCase(),
  };
}