'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Shield, Plus, Trash2, Lock, Check, ArrowLeft, X } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { cn } from '@/lib/utils';

interface Permission {
    id: string;
    name: string;
    displayName: string;
    module: string;
    action: string;
}

interface Role {
    id: string;
    name: string;
    displayName: string;
    description: string | null;
    isSystem: boolean;
    permissions?: Permission[];
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export default function RolesPage() {
    const [roles, setRoles] = useState<Role[]>([]);
    const [permissions, setPermissions] = useState<Record<string, Permission[]>>({});
    const [loading, setLoading] = useState(true);
    const [selectedRole, setSelectedRole] = useState<Role | null>(null);
    const [showCreateModal, setShowCreateModal] = useState(false);

    useEffect(() => {
        fetchRoles();
        fetchPermissions();
    }, []);

    const fetchRoles = async () => {
        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const res = await fetch(`${API_URL}/roles`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setRoles(data);
            }
        } catch (error) {
            console.error('Failed to fetch roles:', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchPermissions = async () => {
        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const res = await fetch(`${API_URL}/roles/permissions`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setPermissions(data);
            }
        } catch (error) {
            console.error('Failed to fetch permissions:', error);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Are you sure you want to delete this role?')) return;
        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const res = await fetch(`${API_URL}/roles/${id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!res.ok) {
                const data = await res.json();
                alert(data.message || 'Failed to delete role');
                return;
            }
            if (selectedRole?.id === id) {
                setSelectedRole(null);
            }
            fetchRoles();
        } catch (error) {
            console.error('Failed to delete role:', error);
        }
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-4">
                    <Link href="/settings" className="p-2 rounded-lg hover:bg-muted transition-colors">
                        <ArrowLeft className="h-5 w-5" />
                    </Link>
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight">Roles & Permissions</h1>
                        <p className="text-muted-foreground text-sm">Manage roles and their access permissions</p>
                    </div>
                </div>
                <Button onClick={() => setShowCreateModal(true)} className="gap-2">
                    <Plus className="h-4 w-4" />
                    Add Role
                </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Roles List */}
                <div className="surface-panel card-shadow">
                    <div className="p-4 border-b">
                        <h2 className="font-semibold flex items-center gap-2">
                            <Shield className="h-4 w-4" />
                            Roles
                        </h2>
                    </div>
                    <div className="p-3">
                        {loading ? (
                            <div className="text-center py-4 text-muted-foreground text-sm">Loading...</div>
                        ) : (
                            <div className="space-y-2">
                                {roles.map((role) => (
                                    <div
                                        key={role.id}
                                        className={cn(
                                            'p-3 rounded-lg border cursor-pointer transition-all',
                                            selectedRole?.id === role.id
                                                ? 'bg-primary/5 border-primary'
                                                : 'hover:bg-muted/50 border-transparent'
                                        )}
                                        onClick={() => setSelectedRole(role)}
                                    >
                                        <div className="flex items-center justify-between">
                                            <div className="flex-1 min-w-0">
                                                <div className="font-medium flex items-center gap-2">
                                                    <span className="truncate">{role.displayName}</span>
                                                    {role.isSystem && (
                                                        <Lock className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                                    )}
                                                </div>
                                                <div className="text-xs text-muted-foreground">{role.name}</div>
                                            </div>
                                            {!role.isSystem && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={(e) => { e.stopPropagation(); handleDelete(role.id); }}
                                                    className="h-7 w-7 p-0 text-destructive hover:text-destructive flex-shrink-0"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            )}
                                        </div>
                                        {role.description && (
                                            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{role.description}</p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Permissions View */}
                <div className="surface-panel card-shadow lg:col-span-2">
                    <div className="p-4 border-b">
                        <h2 className="font-semibold flex items-center gap-2">
                            <Lock className="h-4 w-4" />
                            {selectedRole ? `Permissions for ${selectedRole.displayName}` : 'Select a Role'}
                        </h2>
                    </div>
                    <div className="p-4">
                        {selectedRole ? (
                            <div className="space-y-4">
                                {Object.entries(permissions).map(([module, perms]) => (
                                    <div key={module} className="rounded-lg border p-4">
                                        <h3 className="font-medium capitalize mb-3 flex items-center gap-2">
                                            <span className="w-2 h-2 rounded-full bg-primary" />
                                            {module}
                                        </h3>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                                            {perms.map((perm) => {
                                                const hasPermission = selectedRole.permissions?.some(p => p.id === perm.id);
                                                return (
                                                    <div
                                                        key={perm.id}
                                                        className={cn(
                                                            'flex items-center gap-2 px-3 py-2 rounded-lg text-sm',
                                                            hasPermission
                                                                ? 'bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-400'
                                                                : 'bg-muted/50 text-muted-foreground'
                                                        )}
                                                    >
                                                        {hasPermission ? (
                                                            <Check className="h-4 w-4 flex-shrink-0" />
                                                        ) : (
                                                            <X className="h-4 w-4 flex-shrink-0 opacity-50" />
                                                        )}
                                                        <span className="truncate">{perm.displayName}</span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="text-center py-12 text-muted-foreground">
                                <Shield className="h-12 w-12 mx-auto mb-4 opacity-30" />
                                <p>Select a role to view its permissions</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Create Role Modal */}
            <Modal
                isOpen={showCreateModal}
                onClose={() => setShowCreateModal(false)}
                title="Create New Role"
                size="xl"
            >
                <RoleForm
                    permissions={permissions}
                    onClose={() => setShowCreateModal(false)}
                    onSave={() => { fetchRoles(); setShowCreateModal(false); }}
                />
            </Modal>
        </div>
    );
}

function RoleForm({
    permissions,
    onClose,
    onSave
}: {
    permissions: Record<string, Permission[]>;
    onClose: () => void;
    onSave: () => void;
}) {
    const [formData, setFormData] = useState({
        name: '',
        displayName: '',
        description: '',
        permissionIds: [] as string[]
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setError('');

        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const res = await fetch(`${API_URL}/roles`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify(formData)
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.message || 'Failed to create role');
            }

            onSave();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create role');
        } finally {
            setSaving(false);
        }
    };

    const togglePermission = (permId: string) => {
        setFormData(prev => ({
            ...prev,
            permissionIds: prev.permissionIds.includes(permId)
                ? prev.permissionIds.filter(id => id !== permId)
                : [...prev.permissionIds, permId]
        }));
    };

    const toggleModule = (module: string, perms: Permission[]) => {
        const permIds = perms.map(p => p.id);
        const allSelected = permIds.every(id => formData.permissionIds.includes(id));

        setFormData(prev => ({
            ...prev,
            permissionIds: allSelected
                ? prev.permissionIds.filter(id => !permIds.includes(id))
                : [...new Set([...prev.permissionIds, ...permIds])]
        }));
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
                <div className="bg-destructive/10 text-destructive p-3 rounded-lg text-sm">
                    {error}
                </div>
            )}

            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium mb-1.5">Role Name (System)</label>
                    <Input
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value.toLowerCase().replace(/\s+/g, '_') })}
                        placeholder="e.g. sales_manager"
                        required
                    />
                </div>
                <div>
                    <label className="block text-sm font-medium mb-1.5">Display Name</label>
                    <Input
                        value={formData.displayName}
                        onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
                        placeholder="e.g. Sales Manager"
                        required
                    />
                </div>
            </div>

            <div>
                <label className="block text-sm font-medium mb-1.5">Description</label>
                <Input
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Brief description of this role"
                />
            </div>

            <div>
                <label className="block text-sm font-medium mb-2">Permissions</label>
                <div className="space-y-3 max-h-64 overflow-y-auto border rounded-lg p-3">
                    {Object.entries(permissions).map(([module, perms]) => {
                        const permIds = perms.map(p => p.id);
                        const allSelected = permIds.every(id => formData.permissionIds.includes(id));
                        const someSelected = permIds.some(id => formData.permissionIds.includes(id));

                        return (
                            <div key={module}>
                                <label className="flex items-center gap-2 cursor-pointer mb-2">
                                    <input
                                        type="checkbox"
                                        checked={allSelected}
                                        ref={(el) => { if (el) el.indeterminate = someSelected && !allSelected; }}
                                        onChange={() => toggleModule(module, perms)}
                                        className="rounded"
                                    />
                                    <span className="font-medium text-sm capitalize">{module}</span>
                                </label>
                                <div className="grid grid-cols-2 gap-1.5 pl-6">
                                    {perms.map(perm => (
                                        <label key={perm.id} className="flex items-center gap-2 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={formData.permissionIds.includes(perm.id)}
                                                onChange={() => togglePermission(perm.id)}
                                                className="rounded"
                                            />
                                            <span className="text-sm">{perm.displayName}</span>
                                        </label>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t">
                <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                <Button type="submit" disabled={saving}>
                    {saving ? 'Creating...' : 'Create Role'}
                </Button>
            </div>
        </form>
    );
}
