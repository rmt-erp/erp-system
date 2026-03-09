import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export type OrderStatus = 'new' | 'on-progress' | 'ready' | 'cancelled';

interface OrderItem {
    name: string;
    price: number;
    quantity: number;
}

interface OrderCardProps {
    id: string;
    guestName: string;
    guestImage?: string;
    roomNumber: string;
    status: OrderStatus;
    items: OrderItem[];
    total: number;
    notes?: string;
}

const statusConfig = {
    new: { label: 'New', className: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-400' },
    'on-progress': { label: 'On progress', className: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-500/10 dark:text-yellow-400' },
    'ready': { label: 'Ready to serve', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' },
    'cancelled': { label: 'Cancelled', className: 'bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-400' },
};

export function OrderCard({ id, guestName, guestImage, roomNumber, status, items, total, notes }: OrderCardProps) {
    const config = statusConfig[status];
    const visibleItems = items.slice(0, 2);
    const hiddenItemsCount = items.length - 2;

    return (
        <div className="group relative flex flex-col rounded-3xl border bg-white p-5 shadow-sm transition-all hover:shadow-md dark:bg-[#111827] dark:border-gray-800">
            {/* Header */}
            <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                    <Avatar src={guestImage} fallback={guestName.substring(0, 2)} className="h-10 w-10 border-2 border-white shadow-sm" />
                    <div>
                        <h4 className="font-semibold text-gray-900 dark:text-white leading-tight">{guestName}</h4>
                        <span className="text-xs text-muted-foreground">Order #{id}</span>
                    </div>
                </div>
                <span className={cn("px-2.5 py-1 rounded-full text-xs font-semibold", config.className)}>
                    {config.label}
                </span>
            </div>

            {/* Room & Total */}
            <div className="flex items-center justify-between mb-4 p-3 rounded-2xl bg-gray-50 dark:bg-gray-800/50">
                <div>
                    <span className="text-xs text-muted-foreground block mb-0.5">Room number</span>
                    <span className="font-bold text-gray-900 dark:text-white">{roomNumber}</span>
                </div>
                <div className="text-right">
                    <span className="text-xs text-muted-foreground block mb-0.5">Total payment</span>
                    <span className="font-bold text-gray-900 dark:text-white">${total.toFixed(2)}</span>
                </div>
            </div>

            {/* Items */}
            <div className="space-y-3 mb-4">
                {visibleItems.map((item, i) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                            {/* Simple placeholder for item image if needed, for now just text */}
                            <div className="h-8 w-8 rounded-lg bg-gray-100 flex items-center justify-center dark:bg-gray-800">
                                <span className="text-xs">🍽️</span>
                            </div>
                            <div className="flex flex-col">
                                <span className="font-medium text-gray-900 dark:text-white">{item.name}</span>
                                <span className="text-xs text-muted-foreground">${item.price.toFixed(2)}</span>
                            </div>
                        </div>
                        <span className="font-semibold text-gray-900 dark:text-white">×{item.quantity}</span>
                    </div>
                ))}
                {hiddenItemsCount > 0 && (
                    <p className="text-xs font-medium text-muted-foreground text-center">+{hiddenItemsCount} more items</p>
                )}
            </div>

            {/* Notes */}
            {notes && (
                <div className="mb-4">
                    <span className="text-xs text-muted-foreground block mb-1">Order Notes</span>
                    <p className="text-xs font-medium text-gray-700 dark:text-gray-300 bg-yellow-50 dark:bg-yellow-900/10 p-2 rounded-lg border border-yellow-100 dark:border-yellow-900/20">
                        {notes}
                    </p>
                </div>
            )}

            {/* Action */}
            <button className="mt-auto w-full flex items-center justify-center gap-2 rounded-xl bg-gray-900 py-2.5 text-sm font-medium text-white transition-colors hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100">
                Order details
                <ArrowUpRight className="h-4 w-4" />
            </button>
        </div>
    );
}
