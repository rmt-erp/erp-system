import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { User } from '@app/auth';
import { NotificationService } from '@app/notification';
import { Department } from '../../departments/entities/department.entity';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { DepartmentReminder } from '../entities/department-reminder.entity';
import { sectionForDepartment } from '../utils/task-section.util';

/** `department_reminders.kind` of the Transport department's monthly reminder. */
export const TRANSPORT_ALLOCATION_REMINDER_KIND = 'transport_allocation';

/**
 * In-app notification type. The `booking_task_` prefix is deliberate: it makes the notification
 *  - private to the people it was sent to (never in the admin-wide team feed — see
 *    PRIVATE_NOTIFICATION_TYPE_PREFIXES), and
 *  - appear in the dashboard's "Task Updates" widget (isTaskNotificationType on the front end).
 * Its link carries no `?task=` id, so the "hide notifications of resolved tasks" rule never applies to it.
 */
export const TRANSPORT_ALLOCATION_NOTIFICATION_TYPE = 'booking_task_transport_allocation_reminder';

export const TRANSPORT_ALLOCATION_REMINDER_TITLE = 'Transport allocation reminder';

/** Day of the month the reminder is sent on (Kathmandu time): Jan 10, Feb 10, Mar 10 … */
export const TRANSPORT_ALLOCATION_REMINDER_DAY = 10;

const TIME_ZONE = 'Asia/Kathmandu';

export interface TransportReminderItem {
  id: string;
  kind: string;
  /** 'YYYY-MM' */
  period: string;
  /** e.g. "December 2026" */
  periodLabel: string;
  title: string;
  message: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedByName: string | null;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fullName = (u?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

/** The calendar month of `now` in Kathmandu, as 'YYYY-MM'. */
export function kathmanduPeriod(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit' }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? String(now.getUTCFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/** 'YYYY-MM' → "December 2026". */
export function periodLabel(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return period;
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * The Transport department's monthly "Transport allocation reminder".
 *
 * On the 10th of every month at 08:00 (Kathmandu) — Jan 10, Feb 10, Mar 10 … — one reminder is created
 * for the month and every active member of the Transport department is told: an in-app notification
 * (bell + dashboard "Task Updates") and a short e-mail. The reminder then waits on each member's
 * "My Tasks" page until somebody from Transport marks it resolved (that resolves it for the department).
 *
 * Idempotent: UNIQUE (kind, period) means running it again in the same month changes and notifies nobody.
 * Notification delivery is best-effort and never throws into the scheduler.
 */
@Injectable()
export class TransportAllocationReminderService {
  private readonly logger = new Logger(TransportAllocationReminderService.name);

  constructor(
    @InjectRepository(DepartmentReminder) private readonly repo: Repository<DepartmentReminder>,
    @InjectRepository(Department) private readonly departmentRepo: Repository<Department>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly notificationService: NotificationService,
  ) {}

  // ── Scheduler ───────────────────────────────────────────────────────────

  @Cron(`0 8 ${TRANSPORT_ALLOCATION_REMINDER_DAY} * *`, { name: 'transport-allocation-reminder', timeZone: TIME_ZONE })
  async monthlyCheck(): Promise<void> {
    try {
      await this.run();
    } catch (err) {
      // A scheduler must never throw into the process.
      this.logger.error('Transport allocation reminder failed', (err as Error).stack ?? String(err));
    }
  }

  /**
   * Creates this month's reminder and notifies the Transport team. Public so it can also be run by hand
   * (e.g. from a one-off script) without waiting for the 10th. Returns how many people were notified —
   * 0 when this month's reminder already exists.
   */
  async run(now: Date = new Date()): Promise<number> {
    const period = kathmanduPeriod(now);

    const existing = await this.repo.findOne({ where: { kind: TRANSPORT_ALLOCATION_REMINDER_KIND, period } });
    if (existing) {
      this.logger.log(`Transport allocation reminder for ${period} already exists — nothing to do.`);
      return 0;
    }

    const label = periodLabel(period);
    let reminder: DepartmentReminder;
    try {
      reminder = await this.repo.save(
        this.repo.create({
          kind: TRANSPORT_ALLOCATION_REMINDER_KIND,
          period,
          title: TRANSPORT_ALLOCATION_REMINDER_TITLE,
          message: `It's the ${TRANSPORT_ALLOCATION_REMINDER_DAY}th — time to do the transport allocation for ${label}.`,
        }),
      );
    } catch (err) {
      // Lost a race with another instance (unique key) — that instance notifies.
      this.logger.warn(`Transport allocation reminder for ${period} was not created: ${(err as Error).message}`);
      return 0;
    }

    const users = await this.transportUsers();
    if (users.length === 0) {
      this.logger.warn('Transport allocation reminder created, but no active user is in the Transport department.');
      return 0;
    }

    let notified = 0;
    for (const u of users) {
      try {
        await this.notificationService.notifyUser({
          userId: u.id,
          type: TRANSPORT_ALLOCATION_NOTIFICATION_TYPE,
          title: `${TRANSPORT_ALLOCATION_REMINDER_TITLE} — ${label}`,
          message: reminder.message ?? undefined,
          link: '/my-tasks',
        });
        notified++;
      } catch (err) {
        this.logger.error(`Could not notify ${u.id} about the transport allocation reminder`, (err as Error).message);
      }

      if (u.email) {
        try {
          await this.notificationService.sendEmail(
            u.email,
            `${TRANSPORT_ALLOCATION_REMINDER_TITLE} — ${label}`,
            this.emailHtml(u, label),
            this.emailText(u, label),
          );
        } catch (err) {
          this.logger.error(`Could not email ${u.email} the transport allocation reminder`, (err as Error).message);
        }
      }
    }

    this.logger.log(`Transport allocation reminder for ${period} sent to ${notified} user(s).`);
    return notified;
  }

  // ── "My Tasks" ──────────────────────────────────────────────────────────

  /** Unresolved reminders for the signed-in user — only members of the Transport department get any. */
  async listOpenFor(user?: RequestUser | null): Promise<TransportReminderItem[]> {
    if (!user?.id || !(await this.isTransportMember(user.id))) return [];
    const rows = await this.repo.find({
      where: { kind: TRANSPORT_ALLOCATION_REMINDER_KIND, resolvedAt: IsNull() },
      order: { createdAt: 'DESC' },
    });
    return rows.map((r) => this.toItem(r));
  }

  async openCountFor(user?: RequestUser | null): Promise<number> {
    return (await this.listOpenFor(user)).length;
  }

  /** Any member of the Transport department may close the month's reminder; it then closes for everyone in it. */
  async resolve(id: string, user?: RequestUser | null): Promise<TransportReminderItem> {
    if (!user?.id || !(await this.isTransportMember(user.id))) {
      throw new ForbiddenException('Only the Transport department can resolve this reminder');
    }
    const row = await this.repo.findOne({ where: { id, kind: TRANSPORT_ALLOCATION_REMINDER_KIND } });
    if (!row) throw new NotFoundException('Reminder not found');
    if (!row.resolvedAt) {
      row.resolvedAt = new Date();
      row.resolvedById = user.id;
      row.resolvedByName = fullName(user) ?? null;
      await this.repo.save(row);
    }
    return this.toItem(row);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private toItem(r: DepartmentReminder): TransportReminderItem {
    return {
      id: r.id,
      kind: r.kind,
      period: r.period,
      periodLabel: periodLabel(r.period),
      title: r.title,
      message: r.message,
      createdAt: new Date(r.createdAt).toISOString(),
      resolvedAt: r.resolvedAt ? new Date(r.resolvedAt).toISOString() : null,
      resolvedByName: r.resolvedByName,
    };
  }

  /** Active departments the app recognises as Transport (same matching as the Itinerary table's Transport band). */
  private async transportDepartmentIds(): Promise<string[]> {
    const departments = await this.departmentRepo.find({ where: { isActive: true } });
    return departments.filter((d) => sectionForDepartment(d) === 'transport').map((d) => d.id);
  }

  private async transportUsers(): Promise<User[]> {
    const ids = await this.transportDepartmentIds();
    if (ids.length === 0) return [];
    return this.userRepo.find({ where: { departmentId: In(ids), isActive: true } });
  }

  private async isTransportMember(userId: string): Promise<boolean> {
    const row = await this.userRepo.findOne({ where: { id: userId }, select: ['id', 'departmentId'] });
    if (!row?.departmentId) return false;
    return (await this.transportDepartmentIds()).includes(row.departmentId);
  }

  private emailHtml(user: User, label: string): string {
    const name = esc(`${user.firstName ?? ''}`.trim() || 'there');
    return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;">
      <p>Hi ${name},</p>
      <p><strong>${TRANSPORT_ALLOCATION_REMINDER_TITLE}</strong> — it's the ${TRANSPORT_ALLOCATION_REMINDER_DAY}th, time to do the transport allocation for <strong>${esc(label)}</strong>.</p>
      <p>You'll find it under <em>My Tasks</em>. Please mark it resolved once the allocation is done.</p>
    </div>`;
  }

  private emailText(user: User, label: string): string {
    return `Hi ${`${user.firstName ?? ''}`.trim() || 'there'},\n\n${TRANSPORT_ALLOCATION_REMINDER_TITLE}: it's the ${TRANSPORT_ALLOCATION_REMINDER_DAY}th, time to do the transport allocation for ${label}.\n\nYou'll find it under My Tasks. Please mark it resolved once the allocation is done.`;
  }
}