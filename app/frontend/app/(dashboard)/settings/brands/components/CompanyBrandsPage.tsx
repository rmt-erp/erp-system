"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { Brand, BRAND_COLORS, Company } from "../types";
import { BrandForm } from "./BrandForm";
import { BrandList } from "./BrandList";
import { CompanyCard } from "./CompanyCard";
import { CompanyDialog } from "./CompanyDialog";
import { AddBrandDialog } from "./AddBrandDialog";
import { useBrandMutations } from "@/hooks/use-brand-mutation";

import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  brandApi,
  BrandDto,
  companyApi,
  CompanyDto,
  UpdateBrandPayload,
} from "@/lib/api/companyApi";
import { fiscalYearApi } from "@/lib/api/clientApi";
import { CheckCheck, Loader2, Plus } from "lucide-react";
import { usePermissions } from "@/hooks/use-permission";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function initialsFromName(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase())
    .join("")
    .slice(0, 6);
}

function colorFromId(id: string) {
  const hash = id
    .split("")
    .reduce((acc, ch) => (acc + ch.charCodeAt(0)) % BRAND_COLORS.length, 0);
  return BRAND_COLORS[hash] ?? BRAND_COLORS[0];
}

function cleanOptionalString(value?: string) {
  const v = value?.trim();
  return v ? v : undefined;
}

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
    bankAccounts: (dto.banks ?? []).map((bank) => ({
      id: bank.id,
      accountName: bank.accountName,
      bankName: bank.bankName,
      accountNumber: bank.accountNumber,
      swiftCode: bank.swiftCode ?? "",
      branch: bank.branchName ?? bank.branchAddress ?? "",
      currency: bank.currency,
      isDefault: bank.isDefault,
      isActive: bank.isActive,
    })),
  };
}

function mapBrand(dto: BrandDto): Brand {
  const shortCode =
    initialsFromName(dto.name) ||
    dto.invoicePrefix
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 6)
      .toUpperCase();
  return {
    id: dto.id,
    companyId: dto.companyId,
    name: dto.name,
    shortCode,
    invoicePrefix: dto.invoicePrefix,
    vatPan: dto.vatPan ?? "",
    address: dto.address ?? "",
    phone: dto.phone ?? "",
    email: dto.email ?? "",
    website: dto.website,
    brandColor: dto.brandColor ?? colorFromId(dto.id),
    logoUrl: dto.logoUrl,
    letterheadUrl: dto.letterHeadUrl,
    isActive: dto.isActive,
    bankAccounts: (dto.banks ?? []).map((bank) => ({
      id: bank.id,
      accountName: bank.accountName,
      bankName: bank.bankName,
      accountNumber: bank.accountNumber,
      swiftCode: bank.swiftCode ?? "",
      branch: bank.branchName ?? bank.branchAddress ?? "",
      currency: bank.currency,
      isDefault: bank.isDefault,
      isActive: bank.isActive,
    })),
  };
}

const EMPTY_BRAND_DTOS: BrandDto[] = [];
const EMPTY_FISCAL_YEARS: unknown[] = [];

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CompanyBrandsPage() {
  const { toast } = useToast();
  const canManage = usePermissions(["settings.manage", "brands.manage"]);

  // ── UI state ───────────────────────────────────────────────────────────────
  const [selectedId, setSelectedId] = useState<string>();
  const [editingId, setEditingId] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [companyDialogOpen, setCompanyDialogOpen] = useState(false);
  const [brandDialogOpen, setBrandDialogOpen] = useState(false);
  const [draftBrands, setDraftBrands] = useState<Brand[]>([]);

  // ── Queries ────────────────────────────────────────────────────────────────
  const { data: fiscalYearsData } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fiscalYearApi.getAll,
  });
  const hasAnyFy = (fiscalYearsData ?? EMPTY_FISCAL_YEARS).length > 0;

  const {
    data: companyDto,
    isLoading: companyLoading,
    isError: companyError,
    error: companyErr,
  } = useQuery({
    queryKey: ["company"],
    queryFn: () => companyApi.getCompanies().then((arr) => arr[0] ?? null),
    retry: false,
  });
  const company = useMemo(
    () => (companyDto ? mapCompany(companyDto) : null),
    [companyDto],
  );

  const {
    data: brandDtosData,
    isLoading: brandsLoading,
    isError: brandsError,
  } = useQuery({
    queryKey: ["brands", company?.id],
    queryFn: brandApi.getBrands,
    enabled: !!company?.id,
  });
  const brands = useMemo(
    () =>
      (brandDtosData ?? EMPTY_BRAND_DTOS)
        .filter((b) => b.companyId === company?.id)
        .map(mapBrand),
    [brandDtosData, company?.id],
  );

  // ── Derived ────────────────────────────────────────────────────────────────
  useEffect(() => {
    setDraftBrands(brands);
  }, [brands]);

  useEffect(() => {
    if (!selectedId && brands.length > 0) {
      setSelectedId(brands[0].id);
      setEditingId(brands[0].isActive ? brands[0].id : undefined);
    }
  }, [brands, selectedId]);

  const canMutateBrand = Boolean(company) && hasAnyFy;
  const selectedBrand = useMemo(
    () => draftBrands.find((b) => b.id === selectedId),
    [draftBrands, selectedId],
  );
  const selectedBrandInactive = Boolean(
    selectedBrand && !selectedBrand.isActive,
  );

  // ── Mutations ──────────────────────────────────────────────────────────────
  const {
    createBrandMutation,
    updateBrandMutation,
    deleteBrandMutation,
    toggleBrandMutation,
    createBankMutation,
    updateBankMutation,
    deleteBankMutation,
    defaultBankMutation,
    bankActionPending,
  } = useBrandMutations({
    companyId: company?.id,
    onBrandCreated: () => setBrandDialogOpen(false),
    onBrandDeleted: () => {
      setSelectedId(undefined);
      setEditingId(undefined);
    },
    onSavedFeedback: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    },
  });

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleBrandChange = useCallback(
    (updated: Brand) => {
      if (!canManage) return;
      setDraftBrands((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    },
    [canManage],
  );

  const handleSaveBrand = useCallback(() => {
    if (!canManage) return;
    if (!selectedBrand || !company?.id) return;
    if (!hasAnyFy) {
      toast({
        title: "Fiscal year required",
        description: "Create at least one fiscal year before editing brands.",
        variant: "destructive",
      });
      return;
    }
    if (!selectedBrand.name.trim() || !selectedBrand.vatPan.trim()) {
      toast({
        title: "Validation failed",
        description: "Brand name and VAT/PAN are required.",
        variant: "destructive",
      });
      return;
    }
    updateBrandMutation.mutate({
      id: selectedBrand.id,
      payload: {
        companyId: company.id,
        name: selectedBrand.name.trim(),
        brandColor: selectedBrand.brandColor,
        vatPan: cleanOptionalString(selectedBrand.vatPan),
        address: cleanOptionalString(selectedBrand.address),
        phone: cleanOptionalString(selectedBrand.phone),
        email: cleanOptionalString(selectedBrand.email),
        website: cleanOptionalString(selectedBrand.website),
        logoUrl: cleanOptionalString(selectedBrand.logoUrl),
        letterheadUrl: cleanOptionalString(selectedBrand.letterheadUrl),
        isActive: selectedBrand.isActive,
      } as UpdateBrandPayload,
    });
  }, [
    selectedBrand,
    company?.id,
    hasAnyFy,
    updateBrandMutation,
    toast,
    canManage,
  ]);

  const handleSaveBankAccount = useCallback(
    (account: Brand["bankAccounts"][number]) => {
      if (!canManage) return;
      if (!selectedBrand?.id || !selectedBrand.isActive) return;
      if (!hasAnyFy) return;
      const payload = {
        brandId: selectedBrand.id,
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
      const exists = selectedBrand.bankAccounts.some(
        (e) => e.id === account.id,
      );
      if (exists) {
        updateBankMutation.mutate({
          brandId: selectedBrand.id,
          bankId: account.id,
          payload,
        });
      } else {
        createBankMutation.mutate({ brandId: selectedBrand.id, payload });
      }
    },
    [
      selectedBrand,
      hasAnyFy,
      updateBankMutation,
      createBankMutation,
      canManage,
    ],
  );

  const handleDeleteBankAccount = useCallback(
    (bankId: string) => {
      if (!canManage) return;
      if (!selectedBrand?.id || !selectedBrand.isActive || !hasAnyFy) return;
      deleteBankMutation.mutate({ brandId: selectedBrand.id, bankId });
    },
    [selectedBrand, hasAnyFy, deleteBankMutation, canManage],
  );

  const handleSetDefaultBankAccount = useCallback(
    (bankId: string) => {
      if (!canManage) return;
      if (!selectedBrand?.id || !selectedBrand.isActive || !hasAnyFy) return;
      defaultBankMutation.mutate({ brandId: selectedBrand.id, bankId });
    },
    [selectedBrand, hasAnyFy, defaultBankMutation, canManage],
  );

  // ── Loading skeleton ───────────────────────────────────────────────────────
  if (companyLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-6 md:p-8">
        <div className="h-8 w-56 animate-pulse rounded-md bg-muted/70" />
        <div className="h-4 w-72 animate-pulse rounded-md bg-muted/70" />
        <div className="surface-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-10 w-48 animate-pulse rounded-md bg-muted/70" />
            <div className="h-8 w-28 animate-pulse rounded-md bg-muted/70" />
          </div>
        </div>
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

  // ── Save brand button (rendered in brands section header) ──────────────────
  const saveBrandBtn = selectedBrand?.isActive ? (
    <Can permissions={["settings.manage", "brands.manage"]}>
      <Button
        size="sm"
        onClick={handleSaveBrand}
        disabled={!canMutateBrand || updateBrandMutation.isPending}
        className="gap-1.5"
      >
        {updateBrandMutation.isPending ? (
          <>
            <Loader2 className="size-3.5 animate-spin" /> Saving...
          </>
        ) : saved ? (
          <>
            <CheckCheck className="size-3.5" /> Saved
          </>
        ) : (
          "Save Brand"
        )}
      </Button>
    </Can>
  ) : null;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-background p-6 md:p-8 page-enter">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Page header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Company & Brands
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Legal names, invoice prefixes, bank accounts
            </p>
          </div>
          {!company ? (
            <Can permissions={["settings.manage", "company.manage"]}>
              <Button size="sm" onClick={() => setCompanyDialogOpen(true)}>
                <Plus className="mr-1.5 size-3.5" /> Add Company
              </Button>
            </Can>
          ) : null}
        </div>

        {/* Fiscal year warning */}
        {!hasAnyFy ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
            <span>
              Create at least one fiscal year to enable brand mutations.
            </span>
            <Can permissions={["settings.manage", "fiscalYear.manage"]}>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="border-amber-500/40 bg-transparent text-amber-800 hover:bg-amber-500/15 dark:text-amber-200"
              >
                <Link href="/settings/fiscalYear">
                  <Plus className="mr-1 size-3.5" /> Add Fiscal Year
                </Link>
              </Button>
            </Can>
          </div>
        ) : null}

        {/* Company fetch error */}
        {companyError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {companyErr instanceof Error
              ? companyErr.message
              : "Failed to load company"}
          </div>
        ) : null}

        {/* No company */}
        {!company ? (
          <div className="rounded-xl border border-dashed border-border/80 bg-card p-10 text-center">
            <p className="text-sm text-muted-foreground">
              No company exists yet.
            </p>
            <Can permissions={["company.manage"]}>
              <Button
                className="mt-3"
                size="sm"
                onClick={() => setCompanyDialogOpen(true)}
              >
                <Plus className="mr-1.5 size-3.5" /> Add Company
              </Button>
            </Can>
          </div>
        ) : (
          <>
            {/* Company card */}
            {/* <CompanyCard
              company={company}
              onEdit={() => setCompanyDialogOpen(true)}
            /> */}

            {/* Brands section */}
            <section>
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Brands
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Select a brand to view or edit its configuration
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {saveBrandBtn}
                  <Can permissions={["settings.manage", "brands.manage"]}>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setBrandDialogOpen(true)}
                      disabled={!hasAnyFy}
                      className="gap-1.5"
                    >
                      <Plus className="size-3.5" /> Add Brand
                    </Button>
                  </Can>
                </div>
              </div>

              {brandsLoading ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="h-36 w-full animate-pulse rounded-xl bg-muted/70"
                      />
                    ))}
                  </div>
                  <div className="h-[460px] w-full animate-pulse rounded-xl bg-muted/70" />
                </div>
              ) : brandsError ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  Failed to load brands.
                </div>
              ) : brands.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/70 bg-card p-10 text-center">
                  <p className="text-sm text-muted-foreground">
                    No brands configured under this company yet.
                  </p>
                  <Can permissions={["settings.manage", "brands.manage"]}>
                    <Button
                      className="mt-3"
                      size="sm"
                      variant="outline"
                      onClick={() => setBrandDialogOpen(true)}
                      disabled={!hasAnyFy}
                    >
                      <Plus className="mr-1.5 size-3.5" /> Add Brand
                    </Button>
                  </Can>
                </div>
              ) : (
                <div className="space-y-6">
                  <BrandList
                    brands={draftBrands}
                    selectedId={selectedId}
                    editingId={editingId}
                    onSelect={(id) => {
                      setSelectedId(id);
                      const sel = draftBrands.find((b) => b.id === id);
                      setEditingId(sel?.isActive ? id : undefined);
                    }}
                  />

                  {selectedBrand ? (
                    <Can
                      permissions={["settings.view", "brands.view"]}
                      fallback={
                        <AccessDeniedFallback
                          mode="inline"
                          action="view brand details"
                        />
                      }
                    >
                      <BrandForm
                        brand={selectedBrand}
                        onChange={handleBrandChange}
                        onDeactivate={() =>
                          toggleBrandMutation.mutate({
                            id: selectedBrand.id,
                            isActive: !selectedBrand.isActive,
                          })
                        }
                        onDelete={() =>
                          deleteBrandMutation.mutate(selectedBrand.id)
                        }
                        onSaveBankAccount={handleSaveBankAccount}
                        onDeleteBankAccount={handleDeleteBankAccount}
                        onSetDefaultBankAccount={handleSetDefaultBankAccount}
                        bankActionPending={bankActionPending}
                        readOnly={
                          !canMutateBrand ||
                          deleteBrandMutation.isPending ||
                          toggleBrandMutation.isPending ||
                          selectedBrandInactive
                        }
                        canToggleStatus={
                          canMutateBrand &&
                          !deleteBrandMutation.isPending &&
                          !toggleBrandMutation.isPending
                        }
                      />
                    </Can>
                  ) : null}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Dialogs — rendered outside layout flow */}
      <Can permissions={["settings.manage", "company.manage"]}>
        <CompanyDialog
          open={companyDialogOpen}
          company={company}
          onClose={() => setCompanyDialogOpen(false)}
        />
        <AddBrandDialog
          open={brandDialogOpen}
          companyId={company?.id ?? ""}
          hasAnyFy={hasAnyFy}
          onClose={() => setBrandDialogOpen(false)}
          onCreate={(payload) => createBrandMutation.mutate(payload)}
          isCreating={createBrandMutation.isPending}
        />
      </Can>
    </div>
  );
}