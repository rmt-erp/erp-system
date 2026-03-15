"use client";

import { useState, useEffect } from "react";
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

interface BankAccountDialogProps {
  open: boolean;
  account: BankAccount | null;
  onClose: () => void;
  onSave: (account: BankAccount) => void;
  isSaving?: boolean;
}

const EMPTY: Omit<BankAccount, "id"> = {
  accountName: "",
  bankName: "",
  accountNumber: "",
  swiftCode: "",
  branch: "",
  currency: "NPR",
  isDefault: false,
  isActive: true,
};

export function BankAccountDialog({
  open,
  account,
  onClose,
  onSave,
  isSaving = false,
}: BankAccountDialogProps) {
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (account) {
      setForm(account);
    } else {
      setForm(EMPTY);
    }
  }, [account, open]);

  const set = (key: string, value: unknown) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handleSave = () => {
    onSave({
      ...form,
      id: account?.id ?? crypto.randomUUID(),
    } as BankAccount);
    if (!isSaving) {
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {account ? "Edit Bank Account" : "Add Bank Account"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Account Name
            </Label>
            <Input
              value={form.accountName}
              onChange={(e) => set("accountName", e.target.value)}
              placeholder="e.g. Royal Mountain Travel — NPR"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                Bank Name
              </Label>
              <Input
                value={form.bankName}
                onChange={(e) => set("bankName", e.target.value)}
                placeholder="NIC Asia Bank"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                Currency
              </Label>
              <Input
                value={form.currency}
                onChange={(e) => set("currency", e.target.value.toUpperCase())}
                maxLength={3}
                placeholder="NPR"
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">
              Account Number
            </Label>
            <Input
              value={form.accountNumber}
              onChange={(e) => set("accountNumber", e.target.value)}
              placeholder="0040103204000"
            />
          </div>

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
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={
              isSaving ||
              !form.accountName ||
              !form.bankName ||
              !form.accountNumber
            }
          >
            {isSaving ? "Saving..." : "Save Account"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
