/**
 * Extra-sale verification — shared by the Tasks views (Booking → Communication tab, My Tasks) and the Create Extra Sale page.
 *
 * Every new extra sale sends the Super Admin a task whose title starts with EXTRA_SALE_VERIFY_TASK_PREFIX. That task shows a
 * "Proceed to verify" button which opens the Create Extra Sale form in verification mode (all the data already loaded).
 * MUST mirror EXTRA_SALE_VERIFY_TASK_PREFIX in backend/.../bookings/services/extra-sales.service.ts.
 */
export const EXTRA_SALE_VERIFY_TASK_PREFIX = "Verification approval required";

/** Is this task the "verification approval required" task of an extra sale? */
export const isExtraSaleVerifyTask = (t: { title?: string | null }): boolean =>
  !!t.title?.startsWith(EXTRA_SALE_VERIFY_TASK_PREFIX);

/**
 * Where "Proceed to verify" goes. The task lives on the extra sale's own companion booking, so that booking's id is all the
 * form needs to find the extra sale and load it.
 */
export const extraSaleVerifyHref = (taskBookingId: string): string =>
  `/extra-sales/new?verifyBooking=${encodeURIComponent(taskBookingId)}`;

// ─────────────────────────────────────────────────────────────────────────────
// Amendments of an approved extra sale — two different tasks reach the Super Admin:
//   1. "Amendment approval required: extra sale …"      → may this extra sale be amended?   (button: "Review request")
//   2. "Amendment verification required: extra sale …"  → is the amended extra sale correct? (button: "Review changes")
// MUST mirror EXTRA_SALE_AMEND_TASK_PREFIX / EXTRA_SALE_AMEND_VERIFY_TASK_PREFIX in
// backend/.../bookings/services/extra-sales-amendments.service.ts.
// ─────────────────────────────────────────────────────────────────────────────
export const EXTRA_SALE_AMEND_TASK_PREFIX = "Amendment approval required";
export const EXTRA_SALE_AMEND_VERIFY_TASK_PREFIX = "Amendment verification required";

/** Is this the "may this extra sale be amended?" task? */
export const isExtraSaleAmendRequestTask = (t: { title?: string | null }): boolean =>
  !!t.title?.startsWith(EXTRA_SALE_AMEND_TASK_PREFIX);

/** Is this the "is the amended extra sale correct?" task? */
export const isExtraSaleAmendVerifyTask = (t: { title?: string | null }): boolean =>
  !!t.title?.startsWith(EXTRA_SALE_AMEND_VERIFY_TASK_PREFIX);

/** Either of the two amendment tasks. */
export const isExtraSaleAmendTask = (t: { title?: string | null }): boolean =>
  isExtraSaleAmendRequestTask(t) || isExtraSaleAmendVerifyTask(t);

/** Where the amendment buttons go. The task lives on the extra sale's own companion booking; the page finds the open amendment from it. */
export const extraSaleAmendHref = (taskBookingId: string): string =>
  `/extra-sales/amendment?booking=${encodeURIComponent(taskBookingId)}`;