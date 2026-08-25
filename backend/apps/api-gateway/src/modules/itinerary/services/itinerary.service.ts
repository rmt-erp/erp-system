import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Itinerary } from '../entities/itinerary.entity';
import { ItineraryPdfImage } from '../entities/itinerary-pdf-image.entity';
import { Agent } from '../../inventory/entities/inventory.entity';
import { CreateItineraryDto, UpdateItineraryDto, ItineraryQueryDto } from '../dto/itinerary.dto';
import { UpdateItineraryPdfDto } from '../dto/update-itinerary-pdf.dto';
import { SendItineraryEmailDto } from '../dto/send-itinerary-email.dto';
import { ItineraryPdfService, BodyDetailLevel } from './itinerary-pdf.service';
import { ItineraryAiService, AiTone, AiRephraseMode, DEFAULT_AI_TONE } from './itinerary-ai.service';
import { MailService } from '../../mail/services/mail.service';
import { EmailTemplateService } from '../../mail/services/email-template.service';
import { EmailLogService } from '../../mail/services/email-log.service';
import { UserGmailCredentialService } from '../../mail/services/user-gmail-credential.service';
import { EmailLogStatus } from '../../mail/entities/email-log.entity';
import { renderDesignedEmailHtml, DEFAULT_EMAIL_DESIGN_KEY } from '../../mail/utils/email-design.utils';

// ── Ownership scoping ─────────────────────────────────────────────────────────
// Minimal shape of the authenticated user, as attached to the request by
// JwtStrategy (see @app/auth). Passed down from the controller into every
// service method that reads or writes a specific itinerary so access can be
// scoped to "my own records only" (super_admin sees everything).
export interface RequestUser {
  id: string;
  roles?: string[];
}

@Injectable()
export class ItineraryService {
  constructor(
    @InjectRepository(Itinerary)
    private readonly repo: Repository<Itinerary>,
    @InjectRepository(ItineraryPdfImage)
    private readonly pdfImageRepo: Repository<ItineraryPdfImage>,
    @InjectRepository(Agent)
    private readonly agentRepo: Repository<Agent>,
    private readonly pdfService: ItineraryPdfService,
    private readonly aiService: ItineraryAiService,
    private readonly mailService: MailService,
    private readonly emailTemplateService: EmailTemplateService,
    private readonly emailLogService: EmailLogService,
    private readonly gmailCredentialService: UserGmailCredentialService,
  ) {}

  // ── Ownership helpers ─────────────────────────────────────────────────────────
  // super_admin can see/manage every record; everyone else only their own
  // (matches PermissionsGuard's existing "super_admin bypasses everything"
  // convention — see libs/auth/src/guards/permissions.guard.ts).

  private canBypassOwnership(currentUser?: RequestUser | null): boolean {
    if (!currentUser) return true; // internal/system calls with no user context
    return (currentUser.roles ?? []).includes('super_admin');
  }

  private assertOwner(itinerary: Itinerary, currentUser?: RequestUser | null): void {
    if (this.canBypassOwnership(currentUser)) return;
    if (itinerary.createdBy !== currentUser!.id) {
      throw new ForbiddenException('You do not have access to this itinerary');
    }
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────────

  async create(dto: CreateItineraryDto, currentUser?: RequestUser): Promise<Itinerary> {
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
      // Always trust the authenticated user's id for ownership, never the
      // client-supplied dto.createdBy — that field is easy to spoof and is
      // what "only see itineraries you created" depends on.
      createdBy:         currentUser?.id ?? dto.createdBy ?? null,
    });

    return this.repo.save(itinerary);
  }

  async findAll(query: ItineraryQueryDto = {}, currentUser?: RequestUser): Promise<Itinerary[]> {
    let qb = this.repo.createQueryBuilder('it')
      .where('it.deleted_at IS NULL');

    // Scope to "my own" unless the caller is a super_admin (or this is an
    // internal call made with no user context at all).
    if (!this.canBypassOwnership(currentUser)) {
      qb = qb.andWhere('it.created_by = :ownerId', { ownerId: currentUser!.id });
    }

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

  async findOne(id: string, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.repo.findOne({ where: { id } });
    if (!itinerary) throw new NotFoundException(`Itinerary ${id} not found`);
    // Every other method in this service (update, plan, PDF, images, email,
    // AI rephrase…) routes through findOne first, so enforcing ownership
    // here is what protects all of them in one place.
    this.assertOwner(itinerary, currentUser);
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

  async update(id: string, dto: UpdateItineraryDto, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);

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

  async savePlan(id: string, days: any[], agentOverride?: any, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);
    itinerary.days = days;
    if (agentOverride !== undefined) {
      itinerary.agentOverride = agentOverride;
    }
    return this.repo.save(itinerary);
  }

  async remove(id: string, currentUser?: RequestUser): Promise<void> {
    const itinerary = await this.findOne(id, currentUser);
    await this.repo.softRemove(itinerary);
  }

  // ── Stats ─────────────────────────────────────────────────────────────────────

  async stats(fiscalYearId?: string, currentUser?: RequestUser): Promise<{ status: string; count: number }[]> {
    let qb = this.repo
      .createQueryBuilder('it')
      .select('it.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('it.deleted_at IS NULL');

    if (!this.canBypassOwnership(currentUser)) {
      qb = qb.andWhere('it.created_by = :ownerId', { ownerId: currentUser!.id });
    }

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
    currentUser?: RequestUser,
  ): Promise<{ imported: number }> {
    const sources = await this.repo.find({
      where: this.canBypassOwnership(currentUser)
        ? { fiscalYearId: sourceFiscalYearId }
        : { fiscalYearId: sourceFiscalYearId, createdBy: currentUser!.id },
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

  async getWysiwygDocument(itineraryId: string, currentUser?: RequestUser) {
    const itinerary = await this.findOne(itineraryId, currentUser);
    const images = await this.getImages(itineraryId);

    let bodyHtml = itinerary.pdfBodyHtml;
    if (!bodyHtml) {
      bodyHtml = await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? [], 'full', images);
    }

    return {
      itinerary,
      images,
      bodyHtml,
      coverTitle: itinerary.coverTitle ?? 'STORIES FROM OUR HIMALAYAS',
      coverSubtitle: itinerary.coverSubtitle ?? 'Stories from our',
    };
  }

  async updatePdfContent(id: string, dto: UpdateItineraryPdfDto, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);

    if (dto.coverTitle !== undefined) itinerary.coverTitle = dto.coverTitle;
    if (dto.coverSubtitle !== undefined) itinerary.coverSubtitle = dto.coverSubtitle;
    if (dto.pdfBodyHtml !== undefined) itinerary.pdfBodyHtml = dto.pdfBodyHtml;
    itinerary.pdfGeneratedAt = new Date();

    return this.repo.save(itinerary);
  }

  /** Regenerates the body content from the live itinerary, discarding manual edits. */
  async regenerateDefaultBody(id: string, detailLevel: BodyDetailLevel = 'full', currentUser?: RequestUser): Promise<{ bodyHtml: string }> {
    const itinerary = await this.findOne(id, currentUser);
    const images = await this.getImages(id);
    return { bodyHtml: await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? [], detailLevel, images) };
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
    mode: AiRephraseMode = 'rephrase',
    currentUser?: RequestUser,
  ): Promise<{ bodyHtml: string }> {
    await this.findOne(id, currentUser); // 404s if missing, 403s if not owner
    const rephrased = await this.aiService.rephraseBodyHtml(bodyHtml, detailLevel, tone, mode);
    return { bodyHtml: rephrased };
  }

  /** Streaming twin of aiRephraseBody — see ItineraryAiService#rephraseBodyHtmlStream. */
  async aiRephraseBodyStream(
    id: string,
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
    onChunk?: (delta: string) => void,
    mode: AiRephraseMode = 'rephrase',
    currentUser?: RequestUser,
  ): Promise<{ bodyHtml: string }> {
    await this.findOne(id, currentUser); // 404s if missing, 403s if not owner
    const rephrased = await this.aiService.rephraseBodyHtmlStream(bodyHtml, detailLevel, tone, onChunk, mode);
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
    currentUser?: RequestUser,
    // ── Gallery slot (dayNumber === 0 only) ──────────────────────────────
    // The "Images" panel on the Edit PDF page (see GalleryImagesPanel in
    // ItineraryPdfEditor.tsx) lets the office pick how many extra photos to
    // scatter through the document (0-10) and upload one per numbered slot.
    // Those slots reuse the `dayNumber = 0` bucket (previously the "legacy
    // free-floating content image" row shape — see ItineraryPdfImage's doc
    // comment) with `sortOrder` repurposed as the 1-based slot number
    // instead of an upload-order counter. `slotIndex` is that slot number;
    // it's REQUIRED to be treated as a system-managed SLOT exactly like a
    // per-day photo (see the dayNumber > 0 branch below) — uploading again
    // into the same slot replaces whatever was there, it never piles up a
    // second row. Omitted (undefined) for the cover (dayNumber: null) and
    // for real per-day photos (dayNumber > 0), which don't use it.
    slotIndex?: number,
  ): Promise<{ image: ItineraryPdfImage; images: ItineraryPdfImage[] }> {
    await this.findOne(itineraryId, currentUser); // 404s if missing, 403s if not owner

    // Cover image (dayNumber === null) — same system-managed SLOT semantics
    // as a per-day photo above: there is exactly one cover photo per
    // itinerary (see ItineraryPdfImage's doc comment), so uploading a new
    // one REPLACES whatever was there instead of leaving the old row
    // behind. Without this, `images.find(i => i.dayNumber === null)` on the
    // frontend could keep resolving to a stale cover row depending on sort
    // order — which reads to the office as "my new cover upload didn't
    // take" even though the upload itself succeeded.
    if (dayNumber === null) {
      const previous = await this.pdfImageRepo.find({ where: { itineraryId, dayNumber: IsNull() } });
      if (previous.length) await this.pdfImageRepo.remove(previous);
    }

    // Real per-day photos (dayNumber > 0 — see ItineraryPdfImage's doc
    // comment; null is the cover, 0 is the gallery/legacy bucket) are a
    // system-managed SLOT, not a gallery: the "Edit PDF" page auto-places
    // exactly one fixed-position image per day (see buildDayImageFigure in
    // itinerary-pdf.service.ts) and the office can only ever swap which
    // photo fills that slot, never add a second one alongside it or move
    // it. So uploading a new photo for a day that already has one REPLACES
    // it here, instead of piling up extra rows that buildDefaultBodyHtml's
    // dayImageMap (last-one-wins on a Map) would silently ignore anyway —
    // this keeps the images table itself an accurate 1:1 reflection of
    // "what's actually shown for this day".
    if (dayNumber != null && dayNumber > 0) {
      const previous = await this.pdfImageRepo.find({ where: { itineraryId, dayNumber } });
      if (previous.length) await this.pdfImageRepo.remove(previous);
    }

    // Gallery slot upload — same replace-on-upload semantics as a per-day
    // photo above, scoped to `dayNumber = 0 AND sortOrder = slotIndex`
    // instead of just `dayNumber`, since dayNumber alone no longer
    // identifies a single row once there can be several gallery images.
    if (dayNumber === 0 && slotIndex != null) {
      const previous = await this.pdfImageRepo.find({ where: { itineraryId, dayNumber: 0, sortOrder: slotIndex } });
      if (previous.length) await this.pdfImageRepo.remove(previous);
      const image = await this.pdfImageRepo.save(
        this.pdfImageRepo.create({
          itineraryId,
          dayNumber: 0,
          imageUrl,
          caption: caption ?? null,
          sortOrder: slotIndex,
        }),
      );
      return { image, images: await this.getImages(itineraryId) };
    }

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

  async removeImage(itineraryId: string, imageId: string, currentUser?: RequestUser): Promise<ItineraryPdfImage[]> {
    await this.findOne(itineraryId, currentUser); // 404s if missing, 403s if not owner
    const image = await this.pdfImageRepo.findOne({ where: { id: imageId, itineraryId } });
    if (!image) throw new NotFoundException('Image not found on this itinerary');
    await this.pdfImageRepo.remove(image);
    return this.getImages(itineraryId);
  }

  async listImages(itineraryId: string, currentUser?: RequestUser) {
    await this.findOne(itineraryId, currentUser);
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
    currentUser?: RequestUser,
  ): Promise<Buffer> {
    const itinerary = await this.findOne(itineraryId, currentUser);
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
      (await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? [], 'full', images));

    return this.pdfService.renderWysiwygPdfBuffer(itinerary, coverImage?.imageUrl ?? null);
  }

  /**
   * Renders the itinerary PDF at a given detail level — same generator the
   * "Regenerate from Itinerary" dropdown on the Edit PDF page uses (see
   * BodyDetailLevel), always built fresh from the live itinerary. This
   * intentionally does NOT fall back to whatever body the office last saved
   * in `itinerary.pdfBodyHtml` — the Plan page's "Send Email" action always
   * attaches a freshly rendered document at whichever level was picked in
   * the compose modal's "PDF version" toggle (see sendPlanEmail below),
   * regardless of what's currently open in the editor. Nothing is written
   * back to the database; the itinerary entity is only mutated in-memory
   * for this one render, same convention as getPdfBuffer's `overrides`
   * above.
   */
  private async getEmailAttachmentPdfBuffer(
    itineraryId: string,
    detailLevel: BodyDetailLevel,
    currentUser?: RequestUser,
  ): Promise<Buffer> {
    const itinerary = await this.findOne(itineraryId, currentUser);
    const images = await this.getImages(itineraryId);
    const coverImage = images.find((i) => i.dayNumber === null);

    itinerary.pdfBodyHtml = await this.pdfService.buildDefaultBodyHtml(
      itinerary,
      itinerary.days ?? [],
      detailLevel,
      images,
    );

    return this.pdfService.renderWysiwygPdfBuffer(itinerary, coverImage?.imageUrl ?? null);
  }

  /**
   * Resolves the agent(s) selected on the Overview tab (`selectedAgentIds`)
   * down to a deduped list of email addresses. Shared by the preview
   * endpoint (to seed the compose modal's "To" field) and used as a
   * fallback if the modal is ever opened with nothing typed yet.
   */
  private async resolveDefaultToEmails(itinerary: Itinerary): Promise<string[]> {
    const selectedAgentIds = itinerary.selectedAgentIds ?? [];
    if (!selectedAgentIds.length) return [];

    const agents = await this.agentRepo.find({ where: { id: In(selectedAgentIds) } });
    const seen = new Set<string>();
    const toEmails: string[] = [];
    for (const agent of agents) {
      const email = agent.emailId?.trim();
      if (!email) continue;
      const key = email.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      toEmails.push(email);
    }
    return toEmails;
  }

  /** Very small {{placeholder}} substitution for template subjects/bodies. */
  private applyTemplateMergeFields(text: string, itinerary: Itinerary): string {
    const fields: Record<string, string> = {
      itineraryTitle: itinerary.title,
      destination: itinerary.destination ?? '',
      groupSize: String(itinerary.groupSize ?? ''),
      totalDays: String(itinerary.totalDays ?? ''),
    };
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => fields[key] ?? match);
  }

  /**
   * GET :id/email-preview — seeds the "Send Email" compose modal on the
   * Plan page with a sensible starting point: the default "itinerary"
   * category template (subject/body with merge fields applied), the
   * agent(s) already selected on Overview as the default "To" list, and
   * every available template so the office can switch between them
   * client-side without another round trip.
   */
  async getSendEmailPreview(itineraryId: string, currentUser?: RequestUser): Promise<{
    to: string[];
    subject: string;
    bodyHtml: string;
    replyTo: string | null;
    attachmentFilename: string;
    templateId: string | null;
    templates: Awaited<ReturnType<EmailTemplateService['findAll']>>;
  }> {
    const itinerary = await this.findOne(itineraryId, currentUser);
    const [toEmails, templates, defaultTemplate] = await Promise.all([
      this.resolveDefaultToEmails(itinerary),
      this.emailTemplateService.findAll('itinerary'),
      this.emailTemplateService.findDefault('itinerary'),
    ]);

    const subject = defaultTemplate
      ? this.applyTemplateMergeFields(defaultTemplate.subject, itinerary)
      : `${itinerary.title} — Itinerary`;
    const bodyHtml = defaultTemplate
      ? this.applyTemplateMergeFields(defaultTemplate.bodyHtml, itinerary)
      : `<p>Please find attached the itinerary for ${itinerary.destination ?? itinerary.title}.</p>`;

    return {
      to: toEmails,
      subject,
      bodyHtml,
      replyTo: null,
      attachmentFilename: `${itinerary.title}-itinerary.pdf`,
      templateId: defaultTemplate?.id ?? null,
      templates,
    };
  }

  /**
   * "Send Email" on the Plan page — sends whatever the office finalized in
   * the compose modal (To/CC/Reply-To/Subject/Body) and attaches the
   * itinerary PDF at `dto.pdfDetailLevel` (the "PDF version" toggle in the
   * Attachment section — defaults to Short Detail when omitted, matching
   * this action's behavior before that toggle existed). Every attempt —
   * success or failure — is written to EmailLog so the Sent Emails page has
   * a complete record, even when the SMTP send itself throws.
   */
  async sendPlanEmail(
    itineraryId: string,
    dto: SendItineraryEmailDto,
    sentBy?: { id: string | null; name: string | null },
    currentUser?: RequestUser,
  ): Promise<{ sentTo: string[] }> {
    const itinerary = await this.findOne(itineraryId, currentUser);

    const toEmails = (dto.to ?? []).map((e) => e.trim()).filter(Boolean);
    if (!toEmails.length) {
      throw new BadRequestException('Add at least one recipient before sending.');
    }

    const ccEmails = (dto.cc ?? []).map((e) => e.trim()).filter(Boolean);
    const subject = dto.subject?.trim() || `${itinerary.title} — Itinerary`;
    const bodyHtml = dto.bodyHtml ?? `<p>Please find attached the itinerary for ${itinerary.destination ?? itinerary.title}.</p>`;
    const pdfDetailLevel: BodyDetailLevel = dto.pdfDetailLevel === 'full' ? 'full' : 'short';
    const attachmentFilename = `${itinerary.title}-itinerary.pdf`;

    let templateName: string | null = null;
    let designKey: string = DEFAULT_EMAIL_DESIGN_KEY;
    if (dto.templateId) {
      try {
        const template = await this.emailTemplateService.findOne(dto.templateId);
        templateName = template.name;
        designKey = template.design ?? DEFAULT_EMAIL_DESIGN_KEY;
      } catch {
        templateName = null;
      }
    }

    // Wrap the office's edited content in the template's visual shell
    // (header banner, accent color, footer) — this is what actually gets
    // sent and what's stored on the log, since it's what the message
    // literally said. The compose modal only ever edits the inner content;
    // the office never sees or edits this wrapper HTML directly.
    const designedHtml = renderDesignedEmailHtml({
      design: designKey,
      subjectLine: subject,
      bodyHtml,
    });

    const logBase = {
      sourceType: 'itinerary',
      itineraryId: itinerary.id,
      sourceTitle: itinerary.title,
      templateId: dto.templateId ?? null,
      templateName,
      design: designKey,
      to: toEmails,
      cc: ccEmails,
      replyTo: dto.replyTo ?? null,
      subject,
      bodyHtml: designedHtml,
      attachmentFilename,
      sentByUserId: sentBy?.id ?? null,
      sentByName: sentBy?.name ?? null,
    };

    // Send AS the office user who clicked "Send Email", not a shared system
    // mailbox — see UserGmailCredential's doc comment. sentBy.id is only
    // undefined for an unauthenticated/system call (no user to send as), in
    // which case senderOverride stays undefined and MailService falls back
    // to the shared SMTP_* config exactly as before this feature existed.
    const senderCredential = sentBy?.id ? await this.gmailCredentialService.getCredentialForSend(sentBy.id) : null;
    if (sentBy?.id && !senderCredential) {
      throw new BadRequestException(
        'Connect your Gmail account first (Profile → Send email as me) before sending this email.',
      );
    }

    try {
      const pdfBuffer = await this.getEmailAttachmentPdfBuffer(itineraryId, pdfDetailLevel, currentUser);

      await this.mailService.send({
        to: toEmails,
        cc: ccEmails.length ? ccEmails : undefined,
        subject,
        html: designedHtml,
        attachments: [
          {
            filename: attachmentFilename,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
        ],
        senderOverride: senderCredential
          ? { ...senderCredential, displayName: sentBy?.name ?? undefined }
          : undefined,
      });

      await this.emailLogService.record({ ...logBase, status: EmailLogStatus.SENT });
      return { sentTo: toEmails };
    } catch (err: any) {
      await this.emailLogService.record({
        ...logBase,
        status: EmailLogStatus.FAILED,
        errorMessage: err?.message ?? 'Failed to send email',
      });
      throw err;
    }
  }
}