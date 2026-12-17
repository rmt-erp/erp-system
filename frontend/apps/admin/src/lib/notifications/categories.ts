// Shared between HeaderNotificationMenu (bell dropdown) and the /notifications
// page so both group and color notification types identically. Notification
// `type` is a free-form string (see InAppNotificationType), so this is the
// single place that decides which category a given type string belongs to —
// add new types here once and both surfaces pick it up.

export type NotificationCategoryKey = 'all' | 'requests' | 'comments' | 'system';

export interface NotificationCategory {
  key: NotificationCategoryKey;
  label: string;
  /** Types belonging to this category. Unlisted here means it never falls under a non-'all' category. */
  types: string[];
}

export const NOTIFICATION_CATEGORIES: NotificationCategory[] = [
  {
    key: 'requests',
    label: 'Requests',
    types: [
      'itinerary_lock_requested',
      'itinerary_lock_approved',
      'itinerary_lock_declined',
      // Partner Inbound margin change: Sales asks, Super Admin decides.
      'itinerary_margin_requested',
      'itinerary_margin_decided',
      // Reservation: send the final booking email + vouchers to a vendor (15 days before arrival).
      'booking_vendor_final_due',
      // Automatic Reservation task: send the hotel's final booking email + voucher (15 days before check-in).
      'booking_task_hotel_final_due',
      // Transport department: monthly allocation reminder (10th of every month).
      'booking_task_transport_allocation_reminder',
      // Vendor invoice verification: awaiting the Manager's approval, change requests for the Admin and their outcome.
      'booking_invoice_pending',
      'booking_invoice_approved',
      'booking_invoice_change_requested',
      'booking_invoice_change_decided',
    ],
  },
  {
    key: 'comments',
    label: 'Comments',
    types: [
      'itinerary_comment_commented',
      'itinerary_comment_resolved',
      'itinerary_comment_reopened',
      'itinerary_comment_mentioned',
      'booking_comment_commented',
      // Booking task chat (Communication tab) — assignment, replies, resolve/reopen.
      'booking_task_assigned',
      // "Assign Task" from the Itinerary table — "You have a new task for booking file …".
      'booking_task_section_assigned',
      'booking_task_reply',
      'booking_task_resolved',
      'booking_task_reopened',
      'booking_task_completed',
      // Reservation recorded the vendor's answer (Confirmed / Waitlisted / Not able to confirm).
      'booking_task_vendor_response',
      // A status in the Itinerary table / Department Dashboard / Bookings list changed on a task's booking.
      'booking_task_status_changed',
    ],
  },
  {
    key: 'system',
    label: 'System',
    types: [
      'lead_followup_due',
      'lead_followup_overdue',
      'quotation_expiring',
      'document_expiring',
      'inhouse_vehicle_expiring',
      'inhouse_vehicle_expired',
      'lead_assigned',
      'quotation_viewed',
    ],
  },
];

/**
 * Booking-task notifications (assigned, reply, resolved, status changed …). They are private to the
 * task's creator and assignees and get their own "Task Updates" widget on the dashboard, so the
 * Recent Comments widget leaves them out.
 */
export const isTaskNotificationType = (type: string): boolean => type.startsWith('booking_task_');

/** Falls back to 'system' for any type not explicitly categorized above (new scheduler/event types etc). */
export function categoryForType(type: string): NotificationCategoryKey {
  for (const category of NOTIFICATION_CATEGORIES) {
    if (category.types.includes(type)) return category.key;
  }
  return 'system';
}

// Dot color per event type — same families as the CRM pipeline/badge colors
// elsewhere (amber for "needs attention soon", red for overdue, blue for
// informational, emerald for a positive outcome).
export const NOTIFICATION_TYPE_DOT: Record<string, string> = {
  lead_followup_due: 'bg-amber-500',
  lead_followup_overdue: 'bg-red-500',
  quotation_expiring: 'bg-amber-500',
  document_expiring: 'bg-amber-500',
  inhouse_vehicle_expiring: 'bg-amber-500',
  inhouse_vehicle_expired: 'bg-red-500',
  lead_assigned: 'bg-blue-500',
  quotation_viewed: 'bg-emerald-500',
  itinerary_lock_requested: 'bg-amber-500',
  itinerary_lock_approved: 'bg-emerald-500',
  itinerary_lock_declined: 'bg-rose-500',
  itinerary_margin_requested: 'bg-amber-500',
  itinerary_margin_decided: 'bg-emerald-500',
  itinerary_comment_commented: 'bg-blue-500',
  itinerary_comment_resolved: 'bg-emerald-500',
  itinerary_comment_reopened: 'bg-amber-500',
  itinerary_comment_mentioned: 'bg-violet-500',
  booking_comment_commented: 'bg-blue-500',
  booking_task_assigned: 'bg-violet-500',
  booking_task_section_assigned: 'bg-orange-500',
  booking_task_reply: 'bg-blue-500',
  booking_task_resolved: 'bg-emerald-500',
  booking_task_reopened: 'bg-amber-500',
  booking_task_completed: 'bg-emerald-500',
  booking_task_vendor_response: 'bg-orange-500',
  booking_task_status_changed: 'bg-orange-500',
  booking_task_transport_allocation_reminder: 'bg-amber-500',
  booking_vendor_final_due: 'bg-amber-500',
  booking_invoice_pending: 'bg-amber-500',
  booking_invoice_approved: 'bg-emerald-500',
  booking_invoice_change_requested: 'bg-orange-500',
  booking_invoice_change_decided: 'bg-blue-500',
  // Sales department: a new extra sale was approved by the Super Admin.
  extra_sale_approved: 'bg-emerald-500',
};