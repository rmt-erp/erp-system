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


interface SaveValues {
  sectorName:        string;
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
  const [saving,            setSaving]            = useState(false);

  const handleSave = async () => {
    if (!sectorName.trim()) {
      toast.error("Please fill in all fields correctly.");
      return;
    }
    setSaving(true);
    try {
      await onSave(item.id, {
        sectorName: sectorName.trim(),
      });
      setEditing(false);
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setSectorName(item.sectorName);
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
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
        <Can permissions={["inventory.lookups.airportSectors.manage", "settings.manage"]}>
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
  const canManageA = usePermission("inventory.lookups.airportSectors.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const { data: items = [], isLoading } = useAirportSectors();
  const create    = useCreateAirportSector();
  const update    = useUpdateAirportSector();
  const remove    = useDeleteAirportSector();

  const [newSector,   setNewSector]   = useState("");
  const [pending,     setPending]     = useState(false);
  const [search,      setSearch]      = useState("");

  const filtered = items.filter(i =>
    i.sectorName.toLowerCase().includes(search.toLowerCase()),
  );

  const handleAdd = async () => {
    if (!canManage || !newSector.trim()) return;
    setPending(true);
    try {
      const created = await create.mutateAsync({
        sectorName:        newSector.trim(),
      });
      setNewSector("");
      toast.success("Airport sector added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col">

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
          <Can permissions={["inventory.lookups.airportSectors.manage", "settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={pending || !newSector.trim()}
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
                }}
                onDelete={async (id) => {
                  // Capture rates before deletion so we can zero out snapshots
                  const deletedItem = items.find(i => i.id === id);
                  await remove.mutateAsync(id);
                  toast.success("Deleted");
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}