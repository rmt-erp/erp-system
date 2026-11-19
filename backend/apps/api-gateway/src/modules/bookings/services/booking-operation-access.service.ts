import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { hasBookingEditorRole, User } from '@app/auth';
import { BookingTask, OPEN_TASK_STATUSES } from '../entities/booking-task.entity';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { departmentHandlesAllVendors } from '../utils/task-section.util';

/** Where a user stands with the Operation Team on one booking. */
export interface OperationStanding {
  /** The user belongs to the Operation department (and is not an admin / Sales Admin). */
  member: boolean;
  /** …and holds an OPEN Operation task for this booking, so they may do the booking work on it. */
  canWork: boolean;
}

/**
 * Operation Team access to a booking (Phase 2).
 *
 * The Operation Team are "mini Sales": Sales hands them a whole booking with the "Operation Team" task
 * (task.section = 'operation'), and they then complete it — trip start date, pax names & details, QT
 * Generate for block bookings, amendments, sending the itinerary PDF. They never create bookings or
 * itineraries and are not tied to agents.
 *
 * A member may do that work on a booking ONLY while an Operation task for it is open (todo / in progress)
 * and it is theirs:
 *   • they are named on the task, or
 *   • nobody was named on the task, so it belongs to the whole Operation department.
 * Once Sales resolves (done) or cancels the task, the rights end — the booking stays visible, read-only.
 *
 * Everyone who already has full rights (Super Admin / Admin / Sales Admin, or the booking's creator) is
 * unaffected: this service only ever ADDS rights for Operation members, it never removes any.
 *
 * Mirrored on the front end by hooks/use-operation-access.ts — keep the two rules in step.
 */
@Injectable()
export class BookingOperationAccessService {
  constructor(
    @InjectRepository(BookingTask) private readonly taskRepo: Repository<BookingTask>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  /** The signed-in user's department when it is the Operation department, else null. */
  private async operationDepartmentId(user?: RequestUser | null): Promise<string | null> {
    if (!user?.id) return null;
    if (hasBookingEditorRole(user.roles)) return null; // admins keep their own full rights
    const row = await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] });
    if (!row?.departmentId || !row.department) return null;
    return departmentHandlesAllVendors(row.department) ? row.departmentId : null;
  }

  /** Is this user an Operation Team member (admins and Sales Admin excluded)? */
  async isMember(user?: RequestUser | null): Promise<boolean> {
    return !!(await this.operationDepartmentId(user));
  }

  /** Membership plus whether they currently hold an open Operation task for the booking. */
  async standing(bookingId: string, user?: RequestUser | null): Promise<OperationStanding> {
    const departmentId = await this.operationDepartmentId(user);
    if (!departmentId || !user?.id) return { member: false, canWork: false };

    const open = await this.taskRepo
      .createQueryBuilder('bt')
      .where('bt.bookingId = :bookingId', { bookingId })
      .andWhere('bt.section = :section', { section: 'operation' })
      .andWhere('bt.status IN (:...openStatuses)', { openStatuses: OPEN_TASK_STATUSES })
      .andWhere(
        `(
          CAST(bt.assigneeId AS text) = :meText
          OR bt.assignees @> CAST(:meJson AS jsonb)
          OR (
            bt.assigneeId IS NULL
            AND (bt.assignees IS NULL OR bt.assignees = CAST('[]' AS jsonb))
            AND bt.departmentIds @> CAST(:deptJson AS jsonb)
          )
        )`,
        {
          meText: user.id,
          meJson: JSON.stringify([{ id: user.id }]),
          deptJson: JSON.stringify([departmentId]),
        },
      )
      .getCount();

    return { member: true, canWork: open > 0 };
  }

  /** True when the user is an Operation member with an open Operation task on this booking. */
  async canWork(bookingId: string, user?: RequestUser | null): Promise<boolean> {
    return (await this.standing(bookingId, user)).canWork;
  }

  /**
   * Is this user ASSIGNED to the booking? True while an open (not done / cancelled) task of the booking is
   *   • assigned to them by name (single or multi assignee), or
   *   • routed to their department — an "Assign Task" section task, or a task with nobody named — so every
   *     member of that department counts as assigned.
   * Same assignment rule as the All Bookings visibility scope (BookingsService#scopeListToMine). Used for the
   * Travellers / Rooms stat cards on the booking page; it grants nothing else.
   */
  async isAssigned(bookingId: string, user?: RequestUser | null): Promise<boolean> {
    if (!user?.id) return false;
    const row = await this.userRepo.findOne({ where: { id: user.id }, select: ['id', 'departmentId'] });
    const departmentId = row?.departmentId ?? null;

    const deptClause = departmentId
      ? ` OR (bt.departmentIds @> CAST(:deptJson AS jsonb) AND (bt.section IS NOT NULL OR (bt.assigneeId IS NULL AND (bt.assignees IS NULL OR bt.assignees = CAST('[]' AS jsonb)))))`
      : '';
    const open = await this.taskRepo
      .createQueryBuilder('bt')
      .where('bt.bookingId = :bookingId', { bookingId })
      .andWhere('bt.status IN (:...openStatuses)', { openStatuses: OPEN_TASK_STATUSES })
      .andWhere(
        `(CAST(bt.assigneeId AS text) = :meText OR bt.assignees @> CAST(:meJson AS jsonb)${deptClause})`,
        {
          meText: user.id,
          meJson: JSON.stringify([{ id: user.id }]),
          ...(departmentId ? { deptJson: JSON.stringify([departmentId]) } : {}),
        },
      )
      .getCount();
    return open > 0;
  }
}