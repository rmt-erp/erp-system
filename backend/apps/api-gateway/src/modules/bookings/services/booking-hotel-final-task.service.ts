import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingTask, BookingTaskPriority, BookingTaskStatus, isOpenTaskStatus } from '../entities/booking-task.entity';
import { BookingVendorEmail, VendorEmailKind } from '../entities/booking-vendor-email.entity';
import { BookingVendorEmailReminder } from '../entities/booking-vendor-email-reminder.entity';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { BookingTaskService } from './booking-task.service';
import { collectVendorLines } from '../utils/vendor-email-lines.util';
import { FINAL_LEAD_DAYS, FINAL_URGENT_DAYS, earliestDate, finalDueInfo, todayIso } from '../utils/vendor-final-due.util';
import { finalBookingTaskTitle, isFinalBookingTaskTitle } from '../utils/final-booking-task.util';

/** A booking counts as "made" once it is confirmed — from then on Reservation has hotels to finalise. */
const MADE_STATUSES: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.PARTIALLY_PAID,
  BookingStatus.FULLY_PAID,
  BookingStatus.IN_PROGRESS,
];

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

const formatDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

/**
 * "When a booking is made, Reservation has to be told about every hotel 15 days before check-in."
 *
 * For every hotel (Stay vendor) of a confirmed booking whose first check-in is 15 days away or less
 * — and that has not had its final booking email yet — ONE task is created for the Reservation
 * department (the department that owns the Stay section). Because it is an ordinary section task,
 * it appears with no extra wiring in:
 *   • the dashboard's Task Updates (the in-app notification),
 *   • the Department Dashboard task section, and
 *   • the My Tasks page.
 * Reservation then sends the final booking email with the voucher from the booking's Itinerary tab
 * (Email vendor → Final booking); sending it closes the task here.
 *
 * Runs every morning, and straight after a booking is confirmed (so a booking made inside the
 * 15-day window is flagged immediately, not tomorrow). Safe to run any number of times: a task is
 * created once per booking + hotel (recorded in booking_vendor_email_reminders with stage 'task').
 */
@Injectable()
export class BookingHotelFinalTaskService {
  private readonly logger = new Logger(BookingHotelFinalTaskService.name);

  constructor(
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(BookingTask) private readonly taskRepo: Repository<BookingTask>,
    @InjectRepository(BookingVendorEmail) private readonly emailRepo: Repository<BookingVendorEmail>,
    @InjectRepository(BookingVendorEmailReminder) private readonly reminderRepo: Repository<BookingVendorEmailReminder>,
    private readonly taskService: BookingTaskService,
  ) {}

  // ── Triggers ────────────────────────────────────────────────────────────

  @Cron('15 8 * * *', { name: 'booking-hotel-final-tasks' })
  async dailyCheck(): Promise<void> {
    try {
      const r = await this.runAll();
      this.logger.log(`Hotel final-booking tasks: checked ${r.bookings} booking(s), created ${r.created}.`);
    } catch (err) {
      // A scheduler must never throw into the process.
      this.logger.error('Hotel final-booking task check failed', (err as Error).stack ?? String(err));
    }
  }

  /** Every made booking that has not ended yet — plus any booking that still has an open task to tidy up. */
  async runAll(): Promise<{ bookings: number; created: number }> {
    const today = todayIso();
    const active = await this.bookingRepo
      .createQueryBuilder('b')
      .where('b.status IN (:...statuses)', { statuses: MADE_STATUSES })
      .andWhere('b.returnDate >= :today', { today })
      .getMany();

    let created = 0;
    const seen = new Set<string>();
    for (const booking of active) {
      seen.add(booking.id);
      created += await this.syncBooking(booking).catch((err) => {
        this.logger.warn(`Could not sync hotel tasks for ${booking.bookingNumber}: ${(err as Error).message}`);
        return 0;
      });
    }

    // Bookings that were cancelled / completed / have ended but still carry an open automatic task.
    const stale = (await this.taskRepo.find({ where: { section: 'stay', authorId: IsNull() } }))
      .filter((t) => isFinalBookingTaskTitle(t.title) && isOpenTaskStatus(t.status) && !seen.has(t.bookingId))
      .map((t) => t.bookingId);
    if (stale.length) {
      const bookings = await this.bookingRepo.find({ where: { id: In([...new Set(stale)]) } });
      for (const booking of bookings) {
        await this.syncBooking(booking).catch(() => 0);
      }
    }
    return { bookings: active.length, created };
  }

  // ── One booking ─────────────────────────────────────────────────────────

  /** Brings one booking's hotel tasks up to date. Returns how many tasks were created. */
  async syncBooking(input: string | Booking): Promise<number> {
    const booking = typeof input === 'string' ? await this.bookingRepo.findOne({ where: { id: input } }) : input;
    if (!booking) return 0;

    const openTasks = await this.taskService.findOpenSystemTasks(booking.id, 'stay');

    // Cancelled / completed bookings need no final email any more.
    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.COMPLETED) {
      for (const t of openTasks) {
        await this.taskService.finishSystemTask(t, 'cancelled', `Booking is ${booking.status} — no final booking email needed`);
      }
      return 0;
    }
    // Draft / tentative: the booking has not been made yet.
    if (!MADE_STATUSES.includes(booking.status)) return 0;

    const today = todayIso();
    const lines = collectVendorLines(booking, 'stay');
    const byVendor = new Map<string, typeof lines>();
    for (const l of lines) byVendor.set(l.vendorId, [...(byVendor.get(l.vendorId) ?? []), l]);

    const [sentFinal, claimed, requests] = await Promise.all([
      this.emailRepo.find({
        where: { bookingId: booking.id, section: 'stay', kind: VendorEmailKind.FINAL, status: 'sent' },
        select: ['vendorId'],
      }),
      this.reminderRepo.find({ where: { bookingId: booking.id, section: 'stay', stage: 'task' } }),
      this.taskRepo.find({ where: { bookingId: booking.id, section: 'stay' } }),
    ]);
    const finalSent = new Set(sentFinal.map((r) => r.vendorId).filter((v): v is string => !!v));
    const alreadyMade = new Set(claimed.map((r) => r.vendorId));

    // The hotel's own Sales request: if every open one says "Not able to confirm" there is nothing to finalise.
    const humanRequests = requests.filter((t) => !!t.authorId && isOpenTaskStatus(t.status));
    const notConfirmed =
      humanRequests.length > 0 && humanRequests.every((t) => t.status === BookingTaskStatus.NOT_CONFIRMED);

    const titles = new Map<string, string>(); // vendorId → task title
    for (const [vendorId, vLines] of byVendor) titles.set(vendorId, finalBookingTaskTitle(vLines[0].vendorName));
    const vendorByTitle = new Map<string, string>([...titles].map(([vendorId, title]): [string, string] => [title, vendorId]));

    // 1) Tidy open tasks that no longer apply.
    for (const t of openTasks) {
      const vendorId = vendorByTitle.get(t.title);
      if (!vendorId) {
        await this.taskService.finishSystemTask(t, 'cancelled', 'This hotel is no longer on the booking');
      } else if (finalSent.has(vendorId)) {
        await this.taskService.finishSystemTask(t, 'done', 'The final booking email has already been sent to this hotel');
      } else if (notConfirmed) {
        await this.taskService.finishSystemTask(t, 'cancelled', 'The hotel could not confirm — no final booking email needed');
      }
    }

    // 2) Create / escalate.
    let created = 0;
    for (const [vendorId, vLines] of byVendor) {
      const info = finalDueInfo(earliestDate(vLines.map((l) => l.date)), today);
      if (info.daysToService === null || info.daysToService < 0 || info.daysToService > FINAL_LEAD_DAYS) continue;
      if (finalSent.has(vendorId) || notConfirmed) continue;

      const title = titles.get(vendorId)!;
      const vendorName = vLines[0].vendorName;
      const days = info.daysToService;
      const urgent = days <= FINAL_URGENT_DAYS;

      const existing = openTasks.find((t) => t.title === title);
      if (existing) {
        if (urgent) {
          await this.taskService.escalateSystemTask(
            existing,
            `Check-in is ${inDays(days)} — marked urgent`,
            `Urgent — final booking due: ${booking.bookingNumber}`,
          );
        }
        continue;
      }
      if (alreadyMade.has(vendorId)) continue; // a task was created before and has been closed

      // Claim first (unique index booking + section + vendor + stage), so two runs can never both create it.
      try {
        await this.reminderRepo.insert({
          bookingId: booking.id,
          section: 'stay',
          vendorId,
          stage: 'task',
          serviceDate: info.firstServiceDate,
          notifiedUserIds: [],
        });
      } catch {
        continue; // another run claimed it
      }

      const itineraries = [...new Set(vLines.map((l) => l.itineraryTitle).filter((t): t is string => !!t))];
      const description = [
        `Send the final booking email with the hotel voucher to ${vendorName}.`,
        `Check-in ${formatDate(info.firstServiceDate!)} (${inDays(days)})${booking.customerName ? ` · Guest: ${booking.customerName}` : ''}${itineraries.length ? ` · ${itineraries.join(', ')}` : ''}.`,
        'Open the Stay section of this booking → Email vendor → Final booking. The voucher is created and attached automatically.',
      ].join('\n');

      const task = await this.taskService.createSystemSectionTask({
        bookingId: booking.id,
        section: 'stay',
        title,
        description,
        priority: urgent ? BookingTaskPriority.URGENT : BookingTaskPriority.HIGH,
        dueDate: info.finalDueDate && info.finalDueDate > today ? info.finalDueDate : today,
        notificationTitle: urgent
          ? `Urgent — final booking due: ${booking.bookingNumber}`
          : `Final booking due: ${booking.bookingNumber}`,
      });
      if (task) {
        created += 1;
      } else {
        // Nobody could be told (no active Reservation user yet) — release the claim and try again tomorrow.
        await this.reminderRepo
          .delete({ bookingId: booking.id, section: 'stay', vendorId, stage: 'task' })
          .catch(() => undefined);
      }
    }
    return created;
  }

  // ── Closing ─────────────────────────────────────────────────────────────

  /** Called after the FINAL email went to a hotel: its "Final booking due" task is done. Best-effort. */
  async closeAfterFinalEmail(booking: Booking, vendorId: string, user?: RequestUser | null): Promise<void> {
    try {
      const vendorName = collectVendorLines(booking, 'stay').find((l) => l.vendorId === vendorId)?.vendorName;
      if (!vendorName) return;
      const tasks = await this.taskService.findOpenSystemTasks(booking.id, 'stay', finalBookingTaskTitle(vendorName));
      for (const t of tasks) {
        await this.taskService.finishSystemTask(
          t,
          'done',
          `${fullName(user) ?? 'Reservation'} sent the final booking email with the voucher to ${vendorName}`,
          user,
        );
      }
    } catch (err) {
      this.logger.warn(`Could not close the final-booking task for ${booking.bookingNumber}: ${(err as Error).message}`);
    }
  }
}