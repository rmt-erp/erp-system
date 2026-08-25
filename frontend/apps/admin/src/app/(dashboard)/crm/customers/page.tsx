'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { ConfirmDialog } from '@/components/confirm-model';
import { useToast } from '@/hooks/use-toast';
import { customersApi } from '@/lib/api/customersApi';
import { Customer, CustomerSegment, LoyaltyTier, CUSTOMER_SEGMENT_META, LOYALTY_TIER_META } from '../../../types/customer';
import { CustomerStatsCards } from './components/CustomerStatsCards';
import { CustomerTable } from './components/CustomerTable';
import { CustomerFormSheet } from './components/CustomerFormSheet';

const ALL = '__all__';

export default function CustomersPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [segment, setSegment] = useState<string>(ALL);
  const [loyaltyTier, setLoyaltyTier] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<'createdAt' | 'firstName' | 'totalBookings' | 'lifetimeValue'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('DESC');

  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => setPage(1), [debouncedSearch, segment, loyaltyTier]);

  const query = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      segment: segment !== ALL ? (segment as CustomerSegment) : undefined,
      loyaltyTier: loyaltyTier !== ALL ? (loyaltyTier as LoyaltyTier) : undefined,
      page,
      limit: 20,
    }),
    [debouncedSearch, segment, loyaltyTier, page],
  );

  const { data, isLoading } = useQuery({
    queryKey: ['customers', query],
    queryFn: () => customersApi.list(query),
  });

  const { data: stats } = useQuery({
    queryKey: ['customers-stats'],
    queryFn: () => customersApi.stats(),
  });

  // Client-side sort — the backend list endpoint sorts by createdAt only, so
  // for the other sortable columns we sort the current page in the browser.
  const customers = useMemo(() => {
    const rows = [...(data?.data ?? [])];
    if (sortBy === 'createdAt') return rows; // already sorted server-side
    rows.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'firstName') cmp = a.firstName.localeCompare(b.firstName);
      if (sortBy === 'totalBookings') cmp = a.totalBookings - b.totalBookings;
      if (sortBy === 'lifetimeValue') cmp = Number(a.lifetimeValue) - Number(b.lifetimeValue);
      return sortOrder === 'ASC' ? cmp : -cmp;
    });
    return rows;
  }, [data, sortBy, sortOrder]);

  const meta = data?.meta;

  const refetchAll = () => {
    qc.invalidateQueries({ queryKey: ['customers'] });
    qc.invalidateQueries({ queryKey: ['customers-stats'] });
  };

  const handleSort = (col: string) => {
    if (sortBy === col) {
      setSortOrder((o) => (o === 'ASC' ? 'DESC' : 'ASC'));
    } else {
      setSortBy(col as any);
      setSortOrder('ASC');
    }
  };

  const openCustomer = (customer: Customer) => router.push(`/crm/customers/${customer.id}`);
  const openCreate = () => {
    setEditingCustomer(null);
    setFormOpen(true);
  };
  const handleSaved = (saved: Customer) => {
    refetchAll();
    router.push(`/crm/customers/${saved.id}`);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await customersApi.remove(deleteTarget.id);
      toast({ title: 'Customer deleted' });
      setDeleteTarget(null);
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Failed to delete customer', description: e?.message, variant: 'destructive' });
    }
  };

  const hasFilters = !!debouncedSearch || segment !== ALL || loyaltyTier !== ALL;
  const clearFilters = () => {
    setSearch('');
    setSegment(ALL);
    setLoyaltyTier(ALL);
  };

  return (
    <Can
      permission="crm.customers.view"
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <AccessDeniedFallback mode="inline" action="view customers" />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Customers</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {meta ? `${meta.total} customer${meta.total === 1 ? '' : 's'}` : 'Your booked-and-converted customer base'}
            </p>
          </div>
          <Can permission="crm.customers.create">
            <Button onClick={openCreate} className="shadow-sm">
              <Plus className="mr-1.5 h-4 w-4" /> New Customer
            </Button>
          </Can>
        </div>

        <CustomerStatsCards stats={stats ?? null} loading={!stats} />

        {/* Filter toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border/80 bg-card p-3 shadow-sm">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search name, email, phone…"
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={segment} onValueChange={setSegment}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Segment" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All segments</SelectItem>
              {Object.values(CustomerSegment).map((s) => (
                <SelectItem key={s} value={s}>{CUSTOMER_SEGMENT_META[s].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={loyaltyTier} onValueChange={setLoyaltyTier}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Loyalty tier" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All tiers</SelectItem>
              {Object.values(LoyaltyTier).map((t) => (
                <SelectItem key={t} value={t}>{LOYALTY_TIER_META[t].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="mr-1 h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>

        <CustomerTable
          customers={customers}
          loading={isLoading}
          onOpenCustomer={openCustomer}
          onDeleteCustomer={setDeleteTarget}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={handleSort}
        />

        {meta && meta.totalPages > 1 && (
          <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-4 py-3 text-xs text-muted-foreground shadow-sm">
            <span>
              Page {meta.page} of {meta.totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="icon-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <CustomerFormSheet open={formOpen} onOpenChange={setFormOpen} customer={editingCustomer} onSaved={handleSaved} />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this customer?"
        description={deleteTarget ? `${deleteTarget.firstName} ${deleteTarget.lastName} (${deleteTarget.customerNumber}) will be permanently removed.` : undefined}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Can>
  );
}
