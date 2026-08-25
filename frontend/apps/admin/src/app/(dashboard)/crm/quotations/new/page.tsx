'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { quotationsApi } from '@/lib/api/quotationsApi';
import { customersApi } from '@/lib/api/customersApi';
import { leadsApi } from '@/lib/api/leadsApi';
import { customerFullName } from '../../../../types/customer';
import { leadFullName } from '../../../../types/lead';
import { QuotationForm, QuotationFormValue, defaultQuotationForm, toCreatePayload } from '../components/QuotationForm';

export default function NewQuotationPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const presetCustomerId = searchParams.get('customerId');
  const presetLeadId = searchParams.get('leadId');

  const [form, setForm] = useState<QuotationFormValue>(defaultQuotationForm());
  const [loadingParty, setLoadingParty] = useState(!!(presetCustomerId || presetLeadId));
  const [submitting, setSubmitting] = useState(false);

  // Pre-fill the party picker (locked) when arriving from a Customer or Lead detail page.
  useEffect(() => {
    if (presetCustomerId) {
      customersApi
        .get(presetCustomerId)
        .then((c) =>
          setForm((f) => ({ ...f, party: { type: 'customer', id: c.id, label: customerFullName(c), subLabel: c.customerNumber } })),
        )
        .finally(() => setLoadingParty(false));
    } else if (presetLeadId) {
      leadsApi
        .get(presetLeadId)
        .then((l) =>
          setForm((f) => ({ ...f, party: { type: 'lead', id: l.id, label: leadFullName(l), subLabel: l.leadNumber } })),
        )
        .finally(() => setLoadingParty(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async () => {
    if (!form.party) {
      toast({ title: 'Select a customer or lead first', variant: 'destructive' });
      return;
    }
    if (form.items.length === 0) {
      toast({ title: 'Add at least one line item', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const created = await quotationsApi.create(toCreatePayload(form));
      toast({ title: `Quotation ${created.quotationNumber} created` });
      router.push(`/crm/quotations/${created.id}`);
    } catch (e: any) {
      toast({ title: 'Failed to create quotation', description: e?.response?.data?.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingParty) {
    return <div className="mx-auto max-w-3xl px-4 py-10 text-sm text-muted-foreground">Loading…</div>;
  }

  return (
    <div className="page-enter mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <div>
        <button
          onClick={() => router.push('/crm/quotations')}
          className="mb-3 flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All quotations
        </button>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">New quotation</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Build a pricing proposal — it starts as a Draft and can be sent once you're ready.
        </p>
      </div>

      <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm">
        <QuotationForm value={form} onChange={setForm} lockParty={!!(presetCustomerId || presetLeadId)} />
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button onClick={handleCreate} disabled={submitting}>
          {submitting ? 'Creating…' : 'Create draft'}
        </Button>
      </div>
    </div>
  );
}