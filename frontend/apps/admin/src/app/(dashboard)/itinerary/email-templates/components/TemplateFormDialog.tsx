"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { X, Loader2, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DesignPicker } from "./DesignPicker";
import type { CreateEmailTemplateInput, EmailTemplate } from "@/app/types/email";

// CKEditor touches `window` on mount — must be client-only, no SSR. Reused
// from the itinerary Send Email compose modal so template bodies are
// authored with the exact same editor/toolbar the office already knows.
const RichTextEditor = dynamic(
  () => import("@/app/(dashboard)/bookings/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center text-xs text-muted-foreground" style={{ minHeight: 180 }}>
        Loading editor…
      </div>
    ),
  },
);

const CATEGORY_OPTIONS = [
  { value: "general", label: "General (shows everywhere)" },
  { value: "itinerary", label: "Itinerary" },
  { value: "booking", label: "Booking" },
  { value: "vendor", label: "Vendor (Department Dashboard)" },
  { value: "vendor_preliminary", label: "Vendor email — Preliminary booking" },
  { value: "vendor_amendment", label: "Vendor email — Amendment" },
  { value: "vendor_final", label: "Vendor email — Final booking + voucher" },
];

/** Merge fields the per-booking vendor emails understand (backend: booking-vendor-email.templates.ts). */
const VENDOR_EMAIL_FIELDS = [
  "{{vendorName}}", "{{contactPerson}}", "{{bookingNumber}}", "{{guestName}}", "{{destination}}", "{{pax}}",
  "{{arrivalDate}}", "{{departureDate}}", "{{servicesTable}}", "{{voucherNumbers}}", "{{amendmentNote}}",
  "{{senderName}}", "{{senderEmail}}", "{{companyName}}",
  "{{bookingFileName}}", "{{qtRefNo}}", "{{fileRef}}", "{{paxNames}}", "{{servicesList}}",
  "{{serviceArrivalDate}}", "{{serviceDepartureDate}}",
];
const isVendorEmailCategory = (c?: string) => !!c && c.startsWith("vendor_");

// Simple free-text chip input for merge-field placeholders, e.g. "{{guestName}}".
// Purely informational (see EmailTemplate.placeholders on the backend) — it
// powers an "insert placeholder" helper elsewhere, it doesn't validate that
// the placeholder is actually used in the body.
function PlaceholderChipsInput({ values, onChange }: { values: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");

  const commit = () => {
    const val = draft.trim();
    if (!val) return;
    if (!values.includes(val)) onChange([...values, val]);
    setDraft("");
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2.5 py-2 min-h-10">
      {values.map((v) => (
        <span
          key={v}
          className="inline-flex items-center gap-1 rounded-full border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700"
        >
          {v}
          <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} className="text-indigo-400 hover:text-indigo-600">
            <X size={10} />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            commit();
          } else if (e.key === "Backspace" && !draft && values.length) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={commit}
        placeholder={values.length ? "" : "e.g. {{guestName}} — press Enter to add"}
        className="flex-1 min-w-[160px] border-none bg-transparent text-xs outline-none placeholder:text-muted-foreground/80"
      />
    </div>
  );
}

const emptyForm = (): CreateEmailTemplateInput => ({
  name: "",
  category: "general",
  subject: "",
  bodyHtml: "",
  design: "classic",
  isDefault: false,
  placeholders: [],
});

interface TemplateFormDialogProps {
  open: boolean;
  template: EmailTemplate | null; // null = creating a new one
  saving: boolean;
  onClose: () => void;
  onSave: (input: CreateEmailTemplateInput) => void;
}

export function TemplateFormDialog({ open, template, saving, onClose, onSave }: TemplateFormDialogProps) {
  const [form, setForm] = useState<CreateEmailTemplateInput>(emptyForm());

  useEffect(() => {
    if (!open) return;
    setForm(
      template
        ? {
            name: template.name,
            category: template.category,
            subject: template.subject,
            bodyHtml: template.bodyHtml,
            design: template.design,
            isDefault: template.isDefault,
            placeholders: template.placeholders ?? [],
          }
        : emptyForm(),
    );
  }, [open, template]);

  const canSave = form.name.trim().length > 0 && form.subject.trim().length > 0 && form.bodyHtml.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[88vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="w-4 h-4 text-primary" />
            {template ? "Edit template" : "New email template"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            This is the starting content shown in the Template dropdown when composing an email — the office can
            still edit it (and the AI can rewrite it) before sending.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 pr-1 -mr-1 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 col-span-2 sm:col-span-1">
              <Label htmlFor="tpl-name" className="text-xs">Template name</Label>
              <Input
                id="tpl-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Itinerary follow-up"
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1.5 col-span-2 sm:col-span-1">
              <Label className="text-xs">Category</Label>
              <Select
                value={form.category ?? "general"}
                onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}
              >
                <SelectTrigger className="h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_OPTIONS.map((c) => (
                    <SelectItem key={c.value} value={c.value} className="text-sm">
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tpl-subject" className="text-xs">Subject</Label>
            <Input
              id="tpl-subject"
              value={form.subject}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              placeholder="Email subject line"
              className="h-9 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Body</Label>
            <div className="overflow-hidden border rounded-lg border-input">
              <RichTextEditor
                value={form.bodyHtml}
                onChange={(html: string) => setForm((f) => ({ ...f, bodyHtml: html }))}
                placeholder="Write the template content…"
                minHeight={180}
                compact
              />
            </div>
          </div>

          {isVendorEmailCategory(form.category) && (
            <div className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2.5">
              <p className="text-[11px] font-semibold text-sky-800">Merge fields for vendor emails (click to add to the list)</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {VENDOR_EMAIL_FIELDS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() =>
                      setForm((cur) => ({
                        ...cur,
                        placeholders: (cur.placeholders ?? []).includes(f) ? cur.placeholders : [...(cur.placeholders ?? []), f],
                      }))
                    }
                    className="rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-mono text-sky-700 hover:bg-sky-100"
                  >
                    {f}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-sky-700">
                Type them into the subject or body. <code>{"{{servicesTable}}"}</code> becomes the table of this booking&apos;s services for the vendor;
                <code>{" {{voucherNumbers}}"}</code> is filled in when a final email is sent; <code>{"{{amendmentNote}}"}</code> (amendment) must be replaced by what changed.
                Mark a template <strong>Default</strong> to pre-select it; with none saved, the built-in standard text is used.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">Merge-field placeholders (optional)</Label>
            <PlaceholderChipsInput
              values={form.placeholders ?? []}
              onChange={(v) => setForm((f) => ({ ...f, placeholders: v }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Design</Label>
            <DesignPicker value={form.design ?? "classic"} onChange={(key) => setForm((f) => ({ ...f, design: key }))} />
          </div>

          <div className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-border/60 bg-muted/30">
            <div>
              <p className="text-xs font-semibold text-foreground">Default for this category</p>
              <p className="text-[11px] text-muted-foreground">Pre-selected in the Template dropdown for this category.</p>
            </div>
            <Switch
              checked={form.isDefault ?? false}
              onCheckedChange={(v) => setForm((f) => ({ ...f, isDefault: v }))}
            />
          </div>
        </div>

        <DialogFooter className="pt-2 mt-2 border-t border-border/60">
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => onSave(form)} disabled={!canSave || saving} className="gap-1.5">
            {saving && <Loader2 size={13} className="animate-spin" />}
            {template ? "Save changes" : "Create template"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}