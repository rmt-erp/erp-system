'use client';

import { ArrowLeft, Pencil, Phone, Mail, MapPin, Sparkles, FileText } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { Customer, customerFullName } from '../../../../../types/customer';
import { SegmentBadge, LoyaltyTierBadge, ActiveBadge } from '../../components/CustomerBadges';

export function CustomerHeader({
  customer,
  onEdit,
  onAdjustLoyalty,
}: {
  customer: Customer;
  onEdit: () => void;
  onAdjustLoyalty: () => void;
}) {
  const router = useRouter();
  const initials = `${customer.firstName?.[0] ?? ''}${customer.lastName?.[0] ?? ''}`.toUpperCase();

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm">
      <button
        onClick={() => router.push('/crm/customers')}
        className="mb-4 flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All customers
      </button>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-xl font-bold text-primary">
            {initials || '?'}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {customerFullName(customer)}
              </h1>
              <ActiveBadge isActive={customer.isActive} />
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{customer.customerNumber}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <SegmentBadge segment={customer.segment} />
              <LoyaltyTierBadge tier={customer.loyaltyTier} />
              <span className="text-xs text-muted-foreground">{customer.loyaltyPoints.toLocaleString()} pts</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {customer.email && (
                <span className="flex items-center gap-1">
                  <Mail className="h-3 w-3" /> {customer.email}
                </span>
              )}
              {customer.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="h-3 w-3" /> {customer.phone}
                </span>
              )}
              {(customer.city || customer.country) && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {[customer.city, customer.country].filter(Boolean).join(', ')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Can permission="crm.quotations.create">
            <Button variant="outline" size="sm" onClick={() => router.push(`/crm/quotations/new?customerId=${customer.id}`)}>
              <FileText className="mr-1.5 h-3.5 w-3.5" /> New quotation
            </Button>
          </Can>
          <Can permission="crm.customers.edit">
            <Button variant="outline" size="sm" onClick={onAdjustLoyalty}>
              <Sparkles className="mr-1.5 h-3.5 w-3.5" /> Adjust loyalty
            </Button>
            <Button size="sm" onClick={onEdit}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
            </Button>
          </Can>
        </div>
      </div>

      {/* Quick stats */}
      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border/70 pt-4 sm:grid-cols-4">
        <div>
          <p className="text-[11px] font-medium text-muted-foreground">Total bookings</p>
          <p className="mt-0.5 text-lg font-bold text-foreground">{customer.totalBookings}</p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-muted-foreground">Lifetime value</p>
          <p className="mt-0.5 text-lg font-bold text-foreground">
            {Number(customer.lifetimeValue).toLocaleString(undefined, { style: 'currency', currency: 'USD' })}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-muted-foreground">Loyalty points</p>
          <p className="mt-0.5 text-lg font-bold text-foreground">{customer.loyaltyPoints.toLocaleString()}</p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-muted-foreground">Last booking</p>
          <p className="mt-0.5 text-lg font-bold text-foreground">
            {customer.lastBookingDate ? new Date(customer.lastBookingDate).toLocaleDateString() : '—'}
          </p>
        </div>
      </div>
    </div>
  );
}