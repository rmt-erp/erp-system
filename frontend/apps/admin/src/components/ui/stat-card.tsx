import { cn } from '@/lib/utils';
import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';

interface StatCardProps {
    title: string;
    value: string | number;
    change?: string;
    trend?: 'up' | 'down';
    icon: LucideIcon;
    iconClassName?: string;
    description?: string;
}

export function StatCard({ title, value, change, trend, icon: Icon, iconClassName, description }: StatCardProps) {
    return (
        <div className="group relative overflow-hidden rounded-2xl border bg-card p-6 card-shadow transition-all hover:card-shadow-hover hover:-translate-y-1">
            <div className="absolute right-0 top-0 h-24 w-24 translate-x-8 translate-y--8 rounded-full bg-primary/5 opacity-0 transition-opacity group-hover:opacity-100" />

            <div className="flex items-start justify-between">
                <div>
                    <p className="text-sm font-medium text-muted-foreground">{title}</p>
                    <h3 className="mt-2 text-3xl font-bold tracking-tight">{value}</h3>
                </div>
                <div className={cn(
                    "flex h-12 w-12 items-center justify-center rounded-xl transition-colors",
                    iconClassName || "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground"
                )}>
                    <Icon className="h-6 w-6" />
                </div>
            </div>

            {(change || description) && (
                <div className="mt-4 flex items-center gap-2">
                    {change && trend && (
                        <div className={cn(
                            "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
                            trend === 'up'
                                ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                                : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                        )}>
                            {trend === 'up' ? (
                                <TrendingUp className="h-3 w-3" />
                            ) : (
                                <TrendingDown className="h-3 w-3" />
                            )}
                            {change}
                        </div>
                    )}
                    {description && (
                        <p className="text-xs text-muted-foreground">{description}</p>
                    )}
                </div>
            )}
        </div>
    );
}
