"use client";

import { useRef, useState } from "react";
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
import { CreateCompanyPayload, uploadCompanyLogo } from "@/lib/api/companyApi";
import { Can } from "@/components/can";
import { Building2, Upload, Loader2, X } from "lucide-react";

interface AddCompanyDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: CreateCompanyPayload) => void;
  isCreating: boolean;
}

const EMPTY: CreateCompanyPayload = {
  legalName: "",
  vatPan: "",
  registrationNumber: "",
  address: "",
  phone: "",
  email: "",
  website: "",
  logoUrl: "",
};

function cleanOptionalString(value?: string) {
  const v = value?.trim();
  return v ? v : undefined;
}

export function AddCompanyDialog({
  open,
  onClose,
  onCreate,
  isCreating,
}: AddCompanyDialogProps) {
  const { toast } = useToast();
  const [form, setForm] = useState<CreateCompanyPayload>(EMPTY);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const set = (key: keyof CreateCompanyPayload, value: string) =>
    setForm((p) => ({ ...p, [key]: value }));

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

  const handleCreate = () => {
    if (!form.legalName.trim() || !form.vatPan.trim()) {
      toast({
        title: "Validation failed",
        description: "Legal name and VAT/PAN are required.",
        variant: "destructive",
      });
      return;
    }
    onCreate({
      legalName: form.legalName.trim(),
      vatPan: form.vatPan.trim(),
      registrationNumber: cleanOptionalString(form.registrationNumber),
      address: cleanOptionalString(form.address),
      phone: cleanOptionalString(form.phone),
      email: cleanOptionalString(form.email),
      website: cleanOptionalString(form.website),
      logoUrl: cleanOptionalString(form.logoUrl),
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
          <DialogTitle>Add New Company</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          {/* Logo Upload */}
          <div className="grid gap-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Company Logo
            </Label>
            <div className="flex items-center gap-3">
              <div className="w-16 h-16 rounded-lg border border-dashed border-border/80 bg-muted/30 flex items-center justify-center overflow-hidden flex-shrink-0">
                {form.logoUrl ? (
                  <img
                    src={form.logoUrl}
                    alt="Logo preview"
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
                  disabled={uploadingLogo}
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs h-8 gap-1.5"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingLogo}
                  >
                    {uploadingLogo ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {uploadingLogo ? "Uploading…" : "Upload Logo"}
                  </Button>
                  {form.logoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-xs h-8 text-muted-foreground hover:text-destructive"
                      onClick={() => set("logoUrl", "")}
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  PNG, JPG, SVG · max 2 MB
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Legal Name *
              </Label>
              <Input
                value={form.legalName}
                onChange={(e) => set("legalName", e.target.value)}
                placeholder="e.g. Royal Mountain Travel Pvt. Ltd."
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                VAT / PAN *
              </Label>
              <Input
                value={form.vatPan}
                onChange={(e) => set("vatPan", e.target.value)}
                placeholder="603718440"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Registration Number
              </Label>
              <Input
                value={form.registrationNumber}
                onChange={(e) => set("registrationNumber", e.target.value)}
                placeholder="REG-2026-001"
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
                placeholder="info@company.com"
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
                placeholder="https://company.com"
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Address
            </Label>
            <Input
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="Thamel, Kathmandu"
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={handleClose}
            disabled={isCreating}
          >
            Cancel
          </Button>
          <Can permissions={["settings.manage", "company.manage"]}>
            <Button size="sm" onClick={handleCreate} disabled={isCreating}>
              {isCreating ? "Creating…" : "Create Company"}
            </Button>
          </Can>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}