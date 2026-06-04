"use client";

/**
 * CompanyDialog
 * Add / Edit company modal. Fully self-contained form + submit logic.
 */
import { useEffect, useState } from "react";
import { Company } from "../types";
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
import { useToast } from "@/hooks/use-toast";
import {
  CreateCompanyPayload,
  UpdateCompanyPayload,
} from "@/lib/api/companyApi";
import { useCompanyMutations } from "@/hooks/use-company-mutation";
import { Can } from "@/components/can";

interface CompanyDialogProps {
  open: boolean;
  company: Company | null;
  onClose: () => void;
}

const EMPTY: CreateCompanyPayload = {
  legalName: "",
  vatPan: "",
  registrationNumber: "",
  address: "",
  phone: "",
  email: "",
  website: "",
};

function cleanOptionalString(value?: string) {
  const v = value?.trim();
  return v ? v : undefined;
}

export function CompanyDialog({ open, company, onClose }: CompanyDialogProps) {
  const { toast } = useToast();
  const [form, setForm] = useState<CreateCompanyPayload>(EMPTY);

  const { createCompanyMutation, updateCompanyMutation } = useCompanyMutations({
    onCreated: onClose,
    onUpdated: onClose,
  });

  useEffect(() => {
    if (open) {
      setForm(
        company
          ? {
              legalName: company.legalName,
              vatPan: company.vatPan,
              registrationNumber: company.registrationNumber ?? "",
              address: company.address ?? "",
              phone: company.phone ?? "",
              email: company.email ?? "",
              website: company.website ?? "",
            }
          : EMPTY,
      );
    }
  }, [open, company]);

  const set = (key: keyof CreateCompanyPayload, value: string) =>
    setForm((p) => ({ ...p, [key]: value }));

  const handleSubmit = () => {
    if (!form.legalName.trim() || !form.vatPan.trim()) {
      toast({
        title: "Validation failed",
        description: "Legal name and VAT/PAN are required.",
        variant: "destructive",
      });
      return;
    }

    const payload: UpdateCompanyPayload = {
      legalName: form.legalName.trim(),
      vatPan: form.vatPan.trim(),
      registrationNumber: cleanOptionalString(form.registrationNumber),
      address: cleanOptionalString(form.address),
      phone: cleanOptionalString(form.phone),
      email: cleanOptionalString(form.email),
      website: cleanOptionalString(form.website),
    };

    if (company) {
      updateCompanyMutation.mutate({ id: company.id, payload });
    } else {
      createCompanyMutation.mutate(payload as CreateCompanyPayload);
    }
  };

  const isPending =
    createCompanyMutation.isPending || updateCompanyMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{company ? "Edit Company" : "Add Company"}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Legal Name *</Label>
              <Input
                value={form.legalName}
                onChange={(e) => set("legalName", e.target.value)}
                placeholder="Royal Mountain Travel"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>VAT/PAN *</Label>
              <Input
                value={form.vatPan}
                onChange={(e) => set("vatPan", e.target.value)}
                placeholder="603718440"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Registration Number</Label>
              <Input
                value={form.registrationNumber}
                onChange={(e) => set("registrationNumber", e.target.value)}
                placeholder="REG-2026-001"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Phone</Label>
              <Input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="+977-1-4266110"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Email</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="info@royalmountain.com"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Website</Label>
              <Input
                type="url"
                value={form.website}
                onChange={(e) => set("website", e.target.value)}
                placeholder="https://royalmountain.com"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Address</Label>
            <Input
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="Thamel, Kathmandu"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Can permissions={["settings.manage", "company.manage"]}>
            <Button onClick={handleSubmit} disabled={isPending}>
              {isPending ? "Saving..." : "Save"}
            </Button>
          </Can>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
