'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { clearAuthCookies } from '@/lib/auth';
import { useSidebar } from '@/components/providers/sidebar-context';
import {
    LayoutDashboard,
    Users,
    Package,
    CalendarCheck,
    Building2,
    Truck,
    FileText,
    Settings,
    LogOut,
    ChevronLeft,
    ChevronRight,
    X,
    LucideIcon,
    Plane,
} from 'lucide-react';

interface NavItem {
    name: string;
    href: string;
    icon: LucideIcon;
    permission?: string;
}

const navigation: NavItem[] = [
    { name: 'Overview', href: '/dashboard', icon: LayoutDashboard },
    { name: 'CRM', href: '/crm', icon: Users, permission: 'crm' },
    { name: 'Packages', href: '/packages', icon: Package, permission: 'packages' },
    { name: 'Bookings', href: '/bookings', icon: CalendarCheck, permission: 'bookings' },
    { name: 'Inventory', href: '/inventory', icon: Building2, permission: 'inventory' },
    { name: 'Vendors', href: '/vendors', icon: Truck, permission: 'vendors' },
    { name: 'Documents', href: '/documents', icon: FileText, permission: 'documents' },
];

function Logo({ collapsed = false }: { collapsed?: boolean }) {
    return (
        <div className={cn("flex items-center gap-3 transition-all duration-300", collapsed ? "justify-center px-0" : "px-2")}>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
                <Plane className="h-6 w-6" />
            </div>
            {!collapsed && (
                <div className="flex flex-col fade-in overflow-hidden whitespace-nowrap">
                    <span className="font-bold text-lg leading-tight tracking-tight">Travel ERP</span>
                    <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">Admin Panel</span>
                </div>
            )}
        </div>
    );
}

function NavItem({ item, isActive, collapsed, onClick }: { item: NavItem; isActive: boolean; collapsed: boolean; onClick?: () => void }) {
    return (
        <Link
            href={item.href}
            onClick={onClick}
            className={cn(
                "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200",
                isActive
                    ? "bg-primary text-primary-foreground shadow-md shadow-primary/25"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                collapsed && "justify-center px-2"
            )}
        >
            <item.icon className={cn("h-5 w-5 shrink-0 transition-transform duration-200", isActive && "scale-105")} />
            {!collapsed && (
                <span className="fade-in whitespace-nowrap">{item.name}</span>
            )}
            {collapsed && (
                <div className="absolute left-full ml-2 rounded-md bg-foreground px-2 py-1 text-xs text-background opacity-0 shadow-md group-hover:opacity-100 transition-opacity z-50 whitespace-nowrap pointer-events-none">
                    {item.name}
                </div>
            )}
        </Link>
    );
}

function DesktopSidebar() {
    const pathname = usePathname();
    const { isCollapsed, toggleCollapse } = useSidebar();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return null;

    return (
        <aside
            className={cn(
                "hidden h-screen flex-col border-r bg-card transition-all duration-300 ease-in-out lg:flex z-40 relative group/sidebar",
                isCollapsed ? "w-[72px]" : "w-[280px]"
            )}
        >
            {/* Header */}
            <div className="flex h-20 items-center justify-center border-b px-4">
                <Logo collapsed={isCollapsed} />
            </div>

            {/* Collapse Button - Visible on hover */}
            <button
                onClick={toggleCollapse}
                className={cn(
                    "absolute -right-3 top-24 flex h-6 w-6 items-center justify-center rounded-full border bg-background shadow-md text-muted-foreground hover:text-foreground transition-all opacity-0 group-hover/sidebar:opacity-100 focus:opacity-100 z-50",
                    isCollapsed && "rotate-180"
                )}
            >
                <ChevronLeft className="h-3 w-3" />
            </button>

            {/* Content */}
            <div className="flex-1 overflow-y-auto py-6 px-3 space-y-1 scrollbar-hide">
                <div className="space-y-1">
                    {navigation.map((item) => (
                        <NavItem
                            key={item.href}
                            item={item}
                            isActive={pathname === item.href || pathname.startsWith(`${item.href}/`)}
                            collapsed={isCollapsed}
                        />
                    ))}
                </div>
            </div>

            {/* Footer */}
            <div className="border-t p-3 space-y-1">
                <NavItem
                    item={{ name: 'Settings', href: '/settings', icon: Settings }}
                    isActive={pathname.startsWith('/settings')}
                    collapsed={isCollapsed}
                />
                <button
                    className={cn(
                        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors",
                        isCollapsed && "justify-center px-2"
                    )}
                >
                    <LogOut className="h-5 w-5 shrink-0" />
                    {!isCollapsed && <span className="fade-in">Logout</span>}
                    {isCollapsed && (
                        <div className="absolute left-full ml-2 rounded-md bg-foreground px-2 py-1 text-xs text-background opacity-0 shadow-md group-hover:opacity-100 transition-opacity z-50 whitespace-nowrap pointer-events-none">
                            Logout
                        </div>
                    )}
                </button>
            </div>
        </aside>
    );
}

function MobileSidebar() {
    const pathname = usePathname();
    const { isMobileOpen, closeMobile } = useSidebar();

    return (
        <>
            {/* Backdrop */}
            {isMobileOpen && (
                <div
                    className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity lg:hidden"
                    onClick={closeMobile}
                />
            )}

            {/* Drawer */}
            <div
                className={cn(
                    "fixed inset-y-0 left-0 z-50 w-[280px] flex-col bg-card shadow-2xl transition-transform duration-300 ease-in-out lg:hidden",
                    isMobileOpen ? "translate-x-0" : "-translate-x-full"
                )}
            >
                <div className="flex h-20 items-center justify-between border-b px-6">
                    <Logo />
                    <button
                        onClick={closeMobile}
                        className="rounded-lg p-2 hover:bg-muted text-muted-foreground"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-1">
                    {navigation.map((item) => (
                        <NavItem
                            key={item.href}
                            item={item}
                            isActive={pathname === item.href || pathname.startsWith(`${item.href}/`)}
                            collapsed={false}
                            onClick={closeMobile}
                        />
                    ))}
                </div>

                <div className="border-t p-4 space-y-1">
                    <NavItem
                        item={{ name: 'Settings', href: '/settings', icon: Settings }}
                        isActive={pathname.startsWith('/settings')}
                        collapsed={false}
                        onClick={closeMobile}
                    />
                    <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors">
                        <LogOut className="h-5 w-5" />
                        <span>Logout</span>
                    </button>
                </div>
            </div>
        </>
    );
}

export function Sidebar() {
    return (
        <>
            <DesktopSidebar />
            <MobileSidebar />
        </>
    );
}
