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

  async findAll() {
    return this.paymentRepository.find({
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
