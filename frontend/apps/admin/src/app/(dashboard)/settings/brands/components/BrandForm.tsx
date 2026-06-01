"use client";

import { useState } from "react";
import { Brand, BankAccount } from "../types";
import { BankAccountRow } from "./BankAccountRow";
import { BankAccountDialog } from "./BankAccountDialog";
import { ColorPicker } from "./ColorPicker";
import { ConfirmDialog } from "@/components/confirm-model";
import { Can } from "@/components/can";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { usePermissions } from "@/hooks/use-permission";

interface BrandFormProps {
  brand: Brand;
  onChange: (brand: Brand) => void;
  onDeactivate: () => void;
  onDelete?: () => void;
  onSaveBankAccount: (account: BankAccount) => void;
  onDeleteBankAccount: (accountId: string) => void;
  onSetDefaultBankAccount: (accountId: string) => void;
  bankActionPending?: boolean;
  readOnly?: boolean;
  canToggleStatus?: boolean;
}

export function BrandForm({
  brand,
  onChange,
  onDeactivate,
  onDelete,
  onSaveBankAccount,
  onDeleteBankAccount,
  onSetDefaultBankAccount,
  bankActionPending = false,
  readOnly = false,
  canToggleStatus = true,
}: BrandFormProps) {
  const [bankDialog, setBankDialog] = useState<{
    open: boolean;
    account: BankAccount | null;
  }>({ open: false, account: null });

  const canEdit = usePermissions(["settings.manage", "brands.manage"]);

  // Delete bank account confirm state
  const [deleteBankTarget, setDeleteBankTarget] = useState<BankAccount | null>(
    null,
  );

  // Delete brand confirm state
  const [deleteBrandOpen, setDeleteBrandOpen] = useState(false);

  const set = (key: keyof Brand, value: unknown) =>
    onChange({ ...brand, [key]: value });

  const handleDeleteBankConfirmed = () => {
    if (!deleteBankTarget) return;
    onDeleteBankAccount(deleteBankTarget.id);
    setDeleteBankTarget(null);
  };

  const handleDeleteBrandConfirmed = () => {
    setDeleteBrandOpen(false);
    onDelete?.();
  };

  return (
    <div className="surface-panel p-6">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-md flex items-center justify-center"
            style={{ backgroundColor: brand.brandColor }}
          >
            {brand.logoUrl ? (
              <img
                src={brand.logoUrl}
                alt={brand.shortCode}
                className="object-scale-down w-full h-full"
              />
            ) : (
              <span className="text-white text-xs font-bold">
                {brand.shortCode}
              </span>
            )}
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              {brand.name}
            </h2>
            <p className="text-xs text-muted-foreground">
              Brand config · Prefix:{" "}
              <span className="font-mono">{brand.invoicePrefix}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={
              brand.isActive
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 text-xs"
                : "border-border bg-muted text-muted-foreground text-xs"
            }
          >
            <span
              className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${
                brand.isActive ? "bg-emerald-500" : "bg-zinc-400"
              }`}
            />
            {brand.isActive ? "active" : "inactive"}
          </Badge>

          {/* Deactivate/Activate — settings.manage only */}
          <Can permissions={["settings.manage", "brands.manage"]}>
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-7 border-red-200 text-red-600 hover:bg-red-50 hover:border-red-300"
              onClick={onDeactivate}
              disabled={!canToggleStatus}
            >
              {brand.isActive ? "Deactivate" : "Activate"}
            </Button>

            {/* Delete brand — settings.manage only, opens confirm modal */}
            {onDelete ? (
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-7 border-red-300 text-red-700 hover:bg-red-50"
                onClick={() => setDeleteBrandOpen(true)}
                disabled={readOnly}
              >
                Delete
              </Button>
            ) : null}
          </Can>
        </div>
      </div>

      {/* Fields */}
      <div className="grid gap-5">
        {/* Row 1 */}
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Legal Company Name
            </Label>
            <Input
              value={brand.name}
              onChange={(e) => set("name", e.target.value)}
              className="text-sm"
              disabled={readOnly || !!canEdit}
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Short Name / Code
            </Label>
            <Input
              value={brand.shortCode}
              onChange={(e) => set("shortCode", e.target.value.toUpperCase())}
              maxLength={6}
              className="text-sm font-mono"
              disabled={readOnly || !!canEdit}
            />
          </div>
        </div>

        {/* Row 2 */}
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Invoice Prefix
            </Label>
            <Input
              value={brand.invoicePrefix}
              onChange={(e) => set("invoicePrefix", e.target.value)}
              className="text-sm font-mono"
              disabled={readOnly || !!canEdit}
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              VAT / PAN Number
            </Label>
            <Input
              value={brand.vatPan}
              onChange={(e) => set("vatPan", e.target.value)}
              className="text-sm"
              disabled={readOnly || !!canEdit}
            />
          </div>
        </div>

        {/* Row 3 */}
        <div className="grid gap-1.5">
          <Label className="text-xs text-muted-foreground uppercase tracking-wide">
            Registered Address
          </Label>
          <Input
            value={brand.address}
            onChange={(e) => set("address", e.target.value)}
            className="text-sm"
            disabled={readOnly || !!canEdit}
          />
        </div>

        {/* Row 4 */}
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Phone
            </Label>
            <Input
              value={brand.phone}
              onChange={(e) => set("phone", e.target.value)}
              className="text-sm"
              disabled={readOnly || !!canEdit}
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Email
            </Label>
            <Input
              value={brand.email}
              onChange={(e) => set("email", e.target.value)}
              className="text-sm"
              disabled={readOnly || !!canEdit}
            />
          </div>
        </div>

        {/* Row 5 */}
        <div className="grid gap-1.5">
          <Label className="text-xs text-muted-foreground uppercase tracking-wide">
            Website
          </Label>
          <Input
            type="url"
            value={brand.website ?? ""}
            onChange={(e) => set("website", e.target.value)}
            className="text-sm"
            placeholder="https://brand.example.com"
            disabled={readOnly || !!canEdit}
          />
        </div>

        {/* Row 6 */}
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Logo URL
            </Label>
            <Input
              type="url"
              value={brand.logoUrl ?? ""}
              onChange={(e) => set("logoUrl", e.target.value)}
              className="text-sm"
              placeholder="https://cdn.example.com/logo.png"
              disabled={readOnly || !!canEdit}
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Letterhead URL
            </Label>
            <Input
              type="url"
              value={brand.letterheadUrl ?? ""}
              onChange={(e) => set("letterheadUrl", e.target.value)}
              className="text-sm"
              placeholder="https://cdn.example.com/letterhead.png"
              disabled={readOnly || !!canEdit}
            />
          </div>
        </div>

        {/* Brand Color */}
        <div className="grid gap-1.5">
          <Label className="text-xs text-muted-foreground uppercase tracking-wide">
            Brand Color
          </Label>
          <ColorPicker
            value={brand.brandColor}
            onChange={(c) => set("brandColor", c)}
            disabled={readOnly || !!canEdit}
          />
        </div>

        <Separator />

        {/* Bank Accounts */}
        <div>
          <Label className="text-xs text-muted-foreground uppercase tracking-wide mb-3 block">
            Bank Accounts
          </Label>

          {brand.bankAccounts.length > 0 ? (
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
                  {brand.bankAccounts.map((account) => (
                    <BankAccountRow
                      key={account.id}
                      account={account}
                      onEdit={(a) => setBankDialog({ open: true, account: a })}
                      // Pass full account so we can name it in the confirm dialog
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

          {/* Add bank account — settings.manage only */}
          <Can permissions={["settings.manage", "brands.manage"]}>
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
            ? `"${deleteBankTarget.accountName}" will be permanently removed and cannot be recovered.`
            : undefined
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        isLoading={bankActionPending}
        onConfirm={handleDeleteBankConfirmed}
        onCancel={() => setDeleteBankTarget(null)}
      />

      {/* Delete brand confirm */}
      <ConfirmDialog
        open={deleteBrandOpen}
        variant="danger"
        title="Delete brand?"
        description={`"${brand.name}" and all its bank accounts will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete Brand"
        cancelLabel="Cancel"
        onConfirm={handleDeleteBrandConfirmed}
        onCancel={() => setDeleteBrandOpen(false)}
      />
    </div>
  );
}
