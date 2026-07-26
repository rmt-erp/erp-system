import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingPdfImage } from '../entities/booking-pdf-image.entity';
import { CreateBookingFromItineraryDto } from '../dto/create-booking.dto';
import { UpdateBookingDto } from '../dto/update-booking.dto';
import { UpdateBookingPdfDto } from '../dto/update-booking-pdf.dto';
import { SendBookingEmailDto } from '../dto/send-booking-email.dto';
import { BookingFilterDto } from '../dto/booking-filter.dto';
import { ItineraryService } from '../../itinerary/services/itinerary.service';
import { calculateItineraryCosting } from '../utils/booking-costing.util';
import { BookingPdfService } from './booking-pdf.service';
import { MailService } from '../../mail/services/mail.service';

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(BookingPdfImage)
    private readonly imageRepository: Repository<BookingPdfImage>,
    private readonly itineraryService: ItineraryService,
    private readonly pdfService: BookingPdfService,
    private readonly mailService: MailService,
  ) {}

  // ── Listing / lookup ──────────────────────────────────────────────────────

  async findAll(filterDto: BookingFilterDto) {
    const { status, customerId, fromDate, toDate, page = 1, limit = 10 } = filterDto;
    const qb = this.bookingRepository.createQueryBuilder('booking');

    if (status) qb.andWhere('booking.status = :status', { status });
    if (customerId) qb.andWhere('booking.customerId = :customerId', { customerId });
    if (fromDate) qb.andWhere('booking.departureDate >= :fromDate', { fromDate });
    if (toDate) qb.andWhere('booking.departureDate <= :toDate', { toDate });

    qb.orderBy('booking.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string): Promise<Booking> {
    const booking = await this.bookingRepository.findOne({ where: { id } });
    if (!booking) throw new NotFoundException(`Booking with ID ${id} not found`);
    return booking;
  }

  private async getImages(bookingId: string): Promise<BookingPdfImage[]> {
    return this.imageRepository.find({
      where: { bookingId },
      order: { dayNumber: 'ASC', sortOrder: 'ASC' },
    });
  }

  // ── Delete ───────────────────────────────────────────────────────────────

  async remove(id: string): Promise<{ success: true }> {
    const booking = await this.findOne(id);

    // Clean up dependent PDF image rows first so nothing is left orphaned.
    const images = await this.imageRepository.find({ where: { bookingId: id } });
    if (images.length) await this.imageRepository.remove(images);

    await this.bookingRepository.remove(booking);
    return { success: true };
  }

  // ── Step 1: preview costing for an itinerary before creating a booking ────

  async previewCosting(itineraryId: string, groupSize?: number) {
    const itinerary = await this.itineraryService.findOne(itineraryId);
    const size = groupSize ?? itinerary.groupSize ?? 1;
    return {
      itinerary: {
        id: itinerary.id,
        title: itinerary.title,
        destination: itinerary.destination,
        numberOfDays: itinerary.numberOfDays,
        currency: itinerary.currency,
      },
      costing: calculateItineraryCosting(itinerary.days, size, itinerary.currency),
    };
  }

  // ── Booking number generation ───────────────────────────────────────────────

  /**
   * Booking numbers look like `026QT0001`:
   *  - `026` — last 3 digits of the current year (2026 → "026", 2027 → "027")
   *  - `QT`  — fixed booking-file marker
   *  - `0001` — a 4-digit sequence that resets to 0001 every new year
   *
   * The sequence is derived from the highest existing booking number for the
   * current year's prefix rather than a separate counter table, so it stays
   * correct even if rows are deleted. Because every number for a given year
   * has the same fixed width, a plain string DESC sort reliably returns the
   * highest one.
   */
  private async generateNextBookingNumber(): Promise<string> {
    const yearPrefix = String(new Date().getFullYear() % 1000).padStart(3, '0');
    const prefix = `${yearPrefix}QT`;

    const last = await this.bookingRepository
      .createQueryBuilder('booking')
      .where('booking.bookingNumber LIKE :pattern', { pattern: `${prefix}%` })
      .orderBy('booking.bookingNumber', 'DESC')
      .getOne();

    let nextSeq = 1;
    if (last?.bookingNumber) {
      const parsed = parseInt(last.bookingNumber.slice(prefix.length), 10);
      if (!Number.isNaN(parsed)) nextSeq = parsed + 1;
    }

    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }

  /**
   * Read-only preview of the booking number that would be assigned right now
   * (e.g. for the "New Booking" screen to show before the office hits
   * Create). It's not reserved — if another booking is created first, the
   * previewed number may be taken by that booking instead, and this office's
   * booking gets the next one when they actually submit.
   */
  async previewNextBookingNumber(): Promise<{ bookingNumber: string }> {
    return { bookingNumber: await this.generateNextBookingNumber() };
  }

  // ── Step 2: create the booking from the selected itinerary ────────────────

  async createFromItinerary(dto: CreateBookingFromItineraryDto, createdBy?: string): Promise<Booking> {
    const itinerary = await this.itineraryService.findOne(dto.itineraryId);
    if (!itinerary) throw new NotFoundException(`Itinerary ${dto.itineraryId} not found`);

    const groupSize = (dto.adultsCount ?? 2) + (dto.childrenCount ?? 0);
    const currency = dto.currency ?? itinerary.currency ?? 'USD';

    // Prefer the costing the office already reviewed on the "new costing
    // breakdown" (quote sheet) screen — it's computed with the full pricing
    // engine (agent nett pricing, package pricing, GIT/FIT scaling, tour
    // leader costing, per-cell overrides) which this backend recalculation
    // does not replicate. Falling back to the simplified itinerary-based
    // calculation only when the client doesn't send one (e.g. older clients,
    // direct API callers) keeps this endpoint backward compatible.
    const costing = dto.costing?.lines?.length
      ? {
          lines: dto.costing.lines,
          totalsByCurrency:
            dto.costing.totalsByCurrency ??
            dto.costing.lines.reduce<Record<string, number>>((acc, l) => {
              acc[l.currency] = (acc[l.currency] ?? 0) + Number(l.total || 0);
              return acc;
            }, {}),
          groupSize: dto.costing.groupSize ?? groupSize,
          generatedAt: dto.costing.generatedAt ?? new Date().toISOString(),
        }
      : calculateItineraryCosting(itinerary.days, groupSize, currency);
    const grandTotal = costing.totalsByCurrency[currency] ?? Object.values(costing.totalsByCurrency)[0] ?? 0;

    // Pax size defaults to the itinerary's group size when the office doesn't override it.
    const paxSize = dto.paxSize ?? itinerary.groupSize ?? dto.adultsCount ?? 2;

    const buildBooking = (bookingNumber: string) =>
      this.bookingRepository.create({
        bookingNumber,
        itineraryId: itinerary.id,
        itinerarySnapshot: itinerary.days,
        itineraryTitle: itinerary.title,
        destination: itinerary.destination,
        agentId: dto.agentId ?? null,
        agentName: dto.agentName ?? null,
        bookingFileName: dto.bookingFileName ?? null,
        customerId: dto.customerId ?? null,
        customerName: dto.customerName ?? null,
        customerEmail: dto.customerEmail ?? null,
        customerPhone: dto.customerPhone ?? null,
        departureDate: new Date(dto.departureDate),
        returnDate: new Date(dto.returnDate),
        adultsCount: dto.adultsCount ?? 2,
        childrenCount: dto.childrenCount ?? 0,
        infantsCount: dto.infantsCount ?? 0,
        paxSize,
        paxDetails: (dto.paxDetails ?? []).map((p, i) => ({
          id: p.id ?? `pax-${i + 1}`,
          label: p.label ?? String(i + 1),
          paxName: p.paxName,
          email: p.email ?? null,
          nationality: p.nationality ?? null,
          gender: p.gender ?? '',
          dob: p.dob ?? null,
          passportNo: p.passportNo ?? null,
          passportExpiry: p.passportExpiry ?? null,
          dietaryRestriction: p.dietaryRestriction ?? null,
          roomTypeId: p.roomTypeId ?? null,
          roomTypeName: p.roomTypeName ?? null,
        })),
        // Room assignment is now captured per-pax above; kept as an empty array
        // here for backward compatibility with the existing jsonb column.
        roomAssignments: [],
        costing,
        totalAmount: grandTotal,
        balanceAmount: grandTotal,
        currency,
        status: BookingStatus.DRAFT,
        pdfIntro: `Dear ${dto.customerName ?? 'Guest'},\n\nThank you for choosing us. Please find your personalised itinerary for ${itinerary.destination ?? 'your trip'} below.`,
        pdfOutro: 'We look forward to hosting you. Please reach out with any questions.',
        pdfDayOverrides: {},
        showCostingInPdf: true,
        notes: dto.notes ?? null,
        createdBy,
      });

    // The booking number is derived from the current highest number for the
    // year; under rare concurrent creates two requests can compute the same
    // "next" number, which trips the unique constraint on booking_number and
    // otherwise surfaces to the office as a confusing 409. Retry a few times
    // with a freshly (re)computed number instead of failing the whole request.
    const MAX_ATTEMPTS = 5;
    let saved: Booking | undefined;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const bookingNumber = await this.generateNextBookingNumber();
      try {
        saved = await this.bookingRepository.save(buildBooking(bookingNumber));
        break;
      } catch (err: any) {
        const isDuplicateBookingNumber =
          (err?.code === '23505' || err?.driverError?.code === '23505') &&
          `${err?.detail ?? err?.driverError?.detail ?? ''}`.includes('booking_number');
        if (isDuplicateBookingNumber && attempt < MAX_ATTEMPTS) continue;
        throw err;
      }
    }

    // Render an initial PDF preview immediately so the office can review it.
    return this.regeneratePdfHtml(saved!.id);
  }

  async update(id: string, dto: UpdateBookingDto): Promise<Booking> {
    const booking = await this.findOne(id);
    Object.assign(booking, dto);
    return this.bookingRepository.save(booking);
  }

  // ── Step 3: office edits the itinerary PDF (text + images) before sending ─

  async updatePdfContent(id: string, dto: UpdateBookingPdfDto): Promise<Booking> {
    const booking = await this.findOne(id);

    if (dto.pdfIntro !== undefined) booking.pdfIntro = dto.pdfIntro;
    if (dto.pdfOutro !== undefined) booking.pdfOutro = dto.pdfOutro;
    if (dto.showCostingInPdf !== undefined) booking.showCostingInPdf = dto.showCostingInPdf;
    if (dto.pdfDayOverrides !== undefined) {
      booking.pdfDayOverrides = { ...booking.pdfDayOverrides, ...dto.pdfDayOverrides };
    }
    if (dto.coverTitle !== undefined) booking.coverTitle = dto.coverTitle;
    if (dto.coverSubtitle !== undefined) booking.coverSubtitle = dto.coverSubtitle;
    if (dto.pdfBodyHtml !== undefined) booking.pdfBodyHtml = dto.pdfBodyHtml;

    await this.bookingRepository.save(booking);
    return this.regeneratePdfHtml(id);
  }

  // ── WYSIWYG "Edit PDF" page (CKEditor) ──────────────────────────────────────

  /** Days used to seed/back the editor: booking snapshot first, live itinerary as fallback. */
  private async getDaysForPdf(booking: Booking): Promise<any[]> {
    if (booking.itinerarySnapshot?.length) return booking.itinerarySnapshot;
    const itinerary = await this.itineraryService.findOne(booking.itineraryId);
    return (itinerary as any)?.days ?? [];
  }

  /**
   * Everything the "Edit PDF" page needs in one call: the booking, its images,
   * and — if the office hasn't authored a body yet — a freshly generated
   * default body assembled from the live itinerary so the editor never opens
   * empty.
   */
  async getWysiwygDocument(bookingId: string) {
    const booking = await this.findOne(bookingId);
    const images = await this.getImages(bookingId);

    let bodyHtml = booking.pdfBodyHtml;
    if (!bodyHtml) {
      const days = await this.getDaysForPdf(booking);
      bodyHtml = this.pdfService.buildDefaultBodyHtml(booking, days);
    }

    return {
      booking,
      images,
      bodyHtml,
      coverTitle: booking.coverTitle ?? 'STORIES FROM OUR HIMALAYAS',
      coverSubtitle: booking.coverSubtitle ?? 'Stories from our',
    };
  }

  /** Regenerates the body content from the live itinerary, discarding manual edits. */
  async regenerateDefaultBody(bookingId: string): Promise<{ bodyHtml: string }> {
    const booking = await this.findOne(bookingId);
    const days = await this.getDaysForPdf(booking);
    return { bodyHtml: this.pdfService.buildDefaultBodyHtml(booking, days) };
  }

  async addImage(
    bookingId: string,
    imageUrl: string,
    dayNumber: number | null,
    caption?: string,
  ): Promise<Booking> {
    await this.findOne(bookingId); // 404s if missing
    const count = await this.imageRepository.count({ where: { bookingId } });
    await this.imageRepository.save(
      this.imageRepository.create({
        bookingId,
        dayNumber,
        imageUrl,
        caption: caption ?? null,
        sortOrder: count,
      }),
    );
    return this.regeneratePdfHtml(bookingId);
  }

  async removeImage(bookingId: string, imageId: string): Promise<Booking> {
    const image = await this.imageRepository.findOne({ where: { id: imageId, bookingId } });
    if (!image) throw new NotFoundException('Image not found on this booking');
    await this.imageRepository.remove(image);
    return this.regeneratePdfHtml(bookingId);
  }

  async listImages(bookingId: string) {
    await this.findOne(bookingId);
    return this.getImages(bookingId);
  }

  // ── PDF rendering ───────────────────────────────────────────────────────────

  async regeneratePdfHtml(bookingId: string): Promise<Booking> {
    const booking = await this.findOne(bookingId);
    const images = await this.getImages(bookingId);
    booking.pdfHtml = this.pdfService.buildHtml(booking, images);
    booking.pdfGeneratedAt = new Date();
    return this.bookingRepository.save(booking);
  }

  async getPdfPreviewHtml(bookingId: string): Promise<string> {
    const booking = await this.findOne(bookingId);
    if (!booking.pdfHtml) {
      const regenerated = await this.regeneratePdfHtml(bookingId);
      return regenerated.pdfHtml!;
    }
    return booking.pdfHtml;
  }

  async getPdfBuffer(bookingId: string): Promise<Buffer> {
    const booking = await this.findOne(bookingId);

    // Bookings authored in the new "Edit PDF" WYSIWYG page carry pdfBodyHtml —
    // render those through the cover+repeating-header/footer pipeline so the
    // downloaded PDF matches the editor's paginated preview exactly.
    if (booking.pdfBodyHtml) {
      const images = await this.getImages(bookingId);
      const coverImage = images.find((i) => i.dayNumber === null);
      return this.pdfService.renderWysiwygPdfBuffer(booking, coverImage?.imageUrl ?? null);
    }

    const html = await this.getPdfPreviewHtml(bookingId);
    return this.pdfService.renderPdfBuffer(html);
  }

  // ── Step 4: send the finished itinerary PDF to the customer by email ──────

  async sendEmail(bookingId: string, dto: SendBookingEmailDto): Promise<Booking> {
    const booking = await this.findOne(bookingId);
    if (!dto.toEmails?.length) {
      throw new BadRequestException('At least one recipient email is required');
    }

    // The PDF the office actually edits lives on the linked itinerary
    // (WYSIWYG pdfBodyHtml), not on the booking's legacy fields — render
    // from there so what's sent matches what's shown in the "Edit PDF" tab.
    const pdfBuffer = await this.itineraryService.getPdfBuffer(booking.itineraryId);
    const subject = dto.subject ?? `Your Itinerary: ${booking.itineraryTitle} (${booking.bookingNumber})`;
    const bodyHtml = `
      <p>${(dto.message ?? `Dear ${booking.customerName ?? 'Guest'},<br/>Please find attached your itinerary for ${booking.destination ?? 'your trip'}.`).replace(/\n/g, '<br/>')}</p>
    `;

    await this.mailService.send({
      to: dto.toEmails,
      cc: dto.ccEmails,
      subject,
      html: bodyHtml,
      attachments: [
        {
          filename: `${booking.bookingNumber}-itinerary.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    booking.pdfSentAt = new Date();
    booking.pdfSentTo = dto.toEmails;
    booking.pdfSendCount = (booking.pdfSendCount ?? 0) + 1;
    if (booking.status === BookingStatus.DRAFT) booking.status = BookingStatus.TENTATIVE;

    return this.bookingRepository.save(booking);
  }
}