// app/types/crm-activity.ts
// Types mirroring backend/apps/api-gateway/src/modules/crm/entities/activity.entity.ts,
// communication.entity.ts, and the merged /crm/timeline/:type/:id endpoint.

export enum ActivityType {
  TASK = 'task',
  CALL = 'call',
  MEETING = 'meeting',
  FOLLOW_UP = 'follow_up',
  EMAIL = 'email',
  NOTE = 'note',
}

export enum ActivityStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  OVERDUE = 'overdue',
}

export enum ActivityPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  URGENT = 'urgent',
}

export interface Activity {
  id: string;
  customerId: string | null;
  leadId: string | null;
  activityType: ActivityType;
  subject: string;
  description: string | null;
  scheduledAt: string | null;
  completedAt: string | null;
  assignedTo: string | null;
  status: ActivityStatus;
  priority: ActivityPriority;
  outcome: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateActivityPayload {
  customerId?: string;
  leadId?: string;
  agentId?: string;
  activityType: ActivityType;
  subject: string;
  description?: string;
  scheduledAt?: string;
  assignedTo?: string;
  priority?: ActivityPriority;
  /** Initial status; server defaults to `pending` when omitted. */
  status?: ActivityStatus;
}

export interface UpdateActivityPayload {
  subject?: string;
  description?: string;
  scheduledAt?: string;
  activityType?: ActivityType;
  status?: ActivityStatus;
  assignedTo?: string;
  priority?: ActivityPriority;
  outcome?: string;
}

/** Shape returned by GET /crm/activities/due — an Activity enriched with the
 *  linked customer/lead's display name so dashboard widgets don't need a
 *  separate lookup per row. */
export interface DueTask extends Activity {
  customerName: string | null;
  leadName: string | null;
}

export interface ActivityQuery {
  customerId?: string;
  leadId?: string;
  agentId?: string;
  assignedTo?: string;
  status?: ActivityStatus;
  priority?: ActivityPriority;
  activityType?: ActivityType;
  dueOnly?: boolean;
  myTasksOnly?: boolean;
  page?: number;
  limit?: number;
}

export interface Communication {
  id: string;
  customerId: string | null;
  leadId: string | null;
  communicationType: 'call' | 'email' | 'sms' | 'whatsapp' | string;
  direction: 'inbound' | 'outbound' | string;
  subject: string | null;
  message: string | null;
  callDuration: number | null;
  callOutcome: string | null;
  sentBy: string | null;
  sentAt: string | null;
  openedAt: string | null;
  createdAt: string;
}

/**
 * Quotation/booking lifecycle events merged into the timeline read-side by
 * TimelineFeed (see crm/components/TImeLIneFeed.tsx) — CRM funnel Phase 2.
 * These are NOT persisted Activity rows; they're synthesized client-side
 * from the existing Quotation/Booking/BookingPayment API responses each
 * time the timeline is fetched, per the "don't create new activity rows,
 * just merge them into the feed read-side" requirement. `id` is a stable
 * synthetic id (not a real backend record id) so React can key on it.
 */
export type QuotationTimelineEvent = 'created' | 'sent' | 'viewed' | 'accepted' | 'rejected' | 'expired' | 'converted';
export type BookingTimelineEvent = 'created' | 'pdf_sent' | 'payment_received';

export type TimelineEntry =
  | ({
      kind: 'activity';
      id: string;
      timestamp: string;
      activityType: ActivityType;
      status: ActivityStatus;
      subject: string;
      description: string | null;
      scheduledAt: string | null;
      completedAt: string | null;
      outcome: string | null;
      assignedTo: string | null;
    })
  | ({
      kind: 'communication';
      id: string;
      timestamp: string;
      communicationType: string;
      direction: string;
      subject: string | null;
      message: string | null;
      callDuration: number | null;
      callOutcome: string | null;
      sentAt: string | null;
      openedAt: string | null;
      sentBy: string | null;
    })
  | ({
      /**
       * A real, actually-sent email — sourced from the EmailLog table (see
       * mail/entities/email-log.entity.ts), i.e. the same data backing the
       * Sent Emails page. Replaces the old manually-typed "Log email" entry:
       * every send from the itinerary/quotation/booking email flows already
       * writes one of these rows, so the lead/customer/agent timeline can
       * just read them instead of asking someone to re-type what was sent.
       */
      kind: 'email_log';
      id: string;
      timestamp: string;
      subject: string;
      to: string[];
      status: string;
      sourceTitle: string | null;
      templateName: string | null;
      sentByName: string | null;
    })
  | ({
      kind: 'quotation';
      id: string;
      timestamp: string;
      event: QuotationTimelineEvent;
      quotationId: string;
      quotationNumber: string;
      amount: number;
      currency: string;
    })
  | ({
      kind: 'booking';
      id: string;
      timestamp: string;
      event: BookingTimelineEvent;
      bookingId: string;
      bookingNumber: string;
      amount: number | null;
      currency: string | null;
    });

export interface TimelineResponse {
  data: TimelineEntry[];
  total: number;
}

export const ACTIVITY_TYPE_META: Record<ActivityType, { label: string }> = {
  [ActivityType.TASK]: { label: 'Task' },
  [ActivityType.CALL]: { label: 'Call' },
  [ActivityType.MEETING]: { label: 'Meeting' },
  [ActivityType.FOLLOW_UP]: { label: 'Follow-up' },
  [ActivityType.EMAIL]: { label: 'Email' },
  [ActivityType.NOTE]: { label: 'Note' },
};

export const ACTIVITY_STATUS_META: Record<
  ActivityStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  [ActivityStatus.PENDING]: { label: 'Pending', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  [ActivityStatus.IN_PROGRESS]: { label: 'In progress', bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  [ActivityStatus.COMPLETED]: { label: 'Completed', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  [ActivityStatus.CANCELLED]: { label: 'Cancelled', bg: 'bg-gray-50', text: 'text-gray-500', border: 'border-gray-200' },
  [ActivityStatus.OVERDUE]: { label: 'Overdue', bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
};

export const ACTIVITY_PRIORITY_META: Record<
  ActivityPriority,
  { label: string; bg: string; text: string; border: string }
> = {
  [ActivityPriority.LOW]: { label: 'Low', bg: 'bg-slate-50', text: 'text-slate-600', border: 'border-slate-200' },
  [ActivityPriority.MEDIUM]: { label: 'Medium', bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  [ActivityPriority.HIGH]: { label: 'High', bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
  [ActivityPriority.URGENT]: { label: 'Urgent', bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
};