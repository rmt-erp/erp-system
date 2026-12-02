import { apiClient } from './client';

/**
 * One memo on a booking's Memo tab — see the BookingMemo entity. `createdAt` is the memo's date; `updatedAt` moves when
 * the memo is edited. `text` is rich HTML (an older memo may still be plain text — see memoToHtml in lib/rich-html.ts).
 */
export interface BookingMemo {
  id: string;
  bookingId: string;
  title: string;
  text: string;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBookingMemoPayload {
  title: string;
  text: string;
}

export interface UpdateBookingMemoPayload {
  title?: string;
  text?: string;
}

export const bookingMemoApi = {
  /** Newest first. */
  list: (bookingId: string) =>
    apiClient.get<BookingMemo[]>(`/bookings/${bookingId}/memos`).then((r) => r.data),

  create: (bookingId: string, payload: CreateBookingMemoPayload) =>
    apiClient.post<BookingMemo>(`/bookings/${bookingId}/memos`, payload).then((r) => r.data),

  /** Edit a memo (its author or an admin). The memo keeps its date. */
  update: (bookingId: string, memoId: string, payload: UpdateBookingMemoPayload) =>
    apiClient.patch<BookingMemo>(`/bookings/${bookingId}/memos/${memoId}`, payload).then((r) => r.data),

  remove: (bookingId: string, memoId: string) =>
    apiClient.delete(`/bookings/${bookingId}/memos/${memoId}`).then(() => undefined),
};
