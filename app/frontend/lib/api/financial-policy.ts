// lib/api/financial-policy.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';

const BASE = '/settings/financial-policy';

export interface CommissionTier { upTo: number | null; pct: number; }

export interface TdsRule {
    id: string;
    label: string;
    rate: number;
    description: string | null;
    isActive: boolean;
}

export interface FinancialPolicy {
    id: string;
    // Tax
    tdsRate: number; vatRate: number;
    tdsRules: TdsRule[] | null;
    tdsAutoCalculate: boolean; vatAutoApply: boolean;
    // Payment
    paymentTermsDays: number; overdueAlertDays: number;
    // Commission
    defaultCommissionPct: number; showCommissionOnInvoice: boolean;
    commissionType: string; commissionFlatFee: number;
    commissionAppliesToVendor: boolean; commissionAppliesToAgent: boolean;
    commissionTiers: CommissionTier[] | null;
    // Numbering
    receiptPrefix: string; receiptFyCode: string; receiptDigits: number;
    invoicePrefix: string; invoiceFyCode: string; invoiceDigits: number;
    budgetPrefix: string; budgetFyCode: string; budgetDigits: number;
    extraSalesPrefix: string; extraSalesFyCode: string; extraSalesDigits: number;
}

export interface CostCentre { id: string; code: string; name: string; isActive: boolean; }
export interface ExpenseCategory { id: string; name: string; description: string | null; isActive: boolean; sortOrder: number; }

// ── Policy ────────────────────────────────────────────────────────────────────
export const useFinancialPolicy = () =>
    useQuery<FinancialPolicy>({
        queryKey: ['financial-policy'],
        queryFn: async () => { const { data } = await apiClient.get<FinancialPolicy>(BASE); return data; },
    });

export const useUpdateFinancialPolicy = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (dto: Partial<FinancialPolicy>) => {
            const { id, createdAt, updatedAt, ...payload } = dto as any;
            const { data } = await apiClient.put<FinancialPolicy>(BASE, payload);
            return data;
        },
        onSuccess: (data) => qc.setQueryData(['financial-policy'], data),
    });
};

// ── Cost Centres ──────────────────────────────────────────────────────────────
export const useCostCentres = () =>
    useQuery<CostCentre[]>({
        queryKey: ['cost-centres'],
        queryFn: async () => { const { data } = await apiClient.get(`${BASE}/cost-centres`); return data; },
    });

export const useCreateCostCentre = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (dto: { code: string; name: string }) => {
            const { data } = await apiClient.post(`${BASE}/cost-centres`, dto); return data;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['cost-centres'] }),
    });
};

export const useUpdateCostCentre = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, ...dto }: { id: string; name?: string; isActive?: boolean }) => {
            const { data } = await apiClient.patch(`${BASE}/cost-centres/${id}`, dto); return data;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['cost-centres'] }),
    });
};

export const useDeleteCostCentre = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => { await apiClient.delete(`${BASE}/cost-centres/${id}`); },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['cost-centres'] }),
    });
};

// ── Expense Categories ────────────────────────────────────────────────────────
export const useExpenseCategories = () =>
    useQuery<ExpenseCategory[]>({
        queryKey: ['expense-categories'],
        queryFn: async () => { const { data } = await apiClient.get(`${BASE}/expense-categories`); return data; },
    });

export const useCreateExpenseCategory = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (dto: { name: string; description?: string }) => {
            const { data } = await apiClient.post(`${BASE}/expense-categories`, dto); return data;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['expense-categories'] }),
    });
};

export const useUpdateExpenseCategory = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, ...dto }: { id: string; name?: string; description?: string; isActive?: boolean }) => {
            const { data } = await apiClient.patch(`${BASE}/expense-categories/${id}`, dto); return data;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['expense-categories'] }),
    });
};

export const useDeleteExpenseCategory = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => { await apiClient.delete(`${BASE}/expense-categories/${id}`); },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['expense-categories'] }),
    });
};