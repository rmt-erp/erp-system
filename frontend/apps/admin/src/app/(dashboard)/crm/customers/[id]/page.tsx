'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { customersApi } from '@/lib/api/customersApi';
import { Customer } from '../../../../types/customer';
import { CustomerFormSheet } from '../components/CustomerFormSheet';
import { CustomerHeader } from './components/CustomerHeader';
import { OverviewTab } from './components/OverviewTab';
import { FamilyTab } from './components/FamilyTab';
import { DocumentsTab } from './components/DocumentsTab';
import { LoyaltyTab } from './components/LoyaltyTab';
import { BookingsTab } from './components/BookingsTab';
import { TimelineTab } from './components/TimelineTab';
import { AdjustLoyaltyDialog } from './components/AdjustLoyaltyDialog';

type TabKey = 'overview' | 'family' | 'documents' | 'loyalty' | 'bookings' | 'timeline';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'family', label: 'Family' },
  { key: 'documents', label: 'Documents' },
  { key: 'loyalty', label: 'Loyalty' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'timeline', label: 'Timeline' },
];

export default function CustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const customerId = params.id;
  const qc = useQueryClient();

  const [tab, setTab] = useState<TabKey>('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [loyaltyOpen, setLoyaltyOpen] = useState(false);

  const { data: customer, isLoading } = useQuery({
    queryKey: ['customer', customerId],
    queryFn: () => customersApi.get(customerId),
    enabled: !!customerId,
  });

  const refetch = () => qc.invalidateQueries({ queryKey: ['customer', customerId] });

  const patchCustomer = (updated: Customer) => {
    qc.setQueryData(['customer', customerId], updated);
    qc.invalidateQueries({ queryKey: ['customers'] });
  };

  return (
    <Can
      permission="crm.customers.view"
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <AccessDeniedFallback mode="inline" action="view this customer" />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {isLoading || !customer ? (
          <div className="space-y-4">
            <div className="h-40 animate-pulse rounded-2xl bg-muted" />
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
          </div>
        ) : (
          <>
            <CustomerHeader
              customer={customer}
              onEdit={() => setEditOpen(true)}
              onAdjustLoyalty={() => setLoyaltyOpen(true)}
            />

            {/* Tab bar */}
            <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1 shadow-sm">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    'shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors',
                    tab === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              {tab === 'overview' && <OverviewTab customer={customer} />}
              {tab === 'family' && (
                <FamilyTab
                  customerId={customer.id}
                  familyMembers={customer.familyMembers ?? []}
                  onChanged={() => refetch()}
                />
              )}
              {tab === 'documents' && <DocumentsTab documents={customer.documents ?? []} />}
              {tab === 'loyalty' && <LoyaltyTab customer={customer} />}
              {tab === 'bookings' && <BookingsTab customerId={customer.id} />}
              {tab === 'timeline' && <TimelineTab customerId={customer.id} />}
            </div>

            <CustomerFormSheet open={editOpen} onOpenChange={setEditOpen} customer={customer} onSaved={patchCustomer} />
            <AdjustLoyaltyDialog
              open={loyaltyOpen}
              onOpenChange={setLoyaltyOpen}
              customer={customer}
              onAdjusted={patchCustomer}
            />
          </>
        )}
      </div>
    </Can>
  );
}
