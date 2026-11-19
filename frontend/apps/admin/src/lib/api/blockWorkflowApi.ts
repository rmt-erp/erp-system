import { apiClient } from './client';
import type { BookingTaskPriority, BookingPaxDetail, BookingRoomAssignment } from './bookingApi';

/**
 * The steps that follow creating a block booking (assign tasks → confirm / cancel the departure → QT Generate).
 * Mirrors backend utils/block-workflow.util.ts and services/booking-block-workflow.service.ts.
 */
export type BlockStage =
  | 'created'
  | 'tasks_assigned'
  | 'departure_confirmed'
  | 'qt_generated'
  | 'handed_over'
  | 'cancelled';

export interface BlockWorkflowTarget {
  /** Itinerary-table section whose owning department receives it: stay | flight | transport | permit. */
  section: 'stay' | 'flight' | 'transport' | 'permit';
  /** What Sales calls the department: Reservation, Ticketing, Transport, Permit. */
  label: string;
  /** true = a real task to work on; false = information only. */
  action: boolean;
  departmentNames: string[];
  /** false when no active department owns this section (Settings → Departments). */
  ready: boolean;
  /** This department has already been given its task / notification. */
  assigned: boolean;
  /** When it was told (ISO), if it has been. */
  assignedAt: string | null;
}

/** A department told once the QT is generated. `headline` is the first line of its task and e-mail subject. */
export interface BlockFinalTarget {
  section: 'stay' | 'flight' | 'transport' | 'permit';
  label: string;
  headline: string;
  /** true = the QT cannot be generated without an active department for it. */
  required: boolean;
  ready: boolean;
}

export interface BlockWorkflowState {
  bookingId: string;
  stage: BlockStage;
  stageLabel: string;
  stageUpdatedAt: string | null;
  cancelReason: string | null;
  /** The QT ref number — null until QT Generate. */
  bookingNumber: string | null;
  targets: BlockWorkflowTarget[];
  finalTargets: BlockFinalTarget[];
  can: {
    assignTasks: boolean;
    confirmDeparture: boolean;
    cancelDeparture: boolean;
    /** Open QT Generate (departure confirmed). */
    qtGenerate: boolean;
    /** Legacy — always false now: QT Generate no longer tells the departments, so there is nothing to retry. */
    handover: boolean;
  };
}

export interface BlockWorkflowResult {
  stage: BlockStage;
  sent: { section: string; label: string; action: boolean; taskId: string }[];
  skipped: { section: string; label: string }[];
}

export interface BlockQtResult {
  stage: BlockStage;
  bookingNumber: string;
  sent: { section: string; label: string; headline: string; taskId: string }[];
  skipped: { section: string; label: string }[];
  /** Legacy — always null: QT Generate does not tell the departments any more. */
  handoverError: string | null;
}

export interface QtGeneratePayload {
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  paxDetails: BookingPaxDetail[];
  roomAssignments: BookingRoomAssignment[];
  /** Legacy — ignored: no department task is created by QT Generate. */
  note?: string;
  /** Legacy — ignored. */
  dueDate?: string;
}

export interface AssignBlockTasksPayload {
  /**
   * Which department(s) to tell — each department is assigned on its own: stay (Reservation), flight
   * (Ticketing), transport, permit. Omit to tell every department that has not been told yet.
   */
  sections?: BlockWorkflowTarget['section'][];
  note?: string;
  priority?: BookingTaskPriority;
  /** yyyy-MM-dd — due date of the Reservation / Ticketing tasks. */
  dueDate?: string;
}

const base = (bookingId: string) => `/bookings/${bookingId}/block`;

export const blockWorkflowApi = {
  state: (bookingId: string) =>
    apiClient.get<BlockWorkflowState>(`${base(bookingId)}/workflow`).then((r) => r.data),

  assignTasks: (bookingId: string, payload: AssignBlockTasksPayload) =>
    apiClient.post<BlockWorkflowResult>(`${base(bookingId)}/assign-tasks`, payload).then((r) => r.data),

  confirmDeparture: (bookingId: string) =>
    apiClient.post<{ stage: BlockStage }>(`${base(bookingId)}/confirm-departure`, {}).then((r) => r.data),

  cancelDeparture: (bookingId: string, reason?: string) =>
    apiClient
      .post<BlockWorkflowResult>(`${base(bookingId)}/cancel-departure`, { reason: reason?.trim() || undefined })
      .then((r) => r.data),

  /** Saves pax + rooms + pre/post-night stays, generates the QT ref number and locks the booking. Tells nobody. */
  qtGenerate: (bookingId: string, payload: QtGeneratePayload) =>
    apiClient.post<BlockQtResult>(`${base(bookingId)}/qt-generate`, payload).then((r) => r.data),

  /** Legacy — not used by the app any more (QT Generate no longer tells the departments). */
  handover: (bookingId: string, payload: { note?: string; dueDate?: string } = {}) =>
    apiClient.post<BlockQtResult>(`${base(bookingId)}/handover`, payload).then((r) => r.data),
};