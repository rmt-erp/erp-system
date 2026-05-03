"use client";

import React, { useState, useCallback, useRef } from "react";
import { toast } from "sonner";
import {
  Loader2, X, ChevronRight, Upload, FileSpreadsheet,
  CheckCircle2, AlertCircle, Info,
  Plane,
  Fuel,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Can } from "@/components/can";
import { usePermission } from "@/hooks/use-permission";

import type { AirportTax, FuelSurcharge, ImportResult } from "@/lib/api/inventory";
import {
  useAirportTaxes, useCreateAirportTax, useUpdateAirportTax, useDeleteAirportTax,
  useImportAirportTaxes,
  useFuelSurcharges, useCreateFuelSurcharge, useUpdateFuelSurcharge,
  useDeleteFuelSurcharge, useImportFuelSurcharges,
} from "@/lib/api/inventory";
import { serviceApi } from "@/lib/api/serviceApi";

// ── Shared helpers ────────────────────────────────────────────────────────────

// Fetch the active VAT rate from fiscal year settings.
// Returns 0 if unavailable — recalculate will still run, just with 0% VAT.
async function getActiveVatRate(): Promise<number> {
  try {
    const { apiClient } = await import("@/lib/api/client");
    const fyRes = await apiClient.get<any[]>("/settings/fiscal-years");
    const fiscalYears = Array.isArray(fyRes.data) ? fyRes.data : [];
    const activeFY =
      fiscalYears.find((fy: any) => fy.isActive && !fy.isClosed) ??
      fiscalYears.find((fy: any) => !fy.isClosed);
    if (!activeFY) return 0;
    // vatRate may be stored directly on the fiscal year or on a nested policy object
    return Number(activeFY.vatRate ?? activeFY.financialPolicy?.vatRate ?? 0);
  } catch {
    return 0;
  }
}

// After any airport-tax or fuel-surcharge change, recalculate every airline
// service group. Fires-and-forgets a toast on completion.
async function triggerAirlineRecalculate(): Promise<void> {
  try {
    const vatRate = await getActiveVatRate();
    const result  = await serviceApi.recalculateAllAirline({ vatRate });
    if (result.updated > 0) {
      toast.success(`Airline prices recalculated — ${result.updated} service(s) updated.`);
    }
  } catch (err) {
    console.error("[triggerAirlineRecalculate]", err);
    // Non-blocking — inventory change still succeeded; just warn.
    toast.warning("Inventory saved, but airline price recalculation failed. Refresh and retry.");
  }
}

function PercentBadge({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-700 tabular-nums">
      {Number(value).toFixed(2)}%
    </span>
  );
}

// ── Import Result Banner ──────────────────────────────────────────────────────

function ImportResultBanner({ result, onDismiss }: { result: ImportResult; onDismiss: () => void }) {
  const hasErrors = result.errors.length > 0;
  const [showErrors, setShowErrors] = useState(false);

  return (
    <div className={cn(
      "rounded-xl border px-4 py-3 mb-4 relative",
      hasErrors ? "bg-amber-50 border-amber-200" : "bg-emerald-50 border-emerald-200",
    )}>
      <button
        onClick={onDismiss}
        className="absolute top-2.5 right-2.5 w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-slate-600"
      >
        <X className="w-3.5 h-3.5" />
      </button>
      <div className="flex items-start gap-2.5 pr-6">
        {hasErrors
          ? <AlertCircle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
          : <CheckCircle2 className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
        }
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-slate-800 mb-0.5">Import complete</p>
          <div className="flex items-center gap-3 flex-wrap text-xs">
            <span className="flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="w-3 h-3" />{result.created} created
            </span>
            <span className="flex items-center gap-1 text-sky-700">
              <Info className="w-3 h-3" />{result.updated} updated
            </span>
            {result.skipped > 0 && (
              <span className="flex items-center gap-1 text-slate-500">{result.skipped} skipped</span>
            )}
            {hasErrors && (
              <button
                onClick={() => setShowErrors(v => !v)}
                className="text-amber-600 underline underline-offset-2 font-medium"
              >
                {result.errors.length} error{result.errors.length > 1 ? "s" : ""} — {showErrors ? "hide" : "show"}
              </button>
            )}
          </div>
          {showErrors && hasErrors && (
            <ul className="mt-2 space-y-1 max-h-32 overflow-y-auto pr-1">
              {result.errors.map((e, i) => (
                <li key={i} className="text-xs text-amber-700 bg-amber-100 rounded px-2 py-1 font-mono">{e}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Import Zone ───────────────────────────────────────────────────────────────

function ImportZone({
  label, hint, onImport, canManage,
}: {
  label: string; hint: string; onImport: (file: File) => Promise<ImportResult>; canManage: boolean;
}) {
  const [dragging,  setDragging]  = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result,    setResult]    = useState<ImportResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    const allowed = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel", "text/csv", "application/csv",
    ];
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!allowed.includes(file.type) && !["xlsx", "xls", "csv"].includes(ext ?? "")) {
      toast.error("Please upload an Excel (.xlsx, .xls) or CSV file.");
      return;
    }
    setUploading(true);
    setResult(null);
    try {
      const res = await onImport(file);
      setResult(res);
      if (res.created === 0 && res.updated === 0) {
        toast.warning("No records were imported.");
      } else {
        toast.success(`Import done: ${res.created} created, ${res.updated} updated.`);
        // Recalculate airline prices after bulk import
        await triggerAirlineRecalculate();
      }
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }, [onImport]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!canManage) return;
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [canManage, handleFile]);

  return (
    <div className="mb-5">
      {result && <ImportResultBanner result={result} onDismiss={() => setResult(null)} />}
      <div
        onDragOver={e => { e.preventDefault(); if (canManage) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "border-2 border-dashed rounded-xl p-5 transition-all",
          dragging && canManage ? "border-[#1e3a5f] bg-[#eef3fb]" : "border-slate-300 bg-slate-50",
          !canManage && "opacity-60 pointer-events-none",
        )}
      >
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-sm">
            {uploading
              ? <Loader2 className="w-5 h-5 text-slate-400 animate-spin" />
              : <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
            }
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-700 mb-0.5">
              {uploading ? "Importing…" : label}
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">{hint}</p>
          </div>
          <label className={cn(
            "inline-flex items-center gap-1.5 px-4 h-9 rounded-lg text-xs font-semibold cursor-pointer transition-colors shrink-0",
            canManage && !uploading
              ? "bg-[#1e3a5f] hover:bg-[#162d4a] text-white"
              : "bg-slate-200 text-slate-400 pointer-events-none",
          )}>
            <Upload className="w-3.5 h-3.5" />
            {uploading ? "Uploading…" : "Choose file"}
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              disabled={!canManage || uploading}
              onChange={e => { const file = e.target.files?.[0]; if (file) handleFile(file); }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

// ── Inline Edit Row ───────────────────────────────────────────────────────────

interface InlineEditRowProps<T extends { id: string }> {
  item:        T;
  nameKey:     keyof T;
  markupKey:   keyof T;
  nameLabel:   string;
  markupLabel: string;
  onSave:      (id: string, values: { name: string; markup: number }) => Promise<void>;
  onDelete:    (id: string) => Promise<void>;
  canManage:   boolean;
}

function InlineEditRow<T extends { id: string }>({
  item, nameKey, markupKey, nameLabel, markupLabel, onSave, onDelete, canManage,
}: InlineEditRowProps<T>) {
  const [editing, setEditing] = useState(false);
  const [name,    setName]    = useState(String(item[nameKey] ?? ""));
  const [markup,  setMarkup]  = useState(String(item[markupKey] ?? "0"));
  const [saving,  setSaving]  = useState(false);

  const handleSave = async () => {
    const num = parseFloat(markup);
    if (!name.trim() || isNaN(num)) { toast.error("Please fill in all fields correctly."); return; }
    setSaving(true);
    try {
      await onSave(item.id, { name: name.trim(), markup: num });
      setEditing(false);
      // Recalculate airline prices after editing a surcharge / tax record
      await triggerAirlineRecalculate();
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setName(String(item[nameKey] ?? ""));
    setMarkup(String(item[markupKey] ?? "0"));
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 bg-[#f8faff] border-b border-slate-100">
        <Input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder={nameLabel}
          className="flex-1 h-8 text-sm border-slate-200 bg-white"
          autoFocus
          onKeyDown={e => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") handleCancel(); }}
        />
        <div className="relative w-28 shrink-0">
          <Input
            type="text"
            inputMode="decimal"
            value={markup}
            onChange={e => setMarkup(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder="0"
            className="h-8 text-sm border-slate-200 bg-white pr-7 tabular-nums"
            onKeyDown={e => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") handleCancel(); }}
          />
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">%</span>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="h-8 px-3 rounded-lg text-xs font-semibold bg-[#1e3a5f] hover:bg-[#162d4a] text-white transition-colors disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Save"}
        </button>
        <button
          onClick={handleCancel}
          className="h-8 px-3 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 transition-colors"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3 bg-white border-b border-slate-100 group hover:bg-slate-50/60 transition-colors">
      <span className="flex-1 text-sm text-slate-700 truncate">{String(item[nameKey])}</span>
      <PercentBadge value={Number(item[markupKey])} />
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
        <Can permissions={["settings.manage"]}>
          <button
            onClick={() => setEditing(true)}
            className="flex items-center gap-1 px-2.5 h-7 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
          >
            <ChevronRight className="w-3 h-3" /> Edit
          </button>
          <button
            onClick={() => onDelete(item.id).catch(() => toast.error("Failed to delete"))}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </Can>
      </div>
    </div>
  );
}

// ── Column hint box ───────────────────────────────────────────────────────────

function ColumnHintBox({ columns }: { columns: { label: string; values: string[] }[] }) {
  return (
    <div className="flex items-start gap-2.5 px-4 py-3 bg-sky-50 border border-sky-200 rounded-xl mb-5">
      <Info className="w-4 h-4 text-sky-500 mt-0.5 shrink-0" />
      <div>
        <p className="text-xs font-semibold text-sky-800 mb-1">Expected spreadsheet columns</p>
        <div className="flex flex-wrap gap-x-6 gap-y-0.5">
          {columns.map(col => (
            <p key={col.label} className="text-xs text-sky-700">
              <span className="font-medium">{col.label}:</span>{" "}
              <span className="opacity-75">{col.values.join(", ")}</span>
            </p>
          ))}
        </div>
        <p className="text-[11px] text-sky-600 mt-1 opacity-75">Column matching is case-insensitive. Extra columns are ignored.</p>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ── Airport Tax Tab ───────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────

export function AirportTaxTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useAirportTaxes();
  const create    = useCreateAirportTax();
  const update    = useUpdateAirportTax();
  const remove    = useDeleteAirportTax();
  const importMut = useImportAirportTaxes();

  const [newName,   setNewName]   = useState("");
  const [newMarkup, setNewMarkup] = useState("");
  const [pending,   setPending]   = useState(false);
  const [search,    setSearch]    = useState("");

  const filtered = items.filter(i => i.airportName.toLowerCase().includes(search.toLowerCase()));

  const handleAdd = async () => {
    const num = parseFloat(newMarkup);
    if (!canManage || !newName.trim() || isNaN(num)) return;
    setPending(true);
    try {
      await create.mutateAsync({ airportName: newName.trim(), taxMarkup: num });
      setNewName(""); setNewMarkup("");
      toast.success("Airport tax added");
      await triggerAirlineRecalculate();
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-5">
        Define tax markup percentages per airport. These are applied automatically
        when building itineraries that include air segments.
      </p>

      <ColumnHintBox columns={[
        { label: "Airport Name", values: ["Airport Name", "Airport"] },
        { label: "Tax Markup",   values: ["Tax", "Airport Tax", "Tax Markup", "Tax %"] },
      ]} />

      <ImportZone
        label="Import from Excel / CSV"
        hint="Drag & drop or click to browse. Matching airports are updated; new ones are created. Airline prices recalculate automatically."
        onImport={file => importMut.mutateAsync(file)}
        canManage={canManage}
      />

      <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 flex-1">
            <Plane className="w-3.5 h-3.5" />Airport Taxes
          </span>
          <span className="text-xs font-medium text-slate-400 tabular-nums">
            {items.length} {items.length === 1 ? "airport" : "airports"}
          </span>
        </div>

        {/* Add row */}
        <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
          <Input
            placeholder="Airport name (e.g. Tribhuvan International Airport)"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleAdd()}
            className="flex-1 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white"
          />
          <div className="relative w-36 shrink-0">
            <Input
              type="text"
              inputMode="decimal"
              placeholder="Tax %"
              value={newMarkup}
              onChange={e => setNewMarkup(e.target.value.replace(/[^0-9.]/g, ""))}
              onKeyDown={e => e.key === "Enter" && handleAdd()}
              className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white pr-7 tabular-nums"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">%</span>
          </div>
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={pending || !newName.trim() || newMarkup === ""}
              className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
            >
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>

        {items.length > 8 && (
          <div className="px-4 py-2.5 bg-white border-b border-slate-200">
            <Input
              placeholder="Search airports…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="h-8 text-sm border-slate-200 bg-slate-50 focus:bg-white"
            />
          </div>
        )}

        {items.length > 0 && (
          <div className="flex items-center gap-3 px-4 pt-2 pb-1 bg-white border-b border-slate-100">
            <span className="flex-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Airport Name</span>
            <span className="w-28 text-[10px] font-semibold uppercase tracking-widest text-slate-400 text-right">Tax Markup</span>
            <span className="w-20" />
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center py-12 bg-white gap-2">
            <Plane className="w-12 h-12 text-slate-300" />
            <p className="text-sm text-slate-400">
              {search ? "No airports match your search." : "No airport taxes defined yet."}
            </p>
          </div>
        ) : (
          <div className="bg-white">
            {filtered.map(item => (
              <InlineEditRow<AirportTax>
                key={item.id}
                item={item}
                nameKey="airportName"
                markupKey="taxMarkup"
                nameLabel="Airport name"
                markupLabel="Tax %"
                canManage={canManage}
                onSave={async (id, { name, markup }) => {
                  await update.mutateAsync({ id, airportName: name, taxMarkup: markup });
                  toast.success("Updated");
                }}
                onDelete={async (id) => {
                  await remove.mutateAsync(id);
                  toast.success("Deleted");
                  await triggerAirlineRecalculate();
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ── Fuel Surcharge Tab ────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────

export function FuelSurchargeTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useFuelSurcharges();
  const create    = useCreateFuelSurcharge();
  const update    = useUpdateFuelSurcharge();
  const remove    = useDeleteFuelSurcharge();
  const importMut = useImportFuelSurcharges();

  const [newSector, setNewSector] = useState("");
  const [newMarkup, setNewMarkup] = useState("");
  const [pending,   setPending]   = useState(false);
  const [search,    setSearch]    = useState("");

  const filtered = items.filter(i => i.sectorName.toLowerCase().includes(search.toLowerCase()));

  const handleAdd = async () => {
    const num = parseFloat(newMarkup);
    if (!canManage || !newSector.trim() || isNaN(num)) return;
    setPending(true);
    try {
      await create.mutateAsync({ sectorName: newSector.trim(), surchargeMarkup: num });
      setNewSector(""); setNewMarkup("");
      toast.success("Fuel surcharge added");
      await triggerAirlineRecalculate();
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-5">
        Define fuel surcharge markups per flight sector. Applied automatically to
        air products when pricing itineraries.
      </p>

      <ColumnHintBox columns={[
        { label: "Sector Name",      values: ["Sector", "Sector Name"] },
        { label: "Fuel Surcharge %", values: ["Fuel Surcharge", "Fuel Surcharge Price", "Fuel Surchage Price", "Surcharge", "Surcharge Markup"] },
      ]} />

      <ImportZone
        label="Import from Excel / CSV"
        hint="Drag & drop or click to browse. Matching sectors are updated; new ones are created. Airline prices recalculate automatically."
        onImport={file => importMut.mutateAsync(file)}
        canManage={canManage}
      />

      <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 flex-1">
            <Fuel className="w-3.5 h-3.5" />Fuel Surcharges
          </span>
          <span className="text-xs font-medium text-slate-400 tabular-nums">
            {items.length} {items.length === 1 ? "sector" : "sectors"}
          </span>
        </div>

        {/* Add row */}
        <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
          <Input
            placeholder="Sector (e.g. KTM–DEL, KTM–DOH)"
            value={newSector}
            onChange={e => setNewSector(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleAdd()}
            className="flex-1 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white"
          />
          <div className="relative w-36 shrink-0">
            <Input
              type="text"
              inputMode="decimal"
              placeholder="Surcharge %"
              value={newMarkup}
              onChange={e => setNewMarkup(e.target.value.replace(/[^0-9.]/g, ""))}
              onKeyDown={e => e.key === "Enter" && handleAdd()}
              className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white pr-7 tabular-nums"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">%</span>
          </div>
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={pending || !newSector.trim() || newMarkup === ""}
              className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
            >
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>

        {items.length > 8 && (
          <div className="px-4 py-2.5 bg-white border-b border-slate-200">
            <Input
              placeholder="Search sectors…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="h-8 text-sm border-slate-200 bg-slate-50 focus:bg-white"
            />
          </div>
        )}

        {items.length > 0 && (
          <div className="flex items-center gap-3 px-4 pt-2 pb-1 bg-white border-b border-slate-100">
            <span className="flex-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Sector Name</span>
            <span className="w-28 text-[10px] font-semibold uppercase tracking-widest text-slate-400 text-right">Surcharge</span>
            <span className="w-20" />
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center py-12 bg-white gap-2">
            <Fuel className="w-12 h-12 text-slate-300" />
            <p className="text-sm text-slate-400">
              {search ? "No sectors match your search." : "No fuel surcharges defined yet."}
            </p>
          </div>
        ) : (
          <div className="bg-white">
            {filtered.map(item => (
              <InlineEditRow<FuelSurcharge>
                key={item.id}
                item={item}
                nameKey="sectorName"
                markupKey="surchargeMarkup"
                nameLabel="Sector name"
                markupLabel="Surcharge %"
                canManage={canManage}
                onSave={async (id, { name, markup }) => {
                  await update.mutateAsync({ id, sectorName: name, surchargeMarkup: markup });
                  toast.success("Updated");
                }}
                onDelete={async (id) => {
                  await remove.mutateAsync(id);
                  toast.success("Deleted");
                  await triggerAirlineRecalculate();
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}