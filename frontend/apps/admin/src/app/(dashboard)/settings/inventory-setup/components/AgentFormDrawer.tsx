"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import {
  Loader2, X, Check, Building2, Phone, Mail, CreditCard, FileText, Users, Image,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/use-permission";
import {
  useCreateInventoryAgent,
  useUpdateInventoryAgent,
  uploadAgentLogo,
  type InventoryAgent,
  type SalesPerson,
} from "@/lib/api/inventory";
import { useQuery } from "@tanstack/react-query";
import { companyApi } from "@/lib/api/companyApi";
import {
  DrawerShell, DrawerHeader, DrawerFooter, Field, SectionHeading,
  inputCls, textareaCls, selectCls,
} from "./UIPrimitives";
import {
  CURRENCY_OPTIONS, EMPTY_AGENT, PAYMENT_DAY_OPTIONS, PAYMENT_TIMING_OPTIONS,
  formatPaymentTerms, parsePaymentTerms,
} from "../types/types";

interface AgentFormDrawerProps {
  open: boolean;
  onClose: () => void;
  initial?: InventoryAgent | null;
  salesPersons: SalesPerson[];
}

export const AgentFormDrawer = React.memo(function AgentFormDrawer({
  open,
  onClose,
  initial,
  salesPersons,
}: AgentFormDrawerProps) {
  const canManageA = usePermission("inventory.lookups.agents.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const create = useCreateInventoryAgent();
  const update = useUpdateInventoryAgent();
  const { data: companiesData = [] } = useQuery({
    queryKey: ["companies"],
    queryFn: companyApi.getCompanies,
  });

  const [pending, setPending] = useState(false);
  const logoUrlRef = useRef<string>(initial?.logoUrl ?? "");
  const [logoPreview, setLogoPreview] = useState<string>(initial?.logoUrl ?? "");
  const [logoUploading, setLogoUploading] = useState(false);
  const [form, setForm] = useState<typeof EMPTY_AGENT>(() =>
    initial ? mapInitialToForm(initial) : { ...EMPTY_AGENT },
  );
  const prevIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (initial?.id === prevIdRef.current) return;
    prevIdRef.current = initial?.id ?? null;
    if (initial) {
      const f = mapInitialToForm(initial);
      setForm(f);
      setLogoPreview(initial.logoUrl ?? "");
      logoUrlRef.current = initial.logoUrl ?? "";
    } else {
      setForm({ ...EMPTY_AGENT });
      setLogoPreview("");
      logoUrlRef.current = "";
    }
  }, [initial]);

  const set = useCallback(
    (key: keyof typeof EMPTY_AGENT) =>
      (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        setForm((f) => ({ ...f, [key]: e.target.value })),
    [],
  );

  const toggleSalesPerson = useCallback((id: string) => {
    setForm((f) => ({
      ...f,
      salesPersonIds: f.salesPersonIds.includes(id)
        ? f.salesPersonIds.filter((x) => x !== id)
        : [...f.salesPersonIds, id],
    }));
  }, []);

  const handleLogoChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setLogoPreview(URL.createObjectURL(file));
      setLogoUploading(true);
      try {
        const { url } = await uploadAgentLogo(file);
        setLogoPreview(url);
        logoUrlRef.current = url;
        setForm((f) => ({ ...f, logoUrl: url }));
        toast.success("Logo uploaded");
      } catch {
        toast.error("Logo upload failed");
        setLogoPreview(initial?.logoUrl ?? "");
      } finally {
        setLogoUploading(false);
      }
    },
    [initial?.logoUrl],
  );

  const handleSubmit = async () => {
    if (!canManage || !form.name.trim()) return;
    if (!!form.paymentDays !== !!form.paymentTiming) {
      toast.error("Payment Terms: select both the number of days and before arrival / after departure");
      return;
    }
    // Nothing picked keeps an older free-text value as it is (empty when there is none).
    const paymentTerms = form.paymentDays
      ? formatPaymentTerms(form.paymentDays, form.paymentTiming)
      : form.paymentTerms;
    setPending(true);
    try {
      const payload = {
        name:             form.name.trim(),
        agencyAddress:    form.agencyAddress || undefined,
        contactPerson:    form.contactPerson || undefined,
        contactNumber:    form.contactNumber || undefined,
        emailId:          form.emailId || undefined,
        invoicingEmailId: form.invoicingEmailId || undefined,
        invoicingCurrency: form.invoicingCurrency,
        currency:         form.invoicingCurrency,
        markupPct:        form.pricingType === "agent" ? (parseFloat(form.markupPct) || 0) : 0,
        pricingType:      form.pricingType,
        creditFacility:   form.creditFacility,
        creditTerms:      form.creditTerms || undefined,
        invoicingTerms:   form.invoicingTerms || undefined,
        paymentTerms:     initial ? paymentTerms : paymentTerms || undefined,
        invoicingCompany: form.invoicingCompany || undefined,
        salesPersonId:    form.salesPersonIds[0] || undefined,
        salesPersonIds:   form.salesPersonIds,
        logoUrl:          logoUrlRef.current || undefined,
      };
      if (initial) {
        await update.mutateAsync({ id: initial.id, ...payload });
        toast.success("Agent updated");
      } else {
        await create.mutateAsync(payload as any);
        toast.success("Agent created");
      }
      onClose();
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to save agent");
    } finally {
      setPending(false);
    }
  };

  return (
    <DrawerShell open={open} onClose={onClose}>
      <DrawerHeader
        icon={Building2}
        title={initial ? "Edit Agent" : "New Agent"}
        subtitle={initial ? `Editing: ${initial.name}` : "Fill in the agent's profile details"}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-7">

        {/* Logo */}
        <div className="flex items-center gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
          <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
            {logoPreview ? (
              <img src={logoPreview} alt="Agent logo" className="w-full h-full object-contain" />
            ) : (
              <Image className="w-5 h-5 text-slate-300" strokeWidth={1.5} />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-700 mb-0.5">Agency Logo</p>
            <p className="text-xs text-slate-400 mb-2">PNG, JPG or WebP · max 2 MB</p>
            <label className={cn(
              "inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors",
              canManage
                ? "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                : "opacity-50 pointer-events-none bg-white border border-slate-200 text-slate-400",
            )}>
              {logoUploading
                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
                : logoPreview ? "Change logo" : "Upload logo"
              }
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={!canManage || logoUploading}
                onChange={handleLogoChange}
              />
            </label>
          </div>
          {logoPreview && canManage && (
            <button
              type="button"
              onClick={() => { setLogoPreview(""); logoUrlRef.current = ""; setForm((f) => ({ ...f, logoUrl: "" })); }}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Agency Details */}
        <div>
          <SectionHeading icon={Building2} label="Agency Details" />
          <div className="grid gap-4">
            <Field label="Agent / Agency Name" required>
              <Input value={form.name} onChange={set("name")} placeholder="e.g. TravelCo Asia" className={inputCls} disabled={!canManage} />
            </Field>
            <Field label="Agency Address">
              <textarea value={form.agencyAddress} onChange={set("agencyAddress")} placeholder="Full address…" rows={2} className={textareaCls} disabled={!canManage} />
            </Field>
            <Field label="Invoicing Company">
              <select value={form.invoicingCompany} onChange={set("invoicingCompany")} disabled={!canManage} className={selectCls}>
                <option value="">— Select company —</option>
                {companiesData.map((c) => (
                  <option key={c.id} value={c.legalName}>{c.legalName}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        {/* Contact */}
        <div>
          <SectionHeading icon={Phone} label="Contact Information" />
          <div className="grid grid-cols-2 gap-4">
            <Field label="Contact Person">
              <Input value={form.contactPerson} onChange={set("contactPerson")} placeholder="Full name" className={inputCls} disabled={!canManage} />
            </Field>
            <Field label="Contact Number">
              <Input value={form.contactNumber} onChange={set("contactNumber")} placeholder="+977-9800000000" className={inputCls} disabled={!canManage} />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.emailId} onChange={set("emailId")} placeholder="info@agency.com" className={inputCls} disabled={!canManage} />
            </Field>
            <Field label="Invoicing Email">
              <Input type="email" value={form.invoicingEmailId} onChange={set("invoicingEmailId")} placeholder="billing@agency.com" className={inputCls} disabled={!canManage} />
            </Field>
          </div>
        </div>

        {/* Financial */}
        <div>
          <SectionHeading icon={CreditCard} label="Financial Settings" />

          <div className="space-y-4">
            <Field label="Invoicing Currency">
              <select value={form.invoicingCurrency} onChange={set("invoicingCurrency")} disabled={!canManage} className={selectCls}>
                {CURRENCY_OPTIONS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>

            {/* Pricing mode */}
            <div>
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest block mb-2">
                Pricing Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["default", "agent"] as const).map((type) => {
                  const isSelected = form.pricingType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      disabled={!canManage}
                      onClick={() => setForm((f) => ({ ...f, pricingType: type }))}
                      className={cn(
                        "flex flex-col items-start gap-1 px-4 py-3 rounded-xl border-2 text-left transition-all disabled:opacity-50",
                        isSelected
                          ? "border-slate-900 bg-slate-900"
                          : "border-slate-200 bg-white hover:border-slate-300",
                      )}
                    >
                      <span className={cn("text-sm font-semibold", isSelected ? "text-white" : "text-slate-700")}>
                        {type === "default" ? "Default Pricing" : "Agent Markup"}
                      </span>
                      <span className={cn("text-xs", isSelected ? "text-slate-300" : "text-slate-400")}>
                        {type === "default" ? "Use standard system rates" : "Apply custom markup %"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {form.pricingType === "agent" && (
              <Field label="Markup %">
                <div className="relative">
                  <Input
                    type="number"
                    min={0}
                    value={form.markupPct}
                    onChange={set("markupPct")}
                    placeholder="0"
                    className={cn(inputCls, "pr-7")}
                    disabled={!canManage}
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">%</span>
                </div>
              </Field>
            )}

            {/* Credit facility */}
            <div>
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest block mb-2">
                Credit Facility
              </label>
              <div className="grid grid-cols-2 gap-2">
                {([true, false] as const).map((val) => {
                  const isSelected = form.creditFacility === val;
                  return (
                    <button
                      key={String(val)}
                      type="button"
                      disabled={!canManage}
                      onClick={() => setForm((f) => ({ ...f, creditFacility: val }))}
                      className={cn(
                        "flex items-center gap-2.5 px-4 py-3 rounded-xl border-2 text-left transition-all disabled:opacity-50",
                        isSelected
                          ? val
                            ? "border-emerald-500 bg-emerald-50"
                            : "border-slate-300 bg-slate-50"
                          : "border-slate-200 bg-white hover:border-slate-300",
                      )}
                    >
                      <div className={cn(
                        "w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0",
                        isSelected
                          ? val ? "border-emerald-500 bg-emerald-500" : "border-slate-400 bg-slate-400"
                          : "border-slate-300",
                      )}>
                        {isSelected && <Check className="w-2.5 h-2.5 text-white" />}
                      </div>
                      <div>
                        <span className={cn(
                          "block text-sm font-semibold",
                          isSelected ? (val ? "text-emerald-700" : "text-slate-700") : "text-slate-600",
                        )}>
                          {val ? "Enabled" : "Disabled"}
                        </span>
                        <span className="block text-xs text-slate-400">
                          {val ? "Deferred payment allowed" : "Upfront payment required"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {form.creditFacility && (
              <Field label="Credit Terms">
                <Input value={form.creditTerms} onChange={set("creditTerms")} placeholder="e.g. Net 30 days" className={inputCls} disabled={!canManage} />
              </Field>
            )}
          </div>
        </div>

        {/* Terms */}
        <div>
          <SectionHeading icon={FileText} label="Terms & Conditions" />
          <div className="grid gap-4">
            <Field label="Invoicing Terms">
              <textarea value={form.invoicingTerms} onChange={set("invoicingTerms")} placeholder="e.g. Invoice on booking confirmation…" rows={2} className={textareaCls} disabled={!canManage} />
            </Field>
            <Field label="Payment Terms">
              <div className="grid grid-cols-2 gap-2">
                <select value={form.paymentDays} onChange={set("paymentDays")} disabled={!canManage} className={selectCls} aria-label="Payment terms: days">
                  <option value="">— Days —</option>
                  {PAYMENT_DAY_OPTIONS.map((d) => (
                    <option key={d} value={d}>{d} {d === "1" ? "day" : "days"}</option>
                  ))}
                </select>
                <select value={form.paymentTiming} onChange={set("paymentTiming")} disabled={!canManage} className={selectCls} aria-label="Payment terms: when">
                  <option value="">— Before / after —</option>
                  {PAYMENT_TIMING_OPTIONS.map((t) => (
                    <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                  ))}
                </select>
              </div>
              {form.paymentTerms && !form.paymentDays && !form.paymentTiming && (
                <p className="mt-1.5 text-xs text-amber-600">
                  Currently saved: “{form.paymentTerms}”. It is kept until you select both options.
                </p>
              )}
            </Field>
          </div>
        </div>

        {/* Sales team */}
        <div>
          <SectionHeading icon={Users} label="Assigned Sales Team" />
          {salesPersons.length === 0 ? (
            <p className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
              No sales persons defined yet. Add them in the Travel Consultants tab first.
            </p>
          ) : (
            <div className="space-y-1.5">
              {salesPersons.map((sp) => {
                const checked = form.salesPersonIds.includes(sp.id);
                const isPrimary = checked && form.salesPersonIds[0] === sp.id && form.salesPersonIds.length > 1;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    disabled={!canManage}
                    onClick={() => toggleSalesPerson(sp.id)}
                    className={cn(
                      "w-full flex items-center gap-3 px-4 py-2.5 rounded-xl border text-left transition-all disabled:opacity-50",
                      checked
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
                    )}
                  >
                    <span className={cn(
                      "w-4 h-4 rounded border-2 flex items-center justify-center shrink-0",
                      checked ? "bg-slate-900 border-slate-900" : "border-slate-300",
                    )}>
                      {checked && <Check className="w-2.5 h-2.5 text-white" />}
                    </span>
                    <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold shrink-0">
                      {sp.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className={cn("block text-sm font-medium", checked ? "text-slate-900" : "text-slate-600")}>
                        {sp.name}
                      </span>
                      {sp.email && <span className="block text-xs text-slate-400 truncate">{sp.email}</span>}
                    </span>
                    {isPrimary && (
                      <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full shrink-0">
                        Primary
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {form.salesPersonIds.length > 0 && (
            <p className="text-xs text-slate-400 mt-2 pl-1">
              {form.salesPersonIds.length === 1
                ? "1 sales person assigned"
                : `${form.salesPersonIds.length} assigned · first selected is primary`}
            </p>
          )}
        </div>
      </div>

      <DrawerFooter
        onClose={onClose}
        onSubmit={handleSubmit}
        pending={pending}
        disabled={!form.name.trim()}
        submitLabel={initial ? "Save Changes" : "Create Agent"}
      />
    </DrawerShell>
  );
});

function mapInitialToForm(initial: InventoryAgent): typeof EMPTY_AGENT {
  const terms = parsePaymentTerms(initial.paymentTerms);
  return {
    name:              initial.name ?? "",
    agencyAddress:     initial.agencyAddress ?? "",
    contactPerson:     initial.contactPerson ?? "",
    contactNumber:     initial.contactNumber ?? "",
    emailId:           initial.emailId ?? "",
    invoicingEmailId:  initial.invoicingEmailId ?? "",
    invoicingCurrency: initial.invoicingCurrency ?? "USD",
    markupPct:         String(initial.markupPct ?? 0),
    creditFacility:    initial.creditFacility ?? false,
    creditTerms:       initial.creditTerms ?? "",
    invoicingTerms:    initial.invoicingTerms ?? "",
    paymentTerms:      terms ? "" : initial.paymentTerms ?? "",
    paymentDays:       terms?.days ?? "",
    paymentTiming:     terms?.timing ?? "",
    invoicingCompany:  initial.invoicingCompany ?? "",
    salesPersonIds:    initial.salesPersonIds ?? (initial.salesPersonId ? [initial.salesPersonId] : []),
    pricingType:       (initial as any).pricingType ?? "default",
    logoUrl:           initial.logoUrl ?? "",
  };
}