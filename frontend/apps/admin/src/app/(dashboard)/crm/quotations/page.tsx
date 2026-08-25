'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Plus, ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Can } from '@/components/can';
import { quotationsApi } from '@/lib/api/quotationsApi';
import { QuotationStatus, QUOTATION_STATUS_META } from '../../../types/quotation';
import { QuotationTable } from './components/QuotationTable';

const ALL = '__all__';

export default function QuotationsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const customerId = searchParams.get('customerId') || undefined;
  const leadId = searchParams.get('leadId') || undefined;

  const [status, setStatus] = useState<string>(ALL);
  const [page, setPage] = useState(1);

  useEffect(() => setPage(1), [status, customerId, leadId]);

  const query = useMemo(
    () => ({
      status: status !== ALL ? (status as QuotationStatus) : undefined,
      customerId,
      leadId,
      page,
      limit: 20,
    }),
    [status, customerId, leadId, page],
  );

  const { data, isLoading } = useQuery({
    queryKey: ['quotations', query],
    queryFn: () => quotationsApi.list(query),
  });

  const meta = data?.meta;

  return (
    <div className="page-enter mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Quotations</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Build, send, and track pricing proposals for leads and customers.
          </p>
        </div>
        <Can permission="crm.quotations.create">
          <Button onClick={() => router.push(`/crm/quotations/new${customerId ? `?customerId=${customerId}` : leadId ? `?leadId=${leadId}` : ''}`)}>
            <Plus className="mr-1.5 h-4 w-4" /> New quotation
          </Button>
        </Can>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {Object.values(QuotationStatus).map((s) => (
              <SelectItem key={s} value={s}>
                {QUOTATION_STATUS_META[s].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(customerId || leadId) && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
            <FileText className="h-3 w-3" /> Filtered by {customerId ? 'customer' : 'lead'}
            <button className="font-medium text-foreground underline" onClick={() => router.push('/crm/quotations')}>
              clear
            </button>
          </span>
        )}
      </div>

      <QuotationTable
        quotations={data?.data ?? []}
        loading={isLoading}
        onOpen={(q) => router.push(`/crm/quotations/${q.id}`)}
      />

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Page {meta.page} of {meta.totalPages} · {meta.total} quotations
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}