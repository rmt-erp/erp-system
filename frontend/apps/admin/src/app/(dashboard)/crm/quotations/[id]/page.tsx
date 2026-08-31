'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Send, Eye, ThumbsUp, ThumbsDown, Copy, ArrowRightLeft, Save, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { ConfirmDialog } from '@/components/confirm-model';
import { useToast } from '@/hooks/use-toast';
import { formatDateForDisplay } from '@/lib/date-format';
import { quotationsApi } from '@/lib/api/quotationsApi';
import { customersApi } from '@/lib/api/customersApi';
import { leadsApi } from '@/lib/api/leadsApi';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { customerFullName } from '../../../../types/customer';
import { leadFullName } from '../../../../types/lead';
import { Quotation, QuotationStatus } from '../../../../types/quotation';
import { QuotationStatusBadge, QuotationPipelineStepper } from '../components/QuotationBadges';
import {
  QuotationForm,
  QuotationFormValue,
  defaultQuotationForm,
  toCreatePayload,
} from '../components/QuotationForm';

function toFormValue(q: Quotation, party: { type: 'customer' | 'lead'; id: string; label: string; subLabel?: string } | null): QuotationFormValue {
  return {
    party,
    validFrom: q.validFrom.slice(0, 10),
    validTill: q.validTill.slice(0, 10),
    adultsCount: q.adultsCount,
    childrenCount: q.childrenCount,
    infantsCount: q.infantsCount,
    currency: q.currency,
    discountAmount: Number(q.discountAmount) || 0,
    taxAmount: Number(q.taxAmount) || 0,
    termsAndConditions: q.termsAndConditions || '',
    notes: q.notes || '',
    items: q.items?.length ? q.items : [],
  };
}

export default function QuotationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { toast } = useToast();

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<QuotationFormValue>(defaultQuotationForm());
  const [saving, setSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<null | { type: 'status'; status: QuotationStatus } | { type: 'new-version' }>(null);
  const [acting, setActing] = useState(false);
  const [buildingItinerary, setBuildingItinerary] = useState(false);

  const { data: quotation, isLoading } = useQuery({
    queryKey: ['quotation', id],
    queryFn: () => quotationsApi.get(id),
  });

  const { data: party } = useQuery({
    queryKey: ['quotation-party', quotation?.customerId, quotation?.leadId],
    queryFn: async () => {
      if (quotation?.customerId) {
        const c = await customersApi.get(quotation.customerId);
        return { type: 'customer' as const, id: c.id, label: customerFullName(c), subLabel: c.customerNumber };
      }
      if (quotation?.leadId) {
        const l = await leadsApi.get(quotation.leadId);
        return { type: 'lead' as const, id: l.id, label: leadFullName(l), subLabel: l.leadNumber };
      }
      return null;
    },
    enabled: !!(quotation?.customerId || quotation?.leadId),
  });

  useEffect(() => {
    if (quotation) setForm(toFormValue(quotation, party ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotation, party]);

  const refetch = () => {
    qc.invalidateQueries({ queryKey: ['quotation', id] });
    qc.invalidateQueries({ queryKey: ['quotations'] });
  };

  const isDraft = quotation?.status === QuotationStatus.DRAFT;

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      await quotationsApi.update(id, toCreatePayload(form));
      toast({ title: 'Draft saved' });
      setEditing(false);
      refetch();
    } catch (e: any) {
      toast({ title: 'Failed to save', description: e?.response?.data?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const runStatusChange = async (status: QuotationStatus) => {
    setActing(true);
    try {
      await quotationsApi.updateStatus(id, status);
      toast({ title: `Marked as ${status}` });
      refetch();
    } catch (e: any) {
      toast({ title: 'Failed to update status', description: e?.response?.data?.message, variant: 'destructive' });
    } finally {
      setActing(false);
      setConfirmAction(null);
    }
  };

  // "Build Itinerary from this Quotation" — creates a new Itinerary
  // pre-filled from this quotation (see ItineraryService#createFromQuotation)
  // and hands the office straight to the itinerary plan editor to finish
  // it. This is Phase 1's replacement for the old placeholder "Convert to
  // booking" button, which didn't do anything real yet.
  const runBuildItinerary = async () => {
    setBuildingItinerary(true);
    try {
      const itinerary = await itineraryApi.createFromQuotation(id);
      toast({ title: 'Itinerary created', description: 'Finish planning it in the itinerary editor.' });
      router.push(`/itinerary/plan/${itinerary.id}`);
    } catch (e: any) {
      toast({ title: 'Failed to build itinerary', description: e?.response?.data?.message, variant: 'destructive' });
      setBuildingItinerary(false);
    }
  };

  const runNewVersion = async () => {
    setActing(true);
    try {
      const next = await quotationsApi.createNewVersion(id);
      toast({ title: `Created version ${next.version}` });
      router.push(`/crm/quotations/${next.id}`);
    } catch (e: any) {
      toast({ title: 'Failed to create new version', description: e?.response?.data?.message, variant: 'destructive' });
    } finally {
      setActing(false);
      setConfirmAction(null);
    }
  };

  if (isLoading || !quotation) {
    return <div className="mx-auto max-w-4xl px-4 py-10 text-sm text-muted-foreground">Loading…</div>;
  }

  return (
    <div className="page-enter mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <div>
        <button
          onClick={() => router.push('/crm/quotations')}
          className="mb-3 flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All quotations
        </button>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">{quotation.quotationNumber}</h1>
              <span className="rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 text-xs text-muted-foreground">
                v{quotation.version}
              </span>
              {quotation.parentQuotationId && (
                <Link href={`/crm/quotations/${quotation.parentQuotationId}`} className="text-xs text-muted-foreground underline">
                  view previous version
                </Link>
              )}
            </div>
            {party && party.type === 'customer' && (
              <Link href={`/crm/customers/${party.id}`} className="mt-1 inline-block text-sm text-muted-foreground hover:text-foreground">
                {party.label} <span className="text-xs">(Customer · {party.subLabel})</span>
              </Link>
            )}
            {party && party.type === 'lead' && (
              <p className="mt-1 text-sm text-muted-foreground">
                {party.label} <span className="text-xs">(Lead · {party.subLabel})</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {isDraft && !editing && (
              <Can permission="crm.quotations.edit">
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                </Button>
              </Can>
            )}
            {editing && (
              <>
                <Button variant="outline" size="sm" onClick={() => { setEditing(false); setForm(toFormValue(quotation, party ?? null)); }}>
                  <X className="mr-1.5 h-3.5 w-3.5" /> Cancel
                </Button>
                <Button size="sm" onClick={handleSaveDraft} disabled={saving}>
                  <Save className="mr-1.5 h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save draft'}
                </Button>
              </>
            )}

            <Can permission="crm.quotations.edit">
              {isDraft && (
                <Button size="sm" onClick={() => setConfirmAction({ type: 'status', status: QuotationStatus.SENT })}>
                  <Send className="mr-1.5 h-3.5 w-3.5" /> Mark as sent
                </Button>
              )}
              {quotation.status === QuotationStatus.SENT && (
                <Button size="sm" variant="outline" onClick={() => setConfirmAction({ type: 'status', status: QuotationStatus.VIEWED })}>
                  <Eye className="mr-1.5 h-3.5 w-3.5" /> Mark as viewed
                </Button>
              )}
              {(quotation.status === QuotationStatus.SENT || quotation.status === QuotationStatus.VIEWED) && (
                <>
                  <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => setConfirmAction({ type: 'status', status: QuotationStatus.ACCEPTED })}>
                    <ThumbsUp className="mr-1.5 h-3.5 w-3.5" /> Accept
                  </Button>
                  <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" onClick={() => setConfirmAction({ type: 'status', status: QuotationStatus.REJECTED })}>
                    <ThumbsDown className="mr-1.5 h-3.5 w-3.5" /> Reject
                  </Button>
                </>
              )}
              {quotation.status !== QuotationStatus.CONVERTED && (
                <Button size="sm" variant="outline" onClick={() => setConfirmAction({ type: 'new-version' })}>
                  <Copy className="mr-1.5 h-3.5 w-3.5" /> New version
                </Button>
              )}
              {quotation.status === QuotationStatus.ACCEPTED && (
                <Button size="sm" variant="outline" onClick={runBuildItinerary} disabled={buildingItinerary}>
                  <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5" />
                  {buildingItinerary ? 'Building…' : 'Build itinerary from this quotation'}
                </Button>
              )}
            </Can>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm">
        <QuotationPipelineStepper status={quotation.status} />
      </div>

      <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm">
        <QuotationForm value={form} onChange={setForm} lockParty disabled={!editing} />
      </div>

      <div className="grid grid-cols-2 gap-4 text-xs text-muted-foreground sm:grid-cols-4">
        <div>
          <p className="font-medium text-foreground">Sent</p>
          <p>{quotation.sentAt ? formatDateForDisplay(quotation.sentAt) : '—'}</p>
        </div>
        <div>
          <p className="font-medium text-foreground">Viewed</p>
          <p>{quotation.viewedAt ? formatDateForDisplay(quotation.viewedAt) : '—'}</p>
        </div>
        <div>
          <p className="font-medium text-foreground">Responded</p>
          <p>{quotation.respondedAt ? formatDateForDisplay(quotation.respondedAt) : '—'}</p>
        </div>
        <div>
          <p className="font-medium text-foreground">Created</p>
          <p>{formatDateForDisplay(quotation.createdAt)}</p>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmAction}
        title={
          confirmAction?.type === 'new-version'
            ? 'Create a new version?'
            : `Mark as ${confirmAction?.type === 'status' ? confirmAction.status : ''}?`
        }
        description={
          confirmAction?.type === 'new-version'
            ? 'This creates a fresh Draft (v' + (quotation.version + 1) + ') copied from this quotation so you can revise pricing without losing history.'
            : 'This updates the quotation status and is visible to anyone with access to this record.'
        }
        confirmLabel={confirmAction?.type === 'new-version' ? 'Create version' : 'Confirm'}
        variant={confirmAction?.type === 'status' && confirmAction.status === QuotationStatus.REJECTED ? 'danger' : 'default'}
        isLoading={acting}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction?.type === 'new-version') runNewVersion();
          else if (confirmAction?.type === 'status') runStatusChange(confirmAction.status);
        }}
      />
    </div>
  );
}