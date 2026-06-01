"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { Loader2, Check, X, Trash2, Plus, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  useFinancialPolicy,
  useUpdateFinancialPolicy,
  useCostCentres,
  useCreateCostCentre,
  useUpdateCostCentre,
  useDeleteCostCentre,
  useExpenseCategories,
  useCreateExpenseCategory,
  useUpdateExpenseCategory,
  useDeleteExpenseCategory,
  FinancialPolicy,
  CommissionTier,
  TdsRule,
} from "@/lib/api/financial-policy";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission, usePermissions } from "@/hooks/use-permission"; // ← import the hook
// import { v4 as uuidv4 } from 'uuid'; // or use crypto.randomUUID()


// ── Helpers ───────────────────────────────────────────────────────────────────

function buildPreview(prefix: string, fyCode: string, digits: number) {
  return `${prefix}-${fyCode}-${"0".repeat(digits - 1)}1`;
}

// ── Shared primitives ─────────────────────────────────────────────────────────

function SectionCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-white rounded-xl border border-slate-200 overflow-hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}

function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
      <div>
        <h2 className="text-sm font-semibold text-slate-800 uppercase tracking-wider">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
      {children}
    </p>
  );
}

function NumericInput({
  value,
  onChange,
  className,
  placeholder,
  min,
  step,
  warn = true,
}: {
  value: number | string | undefined | null;
  onChange: (v: number | null) => void;
  className?: string;
  placeholder?: string;
  min?: number;
  step?: string;
  warn?: boolean;
}) {
  const [raw, setRaw] = useState(
    value !== undefined && value !== null ? String(value) : "",
  );
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!touched) {
      setRaw(value !== undefined && value !== null ? String(value) : "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const isEmpty = raw.trim() === "";
  const isZero = !isEmpty && Number(raw) === 0;
  const showWarn = warn && touched && (isEmpty || isZero);

  return (
    <div>
      <Input
        type="number"
        value={raw}
        placeholder={placeholder}
        min={min}
        step={step}
        onChange={(e) => {
          setRaw(e.target.value);
          if (e.target.value.trim() === "") {
            onChange(null);
          } else {
            onChange(Number(e.target.value));
          }
        }}
        onBlur={() => setTouched(true)}
        className={cn(
          "h-9 text-sm bg-slate-50 font-mono transition-colors",
          showWarn
            ? "border-amber-400 bg-amber-50 focus:border-amber-500"
            : "border-slate-200",
          className,
        )}
      />
      {showWarn && (
        <p className="text-xs text-amber-600 mt-1 font-medium">
          {isEmpty
            ? "Required — enter a value greater than 0"
            : "Value must be greater than 0"}
        </p>
      )}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between py-3.5 border-b border-slate-100 last:border-0">
      <div>
        <p className="text-sm text-slate-700 font-medium">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{description}</p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        className="data-[state=checked]:bg-[#1e3a5f]"
      />
    </div>
  );
}

// ── Tax Rates Section ─────────────────────────────────────────────────────────

function TaxSection({
  form,
  set,
}: {
  form: Partial<FinancialPolicy>;
  // set is already a no-op for view-only users — no readOnly prop needed
  set: (k: any, v: any) => void;
}) {
  return (
    <SectionCard>
      <SectionHeader title="Tax Rates & Payment Terms" />
      <div className="px-6 py-5">
        <div className="grid grid-cols-3 gap-5 mb-5">
          {[
            { label: "TDS Rate (%)", key: "tdsRate", hint: "Nepal std: 15%" },
            { label: "VAT Rate (%)", key: "vatRate", hint: "Nepal std: 13%" },
            {
              label: "Payment Terms (Days)",
              key: "paymentTermsDays",
              hint: undefined,
            },
          ].map(({ label, key, hint }) => (
            <div key={key}>
              <FieldLabel>{label}</FieldLabel>
              <NumericInput
                value={(form as any)[key]}
                onChange={(v) => set(key, v)}
              />
              {hint && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-5 mb-5">
          {[
            { label: "Default Commission (%)", key: "defaultCommissionPct" },
            { label: "Overdue Alert (Days)", key: "overdueAlertDays" },
          ].map(({ label, key }) => (
            <div key={key}>
              <FieldLabel>{label}</FieldLabel>
              <NumericInput
                value={(form as any)[key]}
                onChange={(v) => set(key, v)}
              />
            </div>
          ))}
        </div>

        <div className="border-t border-slate-100 pt-1">
          <ToggleRow
            label="TDS Auto-calculate"
            description="Compute TDS on all vendor & guide payments"
            checked={!!form.tdsAutoCalculate}
            onChange={(v) => set("tdsAutoCalculate", v)}
          />
          <ToggleRow
            label="VAT Auto-apply"
            description="Apply VAT to applicable service lines on invoices"
            checked={!!form.vatAutoApply}
            onChange={(v) => set("vatAutoApply", v)}
          />
        </div>
      </div>
    </SectionCard>
  );
}

// ── Document Numbering Section ────────────────────────────────────────────────

function NumberingSection({
  form,
  set,
}: {
  form: Partial<FinancialPolicy>;
  set: (k: any, v: any) => void;
}) {
  const rows = [
    {
      label: "Receipt",
      pk: "receiptPrefix",
      fk: "receiptFyCode",
      dk: "receiptDigits",
      def: "REC",
    },
    {
      label: "Invoice",
      pk: "invoicePrefix",
      fk: "invoiceFyCode",
      dk: "invoiceDigits",
      def: "INV",
    },
    {
      label: "Budget Ref",
      pk: "budgetPrefix",
      fk: "budgetFyCode",
      dk: "budgetDigits",
      def: "BUD",
    },
    {
      label: "Extra Sales Ref",
      pk: "extraSalesPrefix",
      fk: "extraSalesFyCode",
      dk: "extraSalesDigits",
      def: "EX",
    },
  ] as const;

  return (
    <SectionCard>
      <SectionHeader
        title="Document Numbering"
        subtitle="Auto-number format for all documents"
      />

      <div className="grid grid-cols-[140px_100px_100px_90px_1fr] gap-4 px-6 py-2.5 bg-slate-50 border-b border-slate-200">
        {["Document", "Prefix", "FY Code", "Digits", "Preview"].map((h) => (
          <span
            key={h}
            className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
          >
            {h}
          </span>
        ))}
      </div>

      {rows.map(({ label, pk, fk, dk, def }, i) => {
        const prefix = (form as any)[pk] ?? def;
        const fyCode = (form as any)[fk] ?? "2081";
        const digits = (form as any)[dk] ?? 5;
        const preview = buildPreview(prefix, fyCode, digits);

        return (
          <div
            key={label}
            className={cn(
              "grid grid-cols-[140px_100px_100px_90px_1fr] gap-4 items-center px-6 py-3 bg-white",
              i < rows.length - 1 && "border-b border-slate-100",
            )}
          >
            <span className="text-sm text-slate-700 font-medium">{label}</span>
            <Input
              value={prefix}
              onChange={(e) => set(pk, e.target.value.toUpperCase())}
              className="h-9 text-sm font-mono bg-slate-50 border-slate-200"
              maxLength={10}
            />
            <Input
              value={fyCode}
              onChange={(e) => set(fk, e.target.value)}
              className="h-9 text-sm font-mono bg-slate-50 border-slate-200"
              maxLength={6}
            />
            <Select
              value={String(digits)}
              onValueChange={(v) => set(dk, Number(v))}
            >
              <SelectTrigger className="h-9 text-sm bg-slate-50 border-slate-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[3, 4, 5, 6, 7, 8].map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="h-9 px-3 flex items-center bg-slate-50 border border-slate-200 rounded-md">
              <span className="text-sm font-mono text-slate-500 tracking-wide">
                {preview}
              </span>
            </div>
          </div>
        );
      })}

      <div className="flex justify-end px-6 py-3 border-t border-slate-100 bg-slate-50/60">
        <Can permissions={["settings.manage", "financialPolicy.manage"]}>
          <Button className="h-9 px-6 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
            Save Changes
          </Button>
        </Can>
      </div>
    </SectionCard>
  );
}

// ── Expense Categories Section ────────────────────────────────────────────────

function ExpenseCategoriesSection() {
  const canManage = usePermissions([
    "settings.manage",
    "financialPolicy.manage",
  ]); // ← hook, not Can
  const { data: cats = [], isLoading } = useExpenseCategories();
  const create = useCreateExpenseCategory();
  const update = useUpdateExpenseCategory();
  const remove = useDeleteExpenseCategory();

  const [newName, setNewName] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  // FIX Bug 1: guard mutation handlers — double protection regardless of UI
  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    try {
      await create.mutateAsync({ name: newName.trim() });
      setNewName("");
      toast.success("Added");
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Failed");
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!canManage || !editName.trim()) return; // ← guard here
    try {
      await update.mutateAsync({ id, name: editName.trim() });
      setEditId(null);
      toast.success("Updated");
    } catch {
      toast.error("Failed");
    }
  };

  return (
    <SectionCard>
      <SectionHeader
        title="Expense Categories"
        subtitle="Master list — referenced in Finance module"
      />

      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-[1fr_100px_80px] gap-4 px-6 py-2.5 bg-slate-50 border-b border-slate-200">
            {["Category Name", "Status", ""].map((h) => (
              <span
                key={h}
                className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
              >
                {h}
              </span>
            ))}
          </div>

          {cats.length === 0 && (
            <div className="flex flex-col items-center py-10 bg-white">
              <p className="text-sm text-slate-400">
                No categories yet — add one below
              </p>
            </div>
          )}

          {cats.map((cat, i) => (
            <div
              key={cat.id}
              className={cn(
                "grid grid-cols-[1fr_100px_80px] gap-4 items-center px-6 py-3 bg-white hover:bg-slate-50/60 transition-colors group",
                i < cats.length - 1 && "border-b border-slate-100",
              )}
            >
              {editId === cat.id ? (
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-8 text-sm"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveEdit(cat.id);
                    if (e.key === "Escape") setEditId(null);
                  }}
                />
              ) : (
                <span className="text-sm text-slate-700">{cat.name}</span>
              )}

              <span
                className={cn(
                  "inline-flex items-center gap-1.5 text-xs font-semibold",
                  cat.isActive ? "text-slate-600" : "text-slate-400",
                )}
              >
                <span
                  className={cn(
                    "w-1.5 h-1.5 rounded-full",
                    cat.isActive ? "bg-slate-500" : "bg-slate-300",
                  )}
                />
                {cat.isActive ? "Active" : "Inactive"}
              </span>

              {/* FIX Bug 1: BOTH edit-mode and view-mode action buttons now use canManage */}
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity justify-end">
                {editId === cat.id
                  ? // Edit mode — Save / Cancel guarded by canManage check in handler
                    // and hidden from view via the canManage boolean
                    canManage && (
                      <>
                        <button
                          onClick={() => handleSaveEdit(cat.id)}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setEditId(null)}
                          className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )
                  : // View mode — Edit / Delete only for managers
                    canManage && (
                      <>
                        <button
                          onClick={() => {
                            setEditId(cat.id);
                            setEditName(cat.name);
                          }}
                          className="text-xs text-slate-400 hover:text-slate-700 px-2 py-1 rounded hover:bg-slate-100"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => remove.mutate(cat.id)}
                          className="p-1 text-slate-300 hover:text-red-400 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
              </div>
            </div>
          ))}

          <div className="flex gap-2 px-4 py-3 bg-slate-50/60 border-t border-slate-100">
            <Input
              placeholder="Category name (e.g. Accommodation, Permits…)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              className="flex-1 h-9 text-sm bg-white border-slate-200"
            />
            {canManage && (
              <Button
                size="sm"
                onClick={handleAdd}
                disabled={create.isPending || !newName.trim()}
                className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
              >
                {create.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  "+ Add"
                )}
              </Button>
            )}
          </div>
        </div>
      )}
    </SectionCard>
  );
}

// ── Cost Centre Section ───────────────────────────────────────────────────────

function CostCentreSection() {
  const canManage = usePermission("settings.manage"); // ← hook
  const { data: centres = [], isLoading } = useCostCentres();
  const create = useCreateCostCentre();
  const update = useUpdateCostCentre();
  const remove = useDeleteCostCentre();

  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const handleAdd = async () => {
    if (!canManage || !newCode.trim() || !newName.trim()) return;
    try {
      await create.mutateAsync({ code: newCode.toUpperCase(), name: newName });
      setNewCode("");
      setNewName("");
      toast.success("Added");
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Failed");
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!canManage || !editName.trim()) return; // ← guard in handler
    try {
      await update.mutateAsync({ id, name: editName });
      setEditId(null);
      toast.success("Updated");
    } catch {
      toast.error("Failed");
    }
  };

  return (
    <SectionCard>
      <SectionHeader title="Cost Centre Codes" />

      <div className="grid grid-cols-[110px_1fr_130px_90px] gap-4 px-6 py-2.5 bg-slate-50 border-b border-slate-200">
        {["Code", "Name / Description", "Status", ""].map((h) => (
          <span
            key={h}
            className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
          >
            {h}
          </span>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : centres.length === 0 ? (
        <div className="text-center py-8 text-sm text-slate-400 bg-white">
          No cost centres yet
        </div>
      ) : (
        centres.map((c, i) => (
          <div
            key={c.id}
            className={cn(
              "grid grid-cols-[110px_1fr_130px_90px] gap-4 items-center px-6 py-3.5 bg-white hover:bg-slate-50/60 transition-colors group",
              i < centres.length - 1 && "border-b border-slate-100",
            )}
          >
            <span className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit tracking-wider">
              {c.code}
            </span>

            {editId === c.id ? (
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="h-8 text-sm"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveEdit(c.id);
                  if (e.key === "Escape") setEditId(null);
                }}
              />
            ) : (
              <span className="text-sm text-slate-700">{c.name}</span>
            )}

            <span
              className={cn(
                "inline-flex items-center gap-1.5 text-xs font-semibold",
                c.isActive ? "text-slate-600" : "text-slate-400",
              )}
            >
              <span
                className={cn(
                  "w-1.5 h-1.5 rounded-full",
                  c.isActive ? "bg-slate-500" : "bg-slate-300",
                )}
              />
              {c.isActive ? "Active" : "Inactive"}
            </span>

            {/* FIX Bug 2: delete is now INSIDE the conditional branch, not always mounted */}
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity justify-end">
              {editId === c.id
                ? // Edit mode — Save / Cancel (no delete shown)
                  canManage && (
                    <>
                      <button
                        onClick={() => handleSaveEdit(c.id)}
                        className="p-1 text-slate-600 hover:bg-slate-100 rounded"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setEditId(null)}
                        className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )
                : // View mode — Edit + Delete together, delete can't fire while editing
                  canManage && (
                    <>
                      <button
                        onClick={() => {
                          setEditId(c.id);
                          setEditName(c.name);
                        }}
                        className="text-xs text-slate-400 hover:text-slate-700 px-2 py-1 rounded hover:bg-slate-100"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => remove.mutate(c.id)}
                        className="p-1 text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
            </div>
          </div>
        ))
      )}

      <div className="flex items-center gap-2 px-4 py-3 bg-slate-50/60 border-t border-slate-100">
        <Input
          placeholder="CODE"
          value={newCode}
          onChange={(e) => setNewCode(e.target.value.toUpperCase())}
          className="w-24 h-9 text-sm font-mono bg-white border-slate-200 uppercase"
          maxLength={20}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
        />
        <Input
          placeholder="Name / description"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className="flex-1 h-9 text-sm bg-white border-slate-200"
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
        />
        {canManage && (
          <Button
            size="sm"
            onClick={handleAdd}
            disabled={create.isPending || !newCode || !newName}
            className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
          >
            {create.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              "+ Add"
            )}
          </Button>
        )}
      </div>
    </SectionCard>
  );
}

// ── Commission Section ────────────────────────────────────────────────────────

function CommissionSection({
  form,
  set,
}: {
  form: Partial<FinancialPolicy>;
  set: (k: any, v: any) => void;
}) {
  const tiers: CommissionTier[] = form.commissionTiers ?? [];

  const addTier = () =>
    set("commissionTiers", [...tiers, { upTo: null, pct: 0 }]);
  const removeTier = (i: number) =>
    set(
      "commissionTiers",
      tiers.filter((_, idx) => idx !== i),
    );
  const updateTier = (i: number, field: keyof CommissionTier, value: any) => {
    const updated = tiers.map((t, idx) =>
      idx === i ? { ...t, [field]: value === "" ? null : Number(value) } : t,
    );
    set("commissionTiers", updated);
  };

  return (
    <SectionCard>
      <SectionHeader
        title="Commission Settings"
        subtitle="Agent & vendor commission rules"
      />
      <div className="px-6 py-5 space-y-5">
        <div>
          <FieldLabel>Commission Type</FieldLabel>
          <div className="inline-flex bg-slate-100 rounded-lg p-1 gap-0.5">
            {[
              { value: "percentage", label: "Percentage of Sale" },
              { value: "flat_fee", label: "Flat Fee" },
              { value: "tiered", label: "Tiered" },
            ].map((opt) => (
              <button
                key={opt.value}
                onClick={() => set("commissionType", opt.value)}
                className={cn(
                  "px-4 py-2 rounded-md text-sm font-medium transition-all",
                  form.commissionType === opt.value
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-700",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {form.commissionType === "percentage" && (
          <div>
            <FieldLabel>Default Rate (%)</FieldLabel>
            <NumericInput
              value={form.defaultCommissionPct}
              onChange={(v) => set("defaultCommissionPct", v)}
              className="w-32"
            />
          </div>
        )}

        {form.commissionType === "flat_fee" && (
          <div>
            <FieldLabel>Flat Fee Amount (NPR)</FieldLabel>
            <NumericInput
              value={form.commissionFlatFee}
              onChange={(v) => set("commissionFlatFee", v)}
              className="w-44"
            />
          </div>
        )}

        {form.commissionType === "tiered" && (
          <div>
            <FieldLabel>Commission Tiers</FieldLabel>
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <div className="grid grid-cols-[1fr_100px_44px] gap-4 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                {["Up To (Sales)", "Rate (%)", ""].map((h) => (
                  <span
                    key={h}
                    className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
                  >
                    {h}
                  </span>
                ))}
              </div>
              {tiers.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6 bg-white">
                  No tiers yet
                </p>
              )}
              {tiers.map((tier, i) => (
                <div
                  key={i}
                  className={cn(
                    "grid grid-cols-[1fr_100px_44px] gap-4 items-center px-4 py-2.5 bg-white",
                    i < tiers.length - 1 && "border-b border-slate-100",
                  )}
                >
                  <NumericInput
                    value={tier.upTo}
                    onChange={(v) => updateTier(i, "upTo", v === null ? "" : v)}
                    placeholder="∞ (no limit)"
                    warn={false}
                    className="h-8"
                  />
                  <NumericInput
                    value={tier.pct}
                    onChange={(v) => updateTier(i, "pct", v ?? 0)}
                    placeholder="0"
                    className="h-8"
                  />
                  {/* set() is a no-op for view-only — removeTier calls set internally */}
                  <Can permission="settings.manage">
                    <button
                      onClick={() => removeTier(i)}
                      className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </Can>
                </div>
              ))}
            </div>
            <Can permissions={["settings.manage", "financialPolicy.manage"]}>
              <button
                onClick={addTier}
                className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1.5 rounded hover:bg-slate-100 transition-colors uppercase tracking-wider"
              >
                <Plus className="w-3.5 h-3.5" /> Add Tier
              </button>
            </Can>
          </div>
        )}

        <div>
          <FieldLabel>Configurable Per</FieldLabel>
          <div className="flex gap-5">
            {(
              [
                { key: "commissionAppliesToVendor", label: "Vendor" },
                { key: "commissionAppliesToAgent", label: "Agent" },
              ] as const
            ).map(({ key, label }) => (
              <label
                key={key}
                className="flex items-center gap-2 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={!!form[key as keyof typeof form]}
                  onChange={(e) => set(key, e.target.checked)}
                  className="w-4 h-4 rounded accent-[#1e3a5f]"
                />
                <span className="text-sm text-slate-700">{label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-100 pt-1">
          <ToggleRow
            label="Show Commission on Invoice"
            description="Display agent commission amount on PDF invoices"
            checked={!!form.showCommissionOnInvoice}
            onChange={(v) => set("showCommissionOnInvoice", v)}
          />
        </div>
      </div>
    </SectionCard>
  );
}

function TdsRulesSection({
  form,
  set,
}: {
  form: Partial<FinancialPolicy>;
  set: (k: any, v: any) => void;
}) {
  const canManage = usePermission('settings.manage');
  const rules: TdsRule[] = form.tdsRules ?? [];

  const addRule = () => {
    const newRule: TdsRule = {
      id: crypto.randomUUID(),
      label: '',
      rate: 0,
      description: null,
      isActive: true,
    };
    set('tdsRules', [...rules, newRule]);
  };

  const updateRule = (id: string, key: keyof TdsRule, value: any) => {
    set('tdsRules', rules.map(r => r.id === id ? { ...r, [key]: value } : r));
  };

  const removeRule = (id: string) => {
    set('tdsRules', rules.filter(r => r.id !== id));
  };

  return (
    <SectionCard>
      <SectionHeader
        title="Additional TDS Rules"
        subtitle="Optional category-specific TDS rates — supplements the default rate above"
      />

      {/* Column headers */}
      <div className="grid grid-cols-[1fr_90px_1fr_80px_44px] gap-3 px-6 py-2.5 bg-slate-50 border-b border-slate-200">
        {['Label / Payment Type', 'Rate (%)', 'Notes', 'Active', ''].map(h => (
          <span key={h} className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            {h}
          </span>
        ))}
      </div>

      {rules.length === 0 ? (
        <div className="flex flex-col items-center py-10 bg-white gap-2">
          <p className="text-sm text-slate-400">No additional TDS rules configured</p>
          {canManage && (
            <button
              onClick={addRule}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 px-3 py-1.5 rounded border border-slate-200 hover:bg-slate-50 transition-colors mt-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add first rule
            </button>
          )}
        </div>
      ) : (
        <div>
          {rules.map((rule, i) => (
            <div
              key={rule.id}
              className={cn(
                'grid grid-cols-[1fr_90px_1fr_80px_44px] gap-3 items-center px-6 py-3 bg-white',
                i < rules.length - 1 && 'border-b border-slate-100',
              )}
            >
              {/* Label */}
              <Input
                value={rule.label}
                onChange={e => updateRule(rule.id, 'label', e.target.value)}
                placeholder="e.g. Contractor payments"
                disabled={!canManage}
                className="h-8 text-sm bg-slate-50 border-slate-200 disabled:opacity-60"
              />

              {/* Rate */}
              <div className="relative">
                <Input
                  type="number"
                  value={rule.rate === 0 ? '' : rule.rate}
                  onChange={e => updateRule(rule.id, 'rate', e.target.value === '' ? 0 : Number(e.target.value))}
                  placeholder="0"
                  min={0}
                  max={100}
                  step="0.01"
                  disabled={!canManage}
                  className="h-8 text-sm font-mono bg-slate-50 border-slate-200 pr-6 disabled:opacity-60"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">%</span>
              </div>

              {/* Notes / description */}
              <Input
                value={rule.description ?? ''}
                onChange={e => updateRule(rule.id, 'description', e.target.value || null)}
                placeholder="Optional note"
                disabled={!canManage}
                className="h-8 text-sm bg-slate-50 border-slate-200 disabled:opacity-60"
              />

              {/* Active toggle */}
              <div className="flex items-center">
                <Switch
                  checked={rule.isActive}
                  onCheckedChange={v => updateRule(rule.id, 'isActive', v)}
                  disabled={!canManage}
                  className="data-[state=checked]:bg-[#1e3a5f]"
                />
              </div>

              {/* Delete */}
              {canManage ? (
                <button
                  onClick={() => removeRule(rule.id)}
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}

          {canManage && (
            <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/60">
              <button
                onClick={addRule}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1.5 rounded hover:bg-slate-100 transition-colors uppercase tracking-wider"
              >
                <Plus className="w-3.5 h-3.5" /> Add Rule
              </button>
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function FinancialPolicyPage() {
  const { data, isLoading } = useFinancialPolicy();
  const updatePolicy = useUpdateFinancialPolicy();

  // FIX Bug 3: derive permission once at the top level
  const canManage = usePermission("settings.manage");

  const [form, setForm] = useState<Partial<FinancialPolicy>>({});
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    if (data) {
      setForm(data);
      setIsDirty(false);
    }
  }, [data]);

  // FIX Bug 3: set() is a no-op for view-only users.
  // TaxSection, NumberingSection, CommissionSection call set() freely —
  // if the user lacks settings.manage, nothing mutates, isDirty stays false,
  // and the floating save bar never appears. No readOnly props needed anywhere.
  const set = useCallback(
    <K extends keyof FinancialPolicy>(key: K, value: FinancialPolicy[K]) => {
      if (!canManage) return; // ← single gate for all form sections
      setForm((prev) => ({ ...prev, [key]: value }));
      setIsDirty(true);
    },
    [canManage],
  );

  const handleSave = async () => {
    if (!canManage) return; // ← double protection
    try {
      await updatePolicy.mutateAsync(form);
      setIsDirty(false);
      toast.success("Financial policy saved");
    } catch {
      toast.error("Failed to save policy");
    }
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );

  return (
    <Can
      permissions={["settings.view", "financialPolicy.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view financial policy" />
        </div>
      }
    >
      <div className="min-h-screen bg-[#eef0f3]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Financial Policy
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Section 2.5 · TDS, VAT, numbering, cost centres
              </p>
            </div>
            <Can permissions={["settings.manage", "financialPolicy.manage"]}>
              <Button
                onClick={handleSave}
                disabled={updatePolicy.isPending || !isDirty}
                className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold px-5 h-10 flex items-center gap-2 disabled:opacity-40"
              >
                {updatePolicy.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Saving…
                  </>
                ) : (
                  <>
                    Save All <ChevronDown className="w-4 h-4" />
                  </>
                )}
              </Button>
            </Can>
          </div>

          <div className="flex items-start gap-3 bg-[#eef3fb] border border-[#c3d5f0] rounded-lg px-4 py-3 mb-6">
            <div className="w-5 h-5 mt-0.5 rounded-full border-2 border-[#5a87d0] flex items-center justify-center shrink-0">
              <X className="w-3 h-3 text-[#5a87d0]" />
            </div>
            <p className="text-sm text-[#2d5fa0]">
              Changes to financial policy affect TDS computation, invoice
              generation, and commission calculations system-wide.
            </p>
          </div>

          <div className="space-y-5">
            <TaxSection form={form} set={set} />
            <TdsRulesSection form={form} set={set} />
            <NumberingSection form={form} set={set} />
            <ExpenseCategoriesSection />
            <CostCentreSection />
            <CommissionSection form={form} set={set} />
          </div>

          {/* Floating bar — only appears when isDirty, which can only be true if canManage */}
          {isDirty && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-[#1e3a5f] text-white px-6 py-3 rounded-xl shadow-2xl z-50">
              <span className="text-sm font-medium opacity-75">
                Unsaved changes
              </span>
              <div className="w-px h-4 bg-white/20" />
              {/* canManage is always true here since isDirty can't be set without it,
                  but keeping Can for explicit intent and future-proofing */}
              <Can permissions={["settings.manage", "financialPolicy.manage"]}>
                <button
                  onClick={() => {
                    setForm(data ?? {});
                    setIsDirty(false);
                  }}
                  className="text-sm font-medium opacity-60 hover:opacity-100 transition-opacity"
                >
                  Discard
                </button>
              </Can>
              <Can permissions={["settings.manage", "financialPolicy.manage"]}>
                <Button
                  onClick={handleSave}
                  disabled={updatePolicy.isPending}
                  className="h-8 px-5 bg-white text-[#1e3a5f] hover:bg-slate-100 text-sm font-bold rounded-lg"
                >
                  {updatePolicy.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    "Save"
                  )}
                </Button>
              </Can>
            </div>
          )}
        </div>
      </div>
    </Can>
  );
}
