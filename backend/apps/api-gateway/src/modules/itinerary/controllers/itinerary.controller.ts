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
import { ItineraryService } from '../services/itinerary.service';
import { CreateItineraryDto, UpdateItineraryDto, ItineraryQueryDto } from '../dto/itinerary.dto';
import { UpdateItineraryPdfDto } from '../dto/update-itinerary-pdf.dto';
import { AiRephraseDto } from '../dto/ai-rephrase.dto';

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

@Controller('itineraries')
export class ItineraryController {
  constructor(private readonly itineraryService: ItineraryService) {}

  private baseUrl(req: ExpressRequest): string {
    return process.env.API_BASE_URL ?? `${req.protocol}://${req.get('host')}`;
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateItineraryDto) {
    return this.itineraryService.create(dto);
  }

  @Get()
  findAll(@Query() query: ItineraryQueryDto) {
    return this.itineraryService.findAll(query);
  }

  @Get('stats')
  stats(@Query('fiscalYearId') fiscalYearId?: string) {
    return this.itineraryService.stats(fiscalYearId);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.itineraryService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateItineraryDto,
  ) {
    return this.itineraryService.update(id, dto);
  }

  @Patch(':id/plan')
  savePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { days: any[]; agentOverride?: any },
  ) {
    return this.itineraryService.savePlan(id, body.days, body.agentOverride);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.itineraryService.remove(id);
  }
  
  @Post('import')
  @HttpCode(HttpStatus.CREATED)
  importFromFiscalYear(
    @Body() body: { sourceFiscalYearId: string; targetFiscalYearId: string },
  ) {
    return this.itineraryService.importFromFiscalYear(
      body.sourceFiscalYearId,
      body.targetFiscalYearId,
    );
  }

  // ── WYSIWYG "Edit PDF" tab (CKEditor) ────────────────────────────────────

  @Get(':id/pdf-document')
  getWysiwygDocument(@Param('id', ParseUUIDPipe) id: string) {
    return this.itineraryService.getWysiwygDocument(id);
  }

  @Patch(':id/pdf-content')
  updatePdfContent(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateItineraryPdfDto) {
    return this.itineraryService.updatePdfContent(id, dto);
  }

  @Post(':id/pdf-document/regenerate')
  regenerateDefaultBody(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('detailLevel') detailLevel?: 'full' | 'short',
  ) {
    return this.itineraryService.regenerateDefaultBody(id, detailLevel === 'short' ? 'short' : 'full');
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
  aiRephrase(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AiRephraseDto) {
    return this.itineraryService.aiRephraseBody(id, dto.bodyHtml, dto.detailLevel ?? 'full', dto.tone ?? 'professional');
  }

  @Get(':id/pdf')
  async downloadPdf(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const itinerary = await this.itineraryService.findOne(id);
    const buffer = await this.itineraryService.getPdfBuffer(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${itinerary.title}-itinerary.pdf"`,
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
  async downloadLivePdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateItineraryPdfDto,
    @Res() res: Response,
  ) {
    const itinerary = await this.itineraryService.findOne(id);
    const buffer = await this.itineraryService.getPdfBuffer(id, dto);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${itinerary.title}-itinerary.pdf"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  // ── Images for the itinerary PDF (cover image or per-day images) ────────────

  @Get(':id/images')
  listImages(@Param('id', ParseUUIDPipe) id: string) {
    return this.itineraryService.listImages(id);
  }

  @Post(':id/images')
  @UseInterceptors(FileInterceptor('file', { storage, fileFilter: imageFilter, limits: { fileSize: 5 * 1024 * 1024 } }))
  async uploadImage(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('dayNumber') dayNumber: string | undefined,
    @Body('caption') caption: string | undefined,
    @Req() req: ExpressRequest,
  ) {
    if (!file) throw new BadRequestException('No file received');
    const url = `${this.baseUrl(req)}/static/itinerary-pdf-images/${file.filename}`;
    return this.itineraryService.addImage(
      id,
      url,
      dayNumber !== undefined && dayNumber !== '' ? Number(dayNumber) : null,
      caption,
    );
  }

  @Delete(':id/images/:imageId')
  removeImage(@Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string) {
    return this.itineraryService.removeImage(id, imageId);
  }
}