import { apiClient } from './client';
import type { BudgetKind, SavedBudget } from '../booking-budget';

/** The Preliminary and Final budgets stored on a booking (booking_schema.bookings.budget_data). */
export interface BookingBudgets {
  preliminary: (Partial<SavedBudget> & Record<string, unknown>) | null;
  final: (Partial<SavedBudget> & Record<string, unknown>) | null;
}

export const bookingBudgetApi = {
  /** Both saved budgets of the booking (each is null until first saved). */
  get: (bookingId: string) =>
    apiClient.get<BookingBudgets>(`/bookings/${bookingId}/budget`).then((r) => r.data),

  /** Saves one budget; pass null to clear it. Returns `{ [kind]: saved budget with savedAt / savedBy }`. */
  save: (bookingId: string, kind: BudgetKind, budget: Omit<SavedBudget, 'savedAt' | 'savedBy'> | null) =>
    apiClient
      .put<Partial<BookingBudgets>>(`/bookings/${bookingId}/budget/${kind}`, { budget })
      .then((r) => r.data),
};