'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  Plus,
  Pencil,
  Trash2,
  GripVertical,
  Check,
  X,
  Loader2,
  Tag,
  Star,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { ConfirmDialog } from '@/components/confirm-model';
import { usePermission } from '@/hooks/use-permission';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  useLeadSources,
  useCreateLeadSource,
  useUpdateLeadSource,
  useDeleteLeadSource,
} from '@/lib/api/leadSourcesApi';
import type { LeadSourceItem } from '../../../../types/lead';

export default function LeadSourcesPage() {
  const { toast } = useToast();
  const canManage = usePermission('crm.leadSources.manage');

  const { data: sources = [], isLoading } = useLeadSources();
  const create = useCreateLeadSource();
  const update = useUpdateLeadSource();
  const remove = useDeleteLeadSource();

  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<LeadSourceItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Local reorder buffer so drag-and-drop feels instant while the
  // sortOrder PATCHes land in the background — same pattern as RoomTypesTab.
  const [localItems, setLocalItems] = useState<LeadSourceItem[] | null>(null);
  const displayItems = localItems ?? sources;
  const dragId = useRef<string | null>(null);

  const handleAdd = async () => {
    if (!newName.trim()) return;
    setAdding(true);
    try {
      await create.mutateAsync({ name: newName.trim() });
      setNewName('');
      toast({ title: 'Lead source added', description: newName.trim() });
    } catch (e: any) {
      toast({
        title: 'Failed to add lead source',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (item: LeadSourceItem) => {
    setEditingId(item.id);
    setEditName(item.name);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName('');
  };

  const saveEdit = async (id: string) => {
    if (!editName.trim()) return;
    setSavingId(id);
    try {
      await update.mutateAsync({ id, name: editName.trim() });
      setEditingId(null);
      toast({ title: 'Lead source updated' });
    } catch (e: any) {
      toast({
        title: 'Failed to update lead source',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingId(null);
    }
  };

  const setAsAgentSource = async (item: LeadSourceItem) => {
    if (item.isAgentSource) return;
    try {
      await update.mutateAsync({ id: item.id, isAgentSource: true });
      toast({
        title: '"Agent" source updated',
        description: `${item.name} now defaults on the lead form and reveals the Agent picker.`,
      });
    } catch (e: any) {
      toast({
        title: 'Failed to set Agent source',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    }
  };

  const toggleActive = async (item: LeadSourceItem) => {
    try {
      await update.mutateAsync({ id: item.id, isActive: !item.isActive });
    } catch (e: any) {
      toast({
        title: 'Failed to update lead source',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await remove.mutateAsync(deleteTarget.id);
      toast({ title: 'Lead source deleted', description: deleteTarget.name });
      setDeleteTarget(null);
    } catch (e: any) {
      toast({
        title: 'Failed to delete lead source',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleReorder = async (reordered: LeadSourceItem[]) => {
    setLocalItems(reordered);
    try {
      await Promise.all(
        reordered.map((item, idx) => update.mutateAsync({ id: item.id, sortOrder: idx })),
      );
    } catch {
      setLocalItems(null);
      toast({ title: 'Failed to save order', variant: 'destructive' });
    }
  };

  const onDragStart = (id: string) => { dragId.current = id; };
  const onDrop = (targetId: string) => {
    if (!dragId.current || dragId.current === targetId) return;
    const from = displayItems.findIndex((i) => i.id === dragId.current);
    const to = displayItems.findIndex((i) => i.id === targetId);
    if (from === -1 || to === -1) return;
    const next = [...displayItems];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    handleReorder(next);
    dragId.current = null;
  };

  return (
    <Can
      permission="crm.leadSources.view"
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <AccessDeniedFallback mode="inline" action="view lead sources" />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-[900px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Header */}
        <div className="space-y-3 border-b border-border/70 pb-6">
          <Link
            href="/crm/leads"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Back to Leads
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Lead Sources</h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Manage the "Lead source" options shown on the lead form. The source marked{' '}
                <Star className="inline h-3 w-3 fill-amber-400 text-amber-400" /> Agent defaults on new leads and
                reveals the agent picker.
              </p>
            </div>
          </div>
        </div>

        {/* Add row */}
        <Can permission="crm.leadSources.manage">
          <div className="flex gap-2">
            <Input
              placeholder="e.g. Trade Show, Google Ads, Instagram…"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              className="h-9 flex-1 text-sm"
            />
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={adding || !newName.trim()}
              className="h-9 px-5 shrink-0"
            >
              {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
              {adding ? '' : 'Add source'}
            </Button>
          </div>
        </Can>

        {/* List */}
        <div className="rounded-xl border border-border overflow-hidden">
          <div className="grid grid-cols-[16px_1fr_110px_90px_96px] gap-3 items-center px-4 py-2 bg-muted/40 border-b border-border">
            <span />
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Name</span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Agent source</span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Active</span>
            <span />
          </div>

          {isLoading ? (
            <div className="flex justify-center py-10 bg-card">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground/40" />
            </div>
          ) : displayItems.length === 0 ? (
            <div className="flex flex-col items-center py-14 gap-3 bg-card">
              <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center">
                <Tag className="w-5 h-5 text-muted-foreground" strokeWidth={1.5} />
              </div>
              <p className="text-sm font-medium text-muted-foreground">No lead sources defined yet</p>
              <p className="text-xs text-muted-foreground/70">Add your first lead source above</p>
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {displayItems.map((item) => {
                const isEditing = editingId === item.id;
                const isSaving = savingId === item.id;

                return (
                  <div
                    key={item.id}
                    draggable={canManage && !isEditing}
                    onDragStart={() => !isEditing && onDragStart(item.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => onDrop(item.id)}
                    className={cn(
                      'grid grid-cols-[16px_1fr_110px_90px_96px] gap-3 items-center px-4 py-2.5 bg-card group transition-colors',
                      canManage && !isEditing && 'cursor-grab active:cursor-grabbing hover:bg-muted/40',
                      isEditing && 'bg-muted/30',
                      !item.isActive && 'opacity-60',
                    )}
                  >
                    {canManage && !isEditing ? (
                      <GripVertical className="h-4 w-4 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors shrink-0" />
                    ) : (
                      <span />
                    )}

                    {/* Name */}
                    {isEditing ? (
                      <Input
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEdit(item.id);
                          if (e.key === 'Escape') cancelEdit();
                        }}
                        className="h-8 text-sm"
                      />
                    ) : (
                      <span className="text-sm text-foreground font-medium truncate flex items-center gap-1.5">
                        {item.name}
                        {item.isAgentSource && (
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400 shrink-0" />
                        )}
                      </span>
                    )}

                    {/* Agent source toggle */}
                    <div>
                      {item.isAgentSource ? (
                        <Badge variant="secondary" className="text-[10px] gap-1">
                          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" /> Agent
                        </Badge>
                      ) : (
                        <Can permission="crm.leadSources.manage">
                          <button
                            onClick={() => setAsAgentSource(item)}
                            className="text-[11px] font-medium text-muted-foreground hover:text-foreground underline-offset-2 hover:underline transition-colors"
                          >
                            Set as Agent
                          </button>
                        </Can>
                      )}
                    </div>

                    {/* Active */}
                    <div>
                      <Can
                        permission="crm.leadSources.manage"
                        fallback={
                          <Badge variant={item.isActive ? 'default' : 'outline'} className="text-[10px]">
                            {item.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        }
                      >
                        <button
                          onClick={() => toggleActive(item)}
                          className={cn(
                            'text-[11px] font-medium px-2 py-0.5 rounded-full transition-colors',
                            item.isActive
                              ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20'
                              : 'bg-muted text-muted-foreground hover:bg-muted/80',
                          )}
                        >
                          {item.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </Can>
                    </div>

                    {/* Actions */}
                    <Can permission="crm.leadSources.manage">
                      <div className="flex items-center justify-end gap-1">
                        {isEditing ? (
                          <>
                            <button
                              onClick={() => saveEdit(item.id)}
                              disabled={isSaving || !editName.trim()}
                              className="w-7 h-7 flex items-center justify-center text-primary-foreground bg-primary hover:bg-primary/90 rounded-lg transition-colors disabled:opacity-40"
                            >
                              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              onClick={cancelEdit}
                              className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => startEdit(item)}
                              className="w-7 h-7 flex items-center justify-center text-muted-foreground/60 hover:text-foreground hover:bg-muted rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleteTarget(item)}
                              disabled={item.isAgentSource}
                              title={item.isAgentSource ? 'Reassign the Agent source before deleting this one' : 'Delete'}
                              className="w-7 h-7 flex items-center justify-center text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors opacity-0 group-hover:opacity-100 disabled:opacity-0 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </Can>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {displayItems.length > 0 && canManage && (
          <p className="text-[11px] text-muted-foreground flex items-center gap-1">
            <GripVertical className="h-3 w-3" />
            Drag rows to reorder · Click <Pencil className="h-3 w-3 inline" /> to rename · The row marked{' '}
            <Star className="h-3 w-3 inline fill-amber-400 text-amber-400" /> Agent defaults on the lead form.
          </p>
        )}
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete "${deleteTarget?.name}"?`}
        description="This lead source will no longer appear on the lead form. Leads already using it keep their name snapshot."
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Can>
  );
}