/**
 * useCompanyMutations
 * Owns all company-level mutations: create + update.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  companyApi,
  CreateCompanyPayload,
  UpdateCompanyPayload,
} from "@/lib/api/companyApi";

interface Options {
  onCreated: () => void;
  onUpdated: () => void;
}

export function useCompanyMutations({ onCreated, onUpdated }: Options) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const createCompanyMutation = useMutation({
    mutationFn: (payload: CreateCompanyPayload) =>
      companyApi.createCompany(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["company"] });
      toast({ title: "Company created" });
      onCreated();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to create company",
        description: error.message,
        variant: "destructive",
      }),
  });

  const updateCompanyMutation = useMutation({
    mutationFn: (payload: UpdateCompanyPayload) =>
      companyApi.updateCompany(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["company"] });
      toast({ title: "Company updated" });
      onUpdated();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to update company",
        description: error.message,
        variant: "destructive",
      }),
  });

  return { createCompanyMutation, updateCompanyMutation };
}
