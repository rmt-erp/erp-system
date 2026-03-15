'use client';

import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useState } from 'react';

const statuses = [
    { id: 'new', label: 'New' },
    { id: 'on-progress', label: 'On progress' },
    { id: 'ready', label: 'Ready to serve' },
    { id: 'cancelled', label: 'Cancelled' },
];

const periods = [
    { id: 'recent', label: 'Recent orders' },
    { id: 'last-hour', label: 'Last hour' },
    { id: 'today', label: 'Today' },
    { id: 'custom', label: 'Custom date' },
];

export function FilterSidebar() {
    const [selectedStatuses, setSelectedStatuses] = useState<string[]>(['new', 'on-progress', 'ready']);
    const [selectedPeriod, setSelectedPeriod] = useState('recent');
    const [isCardView, setIsCardView] = useState(true);

    const toggleStatus = (id: string) => {
        setSelectedStatuses(prev =>
            prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
        );
    };

    return (
        <div className="relative w-full shrink-0 space-y-8 py-2 lg:sticky lg:top-24 lg:h-[calc(100vh-6rem)] lg:w-[260px]">
            <div>
                <h3 className="text-lg font-bold text-foreground mb-4">Filters</h3>

                <div className="space-y-4">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Order status</p>
                    <div className="space-y-2">
                        {statuses.map((status) => (
                            <button
                                key={status.id}
                                onClick={() => toggleStatus(status.id)}
                                className="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/30"
                            >
                                <div className={cn(
                                    "h-5 w-5 rounded-md border flex items-center justify-center transition-all",
                                    selectedStatuses.includes(status.id)
                                        ? "bg-foreground border-foreground text-background"
                                        : "border-border bg-transparent group-hover:border-muted-foreground"
                                )}>
                                    {selectedStatuses.includes(status.id) && <Check className="h-3 w-3" />}
                                </div>
                                <span className="text-sm font-medium text-foreground">{status.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                <div className="mt-8 space-y-4">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Filter by</p>
                    <div className="space-y-2">
                        {periods.map((period) => (
                            <button
                                key={period.id}
                                onClick={() => setSelectedPeriod(period.id)}
                                className="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/30"
                            >
                                <div className={cn(
                                    "h-5 w-5 rounded-full border flex items-center justify-center transition-all",
                                    selectedPeriod === period.id
                                        ? "border-foreground"
                                        : "border-border group-hover:border-muted-foreground"
                                )}>
                                    {selectedPeriod === period.id && (
                                        <div className="h-2.5 w-2.5 rounded-full bg-foreground" />
                                    )}
                                </div>
                                <span className="text-sm font-medium text-foreground">{period.label}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="flex items-center justify-between border-t border-border/70 pt-4">
                <span className="text-sm font-medium text-foreground">Card view</span>
                <button
                    onClick={() => setIsCardView(!isCardView)}
                    className={cn(
                        "relative h-6 w-11 rounded-full border border-border/70 transition-colors",
                        isCardView ? "bg-primary" : "bg-muted"
                    )}
                >
                    <div className={cn(
                        "absolute top-1 left-1 h-4 w-4 rounded-full bg-background transition-transform shadow-sm",
                        isCardView && "translate-x-5"
                    )} />
                </button>
            </div>
        </div>
    );
}
