import type { BookingTaskStatus } from '@/lib/api/bookingApi';

/**
 * What a vendor can answer to the preliminary booking email. The department a request was sent to
 * (Reservation for hotels) records it on the request; Sales then decides when to mark it resolved.
 * Keep in step with VENDOR_RESPONSE_STATUSES in the backend's booking-task.entity.ts.
 */
export type VendorResponseStatus = 'confirmed' | 'waitlisted' | 'not_confirmed';

export const VENDOR_RESPONSES: {
  value: VendorResponseStatus;
  label: string;
  /** Tailwind classes of the button when this is the current answer. */
  active: string;
  /** Tailwind classes of the small status badge. */
  badge: string;
  notePlaceholder: string;
}[] = [
  {
    value: 'confirmed',
    label: 'Confirmed',
    active: 'border-emerald-300 bg-emerald-100 text-emerald-800',
    badge: 'bg-emerald-50 text-emerald-700',
    notePlaceholder: 'Confirmation number (optional)',
  },
  {
    value: 'waitlisted',
    label: 'Waitlisted',
    active: 'border-amber-300 bg-amber-100 text-amber-800',
    badge: 'bg-amber-50 text-amber-700',
    notePlaceholder: 'Note, e.g. waitlist position (optional)',
  },
  {
    value: 'not_confirmed',
    label: 'Not able to confirm',
    active: 'border-rose-300 bg-rose-100 text-rose-800',
    badge: 'bg-rose-50 text-rose-700',
    notePlaceholder: 'Reason (optional)',
  },
];

export const isVendorResponse = (s: string | null | undefined): s is VendorResponseStatus =>
  s === 'confirmed' || s === 'waitlisted' || s === 'not_confirmed';

/** Still being worked on: not resolved by the requester and not cancelled. */
export const isOpenTaskStatus = (s: BookingTaskStatus): boolean => s !== 'done' && s !== 'cancelled';
