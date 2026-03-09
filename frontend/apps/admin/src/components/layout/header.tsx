'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search, Mail, Bell, User, LayoutDashboard, Users, CalendarCheck, UtensilsCrossed, BedDouble, Plane } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/avatar';
import { Input } from '@travel-erp/ui';

const navItems = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Guests', href: '/guests', icon: Users },
    { name: 'Reservations', href: '/reservations', icon: CalendarCheck },
    { name: 'Rooms', href: '/rooms', icon: BedDouble },
    { name: 'Restaurant', href: '/restaurant', icon: UtensilsCrossed },
];

export function Header() {
    const pathname = usePathname();

    return (
        <header className="sticky top-0 z-50 flex h-20 items-center justify-between bg-[#0B1121] px-6 text-white shadow-md">
            {/* Logo */}
            <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/20 text-primary-foreground backdrop-blur-sm">
                    <Plane className="h-6 w-6" />
                </div>
                <span className="text-xl font-bold tracking-tight">Inntegrate</span>
            </div>

            {/* Navigation */}
            <nav className="hidden md:flex items-center gap-8">
                {navItems.map((item) => (
                    <Link
                        key={item.name}
                        href={item.href}
                        className={cn(
                            "text-sm font-medium transition-colors hover:text-white/80",
                            pathname === item.href
                                ? "text-white"
                                : "text-gray-400"
                        )}
                    >
                        {item.name}
                    </Link>
                ))}
            </nav>

            {/* Actions */}
            <div className="flex items-center gap-4">
                <div className="relative hidden lg:block">
                    <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                        type="text"
                        className="h-9 w-64 rounded-full bg-gray-800/50 pl-4 pr-10 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-1 focus:ring-gray-700"
                    />
                </div>

                <button className="rounded-full bg-gray-800/50 p-2 text-gray-400 hover:bg-gray-800 hover:text-white transition-colors">
                    <Mail className="h-5 w-5" />
                </button>

                <button className="rounded-full bg-gray-800/50 p-2 text-gray-400 hover:bg-gray-800 hover:text-white transition-colors">
                    <Bell className="h-5 w-5" />
                </button>

                <div className="h-9 w-9 rounded-full overflow-hidden border-2 border-gray-700">
                    <Avatar
                        fallback="AT"
                        size="md"
                        className="h-full w-full bg-indigo-500 text-white"
                    />
                </div>
            </div>
        </header>
    );
}
