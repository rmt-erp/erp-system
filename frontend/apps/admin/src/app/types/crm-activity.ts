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
  outcome: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateActivityPayload {
  customerId?: string;
  leadId?: string;
  activityType: ActivityType;
  subject: string;
  description?: string;
  scheduledAt?: string;
  assignedTo?: string;
}

export interface UpdateActivityPayload {
  subject?: string;
  description?: string;
  scheduledAt?: string;
  activityType?: ActivityType;
  status?: ActivityStatus;
  assignedTo?: string;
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
  assignedTo?: string;
  status?: ActivityStatus;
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