import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { User, hasAdminTierRole } from '@app/auth';
import { NotificationService } from '@app/notification';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingTicketing } from '../entities/booking-ticketing.entity';
import { Department } from '../../departments/entities/department.entity';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { sectionForDepartment } from '../utils/task-section.util';
import { formatTimeLimit } from '../booking-ticketing.templates';
import { BookingTicketingService, TTL_REMINDER_DAYS, daysToTtl, flightStatusStopsTtl } from './booking-ticketing.service';

/** The dashboard panel also shows time limits coming up in the next few days beyond the reminder window. */
const PANEL_HORIZON_DAYS = 10;

export interface TicketingTtlDueItem {
  bookingId: string;
  bookingNumber: string;
  customerName: string | null;
  lineKey: string;
  airlineName: string;
  sectorName: string | null;
  flightNumber: string | null;
  travelDate: string | null;
  pnr: string | null;
  ticketingTimeLimit: string;
  /** Negative = the time limit has already passed. */
  daysToTtl: number;
  overdue: boolean;
  /** Inside the 5-day reminder window. */
  reminderDue: boolean;
  reminderSentAt: string | null;
  emailSentAt: string | null;
}

/** Is this the Sales department? Matched loosely on its code and name, exactly like `isSalesDepartment` in the front end (hooks/use-is-sales.ts). */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((s) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

/** Who a reminder goes to. Sales gets the same reminder, but cannot open the Ticketing tab and gets a Sales-worded e-mail. */
type ReminderAudience = 'ticketing' | 'sales';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || 'there';
const inDays = (n: number) => (n < 0 ? `${-n} day${n === -1 ? '' : 's'} overdue` : n === 0 ? 'today' : `in ${n} day${n === 1 ? '' : 's'}`);

/**
 * "Request for automated reminder 05 days prior to ticketing time limit."
 *
 * Every day at 08:00 (Kathmandu) each ticket that is
 *   • not yet issued (the flight's status in the Itinerary table is not Confirmed / Issued — either one stops the timer),
 *   • on a live booking, and
 *   • within 5 days of its ticketing time limit (or already past it),
 * and has not been reminded yet, notifies every active member of the Ticketing department — an in-app
 * notification plus one digest e-mail each — and every active member of the Sales department the same way
 * (Sales sees what Ticketing sees, so it can follow up with the customer; its link opens the booking itself, since
 * Sales has no Ticketing tab). A line is only ever reminded once per time limit; changing
 * the time limit re-arms it (see BookingTicketingService#save).
 */
@Injectable()
export class BookingTicketingReminderService {
  private readonly logger = new Logger(BookingTicketingReminderService.name);

  constructor(
    @InjectRepository(BookingTicketing) private readonly repo: Repository<BookingTicketing>,
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Department) private readonly departmentRepo: Repository<Department>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly notificationService: NotificationService,
    private readonly ticketing: BookingTicketingService,
  ) {}

  @Cron('0 8 * * *', { name: 'booking-ticketing-ttl-reminder', timeZone: 'Asia/Kathmandu' })
  async dailyCheck(): Promise<void> {
    try {
      await this.run();
    } catch (err) {
      // A scheduler must never throw into the process.
      this.logger.error('Ticketing time-limit reminder check failed', (err as Error).stack ?? String(err));
    }
  }

  /** Public so it can be run by hand without waiting for 08:00. Returns how many lines were reminded. */
  async run(): Promise<number> {
    const due = (await this.computeDue()).filter((i) => i.reminderDue && !i.reminderSentAt);
    if (due.length === 0) {
      this.logger.log('No ticketing time limits need a reminder today.');
      return 0;
    }

    const allDepartments = await this.departmentRepo.find({ where: { isActive: true } });
    const ticketingDeptIds = allDepartments.filter((d) => sectionForDepartment(d) === 'flight').map((d) => d.id);
    const salesDeptIds = allDepartments.filter((d) => isSalesDepartment(d) && sectionForDepartment(d) !== 'flight').map((d) => d.id);
    const activeUsers = ticketingDeptIds.length || salesDeptIds.length ? await this.userRepo.find({ where: { isActive: true } }) : [];
    const recipients: { user: User; audience: ReminderAudience }[] = [
      ...activeUsers.filter((u) => u.departmentId && ticketingDeptIds.includes(u.departmentId)).map((user) => ({ user, audience: 'ticketing' as const })),
      ...activeUsers.filter((u) => u.departmentId && salesDeptIds.includes(u.departmentId)).map((user) => ({ user, audience: 'sales' as const })),
    ];
    if (recipients.length === 0) {
      this.logger.warn(`${due.length} ticketing time limit(s) need a reminder but no active Ticketing or Sales user exists. Will retry tomorrow.`);
      return 0;
    }

    for (const { user: u, audience } of recipients) {
      for (const item of due) {
        await this.notificationService
          .notifyUser({
            userId: u.id,
            type: 'booking_ticketing_ttl',
            title: item.overdue ? `Ticketing time limit passed: ${item.bookingNumber}` : `Ticketing time limit ${inDays(item.daysToTtl)}: ${item.bookingNumber}`,
            message: `${item.airlineName} · ${item.sectorName ?? 'Flight'}${item.pnr ? ` · PNR ${item.pnr}` : ''} · time limit ${formatTimeLimit(item.ticketingTimeLimit)}`,
            link: audience === 'sales' ? `/bookings/${item.bookingId}` : `/bookings/${item.bookingId}?tab=ticketing`,
          })
          .catch((err) => this.logger.error(`Could not notify ${u.id}`, (err as Error).message));
      }
      if (u.email) {
        await this.notificationService
          .sendEmail(u.email, `Ticketing time limit reminder (${due.length})`, this.digestHtml(u, due, audience), this.digestText(u, due, audience))
          .catch((err) => this.logger.error(`Could not email ${u.email} the ticketing reminder`, (err as Error).message));
      }
    }

    // Mark as reminded only once somebody was told.
    const now = new Date();
    for (const item of due) {
      await this.repo.update({ bookingId: item.bookingId, lineKey: item.lineKey }, { ttlReminderSentAt: now });
    }
    this.logger.log(`Ticketing time-limit reminders sent: ${due.length} line(s) to ${recipients.length} user(s).`);
    return due.length;
  }

  /** Who sees the panel: the Ticketing department and admins. */
  private async mayView(user?: RequestUser | null): Promise<boolean> {
    if (hasAdminTierRole(user?.roles)) return true;
    if (!user?.id) return false;
    const row = await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] });
    return !!row?.department && sectionForDepartment(row.department) === 'flight';
  }

  async listDue(user?: RequestUser | null): Promise<TicketingTtlDueItem[]> {
    if (!(await this.mayView(user))) return [];
    return this.computeDue();
  }

  /**
   * Open lines whose time limit is overdue or inside the panel horizon, soonest first. A line is "open" until its flight
   * is Confirmed or Issued in the Itinerary table (or, on older records, was marked ticketed by hand).
   */
  async computeDue(): Promise<TicketingTtlDueItem[]> {
    const recs = await this.repo.find({ where: { ticketingTimeLimit: Not(IsNull()), ticketedAt: IsNull() } });
    if (recs.length === 0) return [];
    const bookings = await this.bookingRepo.find({
      where: { id: In([...new Set(recs.map((r) => r.bookingId))]) },
      select: ['id', 'bookingNumber', 'customerName', 'status', 'lineStatuses'],
    });
    const byId = new Map(bookings.map((b) => [b.id, b]));
    const keysByBooking = new Map<string, string[]>();
    recs.forEach((r) => keysByBooking.set(r.bookingId, [...(keysByBooking.get(r.bookingId) ?? []), r.lineKey]));
    const flightStatuses = await this.ticketing.flightStatusMap(bookings, keysByBooking);
    const now = new Date();

    const items: TicketingTtlDueItem[] = [];
    for (const r of recs) {
      const b = byId.get(r.bookingId);
      if (!b || b.status === BookingStatus.CANCELLED || b.status === BookingStatus.COMPLETED) continue;
      // Flight Confirmed / Issued → the timer is stopped: no reminder, no dashboard alert.
      if (flightStatusStopsTtl(flightStatuses.get(`${r.bookingId}|${r.lineKey}`))) continue;
      const days = daysToTtl(r.ticketingTimeLimit!, now);
      if (days > PANEL_HORIZON_DAYS) continue;
      items.push({
        bookingId: b.id,
        bookingNumber: b.bookingNumber,
        customerName: b.customerName ?? null,
        lineKey: r.lineKey,
        airlineName: r.airlineName,
        sectorName: r.sectorName,
        flightNumber: r.flightNumber,
        travelDate: r.travelDate ? String(r.travelDate).slice(0, 10) : null,
        pnr: r.pnr,
        ticketingTimeLimit: new Date(r.ticketingTimeLimit!).toISOString(),
        daysToTtl: days,
        overdue: days < 0,
        reminderDue: days <= TTL_REMINDER_DAYS,
        reminderSentAt: r.ttlReminderSentAt ? new Date(r.ttlReminderSentAt).toISOString() : null,
        emailSentAt: r.emailSentAt ? new Date(r.emailSentAt).toISOString() : null,
      });
    }
    return items.sort((a, c) => a.ticketingTimeLimit.localeCompare(c.ticketingTimeLimit));
  }

  // ── Digest e-mail ───────────────────────────────────────────────────────

  private digestHtml(user: User, items: TicketingTtlDueItem[], audience: ReminderAudience = 'ticketing'): string {
    const td = 'padding:8px 10px;border-bottom:1px solid #e2e8f0;';
    const rows = items
      .map((i) => {
        const color = i.overdue || i.daysToTtl <= 1 ? '#b91c1c' : '#a16207';
        return `<tr>
          <td style="${td}">${esc(i.bookingNumber)}${i.customerName ? `<br/><span style="color:#64748b;font-size:12px;">${esc(i.customerName)}</span>` : ''}</td>
          <td style="${td}">${esc(i.airlineName)}<br/><span style="color:#64748b;font-size:12px;">${esc(i.sectorName ?? '—')}${i.flightNumber ? ` · ${esc(i.flightNumber)}` : ''}</span></td>
          <td style="${td}">${esc(i.pnr ?? '—')}</td>
          <td style="${td}">${esc(formatTimeLimit(i.ticketingTimeLimit))}</td>
          <td style="${td}color:${color};font-weight:600;">${esc(inDays(i.daysToTtl))}</td>
        </tr>`;
      })
      .join('');
    return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;">
      <p>Hi ${esc(fullName(user))},</p>
      <p>${
        audience === 'sales'
          ? 'These tickets are close to their <strong>ticketing time limit</strong>. The Ticketing team has been reminded to issue them (or ask the airline for an extension) — please follow up on your bookings if needed.'
          : "These tickets are close to their <strong>ticketing time limit</strong>. Issue the ticket (or ask the airline for an extension) before it lapses, then set the flight's status to Issued in the booking's Itinerary table."
      }</p>
      <table style="border-collapse:collapse;width:100%;max-width:720px;">
        <thead><tr style="background:#f8fafc;text-align:left;">
          <th style="padding:8px 10px;">Booking</th><th style="padding:8px 10px;">Airline / sector</th>
          <th style="padding:8px 10px;">PNR</th><th style="padding:8px 10px;">Time limit</th><th style="padding:8px 10px;">Due</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  private digestText(user: User, items: TicketingTtlDueItem[], audience: ReminderAudience = 'ticketing'): string {
    const lines = items.map(
      (i) => `- ${i.bookingNumber} · ${i.airlineName} ${i.sectorName ?? ''}${i.pnr ? ` · PNR ${i.pnr}` : ''} — time limit ${formatTimeLimit(i.ticketingTimeLimit)} (${inDays(i.daysToTtl)})`,
    );
    return `Hi ${fullName(user)},\n\nThese tickets are close to their ticketing time limit:\n\n${lines.join('\n')}\n\n${audience === 'sales' ? 'The Ticketing team has been reminded to issue or extend them — please follow up on your bookings if needed.' : "Open the booking's Ticketing tab to issue or extend them."}`;
  }
}