/**
 * useCompanyMutations
 * Owns all company mutations: create, update, delete + bank account CRUD.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  companyApi,
  companyBankApi,
  CreateCompanyPayload,
  UpdateCompanyPayload,
  CreateCompanyBankPayload,
  UpdateCompanyBankPayload,
} from "@/lib/api/companyApi";

interface Options {
  onCreated?: () => void;
  onUpdated?: () => void;
  onDeleted?: () => void;
  onBankCreated?: () => void;
  onSavedFeedback?: () => void;
}

export function useCompanyMutations({
  onCreated,
  onUpdated,
  onDeleted,
  onBankCreated,
  onSavedFeedback,
}: Options = {}) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ["companies"] });

  // ── Company CRUD ────────────────────────────────────────────────────────────

  const createCompanyMutation = useMutation({
    mutationFn: (payload: CreateCompanyPayload) =>
      companyApi.createCompany(payload),
    onSuccess: () => {
      invalidate();
      toast({ title: "Company created" });
      onCreated?.();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to create company",
        description: error.message,
        variant: "destructive",
      }),
  });

  const updateCompanyMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCompanyPayload }) =>
      companyApi.updateCompany(id, payload),
    onSuccess: () => {
      invalidate();
      toast({ title: "Company updated" });
      onUpdated?.();
      onSavedFeedback?.();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to update company",
        description: error.message,
        variant: "destructive",
      }),
  });

  const deleteCompanyMutation = useMutation({
    mutationFn: (id: string) => companyApi.deleteCompany(id),
    onSuccess: () => {
      invalidate();
      toast({ title: "Company deleted" });
      onDeleted?.();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to delete company",
        description: error.message,
        variant: "destructive",
      }),
  });

  // ── Company Bank Account CRUD ───────────────────────────────────────────────

  const createBankMutation = useMutation({
    mutationFn: ({
      companyId,
      payload,
    }: {
      companyId: string;
      payload: CreateCompanyBankPayload;
    }) => companyBankApi.createBank(companyId, payload),
    onSuccess: () => {
      invalidate();
      toast({ title: "Bank account added" });
      onBankCreated?.();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to add bank account",
        description: error.message,
        variant: "destructive",
      }),
  });

  const updateBankMutation = useMutation({
    mutationFn: ({
      companyId,
      bankId,
      payload,
    }: {
      companyId: string;
      bankId: string;
      payload: UpdateCompanyBankPayload;
    }) => companyBankApi.updateBank(companyId, bankId, payload),
    onSuccess: () => {
      invalidate();
      toast({ title: "Bank account updated" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to update bank account",
        description: error.message,
        variant: "destructive",
      }),
  });

  const deleteBankMutation = useMutation({
    mutationFn: ({
      companyId,
      bankId,
    }: {
      companyId: string;
      bankId: string;
    }) => companyBankApi.deleteBank(companyId, bankId),
    onSuccess: () => {
      invalidate();
      toast({ title: "Bank account deleted" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to delete bank account",
        description: error.message,
        variant: "destructive",
      }),
  });

  const defaultBankMutation = useMutation({
    mutationFn: ({
      companyId,
      bankId,
    }: {
      companyId: string;
      bankId: string;
    }) => companyBankApi.setDefaultBank(companyId, bankId),
    onSuccess: () => {
      invalidate();
      toast({ title: "Default bank updated" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to set default bank",
        description: error.message,
        variant: "destructive",
      }),
  });

  const bankActionPending =
    createBankMutation.isPending ||
    updateBankMutation.isPending ||
    deleteBankMutation.isPending ||
    defaultBankMutation.isPending;

  return {
    // company
    createCompanyMutation,
    updateCompanyMutation,
    deleteCompanyMutation,
    // bank
    createBankMutation,
    updateBankMutation,
    deleteBankMutation,
    defaultBankMutation,
    bankActionPending,
  };
}