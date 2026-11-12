import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { hasBookingEditorRole, User } from '@app/auth';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingTask, BookingTaskStatus } from '../entities/booking-task.entity';
import { BookingTaskReply } from '../entities/booking-task-reply.entity';
import { Department } from '../../departments/entities/department.entity';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { BookingsService, LOCKED_BOOKING_STATUSES } from './bookings.service';
import { BookingHotelFinalTaskService } from './booking-hotel-final-task.service';
import { BookingTaskService } from './booking-task.service';
import { BookingOperationAccessService } from './booking-operation-access.service';
import { BookingAgentTeamAccessService } from './booking-agent-team-access.service';
import { AssignBlockTasksDto, BlockHandoverDto, CancelBlockDepartureDto, QtGenerateDto } from '../dto/block-workflow.dto';
import { planTripAmendment, toIsoDate } from '../utils/booking-trip-amend.util';
import { RevisionValidationError } from '../utils/booking-revision.util';
import { departmentOwnsSection, sectionForDepartment } from '../utils/task-section.util';
import {
  BLOCK_DEPARTMENT_TARGETS,
  BLOCK_FINAL_TARGETS,
  BLOCK_STAGE_LABEL,
  BlockDepartmentTarget,
  BlockFinalTarget,
  BlockStage,
  bookingDisplayRef,
  buildFinalNote,
  finalTaskMark,
  fmtBlockDate,
  isBlockStage,
  qtCompletenessProblems,
} from '../utils/block-workflow.util';

/** What the frontend panel needs to draw the "Next steps" card of a block booking. */
export interface BlockWorkflowState {
  bookingId: string;
  stage: BlockStage;
  stageLabel: string;
  stageUpdatedAt: Date | null;
  cancelReason: string | null;
  /** The QT ref number — null until QT Generate. */
  bookingNumber: string | null;
  /** The departments a block booking is sent to, and whether each has an active department set up. */
  targets: {
    section: string;
    label: string;
    action: boolean;
    departmentNames: string[];
    ready: boolean;
    /** This department has already been given its task / notification. */
    assigned: boolean;
    assignedAt: Date | null;
  }[];
  /** Who is told when the QT is generated (Phase 3), and whether each has an active department. */
  finalTargets: { section: string; label: string; headline: string; required: boolean; ready: boolean }[];
  /** What the signed-in user may do right now. */
  can: {
    assignTasks: boolean;
    confirmDeparture: boolean;
    cancelDeparture: boolean;
    /** Open QT Generate (departure confirmed). */
    qtGenerate: boolean;
    /** QT exists but the departments were not told — send the final tasks again. */
    handover: boolean;
  };
}

/** Result of QT Generate / the hand-over retry. */
export interface BlockQtResult {
  stage: BlockStage;
  bookingNumber: string;
  sent: { section: string; label: string; headline: string; taskId: string }[];
  skipped: { section: string; label: string }[];
  /** Set when the QT was generated but the departments could not be told (use the retry). */
  handoverError: string | null;
}

export interface BlockWorkflowResult {
  stage: BlockStage;
  /** One row per department that was told. `taskId` is the task that was created for it. */
  sent: { section: string; label: string; action: boolean; taskId: string }[];
  /** Information-only departments that have no active department yet (they were simply skipped). */
  skipped: { section: string; label: string }[];
}

const fmtDate = fmtBlockDate;

/**
 * The block-booking workflow (see utils/block-workflow.util.ts for the step diagram).
 *
 * This service only moves a block booking between steps and tells the departments. It does not touch
 * costing, pax, rooms or the booking ref number — those arrive with QT Generate (a later phase).
 *
 * Tasks are created through BookingTaskService#assignSection so they behave exactly like an
 * "Assign Task" on the Itinerary tab: shared with the whole owning department, same notification +
 * email, same chat. An information-only task (Transport, Permit) is closed straight after it is
 * created — the task row is what lets those users open the booking, but there is nothing for them to do.
 */
@Injectable()
export class BookingBlockWorkflowService {
  private readonly logger = new Logger(BookingBlockWorkflowService.name);
  /** Bookings whose departments are being told right now — stops a double click creating two tasks. */
  private readonly assigning = new Set<string>();

  constructor(
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(BookingTask) private readonly taskRepo: Repository<BookingTask>,
    @InjectRepository(BookingTaskReply) private readonly replyRepo: Repository<BookingTaskReply>,
    @InjectRepository(Department) private readonly departmentRepo: Repository<Department>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly bookingsService: BookingsService,
    private readonly taskService: BookingTaskService,
    private readonly hotelFinalTasks: BookingHotelFinalTaskService,
    private readonly operationAccess: BookingOperationAccessService,
    private readonly agentTeamAccess: BookingAgentTeamAccessService,
  ) {}

  // ── Reads ───────────────────────────────────────────────────────────────

  async getState(bookingId: string, user?: RequestUser | null): Promise<BlockWorkflowState> {
    const booking = await this.loadBlock(bookingId, user);
    const stage = this.stageOf(booking);
    const departments = await this.activeDepartments();
    // Cancelling a departure stays with the people who decide (creator / admin / Sales Admin). The Operation
    // member the booking was handed to may also confirm the departure, generate the QT and send the hand-over.
    const canDecide = await this.canDecide(booking, user);
    const canWork = canDecide || (await this.operationAccess.canWork(booking.id, user));
    const assignedAt = await this.assignedSections(booking.id);
    // Confirm / cancel is the FIRST step: it is open as soon as the block booking exists. ('tasks_assigned' only
    // survives on older bookings that were assigned under the previous flow — they are decided the same way.)
    const awaitingDecision = stage === 'created' || stage === 'tasks_assigned';
    const assignable = awaitingDecision;

    const allTargets = BLOCK_DEPARTMENT_TARGETS.map((t) => {
      const owning = departments.filter((d) => departmentOwnsSection(d, t.section));
      return {
        section: t.section as string,
        label: t.label,
        action: t.action,
        departmentNames: owning.map((d) => d.name),
        ready: owning.length > 0,
        assigned: assignedAt.has(t.section),
        assignedAt: assignedAt.get(t.section) ?? null,
      };
    });

    // Department staff (Reservation, Ticketing, Transport, Permit) only see THEIR OWN part of the block booking —
    // never another department's task. Sales / admins (who can decide) and anyone without a work department see all.
    const mine = canWork ? null : await this.viewerSection(user);
    const targets = mine && allTargets.some((t) => t.section === mine) ? allTargets.filter((t) => t.section === mine) : allTargets;

    return {
      bookingId: booking.id,
      stage,
      stageLabel: BLOCK_STAGE_LABEL[stage],
      stageUpdatedAt: booking.blockStageUpdatedAt ?? null,
      cancelReason: booking.blockCancelReason ?? null,
      bookingNumber: booking.bookingNumber || null,
      targets,
      finalTargets: BLOCK_FINAL_TARGETS.map((t) => ({
        section: t.section,
        label: t.label,
        headline: t.headline,
        required: t.required,
        ready: departments.some((d) => departmentOwnsSection(d, t.section)),
      })),
      can: {
        // Departments are told one by one, so this stays on while any department has not been told yet.
        assignTasks: assignable && allTargets.some((t) => !t.assigned),
        confirmDeparture: awaitingDecision && canWork,
        cancelDeparture: awaitingDecision && canDecide,
        qtGenerate: stage === 'departure_confirmed' && canWork,
        handover: stage === 'qt_generated' && canWork,
      },
    };
  }

  // ── Assign tasks (legacy) ───────────────────────────────────────────────
  //
  // Departments are now given their tasks from All Bookings → Block Booking → itinerary → Assign Task, which
  // creates ordinary section tasks through POST /bookings/:id/tasks/assign-section and does NOT move the stage.
  // This method is no longer called by the app; it is kept so older clients / scripts keep working.

  async assignTasks(bookingId: string, dto: AssignBlockTasksDto, user?: RequestUser | null): Promise<BlockWorkflowResult> {
    const booking = await this.loadBlock(bookingId, user);
    const stage = this.stageOf(booking);
    if (stage !== 'created' && stage !== 'tasks_assigned') {
      throw new BadRequestException('Tasks can only be assigned before the departure is confirmed or cancelled.');
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException('This block booking is cancelled.');
    }
    if (this.assigning.has(bookingId)) {
      throw new ConflictException('The departments are already being told. Refresh the page.');
    }

    this.assigning.add(bookingId);
    try {
      // Each department is told on its own: the caller names the department(s); no name = everyone not told yet.
      const done = await this.assignedSections(bookingId);
      const known = new Set<string>(BLOCK_DEPARTMENT_TARGETS.map((t) => t.section));
      const wanted = (dto.sections?.length ? [...new Set(dto.sections)] : BLOCK_DEPARTMENT_TARGETS.filter((t) => !done.has(t.section)).map((t) => t.section)) as string[];
      const unknown = wanted.filter((sct) => !known.has(sct));
      if (unknown.length) throw new BadRequestException(`Unknown department: ${unknown.join(', ')}.`);
      if (wanted.length === 0) throw new BadRequestException('Every department has already been told about this block booking.');

      const told = BLOCK_DEPARTMENT_TARGETS.filter((t) => wanted.includes(t.section) && done.has(t.section));
      if (told.length) {
        throw new BadRequestException(`${told.map((t) => t.label).join(' and ')} ${told.length === 1 ? 'has' : 'have'} already been given a task for this block booking.`);
      }

      const targets = BLOCK_DEPARTMENT_TARGETS.filter((t) => wanted.includes(t.section));
      // Check the department(s) BEFORE anything is created.
      const { runnable, skipped } = await this.planTargets(targets);
      if (runnable.length === 0) {
        throw new BadRequestException(`No active department found for ${targets.map((t) => t.label).join(' and ')}. Add it under Settings → Departments, then try again.`);
      }

      const sent = await this.sendToDepartments(booking, runnable, 'assign', dto, user);

      // The booking moves on to "Confirm or cancel" once every department that has real work (Reservation, Ticketing) has its task.
      const nowDone = new Set<string>([...done.keys(), ...runnable.map((t) => t.section)]);
      const allWorkTold = BLOCK_DEPARTMENT_TARGETS.filter((t) => t.action).every((t) => nowDone.has(t.section));
      let newStage: BlockStage = stage;
      if (stage === 'created' && allWorkTold) {
        await this.claimStage(bookingId, 'created', 'tasks_assigned');
        newStage = 'tasks_assigned';
      }
      return { stage: newStage, sent, skipped };
    } finally {
      this.assigning.delete(bookingId);
    }
  }

  // ── Step 1a: confirm the departure date ─────────────────────────────────

  async confirmDeparture(bookingId: string, user?: RequestUser | null): Promise<{ stage: BlockStage }> {
    const booking = await this.loadBlock(bookingId, user);
    await this.assertCanWork(booking, user);
    const stage = this.stageOf(booking);
    if (stage !== 'created' && stage !== 'tasks_assigned') {
      throw new BadRequestException('The departure has already been confirmed or cancelled.');
    }
    await this.claimStage(bookingId, stage, 'departure_confirmed');
    return { stage: 'departure_confirmed' };
  }

  // ── Step 1b: cancel the departure ───────────────────────────────────────

  async cancelDeparture(bookingId: string, dto: CancelBlockDepartureDto, user?: RequestUser | null): Promise<BlockWorkflowResult> {
    const booking = await this.loadBlock(bookingId, user);
    await this.assertCanDecide(booking, user);
    const stage = this.stageOf(booking);
    if (stage !== 'created' && stage !== 'tasks_assigned') {
      throw new BadRequestException('The departure has already been confirmed or cancelled.');
    }

    // Only the departments that were actually given a task for this block booking (Assign Task, All Bookings →
    // Block Booking → itinerary) are told to cancel. A departure cancelled before anybody was told has nobody to
    // tell. (An older booking that sat at "tasks_assigned" whose tasks cannot be found keeps the previous
    // behaviour and tells every department.)
    const told = await this.assignedSections(bookingId);
    const toCancel = BLOCK_DEPARTMENT_TARGETS.filter((t) => told.has(t.section));
    const targets = toCancel.length ? toCancel : stage === 'tasks_assigned' ? BLOCK_DEPARTMENT_TARGETS : [];
    const { runnable, skipped } = targets.length
      ? await this.planTargets(targets)
      : { runnable: [] as BlockDepartmentTarget[], skipped: [] as { section: string; label: string }[] };
    const reason = dto.reason?.trim() || null;

    await this.claimStage(bookingId, stage, 'cancelled');
    try {
      const sent = runnable.length ? await this.sendToDepartments(booking, runnable, 'cancel', { note: reason ?? undefined }, user) : [];
      await this.bookingRepo.update(bookingId, { status: BookingStatus.CANCELLED, blockCancelReason: reason });
      return { stage: 'cancelled', sent, skipped };
    } catch (err) {
      await this.setStage(bookingId, stage);
      throw err;
    }
  }

  // ── Step 3: QT Generate (pax + rooms → ref number → lock → final tasks) ──

  /**
   * Generates the QT of a block booking whose departure was confirmed:
   *   1. checks every department BEFORE anything is saved (a missing Reservation / Ticketing aborts early),
   *   2. in ONE transaction (row locked): saves pax + rooms, assigns the booking ref number, locks the
   *      booking (status Confirmed) and moves the step to qt_generated,
   *   3. then tells every department (task + e-mail) and moves the step to handed_over.
   *
   * Step 3 happens after the commit. If it fails the QT stays generated — nobody loses the pax details —
   * and the result carries `handoverError`; handover() sends the final tasks again.
   */
  async qtGenerate(bookingId: string, dto: QtGenerateDto, user?: RequestUser | null): Promise<BlockQtResult> {
    const booking = await this.loadBlock(bookingId, user);
    await this.assertCanWork(booking, user);
    const stage = this.stageOf(booking);
    if (stage === 'qt_generated') {
      throw new BadRequestException('The QT is already generated. Use "Send to departments" to tell the departments.');
    }
    if (stage !== 'departure_confirmed') {
      throw new BadRequestException('Confirm the departure date first, then generate the QT.');
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException('This block booking is cancelled.');
    }

    const { runnable, skipped } = await this.planFinalTargets();

    const adults = dto.adultsCount;
    const children = dto.childrenCount;
    const problems = qtCompletenessProblems(dto.paxDetails as any[], dto.roomAssignments as any[], adults + children);
    if (problems.length) throw new BadRequestException(problems.join(' '));

    let saved: Booking;
    try {
      saved = await this.withBookingNumberRetry(() =>
        this.bookingRepo.manager.transaction((em) => this.generateInTransaction(em, bookingId, dto)),
      );
    } catch (err) {
      if (err instanceof RevisionValidationError) throw new BadRequestException(err.message);
      throw err;
    }

    try {
      const sent = await this.handOver(saved, runnable, dto, user);
      return { stage: 'handed_over', bookingNumber: saved.bookingNumber, sent, skipped, handoverError: null };
    } catch (err) {
      const msg = (err as Error)?.message || 'The departments could not be told.';
      this.logger.warn(`QT ${saved.bookingNumber} generated but hand-over failed: ${msg}`);
      return { stage: 'qt_generated', bookingNumber: saved.bookingNumber, sent: [], skipped, handoverError: msg };
    }
  }

  /** Sends the final tasks again for a booking whose QT exists but whose departments were not told. */
  async handover(bookingId: string, dto: BlockHandoverDto, user?: RequestUser | null): Promise<BlockQtResult> {
    const booking = await this.loadBlock(bookingId, user);
    await this.assertCanWork(booking, user);
    if (this.stageOf(booking) !== 'qt_generated') {
      throw new BadRequestException('There is nothing to send: the QT has not been generated, or the departments were already told.');
    }
    const { runnable, skipped } = await this.planFinalTargets();
    const sent = await this.handOver(booking, runnable, dto, user);
    return { stage: 'handed_over', bookingNumber: booking.bookingNumber, sent, skipped, handoverError: null };
  }

  /** Saves pax + rooms, the ref number and the lock. Runs inside the caller's transaction. */
  private async generateInTransaction(em: EntityManager, bookingId: string, dto: QtGenerateDto): Promise<Booking> {
    const booking = await em.findOne(Booking, { where: { id: bookingId }, lock: { mode: 'pessimistic_write' } });
    if (!booking) throw new BadRequestException('Booking not found.');

    // The row is locked now, so this is the real check — a double click or a second user stops here.
    if (booking.blockStage !== 'departure_confirmed') {
      throw new ConflictException('This block booking is no longer waiting for QT Generate. Refresh the page.');
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException('This block booking is cancelled.');
    }

    // Same validation as Amend → Trip details (never drops a traveller silently, rooms must refer to real pax).
    const plan = planTripAmendment(
      {
        departureDate: toIsoDate(booking.departureDate),
        returnDate: toIsoDate(booking.returnDate),
        adultsCount: booking.adultsCount,
        childrenCount: booking.childrenCount,
        infantsCount: booking.infantsCount,
        paxSize: booking.paxSize,
        paxDetails: (booking.paxDetails ?? []) as any,
        roomAssignments: (booking.roomAssignments ?? []) as any,
      },
      {
        adultsCount: dto.adultsCount,
        childrenCount: dto.childrenCount,
        infantsCount: dto.infantsCount ?? 0,
        paxDetails: dto.paxDetails as any[],
        roomAssignments: dto.roomAssignments as any[],
      },
    );

    booking.adultsCount = plan.adultsCount;
    booking.childrenCount = plan.childrenCount;
    booking.infantsCount = plan.infantsCount;
    booking.paxSize = plan.paxSize;
    // Each pax carries the type of the room it sits in.
    booking.paxDetails = plan.paxDetails.map((p) => {
      const room = plan.roomAssignments.find((r) => r.paxIds.includes(p.id));
      return { ...p, roomTypeId: room?.roomTypeId ?? null, roomTypeName: room?.roomTypeName ?? null };
    }) as any;
    booking.roomAssignments = plan.roomAssignments as any;

    // The QT ref number — the year prefix follows the confirmed departure date.
    await this.bookingsService.assignBookingNumberIfMissing(booking, em, booking.departureDate);

    // Locking = the same status the Confirm button sets. A booking that is already past that stays as it is.
    if (!LOCKED_BOOKING_STATUSES.includes(booking.status)) booking.status = BookingStatus.CONFIRMED;

    booking.blockStage = 'qt_generated';
    booking.blockStageUpdatedAt = new Date();
    return em.save(booking);
  }

  /**
   * Tells every department (task + e-mail) and moves qt_generated → handed_over. The step is claimed
   * first, so two clicks cannot both send; a department that already has its task from an earlier,
   * half-finished attempt is not sent a second one.
   */
  private async handOver(
    booking: Booking,
    targets: BlockFinalTarget[],
    opts: BlockHandoverDto,
    user?: RequestUser | null,
  ): Promise<BlockQtResult['sent']> {
    await this.claimStage(booking.id, 'qt_generated', 'handed_over');
    try {
      const existing = await this.taskRepo.find({ where: { bookingId: booking.id } });
      const sent: BlockQtResult['sent'] = [];
      for (const t of targets) {
        const already = existing.find((x) => x.section === t.section && (x.description ?? '').startsWith(finalTaskMark(t)));
        if (already) {
          sent.push({ section: t.section, label: t.label, headline: t.headline, taskId: already.id });
          continue;
        }
        const task = await this.taskService.assignSection(
          booking.id,
          {
            section: t.section,
            note: buildFinalNote({
              target: t,
              bookingNumber: booking.bookingNumber,
              agentName: booking.agentName,
              departureDate: booking.departureDate,
              returnDate: booking.returnDate,
              adults: booking.adultsCount ?? 0,
              children: booking.childrenCount ?? 0,
              infants: booking.infantsCount ?? 0,
              pax: (booking.paxDetails ?? []) as any[],
              rooms: (booking.roomAssignments ?? []) as any[],
              extra: opts.note,
            }),
            priority: opts.priority,
            dueDate: opts.dueDate,
            headline: t.headline,
          },
          user ?? undefined,
        );
        sent.push({ section: t.section, label: t.label, headline: t.headline, taskId: task.id });
      }
      // The booking is now made — flag any hotel whose check-in is already within 15 days for Reservation.
      void this.hotelFinalTasks.syncBooking(booking.id).catch(() => undefined);
      return sent;
    } catch (err) {
      await this.setStage(booking.id, 'qt_generated');
      throw err;
    }
  }

  /** Like planTargets, for the final hand-over: Reservation and Ticketing are required, the rest are skipped when missing. */
  private async planFinalTargets(): Promise<{ runnable: BlockFinalTarget[]; skipped: { section: string; label: string }[] }> {
    const departments = await this.activeDepartments();
    const runnable: BlockFinalTarget[] = [];
    const skipped: { section: string; label: string }[] = [];
    const missing: string[] = [];
    for (const t of BLOCK_FINAL_TARGETS) {
      if (departments.some((d) => departmentOwnsSection(d, t.section))) runnable.push(t);
      else if (t.required) missing.push(t.label);
      else skipped.push({ section: t.section, label: t.label });
    }
    if (missing.length) {
      throw new BadRequestException(
        `No active department found for ${missing.join(' and ')}. Add it under Settings → Departments, then try again.`,
      );
    }
    return { runnable, skipped };
  }

  /**
   * The booking ref number is derived from the current highest one, so two QTs generated at the same
   * moment could compute the same "next" number and trip the unique constraint. The transaction is then
   * simply run again, which recomputes it (same approach as BookingRevisionService).
   */
  private async withBookingNumberRetry<T>(run: () => Promise<T>): Promise<T> {
    const MAX_ATTEMPTS = 5;
    for (let attempt = 1; ; attempt++) {
      try {
        return await run();
      } catch (err: any) {
        const dup =
          (err?.code === '23505' || err?.driverError?.code === '23505') &&
          `${err?.detail ?? err?.driverError?.detail ?? ''}`.includes('booking_number');
        if (dup && attempt < MAX_ATTEMPTS) continue;
        throw err;
      }
    }
  }

  // ── Internals ───────────────────────────────────────────────────────────

  /** Loads the booking (respecting who may see it) and makes sure it is a block booking. */
  private async loadBlock(bookingId: string, user?: RequestUser | null): Promise<Booking> {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    if (booking.bookingType !== 'block') {
      throw new BadRequestException('This workflow is only for block bookings.');
    }
    return booking;
  }

  /** A block booking that predates the workflow column (or was never stamped) counts as "created". */
  private stageOf(booking: Booking): BlockStage {
    return isBlockStage(booking.blockStage) ? booking.blockStage : 'created';
  }

  /**
   * Confirming / cancelling a departure is the same call as editing the booking: its creator, any sales member of
   * the booking's agent, or an admin / sales admin.
   */
  private async canDecide(booking: Booking, user?: RequestUser | null): Promise<boolean> {
    if (!user) return true; // internal call
    if (hasBookingEditorRole(user.roles)) return true;
    if (booking.createdBy && booking.createdBy === user.id) return true;
    return this.agentTeamAccess.isTeamMember(booking, user);
  }

  private async assertCanDecide(booking: Booking, user?: RequestUser | null): Promise<void> {
    if (await this.canDecide(booking, user)) return;
    throw new ForbiddenException('Only the user who created this booking, a sales member of its agent, a super admin, admin or sales admin can confirm or cancel the departure.');
  }

  /**
   * Confirm the departure / QT Generate / send the hand-over: everyone who may decide, plus the Operation Team
   * member who holds an open "Operation Team" task for this booking. (Cancelling the departure is NOT included —
   * it tells every department to cancel, so it stays with assertCanDecide.)
   */
  private async assertCanWork(booking: Booking, user?: RequestUser | null): Promise<void> {
    if (await this.canDecide(booking, user)) return;
    if (await this.operationAccess.canWork(booking.id, user)) return;
    throw new ForbiddenException(
      'Only the user who created this booking, a sales member of its agent, a super admin, admin or sales admin — or the Operation Team member it was handed to — can do this.',
    );
  }

  private activeDepartments(): Promise<Department[]> {
    return this.departmentRepo.find({ where: { isActive: true } });
  }

  /**
   * Splits the four targets into the ones that can be sent and the information-only ones that have no
   * department yet. A missing department for Reservation / Ticketing is an error — real work would be lost.
   */
  private async planTargets(
    only: readonly BlockDepartmentTarget[] = BLOCK_DEPARTMENT_TARGETS,
  ): Promise<{ runnable: BlockDepartmentTarget[]; skipped: { section: string; label: string }[] }> {
    const departments = await this.activeDepartments();
    const runnable: BlockDepartmentTarget[] = [];
    const skipped: { section: string; label: string }[] = [];
    const missingAction: string[] = [];

    for (const t of only) {
      const has = departments.some((d) => departmentOwnsSection(d, t.section));
      if (has) runnable.push(t);
      else if (t.action) missingAction.push(t.label);
      else skipped.push({ section: t.section, label: t.label });
    }
    if (missingAction.length) {
      throw new BadRequestException(
        `No active department found for ${missingAction.join(' and ')}. Add it under Settings → Departments, then try again.`,
      );
    }
    return { runnable, skipped };
  }

  /**
   * Which departments have been given a task for this block booking → when (first one). Worked out from the
   * tasks themselves, so it needs no extra column. A task counts when a person sent it (Assign Task from All
   * Bookings → Block Booking → itinerary, or from the Itinerary tab) to Reservation / Ticketing / Transport /
   * Permit. Not counted: the automatic "Final booking due" tasks (no author), the cancel notice
   * ("… has been CANCELLED") and the QT hand-over tasks (first line "✔ Hotels confirmed" …).
   */
  private async assignedSections(bookingId: string): Promise<Map<string, Date>> {
    const tasks = await this.taskRepo.find({ where: { bookingId }, order: { createdAt: 'ASC' } });
    const known = new Set<string>(BLOCK_DEPARTMENT_TARGETS.map((t) => t.section));
    const out = new Map<string, Date>();
    for (const t of tasks) {
      if (!t.section || !known.has(t.section) || !t.authorId) continue;
      const desc = (t.description ?? '').trim();
      if (desc.startsWith('✔') || desc.includes('has been CANCELLED')) continue;
      if (!out.has(t.section)) out.set(t.section, t.createdAt);
    }
    return out;
  }

  /** The Itinerary-table section the signed-in user's department owns (null for Sales / admins / unknown). */
  private async viewerSection(user?: RequestUser | null): Promise<string | null> {
    if (!user?.id) return null;
    const row = await this.userRepo.findOne({ where: { id: user.id }, select: ['id', 'departmentId'] });
    if (!row?.departmentId) return null;
    const dept = await this.departmentRepo.findOne({ where: { id: row.departmentId } });
    return sectionForDepartment(dept);
  }

  /** Atomically moves the stage from `from` to `to`; fails if someone else already moved it. */
  private async claimStage(bookingId: string, from: BlockStage, to: BlockStage): Promise<void> {
    const res = await this.bookingRepo
      .createQueryBuilder()
      .update(Booking)
      .set({ blockStage: to, blockStageUpdatedAt: () => 'now()' })
      .where('id = :id', { id: bookingId })
      // A block booking that was never stamped has NULL, which means "created".
      .andWhere(from === 'created' ? "(block_stage = 'created' OR block_stage IS NULL)" : 'block_stage = :from', { from })
      .execute();
    if (!res.affected) {
      throw new ConflictException('Someone else has just moved this block booking to the next step. Refresh the page.');
    }
  }

  private async setStage(bookingId: string, stage: BlockStage): Promise<void> {
    await this.bookingRepo.update(bookingId, { blockStage: stage, blockStageUpdatedAt: new Date() });
  }

  private async sendToDepartments(
    booking: Booking,
    targets: BlockDepartmentTarget[],
    kind: 'assign' | 'cancel',
    opts: { note?: string; priority?: any; dueDate?: string },
    user?: RequestUser | null,
  ): Promise<BlockWorkflowResult['sent']> {
    const sent: BlockWorkflowResult['sent'] = [];
    for (const t of targets) {
      const task = await this.taskService.assignSection(
        booking.id,
        {
          section: t.section,
          note: this.buildNote(booking, t, kind, opts.note),
          priority: opts.priority,
          // Information-only tasks have nothing to be due.
          dueDate: t.action ? opts.dueDate : undefined,
        },
        user ?? undefined,
      );
      if (!t.action) await this.closeInformationTask(task, user);
      sent.push({ section: t.section, label: t.label, action: t.action, taskId: task.id });
    }
    return sent;
  }

  /** Marks an information-only task as closed with a system line, so it is not left as work nobody has to do. */
  private async closeInformationTask(task: BookingTask, user?: RequestUser | null): Promise<void> {
    try {
      await this.taskRepo.update(task.id, {
        status: BookingTaskStatus.DONE,
        completedAt: new Date(),
        resolvedById: null,
        resolvedByName: 'Information only',
      });
      await this.replyRepo.save(
        this.replyRepo.create({
          taskId: task.id,
          bookingId: task.bookingId,
          kind: 'system',
          message: 'For your information — nothing for your department to do on this block booking right now.',
          authorId: user?.id ?? null,
          authorName: [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || null,
          authorEmail: user?.email ?? null,
        }),
      );
    } catch (err) {
      // The department was already told; leaving the task open is harmless.
      this.logger.warn(`Could not close information task ${task.id}: ${(err as Error)?.message}`);
    }
  }

  /** The message each department reads — one booking summary line, then what is expected of that department. */
  private buildNote(booking: Booking, target: BlockDepartmentTarget, kind: 'assign' | 'cancel', extra?: string): string {
    const rooms = [
      `${booking.blockSingleRooms ?? 0} single`,
      `${booking.blockDoubleTwinRooms ?? 0} double/twin`,
      `${booking.blockTourLeaderRooms ?? 0} tour leader`,
    ].join(' · ');
    const ref = bookingDisplayRef(booking);
    const summary =
      `${ref === 'Block booking' ? ref : `Block booking ${ref}`}` +
      `${booking.agentName ? ` · Agent: ${booking.agentName}` : ''}` +
      ` · ${fmtDate(booking.departureDate)} → ${fmtDate(booking.returnDate)}` +
      ` · ${booking.paxSize ?? 0} pax · Rooms: ${rooms}.`;

    let action: string;
    if (kind === 'cancel') {
      action = target.action
        ? `This departure has been CANCELLED. Please cancel the ${target.label === 'Ticketing' ? 'flight' : 'hotel and activity'} bookings made for it.`
        : 'This departure has been CANCELLED. No action needed from your department.';
    } else if (target.section === 'stay') {
      action = 'Please book the hotels and activities for this departure. Download the Excel sheet of hotels to be booked from the booking page (Block booking panel).';
    } else if (target.section === 'flight') {
      action = 'Please download the Excel sheet of flight sectors to be booked from the booking page (Block booking panel) and book them.';
    } else {
      action = 'For your information — a group departure has been blocked. Nothing to do for now.';
    }
    return [summary, action, extra?.trim() ? `Note: ${extra.trim()}` : ''].filter(Boolean).join('\n');
  }
}