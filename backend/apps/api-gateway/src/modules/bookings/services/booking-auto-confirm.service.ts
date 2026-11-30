import { Injectable, Logger } from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { BookingSupplierStatusService } from './booking-supplier-status.service';
import { BookingTaskService, prettyStatus } from './booking-task.service';
import { BookingHotelFinalTaskService } from './booking-hotel-final-task.service';
import type { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * A booking that an additional booking took back from Confirmed is confirmed again by itself as soon as every
 * department line is sorted. Called after ANY change of a supplier line (Itinerary table, full editor, Department
 * Dashboard). Best effort — the line change is already saved and must never fail because of this. Ordinary draft /
 * tentative bookings are never auto-confirmed (see BookingSupplierStatusService#shouldAutoConfirmAfterAdditional).
 */
@Injectable()
export class BookingAutoConfirmService {
  private readonly logger = new Logger(BookingAutoConfirmService.name);

  constructor(
    private readonly bookings: BookingsService,
    private readonly supplierStatus: BookingSupplierStatusService,
    private readonly tasks: BookingTaskService,
    private readonly hotelFinalTasks: BookingHotelFinalTaskService,
  ) {}

  async run(bookingId: string, user?: RequestUser | null): Promise<boolean> {
    try {
      if (!(await this.supplierStatus.shouldAutoConfirmAfterAdditional(bookingId))) return false;
      const before = await this.bookings.findOne(bookingId, user ?? undefined);
      // No user context = internal call: the department user who changed the last line may not hold edit rights.
      const confirmed = await this.bookings.confirmBooking(bookingId);
      void this.tasks.notifyBookingStatusChange(
        { bookingId, from: prettyStatus(before.status), to: prettyStatus(confirmed.status) ?? confirmed.status },
        user ?? undefined,
      );
      void this.hotelFinalTasks.syncBooking(confirmed.id).catch(() => undefined);
      return true;
    } catch (e: any) {
      this.logger.warn(`Auto-confirm of ${bookingId} failed: ${e?.message ?? e}`);
      return false;
    }
  }
}
