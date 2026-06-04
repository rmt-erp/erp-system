import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  expenseHeadApi,
  ExpenseHead,
  CreateExpenseHeadDto,
  UpdateExpenseHeadDto,
} from "@/lib/api/expense-heads";
import { usePermission } from "./use-permission";

const QK = "expense-heads";

// ── Queries ───────────────────────────────────────────────────────────────────

export function useExpenseHeads() {
  return useQuery<ExpenseHead[]>({
    queryKey: [QK],
    queryFn: expenseHeadApi.getAll,
  });
}

export function useExpenseHead(id: string) {
  return useQuery<ExpenseHead>({
    queryKey: [QK, id],
    queryFn: () => expenseHeadApi.getOne(id),
    enabled: !!id,
  });
}

// ── Mutations ─────────────────────────────────────────────────────────────────

export function useCreateExpenseHead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateExpenseHeadDto) => expenseHeadApi.create(dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [QK] });
      toast.success("Expense head created");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useUpdateExpenseHead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateExpenseHeadDto }) =>
      expenseHeadApi.update(id, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [QK] });
      toast.success("Expense head updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteExpenseHead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => expenseHeadApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [QK] });
      toast.success("Expense head deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
