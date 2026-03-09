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
        <div className="w-[260px] shrink-0 space-y-8 py-2 sticky top-24 h-[calc(100vh-6rem)]">
            <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Filters</h3>

                <div className="space-y-4">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Order status</p>
                    <div className="space-y-2">
                        {statuses.map((status) => (
                            <button
                                key={status.id}
                                onClick={() => toggleStatus(status.id)}
                                className="flex items-center gap-3 w-full group"
                            >
                                <div className={cn(
                                    "h-5 w-5 rounded-md border flex items-center justify-center transition-all",
                                    selectedStatuses.includes(status.id)
                                        ? "bg-gray-900 border-gray-900 text-white dark:bg-white dark:border-white dark:text-gray-900"
                                        : "border-gray-300 dark:border-gray-700 bg-transparent group-hover:border-gray-400"
                                )}>
                                    {selectedStatuses.includes(status.id) && <Check className="h-3 w-3" />}
                                </div>
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{status.label}</span>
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
                                className="flex items-center gap-3 w-full group"
                            >
                                <div className={cn(
                                    "h-5 w-5 rounded-full border flex items-center justify-center transition-all",
                                    selectedPeriod === period.id
                                        ? "border-gray-900 dark:border-white"
                                        : "border-gray-300 dark:border-gray-700 group-hover:border-gray-400"
                                )}>
                                    {selectedPeriod === period.id && (
                                        <div className="h-2.5 w-2.5 rounded-full bg-gray-900 dark:bg-white" />
                                    )}
                                </div>
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{period.label}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-gray-100 dark:border-gray-800">
                <span className="text-sm font-medium text-gray-900 dark:text-white">Card view</span>
                <button
                    onClick={() => setIsCardView(!isCardView)}
                    className={cn(
                        "w-11 h-6 rounded-full transition-colors relative",
                        isCardView ? "bg-indigo-600" : "bg-gray-200 dark:bg-gray-700"
                    )}
                >
                    <div className={cn(
                        "absolute top-1 left-1 h-4 w-4 rounded-full bg-white transition-transform shadow-sm",
                        isCardView && "translate-x-5"
                    )} />
                </button>
            </div>
        </div>
    );
}
