"use client";

import { useState, useEffect, useRef } from "react";
import { BankAccount } from "../types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Can } from "@/components/can";
import { ConfirmDialog } from "@/components/confirm-model";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

interface BankAccountDialogProps {
  open: boolean;
  account: BankAccount | null;
  onClose: () => void;
  onSave: (account: BankAccount) => void;
  isSaving?: boolean;
}

type FormState = Omit<BankAccount, "id">;

const EMPTY: FormState = {
  accountName: "",
  bankName: "",
  accountNumber: "",
  swiftCode: "",
  branch: "",
  currency: "NPR",
  isDefault: false,
  isActive: true,
};

const CURRENCIES = [
  { code: "NPR", label: "NPR — Nepalese Rupee" },
  { code: "USD", label: "USD — US Dollar" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "INR", label: "INR — Indian Rupee" },
  { code: "AUD", label: "AUD — Australian Dollar" },
  { code: "CAD", label: "CAD — Canadian Dollar" },
  { code: "JPY", label: "JPY — Japanese Yen" },
  { code: "CNY", label: "CNY — Chinese Yuan" },
  { code: "CHF", label: "CHF — Swiss Franc" },
];

type FormErrors = Partial<Record<keyof FormState, string>>;

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {};
  if (!form.accountName.trim()) errors.accountName = "Account name is required";
  if (!form.bankName.trim()) errors.bankName = "Bank name is required";
  if (!form.accountNumber.trim())
    errors.accountNumber = "Account number is required";
  return errors;
}

export function BankAccountDialog({
  open,
  account,
  onClose,
  onSave,
  isSaving = false,
}: BankAccountDialogProps) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const prevAccountId = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!open) return;

    const incomingId = account?.id;
    const accountChanged = incomingId !== prevAccountId.current;
    prevAccountId.current = incomingId;

    if (accountChanged) {
      setForm(account ? { ...account } : { ...EMPTY });
      setErrors({});
      setIsDirty(false);
    }
  }, [open, account]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setIsDirty(true);
    setErrors((e) => {
      if (!e[key]) return e;
      const next = { ...e };
      delete next[key];
      return next;
    });
  };

  const handleClose = () => {
    if (isDirty) {
      setConfirmDiscardOpen(true);
    } else {
      onClose();
    }
  };

  const handleDiscardConfirmed = () => {
    setConfirmDiscardOpen(false);
    onClose();
  };

  const handleSave = () => {
    const validationErrors = validate(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    onSave({
      ...form,
      ...(account?.id ? { id: account.id } : {}),
    } as BankAccount);
  };

  return (
    <>
      {/*
        Can with an explicit fallback so unauthorized state is visible and
        debuggable rather than silently rendering nothing.
      */}
      <Can
        permissions={["settings.manage", "brands.manage"]}
        fallback={
          <AccessDeniedFallback
            open={open}
            onClose={onClose}
            action="manage bank accounts"
          />
        }
      >
        <Dialog
          open={open}
          onOpenChange={(nextOpen) => !nextOpen && handleClose()}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">
                {account ? "Edit Bank Account" : "Add Bank Account"}
              </DialogTitle>
            </DialogHeader>

            <div className="grid gap-4 py-2">
              {/* Account Name */}
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                  Account Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={form.accountName}
                  onChange={(e) => set("accountName", e.target.value)}
                  placeholder="e.g. Royal Mountain Travel — NPR"
                  aria-invalid={!!errors.accountName}
                />
                {errors.accountName && (
                  <p className="text-xs text-destructive">
                    {errors.accountName}
                  </p>
                )}
              </div>

              {/* Bank Name + Currency */}
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                    Bank Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    value={form.bankName}
                    onChange={(e) => set("bankName", e.target.value)}
                    placeholder="NIC Asia Bank"
                    aria-invalid={!!errors.bankName}
                  />
                  {errors.bankName && (
                    <p className="text-xs text-destructive">
                      {errors.bankName}
                    </p>
                  )}
                </div>

                <div className="grid gap-1.5">
                  <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                    Currency
                  </Label>
                  <Select
                    value={form.currency}
                    onValueChange={(v) => set("currency", v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select currency" />
                    </SelectTrigger>
                    <SelectContent>
                      {CURRENCIES.map(({ code, label }) => (
                        <SelectItem key={code} value={code}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Account Number */}
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                  Account Number <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={form.accountNumber}
                  onChange={(e) => set("accountNumber", e.target.value)}
                  placeholder="0040103204000"
                  aria-invalid={!!errors.accountNumber}
                />
                {errors.accountNumber && (
                  <p className="text-xs text-destructive">
                    {errors.accountNumber}
                  </p>
                )}
              </div>

              {/* Branch + SWIFT */}
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                    Branch
                  </Label>
                  <Input
                    value={form.branch ?? ""}
                    onChange={(e) => set("branch", e.target.value)}
                    placeholder="Thamel"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                    SWIFT Code
                  </Label>
                  <Input
                    value={form.swiftCode ?? ""}
                    onChange={(e) => set("swiftCode", e.target.value)}
                    placeholder="NICBNPKA"
                  />
                </div>
              </div>

              {/* Default toggle */}
              <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/50 px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Set as default
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Used on invoices and vouchers
                  </p>
                </div>
                <Switch
                  checked={form.isDefault}
                  onCheckedChange={(v) => set("isDefault", v)}
                />
              </div>

              {/* Active toggle */}
              <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/50 px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-foreground">Active</p>
                  <p className="text-xs text-muted-foreground">
                    Inactive accounts are hidden from invoices
                  </p>
                </div>
                <Switch
                  checked={form.isActive}
                  onCheckedChange={(v) => set("isActive", v)}
                />
              </div>
            </div>

            <DialogFooter>
              <Can permissions={["brands.manage", "settings.manage"]}>
                <Button variant="outline" size="sm" onClick={handleClose}>
                  Cancel
                </Button>
              </Can>
              <Can permissions={["brands.manage", "settings.manage"]}>
                <Button size="sm" onClick={handleSave} disabled={isSaving}>
                  {isSaving ? "Saving..." : "Save Account"}
                </Button>
              </Can>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Can>

      <ConfirmDialog
        open={confirmDiscardOpen}
        variant="warning"
        title="Discard unsaved changes?"
        description="You've made changes that haven't been saved yet. Closing now will lose them."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onConfirm={handleDiscardConfirmed}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </>
  );
}
