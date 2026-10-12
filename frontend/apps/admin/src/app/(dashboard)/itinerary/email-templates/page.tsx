"use client";

import { useMemo, useState } from "react";
import { FileText, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/confirm-model";
import { useEmailTemplates, useEmailTemplateMutations } from "@/hooks/use-email-templates";
import { TemplateCard } from "./components/TemplateCard";
import { TemplateFormDialog } from "./components/TemplateFormDialog";
import type { CreateEmailTemplateInput, EmailTemplate } from "@/app/types/email";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";

const CATEGORY_FILTERS = [
  { value: "all", label: "All categories" },
  { value: "general", label: "General" },
  { value: "itinerary", label: "Itinerary" },
  { value: "booking", label: "Booking" },
  { value: "vendor_preliminary", label: "Vendor · Preliminary" },
  { value: "vendor_amendment", label: "Vendor · Amendment" },
  { value: "vendor_final", label: "Vendor · Final + voucher" },
];

export default function EmailTemplatesPage() {
  const { data: templates, isLoading } = useEmailTemplates();
  const { createMutation, updateMutation, deleteMutation } = useEmailTemplateMutations();
  // Templates are shared infrastructure for both the Itinerary and Booking
  // "Send Email" composers, so either module's edit permission is enough to
  // manage them here — mirrors how the backend doesn't scope this endpoint
  // to one module either.
  const canManageA = usePermission("itinerary.edit");
  const canManageB = usePermission("bookings.edit");
  const canManage = canManageA || canManageB;

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EmailTemplate | null>(null);
  const [deleting, setDeleting] = useState<EmailTemplate | null>(null);

  const filtered = useMemo(() => {
    if (!templates) return [];
    const q = search.trim().toLowerCase();
    return templates
      .filter((t) => {
        const matchesCategory = category === "all" || t.category === category;
        const matchesSearch =
          !q || t.name.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q);
        return matchesCategory && matchesSearch;
      })
      // Newest first — the backend orders by isDefault/name for the compose
      // dropdown, but on this management page recency is what the office
      // cares about (their just-created/just-edited template should be the
      // first thing they see, not buried alphabetically).
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [templates, search, category]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (t: EmailTemplate) => {
    setEditing(t);
    setFormOpen(true);
  };

  const handleSave = (input: CreateEmailTemplateInput) => {
    if (editing) {
      updateMutation.mutate(
        { id: editing.id, input },
        { onSuccess: () => setFormOpen(false) },
      );
    } else {
      createMutation.mutate(input, { onSuccess: () => setFormOpen(false) });
    }
  };

  const handleDeleteConfirm = () => {
    if (!deleting) return;
    deleteMutation.mutate(deleting.id, { onSuccess: () => setDeleting(null) });
  };

  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="min-h-screen bg-background/50">
      <div className="sticky top-0 z-10 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3 max-w-6xl px-6 py-4 mx-auto">
          <div className="flex items-center gap-4">
            <div className="flex items-center justify-center w-10 h-10 border rounded-xl bg-primary/10 border-primary/20">
              <FileText className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-foreground">Email Templates</h1>
              <p className="text-xs text-muted-foreground/80">
                {templates ? `${templates.length} saved template${templates.length === 1 ? "" : "s"}` : "Loading…"}
              </p>
            </div>
          </div>

          {canManage && (
            <Button size="sm" onClick={openCreate} className="gap-2 px-4 text-xs h-9">
              <Plus className="w-3.5 h-3.5" />
              New template
            </Button>
          )}
        </div>
      </div>

      <main className="max-w-6xl px-6 py-8 mx-auto space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute -translate-y-1/2 w-3.5 h-3.5 left-3 top-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates by name or subject…"
              className="h-9 pl-8 text-xs"
            />
          </div>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="h-9 w-[180px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORY_FILTERS.map((c) => (
                <SelectItem key={c.value} value={c.value} className="text-xs">
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-48 rounded-xl bg-muted/50" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center surface-panel card-shadow">
            <div className="flex items-center justify-center w-12 h-12 mb-3 rounded-full bg-muted">
              <FileText className="w-5 h-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium text-foreground">
              {templates?.length ? "No templates match your filters" : "No templates yet"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {templates?.length ? "Try a different search or category." : "Create your first template to reuse in the Send Email composer."}
            </p>
            {!templates?.length && canManage && (
              <Button size="sm" onClick={openCreate} className="gap-2 mt-4 text-xs h-9">
                <Plus className="w-3.5 h-3.5" />
                New template
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((t) => (
              <TemplateCard key={t.id} template={t} onEdit={() => openEdit(t)} onDelete={() => setDeleting(t)} canManage={canManage} />
            ))}
          </div>
        )}
      </main>

      <TemplateFormDialog
        open={formOpen}
        template={editing}
        saving={saving}
        onClose={() => setFormOpen(false)}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={!!deleting}
        title="Delete this template?"
        description={deleting ? `"${deleting.name}" will be permanently removed and won't show up in the Template dropdown anymore.` : undefined}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleteMutation.isPending}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}