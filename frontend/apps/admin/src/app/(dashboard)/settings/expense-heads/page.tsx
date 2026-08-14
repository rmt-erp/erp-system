"use client";

import { useState, useEffect } from "react";
import { Loader2, X, Pencil, Trash2, Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useExpenseHeads,
  useCreateExpenseHead,
  useUpdateExpenseHead,
  useDeleteExpenseHead,
} from "@/hooks/use-expense-heads";
import {
  ExpenseHead,
  ExpenseCategory,
  ExpenseUnit,
  CreateExpenseHeadDto,
} from "@/lib/api/expense-heads";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

// ── Constants ─────────────────────────────────────────────────────────────────

const CATEGORIES: ExpenseCategory[] = [
  "A—Trip Expenses",
  "B—Permits",
  "C—Special Permits",
  "D—Miscellaneous",
];

const UNITS: { value: ExpenseUnit; label: string }[] = [
  { value: "per_day", label: "Per day" },
  { value: "per_night", label: "Per night" },
  { value: "per_meal", label: "Per meal" },
  { value: "per_pax", label: "Per pax" },
  { value: "per_flight", label: "Per flight" },
  { value: "per_trip", label: "Per trip" },
  { value: "lump_sum", label: "Lump sum" },
];

const UNIT_LABEL: Record<ExpenseUnit, string> = Object.fromEntries(
  UNITS.map((u) => [u.value, u.label]),
) as Record<ExpenseUnit, string>;

// ── Blank form ────────────────────────────────────────────────────────────────

const BLANK: CreateExpenseHeadDto = {
  name: "",
  category: "A—Trip Expenses",
  unit: "per_day",
  tdsApplicable: false,
  tdsRate: null,
  isActive: true,
  notes: null,
};

// ── Form dialog ───────────────────────────────────────────────────────────────

function ExpenseHeadDialog({
  open,
  onClose,
  initial,
  onSubmit,
  isPending,
}: {
  open: boolean;
  onClose: () => void;
  initial: CreateExpenseHeadDto;
  onSubmit: (dto: CreateExpenseHeadDto) => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState<CreateExpenseHeadDto>(initial);
  const set = <K extends keyof CreateExpenseHeadDto>(
    k: K,
    v: CreateExpenseHeadDto[K],
  ) => setForm((prev) => ({ ...prev, [k]: v }));

  // ✅ Re-populate form whenever `initial` changes (e.g. different item selected for edit)
  useEffect(() => {
    if (open) setForm(initial);
  }, [open, initial]);

  const handleOpenChange = (o: boolean) => {
    if (!o) onClose();
  };

  const valid = form.name.trim().length > 0;

  return (
    <Can permissions={["settings.manage", "expenseHeads.manage"]}>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-slate-800 uppercase tracking-wider">
              {initial.name ? "Edit Expense Head" : "New Expense Head"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {/* Name */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Expense Head Name
              </p>
              <Input
                placeholder="e.g. Guide Daily Rate (USD)"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                className="h-9 text-sm bg-slate-50 border-slate-200"
              />
            </div>

            {/* Category + Unit */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                  Category
                </p>
                <Select
                  value={form.category}
                  onValueChange={(v) => set("category", v as ExpenseCategory)}
                >
                  <SelectTrigger className="h-9 text-sm bg-slate-50 border-slate-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                  Unit
                </p>
                <Select
                  value={form.unit}
                  onValueChange={(v) => set("unit", v as ExpenseUnit)}
                >
                  <SelectTrigger className="h-9 text-sm bg-slate-50 border-slate-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNITS.map((u) => (
                      <SelectItem key={u.value} value={u.value}>
                        {u.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* TDS */}
            <div className="flex items-start gap-4">
              <div className="flex items-center gap-3 pt-0.5">
                <Switch
                  checked={!!form.tdsApplicable}
                  onCheckedChange={(v) => {
                    set("tdsApplicable", v);
                    if (!v) set("tdsRate", null);
                    else set("tdsRate", 15);
                  }}
                  className="data-[state=checked]:bg-[#1e3a5f]"
                />
                <p className="text-sm text-slate-700 font-medium">
                  TDS Applicable
                </p>
              </div>
              {form.tdsApplicable && (
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    Rate (%)
                  </p>
                  <Input
                    type="number"
                    value={form.tdsRate ?? ""}
                    onChange={(e) =>
                      set(
                        "tdsRate",
                        e.target.value === "" ? null : Number(e.target.value),
                      )
                    }
                    className="w-20 h-9 text-sm bg-slate-50 border-slate-200 font-mono"
                    min={0}
                    max={100}
                    step={0.5}
                  />
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Notes{" "}
                <span className="normal-case font-normal text-slate-400">
                  (optional)
                </span>
              </p>
              <Input
                placeholder="Any additional notes…"
                value={form.notes ?? ""}
                onChange={(e) => set("notes", e.target.value || null)}
                className="h-9 text-sm bg-slate-50 border-slate-200"
              />
            </div>

            {/* Active toggle */}
            <div className="flex items-center gap-3 pt-1">
              <Switch
                checked={!!form.isActive}
                onCheckedChange={(v) => set("isActive", v)}
                className="data-[state=checked]:bg-[#1e3a5f]"
              />
              <p className="text-sm text-slate-700 font-medium">Active</p>
            </div>
          </div>

          <DialogFooter>
            <Can permissions={["settings.manage", "expenseHeads.manage"]}>
              <Button
                variant="outline"
                onClick={onClose}
                className="border-slate-200"
              >
                Cancel
              </Button>

              <Button
                onClick={() => onSubmit(form)}
                disabled={!valid || isPending}
                className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white"
              >
                {isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : null}
                {initial.name ? "Save Changes" : "Create"}
              </Button>
            </Can>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}

// ── Delete confirm ────────────────────────────────────────────────────────────

function DeleteDialog({
  item,
  onClose,
  onConfirm,
  isPending,
}: {
  item: ExpenseHead | null;
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
}) {
  return (
    <Can permissions={["settings.manage", "expenseHeads.manage"]}>
      <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-slate-800 uppercase tracking-wider">
              Delete Expense Head
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-500">
            Permanently delete{" "}
            <span className="font-semibold text-slate-700">"{item?.name}"</span>
            ? This cannot be undone.
          </p>
          <DialogFooter>
            <Can permissions={["settings.manage", "expenseHeads.manage"]}>
              <Button
                variant="outline"
                onClick={onClose}
                className="border-slate-200"
              >
                Cancel
              </Button>

              <Button
                variant="destructive"
                onClick={onConfirm}
                disabled={isPending}
              >
                {isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : null}
                Delete
              </Button>
            </Can>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}

// ── TDS badge ─────────────────────────────────────────────────────────────────

function TdsBadge({
  applicable,
  rate,
}: {
  applicable: boolean;
  rate: number | null;
}) {
  if (!applicable) {
    return <span className="text-sm text-slate-400">No</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
      Yes — {rate ?? 15}%
    </span>
  );
}

// ── Category badge ────────────────────────────────────────────────────────────

function CategoryBadge({ category }: { category: ExpenseCategory }) {
  return (
    <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
      {category}
    </span>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function ExpenseHeadsPage() {
  const { data: items = [], isLoading } = useExpenseHeads();
  const create = useCreateExpenseHead();
  const update = useUpdateExpenseHead();
  const destroy = useDeleteExpenseHead();

  const [createOpen, setCreateOpen] = useState(false);
  const [editItem, setEditItem] = useState<ExpenseHead | null>(null);
  const [deleteItem, setDeleteItem] = useState<ExpenseHead | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "all">(
    "all",
  );

  const filtered =
    categoryFilter === "all"
      ? items
      : items.filter((i) => i.category === categoryFilter);

  // Group by category for display
  const grouped = CATEGORIES.reduce<Record<string, ExpenseHead[]>>(
    (acc, cat) => {
      const rows = filtered.filter((i) => i.category === cat);
      if (rows.length) acc[cat] = rows;
      return acc;
    },
    {},
  );

  return (
    <Can
      permissions={["settings.view", "expenseHeads.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view expense heads" />
        </div>
      }
    >
      <div className="min-h-screen bg-[#eef0f3]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
          {/* Header */}
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Expense Heads
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Master list of expense categories, units and TDS rules
              </p>
            </div>
            <Can permissions={["settings.manage", "expenseHeads.manage"]}>
              <Button
                onClick={() => setCreateOpen(true)}
                className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold h-10 px-5 flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Add Expense Head
              </Button>
            </Can>
          </div>

          {/* Info banner */}
          <div className="flex items-start gap-3 bg-[#eef3fb] border border-[#c3d5f0] rounded-lg px-4 py-3 mb-6">
            <div className="w-5 h-5 mt-0.5 rounded-full border-2 border-[#5a87d0] flex items-center justify-center shrink-0">
              <X className="w-3 h-3 text-[#5a87d0]" />
            </div>
            <p className="text-sm text-[#2d5fa0]">
              These expense heads are referenced in M3 (Bookings) and M4
              (Finance) for budget building and cost tracking.
            </p>
          </div>

          {/* Category filter tabs */}
          <div
            className="flex gap-2 mb-5 overflow-x-auto pb-1"
            style={{ scrollbarWidth: "none" }}
          >
            {(["all", ...CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap border transition-colors shrink-0",
                  categoryFilter === cat
                    ? "bg-[#1e3a5f] text-white border-[#1e3a5f]"
                    : "bg-white text-slate-600 border-slate-200 hover:border-slate-400",
                )}
              >
                {cat === "all" ? "All" : cat}
              </button>
            ))}
          </div>

          {/* Table card */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {/* Column headers */}
            <div className="grid grid-cols-[1fr_220px_120px_130px_80px] gap-4 px-6 py-3 bg-slate-50 border-b border-slate-200">
              {["Expense Head", "Category", "Unit", "TDS?", ""].map((h) => (
                <span
                  key={h}
                  className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
                >
                  {h}
                </span>
              ))}
            </div>

            {isLoading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center py-16 gap-2">
                <p className="text-sm text-slate-400">
                  No expense heads yet — add one to get started.
                </p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center py-16 gap-2">
                <p className="text-sm text-slate-400">
                  No expense heads in this category.
                </p>
              </div>
            ) : (
              Object.entries(grouped).map(([cat, rows]) => (
                <div key={cat}>
                  {/* Category group header */}
                  {categoryFilter === "all" && (
                    <div className="px-6 py-2 bg-slate-50/70 border-b border-slate-100">
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        {cat}
                      </span>
                    </div>
                  )}
                  {rows.map((item, i) => (
                    <div
                      key={item.id}
                      className={cn(
                        "grid grid-cols-[1fr_220px_120px_130px_80px] gap-4 items-center px-6 py-3.5 hover:bg-slate-50/60 transition-colors group",
                        i < rows.length - 1 && "border-b border-slate-100",
                        !item.isActive && "opacity-50",
                      )}
                    >
                      <div className="min-w-0">
                        <span className="text-sm text-slate-800 font-medium">
                          {item.name}
                        </span>
                        {!item.isActive && (
                          <span className="ml-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                            Inactive
                          </span>
                        )}
                        {item.notes && (
                          <p className="text-xs text-slate-400 mt-0.5 truncate">
                            {item.notes}
                          </p>
                        )}
                      </div>

                      <CategoryBadge category={item.category} />

                      <span className="text-sm text-slate-600">
                        {UNIT_LABEL[item.unit]}
                      </span>

                      <TdsBadge
                        applicable={item.tdsApplicable}
                        rate={item.tdsRate}
                      />

                      {/* Actions */}
                      <Can
                        permissions={["settings.manage", "expenseHeads.manage"]}
                      >
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity justify-end">
                          <button
                            onClick={() => setEditItem(item)}
                            className="p-1.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteItem(item)}
                            className="p-1.5 rounded text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </Can>
                    </div>
                  ))}
                </div>
              ))
            )}

            {/* Footer count */}
            {!isLoading && items.length > 0 && (
              <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/60">
                <span className="text-xs text-slate-400">
                  {filtered.length} expense head
                  {filtered.length !== 1 ? "s" : ""}
                  {categoryFilter !== "all"
                    ? ` in ${categoryFilter}`
                    : " total"}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Create dialog */}
        <ExpenseHeadDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          initial={BLANK}
          onSubmit={async (dto) => {
            await create.mutateAsync(dto);
            setCreateOpen(false);
          }}
          isPending={create.isPending}
        />

        {/* Edit dialog */}
        <ExpenseHeadDialog
          open={!!editItem}
          onClose={() => setEditItem(null)}
          initial={
            editItem
              ? {
                  name: editItem.name,
                  category: editItem.category,
                  unit: editItem.unit,
                  tdsApplicable: editItem.tdsApplicable,
                  tdsRate: editItem.tdsRate,
                  isActive: editItem.isActive,
                  notes: editItem.notes,
                }
              : BLANK
          }
          onSubmit={async (dto) => {
            if (!editItem) return;
            await update.mutateAsync({ id: editItem.id, dto });
            setEditItem(null);
          }}
          isPending={update.isPending}
        />

        {/* Delete dialog */}
        <DeleteDialog
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onConfirm={async () => {
            if (!deleteItem) return;
            await destroy.mutateAsync(deleteItem.id);
            setDeleteItem(null);
          }}
          isPending={destroy.isPending}
        />
      </div>
    </Can>
  );
}