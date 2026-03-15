'use client';

import React, { useState, useCallback, useMemo } from 'react';
import { useMatrix, useSaveBulkMatrix, useCreateRole, useDeleteRole, AccessLevel, ModuleAccess, RoleMatrix } from '@/lib/api/roles';
import { useAuth } from '@/hooks/use-auth';
import { toast } from 'sonner';
import {
    CheckSquare, Square, Shield, ChevronDown, Plus, Trash2,
    Save, RotateCcw, Info, Loader2, X, Lock,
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
        border: 'border-amber-400',
        text: 'text-amber-600',
        icon: <span className="text-xs font-bold">O</span>,
    },
    enter: {
        label: 'Enter',
        short: 'E',
        bg: 'bg-white',
        border: 'border-violet-400',
        text: 'text-violet-600',
        icon: <span className="text-xs font-bold">E</span>,
    },
    none: {
        label: 'None',
        short: '—',
        bg: 'bg-white',
        border: 'border-slate-200',
        text: 'text-slate-300',
        icon: <span className="text-xs">—</span>,
    },
};

const ROLE_COLORS = [
    'bg-slate-800',
    'bg-blue-600',
    'bg-emerald-600',
    'bg-violet-600',
    'bg-amber-500',
    'bg-rose-600',
    'bg-slate-500',
    'bg-slate-400',
];

// ── Sub-components ────────────────────────────────────────────────────────────

function AccessCell({
    level,
    locked,
    onClick,
}: {
    level: AccessLevel;
    locked: boolean;
    onClick: () => void;
}) {
    const cfg = LEVEL_CONFIG[level];

    return (
        <TooltipProvider delayDuration={300}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <button
                        onClick={locked ? undefined : onClick}
                        disabled={locked}
                        className={cn(
                            'w-9 h-9 rounded-md border-2 flex items-center justify-center transition-all duration-150',
                            cfg.bg, cfg.border, cfg.text,
                            locked
                                ? 'opacity-70 cursor-not-allowed'
                                : 'hover:scale-110 hover:shadow-md cursor-pointer active:scale-95',
                        )}
                        aria-label={`${cfg.label} access`}
                    >
                        {locked ? <Lock className="w-3 h-3 text-slate-400" /> : cfg.icon}
                    </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-xs">
                    {locked ? 'Super Admin is locked' : `Click to cycle · Current: ${cfg.label}`}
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
    const [name, setName] = useState('');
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
                        <Label htmlFor="name">System Name <span className="text-slate-400 text-xs">(auto-generated)</span></Label>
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
                        className="bg-slate-900 hover:bg-slate-800 text-white"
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

// The 8 canonical roles from section 2.4 — filter out anything else stored in DB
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
    const saveBulk = useSaveBulkMatrix();
    const createRole = useCreateRole();
    const deleteRole = useDeleteRole();
    const { user } = useAuth();

    const isSuperAdmin = user?.roles?.includes('super_admin') ?? false;

    // Filter to only the 8 canonical roles, preserving order
    const data = useMemo(() => {
        if (!rawData) return null;
        const filtered = CANONICAL_ROLES
            .map((name) => rawData.roles.find((r) => r.name === name))
            .filter(Boolean) as RoleMatrix[];
        return { ...rawData, roles: filtered };
    }, [rawData]);

    // Local matrix state — keyed by roleId → module → level
    const [localMatrix, setLocalMatrix] = useState<Record<string, Record<string, AccessLevel>>>({});
    const [isDirty, setIsDirty] = useState(false);
    const [showNewRole, setShowNewRole] = useState(false);
    const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);

    // Initialise local state from server data
    const effectiveMatrix = useMemo(() => {
        if (!data) return {};
        const base: Record<string, Record<string, AccessLevel>> = {};
        for (const role of data.roles) {
            base[role.id] = { ...role.modules, ...localMatrix[role.id] };
        }
        return base;
    }, [data, localMatrix]);

    const cycleLevel = useCallback((roleId: string, module: string) => {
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
    }, [effectiveMatrix]);

    const handleReset = useCallback(() => {
        setLocalMatrix({});
        setIsDirty(false);
    }, []);

    const handleSave = useCallback(async () => {
        if (!data) return;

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
    }, [data, effectiveMatrix, saveBulk]);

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

    // ── Render ──────────────────────────────────────────────────────────────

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
    const roles = data.roles;

    return (
        <div className="min-h-screen bg-slate-50 p-4 md:p-8 font-sans">
            <div className="max-w-7xl mx-auto space-y-6">

                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Roles & Permissions</h1>
                        <p className="text-sm text-slate-500 mt-0.5">
                            Section 2.4b · Click any cell to cycle permission level
                        </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        {isDirty && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleReset}
                                className="text-slate-600"
                            >
                                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                                Reset
                            </Button>
                        )}
                        {isSuperAdmin && (
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setShowNewRole(true)}
                                className="border-slate-300"
                            >
                                <Plus className="w-3.5 h-3.5 mr-1.5" />
                                New Role
                            </Button>
                        )}
                        <Button
                            size="sm"
                            onClick={handleSave}
                            disabled={!isDirty || saveBulk.isPending}
                            className="bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-40"
                        >
                            {saveBulk.isPending
                                ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                : <Save className="w-3.5 h-3.5 mr-1.5" />
                            }
                            Save Matrix
                        </Button>
                    </div>
                </div>

                {/* Legend */}
                <div className="flex items-center gap-2 flex-wrap bg-blue-50 border border-blue-100 rounded-lg px-4 py-2.5">
                    <Info className="w-4 h-4 text-blue-500 shrink-0" />
                    <span className="text-xs text-blue-700 font-medium mr-2">
                        Click any cell to cycle:
                    </span>
                    {LEVEL_CYCLE.map((l, i) => (
                        <React.Fragment key={l}>
                            <LegendItem level={l} />
                            {i < LEVEL_CYCLE.length - 1 && (
                                <span className="text-slate-300 text-xs">→</span>
                            )}
                        </React.Fragment>
                    ))}
                </div>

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
                                    {!role.isSystem && isSuperAdmin && (
                                        <button
                                            onClick={() => setDeletingRoleId(role.id)}
                                            className="text-slate-300 hover:text-rose-500 transition-colors p-1"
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
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="text-left px-5 py-3.5 font-semibold text-slate-700 w-64">
                                        Role
                                    </th>
                                    {modules.map((mod) => (
                                        <th key={mod} className="px-3 py-3.5 text-center">
                                            <TooltipProvider>
                                                <Tooltip>
                                                    <TooltipTrigger>
                                                        <span className="font-semibold text-slate-700 cursor-help">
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
                                    <th className="px-4 py-3.5 text-center font-semibold text-slate-700">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {roles.map((role, ri) => (
                                    <tr
                                        key={role.id}
                                        className="hover:bg-slate-50/70 transition-colors group"
                                    >
                                        {/* Role info */}
                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-3">
                                                <div className={cn('w-2 h-8 rounded-full shrink-0', ROLE_COLORS[ri % ROLE_COLORS.length])} />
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
                                                        onClick={() => cycleLevel(role.id, mod)}
                                                    />
                                                </div>
                                            </td>
                                        ))}

                                        {/* Actions */}
                                        <td className="px-4 py-3.5 text-center">
                                            {role.name === 'super_admin' ? (
                                                <span className="text-xs text-slate-300 flex items-center justify-center gap-1">
                                                    <Lock className="w-3 h-3" /> Locked
                                                </span>
                                            ) : (
                                                <div className="flex items-center justify-center gap-1">
                                                    {isSuperAdmin && !role.isSystem && (
                                                        <button
                                                            onClick={() => setDeletingRoleId(role.id)}
                                                            className="p-1.5 rounded text-slate-300 hover:text-rose-500 hover:bg-rose-50 transition-all opacity-0 group-hover:opacity-100"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                    <span className="text-xs text-slate-400">Edit</span>
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Footer note */}
                <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                    <span className="flex items-center gap-1.5">
                        <Lock className="w-3 h-3" />
                        Super Admin permissions are locked.
                    </span>
                    {isDirty && (
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={handleReset}
                            className="text-xs h-7 text-slate-500"
                        >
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