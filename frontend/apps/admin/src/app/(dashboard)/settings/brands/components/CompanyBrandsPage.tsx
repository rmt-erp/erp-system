"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Brand, BRAND_COLORS, Company } from "../types";
import { BrandForm } from "./BrandForm";
import { BrandList } from "./BrandList";
import { CompanyCard } from "./CompanyCard";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import {
  brandApi,
  brandBankApi,
  BrandDto,
  companyApi,
  CompanyDto,
  CreateBrandPayload,
  CreateCompanyPayload,
  UpdateBrandPayload,
  UpdateCompanyPayload,
} from "@/lib/api/companyApi";
import { fiscalYearApi } from "@/lib/api/clientApi";

const DEFAULT_COMPANY_FORM: CreateCompanyPayload = {
  legalName: "",
  vatPan: "",
  registrationNumber: "",
  address: "",
  phone: "",
  email: "",
  website: "",
};

const DEFAULT_NEW_BRAND = {
  name: "",
  brandColor: BRAND_COLORS[0],
  vatPan: "",
  address: "",
  phone: "",
  email: "",
  website: "",
  logoUrl: "",
  letterheadUrl: "",
  isActive: true,
};

const EMPTY_BRAND_DTOS: BrandDto[] = [];
const EMPTY_FISCAL_YEARS: unknown[] = [];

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
  const next = value?.trim();
  return next ? next : undefined;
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
  };
}

function mapBrand(dto: BrandDto): Brand {
  const shortCode = initialsFromName(dto.name) || dto.invoicePrefix.replace(/[^A-Za-z]/g, "").slice(0, 6).toUpperCase();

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

export default function CompanyBrandsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [selectedId, setSelectedId] = useState<string>();
  const [editingId, setEditingId] = useState<string>();
  const [saved, setSaved] = useState(false);

  const [companyDialogOpen, setCompanyDialogOpen] = useState(false);
  const [companyForm, setCompanyForm] = useState<CreateCompanyPayload>(DEFAULT_COMPANY_FORM);

  const [brandDialogOpen, setBrandDialogOpen] = useState(false);
  const [newBrand, setNewBrand] = useState(DEFAULT_NEW_BRAND);

  const [draftBrands, setDraftBrands] = useState<Brand[]>([]);

  const { data: fiscalYearsData } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fiscalYearApi.getAll,
  });

  const fiscalYears = fiscalYearsData ?? EMPTY_FISCAL_YEARS;

  const {
    data: companyDto,
    isLoading: companyLoading,
    isError: companyError,
    error: companyErr,
  } = useQuery({
    queryKey: ["company"],
    queryFn: companyApi.getCompany,
    retry: false,
  });

  const company = useMemo(() => (companyDto ? mapCompany(companyDto) : null), [companyDto]);

  const {
    data: brandDtosData,
    isLoading: brandsLoading,
    isError: brandsError,
  } = useQuery({
    queryKey: ["brands", company?.id],
    queryFn: brandApi.getBrands,
    enabled: !!company?.id,
  });

  const brandDtos = brandDtosData ?? EMPTY_BRAND_DTOS;

  const brands = useMemo(
    () => brandDtos.filter((b) => b.companyId === company?.id).map(mapBrand),
    [brandDtos, company?.id],
  );

  useEffect(() => {
    setDraftBrands(brands);
  }, [brands]);

  useEffect(() => {
    if (company && companyDialogOpen) {
      setCompanyForm({
        legalName: company.legalName,
        vatPan: company.vatPan,
        registrationNumber: company.registrationNumber ?? "",
        address: company.address ?? "",
        phone: company.phone ?? "",
        email: company.email ?? "",
        website: company.website ?? "",
      });
    }
  }, [company, companyDialogOpen]);

  useEffect(() => {
    if (!selectedId && brands.length > 0) {
      setSelectedId(brands[0].id);
      setEditingId(brands[0].isActive ? brands[0].id : undefined);
    }
  }, [brands, selectedId]);

  const hasAnyFy = fiscalYears.length > 0;
  const canMutateBrand = Boolean(company) && hasAnyFy;

  const selectedBrand = useMemo(
    () => draftBrands.find((b) => b.id === selectedId),
    [draftBrands, selectedId],
  );
  const selectedBrandId = selectedBrand?.id;
  const selectedBrandInactive = Boolean(selectedBrand && !selectedBrand.isActive);

  const createCompanyMutation = useMutation({
    mutationFn: (payload: CreateCompanyPayload) => companyApi.createCompany(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["company"] });
      toast({ title: "Company created" });
      setCompanyDialogOpen(false);
      setCompanyForm(DEFAULT_COMPANY_FORM);
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to create company",
        description: error.message,
        variant: "destructive",
      }),
  });

  const updateCompanyMutation = useMutation({
    mutationFn: (payload: UpdateCompanyPayload) => companyApi.updateCompany(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["company"] });
      toast({ title: "Company updated" });
      setCompanyDialogOpen(false);
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to update company",
        description: error.message,
        variant: "destructive",
      }),
  });

  const createBrandMutation = useMutation({
    mutationFn: (payload: CreateBrandPayload) => brandApi.createBrand(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["brands", company?.id] });
      toast({ title: "Brand created" });
      setBrandDialogOpen(false);
      setNewBrand(DEFAULT_NEW_BRAND);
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
    }) =>
      brandApi.updateBrand(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["brands", company?.id] });
      toast({ title: "Brand updated" });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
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
      qc.invalidateQueries({ queryKey: ["brands", company?.id] });
      toast({ title: "Brand deleted" });
      setSelectedId(undefined);
      setEditingId(undefined);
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
      qc.invalidateQueries({ queryKey: ["brands", company?.id] });
      toast({ title: "Brand status updated" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to update brand status",
        description: error.message,
        variant: "destructive",
      }),
  });

  const createBankMutation = useMutation({
    mutationFn: ({ brandId, payload }: { brandId: string; payload: Parameters<typeof brandBankApi.createBank>[1] }) =>
      brandBankApi.createBank(brandId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["brands", company?.id] });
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
      qc.invalidateQueries({ queryKey: ["brands", company?.id] });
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
    mutationFn: ({ brandId, bankId }: { brandId: string; bankId: string }) => brandBankApi.deleteBank(brandId, bankId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["brands", company?.id] });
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
    mutationFn: ({ brandId, bankId }: { brandId: string; bankId: string }) => brandBankApi.setDefaultBank(brandId, bankId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["brands", company?.id] });
      toast({ title: "Default bank updated" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to set default bank",
        description: error.message,
        variant: "destructive",
      }),
  });

  const handleCompanySubmit = useCallback(() => {
    if (!companyForm.legalName.trim() || !companyForm.vatPan.trim()) {
      toast({
        title: "Validation failed",
        description: "Company legal name and VAT/PAN are required.",
        variant: "destructive",
      });
      return;
    }

    const payload: UpdateCompanyPayload = {
      legalName: companyForm.legalName.trim(),
      vatPan: companyForm.vatPan.trim(),
      registrationNumber: cleanOptionalString(companyForm.registrationNumber),
      address: cleanOptionalString(companyForm.address),
      phone: cleanOptionalString(companyForm.phone),
      email: cleanOptionalString(companyForm.email),
      website: cleanOptionalString(companyForm.website),
    };

    if (company) {
      updateCompanyMutation.mutate(payload);
      return;
    }

    createCompanyMutation.mutate(payload as CreateCompanyPayload);
  }, [company, companyForm, createCompanyMutation, updateCompanyMutation, toast]);

  const handleSaveBrand = useCallback(() => {
    if (!selectedBrand) return;
    if (!company?.id) {
      toast({
        title: "No company found",
        description: "Create company first.",
        variant: "destructive",
      });
      return;
    }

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
      },
    });
  }, [selectedBrand, company?.id, hasAnyFy, updateBrandMutation, toast]);

  const handleAddBrand = useCallback(() => {
    if (!company?.id) {
      toast({
        title: "No company found",
        description: "Create company first.",
        variant: "destructive",
      });
      return;
    }

    if (!hasAnyFy) {
      toast({
        title: "Fiscal year required",
        description: "Create at least one fiscal year before adding brands.",
        variant: "destructive",
      });
      return;
    }

    if (!newBrand.name.trim() || !newBrand.vatPan.trim()) {
      toast({
        title: "Validation failed",
        description: "Brand name and VAT/PAN are required.",
        variant: "destructive",
      });
      return;
    }

    createBrandMutation.mutate({
      companyId: company.id,
      name: newBrand.name.trim(),
      brandColor: newBrand.brandColor,
      vatPan: cleanOptionalString(newBrand.vatPan),
      address: cleanOptionalString(newBrand.address),
      phone: cleanOptionalString(newBrand.phone),
      email: cleanOptionalString(newBrand.email),
      website: cleanOptionalString(newBrand.website),
      logoUrl: cleanOptionalString(newBrand.logoUrl),
      letterheadUrl: cleanOptionalString(newBrand.letterheadUrl),
      isActive: newBrand.isActive,
    });
  }, [company?.id, createBrandMutation, hasAnyFy, newBrand, toast]);

  const handleBrandChange = useCallback((updated: Brand) => {
    setDraftBrands((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  const handleSaveBankAccount = useCallback(
    (account: Brand["bankAccounts"][number]) => {
      if (!selectedBrandId || !selectedBrand) return;
      if (!selectedBrand.isActive) {
        toast({
          title: "Brand is inactive",
          description: "Activate the brand before editing bank accounts.",
          variant: "destructive",
        });
        return;
      }
      if (!hasAnyFy) {
        toast({
          title: "Fiscal year required",
          description: "Create at least one fiscal year before updating bank accounts.",
          variant: "destructive",
        });
        return;
      }

      const payload = {
        brandId: selectedBrandId,
        bankName: account.bankName,
        accountName: account.accountName,
        accountNumber: account.accountNumber,
        // Backend bank entity stores both branch_name and branch_address.
        branchName: account.branch || "",
        branchAddress: account.branch || "",
        swiftCode: account.swiftCode || "",
        currency: account.currency,
        isDefault: account.isDefault,
        isActive: account.isActive,
      };

      const exists = selectedBrand.bankAccounts.some((existing) => existing.id === account.id);
      if (exists) {
        updateBankMutation.mutate({ brandId: selectedBrandId, bankId: account.id, payload });
        return;
      }

      createBankMutation.mutate({ brandId: selectedBrandId, payload });
    },
    [selectedBrandId, selectedBrand, hasAnyFy, toast, updateBankMutation, createBankMutation],
  );

  const handleDeleteBankAccount = useCallback(
    (bankId: string) => {
      if (!selectedBrandId) return;
      if (selectedBrand && !selectedBrand.isActive) {
        toast({
          title: "Brand is inactive",
          description: "Activate the brand before editing bank accounts.",
          variant: "destructive",
        });
        return;
      }
      if (!hasAnyFy) return;
      deleteBankMutation.mutate({ brandId: selectedBrandId, bankId });
    },
    [selectedBrandId, selectedBrand, hasAnyFy, deleteBankMutation, toast],
  );

  const handleSetDefaultBankAccount = useCallback(
    (bankId: string) => {
      if (!selectedBrandId) return;
      if (selectedBrand && !selectedBrand.isActive) {
        toast({
          title: "Brand is inactive",
          description: "Activate the brand before editing bank accounts.",
          variant: "destructive",
        });
        return;
      }
      if (!hasAnyFy) return;
      defaultBankMutation.mutate({ brandId: selectedBrandId, bankId });
    },
    [selectedBrandId, selectedBrand, hasAnyFy, defaultBankMutation, toast],
  );

  if (companyLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 animate-pulse rounded-md bg-muted/70" />
        <div className="h-4 w-72 animate-pulse rounded-md bg-muted/70" />
        <div className="surface-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-10 w-48 animate-pulse rounded-md bg-muted/70" />
            <div className="h-8 w-28 animate-pulse rounded-md bg-muted/70" />
          </div>
          <div className="h-4 w-full animate-pulse rounded-md bg-muted/70" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
          <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
          <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-6 md:p-8 page-enter">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Company & Brands</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Section 2.3 · Legal names, invoice prefixes, bank accounts
            </p>
          </div>

          <div className="flex gap-2">
            {!company ? (
              <Button variant="outline" size="sm" className="text-sm" onClick={() => setCompanyDialogOpen(true)}>
                + Add Company
              </Button>
            ) : null}
          </div>
        </div>

        {!hasAnyFy ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
            <span>Create at least one fiscal year to enable brand mutations.</span>
            <Button asChild size="sm" variant="outline" className="border-amber-500/40 bg-transparent text-amber-800 hover:bg-amber-500/15 dark:text-amber-200">
              <Link href="/settings/fiscalYear">+ Add Fiscal Year</Link>
            </Button>
          </div>
        ) : null}

        {companyError ? (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {companyErr instanceof Error ? companyErr.message : "Failed to load company"}
          </div>
        ) : null}

        {!company ? (
          <div className="rounded-xl border border-dashed border-border/80 bg-card p-8 text-center">
            <p className="text-sm text-muted-foreground">No company exists yet.</p>
            <Button className="mt-3" size="sm" onClick={() => setCompanyDialogOpen(true)}>
              Add Company
            </Button>
          </div>
        ) : (
          <>
            <CompanyCard company={company} canEdit onEdit={() => setCompanyDialogOpen(true)} />

            {brands.length > 0 ? (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-sm"
                  onClick={() => setBrandDialogOpen(true)}
                  disabled={!hasAnyFy}
                >
                  + Add Brand
                </Button>

                {selectedBrand ? (
                  selectedBrand.isActive ? (
                    <Button
                      size="sm"
                      className="text-sm"
                      onClick={handleSaveBrand}
                      disabled={!canMutateBrand || updateBrandMutation.isPending}
                    >
                      {updateBrandMutation.isPending ? "Saving..." : saved ? "✓ Saved" : "Save Brand"}
                    </Button>
                  ) : null
                ) : null}
              </div>
            ) : null}

            {brandsLoading ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
                  <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
                  <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
                </div>
                <div className="h-[460px] w-full animate-pulse rounded-xl bg-muted/70" />
              </div>
            ) : brandsError ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                Failed to load brands.
              </div>
            ) : brands.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/70 bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground">No brands configured under this company yet.</p>
                <Button className="mt-3" size="sm" variant="outline" onClick={() => setBrandDialogOpen(true)} disabled={!hasAnyFy}>
                  Add Brand
                </Button>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <BrandList
                    brands={draftBrands}
                    selectedId={selectedId}
                    editingId={editingId}
                    onSelect={(id) => {
                      setSelectedId(id);
                      const selected = draftBrands.find((brand) => brand.id === id);
                      setEditingId(selected?.isActive ? id : undefined);
                    }}
                  />
                </div>

                {selectedBrand ? (
                  <BrandForm
                    brand={selectedBrand}
                    onChange={handleBrandChange}
                    onDeactivate={() =>
                      toggleBrandMutation.mutate({
                        id: selectedBrand.id,
                        isActive: !selectedBrand.isActive,
                      })
                    }
                    onDelete={() => deleteBrandMutation.mutate(selectedBrand.id)}
                    onSaveBankAccount={handleSaveBankAccount}
                    onDeleteBankAccount={handleDeleteBankAccount}
                    onSetDefaultBankAccount={handleSetDefaultBankAccount}
                    bankActionPending={
                      createBankMutation.isPending ||
                      updateBankMutation.isPending ||
                      deleteBankMutation.isPending ||
                      defaultBankMutation.isPending
                    }
                    readOnly={
                      !canMutateBrand ||
                      deleteBrandMutation.isPending ||
                      toggleBrandMutation.isPending ||
                      selectedBrandInactive
                    }
                    canToggleStatus={canMutateBrand && !deleteBrandMutation.isPending && !toggleBrandMutation.isPending}
                  />
                ) : null}
              </>
            )}
          </>
        )}
      </div>

      <Dialog open={companyDialogOpen} onOpenChange={setCompanyDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{company ? "Edit Company" : "Add Company"}</DialogTitle>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Legal Name *</Label>
                <Input
                  value={companyForm.legalName}
                  onChange={(e) => setCompanyForm((prev) => ({ ...prev, legalName: e.target.value }))}
                  placeholder="Royal Mountain Travel"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>VAT/PAN *</Label>
                <Input
                  value={companyForm.vatPan}
                  onChange={(e) => setCompanyForm((prev) => ({ ...prev, vatPan: e.target.value }))}
                  placeholder="603718440"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Registration Number</Label>
                <Input
                  value={companyForm.registrationNumber}
                  onChange={(e) => setCompanyForm((prev) => ({ ...prev, registrationNumber: e.target.value }))}
                  placeholder="REG-2026-001"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Phone</Label>
                <Input
                  value={companyForm.phone}
                  onChange={(e) => setCompanyForm((prev) => ({ ...prev, phone: e.target.value }))}
                  placeholder="+977-1-4266110"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={companyForm.email}
                  onChange={(e) => setCompanyForm((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="info@royalmountain.com"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Website</Label>
                <Input
                  type="url"
                  value={companyForm.website}
                  onChange={(e) => setCompanyForm((prev) => ({ ...prev, website: e.target.value }))}
                  placeholder="https://royalmountain.com"
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Address</Label>
              <Input
                value={companyForm.address}
                onChange={(e) => setCompanyForm((prev) => ({ ...prev, address: e.target.value }))}
                placeholder="Thamel, Kathmandu"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCompanyDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCompanySubmit}
              disabled={createCompanyMutation.isPending || updateCompanyMutation.isPending}
            >
              {createCompanyMutation.isPending || updateCompanyMutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={brandDialogOpen} onOpenChange={setBrandDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add New Brand</DialogTitle>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="grid gap-1.5">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Brand Name *</Label>
                <Input
                  value={newBrand.name}
                  onChange={(e) => setNewBrand((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Royal High Routes"
                />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">VAT / PAN *</Label>
                <Input
                  value={newBrand.vatPan}
                  onChange={(e) => setNewBrand((prev) => ({ ...prev, vatPan: e.target.value }))}
                  placeholder="603718441"
                />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Phone</Label>
                <Input
                  value={newBrand.phone}
                  onChange={(e) => setNewBrand((prev) => ({ ...prev, phone: e.target.value }))}
                  placeholder="+977-1-4266110"
                />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Email</Label>
                <Input
                  type="email"
                  value={newBrand.email}
                  onChange={(e) => setNewBrand((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="brand@royalmountain.com"
                />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Website</Label>
                <Input
                  type="url"
                  value={newBrand.website}
                  onChange={(e) => setNewBrand((prev) => ({ ...prev, website: e.target.value }))}
                  placeholder="https://brand.royalmountain.com"
                />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Logo URL</Label>
                <Input
                  type="url"
                  value={newBrand.logoUrl}
                  onChange={(e) => setNewBrand((prev) => ({ ...prev, logoUrl: e.target.value }))}
                  placeholder="https://cdn.example.com/logo.png"
                />
              </div>
              <div className="grid gap-1.5 md:col-span-2">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Letterhead URL</Label>
                <Input
                  type="url"
                  value={newBrand.letterheadUrl}
                  onChange={(e) => setNewBrand((prev) => ({ ...prev, letterheadUrl: e.target.value }))}
                  placeholder="https://cdn.example.com/letterhead.png"
                />
              </div>
              <div className="md:col-span-2 grid gap-1.5">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Address</Label>
                <Input
                  value={newBrand.address}
                  onChange={(e) => setNewBrand((prev) => ({ ...prev, address: e.target.value }))}
                  placeholder="Lazimpat, Kathmandu"
                />
              </div>
              <div className="md:col-span-2 flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-zinc-800">Brand Active</p>
                  <p className="text-xs text-zinc-500">Inactive brands remain hidden from active booking operations.</p>
                </div>
                <Switch
                  checked={newBrand.isActive}
                  onCheckedChange={(v) => setNewBrand((prev) => ({ ...prev, isActive: v }))}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setBrandDialogOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleAddBrand} disabled={createBrandMutation.isPending || !hasAnyFy}>
              {createBrandMutation.isPending ? "Creating..." : "Create Brand"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
