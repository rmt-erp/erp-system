'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, BookOpen, Hotel, Truck, Plane, Users, FileText, Activity, Store,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

import { OverviewSection } from './components/OverviewSection';
import { HotelsSection } from './components/HotelsSection';
import { TransportationSection } from './components/TransportationSection';
import { AirlineSection } from './components/AirlineSection';
import { GuideStaffSection } from './components/GuideStaffSection';
import { PermitSection } from './components/PermitSection';
import { ActivitiesSection } from './components/ActivitiesSection';
import { ActivitySuppliersSection } from './components/ActivitySuppliersSection';

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: BookOpen },
  { id: 'hotels', label: 'Hotels', icon: Hotel },
  { id: 'transportation', label: 'Transportation', icon: Truck },
  { id: 'airline', label: 'Airline', icon: Plane },
  { id: 'guide-staff', label: 'Guide & Staff', icon: Users },
  { id: 'permit', label: 'Permit', icon: FileText },
  { id: 'activities', label: 'Activities', icon: Activity },
  { id: 'activity-suppliers', label: 'Activity Suppliers', icon: Store },
];

export default function DocsPage() {
  const router = useRouter();
  const [activeId, setActiveId] = useState<string>('overview');
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  // Scrollspy: observes sections against the scrollable content pane itself
  // (not the window), since the page no longer scrolls — only this pane does.
  useEffect(() => {
    const root = scrollAreaRef.current;
    if (!root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActiveId(visible[0].target.id);
      },
      { root, rootMargin: '-10% 0px -70% 0px', threshold: 0 },
    );

    NAV_ITEMS.forEach((item) => {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    // Fixed-height shell (viewport minus the global app header) so only the
    // content pane scrolls — the top bar and sidebar stay put.
    <div className="h-[calc(100vh-4rem)] flex flex-col overflow-hidden bg-[#f5f4f0]">
      {/* Top bar */}
      <div className="bg-white border-b border-stone-200 px-6 sm:px-8 py-4 flex items-center gap-4 shrink-0 z-20 shadow-sm">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium group"
        >
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <div className="w-px h-5 bg-stone-200" />
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-stone-900 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold text-stone-900">Documentation</h1>
            <p className="text-xs text-stone-400">Vendors & Services — step by step</p>
          </div>
        </div>
      </div>

      {/* Body: sidebar (fixed) + content (scrolls) */}
      <div className="flex-1 overflow-hidden flex max-w-7xl w-full mx-auto">
        {/* Sidebar — stays put, never scrolls out of view */}
        <aside className="hidden lg:block w-56 shrink-0 h-full overflow-y-auto px-6">
          <nav className="py-8 space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeId === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => scrollTo(item.id)}
                  className={cn(
                    'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm transition-colors border-l-[3px]',
                    active
                      ? 'border-l-stone-900 bg-white text-stone-900 font-semibold shadow-sm'
                      : 'border-l-transparent text-stone-500 hover:bg-white/60 hover:text-stone-800',
                  )}
                >
                  <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-stone-900' : 'text-stone-400')} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Content — the only scrollable pane */}
        <div ref={scrollAreaRef} className="flex-1 min-w-0 h-full overflow-y-auto">
          <main className="px-6 sm:px-8 py-8 space-y-16 max-w-3xl">
            <OverviewSection />
            <HotelsSection />
            <TransportationSection />
            <AirlineSection />
            <GuideStaffSection />
            <PermitSection />
            <ActivitiesSection />
            <ActivitySuppliersSection />
          </main>
        </div>
      </div>
    </div>
  );
}