import { apiClient } from './client';
import type { BookingBudgets, BudgetCommentThread } from './bookingBudgetApi';
import type { BudgetKind } from '../booking-budget';

export type AccountsBudgetStatus = 'prepared' | 'approval_request' | 'approved' | 'denied';

export interface AccountsBudgetRow {
  bookingId: string;
  kind: BudgetKind;
  bookingNumber: string | null;
  bookingFileName: string | null;
  agencyName: string | null;
  createdAt: string | null;
  savedAt: string | null;
  createdBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  status: AccountsBudgetStatus;
}

const base = (id: string) => `/accounts-dashboard/${id}`;

export const accountsDashboardApi = {
  list: () => apiClient.get<AccountsBudgetRow[]>('/accounts-dashboard').then((r) => r.data),
  budget: (id: string) => apiClient.get<BookingBudgets>(`${base(id)}/budget`).then((r) => r.data),
};

export const accountsCommentApi = {
  listComments: (id: string, kind: BudgetKind) =>
    apiClient.get<BudgetCommentThread[]>(`${base(id)}/comments/${kind}`).then((r) => r.data),
  addComment: (id: string, kind: BudgetKind, body: { rowKey: string; label: string; text: string }) =>
    apiClient.post<BudgetCommentThread>(`${base(id)}/comments/${kind}`, body).then((r) => r.data),
  resolveComment: (id: string, kind: BudgetKind, threadId: string, resolved: boolean) =>
    apiClient.patch<BudgetCommentThread>(`${base(id)}/comments/${kind}/${threadId}`, { resolved }).then((r) => r.data),
  deleteComment: (id: string, kind: BudgetKind, threadId: string, messageId: string) =>
    apiClient.delete(`${base(id)}/comments/${kind}/${threadId}/${messageId}`).then((r) => r.data),
};
