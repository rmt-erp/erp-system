/**
 * "Final booking due" tasks — created automatically for the Reservation department, one per hotel
 * of a made (confirmed) booking, when the hotel's check-in is 15 days away. The Reservation team
 * sends the final booking email with the hotel voucher attached; sending it closes the task.
 *
 * These tasks have NO human author (authorId = null) and a title that starts with the prefix below.
 * Mirrors frontend/src/lib/task-sections.ts (FINAL_BOOKING_TASK_PREFIX / isFinalBookingTask).
 */

export const FINAL_BOOKING_TASK_PREFIX = 'Final booking due';

/** Notification type for the in-app alert. Starts with "booking_task_" so it lands in the dashboard's Task Updates. */
export const FINAL_BOOKING_NOTIFICATION_TYPE = 'booking_task_hotel_final_due';

/** "Final booking due — Hotel Yak & Yeti". The vendor name is what ties the task back to its hotel. */
export const finalBookingTaskTitle = (vendorName: string) => `${FINAL_BOOKING_TASK_PREFIX} — ${vendorName}`;

export const isFinalBookingTaskTitle = (title: string | null | undefined): boolean =>
  !!title && title.startsWith(FINAL_BOOKING_TASK_PREFIX);