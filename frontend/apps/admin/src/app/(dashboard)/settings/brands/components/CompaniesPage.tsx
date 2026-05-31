"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Company, BankAccount } from "../types";
import { CompanyCard } from "./CompanyCard";
import { CompanyFormCard } from "./CompanyFormCard";
import { AddCompanyDialog } from "./AddCompanyDialog";
import { useCompanyMutations } from "@/hooks/use-company-mutation";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  companyApi,
  CompanyDto,
  CreateCompanyPayload,
  UpdateCompanyPayload,
} from "@/lib/api/companyApi";
import { CheckCheck, Loader2, Plus } from "lucide-react";
import { usePermissions } from "@/hooks/use-permission";

// ── Mapper ─────────────────────────────────────────────────────────────────────

function mapCompany(dto: CompanyDto): Company {
  return {
    id: dto.id,
    legalName: dto.legalName,
    vatPan: dto.vatPan,
    registrationNumber: dto.registrationNumber,
    address: dto.address,
    phone: dto.phone,
    email: dto.email,
    website: dto.website,
    logoUrl: dto.logoUrl,
    bankAccounts: (dto.banks ?? []).map((b) => ({
      id: b.id,
      accountName: b.accountName,
      bankName: b.bankName,
      accountNumber: b.accountNumber,
      swiftCode: b.swiftCode ?? "",
      branch: b.branchName ?? b.branchAddress ?? "",
      currency: b.currency,
      isDefault: b.isDefault,
      isActive: b.isActive,
    })),
  };
}

function cleanOptionalString(value?: string) {
  const v = value?.trim();
  return v ? v : undefined;
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function CompaniesPage() {
  const { toast } = useToast();
  const canManage = usePermissions(["settings.manage", "company.manage"]);

  // ── UI state ────────────────────────────────────────────────────────────────
  const [selectedId, setSelectedId] = useState<string>();
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [draftCompanies, setDraftCompanies] = useState<Company[]>([]);

  // ── Query ───────────────────────────────────────────────────────────────────
  const {
    data: companiesData,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["companies"],
    queryFn: companyApi.getCompanies,
  });

  const companies = useMemo(
    () => (companiesData ?? []).map(mapCompany),
    [companiesData],
  );

  // ── Sync draft with fetched data ────────────────────────────────────────────
  useEffect(() => {
    setDraftCompanies(companies);
  }, [companies]);

  // Auto-select first company
  useEffect(() => {
    if (!selectedId && companies.length > 0) {
      setSelectedId(companies[0].id);
    }
  }, [companies, selectedId]);

  const selectedCompany = useMemo(
    () => draftCompanies.find((c) => c.id === selectedId),
    [draftCompanies, selectedId],
  );

  // ── Mutations ───────────────────────────────────────────────────────────────
  const {
    createCompanyMutation,
    updateCompanyMutation,
    deleteCompanyMutation,
    createBankMutation,
    updateBankMutation,
    deleteBankMutation,
    defaultBankMutation,
    bankActionPending,
  } = useCompanyMutations({
    onCreated: () => setAddDialogOpen(false),
    onDeleted: () => {
      setSelectedId(undefined);
    },
    onSavedFeedback: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    },
  });

  // ── Handlers ────────────────────────────────────────────────────────────────

  const handleCompanyChange = useCallback(
    (updated: Company) => {
      if (!canManage) return;
      setDraftCompanies((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c)),
      );
    },
    [canManage],
  );

  const handleSaveCompany = useCallback(() => {
    if (!canManage || !selectedCompany) return;
    if (!selectedCompany.legalName.trim() || !selectedCompany.vatPan.trim()) {
      toast({
        title: "Validation failed",
        description: "Legal name and VAT/PAN are required.",
        variant: "destructive",
      });
      return;
    }
    updateCompanyMutation.mutate({
      id: selectedCompany.id,
      payload: {
        legalName: selectedCompany.legalName.trim(),
        vatPan: selectedCompany.vatPan.trim(),
        registrationNumber: cleanOptionalString(selectedCompany.registrationNumber),
        address: cleanOptionalString(selectedCompany.address),
        phone: cleanOptionalString(selectedCompany.phone),
        email: cleanOptionalString(selectedCompany.email),
        website: cleanOptionalString(selectedCompany.website),
        logoUrl: cleanOptionalString(selectedCompany.logoUrl),
      } as UpdateCompanyPayload,
    });
  }, [selectedCompany, updateCompanyMutation, toast, canManage]);

  const handleSaveBankAccount = useCallback(
    (account: BankAccount) => {
      if (!canManage || !selectedCompany) return;
      const payload = {
        companyId: selectedCompany.id,
        bankName: account.bankName,
        accountName: account.accountName,
        accountNumber: account.accountNumber,
        branchName: account.branch || "",
        branchAddress: account.branch || "",
        swiftCode: account.swiftCode || "",
        currency: account.currency,
        isDefault: account.isDefault,
        isActive: account.isActive,
      };
      const exists = selectedCompany.bankAccounts.some((e) => e.id === account.id);
      if (exists) {
        updateBankMutation.mutate({
          companyId: selectedCompany.id,
          bankId: account.id,
          payload,
        });
      } else {
        createBankMutation.mutate({ companyId: selectedCompany.id, payload });
      }
    },
    [selectedCompany, createBankMutation, updateBankMutation, canManage],
  );

  const handleDeleteBankAccount = useCallback(
    (bankId: string) => {
      if (!canManage || !selectedCompany) return;
      deleteBankMutation.mutate({ companyId: selectedCompany.id, bankId });
    },
    [selectedCompany, deleteBankMutation, canManage],
  );

  const handleSetDefaultBankAccount = useCallback(
    (bankId: string) => {
      if (!canManage || !selectedCompany) return;
      defaultBankMutation.mutate({ companyId: selectedCompany.id, bankId });
    },
    [selectedCompany, defaultBankMutation, canManage],
  );

  // ── Loading ─────────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-6 md:p-8">
        <div className="h-8 w-56 animate-pulse rounded-md bg-muted/70" />
        <div className="h-4 w-72 animate-pulse rounded-md bg-muted/70" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-36 w-full animate-pulse rounded-xl bg-muted/70"
            />
          ))}
        </div>
      </div>
    );
  }

  // ── Save button ─────────────────────────────────────────────────────────────
  const saveBtn = selectedCompany ? (
    <Can permissions={["settings.manage", "company.manage"]}>
      <Button
        size="sm"
        onClick={handleSaveCompany}
        disabled={updateCompanyMutation.isPending}
        className="gap-1.5"
      >
        {updateCompanyMutation.isPending ? (
          <>
            <Loader2 className="size-3.5 animate-spin" /> Saving…
          </>
        ) : saved ? (
          <>
            <CheckCheck className="size-3.5" /> Saved
          </>
        ) : (
          "Save Company"
        )}
      </Button>
    </Can>
  ) : null;

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-background p-6 md:p-8 page-enter">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Page header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Companies
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Manage your companies, bank accounts, and logos
            </p>
          </div>
          <Can permissions={["settings.manage", "company.manage"]}>
            <Button size="sm" onClick={() => setAddDialogOpen(true)}>
              <Plus className="mr-1.5 size-3.5" /> Add Company
            </Button>
          </Can>
        </div>

        {/* Error */}
        {isError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error instanceof Error ? error.message : "Failed to load companies"}
          </div>
        ) : null}

        {/* Empty state */}
        {companies.length === 0 && !isError ? (
          <div className="rounded-xl border border-dashed border-border/80 bg-card p-10 text-center">
            <p className="text-sm text-muted-foreground">
              No companies added yet.
            </p>
            <Can permissions={["settings.manage", "company.manage"]}>
              <Button
                className="mt-3"
                size="sm"
                onClick={() => setAddDialogOpen(true)}
              >
                <Plus className="mr-1.5 size-3.5" /> Add Company
              </Button>
            </Can>
          </div>
        ) : null}

        {/* Company grid + detail */}
        {companies.length > 0 ? (
          <div className="space-y-6">
            {/* Section header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  All Companies
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Select a company to view or edit its details
                </p>
              </div>
              <div className="flex items-center gap-2">
                {saveBtn}
              </div>
            </div>

            {/* Company cards grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {draftCompanies.map((company) => (
                <CompanyCard
                  key={company.id}
                  company={company}
                  isSelected={selectedId === company.id}
                  onClick={() => setSelectedId(company.id)}
                />
              ))}
            </div>

            {/* Selected company form */}
            {selectedCompany ? (
              <Can
                permissions={["settings.view", "company.view"]}
                fallback={
                  <AccessDeniedFallback
                    mode="inline"
                    action="view company details"
                  />
                }
              >
                <CompanyFormCard
                  company={selectedCompany}
                  onChange={handleCompanyChange}
                  onDelete={() => deleteCompanyMutation.mutate(selectedCompany.id)}
                  onSaveBankAccount={handleSaveBankAccount}
                  onDeleteBankAccount={handleDeleteBankAccount}
                  onSetDefaultBankAccount={handleSetDefaultBankAccount}
                  bankActionPending={bankActionPending}
                  readOnly={
                    !canManage ||
                    deleteCompanyMutation.isPending ||
                    updateCompanyMutation.isPending
                  }
                />
              </Can>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Add company dialog */}
      <Can permissions={["settings.manage", "company.manage"]}>
        <AddCompanyDialog
          open={addDialogOpen}
          onClose={() => setAddDialogOpen(false)}
          onCreate={(payload: CreateCompanyPayload) =>
            createCompanyMutation.mutate(payload)
          }
          isCreating={createCompanyMutation.isPending}
        />
      </Can>
    </div>
  );
}