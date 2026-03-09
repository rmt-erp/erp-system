import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Booking } from '../entities/booking.entity';

@Injectable()
export class BookingsService {
    constructor(@InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>) { }

    async findAll(page = 1, limit = 10) {
        const [items, total] = await this.bookingRepo.findAndCount({
            skip: (page - 1) * limit,
            take: limit,
            order: { createdAt: 'DESC' },
        });
        return { items, total, page, limit };
    }

    async findOne(id: string) { return this.bookingRepo.findOne({ where: { id } }); }
    async create(data: Partial<Booking>) { const item = this.bookingRepo.create(data); return this.bookingRepo.save(item); }
    async update(id: string, data: Partial<Booking>) { await this.bookingRepo.update(id, data); return this.findOne(id); }
}
