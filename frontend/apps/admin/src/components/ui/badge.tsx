import { cn } from '@/lib/utils';

type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'neutral';

interface BadgeProps {
    children: React.ReactNode;
    variant?: BadgeVariant;
    className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
    success: 'bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400',
    warning: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400',
    error: 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400',
    info: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400',
    neutral: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

export function Badge({ children, variant = 'neutral', className }: BadgeProps) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium',
                variantClasses[variant],
                className
            )}
        >
            {children}
        </span>
    );
}
