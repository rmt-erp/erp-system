import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Booking } from '../entities/booking.entity';
import { BookingsService } from './bookings.service';
import { BookingTaskService, prettyStatus } from './booking-task.service';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { UpdateBookingInvoiceTrackingDto } from '../dto/update-booking-invoice-tracking.dto';

/**
 * Invoice tracking (status + invoice date + sent date) shown on the Bookings
 * list and the Department Dashboard.
 *
 * Deliberately separate from BookingsService#update: invoicing happens AFTER a
 * booking is confirmed (and therefore locked / possibly frozen), and by people
 * who are not the booking's creator — so the edit-lock and creator rules must
 * not apply here. Visibility is still enforced through BookingsService#findOne.
 */
@Injectable()
export class BookingInvoiceTrackingService {
  constructor(
    @InjectRepository(Booking) private readonly bookingRepository: Repository<Booking>,
    private readonly bookingsService: BookingsService,
    private readonly taskService: BookingTaskService,
  ) {}

  async update(id: string, dto: UpdateBookingInvoiceTrackingDto, currentUser?: RequestUser) {
    const booking = await this.bookingsService.findOne(id, currentUser);

    const previousInvoiceStatus = booking.invoiceStatus ?? null;
    if (dto.invoiceStatus !== undefined) booking.invoiceStatus = dto.invoiceStatus;
    if (dto.invoiceDate !== undefined) booking.invoiceDate = dto.invoiceDate;
    if (dto.invoiceSentDate !== undefined) booking.invoiceSentDate = dto.invoiceSentDate;

    // Marking an invoice as Invoice Sent stamps today as the sent date unless one was given / is already stored.
    if (dto.invoiceStatus === 'invoice_sent' && dto.invoiceSentDate === undefined && !booking.invoiceSentDate) {
      booking.invoiceSentDate = new Date().toISOString().slice(0, 10);
    }

    await this.bookingRepository.save(booking);
    if (dto.invoiceStatus !== undefined && (dto.invoiceStatus ?? null) !== previousInvoiceStatus) {
      void this.taskService.notifyInvoiceStatusChange(
        {
          bookingId: booking.id,
          from: prettyStatus(previousInvoiceStatus),
          to: prettyStatus(dto.invoiceStatus) ?? 'Cleared',
        },
        currentUser,
      );
    }
    return {
      id: booking.id,
      invoiceStatus: booking.invoiceStatus,
      invoiceDate: booking.invoiceDate,
      invoiceSentDate: booking.invoiceSentDate,
    };
  }
}