import {
  Controller, Get, Post, Patch, Delete, Body, Param, Query,
  HttpCode, HttpStatus, ParseUUIDPipe, Res, Req,
  UseInterceptors, UploadedFile, BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import * as fs from 'fs';
import type { Response, Request as ExpressRequest } from 'express';
import { CurrentUser, RequirePermission } from '@app/auth';
import { ItineraryService, RequestUser } from '../services/itinerary.service';
import { CreateItineraryDto, UpdateItineraryDto, ItineraryQueryDto, MergeItinerariesDto, DuplicateItineraryDto } from '../dto/itinerary.dto';
import { UpdateItineraryPdfDto } from '../dto/update-itinerary-pdf.dto';
import { AiRephraseDto } from '../dto/ai-rephrase.dto';
import { AiDayFillDto } from '../dto/ai-day-fill.dto';
import { RouteMapPromptDto } from '../dto/route-map-prompt.dto';
import { SendItineraryEmailDto } from '../dto/send-itinerary-email.dto';

// ── Upload storage for itinerary PDF images ──────────────────────────────────
const UPLOAD_ROOT = join(process.cwd(), 'uploads');
const ITINERARY_IMAGE_DIR = join(UPLOAD_ROOT, 'itinerary-pdf-images');
if (!fs.existsSync(ITINERARY_IMAGE_DIR)) fs.mkdirSync(ITINERARY_IMAGE_DIR, { recursive: true });

const storage = diskStorage({
  destination: (_req, _file, cb) => cb(null, ITINERARY_IMAGE_DIR),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${extname(file.originalname).toLowerCase()}`);
  },
});

const imageFilter = (_req: any, file: Express.Multer.File, cb: any) => {
  if (!file.mimetype.startsWith('image/')) {
    return cb(new BadRequestException('Only image files are allowed'), false);
  }
  cb(null, true);
};

/**
 * HTTP headers only take plain characters: a title holding e.g. "–", "’" or Nepali text made setting the header
 * throw, so the download failed. Send a plain fallback name plus the real one, percent-encoded (RFC 5987).
 */
function pdfContentDisposition(title: string): string {
  const name = `${title}-itinerary.pdf`;
  const plain = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(Buffer.from(name, 'utf8').toString('utf8')); // round trip replaces broken surrogates
  return `inline; filename="${plain}"; filename*=UTF-8''${encoded}`;
}

@Controller('itineraries')
export class ItineraryController {
  constructor(private readonly itineraryService: ItineraryService) {}

  private baseUrl(req: ExpressRequest): string {
    return process.env.API_BASE_URL ?? `${req.protocol}://${req.get('host')}`;
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('itinerary.create')
  create(@Body() dto: CreateItineraryDto, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.create(dto, user ?? undefined);
  }

  // `itinerary.lookup` = "use itineraries inside other screens" (e.g. picking
  // itineraries when creating a booking) WITHOUT the Itinerary menu / pages.
  // It only unlocks the two read endpoints those screens call — GET
  // /itineraries and GET /itineraries/:id. Everything else (stats, lock
  // requests, PDFs, email, edit/delete…) stays behind `itinerary.view` / the
  // write permissions, i.e. the "full page" experience.
  @Get()
  @RequirePermission('itinerary.view', 'itinerary.lookup')
  findAll(@Query() query: ItineraryQueryDto, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.findAll(query, user ?? undefined);
  }

  @Get('stats')
  @RequirePermission('itinerary.view')
  stats(@Query('fiscalYearId') fiscalYearId: string | undefined, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.stats(fiscalYearId, user ?? undefined);
  }

  // Tab badges / header total on the All itineraries page. Same visibility as the list.
  // Declared above the `:id` routes so "status-counts" isn't parsed as an id.
  @Get('status-counts')
  @RequirePermission('itinerary.view', 'itinerary.lookup')
  statusCounts(@Query('fiscalYearId') fiscalYearId: string | undefined, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.statusCounts(fiscalYearId, user ?? undefined);
  }

  /**
   * Feed behind the dashboard "Verify & Lock Requests" widget. Declared
   * above the `:id` routes below so Nest doesn't try to parse "requests" as
   * a UUID. Scoping (all requests vs. "my requests only") happens inside
   * ItineraryService#listLockRequests based on the caller's roles.
   */
  @Get('requests/verify-lock')
  @RequirePermission('itinerary.view')
  listLockRequests(@Query('limit') limit: string | undefined, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.listLockRequests(user ?? undefined, limit ? Number(limit) : undefined);
  }

  @Get(':id')
  @RequirePermission('itinerary.view', 'itinerary.lookup')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    // Read-only lookup: also lets the Reservation department open itineraries it didn't create.
    return this.itineraryService.findOneForView(id, user ?? undefined);
  }

  @Patch(':id')
  @RequirePermission('itinerary.edit')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateItineraryDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.update(id, dto, user ?? undefined);
  }

  @Patch(':id/plan')
  @RequirePermission('itinerary.edit')
  savePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { days: any[]; agentOverride?: any; syncDayCount?: boolean },
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.savePlan(id, body.days, body.agentOverride, user ?? undefined, body.syncDayCount === true);
  }

  /**
   * Deletes a single day out of the plan (renumbering the rest and
   * adjusting the trip length/end date) — Super Admin / Admin /
   * Administrator only. See ItineraryService#deleteDay and #canDeleteDay.
   */
  @Delete(':id/days/:dayNumber')
  @RequirePermission('itinerary.deleteDay')
  deleteDay(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dayNumber') dayNumber: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.deleteDay(id, Number(dayNumber), user ?? undefined);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('itinerary.delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.remove(id, user ?? undefined);
  }

  // ── Verify & Lock / Unlock (approval workflow) ───────────────────────────
  // Sales / the Travel Consultant prepares the itinerary and its costing,
  // but cannot finalize it themselves — locking now doubles as the
  // "verified & checked" sign-off, so it requires the same itinerary.unlock
  // permission as unlocking (granted to Super Admin, Admin and Sales
  // Manager / other *_manager roles — see config/permissions.yml). Once
  // locked, Sales/Travel Consultant can no longer edit the plan itself
  // (see ItineraryService#assertNotLocked) — only the same verifying roles
  // (the "HOD") can unlock it again to make corrections. The PDF (cover text,
  // body content, PDF images, AI rephrase) is NOT covered by the lock: it
  // stays editable on a locked itinerary.

  @Patch(':id/lock')
  @RequirePermission('itinerary.unlock')
  lock(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null) {
    return this.itineraryService.lockItinerary(id, user ?? undefined);
  }

  @Patch(':id/unlock')
  @RequirePermission('itinerary.unlock')
  unlock(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null) {
    return this.itineraryService.unlockItinerary(id, user ?? undefined);
  }

  /**
   * "Request Verify & Lock" — the button Sales/the Travel Consultant sees
   * in place of the Lock button itself (they hold itinerary.edit but not
   * itinerary.unlock). Notifies every Super Admin in-app and by email;
   * does not lock anything itself. See ItineraryService#requestLock.
   */
  @Post(':id/request-lock')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('itinerary.edit')
  requestLock(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null) {
    return this.itineraryService.requestLock(id, user ?? undefined);
  }

  /**
   * Declines a pending "Request Verify & Lock" — the reviewer's other
   * option besides locking it (see ItineraryController#lock). Notifies the
   * original requester in-app + email with the reason, if given.
   */
  @Post(':id/decline-lock-request')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('itinerary.unlock')
  declineLockRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null,
  ) {
    return this.itineraryService.declineLockRequest(id, body?.reason, user ?? undefined);
  }
  
  /**
   * "Build Itinerary from this Quotation" — invoked from the quotation
   * detail page (crm/quotations/[id]/page.tsx) once a quotation is
   * Accepted. Creates a brand-new Itinerary pre-filled from the quotation
   * (customer/lead link, day count, pax, line items as day-1 activities —
   * see ItineraryService#createFromQuotation) and hands the office
   * straight to the itinerary plan editor to finish it.
   */
  @Post('from-quotation/:quotationId')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('itinerary.create')
  createFromQuotation(
    @Param('quotationId', ParseUUIDPipe) quotationId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.createFromQuotation(quotationId, user ?? undefined);
  }

  /**
   * "Merge itineraries" — combines two or more itineraries the caller has
   * view access to (their own, or ones shared via a co-assigned agent)
   * into one brand-new itinerary. Every source is left untouched; see
   * ItineraryService#mergeItineraries for exactly how fields are combined.
   * Gated by itinerary.merge (in addition to each source itinerary's own
   * view access, enforced per-record inside the service) since this
   * creates a new record.
   */
  @Post('merge')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('itinerary.merge')
  merge(@Body() dto: MergeItinerariesDto, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.mergeItineraries(dto.itineraryIds, dto.title, dto.destination, user ?? undefined);
  }

  /**
   * "Clone this trip" — from the itinerary/all list. Makes an independent
   * copy of a single itinerary the caller has view access to (enforced
   * per-record inside the service). Gated by itinerary.create since this
   * creates a new record, mirroring the merge endpoint's own reasoning.
   * See ItineraryService#duplicateItinerary for exactly what is copied.
   */
  @Post(':id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('itinerary.create')
  duplicate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DuplicateItineraryDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.duplicateItinerary(id, dto.title, user ?? undefined);
  }

  @Post('import')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('itinerary.import')
  importFromFiscalYear(
    @Body() body: { sourceFiscalYearId: string; targetFiscalYearId: string },
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.importFromFiscalYear(
      body.sourceFiscalYearId,
      body.targetFiscalYearId,
      user ?? undefined,
    );
  }

  // ── WYSIWYG "Edit PDF" tab (CKEditor) ────────────────────────────────────

  @Get(':id/pdf-document')
  @RequirePermission('itinerary.view')
  getWysiwygDocument(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.getWysiwygDocument(id, user ?? undefined);
  }

  @Patch(':id/pdf-content')
  @RequirePermission('itinerary.edit')
  updatePdfContent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateItineraryPdfDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.updatePdfContent(id, dto, user ?? undefined);
  }

  @Post(':id/pdf-document/regenerate')
  // Pure read: builds the body HTML from the itinerary and returns it, nothing is saved — so anyone who can view the itinerary can look at every PDF version.
  @RequirePermission('itinerary.view')
  regenerateDefaultBody(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('detailLevel') detailLevel: 'full' | 'short' | undefined,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.regenerateDefaultBody(id, detailLevel === 'short' ? 'short' : 'full', user ?? undefined);
  }

  /**
   * "Generate with AI" — rephrases the current editor body HTML (everything
   * except the ITINERARY and ACCOMMODATION sections) via the office's own
   * ChatGPT API key (Settings → AI Integration), in the tone selected from
   * the tone dropdown (defaults to "professional"). Returns the rephrased
   * HTML; doesn't touch the database. See ItineraryAiService for the
   * split/rephrase/tone logic and ItineraryService#aiRephraseBody for the
   * wiring.
   */
  @Post(':id/pdf-document/ai-rephrase')
  @RequirePermission('itinerary.edit')
  aiRephrase(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AiRephraseDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.aiRephraseBody(
      id,
      dto.bodyHtml,
      dto.detailLevel ?? 'full',
      dto.tone ?? 'professional',
      dto.mode ?? 'rephrase',
      user ?? undefined,
    );
  }

  /**
   * "Fill page gaps" — writes extra text for days of the Day by Day Itinerary that leave empty space at the foot
   * of their page. The editor measures the space and sends each such day with a target word count; the text
   * comes back and the editor places it (trimming until it fits). Nothing is persisted by this call.
   */
  @Post(':id/pdf-document/ai-day-fill')
  @RequirePermission('itinerary.edit')
  aiDayFill(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AiDayFillDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.aiFillDayGaps(id, dto, user ?? undefined);
  }

  /**
   * The prompt behind the Trip Summary route map (trip name, destination, day titles + items) — shown in the editor's
   * "Generate with new prompt" dialog for the office to edit. Read-only.
   */
  @Get(':id/pdf-document/route-map-prompt')
  @RequirePermission('itinerary.edit')
  routeMapPrompt(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.getRouteMapPrompt(id, user ?? undefined);
  }

  /**
   * Draws a new Trip Summary route map from an edited prompt and returns it as an image src (`{ src }`).
   * Nothing is persisted by this call — the editor puts it into the body and it is saved with "Save".
   */
  @Post(':id/pdf-document/route-map')
  @RequirePermission('itinerary.edit')
  generateRouteMap(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RouteMapPromptDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.generateRouteMap(id, dto.prompt, user ?? undefined);
  }

  /**
   * Streaming twin of the endpoint above, over Server-Sent Events. Kept as
   * a separate route (rather than a `?stream=1` flag on the same one) since
   * it needs a completely different response shape — `@Res()` + manual
   * `res.write()`, bypassing Nest's normal JSON-envelope interceptor
   * entirely, same pattern as the PDF download endpoints below.
   *
   * Event shapes written to the stream (each as `event: <name>\ndata: <json>\n\n`):
   *   - "chunk": { delta: string }               — one token/fragment of raw model output, as it arrives
   *   - "done":  { bodyHtml: string }             — the final, fully-reassembled body HTML (same shape the
   *                                                  non-streaming endpoint above returns) — this is what the
   *                                                  editor actually applies once the stream finishes
   *   - "error": { message: string }              — generation failed; stream ends without a "done" event
   *
   * The raw per-token "chunk" text is NOT valid partial HTML (a token can
   * land mid-tag) and must never be fed into the CKEditor document directly
   * — it's only meant to be shown as a live "AI is writing…" progress
   * readout so the person isn't staring at a blank spinner for 20-30s.
   */
  @Post(':id/pdf-document/ai-rephrase/stream')
  @RequirePermission('itinerary.edit')
  async aiRephraseStream(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AiRephraseDto,
    @Res() res: Response,
    @CurrentUser() user: RequestUser | null,
  ) {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // Disables buffering on nginx-style reverse proxies so chunks aren't
      // held back until the response closes, which would defeat the whole
      // point of streaming.
      'X-Accel-Buffering': 'no',
    });
    // Flush headers immediately so the browser's fetch reader resolves
    // right away instead of waiting for the first chunk of body.
    (res as any).flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const { bodyHtml } = await this.itineraryService.aiRephraseBodyStream(
        id,
        dto.bodyHtml,
        dto.detailLevel ?? 'full',
        dto.tone ?? 'professional',
        (delta) => send('chunk', { delta }),
        dto.mode ?? 'rephrase',
        user ?? undefined,
      );
      send('done', { bodyHtml });
    } catch (err: any) {
      send('error', { message: err?.message || 'AI generation failed' });
    } finally {
      res.end();
    }
  }

  @Get(':id/pdf')
  @RequirePermission('itinerary.view')
  async downloadPdf(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response, @CurrentUser() user: RequestUser | null) {
    const itinerary = await this.itineraryService.findOne(id, user ?? undefined);
    const buffer = await this.itineraryService.getPdfBuffer(id, undefined, user ?? undefined);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': pdfContentDisposition(itinerary.title),
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  /**
   * Renders the PDF from content posted straight from the "Edit PDF" page's
   * live editor state, instead of whatever was last persisted with "Save".
   *
   * GET :id/pdf above (unchanged, still used by the booking "Send PDF"
   * flow — see SendItineraryPdfDialog) always renders `itinerary.pdfBodyHtml`/
   * `coverTitle`/`coverSubtitle` as stored in the DB. That's exactly right
   * for "send the document I already saved", but it's the reason "Download
   * PDF" on the edit page could look different from the live preview right
   * next to it: the preview renders the office's *in-progress* React state
   * (body edits, a just-regenerated body, a freshly-typed cover title/
   * subtitle) the instant it changes, while the old download only ever saw
   * that state after an explicit "Save" click. Any unsaved edit — including
   * the auto-appended weather graphic or a freshly inserted content image,
   * both of which only land in `itinerary.pdfBodyHtml` on Save — simply
   * wasn't in the downloaded file yet, which is what looked like "images
   * aren't coming through".
   *
   * This endpoint takes the same three fields as PATCH :id/pdf-content but
   * renders them directly (via ItineraryService#getPdfBuffer's `overrides`
   * param) without writing anything to the database, so a download always
   * matches the preview pixel-for-pixel regardless of save state. The
   * office still has to click "Save" separately to persist their edits —
   * this only affects what comes out of this one download.
   */
  @Post(':id/pdf/live')
  @RequirePermission('itinerary.view')
  async downloadLivePdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateItineraryPdfDto,
    @Res() res: Response,
    @CurrentUser() user: RequestUser | null,
  ) {
    const itinerary = await this.itineraryService.findOne(id, user ?? undefined);
    const buffer = await this.itineraryService.getPdfBuffer(id, dto, user ?? undefined);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': pdfContentDisposition(itinerary.title),
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  /**
   * GET :id/email-preview — seeds the "Send Email" compose modal on the
   * Plan page: default recipients (resolved from selectedAgentIds),
   * default subject/body (from the default "itinerary" template), and the
   * full list of templates the office can switch between in the modal.
   */
  @Get(':id/email-preview')
  @RequirePermission('itinerary.view')
  getSendEmailPreview(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.getSendEmailPreview(id, user ?? undefined);
  }

  /**
   * "Send Email" button on the Plan page — opens SendEmailModal for the
   * office to review/edit To/CC/Reply-To/Subject/Body (seeded from
   * :id/email-preview above) before sending. Attaches the itinerary PDF at
   * whichever detail level the modal's "PDF version" toggle has selected
   * (`dto.pdfDetailLevel`, Short Detail by default) — see
   * ItineraryService#sendPlanEmail.
   */
  @Post(':id/send-email')
  @RequirePermission('itinerary.edit')
  sendEmail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendItineraryEmailDto,
    @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null,
  ) {
    const sentBy = user
      ? { id: user.id ?? null, name: [user.firstName, user.lastName].filter(Boolean).join(' ') || null }
      : undefined;
    return this.itineraryService.sendPlanEmail(id, dto, sentBy, user ?? undefined);
  }

  // ── Images for the itinerary PDF (cover image or per-day images) ────────────

  @Get(':id/images')
  @RequirePermission('itinerary.view')
  listImages(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.itineraryService.listImages(id, user ?? undefined);
  }

  @Post(':id/images')
  @RequirePermission('itinerary.edit')
  @UseInterceptors(FileInterceptor('file', { storage, fileFilter: imageFilter, limits: { fileSize: 15 * 1024 * 1024 } }))
  async uploadImage(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('dayNumber') dayNumber: string | undefined,
    @Body('caption') caption: string | undefined,
    // 1-based gallery slot number — only meaningful when dayNumber is "0"
    // (see the "Images" panel / GalleryImagesPanel in ItineraryPdfEditor.tsx
    // and the doc comment on ItineraryService#addImage). Omitted for the
    // cover image and for real per-day photos.
    @Body('slotIndex') slotIndex: string | undefined,
    @Req() req: ExpressRequest,
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!file) throw new BadRequestException('No file received');
    const url = `${this.baseUrl(req)}/static/itinerary-pdf-images/${file.filename}`;
    return this.itineraryService.addImage(
      id,
      url,
      dayNumber !== undefined && dayNumber !== '' ? Number(dayNumber) : null,
      caption,
      user ?? undefined,
      slotIndex !== undefined && slotIndex !== '' ? Number(slotIndex) : undefined,
    );
  }

  @Delete(':id/images/:imageId')
  @RequirePermission('itinerary.edit')
  removeImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.itineraryService.removeImage(id, imageId, user ?? undefined);
  }
}