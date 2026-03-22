import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Booking } from '../entities/booking.entity';
import { CreateBookingDto } from '../dto/create-booking.dto';
import { UpdateBookingDto } from '../dto/update-booking.dto';
import { BookingFilterDto } from '../dto/booking-filter.dto';
import { generateSequenceNumber } from '@app/common';

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
  ) {}

  async findAll(filterDto: BookingFilterDto) {
    const { status, customerId, fromDate, toDate, page = 1, limit = 10 } = filterDto;

    const qb = this.bookingRepository.createQueryBuilder('booking');

    if (status) {
      qb.andWhere('booking.status = :status', { status });
    }
    if (customerId) {
      qb.andWhere('booking.customerId = :customerId', { customerId });
    }
    if (fromDate) {
      qb.andWhere('booking.departureDate >= :fromDate', { fromDate });
    }
    if (toDate) {
      qb.andWhere('booking.departureDate <= :toDate', { toDate });
    }

    qb.orderBy('booking.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string): Promise<Booking> {
    const booking = await this.bookingRepository.findOne({ where: { id } });
    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
    return booking;
  }

  async create(dto: CreateBookingDto, createdBy?: string): Promise<Booking> {
    const bookingNumber = await generateSequenceNumber('BK');
    const booking = this.bookingRepository.create({
      ...dto,
      bookingNumber,
      createdBy,
    });
    return this.bookingRepository.save(booking);
  }

  async update(id: string, dto: UpdateBookingDto): Promise<Booking> {
    const booking = await this.findOne(id);
    Object.assign(booking, dto);
    return this.bookingRepository.save(booking);
  }
}
