"use client";

import React, { useState, useCallback, useRef } from "react";
import { toast } from "sonner";
import {
  Loader2, X, ChevronRight, Upload, FileSpreadsheet,
  CheckCircle2, AlertCircle, Info, PlaneTakeoff,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Can } from "@/components/can";
import { usePermission } from "@/hooks/use-permission";

import type { AirportSector, ImportResult } from "@/lib/api/inventory";
import {
  useAirportSectors,
  useCreateAirportSector,
  useUpdateAirportSector,
  useDeleteAirportSector,
  useImportAirportSectors,
} from "@/lib/api/inventory";
import { serviceApi, serviceInventoryApi } from "@/lib/api/serviceApi";

// ── Shared helpers ────────────────────────────────────────────────────────────

async function getActiveVatRate(): Promise<number> {
  try {
    const { apiClient } = await import("@/lib/api/client");
    const fp = await apiClient.get('/settings/financial-policy').then(r => r.data).catch(() => null);
    if (fp?.vatRate) return Number(fp.vatRate);
    return 13; // safe fallback
  } catch {
    return 13;
  }
}

async function triggerSectorRecalculate(sector: {
  id:                string;
  baseFareRate:      number;
  fuelSurchargeRate: number;
  airportRate:       number;
}): Promise<void> {
  try {
    const [vatRate, usdRate] = await Promise.all([
      getActiveVatRate(),
      serviceInventoryApi.getUSDRate().catch(() => null),
    ]);

    const result = await serviceApi.recalculateBySector(sector.id, {
      baseFareRate:      Number(sector.baseFareRate),
      fuelSurchargeRate: Number(sector.fuelSurchargeRate),
      airportRate:       Number(sector.airportRate),
      vatRate,
      usdRate,
    });

    if (result.updated > 0) {
      toast.success(`${result.updated} airline service(s) repriced.`);
    }
  } catch (err) {
    console.error("[triggerSectorRecalculate]", err);
    toast.warning("Sector saved, but airline price recalculation failed.");
  }
}

async function triggerAllAirlineRecalculate(): Promise<void> {
  try {
    const [vatRate, usdRate] = await Promise.all([
      getActiveVatRate(),
      serviceInventoryApi.getUSDRate().catch(() => null),
    ]);
    const result = await serviceApi.recalculateAllAirline({ vatRate, usdRate });
    if (result.updated > 0) {
      toast.success(`${result.updated} airline service(s) repriced.`);
    }
  } catch (err) {
    console.error("[triggerAllAirlineRecalculate]", err);
    toast.warning("Import saved, but airline price recalculation failed.");
  }
}

// ── Rate badge ────────────────────────────────────────────────────────────────

function RateBadge({ value, label }: { value: number; label: string }) {
  return (
    <span className="inline-flex flex-col items-end">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 leading-none mb-0.5">
        {label}
      </span>
      <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-50 border border-sky-200 text-sky-700 tabular-nums">
        {Number(value).toFixed(2)}
      </span>
    </span>
  );
}

// ── Import Result Banner ──────────────────────────────────────────────────────

function ImportResultBanner({ result, onDismiss }: { result: ImportResult; onDismiss: () => void }) {
  const hasErrors   = result.errors.length > 0;
  const [show, set] = useState(false);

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
                onClick={() => set(v => !v)}
                className="text-amber-600 underline underline-offset-2 font-medium"
              >
                {result.errors.length} error{result.errors.length > 1 ? "s" : ""} — {show ? "hide" : "show"}
              </button>
            )}
          </div>
          {show && hasErrors && (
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
        // Import affects multiple sectors — use broad recalculate
        await triggerAllAirlineRecalculate();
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
        <p className="text-[11px] text-sky-600 mt-1 opacity-75">
          Column matching is case-insensitive. Extra columns are ignored.
        </p>
      </div>
    </div>
  );
}

// ── Inline Edit Row ───────────────────────────────────────────────────────────

interface SaveValues {
  sectorName:        string;
  baseFareRate:      number;
  fuelSurchargeRate: number;
  airportRate:       number;
}

function InlineEditRow({
  item, onSave, onDelete, canManage,
}: {
  item:      AirportSector;
  onSave:    (id: string, values: SaveValues) => Promise<void>;
  onDelete:  (id: string) => Promise<void>;
  canManage: boolean;
}) {
  const [editing,           setEditing]           = useState(false);
  const [sectorName,        setSectorName]        = useState(item.sectorName);
  const [baseFareRate,      setBaseFareRate]      = useState(String(item.baseFareRate));
  const [fuelSurchargeRate, setFuelSurchargeRate] = useState(String(item.fuelSurchargeRate));
  const [airportRate,       setAirportRate]       = useState(String(item.airportRate));
  const [saving,            setSaving]            = useState(false);

  const handleSave = async () => {
    const base    = parseFloat(baseFareRate);
    const fuel    = parseFloat(fuelSurchargeRate);
    const airport = parseFloat(airportRate);
    if (!sectorName.trim() || isNaN(base) || isNaN(fuel) || isNaN(airport)) {
      toast.error("Please fill in all fields correctly.");
      return;
    }
    setSaving(true);
    try {
      await onSave(item.id, {
        sectorName: sectorName.trim(),
        baseFareRate:      base,
        fuelSurchargeRate: fuel,
        airportRate:       airport,
      });
      setEditing(false);
      // Recalculate only services using this sector, with the new rates
      await triggerSectorRecalculate({
        id:                item.id,
        baseFareRate:      base,
        fuelSurchargeRate: fuel,
        airportRate:       airport,
      });
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setSectorName(item.sectorName);
    setBaseFareRate(String(item.baseFareRate));
    setFuelSurchargeRate(String(item.fuelSurchargeRate));
    setAirportRate(String(item.airportRate));
    setEditing(false);
  };

  const numericInput = (
    value: string,
    onChange: (v: string) => void,
    placeholder: string,
    width = "w-28",
  ) => (
    <Input
      type="text"
      inputMode="decimal"
      value={value}
      onChange={e => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
      placeholder={placeholder}
      className={`${width} h-8 text-sm border-slate-200 bg-white tabular-nums shrink-0`}
      onKeyDown={e => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") handleCancel(); }}
    />
  );

  if (editing) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 bg-[#f8faff] border-b border-slate-100 flex-wrap">
        <Input
          value={sectorName}
          onChange={e => setSectorName(e.target.value)}
          placeholder="Sector name"
          className="flex-1 min-w-32 h-8 text-sm border-slate-200 bg-white"
          autoFocus
          onKeyDown={e => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") handleCancel(); }}
        />
        {numericInput(baseFareRate,      setBaseFareRate,      "Base fare")}
        {numericInput(fuelSurchargeRate, setFuelSurchargeRate, "Fuel rate")}
        {numericInput(airportRate,       setAirportRate,       "Airport rate")}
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
      <span className="flex-1 text-sm text-slate-700 truncate">{item.sectorName}</span>
      <div className="flex items-center gap-4 shrink-0">
        <RateBadge value={item.baseFareRate}      label="Base Fare" />
        <RateBadge value={item.fuelSurchargeRate} label="Fuel" />
        <RateBadge value={item.airportRate}       label="Airport" />
      </div>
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

// ─────────────────────────────────────────────────────────────────────────────
// ── Airport Sector Tab ────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────

export function AirportSectorTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useAirportSectors();
  const create    = useCreateAirportSector();
  const update    = useUpdateAirportSector();
  const remove    = useDeleteAirportSector();
  const importMut = useImportAirportSectors();

  const [newSector,   setNewSector]   = useState("");
  const [newBaseFare, setNewBaseFare] = useState("");
  const [newFuel,     setNewFuel]     = useState("");
  const [newAirport,  setNewAirport]  = useState("");
  const [pending,     setPending]     = useState(false);
  const [search,      setSearch]      = useState("");

  const filtered = items.filter(i =>
    i.sectorName.toLowerCase().includes(search.toLowerCase()),
  );

  const handleAdd = async () => {
    const base    = parseFloat(newBaseFare);
    const fuel    = parseFloat(newFuel);
    const airport = parseFloat(newAirport);
    if (!canManage || !newSector.trim() || isNaN(base) || isNaN(fuel) || isNaN(airport)) return;
    setPending(true);
    try {
      const created = await create.mutateAsync({
        sectorName:        newSector.trim(),
        baseFareRate:      base,
        fuelSurchargeRate: fuel,
        airportRate:       airport,
      });
      setNewSector(""); setNewBaseFare(""); setNewFuel(""); setNewAirport("");
      toast.success("Airport sector added");
      // New sector can't be referenced by any service yet — no recalc needed,
      // but we fire it anyway in case someone just re-added a deleted sector.
      await triggerSectorRecalculate({
        id:                created.id,
        baseFareRate:      created.baseFareRate,
        fuelSurchargeRate: created.fuelSurchargeRate,
        airportRate:       created.airportRate,
      });
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-5">
        Define per-sector base fare, fuel surcharge, and airport rates. These are applied
        automatically when building itineraries that include air segments.
      </p>

      {/* <ColumnHintBox columns={[
        { label: "Sector Name",         values: ["Sector Name", "Sector"] },
        { label: "Base Fare Rate",      values: ["Base Fare Rate", "Base Fare", "Fare"] },
        { label: "Fuel Surcharge Rate", values: ["Fuel Surcharge Rate", "Fuel Surcharge", "Fuel Rate"] },
        { label: "Airport Rate",        values: ["Airport Rate", "Airport", "Airport Charge"] },
      ]} /> */}

      {/* Uncomment to enable import:
      <ImportZone
        label="Import from Excel / CSV"
        hint="Drag & drop or click to browse. Matching sectors are updated; new ones are created. Airline prices recalculate automatically."
        onImport={file => importMut.mutateAsync(file)}
        canManage={canManage}
      /> */}

      <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 flex-1">
            <PlaneTakeoff className="w-3.5 h-3.5" />Airport Sectors
          </span>
          <span className="text-xs font-medium text-slate-400 tabular-nums">
            {items.length} {items.length === 1 ? "sector" : "sectors"}
          </span>
        </div>

        {/* Add row */}
        <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200 flex-wrap">
          <Input
            placeholder="Sector (e.g. KTM–DEL)"
            value={newSector}
            onChange={e => setNewSector(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleAdd()}
            className="flex-1 min-w-32 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white"
          />
          <Input
            type="text"
            inputMode="decimal"
            placeholder="Base fare rate"
            value={newBaseFare}
            onChange={e => setNewBaseFare(e.target.value.replace(/[^0-9.]/g, ""))}
            onKeyDown={e => e.key === "Enter" && handleAdd()}
            className="w-32 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white tabular-nums shrink-0"
          />
          <Input
            type="text"
            inputMode="decimal"
            placeholder="Fuel surcharge rate"
            value={newFuel}
            onChange={e => setNewFuel(e.target.value.replace(/[^0-9.]/g, ""))}
            onKeyDown={e => e.key === "Enter" && handleAdd()}
            className="w-36 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white tabular-nums shrink-0"
          />
          <Input
            type="text"
            inputMode="decimal"
            placeholder="Airport rate"
            value={newAirport}
            onChange={e => setNewAirport(e.target.value.replace(/[^0-9.]/g, ""))}
            onKeyDown={e => e.key === "Enter" && handleAdd()}
            className="w-28 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white tabular-nums shrink-0"
          />
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={pending || !newSector.trim() || newBaseFare === "" || newFuel === "" || newAirport === ""}
              className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
            >
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>

        {/* Search */}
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

        {/* Column headers */}
        {items.length > 0 && (
          <div className="flex items-center gap-3 px-4 pt-2 pb-1 bg-white border-b border-slate-100">
            <span className="flex-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Sector Name
            </span>
            <span className="w-24 text-[10px] font-semibold uppercase tracking-widest text-slate-400 text-right">
              Base Fare
            </span>
            <span className="w-20 text-[10px] font-semibold uppercase tracking-widest text-slate-400 text-right">
              Fuel Rate
            </span>
            <span className="w-24 text-[10px] font-semibold uppercase tracking-widest text-slate-400 text-right">
              Airport Rate
            </span>
            <span className="w-20" />
          </div>
        )}

        {/* Body */}
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center py-12 bg-white gap-2">
            <PlaneTakeoff className="w-12 h-12 text-slate-300" />
            <p className="text-sm text-slate-400">
              {search ? "No sectors match your search." : "No airport sectors defined yet."}
            </p>
          </div>
        ) : (
          <div className="bg-white">
            {filtered.map(item => (
              <InlineEditRow
                key={item.id}
                item={item}
                canManage={canManage}
                onSave={async (id, values) => {
                  await update.mutateAsync({ id, ...values });
                  toast.success("Updated");
                  await triggerSectorRecalculate({
                    id,
                    baseFareRate:      values.baseFareRate,
                    fuelSurchargeRate: values.fuelSurchargeRate,
                    airportRate:       values.airportRate,
                  });
                }}
                onDelete={async (id) => {
                  // Capture rates before deletion so we can zero out snapshots
                  const deletedItem = items.find(i => i.id === id);
                  await remove.mutateAsync(id);
                  toast.success("Deleted");
                  if (deletedItem) {
                    // Push zeroed rates so services show visibly broken prices
                    // rather than silently stale ones
                    await triggerSectorRecalculate({
                      id,
                      baseFareRate:      0,
                      fuelSurchargeRate: 0,
                      airportRate:       0,
                    });
                  }
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}