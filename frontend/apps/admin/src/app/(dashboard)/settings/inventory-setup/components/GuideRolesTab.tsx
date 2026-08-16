'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Compass, Loader2, X, GripVertical, Users, Check, Pencil } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { cn } from '@/lib/utils';
import { usePermission } from '@/hooks/use-permission';
import { toast } from 'sonner';
import {
  useGuideRoles,
  useCreateGuideRole,
  useDeleteGuideRole,
  useUpdateGuideRole,
} from '@/lib/api/inventory';
import type { GuideRole } from '@/lib/api/inventory';
import { useDragOrder, TabPage } from './UIPrimitives';

// ── Main Tab ──────────────────────────────────────────────────────────────────

export function GuideRolesTab() {
  const canManageFromRole = usePermission('inventory.lookups.guideRoles.manage');
  const canManageFromSettings = usePermission('settings.manage');
  const canManage = canManageFromRole || canManageFromSettings;
  const guideRoles = useGuideRoles();
  const createGR   = useCreateGuideRole();
  const deleteGR   = useDeleteGuideRole();
  const updateGR   = useUpdateGuideRole();

  const [newName,    setNewName]    = useState('');
  const [newMinCap,  setNewMinCap]  = useState('');
  const [newMaxCap,  setNewMaxCap]  = useState('');
  const [adding,     setAdding]     = useState(false);
  const [localItems, setLocalItems] = useState<GuideRole[] | null>(null);

  useEffect(() => { setLocalItems(null); }, [guideRoles.data]);

  const displayItems = localItems ?? guideRoles.data ?? [];

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setAdding(true);
    try {
      const minCapacity = newMinCap !== '' ? Number(newMinCap) : undefined;
      const maxCapacity = newMaxCap !== '' ? Number(newMaxCap) : undefined;
      await createGR.mutateAsync({ name: newName.trim(), minCapacity, maxCapacity });
      setNewName('');
      setNewMinCap('');
      setNewMaxCap('');
      toast.success('Guide role added');
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : 'Failed to add');
    } finally {
      setAdding(false);
    }
  };

  const handleReorder = useCallback(
    async (reordered: GuideRole[]) => {
      setLocalItems(reordered);
      try {
        await Promise.all(
          reordered.map((item, idx) => updateGR.mutateAsync({ id: item.id, sortOrder: idx })),
        );
      } catch {
        setLocalItems(null);
        toast.error('Failed to save order');
      }
    },
    [updateGR],
  );

  const handleUpdate = useCallback(
    async (id: string, patch: { name?: string; minCapacity?: number | null; maxCapacity?: number | null }) => {
      setLocalItems(prev => {
        const base = prev ?? guideRoles.data ?? [];
        return base.map(item => (item.id === id ? { ...item, ...patch } : item));
      });
      try {
        await updateGR.mutateAsync({ id, ...patch });
      } catch {
        setLocalItems(null);
        toast.error('Failed to update');
      }
    },
    [updateGR, guideRoles.data],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      try {
        await deleteGR.mutateAsync(id);
        toast.success('Deleted');
      } catch {
        toast.error('Failed to delete');
      }
    },
    [deleteGR],
  );

  const { onDragStart, onDrop } = useDragOrder(displayItems, handleReorder);

  return (
    <TabPage
      title="Guide Roles"
      description="Define roles that guides can hold — e.g. Lead Guide, Assistant Guide, Trekking Guide. Click any row to edit inline."
    >
      {/* ── Add form ── */}
      <div className="flex gap-2">
        <Input
          placeholder="Role name, e.g. Lead Guide…"
          value={newName}
          onChange={e => setNewName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
          className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white flex-1"
        />
        <Input
          type="number"
          min={1}
          placeholder="Min capacity"
          value={newMinCap}
          onChange={e => setNewMinCap(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
          className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white w-36"
        />
        <Input
          type="number"
          min={1}
          placeholder="Max capacity"
          value={newMaxCap}
          onChange={e => setNewMaxCap(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
          className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white w-36"
        />
        <Can permissions={['inventory.lookups.guideRoles.manage', 'settings.manage']}>
          <Button
            size="sm"
            onClick={handleAdd}
            disabled={adding || !newName.trim()}
            className="h-9 px-5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg shrink-0"
          >
            {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Add'}
          </Button>
        </Can>
      </div>

      {/* ── List ── */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        {guideRoles.isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : displayItems.length === 0 ? (
          <div className="flex flex-col items-center py-14 gap-3 bg-slate-50/60">
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
              <Compass className="w-5 h-5 text-slate-400" strokeWidth={1.5} />
            </div>
            <p className="text-sm font-medium text-slate-500">No guide roles defined yet</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {/* Column header */}
            <div className="flex items-center gap-3 px-4 py-2 bg-slate-50 border-b border-slate-100">
              <span className="w-4 shrink-0" />
              <span className="flex-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Role Name
              </span>
              <span className="w-32 text-right text-[10px] font-bold uppercase tracking-widest text-slate-400 pr-1">
                Min Cap
              </span>
              <span className="w-32 text-right text-[10px] font-bold uppercase tracking-widest text-slate-400 pr-1">
                Max Cap
              </span>
              <span className="w-7 shrink-0" />
            </div>

            {displayItems.map(item => (
              <GuideRoleRow
                key={item.id}
                item={item}
                canManage={canManage}
                onDragStart={onDragStart}
                onDrop={onDrop}
                onDelete={handleDelete}
                onUpdate={handleUpdate}
              />
            ))}
          </div>
        )}
      </div>

      {displayItems.length > 0 && (
        <p className="text-[11px] text-slate-400 flex items-center gap-1">
          <GripVertical className="w-3 h-3" /> Drag rows to reorder · Click name or capacity to edit
        </p>
      )}
    </TabPage>
  );
}

// ── Capacity cell (reusable for min/max) ──────────────────────────────────────

function CapacityCell({
  value,
  canManage,
  label,
  onCommit,
}: {
  value: number | null;
  canManage: boolean;
  label: string;
  onCommit: (next: number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [raw, setRaw]         = useState(value != null ? String(value) : '');
  const inputRef              = useRef<HTMLInputElement>(null);

  useEffect(() => { setRaw(value != null ? String(value) : ''); }, [value]);
  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  const commit = () => {
    setEditing(false);
    const parsed = raw.trim() === '' ? null : parseInt(raw, 10);
    const next   = parsed != null && isNaN(parsed) ? null : parsed;
    onCommit(next);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1.5">
        <input
          ref={inputRef}
          type="number"
          min={1}
          value={raw}
          onChange={e => setRaw(e.target.value)}
          onBlur={commit}
          onKeyDown={e => {
            if (e.key === 'Enter')  commit();
            if (e.key === 'Escape') { setEditing(false); setRaw(value != null ? String(value) : ''); }
          }}
          placeholder="No limit"
          className="w-20 h-7 text-xs text-right font-mono border border-slate-300 rounded-lg px-2 bg-white focus:outline-none focus:ring-1 focus:ring-slate-400"
        />
        <button
          onMouseDown={e => { e.preventDefault(); commit(); }}
          className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-900 text-white hover:bg-slate-700 transition-colors shrink-0"
        >
          <Check className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={!canManage}
      onClick={() => canManage && setEditing(true)}
      className={cn(
        'flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs font-medium transition-colors',
        value != null
          ? 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
          : 'text-slate-300 border border-dashed border-slate-200 hover:text-slate-500 hover:bg-slate-50',
        !canManage && 'pointer-events-none',
      )}
    >
      <Users className="w-3 h-3 shrink-0" />
      {value != null ? (
        <span className="tabular-nums">{value}</span>
      ) : (
        <span className="italic">{label}</span>
      )}
    </button>
  );
}

// ── Row ───────────────────────────────────────────────────────────────────────

function GuideRoleRow({
  item,
  canManage,
  onDragStart,
  onDrop,
  onDelete,
  onUpdate,
}: {
  item: GuideRole;
  canManage: boolean;
  onDragStart: (id: string) => void;
  onDrop: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdate: (id: string, patch: { name?: string; minCapacity?: number | null; maxCapacity?: number | null }) => void;
}) {
  const [editingName, setEditingName] = useState(false);
  const [nameVal,     setNameVal]     = useState(item.name);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setNameVal(item.name); }, [item.name]);
  useEffect(() => { if (editingName) nameRef.current?.focus(); }, [editingName]);

  const commitName = () => {
    setEditingName(false);
    const trimmed = nameVal.trim();
    if (!trimmed) { setNameVal(item.name); return; }
    if (trimmed !== item.name) onUpdate(item.id, { name: trimmed });
  };

  return (
    <div
      draggable={canManage}
      onDragStart={() => onDragStart(item.id)}
      onDragOver={e => e.preventDefault()}
      onDrop={() => onDrop(item.id)}
      className={cn(
        'flex items-center gap-3 px-4 py-2.5 bg-white group transition-colors',
        canManage && 'cursor-grab active:cursor-grabbing hover:bg-slate-50',
      )}
    >
      {/* Drag handle */}
      {canManage && (
        <GripVertical className="w-4 h-4 text-slate-300 shrink-0 group-hover:text-slate-400 transition-colors" />
      )}

      {/* ── Name cell ── */}
      <div className="flex-1 flex items-center gap-1.5 min-w-0">
        {editingName ? (
          <div className="flex items-center gap-1.5 flex-1">
            <input
              ref={nameRef}
              value={nameVal}
              onChange={e => setNameVal(e.target.value)}
              onBlur={commitName}
              onKeyDown={e => {
                if (e.key === 'Enter')  commitName();
                if (e.key === 'Escape') { setEditingName(false); setNameVal(item.name); }
              }}
              className="flex-1 h-7 text-sm font-medium text-slate-800 border border-slate-300 rounded-lg px-2.5 bg-white focus:outline-none focus:ring-1 focus:ring-slate-400"
            />
            <button
              onMouseDown={e => { e.preventDefault(); commitName(); }}
              className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-900 text-white hover:bg-slate-700 transition-colors shrink-0"
            >
              <Check className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!canManage}
            onClick={() => canManage && setEditingName(true)}
            className={cn(
              'flex items-center gap-1.5 group/name text-left min-w-0',
              canManage && 'hover:text-slate-600 cursor-text',
            )}
          >
            <span className="text-sm text-slate-700 font-medium truncate">{item.name}</span>
            {canManage && (
              <Pencil className="w-3 h-3 text-slate-300 group-hover/name:text-slate-400 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
            )}
          </button>
        )}
      </div>

      {/* ── Min Capacity cell ── */}
      <div className="w-32 flex justify-end items-center">
        <CapacityCell
          value={item.minCapacity}
          canManage={canManage}
          label="Set min"
          onCommit={next => {
            if (next !== item.minCapacity) onUpdate(item.id, { minCapacity: next });
          }}
        />
      </div>

      {/* ── Max Capacity cell ── */}
      <div className="w-32 flex justify-end items-center">
        <CapacityCell
          value={item.maxCapacity}
          canManage={canManage}
          label="Set max"
          onCommit={next => {
            if (next !== item.maxCapacity) onUpdate(item.id, { maxCapacity: next });
          }}
        />
      </div>

      {/* Delete */}
      <Can permissions={['inventory.lookups.guideRoles.manage', 'settings.manage']}>
        <button
          onClick={() => onDelete(item.id)}
          className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </Can>
    </div>
  );
}