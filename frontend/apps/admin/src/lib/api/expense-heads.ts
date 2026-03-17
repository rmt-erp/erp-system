import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────────

export type ExpenseUnit =
  | 'per_day'
  | 'per_night'
  | 'per_meal'
  | 'per_pax'
  | 'per_flight'
  | 'per_trip'
  | 'lump_sum';

export type ExpenseCategory =
  | 'A—Trip Expenses'
  | 'B—Permits'
  | 'C—Special Permits'
  | 'D—Miscellaneous';

export interface ExpenseHead {
  id: string;
  name: string;
  category: ExpenseCategory;
  unit: ExpenseUnit;
  tdsApplicable: boolean;
  tdsRate: number | null;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateExpenseHeadDto {
  name: string;
  category: ExpenseCategory;
  unit: ExpenseUnit;
  tdsApplicable: boolean;
  tdsRate?: number | null;
  isActive?: boolean;
  notes?: string | null;
}

export type UpdateExpenseHeadDto = Partial<CreateExpenseHeadDto>;

// ── API calls ─────────────────────────────────────────────────────────────────

export const expenseHeadApi = {
  getAll: async (): Promise<ExpenseHead[]> => {
    const res = await apiClient.get<ExpenseHead[]>('/expense-heads');
    return res.data;
  },

  getOne: async (id: string): Promise<ExpenseHead> => {
    const res = await apiClient.get<ExpenseHead>(`/expense-heads/${id}`);
    return res.data;
  },

  create: async (dto: CreateExpenseHeadDto): Promise<ExpenseHead> => {
    const res = await apiClient.post<ExpenseHead>('/expense-heads', dto);
    return res.data;
  },

  update: async (id: string, dto: UpdateExpenseHeadDto): Promise<ExpenseHead> => {
    const res = await apiClient.patch<ExpenseHead>(`/expense-heads/${id}`, dto);
    return res.data;
  },

  remove: async (id: string): Promise<void> => {
    await apiClient.delete(`/expense-heads/${id}`);
  },
};