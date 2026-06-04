/**
 * useBrandMutations
 * Owns all brand-level and bank-account mutations.
 * Keeps CompanyBrandsPage free of mutation boilerplate.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  brandApi,
  brandBankApi,
  CreateBrandPayload,
  UpdateBrandPayload,
} from "@/lib/api/companyApi";

interface Options {
  companyId: string | undefined;
  onBrandCreated: () => void;
  onBrandDeleted: () => void;
  onSavedFeedback: () => void;
}

export function useBrandMutations({
  companyId,
  onBrandCreated,
  onBrandDeleted,
  onSavedFeedback,
}: Options) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const brandsKey = ["brands", companyId];

  // ── Brand CRUD ─────────────────────────────────────────────────────────────

  const createBrandMutation = useMutation({
    mutationFn: (payload: CreateBrandPayload) => brandApi.createBrand(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brandsKey });
      toast({ title: "Brand created" });
      onBrandCreated();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to create brand",
        description: error.message,
        variant: "destructive",
      }),
  });

  const updateBrandMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateBrandPayload;
    }) => brandApi.updateBrand(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brandsKey });
      toast({ title: "Brand updated" });
      onSavedFeedback();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to update brand",
        description: error.message,
        variant: "destructive",
      }),
  });

  const deleteBrandMutation = useMutation({
    mutationFn: (id: string) => brandApi.deleteBrand(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brandsKey });
      toast({ title: "Brand deleted" });
      onBrandDeleted();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to delete brand",
        description: error.message,
        variant: "destructive",
      }),
  });

  const toggleBrandMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      brandApi.setBrandStatus(id, isActive),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brandsKey });
      toast({ title: "Brand status updated" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to update brand status",
        description: error.message,
        variant: "destructive",
      }),
  });

  // ── Bank account CRUD ──────────────────────────────────────────────────────

  const createBankMutation = useMutation({
    mutationFn: ({
      brandId,
      payload,
    }: {
      brandId: string;
      payload: Parameters<typeof brandBankApi.createBank>[1];
    }) => brandBankApi.createBank(brandId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brandsKey });
      toast({ title: "Bank account created" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to create bank account",
        description: error.message,
        variant: "destructive",
      }),
  });

  const updateBankMutation = useMutation({
    mutationFn: ({
      brandId,
      bankId,
      payload,
    }: {
      brandId: string;
      bankId: string;
      payload: Parameters<typeof brandBankApi.updateBank>[2];
    }) => brandBankApi.updateBank(brandId, bankId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brandsKey });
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
    mutationFn: ({ brandId, bankId }: { brandId: string; bankId: string }) =>
      brandBankApi.deleteBank(brandId, bankId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brandsKey });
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
    mutationFn: ({ brandId, bankId }: { brandId: string; bankId: string }) =>
      brandBankApi.setDefaultBank(brandId, bankId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brandsKey });
      toast({ title: "Default bank updated" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to set default bank",
        description: error.message,
        variant: "destructive",
      }),
  });

  // ── Derived ────────────────────────────────────────────────────────────────

  const bankActionPending =
    createBankMutation.isPending ||
    updateBankMutation.isPending ||
    deleteBankMutation.isPending ||
    defaultBankMutation.isPending;

  return {
    // brand
    createBrandMutation,
    updateBrandMutation,
    deleteBrandMutation,
    toggleBrandMutation,
    // bank
    createBankMutation,
    updateBankMutation,
    deleteBankMutation,
    defaultBankMutation,
    bankActionPending,
  };
}
