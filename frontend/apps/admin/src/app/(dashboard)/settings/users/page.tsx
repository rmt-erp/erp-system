'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Users, Plus, Edit, Trash2, Mail, Phone, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';

interface User {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    avatarUrl: string | null;
    isActive: boolean;
    isEmailVerified: boolean;
    createdAt: string;
    userRoles: { role: { id: string; name: string; displayName: string } }[];
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export default function UsersPage() {
    const [users, setUsers] = useState<User[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [showModal, setShowModal] = useState(false);
    const [editingUser, setEditingUser] = useState<User | null>(null);

    useEffect(() => {
        fetchUsers();
    }, []);

    const fetchUsers = async () => {
        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const res = await fetch(`${API_URL}/users`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setUsers(data);
            }
        } catch (error) {
            console.error('Failed to fetch users:', error);
        } finally {
            setLoading(false);
        }
    };

    const filteredUsers = users.filter(user =>
        user.email.toLowerCase().includes(search.toLowerCase()) ||
        `${user.firstName} ${user.lastName}`.toLowerCase().includes(search.toLowerCase())
    );

    const handleDelete = async (id: string) => {
        if (!confirm('Are you sure you want to delete this user?')) return;
        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            await fetch(`${API_URL}/users/${id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });
            fetchUsers();
        } catch (error) {
            console.error('Failed to delete user:', error);
        }
    };

    const openEditModal = (user: User) => {
        setEditingUser(user);
        setShowModal(true);
    };

    const openCreateModal = () => {
        setEditingUser(null);
        setShowModal(true);
    };

    const closeModal = () => {
        setShowModal(false);
        setEditingUser(null);
    };

    return (
        <div className="space-y-6 max-w-6xl">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-4">
                    <Link href="/settings" className="p-2 rounded-lg hover:bg-muted transition-colors">
                        <ArrowLeft className="h-5 w-5" />
                    </Link>
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight">User Management</h1>
                        <p className="text-muted-foreground text-sm">Manage system users and their roles</p>
                    </div>
                </div>
                <Button onClick={openCreateModal} className="gap-2">
                    <Plus className="h-4 w-4" />
                    Add User
                </Button>
            </div>

            {/* Users Table */}
            <div className="rounded-xl border bg-card card-shadow">
                <div className="p-4 border-b">
                    <div className="relative max-w-sm">
                        <Users className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Search users..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="pl-9"
                        />
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr className="border-b bg-muted/30">
                                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">User</th>
                                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Email</th>
                                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Roles</th>
                                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Status</th>
                                <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr>
                                    <td colSpan={5} className="py-8 text-center text-muted-foreground">
                                        <div className="flex items-center justify-center gap-2">
                                            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                            Loading users...
                                        </div>
                                    </td>
                                </tr>
                            ) : filteredUsers.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="py-8 text-center text-muted-foreground">
                                        No users found
                                    </td>
                                </tr>
                            ) : (
                                filteredUsers.map((user) => (
                                    <tr key={user.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                                        <td className="py-3 px-4">
                                            <div className="flex items-center gap-3">
                                                <Avatar
                                                    src={user.avatarUrl}
                                                    fallback={`${user.firstName} ${user.lastName}`}
                                                    size="md"
                                                />
                                                <div>
                                                    <div className="font-medium">{user.firstName} {user.lastName}</div>
                                                    {user.phone && (
                                                        <div className="text-xs text-muted-foreground flex items-center gap-1">
                                                            <Phone className="h-3 w-3" />
                                                            {user.phone}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-3 px-4">
                                            <div className="flex items-center gap-2">
                                                <Mail className="h-4 w-4 text-muted-foreground" />
                                                <span className="text-sm">{user.email}</span>
                                                {user.isEmailVerified && (
                                                    <Badge variant="outline" className="border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">Verified</Badge>
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-3 px-4">
                                            <div className="flex flex-wrap gap-1">
                                                {user.userRoles?.map((ur) => (
                                                    <Badge key={ur.role.id} variant="outline" className="border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300">
                                                        {ur.role.displayName}
                                                    </Badge>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="py-3 px-4">
                                            <Badge
                                                variant="outline"
                                                className={user.isActive
                                                    ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                                    : 'border-destructive/20 bg-destructive/10 text-destructive'}
                                            >
                                                {user.isActive ? 'Active' : 'Inactive'}
                                            </Badge>
                                        </td>
                                        <td className="py-3 px-4">
                                            <div className="flex items-center gap-1">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => openEditModal(user)}
                                                    className="h-8 w-8 p-0"
                                                >
                                                    <Edit className="h-4 w-4" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleDelete(user.id)}
                                                    className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* User Form Modal */}
            <Modal
                isOpen={showModal}
                onClose={closeModal}
                title={editingUser ? 'Edit User' : 'Create User'}
                size="lg"
            >
                <UserForm
                    user={editingUser}
                    onClose={closeModal}
                    onSave={() => { fetchUsers(); closeModal(); }}
                />
            </Modal>
        </div>
    );
}

function UserForm({ user, onClose, onSave }: { user: User | null; onClose: () => void; onSave: () => void }) {
    const [formData, setFormData] = useState({
        email: user?.email || '',
        firstName: user?.firstName || '',
        lastName: user?.lastName || '',
        phone: user?.phone || '',
        password: '',
        roleIds: user?.userRoles?.map(ur => ur.role.id) || []
    });
    const [roles, setRoles] = useState<{ id: string; name: string; displayName: string }[]>([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        fetchRoles();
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
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setError('');

        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const url = user ? `${API_URL}/users/${user.id}` : `${API_URL}/users`;
            const method = user ? 'PATCH' : 'POST';

            const payload = user
                ? { firstName: formData.firstName, lastName: formData.lastName, phone: formData.phone, roleIds: formData.roleIds }
                : { ...formData };

            const res = await fetch(url, {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.message || 'Failed to save user');
            }

            onSave();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to save user');
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
                <div className="bg-destructive/10 text-destructive p-3 rounded-lg text-sm">
                    {error}
                </div>
            )}

            {!user && (
                <div>
                    <label className="block text-sm font-medium mb-1.5">Email</label>
                    <Input
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        required
                    />
                </div>
            )}

            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium mb-1.5">First Name</label>
                    <Input
                        value={formData.firstName}
                        onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                        required
                    />
                </div>
                <div>
                    <label className="block text-sm font-medium mb-1.5">Last Name</label>
                    <Input
                        value={formData.lastName}
                        onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                        required
                    />
                </div>
            </div>

            <div>
                <label className="block text-sm font-medium mb-1.5">Phone</label>
                <Input
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                />
            </div>

            {!user && (
                <div>
                    <label className="block text-sm font-medium mb-1.5">Password</label>
                    <Input
                        type="password"
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        required
                    />
                </div>
            )}

            <div>
                <label className="block text-sm font-medium mb-1.5">Roles</label>
                <div className="space-y-2 max-h-32 overflow-y-auto border rounded-lg p-3">
                    {roles.map(role => (
                        <label key={role.id} className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={formData.roleIds.includes(role.id)}
                                onChange={(e) => {
                                    if (e.target.checked) {
                                        setFormData({ ...formData, roleIds: [...formData.roleIds, role.id] });
                                    } else {
                                        setFormData({ ...formData, roleIds: formData.roleIds.filter(id => id !== role.id) });
                                    }
                                }}
                                className="rounded"
                            />
                            <span className="text-sm">{role.displayName}</span>
                        </label>
                    ))}
                </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t">
                <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                <Button type="submit" disabled={saving}>
                    {saving ? 'Saving...' : (user ? 'Update' : 'Create')}
                </Button>
            </div>
        </form>
    );
}
