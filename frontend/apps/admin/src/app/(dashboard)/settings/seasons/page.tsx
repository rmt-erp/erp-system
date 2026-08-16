"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, X, Sun, HelpCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useSeasons,
  useCreateSeason,
  useDeleteSeason,
  SeasonDefinition,
} from "@/lib/api/inventory";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";

function SeasonsContent() {
  // Blanket "settings.manage" still works (super_admin etc.), but a role can
  // now also be scoped to just the granular "seasons.manage" permission —
  // matches the pattern already used by fiscalYear/currency/brands/etc.
  // (checking the granular permission ALONE, as this previously did, would
  // silently lock out anyone who only has "seasons.manage").
  const canManageA = usePermission("settings.manage");
  const canManageB = usePermission("seasons.manage");
  const canManage = canManageA || canManageB;
  const { data: items = [], isLoading } = useSeasons();
  const create = useCreateSeason();
  const remove = useDeleteSeason();
  const [sName, setSName] = useState("");
  const [months, setMonths] = useState("");
  const [mult, setMult] = useState("1.00");

  const handleAdd = async () => {
    if (!canManage || !sName.trim()) return;
    try {
      await create.mutateAsync({
        name: sName,
        months: months || null,
        rateMultiplier: Number(mult),
      });
      setSName("");
      setMonths("");
      setMult("1.00");
      toast.success("Season added");
    } catch (e: any) {
      // FIX: use e.message — apiClient converts Axios errors to plain Error objects
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Manage seasonal rate multipliers used throughout all bookings. Define months for specific seasons
        and adjust your rate multipliers accordingly.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        {/* Header row */}
        <div className="grid grid-cols-[1fr_1fr_180px_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
          <div className="flex items-center gap-1.5">
            <span className="text-base leading-none">🌿</span>
            <span className="text-xs font-semibold text-slate-700 tracking-wide">Season name</span>
          </div>
          <span className="text-xs font-semibold text-slate-700 tracking-wide">Months</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-700 tracking-wide">Rate Multiplier</span>
            <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <span />
        </div>

        {/* Add row */}
        <div className="grid grid-cols-[1fr_1fr_180px_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input
            placeholder="Season name"
            value={sName}
            onChange={(e) => setSName(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50"
          />
          <Input
            placeholder="e.g. Ashwin-Mangsir"
            value={months}
            onChange={(e) => setMonths(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50"
          />
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              step="0.05"
              value={mult}
              onChange={(e) => setMult(e.target.value)}
              className="h-9 text-sm border-slate-200 bg-slate-50 flex-1"
            />
          </div>
          <Can permissions={["seasons.manage", "settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={!sName}
              className="h-9 w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs px-0"
            >
              + Add
            </Button>
          </Can>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : (items as SeasonDefinition[]).length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🌿</span>
            <p className="text-sm text-slate-400">
              No seasons defined yet. Use the form above to add a new season.
            </p>
          </div>
        ) : (
          (items as SeasonDefinition[]).map((item, i, arr) => (
            <div
              key={item.id}
              className={cn(
                "grid grid-cols-[1fr_1fr_180px_44px] gap-4 items-center px-4 py-3 bg-white",
                i < arr.length - 1 && "border-b border-slate-100",
              )}
            >
              <span className="text-sm font-semibold text-slate-800">{item.name}</span>
              <span className="text-sm text-slate-500">{item.months ?? "All other"}</span>
              <span
                className={cn(
                  "text-sm font-semibold tabular-nums",
                  Number(item.rateMultiplier) > 1.1
                    ? "text-amber-600"
                    : Number(item.rateMultiplier) < 1.0
                      ? "text-blue-600"
                      : "text-slate-700",
                )}
              >
                ×{Number(item.rateMultiplier).toFixed(2)}
                {Number(item.rateMultiplier) > 1.0 && (
                  <span className="ml-1 text-xs font-normal text-amber-500">peak</span>
                )}
                {Number(item.rateMultiplier) < 1.0 && (
                  <span className="ml-1 text-xs font-normal text-blue-400">low</span>
                )}
              </span>
              <Can permissions={["seasons.manage", "settings.manage"]}>
                <button
                  onClick={() => remove.mutate(item.id)}
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>

      {/* Info box */}
      <div className="flex items-start gap-3 bg-amber-50 border border-amber-100 rounded-lg px-4 py-3 mt-2">
        <Sun className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
        <p className="text-xs text-amber-700">
          Rate multipliers are applied automatically to all products during the defined months.
          A multiplier of <strong>1.0</strong> means no change.
          Use <strong>1.2</strong> for +20% peak season, or <strong>0.85</strong> for -15% low season.
        </p>
      </div>
    </div>
  );
}

export default function SeasonsPage() {
  return (
    <Can
      permissions={["seasons.view", "settings.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view seasons" />
        </div>
      }
    >
      <div className="min-h-screen bg-[#eef0f3]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">

          <div className="flex items-start gap-3 mb-8">
            <div className="flex items-center justify-center w-10 h-10 shadow-lg rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-500/20">
              <Sun className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Seasons</h1>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Peak, off-season, and shoulder definitions with rate multipliers
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <SeasonsContent />
          </div>

        </div>
      </div>
    </Can>
  );
}