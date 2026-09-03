'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  CheckCircle2,
  Phone,
  Mail,
  ClipboardList,
  CalendarClock,
  StickyNote,
  Users as MeetingIcon,
  PhoneCall,
  FileText,
  Briefcase,
  Send,
  Eye,
  Wallet,
  ArrowUpRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { useToast } from '@/hooks/use-toast';
import { timelineApi, activitiesApi } from '@/lib/api/activitiesApi';
import { quotationsApi } from '@/lib/api/quotationsApi';
import { bookingApi } from '@/lib/api/bookingApi';
import { paymentsApi } from '@/lib/api/paymentsApi';
import { emailLogApi } from '@/lib/api/emailApi';
import { EmailLogStatus } from '@/app/types/email';
import { QuotationStatus, type Quotation } from '../../../types/quotation';
import {
  ActivityStatus,
  ActivityType,
  ACTIVITY_STATUS_META,
  TimelineEntry,
  QuotationTimelineEvent,
  BookingTimelineEvent,
} from '../../../types/crm-activity';
import { TaskFormDialog, type TimelineEntityType } from './TaskFormDialog';
import { LogCommunicationDialog } from './LogCommunicationDialog';

// ── Quotation/booking lifecycle events, merged in read-side ────────────────
// CRM funnel Phase 2: "every real interaction shows up automatically, not
// just manually-logged ones." These are synthesized from the existing
// Quotation/Booking/BookingPayment API responses — no new activity rows are
// created for them, per the phase spec. See QuotationTimelineEvent /
// BookingTimelineEvent in types/crm-activity.ts.

function quotationEvents(q: Quotation): Extract<TimelineEntry, { kind: 'quotation' }>[] {
  const events: { event: QuotationTimelineEvent; timestamp: string | null }[] = [
    { event: 'created', timestamp: q.createdAt },
    { event: 'sent', timestamp: q.sentAt },
    { event: 'viewed', timestamp: q.viewedAt },
    {
      event: q.status === QuotationStatus.REJECTED ? 'rejected' : 'accepted',
      timestamp: q.status === QuotationStatus.ACCEPTED || q.status === QuotationStatus.REJECTED ? q.respondedAt : null,
    },
    { event: 'converted', timestamp: q.convertedAt },
  ];

  return events
    .filter((e): e is { event: QuotationTimelineEvent; timestamp: string } => !!e.timestamp)
    .map((e) => ({
      kind: 'quotation' as const,
      id: `quotation-${q.id}-${e.event}`,
      timestamp: e.timestamp,
      event: e.event,
      quotationId: q.id,
      quotationNumber: q.quotationNumber,
      amount: q.totalAmount,
      currency: q.currency,
    }));
}

function bookingEvents(
  b: { id: string; bookingNumber: string; createdAt: string; pdfSentAt: string | null; totalAmount: number; currency: string },
  payments: { id: string; amount: number; currency: string; createdAt: string }[],
): Extract<TimelineEntry, { kind: 'booking' }>[] {
  const events: Extract<TimelineEntry, { kind: 'booking' }>[] = [
    {
      kind: 'booking',
      id: `booking-${b.id}-created`,
      timestamp: b.createdAt,
      event: 'created',
      bookingId: b.id,
      bookingNumber: b.bookingNumber,
      amount: b.totalAmount,
      currency: b.currency,
    },
  ];

  if (b.pdfSentAt) {
    events.push({
      kind: 'booking',
      id: `booking-${b.id}-pdf-sent`,
      timestamp: b.pdfSentAt,
      event: 'pdf_sent',
      bookingId: b.id,
      bookingNumber: b.bookingNumber,
      amount: null,
      currency: null,
    });
  }

  for (const p of payments) {
    events.push({
      kind: 'booking',
      id: `booking-payment-${p.id}`,
      timestamp: p.createdAt,
      event: 'payment_received',
      bookingId: b.id,
      bookingNumber: b.bookingNumber,
      amount: p.amount,
      currency: p.currency,
    });
  }

  return events;
}

function emailLogEvents(logs: import('@/app/types/email').EmailLog[]): Extract<TimelineEntry, { kind: 'email_log' }>[] {
  return logs.map((log) => ({
    kind: 'email_log' as const,
    id: log.id,
    timestamp: log.createdAt,
    subject: log.subject,
    to: log.to,
    status: log.status,
    sourceTitle: log.sourceTitle,
    templateName: log.templateName,
    sentByName: log.sentByName,
  }));
}

const QUOTATION_EVENT_LABEL: Record<QuotationTimelineEvent, string> = {
  created: 'Quotation created',
  sent: 'Quotation sent',
  viewed: 'Quotation viewed by customer',
  accepted: 'Quotation accepted',
  rejected: 'Quotation rejected',
  expired: 'Quotation expired',
  converted: 'Quotation converted to booking',
};

const BOOKING_EVENT_LABEL: Record<BookingTimelineEvent, string> = {
  created: 'Booking created',
  pdf_sent: 'Itinerary PDF sent',
  payment_received: 'Payment received',
};

const ACTIVITY_ICON: Record<ActivityType, React.ElementType> = {
  [ActivityType.TASK]: ClipboardList,
  [ActivityType.CALL]: Phone,
  [ActivityType.MEETING]: MeetingIcon,
  [ActivityType.FOLLOW_UP]: CalendarClock,
  [ActivityType.EMAIL]: Mail,
  [ActivityType.NOTE]: StickyNote,
};

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function TimelineItem({ entry, onCompleted }: { entry: TimelineEntry; onCompleted: (id: string) => void }) {
  if (entry.kind === 'activity') {
    const Icon = ACTIVITY_ICON[entry.activityType];
    const statusMeta = ACTIVITY_STATUS_META[entry.status];
    const isDone = entry.status === ActivityStatus.COMPLETED || entry.status === ActivityStatus.CANCELLED;
    return (
      <div className="flex gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground">{entry.subject}</p>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border}`}>
              {statusMeta.label}
            </span>
          </div>
          {entry.description && <p className="mt-1 text-xs text-muted-foreground">{entry.description}</p>}
          {entry.outcome && <p className="mt-1 text-xs italic text-muted-foreground">Outcome: {entry.outcome}</p>}
          <div className="mt-2 flex items-center justify-between">
            <p className="text-[11px] text-muted-foreground">
              {entry.scheduledAt ? `Scheduled ${new Date(entry.scheduledAt).toLocaleString()}` : timeAgo(entry.timestamp)}
            </p>
            {!isDone && (
              <Can permission="crm.activities.manage">
                <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={() => onCompleted(entry.id)}>
                  <CheckCircle2 className="mr-1 h-3 w-3" /> Mark done
                </Button>
              </Can>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (entry.kind === 'communication') {
    const Icon = entry.communicationType === 'call' ? Phone : Mail;
    return (
      <div className="flex gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-600">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium capitalize text-foreground">
              {entry.direction} {entry.communicationType}
            </p>
            {entry.callOutcome && (
              <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {entry.callOutcome}
              </span>
            )}
          </div>
          {entry.subject && <p className="mt-1 text-xs font-medium text-foreground">{entry.subject}</p>}
          {entry.message && <p className="mt-1 text-xs text-muted-foreground">{entry.message}</p>}
          <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
            <span>{timeAgo(entry.timestamp)}</span>
            {entry.callDuration != null && <span>{entry.callDuration}s</span>}
            {entry.openedAt && <span>Opened</span>}
          </div>
        </div>
      </div>
    );
  }

  // ── Real sent email (read-side merge, sourced from EmailLog) ─────────────
  // Auto-pulled from the actual "Send Email" flows (itinerary/quotation/
  // booking) instead of being manually typed in — see emailLogEvents() above.
  if (entry.kind === 'email_log') {
    const failed = entry.status === EmailLogStatus.FAILED;
    return (
      <div className="flex gap-3">
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${failed ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-600'}`}>
          <Mail className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground">{entry.subject}</p>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                failed
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              {failed ? 'Failed to send' : 'Sent'}
            </span>
          </div>
          <p className="mt-1 truncate text-xs text-muted-foreground">To: {entry.to.join(', ')}</p>
          {(entry.templateName || entry.sourceTitle) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {[entry.templateName, entry.sourceTitle].filter(Boolean).join(' · ')}
            </p>
          )}
          <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
            <span>{timeAgo(entry.timestamp)}</span>
            {entry.sentByName && <span>by {entry.sentByName}</span>}
          </div>
        </div>
      </div>
    );
  }

  // ── Quotation lifecycle event (read-side merge, Phase 2) ────────────────
  // Click-through to the quotation detail page — same "link to the source
  // record" convention as BookingsTab's booking links / the backend's
  // linkedName()/vendorLink() hyperlink pattern in itinerary-pdf.service.ts.
  if (entry.kind === 'quotation') {
    const QuotationIcon = entry.event === 'sent' ? Send : entry.event === 'viewed' ? Eye : FileText;
    return (
      <div className="flex gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-600">
          <QuotationIcon className="h-4 w-4" />
        </div>
        <Link
          href={`/crm/quotations/${entry.quotationId}`}
          className="group min-w-0 flex-1 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm transition-colors hover:border-primary/40"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground">{QUOTATION_EVENT_LABEL[entry.event]}</p>
            <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {entry.quotationNumber} · {Number(entry.amount).toLocaleString(undefined, { style: 'currency', currency: entry.currency || 'USD' })}
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">{timeAgo(entry.timestamp)}</p>
        </Link>
      </div>
    );
  }

  // ── Booking lifecycle event (read-side merge, Phase 2) ───────────────────
  const BookingIcon = entry.event === 'pdf_sent' ? Send : entry.event === 'payment_received' ? Wallet : Briefcase;
  return (
    <div className="flex gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
        <BookingIcon className="h-4 w-4" />
      </div>
      <Link
        href={`/bookings/${entry.bookingId}`}
        className="group min-w-0 flex-1 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm transition-colors hover:border-primary/40"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-foreground">{BOOKING_EVENT_LABEL[entry.event]}</p>
          <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {entry.bookingNumber}
          {entry.amount != null && (
            <> · {Number(entry.amount).toLocaleString(undefined, { style: 'currency', currency: entry.currency || 'USD' })}</>
          )}
        </p>
        <p className="mt-2 text-[11px] text-muted-foreground">{timeAgo(entry.timestamp)}</p>
      </Link>
    </div>
  );
}

/**
 * Unified activity timeline (tasks + calls + emails) for a customer or lead.
 * Reused as-is from the Customer 360 "Timeline" tab and the Lead detail
 * sheet — pass `entityType` + `entityId` and the query key/actions adjust
 * automatically. Includes a quick action to add a follow-up task or log a
 * call that already happened; emails need no manual action since every real
 * send already lands here automatically via emailLogEvents().
 */
export function TimelineFeed({
  entityType,
  entityId,
  compact = false,
  showQuickActions = true,
}: {
  entityType: TimelineEntityType;
  entityId: string;
  /** Tighter heading/spacing for use inside a sheet rather than a full tab. */
  compact?: boolean;
  /**
   * Hide the "Log call" / "New meeting" / "New task" buttons (and the
   * modals they open). Set to false where those actions live elsewhere —
   * e.g. the Lead detail page, which puts them in their own tabs with
   * inline (non-modal) composers instead. Defaults to true so every other
   * existing usage (Customer 360, Agent 360, compact sheets) is unchanged.
   */
  showQuickActions?: boolean;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [meetingDialogOpen, setMeetingDialogOpen] = useState(false);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [logCallOpen, setLogCallOpen] = useState(false);

  const queryKey = [`${entityType}-timeline`, entityId];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => timelineApi.get(entityType, entityId),
    enabled: !!entityId,
  });

  // ── CRM funnel Phase 2: merge in quotation status changes + booking
  // lifecycle events, read-side only (no new Activity rows). Sourced from
  // the existing Quotation/Booking/BookingPayment APIs, filtered the same
  // way BookingsTab/quotations already filter by customerId — just with
  // leadId as the alternative when this feed is showing a lead instead of
  // a customer (see the leadId filter added to BookingFilterDto for this).
  const crmEventsQueryKey = [`${entityType}-timeline-crm-events`, entityId];

  const { data: crmEvents } = useQuery({
    queryKey: crmEventsQueryKey,
    queryFn: async () => {
      // Quotations don't carry an agentId (only leadId/customerId), so for
      // the Agent 360 view we merge in bookings only — an agent's
      // quotation-stage activity isn't tracked per-agent anywhere yet.

      // Real sent emails — auto-pulled from the EmailLog table (same data as
      // the Sent Emails page) rather than manually logged, keyed by whichever
      // FK matches this entity.
      const emailFilter =
        entityType === 'customer' ? { customerId: entityId } : entityType === 'agent' ? { agentId: entityId } : { leadId: entityId };
      const emailLogsPromise = emailLogApi
        .list({ ...emailFilter, limit: 100 })
        .then((res) => emailLogEvents(res.data))
        .catch(() => []);

      if (entityType === 'agent') {
        const [bookingsRes, fromEmailLogs] = await Promise.all([
          bookingApi.list({ agentId: entityId, limit: 100 }),
          emailLogsPromise,
        ]);
        const bookings = bookingsRes.data;
        const paymentsByBooking = await Promise.all(
          bookings.map((b) => paymentsApi.list({ bookingId: b.id }).catch(() => [])),
        );
        return [...bookings.flatMap((b, i) => bookingEvents(b, paymentsByBooking[i])), ...fromEmailLogs];
      }

      const filter = entityType === 'customer' ? { customerId: entityId } : { leadId: entityId };

      const [quotationsRes, bookingsRes, fromEmailLogs] = await Promise.all([
        quotationsApi.list({ ...filter, limit: 100 }),
        bookingApi.list({ ...filter, limit: 100 }),
        emailLogsPromise,
      ]);

      const bookings = bookingsRes.data;
      const paymentsByBooking = await Promise.all(
        bookings.map((b) => paymentsApi.list({ bookingId: b.id }).catch(() => [])),
      );

      const fromQuotations = quotationsRes.data.flatMap(quotationEvents);
      const fromBookings = bookings.flatMap((b, i) => bookingEvents(b, paymentsByBooking[i]));

      return [...fromQuotations, ...fromBookings, ...fromEmailLogs];
    },
    enabled: !!entityId,
  });

  const refetch = () => {
    qc.invalidateQueries({ queryKey });
    qc.invalidateQueries({ queryKey: crmEventsQueryKey });
  };

  const handleComplete = async (activityId: string) => {
    try {
      await activitiesApi.complete(activityId);
      toast({ title: 'Task marked complete' });
      refetch();
    } catch (e: any) {
      toast({ title: 'Failed to update task', description: e?.message, variant: 'destructive' });
    }
  };

  const entries = [...(data?.data ?? []), ...(crmEvents ?? [])].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className={compact ? 'text-xs font-semibold uppercase tracking-wider text-muted-foreground' : 'text-sm font-semibold text-foreground'}>
            {compact ? 'Timeline' : 'Activity Timeline'}
          </h3>
          {!compact && (
            <p className="text-xs text-muted-foreground">
              Tasks, calls, emails, quotations, and bookings for this {entityType}. Emails are pulled in automatically
              from what's actually been sent.
            </p>
          )}
        </div>
        {showQuickActions && (
          <Can permission="crm.activities.manage">
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setLogCallOpen(true)}>
                <PhoneCall className="mr-1.5 h-3.5 w-3.5" /> Log call
              </Button>
              <Button size="sm" variant="outline" onClick={() => setMeetingDialogOpen(true)}>
                <MeetingIcon className="mr-1.5 h-3.5 w-3.5" /> New meeting
              </Button>
              <Button size="sm" onClick={() => setTaskDialogOpen(true)}>
                <Plus className="mr-1.5 h-3.5 w-3.5" /> New task
              </Button>
            </div>
          </Can>
        )}
      </div>

      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      )}

      {!isLoading && entries.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-12 text-center">
          <ClipboardList className="h-8 w-8 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium text-foreground">No activity yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Tasks, calls, emails, quotations, and bookings will show up here as they happen.</p>
        </div>
      )}

      {!isLoading && entries.length > 0 && (
        <div className="space-y-3">
          {entries.map((entry) => (
            <TimelineItem key={`${entry.kind}-${entry.id}`} entry={entry} onCompleted={handleComplete} />
          ))}
        </div>
      )}

      {showQuickActions && (
        <>
          <TaskFormDialog
            open={meetingDialogOpen}
            onOpenChange={setMeetingDialogOpen}
            entityType={entityType}
            entityId={entityId}
            onAdded={() => refetch()}
            defaultType={ActivityType.MEETING}
            lockType
          />
          <TaskFormDialog
            open={taskDialogOpen}
            onOpenChange={setTaskDialogOpen}
            entityType={entityType}
            entityId={entityId}
            onAdded={() => refetch()}
            defaultType={ActivityType.TASK}
            lockType
          />
          <LogCommunicationDialog
            open={logCallOpen}
            onOpenChange={setLogCallOpen}
            entityType={entityType}
            entityId={entityId}
            onLogged={() => refetch()}
          />
        </>
      )}
    </div>
  );
}