'use client';

import { cn } from '@/lib/utils';
import { Search } from 'lucide-react';
import { Input } from '@travel-erp/ui';

interface Column<T> {
    key: keyof T | string;
    header: string;
    render?: (item: T) => React.ReactNode;
    className?: string;
}

interface DataTableProps<T> {
    data: T[];
    columns: Column<T>[];
    searchPlaceholder?: string;
    searchValue?: string;
    onSearchChange?: (value: string) => void;
    emptyMessage?: string;
    loading?: boolean;
    className?: string;
}

export function DataTable<T extends { id: string | number }>({
    data,
    columns,
    searchPlaceholder = 'Search...',
    searchValue,
    onSearchChange,
    emptyMessage = 'No data found',
    loading = false,
    className,
}: DataTableProps<T>) {
    return (
        <div className={cn('rounded-xl border bg-card card-shadow', className)}>
            {/* Header with Search */}
            {onSearchChange && (
                <div className="p-4 border-b">
                    <div className="relative max-w-sm">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder={searchPlaceholder}
                            value={searchValue}
                            onChange={(e) => onSearchChange(e.target.value)}
                            className="pl-9"
                        />
                    </div>
                </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto">
                <table className="w-full">
                    <thead>
                        <tr className="border-b bg-muted/30">
                            {columns.map((column) => (
                                <th
                                    key={String(column.key)}
                                    className={cn(
                                        'text-left py-3 px-4 text-sm font-medium text-muted-foreground',
                                        column.className
                                    )}
                                >
                                    {column.header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr>
                                <td colSpan={columns.length} className="py-8 text-center text-muted-foreground">
                                    <div className="flex items-center justify-center gap-2">
                                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                        Loading...
                                    </div>
                                </td>
                            </tr>
                        ) : data.length === 0 ? (
                            <tr>
                                <td colSpan={columns.length} className="py-8 text-center text-muted-foreground">
                                    {emptyMessage}
                                </td>
                            </tr>
                        ) : (
                            data.map((item) => (
                                <tr
                                    key={item.id}
                                    className="border-b last:border-0 hover:bg-muted/30 transition-colors"
                                >
                                    {columns.map((column) => (
                                        <td
                                            key={`${item.id}-${String(column.key)}`}
                                            className={cn('py-3 px-4 text-sm', column.className)}
                                        >
                                            {column.render
                                                ? column.render(item)
                                                : (item[column.key as keyof T] as React.ReactNode)}
                                        </td>
                                    ))}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
