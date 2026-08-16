"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { Loader2, X, ChevronRight, Phone, User, FileText, Image } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/use-permission";
import {
  useCreateRoadCaptain, useUpdateRoadCaptain, useRoadCaptains, useDeleteRoadCaptain,
  useCreateSalesPerson, useUpdateSalesPerson, useSalesPersons, useDeleteSalesPerson,
  uploadPersonImage, uploadPersonResource,
  type RoadCaptain, type VehicleConsultant,
} from "@/lib/api/inventory";
import {
  DrawerShell, DrawerHeader, DrawerFooter, Field, SectionHeading,
  EmptyState, TabPage, inputCls,
} from "./UIPrimitives";
import { EMPTY_PERSON } from "../types/types";

// ── Person Form Drawer ────────────────────────────────────────────────────────
interface PersonFormDrawerProps {
  open: boolean;
  onClose: () => void;
  type: "road-captain" | "vehicle-consultant";
  initial?: RoadCaptain | VehicleConsultant | null;
}

export const PersonFormDrawer = React.memo(function PersonFormDrawer({
  open, onClose, type, initial,
}: PersonFormDrawerProps) {
  const managePermission =
    type === "road-captain"
      ? "inventory.lookups.roadCaptains.manage"
      : "inventory.lookups.vehicleConsultants.manage";
  // Blanket "settings.manage" OR the granular per-type permission — checking
  // the granular permission alone would lock out anyone who only has
  // "settings.manage".
  const canManageA = usePermission(managePermission);
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const createRC = useCreateRoadCaptain();
  const updateRC = useUpdateRoadCaptain();
  const createVC = useCreateSalesPerson();
  const updateVC = useUpdateSalesPerson();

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
    [],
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
      const uploads = await Promise.all(files.map((f) => uploadPersonResource(f, type)));
      setForm((f) => ({ ...f, resourceUrls: [...f.resourceUrls, ...uploads.map((u) => u.url)] }));
      toast.success(`${files.length} file${files.length > 1 ? "s" : ""} uploaded`);
    } catch {
      toast.error("Upload failed");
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

  const isRC = type === "road-captain";
  const label = isRC ? "Road Captain" : "Travel Consultant";

  return (
    <DrawerShell open={open} onClose={onClose}>
      <DrawerHeader
        icon={User}
        title={initial ? `Edit ${label}` : `New ${label}`}
        subtitle={initial ? `Editing: ${(initial as any).name}` : `Fill in the ${label.toLowerCase()}'s details`}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-7">

        {/* Photo */}
        <div className="flex items-center gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
          <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
            {imagePreview
              ? <img src={imagePreview} alt={label} className="w-full h-full object-cover" />
              : <Image className="w-5 h-5 text-slate-300" strokeWidth={1.5} />
            }
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-700 mb-0.5">Profile Photo</p>
            <p className="text-xs text-slate-400 mb-2">PNG, JPG or WebP · max 2 MB</p>
            <label className={cn(
              "inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors",
              canManage
                ? "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                : "opacity-50 pointer-events-none bg-white border border-slate-200 text-slate-400",
            )}>
              {imageUploading
                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
                : imagePreview ? "Change photo" : "Upload photo"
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

        {/* Details */}
        <div>
          <SectionHeading icon={User} label="Personal Details" />
          <div className="grid gap-4">
            <Field label="Full Name" required>
              <Input value={form.name} onChange={set("name")} placeholder="e.g. Ram Bahadur Thapa" className={inputCls} disabled={!canManage} />
            </Field>
            <Field label="Email Address">
              <Input type="email" value={form.email} onChange={set("email")} placeholder="name@example.com" className={inputCls} disabled={!canManage} />
            </Field>
            <Field label="Phone Number">
              <Input value={form.phone} onChange={set("phone")} placeholder="+977-98-XXXXXXXX" className={inputCls} disabled={!canManage} />
            </Field>
          </div>
        </div>

        {/* Resources */}
        <div>
          <SectionHeading icon={FileText} label="Documents & Resources" />
          <p className="text-xs text-slate-400 mb-3">Upload certificates, licenses, or any relevant documents.</p>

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
                      <button type="button" onClick={() => removeResource(idx)}
                        className="w-5 h-5 flex items-center justify-center text-slate-300 hover:text-red-400 transition-colors shrink-0">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <label className={cn(
            "flex items-center justify-center gap-2 w-full h-10 rounded-xl border-2 border-dashed text-xs font-medium cursor-pointer transition-colors",
            canManage
              ? "border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600 bg-slate-50 hover:bg-white"
              : "border-slate-100 text-slate-300 pointer-events-none",
          )}>
            {resourceUploading
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
              : <><FileText className="w-3.5 h-3.5" /> Choose files to upload</>
            }
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" className="sr-only" disabled={!canManage || resourceUploading} onChange={handleResourceUpload} />
          </label>
        </div>
      </div>

      <DrawerFooter
        onClose={onClose}
        onSubmit={handleSubmit}
        pending={pending}
        disabled={!form.name.trim()}
        submitLabel={initial ? "Save Changes" : `Create ${label}`}
        managePermission={managePermission}
      />
    </DrawerShell>
  );
});

// ── Road Captains Tab ─────────────────────────────────────────────────────────
interface RoadCaptainsTabProps {
  onAdd: () => void;
  onEdit: (rc: RoadCaptain) => void;
}

export function RoadCaptainsTab({ onAdd, onEdit }: RoadCaptainsTabProps) {
  const { data: captains = [], isLoading } = useRoadCaptains();
  const remove = useDeleteRoadCaptain();

  return (
    <TabPage
      title="Road Captains"
      description="Define road captains who can be assigned to transport vendors."
      action={
        <Can permissions={["inventory.lookups.roadCaptains.manage", "settings.manage"]}>
          <Button size="sm" onClick={onAdd} className="h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg shrink-0">
            Add Road Captain
          </Button>
        </Can>
      }
    >
      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : captains.length === 0 ? (
        <EmptyState icon={User} message="No road captains defined yet" hint='Click "Add Road Captain" to create your first entry.' />
      ) : (
        <PersonList
          people={captains.map(c => ({
                        ...c,
                        email: c.email ?? undefined,
                        phone: c.phone ?? undefined,
                        imageUrl: c.imageUrl ?? undefined,
                    }))}
          onEdit={onEdit}
          onDelete={(id) => remove.mutateAsync(id).then(() => toast.success("Deleted")).catch(() => toast.error("Failed"))}
          accentCls="bg-slate-100"
          managePermission="inventory.lookups.roadCaptains.manage"
        />
      )}
    </TabPage>
  );
}

// ── Vehicle Consultants Tab ───────────────────────────────────────────────────
interface VehicleConsultantsTabProps {
  onAdd: () => void;
  onEdit: (vc: VehicleConsultant) => void;
}

export function VehicleConsultantsTab({ onAdd, onEdit }: VehicleConsultantsTabProps) {
  const { data: consultants = [], isLoading } = useSalesPersons();
  const remove = useDeleteSalesPerson();

  return (
    <TabPage
      title="Travel Consultants"
      description="Define travel consultants available for transport operations and agent assignment."
      action={
        <Can permissions={["inventory.lookups.vehicleConsultants.manage", "settings.manage"]}>
          <Button size="sm" onClick={onAdd} className="h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg shrink-0">
            Add Consultant
          </Button>
        </Can>
      }
    >
      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : consultants.length === 0 ? (
        <EmptyState icon={User} message="No travel consultants defined yet" hint='Click "Add Consultant" to create your first entry.' />
      ) : (
        <PersonList
          people={consultants.map(p => ({
                    ...p,
                    email: p.email ?? undefined,
                    phone: p.phone ?? undefined,
                }))}
          onEdit={onEdit}
          onDelete={(id) => remove.mutateAsync(id).then(() => toast.success("Deleted")).catch(() => toast.error("Failed"))}
          accentCls="bg-slate-100"
          managePermission="inventory.lookups.vehicleConsultants.manage"
        />
      )}
    </TabPage>
  );
}

// ── Shared person list ────────────────────────────────────────────────────────
function PersonList({
  people,
  onEdit,
  onDelete,
  accentCls,
  managePermission = "settings.manage",
}: {
  people: Array<{ id: string; name: string; email?: string; phone?: string; imageUrl?: string; resourceUrls?: string[] }>;
  onEdit: (p: any) => void;
  onDelete: (id: string) => void;
  accentCls?: string;
  managePermission?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
      {people.map((person) => (
        <div
          key={person.id}
          className="bg-white px-4 py-3.5 flex items-center gap-4 group hover:bg-slate-50 transition-colors"
        >
          <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center overflow-hidden shrink-0", accentCls)}>
            {person.imageUrl
              ? <img src={person.imageUrl} alt={person.name} className="w-full h-full object-cover" />
              : <span className="text-xs font-bold text-slate-500">{person.name.charAt(0).toUpperCase()}</span>
            }
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-800">{person.name}</p>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
              {person.email && <span className="text-xs text-slate-400">{person.email}</span>}
              {person.phone && (
                <span className="text-xs text-slate-500 flex items-center gap-1">
                  <Phone className="w-3 h-3" /> {person.phone}
                </span>
              )}
              {person.resourceUrls && person.resourceUrls.length > 0 && (
                <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                  {person.resourceUrls.length} doc{person.resourceUrls.length > 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            <Can permissions={[managePermission, "settings.manage"]}>
              <button
                onClick={() => onEdit(person)}
                className="flex items-center gap-1 px-2.5 h-7 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                Edit <ChevronRight className="w-3 h-3" />
              </button>
              <button
                onClick={() => onDelete(person.id)}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </Can>
          </div>
        </div>
      ))}
    </div>
  );
}