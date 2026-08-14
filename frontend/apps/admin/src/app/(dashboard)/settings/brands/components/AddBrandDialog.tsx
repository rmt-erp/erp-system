"use client";

/**
 * AddBrandDialog
 * Create-only brand modal. Owns its own form state and submission.
 */
import { useState } from "react";
import { BRAND_COLORS } from "../types";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { CreateBrandPayload } from "@/lib/api/companyApi";
import { usePermission } from "@/hooks/use-permission";
import { Can } from "@/components/can";

interface AddBrandDialogProps {
  open: boolean;
  companyId: string;
  hasAnyFy: boolean;
  onClose: () => void;
  onCreate: (payload: CreateBrandPayload) => void;
  isCreating: boolean;
}

const EMPTY = {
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

function cleanOptionalString(value?: string) {
  const v = value?.trim();
  return v ? v : undefined;
}

export function AddBrandDialog({
  open,
  companyId,
  hasAnyFy,
  onClose,
  onCreate,
  isCreating,
}: AddBrandDialogProps) {
  const { toast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const canManage = usePermission("settings.manage");

  const set = <K extends keyof typeof EMPTY>(
    key: K,
    value: (typeof EMPTY)[K],
  ) => setForm((p) => ({ ...p, [key]: value }));

  const handleCreate = () => {
    if (!canManage) return;
    if (!form.name.trim() || !form.vatPan.trim()) {
      toast({
        title: "Validation failed",
        description: "Brand name and VAT/PAN are required.",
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
    onCreate({
      companyId,
      name: form.name.trim(),
      brandColor: form.brandColor,
      vatPan: cleanOptionalString(form.vatPan),
      address: cleanOptionalString(form.address),
      phone: cleanOptionalString(form.phone),
      email: cleanOptionalString(form.email),
      website: cleanOptionalString(form.website),
      logoUrl: cleanOptionalString(form.logoUrl),
      letterheadUrl: cleanOptionalString(form.letterheadUrl),
      isActive: form.isActive,
    });
  };

  const handleClose = () => {
    setForm(EMPTY);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add New Brand</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Brand Name *
              </Label>
              <Input
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="e.g. Royal High Routes"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                VAT / PAN *
              </Label>
              <Input
                value={form.vatPan}
                onChange={(e) => set("vatPan", e.target.value)}
                placeholder="603718441"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Phone
              </Label>
              <Input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="+977-1-4266110"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Email
              </Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="brand@royalmountain.com"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Website
              </Label>
              <Input
                type="url"
                value={form.website}
                onChange={(e) => set("website", e.target.value)}
                placeholder="https://brand.royalmountain.com"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Logo URL
              </Label>
              <Input
                type="url"
                value={form.logoUrl}
                onChange={(e) => set("logoUrl", e.target.value)}
                placeholder="https://cdn.example.com/logo.png"
              />
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Letterhead URL
              </Label>
              <Input
                type="url"
                value={form.letterheadUrl}
                onChange={(e) => set("letterheadUrl", e.target.value)}
                placeholder="https://cdn.example.com/letterhead.png"
              />
            </div>
            <div className="md:col-span-2 grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Address
              </Label>
              <Input
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
                placeholder="Lazimpat, Kathmandu"
              />
            </div>
            <div className="md:col-span-2 flex items-center justify-between rounded-lg border border-border/70 bg-muted/50 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Brand Active
                </p>
                <p className="text-xs text-muted-foreground">
                  Inactive brands remain hidden from active booking operations.
                </p>
              </div>
              <Switch
                checked={form.isActive}
                onCheckedChange={(v) => set("isActive", v)}
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Can permissions={["brands.manage", "settings.manage"]}>
            <Button
              variant="outline"
              size="sm"
              onClick={handleClose}
              disabled={isCreating}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleCreate}
              disabled={isCreating || !hasAnyFy}
            >
              {isCreating ? "Creating..." : "Create Brand"}
            </Button>
          </Can>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}