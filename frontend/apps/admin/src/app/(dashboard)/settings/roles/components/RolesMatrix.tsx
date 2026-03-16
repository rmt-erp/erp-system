'use client';

import React, { useState, useCallback, useMemo } from 'react';
import { useMatrix, useSaveBulkMatrix, useCreateRole, useDeleteRole, AccessLevel, ModuleAccess, RoleMatrix } from '@/lib/api/roles';
import { useAuth } from '@/hooks/use-auth';
import { toast } from 'sonner';
import {
    CheckSquare, Shield, Plus, Trash2,
    Save, RotateCcw, Info, Loader2, Lock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

// ── Constants ─────────────────────────────────────────────────────────────────

const MODULE_LABELS: Record<string, { label: string; description: string }> = {
    M0: { label: 'M0', description: 'Settings & Admin' },
    M1: { label: 'M1', description: 'Guides & Roster' },
    M2: { label: 'M2', description: 'CRM & Sales' },
    M3: { label: 'M3', description: 'Bookings' },
    M4: { label: 'M4', description: 'Finance' },
    M5: { label: 'M5', description: 'Operations' },
    M6: { label: 'M6', description: 'Reports' },
};

const LEVEL_CYCLE: AccessLevel[] = ['full', 'read', 'own', 'enter', 'none'];

const LEVEL_CONFIG: Record<AccessLevel, {
    label: string;
    short: string;
    bg: string;
    border: string;
    text: string;
    icon: React.ReactNode;
}> = {
    full: {
        label: 'Full',
        short: '✓',
        bg: 'bg-slate-900',
        border: 'border-slate-900',
        text: 'text-white',
        icon: <CheckSquare className="w-4 h-4" />,
    },
    read: {
        label: 'Read',
        short: 'R',
        bg: 'bg-white',
        border: 'border-slate-400',
        text: 'text-slate-700',
        icon: <span className="text-xs font-bold">R</span>,
    },
    own: {
        label: 'Own',
        short: 'O',
        bg: 'bg-white',
        border: 'border-slate-400',
        text: 'text-slate-600',
        icon: <span className="text-xs font-bold">O</span>,
    },
    enter: {
        label: 'Enter',
        short: 'E',
        bg: 'bg-white',
        border: 'border-slate-400',
        text: 'text-slate-600',
        icon: <span className="text-xs font-bold">E</span>,
    },
    none: {
        label: 'None',
        short: '—',
        bg: 'bg-slate-100',
        border: 'border-slate-300',
        text: 'text-slate-400',
        icon: <span className="text-xs font-bold">—</span>,
    },
};

const ROLE_COLORS = [
    'bg-slate-800',
    'bg-slate-600',
    'bg-slate-500',
    'bg-slate-500',
    'bg-slate-400',
    'bg-slate-400',
    'bg-slate-300',
    'bg-slate-300',
];

// ── Sub-components ────────────────────────────────────────────────────────────

function AccessCell({
    level,
    locked,       // super_admin row is always locked
    readOnly,     // entire page is read-only for non-super-admins
    onClick,
}: {
    level: AccessLevel;
    locked: boolean;
    readOnly: boolean;
    onClick: () => void;
}) {
    const cfg        = LEVEL_CONFIG[level];
    const interactive = !locked && !readOnly;

    return (
        <TooltipProvider delayDuration={300}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <button
                        onClick={interactive ? onClick : undefined}
                        disabled={!interactive}
                        className={cn(
                            'w-9 h-9 rounded-md border-2 flex items-center justify-center transition-all duration-150',
                            cfg.bg, cfg.border, cfg.text,
                            interactive
                                ? 'hover:scale-110 hover:shadow-md cursor-pointer active:scale-95'
                                : 'opacity-60 cursor-not-allowed',
                        )}
                        aria-label={`${cfg.label} access`}
                    >
                        {locked ? <Lock className="w-3 h-3 text-slate-400" /> : cfg.icon}
                    </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-xs">
                    {locked    ? 'Super Admin is locked'                  :
                     readOnly  ? 'Only Super Admin can edit permissions'  :
                                 `Click to cycle · Current: ${cfg.label}`}
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
    );
}

function LegendItem({ level }: { level: AccessLevel }) {
    const cfg = LEVEL_CONFIG[level];
    return (
        <div className="flex items-center gap-1.5">
            <div className={cn('w-5 h-5 rounded border-2 flex items-center justify-center text-[10px] font-bold', cfg.bg, cfg.border, cfg.text)}>
                {cfg.short}
            </div>
            <span className="text-xs text-slate-500">{cfg.label}</span>
        </div>
    );
}

function NewRoleDialog({
    open,
    onClose,
    onCreate,
    isLoading,
}: {
    open: boolean;
    onClose: () => void;
    onCreate: (name: string, displayName: string, description: string) => void;
    isLoading: boolean;
}) {
    const [name, setName]               = useState('');
    const [displayName, setDisplayName] = useState('');
    const [description, setDescription] = useState('');

    const handleSubmit = () => {
        if (!name.trim() || !displayName.trim()) return;
        onCreate(name.toLowerCase().replace(/\s+/g, '_'), displayName, description);
    };

    return (
        <Dialog open={open} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="font-semibold text-slate-900">Create New Role</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                    <div className="space-y-1.5">
                        <Label htmlFor="displayName">Display Name</Label>
                        <Input
                            id="displayName"
                            placeholder="e.g. Regional Manager"
                            value={displayName}
                            onChange={(e) => {
                                setDisplayName(e.target.value);
                                setName(e.target.value.toLowerCase().replace(/\s+/g, '_'));
                            }}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="name">
                            System Name <span className="text-slate-400 text-xs">(auto-generated)</span>
                        </Label>
                        <Input
                            id="name"
                            placeholder="regional_manager"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="font-mono text-sm"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="desc">Description</Label>
                        <Textarea
                            id="desc"
                            placeholder="Brief description of this role's responsibilities"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            rows={2}
                        />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>Cancel</Button>
                    <Button
                        onClick={handleSubmit}
                        disabled={!name || !displayName || isLoading}
                        className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white"
                    >
                        {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                        Create Role
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// ── Main Component ────────────────────────────────────────────────────────────

const CANONICAL_ROLES = [
    'super_admin',
    'operations_manager',
    'finance_manager',
    'sales_manager',
    'sales_agent',
    'guide_coordinator',
    'accountant',
    'read_only',
];

export default function RolesMatrix() {
    const { data: rawData, isLoading, isError } = useMatrix();
    const saveBulk  = useSaveBulkMatrix();
    const createRole = useCreateRole();
    const deleteRole = useDeleteRole();
    const { user }  = useAuth();

    const isSuperAdmin = user?.roles?.includes('super_admin') ?? false;

    const data = useMemo(() => {
        if (!rawData) return null;
        const filtered = CANONICAL_ROLES
            .map((name) => rawData.roles.find((r) => r.name === name))
            .filter(Boolean) as RoleMatrix[];
        return { ...rawData, roles: filtered };
    }, [rawData]);

    const [localMatrix, setLocalMatrix]     = useState<Record<string, Record<string, AccessLevel>>>({});
    const [isDirty, setIsDirty]             = useState(false);
    const [showNewRole, setShowNewRole]     = useState(false);
    const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);

    const effectiveMatrix = useMemo(() => {
        if (!data) return {};
        const base: Record<string, Record<string, AccessLevel>> = {};
        for (const role of data.roles) {
            base[role.id] = { ...role.modules, ...localMatrix[role.id] };
        }
        return base;
    }, [data, localMatrix]);

    const cycleLevel = useCallback((roleId: string, module: string) => {
        if (!isSuperAdmin) return; // extra guard — UI already prevents it
        setLocalMatrix((prev) => {
            const current = effectiveMatrix[roleId]?.[module] ?? 'none';
            const idx = LEVEL_CYCLE.indexOf(current);
            const next = LEVEL_CYCLE[(idx + 1) % LEVEL_CYCLE.length];
            return {
                ...prev,
                [roleId]: { ...(prev[roleId] ?? effectiveMatrix[roleId] ?? {}), [module]: next },
            };
        });
        setIsDirty(true);
    }, [effectiveMatrix, isSuperAdmin]);

    const handleReset = useCallback(() => {
        setLocalMatrix({});
        setIsDirty(false);
    }, []);

    const handleSave = useCallback(async () => {
        if (!data || !isSuperAdmin) return;
        const roles = data.roles
            .filter((role) => role.name !== 'super_admin')
            .map((role) => ({
                roleId: role.id,
                moduleAccess: Object.entries(effectiveMatrix[role.id] ?? {}).map(
                    ([module, level]) => ({ module, level }),
                ),
            }));
        try {
            await saveBulk.mutateAsync(roles);
            setLocalMatrix({});
            setIsDirty(false);
            toast.success('Access matrix saved successfully');
        } catch {
            toast.error('Failed to save matrix');
        }
    }, [data, effectiveMatrix, saveBulk, isSuperAdmin]);

    const handleCreateRole = useCallback(async (name: string, displayName: string, description: string) => {
        try {
            await createRole.mutateAsync({ name, displayName, description });
            setShowNewRole(false);
            toast.success(`Role "${displayName}" created`);
        } catch (e: any) {
            toast.error(e?.response?.data?.message ?? 'Failed to create role');
        }
    }, [createRole]);

    const handleDeleteRole = useCallback(async (roleId: string) => {
        try {
            await deleteRole.mutateAsync(roleId);
            setDeletingRoleId(null);
            toast.success('Role deleted');
        } catch (e: any) {
            toast.error(e?.response?.data?.message ?? 'Failed to delete role');
        }
    }, [deleteRole]);

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
            </div>
        );
    }

    if (isError || !data) {
        return (
            <div className="flex items-center justify-center min-h-[400px] text-slate-500">
                Failed to load roles matrix.
            </div>
        );
    }

    const modules = data.modules;
    const roles   = data.roles;

    return (
        <div className="min-h-screen bg-[#eef0f3] p-4 md:p-8">
            <div className="max-w-7xl mx-auto space-y-5">

                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Roles & Permissions</h1>
                        <p className="text-sm text-slate-500 mt-1">Section 2.4b · Module-level access matrix</p>
                    </div>

                    {/* Action buttons — only visible to super admin */}
                    {isSuperAdmin && (
                        <div className="flex items-center gap-2 flex-wrap">
                            {isDirty && (
                                <Button variant="outline" size="sm" onClick={handleReset} className="text-slate-600 border-slate-300">
                                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                                    Reset
                                </Button>
                            )}
                            <Button size="sm" variant="outline" onClick={() => setShowNewRole(true)} className="border-slate-300">
                                <Plus className="w-3.5 h-3.5 mr-1.5" />
                                New Role
                            </Button>
                            <Button
                                size="sm"
                                onClick={handleSave}
                                disabled={!isDirty || saveBulk.isPending}
                                className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white disabled:opacity-40"
                            >
                                {saveBulk.isPending
                                    ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                    : <Save className="w-3.5 h-3.5 mr-1.5" />
                                }
                                Save Matrix
                            </Button>
                        </div>
                    )}
                </div>

                {/* Read-only banner for non-super-admins */}
                {!isSuperAdmin && (
                    <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3">
                        <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                        <p className="text-sm text-slate-500">
                            You have read-only access to this page. Only a <span className="font-semibold text-slate-700">Super Admin</span> can modify role permissions.
                        </p>
                    </div>
                )}

                {/* Legend — only meaningful for super admin who can interact */}
                {isSuperAdmin && (
                    <div className="flex items-center gap-2 flex-wrap bg-[#eef3fb] border border-[#c3d5f0] rounded-lg px-4 py-2.5">
                        <Info className="w-4 h-4 text-[#5a87d0] shrink-0" />
                        <span className="text-xs text-[#2d5fa0] font-medium mr-2">Click any cell to cycle:</span>
                        {LEVEL_CYCLE.map((l, i) => (
                            <React.Fragment key={l}>
                                <LegendItem level={l} />
                                {i < LEVEL_CYCLE.length - 1 && (
                                    <span className="text-slate-300 text-xs">→</span>
                                )}
                            </React.Fragment>
                        ))}
                    </div>
                )}

                {/* Matrix Table */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">

                    {/* Mobile: card view */}
                    <div className="md:hidden divide-y divide-slate-100">
                        {roles.map((role, ri) => (
                            <div key={role.id} className="p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2.5">
                                        <div className={cn('w-2.5 h-2.5 rounded-full', ROLE_COLORS[ri % ROLE_COLORS.length])} />
                                        <div>
                                            <p className="font-semibold text-sm text-slate-900">{role.displayName}</p>
                                            <p className="text-xs text-slate-400">{role.description}</p>
                                        </div>
                                    </div>
                                    {isSuperAdmin && !role.isSystem && (
                                        <button
                                            onClick={() => setDeletingRoleId(role.id)}
                                            className="text-slate-300 hover:text-red-400 transition-colors p-1"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>
                                <div className="grid grid-cols-4 gap-2">
                                    {modules.map((mod) => (
                                        <div key={mod} className="flex flex-col items-center gap-1">
                                            <span className="text-[10px] text-slate-400 font-medium">{mod}</span>
                                            <AccessCell
                                                level={effectiveMatrix[role.id]?.[mod] ?? 'none'}
                                                locked={role.name === 'super_admin'}
                                                readOnly={!isSuperAdmin}
                                                onClick={() => cycleLevel(role.id, mod)}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Desktop: table view */}
                    <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-slate-200">
                                    <th className="text-left px-6 py-3.5 bg-slate-50">
                                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Role</span>
                                    </th>
                                    {modules.map((mod) => (
                                        <th key={mod} className="px-3 py-3.5 text-center bg-slate-50">
                                            <TooltipProvider>
                                                <Tooltip>
                                                    <TooltipTrigger>
                                                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-help">
                                                            {MODULE_LABELS[mod]?.label ?? mod}
                                                        </span>
                                                    </TooltipTrigger>
                                                    <TooltipContent>
                                                        <p className="text-xs">{MODULE_LABELS[mod]?.description}</p>
                                                    </TooltipContent>
                                                </Tooltip>
                                            </TooltipProvider>
                                        </th>
                                    ))}
                                    {/* Delete column — only shown to super admin */}
                                    {isSuperAdmin && <th className="px-4 py-3.5 bg-slate-50 w-12" />}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {roles.map((role, ri) => (
                                    <tr
                                        key={role.id}
                                        className="hover:bg-slate-50/60 transition-colors group"
                                    >
                                        {/* Role info */}
                                        <td className="px-6 py-3.5">
                                            <div className="flex items-center gap-3">
                                                <div className={cn('w-1.5 h-8 rounded-full shrink-0', ROLE_COLORS[ri % ROLE_COLORS.length])} />
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <p className="font-semibold text-slate-900 text-sm truncate">
                                                            {role.displayName}
                                                        </p>
                                                        {role.isSystem && (
                                                            <Badge variant="secondary" className="text-[10px] py-0 h-4 shrink-0">
                                                                system
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-slate-400 truncate max-w-[200px]">
                                                        {role.description}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>

                                        {/* Module cells */}
                                        {modules.map((mod) => (
                                            <td key={mod} className="px-3 py-3.5 text-center">
                                                <div className="flex justify-center">
                                                    <AccessCell
                                                        level={effectiveMatrix[role.id]?.[mod] ?? 'none'}
                                                        locked={role.name === 'super_admin'}
                                                        readOnly={!isSuperAdmin}
                                                        onClick={() => cycleLevel(role.id, mod)}
                                                    />
                                                </div>
                                            </td>
                                        ))}

                                        {/* Delete — only super admin sees this column */}
                                        {isSuperAdmin && (
                                            <td className="px-4 py-3.5 text-center">
                                                {role.name !== 'super_admin' && !role.isSystem && (
                                                    <button
                                                        onClick={() => setDeletingRoleId(role.id)}
                                                        className="p-1.5 rounded text-slate-300 hover:text-red-400 hover:bg-red-50 transition-all opacity-0 group-hover:opacity-100"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                    <span className="flex items-center gap-1.5">
                        <Lock className="w-3 h-3" />
                        Super Admin permissions are locked system-wide.
                    </span>
                    {isSuperAdmin && isDirty && (
                        <Button size="sm" variant="outline" onClick={handleReset} className="text-xs h-7 text-slate-500">
                            Reset to Defaults
                        </Button>
                    )}
                </div>
            </div>

            {/* New Role Dialog */}
            <NewRoleDialog
                open={showNewRole}
                onClose={() => setShowNewRole(false)}
                onCreate={handleCreateRole}
                isLoading={createRole.isPending}
            />

            {/* Delete Confirm Dialog */}
            <Dialog open={!!deletingRoleId} onOpenChange={() => setDeletingRoleId(null)}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="text-slate-900">Delete Role</DialogTitle>
                    </DialogHeader>
                    <p className="text-sm text-slate-500">
                        This will permanently delete the role and unassign it from all users. This action cannot be undone.
                    </p>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeletingRoleId(null)}>Cancel</Button>
                        <Button
                            variant="destructive"
                            onClick={() => deletingRoleId && handleDeleteRole(deletingRoleId)}
                            disabled={deleteRole.isPending}
                        >
                            {deleteRole.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Delete
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}