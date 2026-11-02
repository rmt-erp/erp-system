/**
 * Booking ref number helpers.
 *
 * A BLOCK booking is created without a booking ref number (e.g. "026QT0001"). The API
 * returns `bookingNumber: ''` for it until Sales presses QT Generate (after confirming the
 * departure) — that is when the number is generated. Use these helpers wherever the number is displayed so a
 * block booking never shows up with a blank title.
 */

type BookingRefSource = {
  bookingNumber?: string | null;
  bookingType?: 'standard' | 'block' | string | null;
};

/** True once the booking has its ref number. */
export function hasBookingRef(b: BookingRefSource | null | undefined): boolean {
  return !!b?.bookingNumber?.trim();
}

/** True for a block booking that has not been given its ref number yet. */
export function isRefPending(b: BookingRefSource | null | undefined): boolean {
  return b?.bookingType === 'block' && !hasBookingRef(b);
}

/** The ref number, or a readable placeholder for a block booking that has none yet. */
export function bookingRef(b: BookingRefSource | null | undefined): string {
  if (hasBookingRef(b)) return b!.bookingNumber as string;
  return b?.bookingType === 'block' ? 'Block booking · ref pending' : '';
}

/** The message shown wherever a block booking is still waiting for its ref number. */
export const BLOCK_REF_PENDING_NOTE =
  'No booking ref number yet. It is generated when Sales confirms the departure and presses QT Generate.';