import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Repository } from 'typeorm';
import { User, hasAdminTierRole } from '@app/auth';
import { NotificationService } from '@app/notification';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingTask, BookingTaskStatus, isOpenTaskStatus } from '../entities/booking-task.entity';
import { BookingVendorEmail, VendorEmailKind, VendorEmailSection } from '../entities/booking-vendor-email.entity';
import { BookingVendorEmailReminder, VendorReminderStage } from '../entities/booking-vendor-email-reminder.entity';
import { Department } from '../../departments/entities/department.entity';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { sectionForDepartment, type TaskSection } from '../utils/task-section.util';
import { collectVendorLines } from '../utils/vendor-email-lines.util';
import {
  FINAL_LEAD_DAYS,
  FINAL_URGENT_DAYS,
  earliestDate,
  finalDueInfo,
  todayIso,
} from '../utils/vendor-final-due.util';

/** Requests of these Itinerary-table task sections are answered by a vendor of the given section. */
const TASK_SECTIONS_FOR: Record<VendorEmailSection, TaskSection[]> = {
  stay: ['stay'],
  transport: ['transport'],
  flight: ['flight'],
  suppliers: ['activities', 'suppliers'],
};

const SECTION_LABEL: Record<VendorEmailSection, string> = {
  stay: 'Stay',
  transport: 'Transport',
  flight: 'Flight',
  suppliers: 'Activity suppliers',
};

const ALL_SECTIONS: VendorEmailSection[] = ['stay', 'transport', 'flight', 'suppliers'];

export type VendorAnswer = 'confirmed' | 'waitlisted' | null;

/** One "send the final booking email" job that is coming up (or overdue for its 15-day mark). */
export interface FinalEmailDueItem {
  bookingId: string;
  bookingNumber: string;
  customerName: string | null;
  section: VendorEmailSection;
  vendorId: string;
  vendorName: string;
  itineraryIds: string[];
  itineraryTitles: string[];
  /** yyyy-MM-dd — the vendor's first service on this booking. */
  firstServiceDate: string;
  /** yyyy-MM-dd — 15 days before the first service. */
  finalDueDate: string;
  /** Days left until the first service (0 = starts today). */
  daysToService: number;
  /** True from 7 days before the first service. */
  urgent: boolean;
  /** When the preliminary email went out. */
  preliminarySentAt: string;
  /** What the vendor answered on the Sales request, if anyone recorded it. */
  vendorAnswer: VendorAnswer;
}

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || 'there';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const formatDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const inDays = (n: number) => (n === 0 ? 'starts today' : `in ${n} day${n === 1 ? '' : 's'}`);

/**
 * "Reservation needs to send the final confirmation booking along with a voucher to the hotel /
 * supplier around 15 days prior to the booking date — please remind us."
 *
 * A job is due when
 *   • a PRELIMINARY email was sent to the vendor for that booking and section,
 *   • no FINAL email has gone to that vendor yet,
 *   • the vendor's first service starts within the next 15 days (and has not started), and
 *   • nobody recorded "Not able to confirm" on the Sales request.
 * Every day at 08:00 each such job notifies the Reservation team once at the 15-day mark and once
 * more when only 7 days are left. The same list drives the "Final bookings due" panel on the
 * Reservation dashboard (GET /vendor-email-reminders/due).
 */
@Injectable()
export class BookingVendorReminderService {
  private readonly logger = new Logger(BookingVendorReminderService.name);

  constructor(
    @InjectRepository(BookingVendorEmail) private readonly emailRepo: Repository<BookingVendorEmail>,
    @InjectRepository(BookingVendorEmailReminder) private readonly reminderRepo: Repository<BookingVendorEmailReminder>,
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(BookingTask) private readonly taskRepo: Repository<BookingTask>,
    @InjectRepository(Department) private readonly departmentRepo: Repository<Department>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly notificationService: NotificationService,
  ) {}

  // ── Daily check ─────────────────────────────────────────────────────────

  @Cron('0 8 * * *', { name: 'booking-vendor-final-due' })
  async dailyCheck(): Promise<void> {
    try {
      await this.run();
    } catch (err) {
      // A scheduler must never throw into the process.
      this.logger.error('Final booking email reminder check failed', (err as Error).stack ?? String(err));
    }
  }

  /** Public so it can be triggered by hand without waiting for 08:00. Returns how many reminders were sent. */
  async run(): Promise<number> {
    // Hotels (Stay) are covered by the "Final booking due" task that BookingHotelFinalTaskService creates
    // for Reservation — notifying them here as well would tell the same people twice.
    const items = (await this.computeDue()).filter((i) => i.section !== 'stay');
    if (items.length === 0) {
      this.logger.log('No final booking emails are due today.');
      return 0;
    }

    // Which reminders are new? One per (booking, section, vendor, stage).
    const fresh: { item: FinalEmailDueItem; stage: VendorReminderStage }[] = [];
    for (const item of items) {
      const stage: VendorReminderStage = item.urgent ? 'urgent' : 'due';
      const exists = await this.reminderRepo.findOne({
        where: { bookingId: item.bookingId, section: item.section, vendorId: item.vendorId, stage },
      });
      if (!exists) fresh.push({ item, stage });
    }
    if (fresh.length === 0) return 0;

    const departments = await this.departmentRepo.find({ where: { isActive: true } });
    const users = await this.userRepo.find({ where: { isActive: true } });

    // Who gets what: every active member of a department that handles the section.
    const perUser = new Map<string, { user: User; items: typeof fresh }>();
    for (const f of fresh) {
      const handlers = departments.filter((d) => this.departmentHandles(d, f.item.section)).map((d) => d.id);
      const notified: string[] = [];
      for (const u of users) {
        if (!u.departmentId || !handlers.includes(u.departmentId)) continue;
        notified.push(u.id);
        if (!perUser.has(u.id)) perUser.set(u.id, { user: u, items: [] });
        perUser.get(u.id)!.items.push(f);
      }
      if (notified.length === 0) {
        this.logger.warn(`Final email due for ${f.item.bookingNumber} (${f.item.vendorName}) but no active user handles ${f.item.section}.`);
        continue; // try again tomorrow — nobody was told
      }
      await this.reminderRepo
        .save(
          this.reminderRepo.create({
            bookingId: f.item.bookingId,
            section: f.item.section,
            vendorId: f.item.vendorId,
            stage: f.stage,
            serviceDate: f.item.firstServiceDate,
            notifiedUserIds: notified,
          }),
        )
        .catch((err) => this.logger.warn(`Could not record reminder: ${(err as Error).message}`));
    }

    for (const { user, items: mine } of perUser.values()) {
      for (const { item } of mine) {
        await this.notificationService
          .notifyUser({
            userId: user.id,
            type: 'booking_vendor_final_due',
            title: item.urgent ? `Urgent — final booking email due: ${item.bookingNumber}` : `Final booking email due: ${item.bookingNumber}`,
            message: `${item.vendorName} · ${SECTION_LABEL[item.section]} · service ${inDays(item.daysToService)} (${formatDate(item.firstServiceDate)})`,
            link: `/bookings/${item.bookingId}?tab=itinerary&section=${item.section}`,
          })
          .catch((err) => this.logger.error(`Could not notify ${user.id}`, (err as Error).message));
      }
      if (user.email) {
        await this.notificationService
          .sendEmail(
            user.email,
            `Final booking emails due (${mine.length})`,
            this.digestHtml(user, mine.map((m) => m.item)),
            this.digestText(user, mine.map((m) => m.item)),
          )
          .catch((err) => this.logger.error(`Could not email ${user.email} the reminder digest`, (err as Error).message));
      }
    }

    this.logger.log(`Final booking email reminders sent: ${fresh.length} job(s), ${perUser.size} recipient(s).`);
    return fresh.length;
  }

  // ── What is due ─────────────────────────────────────────────────────────

  /** Reservation (the department that owns Stay) handles every vendor section; others only their own. */
  private departmentHandles(dept: Pick<Department, 'code' | 'name'>, section: VendorEmailSection): boolean {
    const owned = sectionForDepartment(dept);
    if (owned === 'stay') return true;
    if (section === 'suppliers') return owned === 'activities';
    return owned === section;
  }

  private async sectionsFor(user?: RequestUser | null): Promise<VendorEmailSection[]> {
    if (hasAdminTierRole(user?.roles)) return ALL_SECTIONS;
    if (!user?.id) return [];
    const row = await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] });
    if (!row?.department) return [];
    return ALL_SECTIONS.filter((s) => this.departmentHandles(row.department!, s));
  }

  /** The jobs the signed-in user's department has to do, soonest first. */
  async listDue(user?: RequestUser | null): Promise<FinalEmailDueItem[]> {
    const sections = await this.sectionsFor(user);
    if (sections.length === 0) return [];
    return (await this.computeDue()).filter((i) => sections.includes(i.section));
  }

  async computeDue(): Promise<FinalEmailDueItem[]> {
    const today = todayIso();
    const yearAgo = new Date(Date.now() - 400 * 86400000);

    const sent = await this.emailRepo.find({
      where: { status: 'sent', sentAt: MoreThanOrEqual(yearAgo) },
      select: ['bookingId', 'section', 'vendorId', 'kind', 'sentAt'],
    });

    // Vendors that got a preliminary email but no final one yet.
    const jobs = new Map<string, { bookingId: string; section: VendorEmailSection; vendorId: string; prelimAt: Date; final: boolean }>();
    for (const r of sent) {
      if (!r.vendorId) continue;
      const key = `${r.bookingId}|${r.section}|${r.vendorId}`;
      const job = jobs.get(key) ?? { bookingId: r.bookingId, section: r.section, vendorId: r.vendorId, prelimAt: new Date(0), final: false };
      if (r.kind === VendorEmailKind.FINAL) job.final = true;
      if (r.kind === VendorEmailKind.PRELIMINARY && new Date(r.sentAt) > job.prelimAt) job.prelimAt = new Date(r.sentAt);
      jobs.set(key, job);
    }
    const open = [...jobs.values()].filter((j) => !j.final && j.prelimAt.getTime() > 0);
    if (open.length === 0) return [];

    const bookingIds = [...new Set(open.map((j) => j.bookingId))];
    const [bookings, tasks] = await Promise.all([
      this.bookingRepo.find({ where: { id: In(bookingIds) } }),
      this.taskRepo.find({ where: { bookingId: In(bookingIds) } }),
    ]);
    const bookingById = new Map(bookings.map((b) => [b.id, b]));

    const items: FinalEmailDueItem[] = [];
    for (const job of open) {
      const booking = bookingById.get(job.bookingId);
      if (!booking || booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.COMPLETED) continue;

      const lines = collectVendorLines(booking, job.section).filter((l) => l.vendorId === job.vendorId);
      if (lines.length === 0) continue;
      const info = finalDueInfo(earliestDate(lines.map((l) => l.date)), today);
      if (info.daysToService === null || info.daysToService < 0 || info.daysToService > FINAL_LEAD_DAYS) continue;

      const itineraryIds = [...new Set(lines.map((l) => l.itineraryId).filter((x): x is string => !!x))];
      const answer = this.answerFor(tasks.filter((t) => t.bookingId === booking.id), job.section, itineraryIds);
      if (answer === 'not_confirmed') continue; // the vendor could not confirm — no final booking to send

      items.push({
        bookingId: booking.id,
        bookingNumber: booking.bookingNumber,
        customerName: booking.customerName ?? null,
        section: job.section,
        vendorId: job.vendorId,
        vendorName: lines[0].vendorName,
        itineraryIds,
        itineraryTitles: [...new Set(lines.map((l) => l.itineraryTitle).filter((t): t is string => !!t))],
        firstServiceDate: info.firstServiceDate!,
        finalDueDate: info.finalDueDate!,
        daysToService: info.daysToService,
        urgent: info.daysToService <= FINAL_URGENT_DAYS,
        preliminarySentAt: job.prelimAt.toISOString(),
        vendorAnswer: answer,
      });
    }
    return items.sort((a, b) => a.firstServiceDate.localeCompare(b.firstServiceDate) || a.bookingNumber.localeCompare(b.bookingNumber));
  }

  /**
   * What the vendor answered, read from the Sales request(s) of this section that cover the
   * email's itineraries. 'not_confirmed' only when every open request says so.
   */
  private answerFor(
    tasks: BookingTask[],
    section: VendorEmailSection,
    itineraryIds: string[],
  ): VendorAnswer | 'not_confirmed' {
    const covering = tasks.filter(
      (t) =>
        !!t.section &&
        TASK_SECTIONS_FOR[section].includes(t.section as TaskSection) &&
        isOpenTaskStatus(t.status) &&
        (!t.itineraryId || itineraryIds.length === 0 || itineraryIds.includes(t.itineraryId)),
    );
    if (covering.length === 0) return null;
    if (covering.every((t) => t.status === BookingTaskStatus.NOT_CONFIRMED)) return 'not_confirmed';
    if (covering.some((t) => t.status === BookingTaskStatus.WAITLISTED)) return 'waitlisted';
    if (covering.some((t) => t.status === BookingTaskStatus.CONFIRMED)) return 'confirmed';
    return null;
  }

  // ── Digest e-mail ───────────────────────────────────────────────────────

  private digestHtml(user: User, items: FinalEmailDueItem[]): string {
    const rows = items
      .map((i) => {
        const color = i.urgent ? '#b91c1c' : '#a16207';
        return `<tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${esc(i.bookingNumber)}${i.customerName ? `<br/><span style="color:#64748b;font-size:12px;">${esc(i.customerName)}</span>` : ''}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${esc(i.vendorName)}<br/><span style="color:#64748b;font-size:12px;">${esc(SECTION_LABEL[i.section])}</span></td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${formatDate(i.firstServiceDate)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:${color};font-weight:600;">${esc(inDays(i.daysToService))}</td>
        </tr>`;
      })
      .join('');
    return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;">
      <p>Hi ${esc(fullName(user))},</p>
      <p>These vendors are due their <strong>final booking email with vouchers</strong>. Open the booking's Itinerary tab and use “Email vendor” → Final booking.</p>
      <table style="border-collapse:collapse;width:100%;max-width:640px;">
        <thead><tr style="background:#f8fafc;text-align:left;">
          <th style="padding:8px 10px;">Booking</th><th style="padding:8px 10px;">Vendor</th>
          <th style="padding:8px 10px;">First service</th><th style="padding:8px 10px;">Starts</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  private digestText(user: User, items: FinalEmailDueItem[]): string {
    const lines = items.map(
      (i) => `- ${i.bookingNumber} · ${i.vendorName} (${SECTION_LABEL[i.section]}) — service ${inDays(i.daysToService)} (${formatDate(i.firstServiceDate)})`,
    );
    return `Hi ${fullName(user)},\n\nThese vendors are due their final booking email with vouchers:\n\n${lines.join('\n')}\n\nOpen the booking's Itinerary tab and use "Email vendor" → Final booking.`;
  }
}