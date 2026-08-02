import {
  Injectable, NotFoundException, BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Itinerary } from '../entities/itinerary.entity';
import { ItineraryPdfImage } from '../entities/itinerary-pdf-image.entity';
import { CreateItineraryDto, UpdateItineraryDto, ItineraryQueryDto } from '../dto/itinerary.dto';
import { UpdateItineraryPdfDto } from '../dto/update-itinerary-pdf.dto';
import { ItineraryPdfService, BodyDetailLevel } from './itinerary-pdf.service';
import { ItineraryAiService, AiTone, DEFAULT_AI_TONE } from './itinerary-ai.service';

@Injectable()
export class ItineraryService {
  constructor(
    @InjectRepository(Itinerary)
    private readonly repo: Repository<Itinerary>,
    @InjectRepository(ItineraryPdfImage)
    private readonly pdfImageRepo: Repository<ItineraryPdfImage>,
    private readonly pdfService: ItineraryPdfService,
    private readonly aiService: ItineraryAiService,
  ) {}

  // ── CRUD ──────────────────────────────────────────────────────────────────────

  async create(dto: CreateItineraryDto): Promise<Itinerary> {
    const generatedDays = dto.days ?? Array.from({ length: dto.numberOfDays }, (_, i) => ({
      dayNumber: i + 1,
      title: null,
      activities: [],
      notes: null,
      hotelSelections: [],
      transportSelections: [],
      airlineSelections: [],
      guideSelections: [],
      permitSelections: [],
      activitySelections: [],
    }));

    const itinerary = this.repo.create({
      ...dto,
      fiscalYearId:      dto.fiscalYearId      ?? null,
      totalDays:         dto.numberOfDays,
      totalNights:       dto.numberOfDays > 0 ? dto.numberOfDays - 1 : 0,
      status:            dto.status            ?? 'draft',
      currency:          dto.currency          ?? 'NPR',
      days:              generatedDays,
      reservations:      dto.reservations      ?? [],
      noteLists:         dto.noteLists         ?? [],
      untitledSections:  dto.untitledSections  ?? [],
      agentOverride:     dto.agentOverride     ?? null,
    });

    return this.repo.save(itinerary);
  }

  async findAll(query: ItineraryQueryDto = {}): Promise<Itinerary[]> {
    let qb = this.repo.createQueryBuilder('it')
      .where('it.deleted_at IS NULL');

    if (query.fiscalYearId) {
      qb = qb.andWhere('it.fiscal_year_id = :fyId', { fyId: query.fiscalYearId });
    }

    if (query.status) {
      qb = qb.andWhere('it.status = :status', { status: query.status });
    }

    if (query.search) {
      qb = qb.andWhere(
        '(it.title ILIKE :q OR it.destination ILIKE :q)',
        { q: `%${query.search}%` },
      );
    }

    if (query.startDate) {
      qb = qb.andWhere('it.start_date >= :sd', { sd: query.startDate });
    }

    if (query.endDate) {
      qb = qb.andWhere('it.end_date <= :ed', { ed: query.endDate });
    }

    const results = await qb.orderBy('it.created_at', 'DESC').getMany();
    return results.map((it) => this.normalizeTourLeaderFields(it));
  }

  async findOne(id: string): Promise<Itinerary> {
    const itinerary = await this.repo.findOne({ where: { id } });
    if (!itinerary) throw new NotFoundException(`Itinerary ${id} not found`);
    return this.normalizeTourLeaderFields(itinerary);
  }

  /** Ensures tourLeaderRooms/tourLeaderCount are never null on the API
   *  response so the frontend never has to special-case missing data
   *  (a stray null here is how "undefined" ends up rendered in the UI). */
  private normalizeTourLeaderFields(itinerary: Itinerary): Itinerary {
    itinerary.tourLeaderRooms = Array.isArray(itinerary.tourLeaderRooms)
      ? itinerary.tourLeaderRooms.filter(
          (r) => r && typeof r.capacity === 'number' && r.capacity > 0 &&
                 typeof r.quantity === 'number' && r.quantity > 0,
        )
      : [];
    itinerary.tourLeaderCount = itinerary.tourLeaderCount ?? 0;
    return itinerary;
  }

  async update(id: string, dto: UpdateItineraryDto): Promise<Itinerary> {
    const itinerary = await this.findOne(id);

    if (dto.numberOfDays !== undefined && dto.numberOfDays !== itinerary.numberOfDays) {
      const existingDays = itinerary.days ?? [];
      const newCount = dto.numberOfDays;

      if (newCount > existingDays.length) {
        for (let i = existingDays.length + 1; i <= newCount; i++) {
          existingDays.push({
            dayNumber: i,
            title: null,
            activities: [],
            notes: null,
            hotelSelections: [],
            transportSelections: [],
            airlineSelections: [],
            guideSelections: [],
            permitSelections: [],
            activitySelections: [],
          });
        }
      } else {
        existingDays.splice(newCount);
      }

      dto.days        = existingDays;
      dto.totalDays   = newCount;
      dto.totalNights = newCount > 0 ? newCount - 1 : 0;
    }

    Object.assign(itinerary, dto);
    const saved = await this.repo.save(itinerary);
    return this.normalizeTourLeaderFields(saved);
  }

  async savePlan(id: string, days: any[], agentOverride?: any): Promise<Itinerary> {
    const itinerary = await this.findOne(id);
    itinerary.days = days;
    if (agentOverride !== undefined) {
      itinerary.agentOverride = agentOverride;
    }
    return this.repo.save(itinerary);
  }

  async remove(id: string): Promise<void> {
    const itinerary = await this.findOne(id);
    await this.repo.softRemove(itinerary);
  }

  // ── Stats ─────────────────────────────────────────────────────────────────────

  async stats(fiscalYearId?: string): Promise<{ status: string; count: number }[]> {
    let qb = this.repo
      .createQueryBuilder('it')
      .select('it.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('it.deleted_at IS NULL');

    if (fiscalYearId) {
      qb = qb.andWhere('it.fiscal_year_id = :fyId', { fyId: fiscalYearId });
    }

    const rows = await qb.groupBy('it.status').getRawMany();
    return rows.map(r => ({ status: r.status, count: Number(r.count) }));
  }

  // ── Import: copy records from another fiscal year ─────────────────────────────

  /**
   * Copies all itineraries from `sourceFiscalYearId` into `targetFiscalYearId`.
   * Each copy gets a fresh id, new timestamps, status reset to 'draft',
   * and its fiscalYearId set to the target.
   */
  async importFromFiscalYear(
    sourceFiscalYearId: string,
    targetFiscalYearId: string,
  ): Promise<{ imported: number }> {
    const sources = await this.repo.find({
      where: { fiscalYearId: sourceFiscalYearId },
      withDeleted: false,
    });

    if (sources.length === 0) return { imported: 0 };

    const copies = sources.map(src => this.repo.create({
      fiscalYearId:     targetFiscalYearId,
      title:            src.title,
      destination:      src.destination,
      numberOfDays:     src.numberOfDays,
      groupSize:        src.groupSize,
      hasGitFitPricing: src.hasGitFitPricing,
      gitFitType:       src.gitFitType,
      hasAgentPricing:  src.hasAgentPricing,
      hasMarkup:        src.hasMarkup,
      markupPercent:    src.markupPercent,
      startDate:        src.startDate,
      endDate:          src.endDate,
      totalDays:        src.totalDays,
      totalNights:      src.totalNights,
      status:           'draft',
      days:             src.days,
      reservations:     src.reservations,
      noteLists:        src.noteLists,
      untitledSections: src.untitledSections,
      agentOverride:    src.agentOverride,
      currency:         src.currency,
      notes:            src.notes,
      createdBy:        src.createdBy,
    }));

    await this.repo.save(copies);
    return { imported: copies.length };
  }

  // ── WYSIWYG "Edit PDF" tab (CKEditor) ────────────────────────────────────
  // Lets the office author the itinerary document BEFORE a booking exists.
  // Mirrors BookingsService's equivalent methods, but reads live itinerary
  // days directly instead of a frozen booking snapshot.

  private async getImages(itineraryId: string): Promise<ItineraryPdfImage[]> {
    return this.pdfImageRepo.find({
      where: { itineraryId },
      order: { dayNumber: 'ASC', sortOrder: 'ASC' },
    });
  }

  async getWysiwygDocument(itineraryId: string) {
    const itinerary = await this.findOne(itineraryId);
    const images = await this.getImages(itineraryId);

    let bodyHtml = itinerary.pdfBodyHtml;
    if (!bodyHtml) {
      bodyHtml = await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? []);
    }

    return {
      itinerary,
      images,
      bodyHtml,
      coverTitle: itinerary.coverTitle ?? 'STORIES FROM OUR HIMALAYAS',
      coverSubtitle: itinerary.coverSubtitle ?? 'Stories from our',
    };
  }

  async updatePdfContent(id: string, dto: UpdateItineraryPdfDto): Promise<Itinerary> {
    const itinerary = await this.findOne(id);

    if (dto.coverTitle !== undefined) itinerary.coverTitle = dto.coverTitle;
    if (dto.coverSubtitle !== undefined) itinerary.coverSubtitle = dto.coverSubtitle;
    if (dto.pdfBodyHtml !== undefined) itinerary.pdfBodyHtml = dto.pdfBodyHtml;
    itinerary.pdfGeneratedAt = new Date();

    return this.repo.save(itinerary);
  }

  /** Regenerates the body content from the live itinerary, discarding manual edits. */
  async regenerateDefaultBody(id: string, detailLevel: BodyDetailLevel = 'full'): Promise<{ bodyHtml: string }> {
    const itinerary = await this.findOne(id);
    return { bodyHtml: await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? [], detailLevel) };
  }

  /**
   * "Generate with AI" on the Edit PDF page — takes the editor's *current*
   * body HTML (same live-state convention as getPdfBuffer's `overrides` /
   * POST :id/pdf/live), rephrases everything except the ITINERARY and
   * ACCOMMODATION sections via ChatGPT, and returns the result. Purely a
   * transform of the input; nothing is read from or written to the
   * itinerary in the database other than the 404 existence check — the
   * office still has to click "Save" separately to persist it, same as a
   * manual edit or a "Regenerate from Itinerary" run.
   */
  async aiRephraseBody(
    id: string,
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
  ): Promise<{ bodyHtml: string }> {
    await this.findOne(id); // 404s if missing
    const rephrased = await this.aiService.rephraseBodyHtml(bodyHtml, detailLevel, tone);
    return { bodyHtml: rephrased };
  }

  /** Streaming twin of aiRephraseBody — see ItineraryAiService#rephraseBodyHtmlStream. */
  async aiRephraseBodyStream(
    id: string,
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
    onChunk?: (delta: string) => void,
  ): Promise<{ bodyHtml: string }> {
    await this.findOne(id); // 404s if missing
    const rephrased = await this.aiService.rephraseBodyHtmlStream(bodyHtml, detailLevel, tone, onChunk);
    return { bodyHtml: rephrased };
  }

  /**
   * Returns the newly-created image explicitly (`image`), not just the full
   * re-fetched list (`images`) — callers that need to know exactly which
   * image was just uploaded (e.g. the CKEditor upload adapter, which must
   * hand back *that* image's URL to the editor) previously guessed by
   * reading `images[images.length - 1]` off the full list. That list is
   * sorted `dayNumber ASC, sortOrder ASC` (see getImages), NOT by upload
   * recency, so "last in the array" only ever coincidentally matched "just
   * uploaded":
   *   - The cover image (`dayNumber: null`) sorts LAST under Postgres's
   *     default NULLS LAST for ASC — so the instant an itinerary has a cover
   *     photo, uploading ANY content image made `images[images.length - 1]`
   *     resolve to the *cover* image instead, and the editor inserted the
   *     cover photo in place of the image the office had just added.
   *   - Even without a cover image, a content image (`dayNumber: 0`) sorts
   *     BEFORE any per-day image (`dayNumber >= 1`), so on an itinerary that
   *     already has a day photo, the same lookup would resolve to that day's
   *     photo instead — same bug, different trigger.
   * Returning the created row directly sidesteps sort order entirely.
   */
  async addImage(
    itineraryId: string,
    imageUrl: string,
    dayNumber: number | null,
    caption?: string,
  ): Promise<{ image: ItineraryPdfImage; images: ItineraryPdfImage[] }> {
    await this.findOne(itineraryId); // 404s if missing
    const count = await this.pdfImageRepo.count({ where: { itineraryId } });
    const image = await this.pdfImageRepo.save(
      this.pdfImageRepo.create({
        itineraryId,
        dayNumber,
        imageUrl,
        caption: caption ?? null,
        sortOrder: count,
      }),
    );
    return { image, images: await this.getImages(itineraryId) };
  }

  async removeImage(itineraryId: string, imageId: string): Promise<ItineraryPdfImage[]> {
    const image = await this.pdfImageRepo.findOne({ where: { id: imageId, itineraryId } });
    if (!image) throw new NotFoundException('Image not found on this itinerary');
    await this.pdfImageRepo.remove(image);
    return this.getImages(itineraryId);
  }

  async listImages(itineraryId: string) {
    await this.findOne(itineraryId);
    return this.getImages(itineraryId);
  }

  /**
   * @param overrides Live (possibly unsaved) editor content — coverTitle /
   * coverSubtitle / pdfBodyHtml — from the "Edit PDF" page's POST :id/pdf/live
   * endpoint. When a field is provided here, it's used for this render only
   * and is NOT written back to `itinerary` in the database; this is what
   * lets "Download PDF" match the live preview exactly without requiring a
   * "Save" first. Omitted entirely (undefined) by every other caller (the
   * GET :id/pdf route, and Bookings#getPdfBuffer), which keeps their
   * existing "render whatever's persisted" behavior unchanged.
   */
  async getPdfBuffer(
    itineraryId: string,
    overrides?: { coverTitle?: string; coverSubtitle?: string; pdfBodyHtml?: string },
  ): Promise<Buffer> {
    const itinerary = await this.findOne(itineraryId);
    const images = await this.getImages(itineraryId);
    const coverImage = images.find((i) => i.dayNumber === null);

    if (overrides?.coverTitle !== undefined) itinerary.coverTitle = overrides.coverTitle;
    if (overrides?.coverSubtitle !== undefined) itinerary.coverSubtitle = overrides.coverSubtitle;

    // Body resolution, in priority order:
    //   1. `overrides.pdfBodyHtml` — the live editor's current content, if
    //      this call came from the "Download PDF" button on the edit page.
    //   2. `itinerary.pdfBodyHtml` — whatever was last persisted with Save.
    //   3. Generated fresh from the live itinerary — covers the case where
    //      the editor has never been opened/saved for this itinerary at
    //      all. Same fallback getWysiwygDocument() uses for the preview, so
    //      a first-ever download still matches instead of coming back with
    //      a genuinely empty body.
    itinerary.pdfBodyHtml =
      overrides?.pdfBodyHtml ??
      itinerary.pdfBodyHtml ??
      (await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? []));

    return this.pdfService.renderWysiwygPdfBuffer(itinerary, coverImage?.imageUrl ?? null);
  }
}