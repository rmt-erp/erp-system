import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '@app/auth';
import { BookingTask, OPEN_TASK_STATUSES } from '../entities/booking-task.entity';
import { TaskSection, sectionsMatching } from '../utils/task-section.util';

/**
 * Edit rights that come from a TASK.
 *
 * When someone sends a task from a band of a booking's Itinerary table ("Assign Task" on Stay, Transport,
 * Flight, Guide, …), whoever the task is assigned to may work that band's editable fields on that booking
 * for as long as the task is open — whatever their own department is.
 *
 * A task counts for a user while it is open (todo / on going / vendor answered, not done / cancelled), was
 * sent BY SOMEONE ELSE, belongs to the band's section, and is theirs:
 *   • they are named on it, or
 *   • it was routed to their own department.
 *
 * Mirrors `useItineraryAccess` / `taskGrantedSections` on the front end (hooks/use-itinerary-access.ts and
 * BookingItineraryTable) — keep the rules in step. This service only ever ADDS rights; everything that was
 * allowed before (the owning department, the admin tier, …) is decided by the callers exactly as it was.
 */
@Injectable()
export class BookingSectionTaskAccessService {
  constructor(
    @InjectRepository(BookingTask) private readonly taskRepo: Repository<BookingTask>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  /** Does this user hold an open task of `section` (Activities / Activity Suppliers count as one) on the booking? */
  async holdsOpenTask(bookingId: string, user: { id?: string } | null | undefined, section: TaskSection): Promise<boolean> {
    if (!user?.id || !bookingId) return false;

    const row = await this.userRepo.findOne({ where: { id: user.id } });
    const departmentId: string | null = (row as any)?.departmentId ?? null;

    const qb = this.taskRepo
      .createQueryBuilder('bt')
      .where('bt.bookingId = :bookingId', { bookingId })
      .andWhere('bt.section IN (:...sections)', { sections: sectionsMatching(section) })
      .andWhere('bt.status IN (:...openStatuses)', { openStatuses: OPEN_TASK_STATUSES })
      // Sent BY this user is not assigned TO them (tasks with no author, e.g. the automatic "Final booking due", still count).
      .andWhere('(bt.authorId IS NULL OR CAST(bt.authorId AS text) <> :meText)', { meText: user.id });

    const params: Record<string, string> = { meText: user.id, meJson: JSON.stringify([{ id: user.id }]) };
    let mine = `CAST(bt.assigneeId AS text) = :meText OR bt.assignees @> CAST(:meJson AS jsonb)`;
    if (departmentId) {
      // Whole-department requests only: a request sent to named people is theirs alone.
      mine += ` OR (bt.departmentIds @> CAST(:deptJson AS jsonb) AND bt.assigneeId IS NULL AND (bt.assignees IS NULL OR bt.assignees = CAST('[]' AS jsonb)))`;
      params.deptJson = JSON.stringify([departmentId]);
    }
    qb.andWhere(`(${mine})`, params);

    return (await qb.getCount()) > 0;
  }
}