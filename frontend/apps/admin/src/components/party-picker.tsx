'use client';

// Shared customer/lead picker — originally lived only in
// crm/quotations/components/PartyPicker.tsx for the Quotation form. Moved
// here (unchanged behavior) so the itinerary create/edit form's "Link to
// CRM" field can reuse it too, per the "generalize rather than copy" rule.
// crm/quotations/components/QuotationForm.tsx now imports from here.

import { useEffect, useState } from 'react';
import { Search, User, Contact, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { customersApi } from '@/lib/api/customersApi';
import { leadsApi } from '@/lib/api/leadsApi';
import { customerFullName } from '@/app/types/customer';
import { leadFullName } from '@/app/types/lead';

export interface SelectedParty {
  type: 'customer' | 'lead';
  id: string;
  label: string;
  subLabel?: string;
}

/**
 * Debounced search over both Customers and Leads so a quotation can be
 * linked to either. Selecting one clears the other on the parent form,
 * since a quotation is tied to a single party at a time.
 */
export function PartyPicker({
  value,
  onChange,
  disabled,
}: {
  value: SelectedParty | null;
  onChange: (party: SelectedParty | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'customer' | 'lead'>('customer');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [results, setResults] = useState<SelectedParty[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const run =
      tab === 'customer'
        ? customersApi.list({ search: debounced || undefined, limit: 8 }).then((r) =>
            r.data.map((c) => ({
              type: 'customer' as const,
              id: c.id,
              label: customerFullName(c),
              subLabel: c.customerNumber,
            })),
          )
        : leadsApi.list({ search: debounced || undefined, limit: 8 } as any).then((r) =>
            r.data.map((l) => ({
              type: 'lead' as const,
              id: l.id,
              label: leadFullName(l),
              subLabel: l.leadNumber,
            })),
          );
    run
      .then(setResults)
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [debounced, tab, open]);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-border/80 bg-muted/30 px-3 py-2">
        <div className="flex items-center gap-2">
          {value.type === 'customer' ? (
            <User className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <Contact className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          <div>
            <p className="text-sm font-medium text-foreground">{value.label}</p>
            <p className="text-[11px] text-muted-foreground">
              {value.type === 'customer' ? 'Customer' : 'Lead'} · {value.subLabel}
            </p>
          </div>
        </div>
        {!disabled && (
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onChange(null)}>
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-full justify-start text-muted-foreground" disabled={disabled}>
          <Search className="mr-2 h-3.5 w-3.5" /> Search customer or lead…
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <div className="flex border-b border-border/70">
          <button
            className={`flex-1 px-3 py-2 text-xs font-medium ${tab === 'customer' ? 'border-b-2 border-primary text-foreground' : 'text-muted-foreground'}`}
            onClick={() => setTab('customer')}
          >
            Customers
          </button>
          <button
            className={`flex-1 px-3 py-2 text-xs font-medium ${tab === 'lead' ? 'border-b-2 border-primary text-foreground' : 'text-muted-foreground'}`}
            onClick={() => setTab('lead')}
          >
            Leads
          </button>
        </div>
        <div className="p-2">
          <Input
            autoFocus
            placeholder="Search by name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-sm"
          />
        </div>
        <div className="max-h-64 overflow-y-auto px-1 pb-2">
          {loading && <p className="px-2 py-3 text-xs text-muted-foreground">Searching…</p>}
          {!loading && results.length === 0 && (
            <p className="px-2 py-3 text-xs text-muted-foreground">No results.</p>
          )}
          {!loading &&
            results.map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  onChange(r);
                  setOpen(false);
                  setSearch('');
                }}
                className="flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
              >
                <span className="font-medium text-foreground">{r.label}</span>
                <span className="text-[11px] text-muted-foreground">{r.subLabel}</span>
              </button>
            ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}