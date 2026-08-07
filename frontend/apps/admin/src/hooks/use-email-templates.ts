// hooks/use-email-templates.ts
//
// CRUD hooks for the "Email Templates" page (Itinerary -> Email Templates)
// and for anywhere else that needs to read the saved template list (e.g.
// SendEmailModal's Template dropdown already fetches templates itself via
// itineraryApi.getEmailPreview, so these hooks are for the management page).
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { emailTemplateApi } from "@/lib/api/emailApi";
import type { CreateEmailTemplateInput, UpdateEmailTemplateInput } from "@/app/types/email";

const TEMPLATES_KEY = ["email-templates"] as const;

export function useEmailTemplates(category?: string) {
  return useQuery({
    queryKey: [...TEMPLATES_KEY, category ?? "all"],
    queryFn: () => emailTemplateApi.list(category),
    staleTime: 15_000,
  });
}

export function useEmailTemplate(id: string | null) {
  return useQuery({
    queryKey: [...TEMPLATES_KEY, "detail", id],
    queryFn: () => emailTemplateApi.get(id as string),
    enabled: !!id,
  });
}

export function useEmailTemplateMutations() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const invalidate = () => queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY });

  const createMutation = useMutation({
    mutationFn: (input: CreateEmailTemplateInput) => emailTemplateApi.create(input),
    onSuccess: () => {
      invalidate();
      toast({ title: "Template created" });
    },
    onError: (error: any) =>
      toast({
        title: "Failed to create template",
        description: error?.response?.data?.message ?? error?.message,
        variant: "destructive",
      }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateEmailTemplateInput }) =>
      emailTemplateApi.update(id, input),
    onSuccess: () => {
      invalidate();
      toast({ title: "Template updated" });
    },
    onError: (error: any) =>
      toast({
        title: "Failed to update template",
        description: error?.response?.data?.message ?? error?.message,
        variant: "destructive",
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => emailTemplateApi.remove(id),
    onSuccess: () => {
      invalidate();
      toast({ title: "Template deleted" });
    },
    onError: (error: any) =>
      toast({
        title: "Failed to delete template",
        description: error?.response?.data?.message ?? error?.message,
        variant: "destructive",
      }),
  });

  return { createMutation, updateMutation, deleteMutation };
}