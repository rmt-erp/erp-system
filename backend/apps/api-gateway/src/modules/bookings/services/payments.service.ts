import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BookingPayment } from '../entities/booking-payment.entity';

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(BookingPayment)
    private readonly paymentRepository: Repository<BookingPayment>,
  ) {}

  // Optional bookingId filter added for the CRM funnel Phase 2 timeline
  // work (TimelineFeed needs a booking's payment history to merge "payment
  // received" events in) — same small-extension pattern as the other
  // findAll filters in this codebase, no new endpoint/service required.
  async findAll(bookingId?: string) {
    return this.paymentRepository.find({
      where: bookingId ? { bookingId } : {},
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<BookingPayment> {
    const payment = await this.paymentRepository.findOne({ where: { id } });
    if (!payment) {
      throw new NotFoundException(`Payment with ID ${id} not found`);
    }
    return payment;
  }

  async create(data: Partial<BookingPayment>): Promise<BookingPayment> {
    const payment = this.paymentRepository.create(data);
    return this.paymentRepository.save(payment);
  }
}