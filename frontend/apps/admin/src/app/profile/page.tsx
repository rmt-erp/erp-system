'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    User,
    Camera,
    Save,
    Mail,
    ArrowLeft,
    Eye,
    EyeOff,
    Shield,
    Send,
    CheckCircle2,
    AlertCircle,
    Phone,
    PenLine,
} from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { GmailSenderCard } from './GmailSenderCard';
import { SignatureCard } from './SignatureCard';

interface UserProfile {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    avatarUrl: string | null;
    isEmailVerified: boolean;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** Phone is optional, but when filled in it must be exactly 10 digits. */
const PHONE_REGEX = /^\d{10}$/;
const PHONE_ERROR = 'Phone number must be exactly 10 digits';

const NAV_ITEMS = [
    { href: '#personal', label: 'Personal Information', icon: User },
    { href: '#email-sending', label: 'Email Sending', icon: Send },
    { href: '#email-signature', label: 'Email Signature', icon: PenLine },
    { href: '#security', label: 'Security', icon: Shield },
];

export default function ProfilePage() {
    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [showPassword, setShowPassword] = useState({ old: false, new: false, confirm: false });

    const [formData, setFormData] = useState({
        firstName: '',
        lastName: '',
        phone: ''
    });

    const [passwords, setPasswords] = useState({
        oldPassword: '',
        newPassword: '',
        confirmPassword: ''
    });

    useEffect(() => {
        fetchProfile();
    }, []);

    const fetchProfile = async () => {
        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const res = await fetch(`${API_URL}/auth/profile`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) {
                const json = await res.json();
                // The API wraps every response as { success, statusCode, data, timestamp }
                // (apiClient unwraps it, but this page uses raw fetch) - so read the
                // real profile from `data`, otherwise profile.id is undefined and the
                // save call goes to /users/undefined (-> "uuid is expected").
                const data: UserProfile =
                    json && typeof json === 'object' && 'success' in json && 'data' in json ? json.data : json;
                setProfile(data);
                setFormData({
                    firstName: data.firstName ?? '',
                    lastName: data.lastName ?? '',
                    phone: data.phone || ''
                });
            }
        } catch (error) {
            console.error('Failed to fetch profile:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleUpdateProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        setMessage(null);

        const phone = formData.phone.trim();
        if (phone && !PHONE_REGEX.test(phone)) {
            setMessage({ type: 'error', text: PHONE_ERROR });
            return;
        }

        setSaving(true);

        try {
            if (!profile?.id) {
                throw new Error('Profile not loaded yet. Please refresh the page and try again.');
            }
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            // Self-service endpoint: acts on the signed-in user only and needs no
            // `users.manage` permission (that one is for editing OTHER people).
            const res = await fetch(`${API_URL}/users/me`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    firstName: formData.firstName.trim(),
                    lastName: formData.lastName.trim(),
                    phone: formData.phone.trim()
                })
            });

            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(
                    (Array.isArray(data.message) ? data.message.join(', ') : data.message) || 'Failed to update profile'
                );
            }

            setMessage({ type: 'success', text: 'Profile updated successfully!' });
            fetchProfile();
        } catch (err) {
            setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update profile' });
        } finally {
            setSaving(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();

        if (passwords.newPassword !== passwords.confirmPassword) {
            setMessage({ type: 'error', text: 'Passwords do not match' });
            return;
        }

        setSaving(true);
        setMessage(null);

        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const res = await fetch(`${API_URL}/users/me/change-password`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    oldPassword: passwords.oldPassword,
                    newPassword: passwords.newPassword
                })
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.message || 'Failed to change password');
            }

            setMessage({ type: 'success', text: 'Password changed successfully!' });
            setPasswords({ oldPassword: '', newPassword: '', confirmPassword: '' });
        } catch (err) {
            setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to change password' });
        } finally {
            setSaving(false);
        }
    };

    const handleAvatarUpload = async (file: File) => {
        const formDataPayload = new FormData();
        formDataPayload.append('avatar', file);

        try {
            const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
            const res = await fetch(`${API_URL}/users/${profile?.id}/avatar`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formDataPayload
            });

            if (res.ok) {
                setMessage({ type: 'success', text: 'Avatar updated!' });
                fetchProfile();
            } else {
                throw new Error('Failed to upload avatar');
            }
        } catch (err) {
            setMessage({ type: 'error', text: 'Failed to upload avatar. You can update other profile info for now.' });
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
        );
    }

    const fullName = `${profile?.firstName ?? ''} ${profile?.lastName ?? ''}`.trim();

    return (
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 page-enter sm:px-6 lg:px-8">
            {/* Breadcrumb */}
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Link
                    href="/dashboard"
                    className="flex items-center gap-1 rounded-md py-1 pr-2 -ml-1 pl-1 transition-colors hover:text-foreground"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Dashboard
                </Link>
                <span className="text-border">/</span>
                <span className="font-medium text-foreground">Profile</span>
            </div>

            {/* Hero / identity card */}
            <div className="overflow-hidden rounded-2xl border bg-card card-shadow">
                <div className="h-24 bg-gradient-to-r from-primary to-primary/60 sm:h-28" />
                <div className="px-6 pb-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                        <div className="-mt-10 flex flex-col gap-4 sm:flex-row sm:items-end">
                            <div className="group relative w-fit">
                                <Avatar
                                    src={profile?.avatarUrl}
                                    fallback={fullName}
                                    size="xl"
                                    className="ring-4 ring-card"
                                />
                                <label
                                    title="Change photo"
                                    className="absolute inset-0 flex cursor-pointer items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100"
                                >
                                    <Camera className="h-5 w-5 text-white" />
                                    <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) handleAvatarUpload(file);
                                        }}
                                    />
                                </label>
                            </div>
                            <div className="pb-1">
                                <h1 className="text-xl font-bold tracking-tight">{fullName || 'Your profile'}</h1>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                                    <Mail className="h-3.5 w-3.5" />
                                    {profile?.email}
                                    {profile?.isEmailVerified ? (
                                        <Badge variant="outline" className="border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                                            Verified
                                        </Badge>
                                    ) : (
                                        <Badge variant="outline" className="border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                            Unverified
                                        </Badge>
                                    )}
                                </div>
                                {profile?.phone && (
                                    <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                                        <Phone className="h-3.5 w-3.5" />
                                        {profile.phone}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Message */}
            {message && (
                <div
                    className={`flex items-center gap-2 rounded-lg p-4 text-sm ${message.type === 'success'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                            : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400'
                        }`}
                >
                    {message.type === 'success' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                    )}
                    {message.text}
                </div>
            )}

            {/* Settings layout: sticky nav + stacked sections */}
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[220px_1fr]">
                <nav className="hidden lg:sticky lg:top-20 lg:flex lg:flex-col lg:gap-1 lg:rounded-xl lg:border lg:bg-card lg:p-2 lg:card-shadow">
                    {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
                        <a
                            key={href}
                            href={href}
                            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                            <Icon className="h-4 w-4 shrink-0" />
                            {label}
                        </a>
                    ))}
                </nav>

                <div className="min-w-0 space-y-6">
                    {/* Personal Information */}
                    <div id="personal" className="scroll-mt-24 rounded-xl border bg-card p-6 card-shadow">
                        <div className="mb-6 flex items-center gap-2">
                            <User className="h-5 w-5 text-muted-foreground" />
                            <h2 className="font-semibold">Personal Information</h2>
                        </div>

                        <form onSubmit={handleUpdateProfile} className="space-y-6">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1.5 block text-sm font-medium">First Name</label>
                                    <Input
                                        value={formData.firstName}
                                        onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="mb-1.5 block text-sm font-medium">Last Name</label>
                                    <Input
                                        value={formData.lastName}
                                        onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="mb-1.5 block text-sm font-medium">Phone</label>
                                <Input
                                    type="tel"
                                    inputMode="numeric"
                                    maxLength={10}
                                    value={formData.phone}
                                    onChange={(e) =>
                                        setFormData({ ...formData, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })
                                    }
                                    placeholder="9800000000"
                                    aria-invalid={!!formData.phone && !PHONE_REGEX.test(formData.phone)}
                                />
                                {formData.phone && !PHONE_REGEX.test(formData.phone) && (
                                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{PHONE_ERROR}</p>
                                )}
                            </div>

                            <Button type="submit" disabled={saving} className="gap-2">
                                <Save className="h-4 w-4" />
                                {saving ? 'Saving...' : 'Save Changes'}
                            </Button>
                        </form>
                    </div>

                    {/* Gmail Sender Card — "Send email as me" */}
                    <div id="email-sending" className="scroll-mt-24">
                        <GmailSenderCard />
                    </div>

                    {/* Email Signature — image added to the emails this user sends */}
                    <div id="email-signature" className="scroll-mt-24">
                        <SignatureCard />
                    </div>

                    {/* Change Password */}
                    <div id="security" className="scroll-mt-24 rounded-xl border bg-card p-6 card-shadow">
                        <div className="mb-6 flex items-center gap-2">
                            <Shield className="h-5 w-5 text-muted-foreground" />
                            <h2 className="font-semibold">Security</h2>
                        </div>

                        <form onSubmit={handleChangePassword} className="space-y-4">
                            <div>
                                <label className="mb-1.5 block text-sm font-medium">Current Password</label>
                                <div className="relative">
                                    <Input
                                        type={showPassword.old ? 'text' : 'password'}
                                        value={passwords.oldPassword}
                                        onChange={(e) => setPasswords({ ...passwords, oldPassword: e.target.value })}
                                        required
                                        className="pr-9"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword({ ...showPassword, old: !showPassword.old })}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    >
                                        {showPassword.old ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1.5 block text-sm font-medium">New Password</label>
                                    <div className="relative">
                                        <Input
                                            type={showPassword.new ? 'text' : 'password'}
                                            value={passwords.newPassword}
                                            onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
                                            required
                                            className="pr-9"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword({ ...showPassword, new: !showPassword.new })}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        >
                                            {showPassword.new ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                                <div>
                                    <label className="mb-1.5 block text-sm font-medium">Confirm New Password</label>
                                    <div className="relative">
                                        <Input
                                            type={showPassword.confirm ? 'text' : 'password'}
                                            value={passwords.confirmPassword}
                                            onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })}
                                            required
                                            className="pr-9"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword({ ...showPassword, confirm: !showPassword.confirm })}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        >
                                            {showPassword.confirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <Button type="submit" disabled={saving}>
                                {saving ? 'Changing...' : 'Change Password'}
                            </Button>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}