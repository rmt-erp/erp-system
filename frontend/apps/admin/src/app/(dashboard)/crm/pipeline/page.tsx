'use client';

// Lead → Quotation → Booking pipeline view (CRM funnel Phase 2, item 3).
// This is the thin data-fetching container for components/PipelineKanBan.tsx
// — same split as leads/page.tsx vs leads/components/LeadKanBan.tsx. Gated
// on crm.leads.view, matching the Leads page precedent, since there's no
// dedicated crm.pipeline.view permission and the quotations controller is
// ungated at the controller level (per-action checks apply to writes).

import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { useToast } from '@/hooks/use-toast';
import { leadsApi, usersApi } from '@/lib/api/leadsApi';
import { quotationsApi } from '@/lib/api/quotationsApi';
import { bookingApi, Booking } from '@/lib/api/bookingApi';
import { LeadStatus } from '../../../types/lead';
import { QuotationStatus } from '../../../types/quotation';
import { PipelineKanban } from '../components/PipelineKanBan';

// The five pre-quotation lead stages the board shows as columns — mirrors
// LEAD_FUNNEL_STAGES in PipelineKanBan.tsx. WON/LOST/DORMANT are terminal
// lead outcomes, not part of this funnel, so we don't fetch them here.
// LeadQuery.statuses is comma-separated (see types/lead.ts), not an array.
const FUNNEL_LEAD_STATUSES = [
  LeadStatus.NEW,
  LeadStatus.CONTACTED,
  LeadStatus.QUALIFIED,
  LeadStatus.PROPOSAL_SENT,
  LeadStatus.NEGOTIATION,
].join(',');

export default function PipelinePage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: leadsData, isLoading: leadsLoading } = useQuery({
    queryKey: ['pipeline-leads'],
    queryFn: () => leadsApi.list({ statuses: FUNNEL_LEAD_STATUSES, page: 1, limit: 200 }),
  });

  // QuotationQuery only supports a single `status`, not a list (see
  // types/quotation.ts) — the board needs every pipeline stage including
  // CONVERTED (for the "Won" column), so we fetch unfiltered and let
  // PipelineKanban's client-side filtering do the bucketing, same as it
  // already does for the stage columns.
  const { data: quotationsData, isLoading: quotationsLoading } = useQuery({
    queryKey: ['pipeline-quotations'],
    queryFn: () => quotationsApi.list({ page: 1, limit: 200 }),
  });

  const { data: users = [] } = useQuery({
    queryKey: ['users-directory'],
    queryFn: () => usersApi.list(),
  });

  const leads = leadsData?.data ?? [];
  const quotations = quotationsData?.data ?? [];

  // "Won" cards need their linked booking for deal value + link-through —
  // fetch bookings for the converted quotations only, not the whole table.
  const convertedBookingIds = useMemo(
    () =>
      quotations
        .filter((q) => q.status === QuotationStatus.CONVERTED && q.convertedToBookingId)
        .map((q) => q.convertedToBookingId as string),
    [quotations],
  );

  const { data: bookingsData } = useQuery({
    queryKey: ['pipeline-bookings', convertedBookingIds],
    queryFn: () => bookingApi.list({ limit: 200 }),
    enabled: convertedBookingIds.length > 0,
  });

  const bookingsById = useMemo(() => {
    const map = new Map<string, Booking>();
    for (const b of bookingsData?.data ?? []) {
      if (convertedBookingIds.includes(b.id)) map.set(b.id, b);
    }
    return map;
  }, [bookingsData, convertedBookingIds]);

  const refetchAll = () => {
    qc.invalidateQueries({ queryKey: ['pipeline-leads'] });
    qc.invalidateQueries({ queryKey: ['pipeline-quotations'] });
    qc.invalidateQueries({ queryKey: ['pipeline-bookings'] });
  };

  const handleMoveLead = async (lead: any, status: LeadStatus) => {
    try {
      await leadsApi.updateStatus(lead.id, status);
      toast({ title: `Lead moved to ${status}` });
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Failed to move lead', description: e?.message, variant: 'destructive' });
    }
  };

  const handleMoveQuotation = async (quotation: any, status: QuotationStatus) => {
    try {
      await quotationsApi.updateStatus(quotation.id, status);
      toast({ title: `Quotation moved to ${status}` });
      refetchAll();
    } catch (e: any) {
      toast({ title: 'Failed to move quotation', description: e?.message, variant: 'destructive' });
    }
  };

  return (
    <Can
      permission="crm.leads.view"
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <AccessDeniedFallback mode="inline" action="view the pipeline" />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Pipeline</h1>
            <p className="text-sm text-muted-foreground">
              Every lead and quotation on one board, from first contact through to a booked, paid trip.
            </p>
          </div>
        </div>

        {leadsLoading || quotationsLoading ? (
          <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
            Loading pipeline…
          </div>
        ) : (
          <PipelineKanban
            leads={leads}
            quotations={quotations}
            bookingsById={bookingsById}
            users={users}
            onMoveLead={handleMoveLead}
            onMoveQuotation={handleMoveQuotation}
          />
        )}
      </div>
    </Can>
  );
}