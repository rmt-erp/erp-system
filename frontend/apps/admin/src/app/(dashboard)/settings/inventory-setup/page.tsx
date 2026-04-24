"use client";

import React, { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  Loader2, X, GripVertical, Check, ChevronRight,
  Building2, Phone, Mail, CreditCard, FileText, User, Users,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useVendorCategories, useCreateVendorCategory, useDeleteVendorCategory,
  useRoomTypes, useCreateRoomType, useDeleteRoomType, useUpdateRoomType,
  useVehicleTypes, useCreateVehicleType, useDeleteVehicleType, useUpdateVehicleType,
  usePermitTypes, useCreatePermitType, useDeletePermitType, useUpdatePermitType,
  useProductTypes, useCreateProductType, useDeleteProductType, useUpdateProductType,
  useMealPlans, useCreateMealPlan, useDeleteMealPlan, useUpdateMealPlan,
  useUnits, useCreateUnit, useDeleteUnit, useUpdateUnit,
  usePassengerThresholds, useUpsertPassengerThreshold,
  usePackageBases, useCreatePackageBasis, useDeletePackageBasis, useUpdatePackageBasis,
  useSalesPersons, useCreateSalesPerson, useDeleteSalesPerson, useUpdateSalesPerson,
  useInventoryAgents, useCreateInventoryAgent, useDeleteInventoryAgent, useUpdateInventoryAgent,
  useRoadCaptains, useCreateRoadCaptain, useDeleteRoadCaptain, useUpdateRoadCaptain,
  useVehicleConsultants, useCreateVehicleConsultant, useDeleteVehicleConsultant, useUpdateVehicleConsultant,
  NamedItem, MealPlanCode, InventoryAgent, SalesPerson, RoadCaptain, VehicleConsultant,
  useTransportServices, useCreateTransportService, useDeleteTransportService, useUpdateTransportService,
  uploadAgentLogo, uploadPersonImage, uploadPersonResource,
} from "@/lib/api/inventory";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";
import { useQuery } from "@tanstack/react-query";
import { companyApi } from "@/lib/api/companyApi";

// ── Tab config ────────────────────────────────────────────────────────────────
const TABS = [
  { id: "vendor-categories", label: "Vendor Categories" },
  { id: "room-types",        label: "Room Types" },
  { id: "vehicle-types",     label: "Vehicle Types" },
  // { id: "transport-services", label: "Transport Services" },
  { id: "meal-plan-codes",   label: "Meal Plan Codes" },
  { id: "units",             label: "Unit" },
  { id: "permit-types",      label: "Permit Types" },
  { id: "product-types",     label: "Product Types" },
  { id: "passenger-types",   label: "Passenger Types" },
  { id: "package-bases",     label: "Package Basis" },
  { id: "sales-persons",     label: "Sales Persons" },
  { id: "agents",            label: "Agents" },
  { id: "road-captains",     label: "Road Captain" },
  { id: "vehicle-consultants", label: "Vehicle Consultant" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const CURRENCY_OPTIONS = ["USD", "NPR", "INR", "EUR", "GBP"] as const;

const CATEGORY_ICON_MAP: Record<string, string> = {
  hotel: "🏨", lodge: "🏨", resort: "🏨",
  transport: "🚌", transfer: "🚌", bus: "🚌",
  airline: "✈️", air: "✈️", flight: "✈️",
  guide: "🧭", staff: "🧭", trekking: "🧭",
  dmc: "🌐", receptive: "🌐",
  activity: "🎯", adventure: "🎯",
  permit: "📋",
  cruise: "🚢", boat: "🚢",
  train: "🚂", rail: "🚂",
  food: "🍽️", catering: "🍽️", restaurant: "🍽️",
  car: "🚗", vehicle: "🚗",
};
const DEFAULT_ICON = "📦";

function getCategoryIcon(name: string): string {
  const lower = name.toLowerCase();
  for (const [key, icon] of Object.entries(CATEGORY_ICON_MAP)) {
    if (lower.includes(key)) return icon;
  }
  return DEFAULT_ICON;
}

// ── Native HTML5 drag-and-drop reorder helper ─────────────────────────────────
function useDragOrder<T extends { id: string }>(
  items: T[],
  onReorder: (reordered: T[]) => void,
) {
  const dragId = useRef<string | null>(null);

  const onDragStart = useCallback((id: string) => { dragId.current = id; }, []);

  const onDrop = useCallback((targetId: string) => {
    if (!dragId.current || dragId.current === targetId) return;
    const from = items.findIndex((i) => i.id === dragId.current);
    const to   = items.findIndex((i) => i.id === targetId);
    if (from === -1 || to === -1) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next);
    dragId.current = null;
  }, [items, onReorder]);

  return { onDragStart, onDrop };
}

// ── Agent Form Drawer ─────────────────────────────────────────────────────────
interface AgentFormDrawerProps {
  open: boolean;
  onClose: () => void;
  initial?: InventoryAgent | null;
  salesPersons: SalesPerson[];
}

function Field ({
    label, children, required,
  }: { label: string; children: React.ReactNode; required?: boolean }) {
    return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-slate-500 uppercase tracking-wider">
        {label}{required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

type AgentFormState = typeof EMPTY_AGENT;

const EMPTY_AGENT = {
  name: "",
  agencyAddress: "",
  contactPerson: "",
  contactNumber: "",
  emailId: "",
  invoicingEmailId: "",
  invoicingCurrency: "USD",
  markupPct: "",
  creditFacility: false,
  creditTerms: "",
  invoicingTerms: "",
  paymentTerms: "",
  invoicingCompany: "",
  salesPersonIds: [] as string[],   // ← was salesPersonId: ""
  pricingType: "default" as "default" | "agent",  // ← new
  logoUrl: "",
};
 
// Replace the full AgentFormDrawer component:
const AgentFormDrawer = React.memo(function AgentFormDrawer({
  open,
  onClose,
  initial,
  salesPersons,
}: AgentFormDrawerProps) {
  const canManage = usePermission("settings.manage");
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
 
  const [form, setForm] = useState<typeof EMPTY_AGENT>(() =>
    initial
      ? {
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
          paymentTerms:      initial.paymentTerms ?? "",
          invoicingCompany:  initial.invoicingCompany ?? "",
          salesPersonIds:    initial.salesPersonIds ?? (initial.salesPersonId ? [initial.salesPersonId] : []),
          pricingType:       (initial as any).pricingType ?? "default",
          logoUrl:           initial.logoUrl ?? "",
        }
      : { ...EMPTY_AGENT }
  );
 
  const prevIdRef = useRef<string | null>(null);
 
  useEffect(() => {
    if (initial?.id === prevIdRef.current) return;
    prevIdRef.current = initial?.id ?? null;
 
    if (initial) {
      setForm({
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
        paymentTerms:      initial.paymentTerms ?? "",
        invoicingCompany:  initial.invoicingCompany ?? "",
        salesPersonIds:    initial.salesPersonIds ?? (initial.salesPersonId ? [initial.salesPersonId] : []),
        pricingType:       (initial as any).pricingType ?? "default",
        logoUrl:           initial.logoUrl ?? "",
      });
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
    []
  );
 
  /** Toggle a sales person in/out of the selected array */
  const toggleSalesPerson = useCallback((id: string) => {
    setForm((f) => ({
      ...f,
      salesPersonIds: f.salesPersonIds.includes(id)
        ? f.salesPersonIds.filter((x) => x !== id)
        : [...f.salesPersonIds, id],
    }));
  }, []);
 
  const handleSubmit = async () => {
    if (!canManage || !form.name.trim()) return;
    setPending(true);
    try {
      const payload = {
        name:              form.name.trim(),
        agencyAddress:     form.agencyAddress  || undefined,
        contactPerson:     form.contactPerson  || undefined,
        contactNumber:     form.contactNumber  || undefined,
        emailId:           form.emailId        || undefined,
        invoicingEmailId:  form.invoicingEmailId || undefined,
        invoicingCurrency: form.invoicingCurrency,
        currency:          form.invoicingCurrency,
        markupPct:         form.pricingType === "agent" ? (parseFloat(form.markupPct) || 0) : 0,
        pricingType:       form.pricingType,
        creditFacility:    form.creditFacility,
        creditTerms:       form.creditTerms    || undefined,
        invoicingTerms:    form.invoicingTerms || undefined,
        paymentTerms:      form.paymentTerms   || undefined,
        invoicingCompany:  form.invoicingCompany || undefined,
        // Send both for backward compat (first selected = primary)
        salesPersonId:     form.salesPersonIds[0] || undefined,
        salesPersonIds:    form.salesPersonIds,
        logoUrl:           logoUrlRef.current  || undefined,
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
 
  if (!open) return null;
 
  const inputCls = "h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white disabled:opacity-50";
  const textareaCls = "text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-md px-3 py-2 resize-none disabled:opacity-50 focus:outline-none focus:ring-1 focus:ring-slate-300";
  const selectCls = "h-9 text-sm border border-slate-200 rounded-md bg-slate-50 px-2 focus:outline-none focus:ring-1 focus:ring-slate-300 disabled:opacity-50 w-full";
 
  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40"
        onClick={onClose}
      />
 
      {/* Drawer */}
      <div className="fixed inset-y-0 right-0 w-full max-w-lg bg-white shadow-2xl z-50 flex flex-col overflow-hidden border-l border-slate-200">
        {/* Header */}
        <div className="flex items-center gap-3 px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="w-9 h-9 rounded-lg bg-[#eef3fb] flex items-center justify-center text-lg shrink-0">
            🧑‍💼
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-slate-900 leading-tight">
              {initial ? "Edit Agent" : "Add New Agent"}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {initial ? `Editing: ${initial.name}` : "Fill in the agent's profile details"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
 
        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
 
          {/* ── Logo Upload ── */}
          <div className="flex items-center gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
            <div className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
              {logoPreview ? (
                <img src={logoPreview} alt="Agent logo" className="w-full h-full object-contain" />
              ) : (
                <span className="text-2xl">🧑‍💼</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-700 mb-0.5">Agency Logo</p>
              <p className="text-xs text-slate-400 mb-2">PNG, JPG or WebP · max 2 MB</p>
              <label className={cn(
                "inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors",
                canManage
                  ? "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  : "opacity-50 pointer-events-none bg-white border border-slate-200 text-slate-400"
              )}>
                {logoUploading
                  ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
                  : <><span>📎</span> {logoPreview ? "Change logo" : "Upload logo"}</>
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
                title="Remove logo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
 
          {/* ── Agency Details ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Agency Details</span>
            </div>
            <div className="grid grid-cols-1 gap-4">
              <Field label="Agent / Agency Name" required>
                <Input value={form.name} onChange={set("name")} placeholder="e.g. TravelCo Asia" className={inputCls} disabled={!canManage} />
              </Field>
              <Field label="Agency Address">
                <textarea value={form.agencyAddress} onChange={set("agencyAddress")} placeholder="Full address…" rows={2} className={textareaCls} disabled={!canManage} />
              </Field>
              <Field label="Invoicing Company">
                <select
                  value={form.invoicingCompany}
                  onChange={set("invoicingCompany")}
                  disabled={!canManage}
                  className={selectCls}
                >
                  <option value="">— Select company —</option>
                  {companiesData.map((c) => (
                    <option key={c.id} value={c.legalName}>
                      {c.legalName}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
 
          {/* ── Contact Information ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Contact Information</span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Contact Person">
                <Input value={form.contactPerson} onChange={set("contactPerson")} placeholder="Full name" className={inputCls} disabled={!canManage} />
              </Field>
              <Field label="Contact Number">
                <Input value={form.contactNumber} onChange={set("contactNumber")} placeholder="+977-9800000000" className={inputCls} disabled={!canManage} />
              </Field>
              <Field label="Email ID">
                <Input type="email" value={form.emailId} onChange={set("emailId")} placeholder="info@agency.com" className={inputCls} disabled={!canManage} />
              </Field>
              <Field label="Invoicing Email ID">
                <Input type="email" value={form.invoicingEmailId} onChange={set("invoicingEmailId")} placeholder="billing@agency.com" className={inputCls} disabled={!canManage} />
              </Field>
            </div>
          </div>
 
          {/* ── Financial Settings ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <CreditCard className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Financial Settings</span>
            </div>
 
            {/* Invoicing Currency row */}
            <div className="mb-4">
              <Field label="Invoicing Currency">
                <select value={form.invoicingCurrency} onChange={set("invoicingCurrency")} disabled={!canManage} className={selectCls}>
                  {CURRENCY_OPTIONS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
            </div>
 
            {/* ── Pricing Type ── */}
            <div className="mb-4">
              <label className="text-xs font-medium text-slate-500 uppercase tracking-wider block mb-2">
                Mark Up / Pricing Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["default", "agent"] as const).map((type) => {
                  const isSelected = form.pricingType === type;
                  const label      = type === "default" ? "Default Pricing" : "Agent-wise Pricing";
                  const desc       = type === "default"
                    ? "Use standard system rates"
                    : "Apply a custom markup % for this agent";
                  const emoji      = type === "default" ? "📋" : "🎯";
                  return (
                    <button
                      key={type}
                      type="button"
                      disabled={!canManage}
                      onClick={() => setForm((f) => ({ ...f, pricingType: type }))}
                      className={cn(
                        "flex flex-col items-start gap-1 px-4 py-3 rounded-lg border-2 text-left transition-all disabled:opacity-50",
                        isSelected
                          ? "border-[#1e3a5f] bg-[#eef3fb]"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <span className="text-base">{emoji}</span>
                        <span className={cn("text-sm font-semibold", isSelected ? "text-[#1e3a5f]" : "text-slate-700")}>
                          {label}
                        </span>
                        {isSelected && (
                          <span className="ml-auto w-4 h-4 rounded-full bg-[#1e3a5f] flex items-center justify-center shrink-0">
                            <Check className="w-2.5 h-2.5 text-white" />
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-slate-400 pl-[22px]">{desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
 
            {/* Markup % — only shown when agent-wise */}
            {form.pricingType === "agent" && (
              <div className="mb-4 pl-0.5">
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
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">%</span>
                  </div>
                </Field>
              </div>
            )}
 
            {/* ── Credit Facility — YES / NO ── */}
            <div>
              <label className="text-xs font-medium text-slate-500 uppercase tracking-wider block mb-2">
                Credit Facility
              </label>
              <div className="grid grid-cols-2 gap-2">
                {([true, false] as const).map((val) => {
                  const isSelected = form.creditFacility === val;
                  const label      = val ? "Yes" : "No";
                  const emoji      = val ? "✅" : "❌";
                  const desc       = val ? "Deferred payment allowed" : "Payment upfront required";
                  return (
                    <button
                      key={String(val)}
                      type="button"
                      disabled={!canManage}
                      onClick={() => setForm((f) => ({ ...f, creditFacility: val }))}
                      className={cn(
                        "flex flex-col items-start gap-1 px-4 py-3 rounded-lg border-2 text-left transition-all disabled:opacity-50",
                        isSelected
                          ? val
                            ? "border-emerald-500 bg-emerald-50"
                            : "border-red-400 bg-red-50"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      )}
                    >
                      <span className="flex items-center gap-1.5 w-full">
                        <span className="text-base">{emoji}</span>
                        <span className={cn(
                          "text-sm font-semibold",
                          isSelected ? (val ? "text-emerald-700" : "text-red-600") : "text-slate-700"
                        )}>
                          {label}
                        </span>
                        {isSelected && (
                          <span className={cn(
                            "ml-auto w-4 h-4 rounded-full flex items-center justify-center shrink-0",
                            val ? "bg-emerald-500" : "bg-red-400"
                          )}>
                            <Check className="w-2.5 h-2.5 text-white" />
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-slate-400 pl-[22px]">{desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
 
            {/* Credit Terms — only when YES */}
            {form.creditFacility && (
              <div className="mt-3">
                <Field label="Credit Terms">
                  <Input
                    value={form.creditTerms}
                    onChange={set("creditTerms")}
                    placeholder="e.g. Net 30 days"
                    className={inputCls}
                    disabled={!canManage}
                  />
                </Field>
              </div>
            )}
          </div>
 
          {/* ── Terms & Conditions ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Terms & Conditions</span>
            </div>
            <div className="grid grid-cols-1 gap-4">
              <Field label="Invoicing Terms">
                <textarea value={form.invoicingTerms} onChange={set("invoicingTerms")} placeholder="e.g. Invoice on booking confirmation…" rows={2} className={textareaCls} disabled={!canManage} />
              </Field>
              <Field label="Payment Terms">
                <textarea value={form.paymentTerms} onChange={set("paymentTerms")} placeholder="e.g. 50% advance, balance 30 days before departure…" rows={2} className={textareaCls} disabled={!canManage} />
              </Field>
            </div>
          </div>
 
          {/* ── Sales Persons (multi-select) ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Assigned Sales Team</span>
            </div>
 
            {salesPersons.length === 0 ? (
              <p className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
                No sales persons defined yet. Add them in the "Sales Persons" tab first.
              </p>
            ) : (
              <div className="space-y-1.5">
                {salesPersons.map((sp) => {
                  const checked = form.salesPersonIds.includes(sp.id);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      disabled={!canManage}
                      onClick={() => toggleSalesPerson(sp.id)}
                      className={cn(
                        "w-full flex items-center gap-3 px-4 py-2.5 rounded-lg border text-left transition-all disabled:opacity-50",
                        checked
                          ? "border-[#1e3a5f] bg-[#eef3fb]"
                          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                      )}
                    >
                      {/* Checkbox indicator */}
                      <span className={cn(
                        "w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors",
                        checked
                          ? "bg-[#1e3a5f] border-[#1e3a5f]"
                          : "border-slate-300 bg-white"
                      )}>
                        {checked && <Check className="w-2.5 h-2.5 text-white" />}
                      </span>
 
                      {/* Avatar */}
                      <span className="w-7 h-7 rounded-full bg-[#dde8f7] text-[#1e3a5f] flex items-center justify-center text-xs font-bold shrink-0">
                        {sp.name.charAt(0).toUpperCase()}
                      </span>
 
                      {/* Info */}
                      <span className="flex-1 min-w-0">
                        <span className={cn("block text-sm font-medium", checked ? "text-[#1e3a5f]" : "text-slate-700")}>
                          {sp.name}
                        </span>
                        {sp.email && (
                          <span className="block text-xs text-slate-400 truncate">{sp.email}</span>
                        )}
                      </span>
 
                      {/* Primary badge for first selected */}
                      {checked && form.salesPersonIds[0] === sp.id && form.salesPersonIds.length > 1 && (
                        <span className="text-[10px] font-semibold text-[#2d5fa0] bg-[#dde8f7] px-2 py-0.5 rounded-full shrink-0">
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
                  : `${form.salesPersonIds.length} sales persons assigned · first selected is primary`}
              </p>
            )}
          </div>
 
        </div>
 
        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0 bg-slate-50">
          <Button variant="ghost" size="sm" onClick={onClose} className="h-9 px-4 text-slate-600">
            Cancel
          </Button>
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleSubmit}
              disabled={pending || !form.name.trim()}
              className="h-9 px-6 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium"
            >
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-2" /> : null}
              {initial ? "Save Changes" : "Create Agent"}
            </Button>
          </Can>
        </div>
      </div>
    </>
  );
});

// ── Vendor Categories Tab ─────────────────────────────────────────────────────
function VendorCategoriesTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useVendorCategories();
  const create = useCreateVendorCategory();
  const remove = useDeleteVendorCategory();
  const [newName, setNewName] = useState("");
  const [pending, setPending] = useState(false);

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync(newName.trim());
      setNewName("");
      toast.success("Category added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-5">
        Categorise your suppliers — hotels, guides, transport, and more.
      </p>
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm text-slate-500">Vendor categories</span>
        <span className="text-sm font-medium text-slate-800">
          {items.length} {items.length === 1 ? "category" : "categories"} configured
        </span>
      </div>
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center py-10 gap-2">
          <span className="text-2xl">🏷️</span>
          <p className="text-sm text-slate-400">No vendor categories yet. Add one below.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 mb-4">
          {items.map((item) => (
            <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center gap-3 relative group">
              <div className="w-11 h-11 rounded-[10px] bg-slate-50 border border-slate-100 flex items-center justify-center text-xl shrink-0">
                {getCategoryIcon(item.name)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{item.name}</p>
              </div>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() => remove.mutateAsync(item.id).catch(() => toast.error("Failed to delete"))}
                  className="absolute top-2.5 right-2.5 w-6 h-6 flex items-center justify-center rounded-md bg-red-50 text-red-400 hover:bg-red-100 hover:text-red-600 transition-colors opacity-0 group-hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))}
        </div>
      )}
      <div className="border border-dashed border-slate-300 rounded-xl p-4 bg-slate-50">
        <p className="text-sm font-medium text-slate-600 mb-3">+ Add Category</p>
        <div className="flex gap-2">
          <Input
            placeholder="Category label (e.g. Rafting Operator)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            className="flex-1 h-9 text-sm border-slate-200 bg-white"
          />
          <Can permissions={["settings.manage"]}>
            <Button size="sm" onClick={handleAdd} disabled={pending || !newName.trim()} className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium">
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>
      </div>
    </div>
  );
};

// ── DraggableSimpleList ───────────────────────────────────────────────────────
interface DraggableSimpleListProps {
  title: string;
  description?: string;
  items: NamedItem[];
  isLoading: boolean;
  onCreate: (name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (ids: string[]) => Promise<void>;
  addPlaceholder?: string;
  emptyEmoji?: string;
}

function DraggableSimpleList({
  title, description, items, isLoading, onCreate, onDelete, onReorder, addPlaceholder, emptyEmoji = "🏷️",
}: DraggableSimpleListProps) {
  const canManage = usePermission("settings.manage");
  const [newName, setNewName] = useState("");
  const [pending, setPending] = useState(false);
  const [localItems, setLocalItems] = useState<NamedItem[] | null>(null);
  const displayItems = localItems ?? items;

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await onCreate(newName.trim());
      setNewName("");
      setLocalItems(null);
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  const handleReorder = useCallback(async (reordered: NamedItem[]) => {
    setLocalItems(reordered);
    try {
      await onReorder(reordered.map((i) => i.id));
    } catch {
      setLocalItems(null);
      toast.error("Failed to save order");
    }
  }, [onReorder]);

  const { onDragStart, onDrop } = useDragOrder(displayItems, handleReorder);

  return (
    <div className="flex flex-col">
      {description && <p className="text-sm text-slate-500 mb-6">{description}</p>}
      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="flex items-center gap-3 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex-1">🏷️ {title}</span>
          <span className="text-[10px] text-slate-400 font-medium">Drag to reorder</span>
        </div>
        <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
          <div className="w-5" />
          <Input
            placeholder={addPlaceholder ?? `${title} name`}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            className="flex-1 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white"
          />
          <Can permissions={["settings.manage"]}>
            <Button size="sm" onClick={handleAdd} disabled={pending || !newName.trim()} className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
        ) : displayItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 bg-white gap-2">
            <span className="text-2xl">{emptyEmoji}</span>
            <p className="text-sm text-slate-400">No {title.toLowerCase()} defined yet.</p>
          </div>
        ) : (
          displayItems.map((item, i) => (
            <div
              key={item.id}
              draggable={canManage}
              onDragStart={() => onDragStart(item.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(item.id)}
              className={cn(
                "flex items-center gap-3 px-4 py-3 bg-white transition-colors",
                i < displayItems.length - 1 && "border-b border-slate-100",
                canManage && "cursor-grab active:cursor-grabbing hover:bg-slate-50/60",
              )}
            >
              {canManage && <GripVertical className="w-4 h-4 text-slate-300 shrink-0 cursor-grab" />}
              <span className="flex-1 text-sm text-slate-700">{item.name}</span>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() => onDelete(item.id).catch(() => toast.error("Failed to delete"))}
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Meal Plan Codes tab ───────────────────────────────────────────────────────
function MealPlanTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useMealPlans();
  const create = useCreateMealPlan();
  const remove = useDeleteMealPlan();
  const update = useUpdateMealPlan();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [localItems, setLocalItems] = useState<MealPlanCode[] | null>(null);
  const displayItems = localItems ?? (items as MealPlanCode[]);

  const handleAdd = async () => {
    if (!canManage || !code.trim() || !name.trim()) return;
    try {
      await create.mutateAsync({ code: code.toUpperCase(), name });
      setCode(""); setName(""); setLocalItems(null);
      toast.success("Added");
    } catch (e: any) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };

  const handleReorder = useCallback(async (reordered: MealPlanCode[]) => {
    setLocalItems(reordered);
    try {
      await Promise.all(reordered.map((item, idx) => update.mutateAsync({ id: item.id, sortOrder: idx })));
    } catch { setLocalItems(null); toast.error("Failed to save order"); }
  }, [update]);

  const { onDragStart, onDrop } = useDragOrder(displayItems, handleReorder);

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">Define meal plan codes used in accommodation packages and itinerary pricing.</p>
      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex-1">Meal Plans</span>
          <span className="text-[10px] text-slate-400 font-medium">Drag to reorder</span>
        </div>
        <div className="grid grid-cols-[28px_100px_1fr_44px] gap-3 items-center px-4 py-3 bg-white border-b border-slate-200">
          <div />
          <Input placeholder="CODE" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={10} className="h-9 text-sm font-mono border-slate-200 bg-slate-50" onKeyDown={(e) => e.key === "Enter" && handleAdd()} />
          <Input placeholder="e.g. Bed & Breakfast" value={name} onChange={(e) => setName(e.target.value)} className="h-9 text-sm border-slate-200 bg-slate-50" onKeyDown={(e) => e.key === "Enter" && handleAdd()} />
          <Can permissions={["settings.manage"]}>
            <Button size="sm" onClick={handleAdd} disabled={!code || !name} className="h-9 w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs px-0">+ Add</Button>
          </Can>
        </div>
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
        ) : displayItems.length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2"><span className="text-2xl">🍽️</span><p className="text-sm text-slate-400">No meal plans defined yet.</p></div>
        ) : (
          displayItems.map((item, i) => (
            <div key={item.id} draggable={canManage} onDragStart={() => onDragStart(item.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(item.id)}
              className={cn("grid grid-cols-[28px_100px_1fr_44px] gap-3 items-center px-4 py-3 bg-white", i < displayItems.length - 1 && "border-b border-slate-100", canManage && "cursor-grab active:cursor-grabbing hover:bg-slate-50/60")}>
              {canManage ? <GripVertical className="w-4 h-4 text-slate-300 cursor-grab" /> : <div />}
              <span className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">{item.code}</span>
              <span className="text-sm text-slate-700">{item.name}</span>
              <Can permissions={["settings.manage"]}>
                <button onClick={() => remove.mutate(item.id)} className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors">
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Passenger Types Tab ───────────────────────────────────────────────────────
function PassengerTypesTab() {
  const canManage = usePermission("settings.manage");
  const { data: thresholds = [] } = usePassengerThresholds();
  const upsert = useUpsertPassengerThreshold();
  const [fitMin, setFitMin] = useState(1); const [fitMax, setFitMax] = useState(5); const [fitDesc, setFitDesc] = useState("");
  const [gitMin, setGitMin] = useState(6); const [gitDesc, setGitDesc] = useState("");
  const [synced, setSynced] = useState(false);

  if (!synced && thresholds.length > 0) {
    const fit = thresholds.find((t) => t.category === "FIT");
    const git = thresholds.find((t) => t.category === "GIT");
    if (fit) { setFitMin(fit.minPax); setFitMax(fit.maxPax ?? 5); setFitDesc(fit.description ?? ""); }
    if (git) { setGitMin(git.minPax); setGitDesc(git.description ?? ""); }
    setSynced(true);
  }

  const handleSave = async () => {
    if (!canManage) return;
    try {
      await upsert.mutateAsync({ category: "FIT", minPax: fitMin, maxPax: fitMax, description: fitDesc });
      await upsert.mutateAsync({ category: "GIT", minPax: gitMin, maxPax: undefined, description: gitDesc || undefined });
      toast.success("Saved");
    } catch { toast.error("Failed to save"); }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">Set the passenger count thresholds that distinguish FIT (individual) from GIT (group) bookings.</p>
      <div className="space-y-3 mb-6">
        {[
          { emoji: "👤", label: "FIT", sublabel: "Foreign Independent Traveller", min: fitMin, setMin: setFitMin, max: fitMax, setMax: setFitMax, desc: fitDesc, setDesc: setFitDesc, hasMax: true },
          { emoji: "👥", label: "GIT", sublabel: "Group Inclusive Tour", min: gitMin, setMin: setGitMin, max: null as number | null, setMax: null as any, desc: gitDesc, setDesc: setGitDesc, hasMax: false },
        ].map(({ emoji, label, sublabel, min, setMin, max, setMax, desc, setDesc, hasMax }) => (
          <div key={label} className="bg-white rounded-lg border border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2 mb-4">
              <span className="text-base">{emoji}</span>
              <p className="text-sm font-semibold text-slate-800">{label}</p>
              <span className="text-sm text-slate-400">— {sublabel}</span>
            </div>
            <div className="flex items-end gap-4 flex-wrap">
              <div><label className="block text-xs text-slate-500 mb-1">Min Pax</label><Input type="number" min={1} value={min} onChange={(e) => canManage && setMin(+e.target.value || 1)} className="w-20 h-8 text-sm" disabled={!canManage} /></div>
              {hasMax && setMax && <div><label className="block text-xs text-slate-500 mb-1">Max Pax</label><Input type="number" min={1} value={max ?? ""} onChange={(e) => canManage && setMax(+e.target.value || 1)} className="w-20 h-8 text-sm" disabled={!canManage} /></div>}
              {!hasMax && <div className="text-xs text-slate-400 self-end pb-1">No upper limit</div>}
              <div className="flex-1 min-w-[140px]"><label className="block text-xs text-slate-500 mb-1">Description</label><Input value={desc} onChange={(e) => canManage && setDesc(e.target.value)} placeholder="Optional note" className="h-8 text-sm" disabled={!canManage} /></div>
            </div>
          </div>
        ))}
      </div>
      <Can permissions={["settings.manage"]}>
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={upsert.isPending} className="h-9 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
            {upsert.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}Save
          </Button>
        </div>
      </Can>
    </div>
  );
}

// ── Package Basis Tab ─────────────────────────────────────────────────────────
function PackageBasesTab() {
  const canManage = usePermission("settings.manage");
  const { data: bases = [], isLoading } = usePackageBases();
  const create = useCreatePackageBasis();
  const remove = useDeletePackageBasis();
  const update = useUpdatePackageBasis();

  return (
    <DraggableSimpleList
      title="Package Bases"
      description="Define the basis on which packages are priced — e.g. Per Person Twin Sharing, Per Person Single, Per Group."
      items={bases as NamedItem[]}
      isLoading={isLoading}
      onCreate={async (name) => { if (!canManage) return; await create.mutateAsync({name}); toast.success("Added"); }}
      onDelete={async (id) => { if (!canManage) return; await remove.mutateAsync(id); toast.success("Deleted"); }}
      onReorder={async (ids) => { await Promise.all(ids.map((id, idx) => update.mutateAsync({ id, sortOrder: idx }))); }}
      addPlaceholder="e.g. Per Person Twin Sharing…"
      emptyEmoji="📦"
    />
  );
}

// ── Sales Persons Tab ─────────────────────────────────────────────────────────
function SalesPersonsTab() {
  const canManage = usePermission("settings.manage");
  const { data: persons = [], isLoading } = useSalesPersons();
  const create = useCreateSalesPerson();
  const remove = useDeleteSalesPerson();
  const update = useUpdateSalesPerson();

  const [newName,  setNewName]  = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [pending,  setPending]  = useState(false);

  const [editId,   setEditId]   = useState<string | null>(null);
  const [editData, setEditData] = useState({ name: "", email: "", phone: "" });

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync({ name: newName.trim(), email: newEmail || undefined, phone: newPhone || undefined });
      setNewName(""); setNewEmail(""); setNewPhone("");
      toast.success("Sales person added");
    } catch (e: any) { toast.error(e instanceof Error ? e.message : "Failed"); }
    finally { setPending(false); }
  };

  const startEdit = (sp: SalesPerson) => {
    setEditId(sp.id);
    setEditData({ name: sp.name, email: sp.email ?? "", phone: sp.phone ?? "" });
  };

  const commitEdit = async () => {
    if (!editId) return;
    try {
      await update.mutateAsync({ id: editId, name: editData.name, email: editData.email || undefined, phone: editData.phone || undefined });
      toast.success("Updated");
    } catch (e: any) { toast.error(e instanceof Error ? e.message : "Failed"); }
    finally { setEditId(null); }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Define your internal sales team members. They can be assigned to agents during onboarding.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex-1">👤 Sales Persons</span>
          <span className="text-[10px] text-slate-400 font-medium">{persons.length} {persons.length === 1 ? "person" : "people"}</span>
        </div>

        {/* Add row */}
        <div className="grid grid-cols-[1fr_160px_140px_44px] gap-2 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input placeholder="Full name…" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleAdd()} className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white" />
          <Input type="email" placeholder="Email…" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white" />
          <Input placeholder="Phone…" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white" />
          <Can permissions={["settings.manage"]}>
            <Button size="sm" onClick={handleAdd} disabled={pending || !newName.trim()} className="h-9 w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs px-0">
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>

        {/* Column headers */}
        {persons.length > 0 && (
          <div className="grid grid-cols-[1fr_160px_140px_80px] gap-2 px-4 pt-2.5 pb-1 bg-white border-b border-slate-100">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Name</span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Email</span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Phone</span>
            <span />
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-10 bg-white"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
        ) : persons.length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">👤</span>
            <p className="text-sm text-slate-400">No sales persons defined yet.</p>
          </div>
        ) : (
          persons.map((sp, i) => (
            <div
              key={sp.id}
              className={cn(
                "grid gap-2 items-center px-4 py-3 bg-white transition-colors group hover:bg-slate-50/60",
                i < persons.length - 1 && "border-b border-slate-100",
                editId === sp.id ? "grid-cols-[1fr_160px_140px_60px]" : "grid-cols-[1fr_160px_140px_80px]",
              )}
            >
              {editId === sp.id ? (
                <>
                  <Input value={editData.name} onChange={(e) => setEditData((d) => ({ ...d, name: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") commitEdit(); if (e.key === "Escape") setEditId(null); }} className="h-8 text-sm border-slate-300 bg-white" autoFocus />
                  <Input type="email" value={editData.email} onChange={(e) => setEditData((d) => ({ ...d, email: e.target.value }))} className="h-8 text-sm border-slate-300 bg-white" />
                  <Input value={editData.phone} onChange={(e) => setEditData((d) => ({ ...d, phone: e.target.value }))} className="h-8 text-sm border-slate-300 bg-white" />
                  <div className="flex items-center gap-1">
                    <button onClick={commitEdit} className="w-7 h-7 flex items-center justify-center rounded text-emerald-600 hover:bg-emerald-50 transition-colors"><Check className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setEditId(null)} className="w-7 h-7 flex items-center justify-center rounded text-slate-400 hover:bg-slate-100 transition-colors"><X className="w-3.5 h-3.5" /></button>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-sm text-slate-700 font-medium truncate">{sp.name}</span>
                  <span className="text-sm text-slate-500 truncate">{sp.email ?? "—"}</span>
                  <span className="text-sm text-slate-500 truncate">{sp.phone ?? "—"}</span>
                  <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Can permissions={["settings.manage"]}>
                      <button onClick={() => startEdit(sp)} className="w-7 h-7 flex items-center justify-center rounded text-slate-300 hover:text-slate-600 hover:bg-slate-100 transition-colors" title="Edit">
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
                      </button>
                      <button onClick={() => remove.mutateAsync(sp.id).then(() => toast.success("Deleted")).catch(() => toast.error("Failed"))} className="w-7 h-7 flex items-center justify-center rounded text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors" title="Delete">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </Can>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Agents Tab ────────────────────────────────────────────────────────────────
// NOTE: Drawer state is intentionally NOT owned here — it lives in the parent
// InventorySetupPage so the drawer is never unmounted on tab re-renders.
interface AgentsTabProps {
  onAdd: () => void;
  onEdit: (agent: InventoryAgent) => void;
}

function AgentsTab({ onAdd, onEdit }: AgentsTabProps) {
  const { data: agents = [], isLoading } = useInventoryAgents();
  const remove = useDeleteInventoryAgent();

  return (
    <div className="flex flex-col">
      <div className="flex items-start justify-between mb-4">
        <p className="text-sm text-slate-500 max-w-lg">
          Define travel agents with their billing details, credit facilities, and assigned sales person. Agents are available during vendor onboarding.
        </p>
        <Can permissions={["settings.manage"]}>
          <Button size="sm" onClick={onAdd} className="h-9 px-4 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium shrink-0 ml-4">
            + Add Agent
          </Button>
        </Can>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
      ) : agents.length === 0 ? (
        <div className="flex flex-col items-center py-16 gap-3 border border-dashed border-slate-300 rounded-xl bg-slate-50">
          <span className="text-3xl">🧑‍💼</span>
          <p className="text-sm text-slate-500 font-medium">No agents defined yet</p>
          <p className="text-xs text-slate-400">Click "Add Agent" to create your first agent profile.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {agents.map((agent) => {
            const sp = agent.salesPerson;
            return (
              <div
                key={agent.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-4 group hover:border-slate-300 transition-colors"
              >
                {/* Avatar */}
                <div className="w-10 h-10 rounded-lg bg-[#eef3fb] flex items-center justify-center text-base shrink-0 overflow-hidden">
                  {agent.logoUrl ? (
                    <img src={agent.logoUrl} alt={agent.name} className="w-full h-full object-contain" />
                  ) : (
                    <span>🧑‍💼</span>
                  )}
                </div>

                {/* Main info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-slate-800 truncate">{agent.name}</p>
                    {agent.invoicingCompany && (
                      <span className="text-xs text-slate-400 truncate">· {agent.invoicingCompany}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    {agent.contactPerson && (
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <User className="w-3 h-3" /> {agent.contactPerson}
                      </span>
                    )}
                    {agent.emailId && (
                      <span className="text-xs text-slate-400 truncate">{agent.emailId}</span>
                    )}
                    {sp && (
                      <span className="text-xs text-[#2d5fa0] bg-[#eef3fb] px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Users className="w-3 h-3" /> {sp.name}
                      </span>
                    )}
                  </div>
                </div>

                {/* Badges */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
                    {agent.invoicingCurrency}
                  </span>
                  <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                    {agent.markupPct}%
                  </span>
                  {agent.creditFacility && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md flex items-center gap-1">
                      <CreditCard className="w-3 h-3" /> Credit
                    </span>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <Can permissions={["settings.manage"]}>
                    <button
                      onClick={() => onEdit(agent)}
                      className="flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                    >
                      <ChevronRight className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => remove.mutateAsync(agent.id).then(() => toast.success("Deleted")).catch(() => toast.error("Failed"))}
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </Can>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Vehicle Types Tab ─────────────────────────────────────────────────────────
function VehicleTypesTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useVehicleTypes();
  const create = useCreateVehicleType();
  const remove = useDeleteVehicleType();
  const update = useUpdateVehicleType();
  const [newName, setNewName] = useState("");
  const [newMarkup, setNewMarkup] = useState("0");
  const [pending, setPending] = useState(false);
  const [newMinCap, setNewMinCap] = useState("");
  const [newMaxCap, setNewMaxCap] = useState("");

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync({ name: newName.trim(), markupPercentage: parseFloat(newMarkup) || 0, minCapacity: newMinCap ? parseInt(newMinCap) : undefined,
      maxCapacity: newMaxCap ? parseInt(newMaxCap) : undefined, });
      setNewName(""); setNewMarkup("0"); setNewMinCap(""); setNewMaxCap("");
      toast.success("Added");
    } catch (e: any) { toast.error(e instanceof Error ? e.message : "Failed"); }
    finally { setPending(false); }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">Set vehicle options available for ground transport services.</p>
      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex-1">🚌 Vehicle Types</span>
        </div>
        {/* Add row */}
        <div className="grid grid-cols-[1fr_100px_80px_80px_44px] gap-2 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input placeholder="e.g. Toyota Hiace" value={newName} onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()} className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white" />
          <div className="relative">
            <Input type="number" min={0} placeholder="Multiplier" value={newMarkup}
              onChange={(e) => setNewMarkup(e.target.value)} className="h-9 text-sm border-slate-200 bg-slate-50 pr-6" />
          </div>
          <Input type="number" min={1} placeholder="Min cap." value={newMinCap}   // ← add (new state var)
            onChange={(e) => setNewMinCap(e.target.value)} className="h-9 text-sm border-slate-200 bg-slate-50" />
          <Input type="number" min={1} placeholder="Max cap." value={newMaxCap}   // ← add (new state var)
            onChange={(e) => setNewMaxCap(e.target.value)} className="h-9 text-sm border-slate-200 bg-slate-50" />
          <Can permissions={["settings.manage"]}>
            <Button size="sm" onClick={handleAdd} disabled={pending || !newName.trim()}
              className="h-9 w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs px-0">
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>
        {/* Column headers */}
        {items.length > 0 && (
          <div className="grid grid-cols-[1fr_100px_80px_80px_80px] gap-2 px-4 pt-2.5 pb-1 bg-white border-b border-slate-100">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Name</span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Multiplier</span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Min cap.</span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Max cap.</span>
            <span />
          </div>
        )}
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🚌</span>
            <p className="text-sm text-slate-400">No vehicle types defined yet.</p>
          </div>
        ) : (
          items.map((item, i) => (
            <div key={item.id} className={cn(
              "grid grid-cols-[1fr_100px_80px_80px_80px] gap-2 items-center px-4 py-3 bg-white group hover:bg-slate-50/60",
              i < items.length - 1 && "border-b border-slate-100"
            )}>
              <span className="text-sm text-slate-700 font-medium">{item.name}</span>
              <span className="text-sm text-slate-500">{item.markupPercentage}</span>
              <span className="text-sm text-slate-500">{item.minCapacity ?? '—'}</span>
              <span className="text-sm text-slate-500">{item.maxCapacity ?? '—'}</span>
              <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <Can permissions={["settings.manage"]}>
                  <button onClick={() => remove.mutateAsync(item.id).catch(() => toast.error("Failed"))}
                    className="w-7 h-7 flex items-center justify-center rounded text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </Can>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Transport Services Tab ────────────────────────────────────────────────────
function TransportServicesTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useTransportServices();
  const create = useCreateTransportService();
  const remove = useDeleteTransportService();
  const update = useUpdateTransportService();
  const [newName, setNewName] = useState("");
  const [newRate, setNewRate] = useState("0");
  const [pending, setPending] = useState(false);

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync({ serviceName: newName.trim(), rate: parseFloat(newRate) || 0 });
      setNewName(""); setNewRate("0");
      toast.success("Added");
    } catch (e: any) { toast.error(e instanceof Error ? e.message : "Failed"); }
    finally { setPending(false); }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">Define transport service types and their base rates (e.g. Airport Transfer, City Tour).</p>
      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex-1">🚐 Transport Services</span>
        </div>
        <div className="grid grid-cols-[1fr_120px_44px] gap-2 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input placeholder="e.g. Airport Transfer" value={newName} onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()} className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white" />
          <div className="relative">
            <Input type="number" min={0} placeholder="Base rate" value={newRate}
              onChange={(e) => setNewRate(e.target.value)} className="h-9 text-sm border-slate-200 bg-slate-50 pr-10" />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">NPR</span>
          </div>
          <Can permissions={["settings.manage"]}>
            <Button size="sm" onClick={handleAdd} disabled={pending || !newName.trim()}
              className="h-9 w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs px-0">
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>
        {items.length > 0 && (
          <div className="grid grid-cols-[1fr_120px_80px] gap-2 px-4 pt-2.5 pb-1 bg-white border-b border-slate-100">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Service Name</span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Base Rate</span>
            <span />
          </div>
        )}
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🚐</span>
            <p className="text-sm text-slate-400">No transport services defined yet.</p>
          </div>
        ) : (
          items.map((item, i) => (
            <div key={item.id} className={cn("grid grid-cols-[1fr_120px_80px] gap-2 items-center px-4 py-3 bg-white group hover:bg-slate-50/60",
              i < items.length - 1 && "border-b border-slate-100")}>
              <span className="text-sm text-slate-700 font-medium">{item.serviceName}</span>
              <span className="text-sm text-slate-500">NPR. {item.rate}</span>
              <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <Can permissions={["settings.manage"]}>
                  <button onClick={() => remove.mutateAsync(item.id).catch(() => toast.error("Failed"))}
                    className="w-7 h-7 flex items-center justify-center rounded text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </Can>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Person Form Drawer (shared for Road Captain & Vehicle Consultant) ──────────
interface PersonFormDrawerProps {
  open: boolean;
  onClose: () => void;
  type: "road-captain" | "vehicle-consultant";
  initial?: RoadCaptain | VehicleConsultant | null;
}

const EMPTY_PERSON = {
  name: "",
  email: "",
  phone: "",
  imageUrl: "",
  resourceUrls: [] as string[],
};

const PersonFormDrawer = React.memo(function PersonFormDrawer({
  open, onClose, type, initial,
}: PersonFormDrawerProps) {
  const canManage = usePermission("settings.manage");
  const createRC  = useCreateRoadCaptain();
  const updateRC  = useUpdateRoadCaptain();
  const createVC  = useCreateVehicleConsultant();
  const updateVC  = useUpdateVehicleConsultant();

  const [pending, setPending] = useState(false);
  const [imagePreview, setImagePreview] = useState<string>(initial?.imageUrl ?? "");
  const [imageUploading, setImageUploading] = useState(false);
  const [resourceUploading, setResourceUploading] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_PERSON });

  const prevIdRef = useRef<string | null>(null);

  useEffect(() => {
    if ((initial as any)?.id === prevIdRef.current) return;
    prevIdRef.current = (initial as any)?.id ?? null;
    if (initial) {
      setForm({
        name: initial.name ?? "",
        email: initial.email ?? "",
        phone: initial.phone ?? "",
        imageUrl: initial.imageUrl ?? "",
        resourceUrls: initial.resourceUrls ?? [],
      });
      setImagePreview(initial.imageUrl ?? "");
    } else {
      setForm({ ...EMPTY_PERSON });
      setImagePreview("");
    }
  }, [initial]);

  const set = useCallback(
    (key: keyof typeof EMPTY_PERSON) =>
      (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm((f) => ({ ...f, [key]: e.target.value })),
    []
  );

  const handleImageChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImagePreview(URL.createObjectURL(file));
    setImageUploading(true);
    try {
      const { url } = await uploadPersonImage(file, type);
      setImagePreview(url);
      setForm((f) => ({ ...f, imageUrl: url }));
      toast.success("Image uploaded");
    } catch {
      toast.error("Image upload failed");
      setImagePreview(initial?.imageUrl ?? "");
    } finally {
      setImageUploading(false);
    }
  }, [type, initial?.imageUrl]);

  const handleResourceUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setResourceUploading(true);
    try {
      const uploads = await Promise.all(files.map(f => uploadPersonResource(f, type)));
      const newUrls = uploads.map(u => u.url);
      setForm((f) => ({ ...f, resourceUrls: [...f.resourceUrls, ...newUrls] }));
      toast.success(`${files.length} resource${files.length > 1 ? 's' : ''} uploaded`);
    } catch {
      toast.error("Resource upload failed");
    } finally {
      setResourceUploading(false);
      e.target.value = "";
    }
  }, [type]);

  const removeResource = (idx: number) => {
    setForm((f) => ({ ...f, resourceUrls: f.resourceUrls.filter((_, i) => i !== idx) }));
  };

  const handleSubmit = async () => {
    if (!canManage || !form.name.trim()) return;
    setPending(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email || undefined,
        phone: form.phone || undefined,
        imageUrl: form.imageUrl || undefined,
        resourceUrls: form.resourceUrls,
      };
      if (type === "road-captain") {
        if (initial) await updateRC.mutateAsync({ id: (initial as any).id, ...payload });
        else await createRC.mutateAsync(payload);
      } else {
        if (initial) await updateVC.mutateAsync({ id: (initial as any).id, ...payload });
        else await createVC.mutateAsync(payload);
      }
      toast.success(initial ? "Updated" : "Created");
      onClose();
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setPending(false);
    }
  };

  if (!open) return null;

  const isRC = type === "road-captain";
  const emoji = isRC ? "🚗" : "🔧";
  const label = isRC ? "Road Captain" : "Vehicle Consultant";

  const inputCls = "h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white disabled:opacity-50";

  return (
    <>
      <div className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 w-full max-w-lg bg-white shadow-2xl z-50 flex flex-col overflow-hidden border-l border-slate-200">
        {/* Header */}
        <div className="flex items-center gap-3 px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="w-9 h-9 rounded-lg bg-[#eef3fb] flex items-center justify-center text-lg shrink-0">{emoji}</div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-slate-900 leading-tight">
              {initial ? `Edit ${label}` : `Add New ${label}`}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {initial ? `Editing: ${(initial as any).name}` : `Fill in the ${label.toLowerCase()}'s details`}
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">

          {/* Image Upload */}
          <div className="flex items-center gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
            <div className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
              {imagePreview ? (
                <img src={imagePreview} alt={label} className="w-full h-full object-cover" />
              ) : (
                <span className="text-2xl">{emoji}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-700 mb-0.5">{label} Photo</p>
              <p className="text-xs text-slate-400 mb-2">PNG, JPG or WebP · max 2 MB</p>
              <label className={cn(
                "inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors",
                canManage ? "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100" : "opacity-50 pointer-events-none bg-white border border-slate-200 text-slate-400"
              )}>
                {imageUploading
                  ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
                  : <><span>📎</span> {imagePreview ? "Change photo" : "Upload photo"}</>
                }
                <input type="file" accept="image/*" className="sr-only" disabled={!canManage || imageUploading} onChange={handleImageChange} />
              </label>
            </div>
            {imagePreview && canManage && (
              <button type="button" onClick={() => { setImagePreview(""); setForm((f) => ({ ...f, imageUrl: "" })); }}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Basic Details */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <User className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Personal Details</span>
            </div>
            <div className="grid grid-cols-1 gap-4">
              <Field label="Full Name" required>
                <Input value={form.name} onChange={set("name")} placeholder={`e.g. Ram Bahadur Thapa`} className={inputCls} disabled={!canManage} />
              </Field>
              <Field label="Email Address">
                <Input type="email" value={form.email} onChange={set("email")} placeholder="name@example.com" className={inputCls} disabled={!canManage} />
              </Field>
              <Field label="Phone Number">
                <Input value={form.phone} onChange={set("phone")} placeholder="+977-98-XXXXXXXX" className={inputCls} disabled={!canManage} />
              </Field>
            </div>
          </div>

          {/* Resources Upload */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Resources</span>
            </div>
            <p className="text-xs text-slate-400 mb-3">Upload certificates, licenses, or any relevant documents. Multiple files allowed.</p>

            {/* Existing resources */}
            {form.resourceUrls.length > 0 && (
              <div className="space-y-1.5 mb-3">
                {form.resourceUrls.map((url, idx) => {
                  const filename = url.split('/').pop() ?? `Resource ${idx + 1}`;
                  return (
                    <div key={idx} className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <span className="text-sm">📎</span>
                      <span className="flex-1 text-xs font-medium text-emerald-800 truncate">{filename}</span>
                      <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-600 hover:text-emerald-800 font-medium shrink-0">View</a>
                      {canManage && (
                        <button type="button" onClick={() => removeResource(idx)} className="w-5 h-5 flex items-center justify-center text-slate-300 hover:text-red-400 transition-colors shrink-0">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Upload button */}
            <label className={cn(
              "flex items-center justify-center gap-2 w-full h-10 rounded-lg border-2 border-dashed text-xs font-medium cursor-pointer transition-colors",
              canManage
                ? "border-slate-300 text-slate-500 hover:border-slate-400 hover:text-slate-700 bg-slate-50 hover:bg-white"
                : "border-slate-200 text-slate-300 pointer-events-none bg-slate-50"
            )}>
              {resourceUploading ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
              ) : (
                <><span>📂</span> Choose files to upload (PDF, images, etc.)</>
              )}
              <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" className="sr-only" disabled={!canManage || resourceUploading} onChange={handleResourceUpload} />
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0 bg-slate-50">
          <Button variant="ghost" size="sm" onClick={onClose} className="h-9 px-4 text-slate-600">Cancel</Button>
          <Can permissions={["settings.manage"]}>
            <Button size="sm" onClick={handleSubmit} disabled={pending || !form.name.trim()}
              className="h-9 px-6 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium">
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-2" /> : null}
              {initial ? "Save Changes" : `Create ${label}`}
            </Button>
          </Can>
        </div>
      </div>
    </>
  );
});

// ── Road Captains Tab ─────────────────────────────────────────────────────────
interface RoadCaptainsTabProps {
  onAdd: () => void;
  onEdit: (rc: RoadCaptain) => void;
}

function RoadCaptainsTab({ onAdd, onEdit }: RoadCaptainsTabProps) {
  const { data: captains = [], isLoading } = useRoadCaptains();
  const remove = useDeleteRoadCaptain();

  return (
    <div className="flex flex-col">
      <div className="flex items-start justify-between mb-4">
        <p className="text-sm text-slate-500 max-w-lg">
          Define road captains who can be assigned to transport vendors. They are available in Step 6 of the vendor form.
        </p>
        <Can permissions={["settings.manage"]}>
          <Button size="sm" onClick={onAdd} className="h-9 px-4 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium shrink-0 ml-4">
            + Add Road Captain
          </Button>
        </Can>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
      ) : captains.length === 0 ? (
        <div className="flex flex-col items-center py-16 gap-3 border border-dashed border-slate-300 rounded-xl bg-slate-50">
          <span className="text-3xl">🚗</span>
          <p className="text-sm text-slate-500 font-medium">No road captains defined yet</p>
          <p className="text-xs text-slate-400">Click "Add Road Captain" to create your first entry.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {captains.map((rc) => (
            <div key={rc.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-4 group hover:border-slate-300 transition-colors">
              <div className="w-10 h-10 rounded-lg bg-[#eef3fb] flex items-center justify-center overflow-hidden shrink-0">
                {rc.imageUrl ? <img src={rc.imageUrl} alt={rc.name} className="w-full h-full object-cover" /> : <span>🚗</span>}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-800">{rc.name}</p>
                <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                  {rc.email && <span className="text-xs text-slate-400">{rc.email}</span>}
                  {rc.phone && <span className="text-xs text-slate-500 flex items-center gap-1"><Phone className="w-3 h-3" />{rc.phone}</span>}
                  {rc.resourceUrls?.length > 0 && <span className="text-xs text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">{rc.resourceUrls.length} resource{rc.resourceUrls.length > 1 ? 's' : ''}</span>}
                </div>
              </div>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <Can permissions={["settings.manage"]}>
                  <button onClick={() => onEdit(rc)} className="flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors">
                    <ChevronRight className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button onClick={() => remove.mutateAsync(rc.id).then(() => toast.success("Deleted")).catch(() => toast.error("Failed"))}
                    className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </Can>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Vehicle Consultants Tab ───────────────────────────────────────────────────
interface VehicleConsultantsTabProps {
  onAdd: () => void;
  onEdit: (vc: VehicleConsultant) => void;
}

function VehicleConsultantsTab({ onAdd, onEdit }: VehicleConsultantsTabProps) {
  const { data: consultants = [], isLoading } = useVehicleConsultants();
  const remove = useDeleteVehicleConsultant();

  return (
    <div className="flex flex-col">
      <div className="flex items-start justify-between mb-4">
        <p className="text-sm text-slate-500 max-w-lg">
          Define vehicle consultants available for transport operations. They can be assigned during vendor onboarding.
        </p>
        <Can permissions={["settings.manage"]}>
          <Button size="sm" onClick={onAdd} className="h-9 px-4 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium shrink-0 ml-4">
            + Add Vehicle Consultant
          </Button>
        </Can>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
      ) : consultants.length === 0 ? (
        <div className="flex flex-col items-center py-16 gap-3 border border-dashed border-slate-300 rounded-xl bg-slate-50">
          <span className="text-3xl">🔧</span>
          <p className="text-sm text-slate-500 font-medium">No vehicle consultants defined yet</p>
          <p className="text-xs text-slate-400">Click "Add Vehicle Consultant" to create your first entry.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {consultants.map((vc) => (
            <div key={vc.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-4 group hover:border-slate-300 transition-colors">
              <div className="w-10 h-10 rounded-lg bg-[#fff7ed] flex items-center justify-center overflow-hidden shrink-0">
                {vc.imageUrl ? <img src={vc.imageUrl} alt={vc.name} className="w-full h-full object-cover" /> : <span>🔧</span>}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-800">{vc.name}</p>
                <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                  {vc.email && <span className="text-xs text-slate-400">{vc.email}</span>}
                  {vc.phone && <span className="text-xs text-slate-500 flex items-center gap-1"><Phone className="w-3 h-3" />{vc.phone}</span>}
                  {vc.resourceUrls?.length > 0 && <span className="text-xs text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">{vc.resourceUrls.length} resource{vc.resourceUrls.length > 1 ? 's' : ''}</span>}
                </div>
              </div>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <Can permissions={["settings.manage"]}>
                  <button onClick={() => onEdit(vc)} className="flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors">
                    <ChevronRight className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button onClick={() => remove.mutateAsync(vc.id).then(() => toast.success("Deleted")).catch(() => toast.error("Failed"))}
                    className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </Can>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function InventorySetupPage() {
  const canManage = usePermission("settings.manage");
  const [activeTab, setActiveTab] = useState<TabId>("vendor-categories");

  // ── Agent drawer state lives HERE (not in AgentsTab) so the drawer is never
  const { data: salesPersons = [] } = useSalesPersons();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editAgent,  setEditAgent]  = useState<InventoryAgent | null>(null);

  const openCreate  = useCallback(() => { setEditAgent(null); setDrawerOpen(true); }, []);
  const openEdit    = useCallback((a: InventoryAgent) => { setEditAgent(a); setDrawerOpen(true); }, []);
  const closeDrawer = useCallback(() => { setDrawerOpen(false); setEditAgent(null); }, []);

  const drawerProps = {
    open: drawerOpen,
    onClose: closeDrawer,
    initial: editAgent,
    salesPersons,
  };

  // ── Road Captain drawer state ─────────────────────────────────────────────
  const [rcDrawerOpen, setRcDrawerOpen] = useState(false);
  const [editRC, setEditRC] = useState<RoadCaptain | null>(null);
  const openCreateRC = useCallback(() => { setEditRC(null); setRcDrawerOpen(true); }, []);
  const openEditRC   = useCallback((rc: RoadCaptain) => { setEditRC(rc); setRcDrawerOpen(true); }, []);
  const closeRcDrawer = useCallback(() => { setRcDrawerOpen(false); setEditRC(null); }, []);

  // ── Vehicle Consultant drawer state ───────────────────────────────────────
  const [vcDrawerOpen, setVcDrawerOpen] = useState(false);
  const [editVC, setEditVC] = useState<VehicleConsultant | null>(null);
  const openCreateVC = useCallback(() => { setEditVC(null); setVcDrawerOpen(true); }, []);
  const openEditVC   = useCallback((vc: VehicleConsultant) => { setEditVC(vc); setVcDrawerOpen(true); }, []);
  const closeVcDrawer = useCallback(() => { setVcDrawerOpen(false); setEditVC(null); }, []);
  // Room Types
  const roomTypes    = useRoomTypes();
  const createRT     = useCreateRoomType();
  const deleteRT     = useDeleteRoomType();
  const updateRT     = useUpdateRoomType();

  // Vehicle Types
  const vehicleTypes = useVehicleTypes();
  const createVT     = useCreateVehicleType();
  const deleteVT     = useDeleteVehicleType();
  const updateVT     = useUpdateVehicleType();

  // Permit Types
  const permitTypes  = usePermitTypes();
  const createPT     = useCreatePermitType();
  const deletePT     = useDeletePermitType();
  const updatePT     = useUpdatePermitType();

  // Product Types
  const productTypes = useProductTypes();
  const createProd   = useCreateProductType();
  const deleteProd   = useDeleteProductType();
  const updateProd   = useUpdateProductType();

  // Units
  const units      = useUnits();
  const createUnit = useCreateUnit();
  const deleteUnit = useDeleteUnit();
  const updateUnit = useUpdateUnit();

  const makeReorderFn = (
    _items: NamedItem[],
    updateFn: ReturnType<typeof useUpdateRoomType>,
  ) =>
    async (ids: string[]) => {
      await Promise.all(ids.map((id, idx) => updateFn.mutateAsync({ id, sortOrder: idx })));
    };

  const renderTab = () => {
    switch (activeTab) {
      case "vendor-categories": return <VendorCategoriesTab />;

      case "room-types":
        return (
          <DraggableSimpleList
            title="Room Types" description="Define room configurations used across accommodation services."
            items={roomTypes.data ?? []} isLoading={roomTypes.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createRT.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deleteRT.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(roomTypes.data ?? [], updateRT)}
          />
        );

      case "vehicle-types":
        return (
          <VehicleTypesTab />
        );

      // case "transport-services":
      //   return <TransportServicesTab />;

      case "permit-types":
        return (
          <DraggableSimpleList
            title="Permit Types" description="Manage permit categories required for trek and expedition products."
            items={permitTypes.data ?? []} isLoading={permitTypes.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createPT.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deletePT.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(permitTypes.data ?? [], updatePT)}
          />
        );

      case "product-types":
        return (
          <DraggableSimpleList
            title="Product Types" description="Define the high-level product categories used in itinerary building."
            items={productTypes.data ?? []} isLoading={productTypes.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createProd.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deleteProd.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(productTypes.data ?? [], updateProd)}
          />
        );

      case "meal-plan-codes": return <MealPlanTab />;

      case "units":
        return (
          <DraggableSimpleList
            title="Units" description="Define pricing units used in meals and extra services (e.g. Per Person, Per Room, Per Night)."
            items={units.data ?? []} isLoading={units.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createUnit.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deleteUnit.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(units.data ?? [], updateUnit)}
          />
        );

      case "passenger-types": return <PassengerTypesTab />;
      case "package-bases":   return <PackageBasesTab />;
      case "sales-persons":   return <SalesPersonsTab />;

      // AgentsTab no longer owns drawer state — it receives callbacks from here
      case "agents":
        return <AgentsTab onAdd={openCreate} onEdit={openEdit} />;

      case "road-captains":
        return <RoadCaptainsTab onAdd={openCreateRC} onEdit={openEditRC} />;

      case "vehicle-consultants":
        return <VehicleConsultantsTab onAdd={openCreateVC} onEdit={openEditVC} />;

      default:
        return null;
    }
  };

  const activeTabLabel = TABS.find((t) => t.id === activeTab)?.label ?? "";

  const tabEmoji: Record<TabId, string> = {
    "vendor-categories": "🏷️",
    "room-types":        "🏷️",
    "vehicle-types":     "🏷️",
    "meal-plan-codes":   "🍽️",
    "units":             "📐",
    "permit-types":      "🏷️",
    "product-types":     "🏷️",
    "passenger-types":   "👥",
    "package-bases":     "📦",
    "sales-persons":     "👤",
    "agents":            "🧑‍💼",
    "road-captains":     "🚗",       // ← add
    "vehicle-consultants": "🔧",    // ← add
  };

  return (
    <Can
      permissions={["settings.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view inventory setup" />
        </div>
      }
    >
      <div className="min-h-screen bg-[#eef0f3]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">

          <div className="flex items-start justify-between mb-5">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Inventory & Vendor Setup</h1>
              <p className="text-sm text-slate-400 mt-0.5">Section 2.6 · Master lists for all modules</p>
            </div>
          </div>

          <div className="flex items-start gap-3 bg-[#eef3fb] border border-[#c3d5f0] rounded-lg px-4 py-3 mb-6">
            <div className="w-5 h-5 mt-0.5 rounded-full border-2 border-[#5a87d0] flex items-center justify-center shrink-0">
              <span className="text-[#5a87d0] text-xs font-bold">i</span>
            </div>
            <p className="text-sm text-[#2d5fa0]">
              Changes in these master lists are referenced in M1, M3, M4 and will reflect system-wide.
              Destination codes and seasons have been moved to their own pages in the sidebar.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex overflow-x-auto border-b border-slate-200" style={{ scrollbarWidth: "none" }}>
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "px-5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors relative shrink-0",
                    activeTab === tab.id
                      ? "text-[#1e3a5f] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[#1e3a5f]"
                      : "text-slate-500 hover:text-slate-700",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-base">{tabEmoji[activeTab]}</span>
                <h2 className="text-base font-semibold text-slate-900">{activeTabLabel}</h2>
              </div>
              {renderTab()}
            </div>
          </div>

        </div>
      </div>
      <AgentFormDrawer {...drawerProps} />

      <PersonFormDrawer
        open={rcDrawerOpen}
        onClose={closeRcDrawer}
        type="road-captain"
        initial={editRC}
      />

      {/* Vehicle Consultant drawer */}
      <PersonFormDrawer
        open={vcDrawerOpen}
        onClose={closeVcDrawer}
        type="vehicle-consultant"
        initial={editVC}
      />
    </Can>
  );
}