"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, X, MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useDestinationCodes,
  useCreateDestinationCode,
  useDeleteDestinationCode,
  useWorldAreaCodes,
  useCreateWorldAreaCode,
  useDeleteWorldAreaCode,
  DestinationCode,
  WorldAreaCode,
} from "@/lib/api/inventory";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";

// ── Destination Codes ─────────────────────────────────────────────────────────
function DestinationCodesTab() {
  // Blanket "settings.manage" OR the granular "destinations.manage" — see
  // the matching note in WorldAreaCodesTab below.
  const canManageA = usePermission("settings.manage");
  const canManageB = usePermission("destinations.manage");
  const canManage = canManageA || canManageB;
  const { data: items = [], isLoading } = useDestinationCodes();
  const create = useCreateDestinationCode();
  const remove = useDeleteDestinationCode();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<"airport" | "city">("airport");

  const handleAdd = async () => {
    if (!canManage || !code.trim() || !name.trim()) return;
    try {
      await create.mutateAsync({ code: code.toUpperCase(), name, type });
      setCode("");
      setName("");
      toast.success("Added");
    } catch (e: any) {
      // FIX: use e.message — apiClient converts Axios errors to plain Error objects
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <section>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-base">🌍</span>
        <h2 className="text-base font-semibold text-slate-900">Destination Codes</h2>
      </div>
      <p className="text-sm text-slate-500 mb-6">
        Manage airport and city codes for destination tagging across itineraries.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="grid grid-cols-[80px_1fr_90px_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
          {["Code", "Name", "Type", ""].map((h) => (
            <span key={h} className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {h}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-[80px_1fr_90px_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input
            placeholder="KTM"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={10}
            className="h-9 text-sm font-mono border-slate-200 bg-slate-50"
          />
          <Input
            placeholder="City or Airport name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50"
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as any)}
            className="h-9 px-2 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-600 w-full"
          >
            <option value="airport">Airport</option>
            <option value="city">City</option>
          </select>
          <Can permissions={["destinations.manage", "settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={!code || !name}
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
        ) : (items as DestinationCode[]).length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🌍</span>
            <p className="text-sm text-slate-400">No destination codes defined yet.</p>
          </div>
        ) : (
          (items as DestinationCode[]).map((item, i, arr) => (
            <div
              key={item.id}
              className={cn(
                "grid grid-cols-[80px_1fr_90px_44px] gap-4 items-center px-4 py-3 bg-white",
                i < arr.length - 1 && "border-b border-slate-100",
              )}
            >
              <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">
                {item.code}
              </span>
              <span className="text-sm text-slate-700">{item.name}</span>
              <span className="text-xs text-slate-400 capitalize">{item.type ?? "—"}</span>
              <Can permissions={["destinations.manage", "settings.manage"]}>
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
    </section>
  );
}

// ── World Area Codes ──────────────────────────────────────────────────────────
function WorldAreaCodesTab() {
  // Same permission set as DestinationCodesTab — both tabs live on this one
  // page, gated for view by the single "destinations.view" permission (see
  // settings-access.ts), so manage is scoped the same way rather than
  // checking the blanket "settings.manage" alone (which previously locked
  // out anyone granted only "destinations.manage").
  const canManageA = usePermission("settings.manage");
  const canManageB = usePermission("destinations.manage");
  const canManage = canManageA || canManageB;
  const { data: items = [], isLoading } = useWorldAreaCodes();
  const create = useCreateWorldAreaCode();
  const remove = useDeleteWorldAreaCode();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const handleAdd = async () => {
    if (!canManage || !code || !name) return;
    try {
      await create.mutateAsync({ code: code.toUpperCase(), name });
      setCode("");
      setName("");
      toast.success("Added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <section>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-base">🌐</span>
        <h2 className="text-base font-semibold text-slate-900">World Area Codes</h2>
      </div>
      <p className="text-sm text-slate-500 mb-6">
        Define world area groupings for regional pricing and reporting.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="grid grid-cols-[80px_1fr_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
          {["Code", "Name", ""].map((h) => (
            <span key={h} className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {h}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-[80px_1fr_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input
            placeholder="EU"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={10}
            className="h-9 text-sm font-mono border-slate-200 bg-slate-50"
          />
          <Input
            placeholder="Area name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50"
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Can permissions={["destinations.manage", "settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={!code || !name}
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
        ) : (items as WorldAreaCode[]).length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🌐</span>
            <p className="text-sm text-slate-400">No world area codes defined yet.</p>
          </div>
        ) : (
          (items as WorldAreaCode[]).map((item, i, arr) => (
            <div
              key={item.id}
              className={cn(
                "grid grid-cols-[80px_1fr_44px] gap-4 items-center px-4 py-3 bg-white",
                i < arr.length - 1 && "border-b border-slate-100",
              )}
            >
              <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">
                {item.code}
              </span>
              <span className="text-sm text-slate-700">{item.name}</span>
              <Can permissions={["destinations.manage", "settings.manage"]}>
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
    </section>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function DestinationsPage() {
  return (
    <Can
      permissions={["destinations.view", "settings.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view destinations & codes" />
        </div>
      }
    >
      <div className="min-h-screen bg-[#eef0f3]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-10">

          <div className="flex items-start gap-3">
            <div className="flex items-center justify-center w-10 h-10 shadow-lg rounded-xl bg-gradient-to-br from-blue-500 to-teal-500 shadow-blue-500/20">
              <MapPin className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                Destinations &amp; Codes
              </h1>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Airport codes, city codes, and world area groupings
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-10">
            <DestinationCodesTab />
            <div className="border-t border-slate-100 pt-8">
              <WorldAreaCodesTab />
            </div>
          </div>

        </div>
      </div>
    </Can>
  );
}