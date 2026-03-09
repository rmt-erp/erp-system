import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BookingPayment } from '../entities/booking-payment.entity';

@Injectable()
export class PaymentsService {
    constructor(@InjectRepository(BookingPayment) private readonly paymentRepo: Repository<BookingPayment>) { }

    async findAll() { return this.paymentRepo.find({ order: { createdAt: 'DESC' } }); }
    async findByBooking(bookingId: string) { return this.paymentRepo.find({ where: { bookingId }, order: { createdAt: 'DESC' } }); }
    async findOne(id: string) { return this.paymentRepo.findOne({ where: { id } }); }
    async create(data: Partial<BookingPayment>) { const item = this.paymentRepo.create(data); return this.paymentRepo.save(item); }
}
