"use client";

import { useRef, useState } from "react";
import { Company, BankAccount } from "../types";
import { BankAccountRow } from "../../brands/components/BankAccountRow";
import { BankAccountDialog } from "../../brands/components/BankAccountDialog";
import { ConfirmDialog } from "@/components/confirm-model";
import { Can } from "@/components/can";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { usePermissions } from "@/hooks/use-permission";
import { uploadCompanyLogo, resolveStaticUrl } from "@/lib/api/companyApi";
import { useToast } from "@/hooks/use-toast";
import { Building2, Upload, Loader2 } from "lucide-react";

interface CompanyFormCardProps {
  company: Company;
  onChange: (company: Company) => void;
  onDelete?: () => void;
  onSaveBankAccount: (account: BankAccount) => void;
  onDeleteBankAccount: (bankId: string) => void;
  onSetDefaultBankAccount: (bankId: string) => void;
  bankActionPending?: boolean;
  readOnly?: boolean;
}

export function CompanyFormCard({
  company,
  onChange,
  onDelete,
  onSaveBankAccount,
  onDeleteBankAccount,
  onSetDefaultBankAccount,
  bankActionPending = false,
  readOnly = false,
}: CompanyFormCardProps) {
  const { toast } = useToast();
  const canEdit = usePermissions(["settings.manage", "company.manage"]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [bankDialog, setBankDialog] = useState<{
    open: boolean;
    account: BankAccount | null;
  }>({ open: false, account: null });

  const [deleteBankTarget, setDeleteBankTarget] = useState<BankAccount | null>(
    null,
  );
  const [deleteCompanyOpen, setDeleteCompanyOpen] = useState(false);

  const set = (key: keyof Company, value: unknown) =>
    onChange({ ...company, [key]: value });

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const { url } = await uploadCompanyLogo(file);
      set("logoUrl", url);
      toast({ title: "Logo uploaded" });
    } catch (err) {
      toast({
        title: "Logo upload failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteBankConfirmed = () => {
    if (!deleteBankTarget) return;
    onDeleteBankAccount(deleteBankTarget.id);
    setDeleteBankTarget(null);
  };

  const isReadOnly = readOnly || !canEdit;

  return (
    <div className="surface-panel p-6">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center overflow-hidden border border-border/60">
            {company.logoUrl ? (
              <img
                src={resolveStaticUrl(company.logoUrl)}
                alt={company.legalName}
                className="object-contain w-full h-full"
              />
            ) : (
              <Building2 className="w-5 h-5 text-primary" />
            )}
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              {company.legalName}
            </h2>
            <p className="text-xs text-muted-foreground">
              VAT/PAN: {company.vatPan}
            </p>
          </div>
        </div>

        <Can permissions={["settings.manage", "company.manage"]}>
          <div className="flex items-center gap-2">
            {onDelete ? (
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-7 border-red-300 text-red-700 hover:bg-red-50"
                onClick={() => setDeleteCompanyOpen(true)}
                disabled={readOnly}
              >
                Delete
              </Button>
            ) : null}
          </div>
        </Can>
      </div>

      <div className="grid gap-5">
        {/* Logo Upload */}
        <div className="grid gap-1.5">
          <Label className="text-xs text-muted-foreground uppercase tracking-wide">
            Company Logo
          </Label>
          <div className="flex items-center gap-3">
            <div className="w-16 h-16 rounded-lg border border-dashed border-border/80 bg-muted/30 flex items-center justify-center overflow-hidden">
              {company.logoUrl ? (
                <img
                  src={resolveStaticUrl(company.logoUrl)}
                  alt="Logo"
                  className="object-contain w-full h-full"
                />
              ) : (
                <Building2 className="w-6 h-6 text-muted-foreground/50" />
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleLogoUpload}
                disabled={isReadOnly || uploadingLogo}
              />
              <Can permissions={["settings.manage", "company.manage"]}>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs h-8 gap-1.5"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isReadOnly || uploadingLogo}
                >
                  {uploadingLogo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {uploadingLogo ? "Uploading…" : "Upload Logo"}
                </Button>
              </Can>
              <p className="text-xs text-muted-foreground">
                PNG, JPG, SVG · max 2 MB
              </p>
            </div>
          </div>
        </div>

        <Separator />

        {/* Row 1 */}
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Legal Company Name *
            </Label>
            <Input
              value={company.legalName}
              onChange={(e) => set("legalName", e.target.value)}
              className="text-sm"
              disabled={isReadOnly}
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              VAT / PAN Number *
            </Label>
            <Input
              value={company.vatPan}
              onChange={(e) => set("vatPan", e.target.value)}
              className="text-sm"
              disabled={isReadOnly}
            />
          </div>
        </div>

        {/* Row 2 */}
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Registration Number
            </Label>
            <Input
              value={company.registrationNumber ?? ""}
              onChange={(e) => set("registrationNumber", e.target.value)}
              className="text-sm"
              disabled={isReadOnly}
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Phone
            </Label>
            <Input
              value={company.phone ?? ""}
              onChange={(e) => set("phone", e.target.value)}
              className="text-sm"
              disabled={isReadOnly}
            />
          </div>
        </div>

        {/* Row 3 */}
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Email
            </Label>
            <Input
              type="email"
              value={company.email ?? ""}
              onChange={(e) => set("email", e.target.value)}
              className="text-sm"
              disabled={isReadOnly}
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Website
            </Label>
            <Input
              type="url"
              value={company.website ?? ""}
              onChange={(e) => set("website", e.target.value)}
              className="text-sm"
              placeholder="https://example.com"
              disabled={isReadOnly}
            />
          </div>
        </div>

        {/* Row 4 — Address */}
        <div className="grid gap-1.5">
          <Label className="text-xs text-muted-foreground uppercase tracking-wide">
            Registered Address
          </Label>
          <Input
            value={company.address ?? ""}
            onChange={(e) => set("address", e.target.value)}
            className="text-sm"
            disabled={isReadOnly}
          />
        </div>

        <Separator />

        {/* Bank Accounts */}
        <div>
          <Label className="text-xs text-muted-foreground uppercase tracking-wide mb-3 block">
            Bank Accounts
          </Label>

          {company.bankAccounts.length > 0 ? (
            <div className="rounded-lg border border-border/70 overflow-hidden mb-3">
              <table className="w-full">
                <thead>
                  <tr className="bg-muted/50 border-b border-border/70">
                    <th className="py-2 px-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Account Name
                    </th>
                    <th className="py-2 px-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Bank
                    </th>
                    <th className="py-2 px-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Account No.
                    </th>
                    <th className="py-2 px-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Currency
                    </th>
                    <th className="py-2 px-4" />
                  </tr>
                </thead>
                <tbody>
                  {company.bankAccounts.map((account) => (
                    <BankAccountRow
                      key={account.id}
                      account={account}
                      onEdit={(a) => setBankDialog({ open: true, account: a })}
                      onDelete={(a) => setDeleteBankTarget(a)}
                      onSetDefault={onSetDefaultBankAccount}
                      disabled={readOnly || bankActionPending}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border/80 py-6 text-center mb-3">
              <p className="text-sm text-muted-foreground">
                No bank accounts added yet
              </p>
            </div>
          )}

          <Can permissions={["settings.manage", "company.manage"]}>
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-8"
              onClick={() => setBankDialog({ open: true, account: null })}
              disabled={readOnly || bankActionPending}
            >
              + Add Bank Account
            </Button>
          </Can>
        </div>
      </div>

      {/* Bank account add/edit dialog */}
      <BankAccountDialog
        open={bankDialog.open}
        account={bankDialog.account}
        onClose={() => setBankDialog({ open: false, account: null })}
        onSave={(saved) => {
          onSaveBankAccount(saved);
          setBankDialog({ open: false, account: null });
        }}
        isSaving={bankActionPending}
      />

      {/* Delete bank account confirm */}
      <ConfirmDialog
        open={!!deleteBankTarget}
        variant="danger"
        title="Delete bank account?"
        description={
          deleteBankTarget
            ? `"${deleteBankTarget.accountName}" will be permanently removed.`
            : undefined
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        isLoading={bankActionPending}
        onConfirm={handleDeleteBankConfirmed}
        onCancel={() => setDeleteBankTarget(null)}
      />

      {/* Delete company confirm */}
      <ConfirmDialog
        open={deleteCompanyOpen}
        variant="danger"
        title="Delete company?"
        description={`"${company.legalName}" and all its data will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete Company"
        cancelLabel="Cancel"
        onConfirm={() => {
          setDeleteCompanyOpen(false);
          onDelete?.();
        }}
        onCancel={() => setDeleteCompanyOpen(false)}
      />
    </div>
  );
}