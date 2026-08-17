import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BookingAmendment, AmendmentType, AmendmentFieldChange } from '../entities/booking-amendment.entity';
import { Booking } from '../entities/booking.entity';
import { CreateAmendmentDto } from '../dto/create-amendment.dto';

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toISOString().slice(0, 10);
}

@Injectable()
export class BookingAmendmentService {
  constructor(
    @InjectRepository(BookingAmendment)
    private readonly repo: Repository<BookingAmendment>,
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
  ) {}

  async history(bookingId: string): Promise<BookingAmendment[]> {
    return this.repo.find({ where: { bookingId }, order: { createdAt: 'DESC' } });
  }

  /**
   * Applies a date-change or pax-change amendment directly to the booking
   * and records the before/after diff as the next version in history. The
   * booking's own `version` column is bumped so the header can show
   * "v3" / "Amended 2 times" without having to replay the whole history.
   */
  async apply(booking: Booking, dto: CreateAmendmentDto, userId?: string): Promise<{ booking: Booking; amendment: BookingAmendment }> {
    const changes: AmendmentFieldChange[] = [];

    if (dto.amendmentType === AmendmentType.DATE_CHANGE) {
      if (!dto.departureDate && !dto.returnDate) {
        throw new BadRequestException('Provide at least a new departureDate or returnDate for a date_change amendment');
      }
      if (dto.departureDate && dto.departureDate !== fmtDate(booking.departureDate)) {
        changes.push({
          field: 'departureDate',
          label: 'Departure date',
          oldValue: fmtDate(booking.departureDate),
          newValue: dto.departureDate,
        });
        booking.departureDate = new Date(dto.departureDate);
      }
      if (dto.returnDate && dto.returnDate !== fmtDate(booking.returnDate)) {
        changes.push({
          field: 'returnDate',
          label: 'Return date',
          oldValue: fmtDate(booking.returnDate),
          newValue: dto.returnDate,
        });
        booking.returnDate = new Date(dto.returnDate);
      }
    } else if (dto.amendmentType === AmendmentType.PAX_CHANGE) {
      if (dto.adultsCount === undefined && dto.childrenCount === undefined && dto.infantsCount === undefined) {
        throw new BadRequestException('Provide at least one of adultsCount/childrenCount/infantsCount for a pax_change amendment');
      }
      if (dto.adultsCount !== undefined && dto.adultsCount !== booking.adultsCount) {
        changes.push({ field: 'adultsCount', label: 'Adults', oldValue: booking.adultsCount, newValue: dto.adultsCount });
        booking.adultsCount = dto.adultsCount;
      }
      if (dto.childrenCount !== undefined && dto.childrenCount !== booking.childrenCount) {
        changes.push({ field: 'childrenCount', label: 'Children', oldValue: booking.childrenCount, newValue: dto.childrenCount });
        booking.childrenCount = dto.childrenCount;
      }
      if (dto.infantsCount !== undefined && dto.infantsCount !== booking.infantsCount) {
        changes.push({ field: 'infantsCount', label: 'Infants', oldValue: booking.infantsCount, newValue: dto.infantsCount });
        booking.infantsCount = dto.infantsCount;
      }
      if (changes.length) {
        const newPaxSize = booking.adultsCount + booking.childrenCount;
        if (newPaxSize !== booking.paxSize) {
          changes.push({ field: 'paxSize', label: 'Total pax', oldValue: booking.paxSize, newValue: newPaxSize });
          booking.paxSize = newPaxSize;
        }
      }
    } else {
      throw new BadRequestException('Unsupported amendment type for this endpoint');
    }

    if (changes.length === 0) {
      throw new BadRequestException('Nothing changed — the values submitted match the current booking');
    }

    const versionFrom = booking.version ?? 1;
    const versionTo = versionFrom + 1;
    booking.version = versionTo;

    const amendment = this.repo.create({
      bookingId: booking.id,
      amendmentType: dto.amendmentType,
      versionFrom,
      versionTo,
      changes,
      reason: dto.reason ?? null,
      requestedBy: userId ?? null,
    });

    const [savedBooking, savedAmendment] = await Promise.all([
      this.bookingRepository.save(booking),
      this.repo.save(amendment),
    ]);

    return { booking: savedBooking, amendment: savedAmendment };
  }
}