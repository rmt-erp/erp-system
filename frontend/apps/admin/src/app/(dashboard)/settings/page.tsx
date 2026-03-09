'use client';

import Link from 'next/link';
import { Users, Shield, User, Bell, Globe, CreditCard, Database, Lock, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SettingItem {
    title: string;
    description: string;
    href: string;
    icon: React.ElementType;
    iconBg: string;
}

interface SettingGroup {
    title: string;
    items: SettingItem[];
}

const settingsGroups: SettingGroup[] = [
    {
        title: 'User Management',
        items: [
            {
                title: 'Users',
                description: 'Manage system users and their accounts',
                href: '/settings/users',
                icon: Users,
                iconBg: 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400',
            },
            {
                title: 'Roles & Permissions',
                description: 'Configure roles and access permissions',
                href: '/settings/roles',
                icon: Shield,
                iconBg: 'bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400',
            },
        ],
    },
    {
        title: 'Account',
        items: [
            {
                title: 'Profile',
                description: 'Update your personal information',
                href: '/settings/profile',
                icon: User,
                iconBg: 'bg-green-50 text-green-600 dark:bg-green-950/50 dark:text-green-400',
            },
            {
                title: 'Security',
                description: 'Manage password and security settings',
                href: '/settings/security',
                icon: Lock,
                iconBg: 'bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400',
            },
        ],
    },
    {
        title: 'System',
        items: [
            {
                title: 'Notifications',
                description: 'Configure email and system notifications',
                href: '/settings/notifications',
                icon: Bell,
                iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400',
            },
            {
                title: 'Localization',
                description: 'Language, timezone, and currency settings',
                href: '/settings/localization',
                icon: Globe,
                iconBg: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950/50 dark:text-cyan-400',
            },
            {
                title: 'Billing',
                description: 'Manage subscription and payment methods',
                href: '/settings/billing',
                icon: CreditCard,
                iconBg: 'bg-pink-50 text-pink-600 dark:bg-pink-950/50 dark:text-pink-400',
            },
            {
                title: 'Data & Backup',
                description: 'Export data and manage backups',
                href: '/settings/data',
                icon: Database,
                iconBg: 'bg-slate-50 text-slate-600 dark:bg-slate-950/50 dark:text-slate-400',
            },
        ],
    },
];

export default function SettingsPage() {
    return (
        <div className="space-y-8 max-w-5xl">
            <div>
                <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
                <p className="text-muted-foreground mt-1">Manage your account and system preferences</p>
            </div>

            {settingsGroups.map((group) => (
                <div key={group.title} className="space-y-3">
                    <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">{group.title}</h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {group.items.map((item) => (
                            <Link key={item.href} href={item.href}>
                                <div className="group flex items-center gap-4 p-4 rounded-xl border bg-card card-shadow hover:card-shadow-hover transition-all cursor-pointer">
                                    <div className={cn('p-2.5 rounded-xl', item.iconBg)}>
                                        <item.icon className="h-5 w-5" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <h3 className="font-medium">{item.title}</h3>
                                        <p className="text-sm text-muted-foreground truncate">{item.description}</p>
                                    </div>
                                    <ChevronRight className="h-5 w-5 text-muted-foreground/50 group-hover:text-muted-foreground transition-colors" />
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}
