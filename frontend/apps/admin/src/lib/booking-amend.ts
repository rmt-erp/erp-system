import type { RevisionScope } from '@/lib/api/bookingApi';

/**
 * Hand-off between the Amend modal (booking detail page) and the booking Edit
 * page: the modal puts the user's choices in the URL, the Edit page reads them
 * back. Both sides use these two functions so they can never disagree.
 *
 *   /bookings/<id>/edit?amend=itinerary&days=1,3,4
 */

export const REVISION_SCOPES: readonly RevisionScope[] = ['itinerary', 'invoice', 'both'];

export interface AmendSelection {
  scope: RevisionScope;
  /** Sorted, de-duplicated day numbers (each >= 1). Never empty. */
  dayNumbers: number[];
}

/** Query string (without the leading "?") for the Edit page. */
export function buildAmendQuery(selection: AmendSelection): string {
  const days = Array.from(new Set(selection.dayNumbers))
    .filter((n) => Number.isInteger(n) && n >= 1)
    .sort((a, b) => a - b);
  const params = new URLSearchParams();
  params.set('amend', selection.scope);
  params.set('days', days.join(','));
  return params.toString().replace(/%2C/g, ',');
}

/**
 * Reads the selection back from the URL. Returns null when the URL is not an
 * amendment link or anything in it is invalid, so a hand-edited or stale URL
 * simply opens the normal (read-only) Edit page instead of a half-working one.
 */
export function parseAmendQuery(
  params: { get(name: string): string | null } | null | undefined,
): AmendSelection | null {
  const scope = params?.get('amend');
  const rawDays = params?.get('days');
  if (!scope || !rawDays) return null;
  if (!(REVISION_SCOPES as readonly string[]).includes(scope)) return null;

  const nums = new Set<number>();
  for (const part of rawDays.split(',')) {
    const n = Number(part.trim());
    if (!Number.isInteger(n) || n < 1) return null;
    nums.add(n);
  }
  if (nums.size === 0) return null;
  return { scope: scope as RevisionScope, dayNumbers: Array.from(nums).sort((a, b) => a - b) };
}