"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { Loader2, X, ChevronRight, Truck, User, FileText } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/use-permission";
import {
  useInhouseVehicles, useCreateInhouseVehicle, useUpdateInhouseVehicle, useDeleteInhouseVehicle,
  useRoadCaptains, uploadPersonResource, useVehicleTypes, useInhouseVehicleExpiryAlerts,
  type InhouseVehicle, type InhouseVehicleCondition, type InhouseVehicleDocKey,
} from "@/lib/api/inventory";
import { InhouseVehicleExpiryAlerts, expiryChipCls, expiryLabel } from "@/components/InhouseVehicleExpiryAlerts";
import {
  DrawerShell, DrawerHeader, DrawerFooter, Field, SectionHeading,
  EmptyState, TabPage, inputCls, selectCls,
} from "./UIPrimitives";

const MANAGE_PERMISSION = "inventory.lookups.inhouseVehicles.manage";

const CONDITION_OPTIONS: { value: InhouseVehicleCondition; label: string; cls: string }[] = [
  { value: "working",   label: "Working",   cls: "bg-emerald-50 text-emerald-600 border-emerald-200" },
  { value: "in_repair", label: "In Repair", cls: "bg-amber-50 text-amber-600 border-amber-200" },
  { value: "damaged",   label: "Damaged",   cls: "bg-rose-50 text-rose-500 border-rose-200" },
];

/** Document expiry fields (Blue Book, Insurance, …) — same keys the backend/scheduler use. */
const DOC_FIELDS: { key: InhouseVehicleDocKey; label: string }[] = [
  { key: "blueBookExpiry",    label: "Blue Book" },
  { key: "insuranceExpiry",   label: "Insurance" },
  { key: "roadTaxExpiry",     label: "Road Tax" },
  { key: "routePermitExpiry", label: "Route Permit" },
  { key: "pollutionExpiry",   label: "Pollution Test" },
];

/** Dropdown value for a vehicle that only has an old free-text name (no vehicle type yet). */
const LEGACY_NAME = "__legacy__";

const EMPTY_FORM = {
  vehicleNumber: "",
  /** A Vehicle Type id, LEGACY_NAME (keep the old typed name), or "" (none). */
  vehicleTypeId: "",
  roadCaptainId: "",
  condition: "" as "" | InhouseVehicleCondition,
  blueBookExpiry: "",
  insuranceExpiry: "",
  roadTaxExpiry: "",
  routePermitExpiry: "",
  pollutionExpiry: "",
  resourceUrls: [] as string[],
};

const todayUtc = () => new Date().toISOString().slice(0, 10);

/** Whole days from today (UTC) to a YYYY-MM-DD date — same basis as the server's alerts. */
function daysUntil(date: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const n = todayUtc().split("-").map(Number);
  return Math.round((t - Date.UTC(n[0], n[1] - 1, n[2])) / 86_400_000);
}

// ── Add / Edit drawer ─────────────────────────────────────────────────────────
function InhouseVehicleDrawer({
  open, onClose, initial,
}: {
  open: boolean;
  onClose: () => void;
  initial: InhouseVehicle | null;
}) {
  // Blanket "settings.manage" OR the granular permission.
  const canManageGranular = usePermission(MANAGE_PERMISSION);
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageGranular || canManageFromSettings;

  const { data: captains = [], isLoading: captainsLoading } = useRoadCaptains();
  const { data: vehicleTypes = [], isLoading: vehicleTypesLoading } = useVehicleTypes();
  const createVehicle = useCreateInhouseVehicle();
  const updateVehicle = useUpdateInhouseVehicle();

  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [pending, setPending] = useState(false);
  const [resourceUploading, setResourceUploading] = useState(false);
  const prevKeyRef = useRef<string | null>(null);

  // Reset the form whenever the drawer opens for a different vehicle (or for "new").
  useEffect(() => {
    if (!open) {
      prevKeyRef.current = null;
      return;
    }
    const key = initial?.id ?? "__new__";
    if (prevKeyRef.current === key) return;
    prevKeyRef.current = key;
    if (initial) {
      setForm({
        vehicleNumber: initial.vehicleNumber ?? "",
        vehicleTypeId: initial.vehicleTypeId ?? (initial.vehicleName ? LEGACY_NAME : ""),
        roadCaptainId: initial.roadCaptainId ?? "",
        condition: initial.condition ?? "",
        blueBookExpiry: initial.blueBookExpiry?.slice(0, 10) ?? "",
        insuranceExpiry: initial.insuranceExpiry?.slice(0, 10) ?? "",
        roadTaxExpiry: initial.roadTaxExpiry?.slice(0, 10) ?? "",
        routePermitExpiry: initial.routePermitExpiry?.slice(0, 10) ?? "",
        pollutionExpiry: initial.pollutionExpiry?.slice(0, 10) ?? "",
        resourceUrls: initial.resourceUrls ?? [],
      });
    } else {
      setForm({ ...EMPTY_FORM });
    }
  }, [open, initial]);

  const setText = useCallback(
    (key: "vehicleNumber") => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value })),
    [],
  );

  const handleResourceUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setResourceUploading(true);
    try {
      const uploads = await Promise.all(files.map((f) => uploadPersonResource(f, "inhouse-vehicle")));
      setForm((f) => ({ ...f, resourceUrls: [...f.resourceUrls, ...uploads.map((u) => u.url)] }));
      toast.success(`${files.length} file${files.length > 1 ? "s" : ""} uploaded`);
    } catch {
      toast.error("Upload failed");
    } finally {
      setResourceUploading(false);
      e.target.value = "";
    }
  }, []);

  const removeResource = (idx: number) =>
    setForm((f) => ({ ...f, resourceUrls: f.resourceUrls.filter((_, i) => i !== idx) }));

  const handleSubmit = async () => {
    if (!canManage || !form.vehicleNumber.trim()) return;
    setPending(true);
    try {
      // Vehicle name: picked from Vehicle Types. The server stores the type's name as the
      // vehicle name, so we only send the type id. A legacy typed name (or a type that has
      // since been deleted) is left untouched by simply not sending either field.
      const typeSelected = !!form.vehicleTypeId && form.vehicleTypeId !== LEGACY_NAME;
      const typeStillExists = vehicleTypes.some((t) => t.id === form.vehicleTypeId);
      const typeFields =
        typeSelected && typeStillExists
          ? { vehicleTypeId: form.vehicleTypeId }
          : form.vehicleTypeId === ""
            ? { vehicleTypeId: null, vehicleName: null }
            : {};
      const payload = {
        vehicleNumber: form.vehicleNumber.trim(),
        ...typeFields,
        roadCaptainId: form.roadCaptainId || null,
        condition: form.condition || null,
        blueBookExpiry: form.blueBookExpiry || null,
        insuranceExpiry: form.insuranceExpiry || null,
        roadTaxExpiry: form.roadTaxExpiry || null,
        routePermitExpiry: form.routePermitExpiry || null,
        pollutionExpiry: form.pollutionExpiry || null,
        resourceUrls: form.resourceUrls,
      };
      if (initial) await updateVehicle.mutateAsync({ id: initial.id, ...payload });
      else await createVehicle.mutateAsync(payload);
      toast.success(initial ? "Updated" : "Vehicle added");
      onClose();
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? "Failed to save";
      toast.error(Array.isArray(msg) ? msg.join(", ") : String(msg));
    } finally {
      setPending(false);
    }
  };

  // Keep a saved captain selectable even if they have since been removed from the list.
  const savedCaptainMissing =
    !!form.roadCaptainId && !captains.some((c) => c.id === form.roadCaptainId);

  // Same for the vehicle type: keep the saved one selectable even if it was since deactivated/deleted.
  const savedTypeMissing =
    !!form.vehicleTypeId && form.vehicleTypeId !== LEGACY_NAME && !vehicleTypes.some((t) => t.id === form.vehicleTypeId);
  const hasLegacyName = form.vehicleTypeId === LEGACY_NAME;

  return (
    <DrawerShell open={open} onClose={onClose}>
      <DrawerHeader
        icon={Truck}
        title={initial ? "Edit In-house Vehicle" : "New In-house Vehicle"}
        subtitle={initial ? `Editing: ${initial.vehicleNumber}` : "Add a company-owned vehicle"}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-7">
        <div>
          <SectionHeading icon={Truck} label="Vehicle Details" />
          <div className="grid gap-4">
            <Field label="Vehicle Number" required>
              <Input
                value={form.vehicleNumber}
                onChange={setText("vehicleNumber")}
                placeholder="e.g. BA 1 KHA 2345"
                className={inputCls}
                disabled={!canManage}
              />
            </Field>
            <Field label="Vehicle Type">
              <select
                value={form.vehicleTypeId}
                onChange={(e) => setForm((f) => ({ ...f, vehicleTypeId: e.target.value }))}
                className={selectCls}
                disabled={!canManage || vehicleTypesLoading}
              >
                <option value="">{vehicleTypesLoading ? "Loading vehicle types…" : "— Not specified —"}</option>
                {hasLegacyName && (
                  <option value={LEGACY_NAME}>{initial?.vehicleName ?? "Current name"} (current — pick a type to replace)</option>
                )}
                {savedTypeMissing && (
                  <option value={form.vehicleTypeId}>{initial?.vehicleName ?? "Current vehicle type"} (unavailable)</option>
                )}
                {vehicleTypes
                  .filter((t) => t.isActive !== false || t.id === form.vehicleTypeId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
              </select>
              <p className="text-xs text-slate-400">
                Types come from Inventory Setup → Vehicle Types.
              </p>
            </Field>
            <Field label="Road Captain">
              <select
                value={form.roadCaptainId}
                onChange={(e) => setForm((f) => ({ ...f, roadCaptainId: e.target.value }))}
                className={selectCls}
                disabled={!canManage || captainsLoading}
              >
                <option value="">{captainsLoading ? "Loading road captains…" : "— Not assigned —"}</option>
                {savedCaptainMissing && (
                  <option value={form.roadCaptainId}>{initial?.roadCaptainName ?? "Current road captain"}</option>
                )}
                {captains
                  .filter((c) => c.isActive !== false)
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
              </select>
              <p className="text-xs text-slate-400">
                Pre-filled on a booking when this vehicle is picked (can still be changed there).
              </p>
            </Field>
            <Field label="Condition">
              <select
                value={form.condition}
                onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value as "" | InhouseVehicleCondition }))}
                className={selectCls}
                disabled={!canManage}
              >
                <option value="">— Not specified —</option>
                {CONDITION_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        <div>
          <SectionHeading icon={FileText} label="Document Expiry" />
          <p className="text-xs text-slate-400 mb-3">
            Optional — the Transport department is notified as each date approaches.
          </p>
          <div className="grid grid-cols-2 gap-4">
            {DOC_FIELDS.map(({ key, label }) => {
              const days = form[key] ? daysUntil(form[key]) : null;
              return (
                <Field key={key} label={`${label} expiry`}>
                  <Input
                    type="date"
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                    className={inputCls}
                    disabled={!canManage}
                  />
                  {days !== null && days <= 30 && (
                    <p className={cn("text-xs font-medium", days < 0 ? "text-rose-500" : days <= 7 ? "text-orange-500" : "text-amber-500")}>
                      {expiryLabel(days)}
                    </p>
                  )}
                </Field>
              );
            })}
          </div>
        </div>

        <div>
          <SectionHeading icon={FileText} label="Resources" />
          <p className="text-xs text-slate-400 mb-3">
            Optional — upload blue book, insurance, route permit or any other documents.
          </p>

          {form.resourceUrls.length > 0 && (
            <div className="space-y-1.5 mb-3">
              {form.resourceUrls.map((url, idx) => {
                const filename = url.split("/").pop() ?? `Resource ${idx + 1}`;
                return (
                  <div key={idx} className="flex items-center gap-2 px-3 py-2.5 bg-white border border-slate-200 rounded-lg">
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="flex-1 text-xs text-slate-600 truncate font-medium">{filename}</span>
                    <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-slate-500 hover:text-slate-800 font-medium shrink-0">View</a>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => removeResource(idx)}
                        className="w-5 h-5 flex items-center justify-center text-slate-300 hover:text-red-400 transition-colors shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <label
            className={cn(
              "flex items-center justify-center gap-2 w-full h-10 rounded-xl border-2 border-dashed text-xs font-medium cursor-pointer transition-colors",
              canManage
                ? "border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600 bg-slate-50 hover:bg-white"
                : "border-slate-100 text-slate-300 pointer-events-none",
            )}
          >
            {resourceUploading
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
              : <><FileText className="w-3.5 h-3.5" /> Choose files to upload</>}
            <input
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
              className="sr-only"
              disabled={!canManage || resourceUploading}
              onChange={handleResourceUpload}
            />
          </label>
        </div>
      </div>

      <DrawerFooter
        onClose={onClose}
        onSubmit={handleSubmit}
        pending={pending}
        disabled={!form.vehicleNumber.trim() || resourceUploading}
        submitLabel={initial ? "Save Changes" : "Add Vehicle"}
        managePermission={MANAGE_PERMISSION}
      />
    </DrawerShell>
  );
}

// ── Tab ───────────────────────────────────────────────────────────────────────
export function InhouseVehiclesTab() {
  const { data: vehicles = [], isLoading } = useInhouseVehicles();
  const { data: expiryAlerts = [] } = useInhouseVehicleExpiryAlerts();
  const remove = useDeleteInhouseVehicle();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<InhouseVehicle | null>(null);

  const openCreate = () => { setEditing(null); setDrawerOpen(true); };
  const openEdit = (v: InhouseVehicle) => { setEditing(v); setDrawerOpen(true); };
  const closeDrawer = () => { setDrawerOpen(false); setEditing(null); };

  const handleDelete = (v: InhouseVehicle) => {
    if (!window.confirm(`Delete vehicle ${v.vehicleNumber}?`)) return;
    remove.mutateAsync(v.id).then(() => toast.success("Deleted")).catch(() => toast.error("Failed"));
  };

  return (
    <>
      <TabPage
        title="In-house Vehicles"
        description="Company-owned vehicles with their assigned road captain. These appear in the Vehicle Number dropdown on a booking's itinerary."
        action={
          <Can permissions={[MANAGE_PERMISSION, "settings.manage"]}>
            <Button
              size="sm"
              onClick={openCreate}
              className="h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg shrink-0"
            >
              Add Vehicle
            </Button>
          </Can>
        }
      >
        <>
        <InhouseVehicleExpiryAlerts />
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : vehicles.length === 0 ? (
          <EmptyState icon={Truck} message="No in-house vehicles defined yet" hint='Click "Add Vehicle" to create your first entry.' />
        ) : (
          <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
            {vehicles.map((v) => {
              const cond = CONDITION_OPTIONS.find((c) => c.value === v.condition);
              const docAlerts = expiryAlerts.filter((a) => a.vehicleId === v.id);
              return (
                <div
                  key={v.id}
                  className="bg-white px-4 py-3.5 flex items-center gap-4 group hover:bg-slate-50 transition-colors"
                >
                  <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                    <Truck className="w-4 h-4 text-slate-500" strokeWidth={1.75} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-slate-800">{v.vehicleNumber}</p>
                      {v.vehicleName && <span className="text-xs text-slate-400">{v.vehicleName}</span>}
                      {cond && (
                        <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full border", cond.cls)}>
                          {cond.label}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <User className="w-3 h-3" /> {v.roadCaptainName ?? "No road captain"}
                      </span>
                      {v.resourceUrls?.length > 0 && (
                        <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                          {v.resourceUrls.length} doc{v.resourceUrls.length > 1 ? "s" : ""}
                        </span>
                      )}
                      {docAlerts.map((a) => (
                        <span
                          key={a.documentKey}
                          className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full border", expiryChipCls(a.daysLeft))}
                        >
                          {a.documentLabel}: {expiryLabel(a.daysLeft)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    <Can permissions={[MANAGE_PERMISSION, "settings.manage"]}>
                      <button
                        onClick={() => openEdit(v)}
                        className="flex items-center gap-1 px-2.5 h-7 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                      >
                        Edit <ChevronRight className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleDelete(v)}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors"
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
        </>
      </TabPage>

      <InhouseVehicleDrawer open={drawerOpen} onClose={closeDrawer} initial={editing} />
    </>
  );
}