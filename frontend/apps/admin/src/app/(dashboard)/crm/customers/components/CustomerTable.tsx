'use client';

import { cn } from '@/lib/utils';
import { MoreHorizontal, Phone, Mail, ArrowUpDown, Trash2, Eye } from 'lucide-react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { formatDateForDisplay } from '@/lib/date-format';
import { Customer, customerFullName } from '../../../../types/customer';
import { SegmentBadge, LoyaltyTierBadge, ActiveBadge } from './CustomerBadges';

export function CustomerTable({
  customers,
  loading,
  onOpenCustomer,
  onDeleteCustomer,
  sortBy,
  sortOrder,
  onSort,
}: {
  customers: Customer[];
  loading: boolean;
  onOpenCustomer: (customer: Customer) => void;
  onDeleteCustomer: (customer: Customer) => void;
  sortBy: string;
  sortOrder: 'ASC' | 'DESC';
  onSort: (col: string) => void;
}) {
  const SortHead = ({ col, children }: { col: string; children: React.ReactNode }) => (
    <TableHead className="cursor-pointer select-none whitespace-nowrap" onClick={() => onSort(col)}>
      <span className="flex items-center gap-1">
        {children}
        <ArrowUpDown className={cn('h-3 w-3', sortBy === col ? 'text-foreground' : 'text-muted-foreground/40')} />
      </span>
    </TableHead>
  );

  const columnCount = 8;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <SortHead col="firstName">Customer</SortHead>
              <TableHead>Contact</TableHead>
              <TableHead>Segment</TableHead>
              <TableHead>Loyalty</TableHead>
              <SortHead col="totalBookings">Bookings</SortHead>
              <SortHead col="lifetimeValue">Lifetime Value</SortHead>
              <SortHead col="createdAt">Joined</SortHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading &&
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: columnCount }).map((__, j) => (
                    <TableCell key={j}>
                      <div className="h-4 w-full max-w-24 animate-pulse rounded bg-muted" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}

            {!loading && customers.length === 0 && (
              <TableRow>
                <TableCell colSpan={columnCount} className="py-16 text-center text-sm text-muted-foreground">
                  No customers match your filters.
                </TableCell>
              </TableRow>
            )}

            {!loading &&
              customers.map((customer) => (
                <TableRow key={customer.id} className="cursor-pointer">
                  <TableCell onClick={() => onOpenCustomer(customer)}>
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
                        {customer.firstName?.[0]?.toUpperCase()}
                        {customer.lastName?.[0]?.toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium text-foreground">{customerFullName(customer)}</div>
                        <div className="text-[11px] text-muted-foreground">{customer.customerNumber}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell onClick={() => onOpenCustomer(customer)}>
                    <div className="flex flex-col gap-0.5 text-[11px] text-muted-foreground">
                      {customer.email && (
                        <span className="flex items-center gap-1 truncate">
                          <Mail className="h-3 w-3 shrink-0" /> {customer.email}
                        </span>
                      )}
                      {customer.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3 shrink-0" /> {customer.phone}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell onClick={() => onOpenCustomer(customer)}>
                    <div className="flex flex-col items-start gap-1">
                      <SegmentBadge segment={customer.segment} size="sm" />
                      <ActiveBadge isActive={customer.isActive} />
                    </div>
                  </TableCell>
                  <TableCell onClick={() => onOpenCustomer(customer)}>
                    <div className="flex flex-col items-start gap-1">
                      <LoyaltyTierBadge tier={customer.loyaltyTier} size="sm" />
                      <span className="text-[11px] text-muted-foreground">{customer.loyaltyPoints} pts</span>
                    </div>
                  </TableCell>
                  <TableCell onClick={() => onOpenCustomer(customer)} className="text-sm text-foreground">
                    {customer.totalBookings}
                  </TableCell>
                  <TableCell onClick={() => onOpenCustomer(customer)} className="text-sm font-medium text-foreground">
                    {Number(customer.lifetimeValue).toLocaleString(undefined, { style: 'currency', currency: 'USD' })}
                  </TableCell>
                  <TableCell onClick={() => onOpenCustomer(customer)} className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateForDisplay(customer.createdAt)}
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onOpenCustomer(customer)}>
                          <Eye className="mr-2 h-3.5 w-3.5" /> View profile
                        </DropdownMenuItem>
                        <Can permission="crm.customers.delete">
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => onDeleteCustomer(customer)}
                          >
                            <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete
                          </DropdownMenuItem>
                        </Can>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
