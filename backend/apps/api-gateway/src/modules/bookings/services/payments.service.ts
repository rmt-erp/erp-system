import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BookingPayment } from '../entities/booking-payment.entity';
import { AutoPostingService, type PostingOutcome } from '../../finance/services/auto-posting.service';
import type { FinanceActor } from '../../finance/finance.types';

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(BookingPayment)
    private readonly paymentRepository: Repository<BookingPayment>,
    private readonly autoPosting: AutoPostingService,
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

  /**
   * Saves the payment, then posts it to the ledger (Dr Cash/Bank, Cr Customer
   * Advances). Posting never blocks the payment: if it can't be posted (closed
   * period, no fiscal year, missing exchange rate …) the payment is still
   * saved and `ledgerPosting.status` is "failed" with the reason — it can be
   * posted later from Finance → Journal ("Post pending payments").
   */
  async create(
    data: Partial<BookingPayment>,
    actor: FinanceActor | null = null,
  ): Promise<BookingPayment & { ledgerPosting: PostingOutcome }> {
    const payment = this.paymentRepository.create(data);
    const saved = await this.paymentRepository.save(payment);
    const ledgerPosting = await this.autoPosting.postBookingPayment(saved.id, actor);
    return Object.assign(saved, { ledgerPosting });
  }

  /** Delete a payment; its ledger entry is reversed first (see AutoPostingService#deleteBookingPayment). */
  remove(id: string, actor: FinanceActor | null = null) {
    return this.autoPosting.deleteBookingPayment(id, actor);
  }
}