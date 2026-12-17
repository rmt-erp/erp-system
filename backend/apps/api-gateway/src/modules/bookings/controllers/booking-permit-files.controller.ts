import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { BookingsService } from '../services/bookings.service';
import { BookingPermitFilesService, PERMIT_MAX_BYTES, PERMIT_MAX_FILES_PER_UPLOAD } from '../services/booking-permit-files.service';
import type { RequestUser } from '../../itinerary/services/itinerary.service';

const LINE_KEY_RE = /^\d+:\d+$/;

/**
 * Permit documents of ONE booking — several files per permit line of the Itinerary table. Routes only need
 * bookings.view — WHO may upload / remove is decided in BookingPermitFilesService (Permit department, Admin,
 * Super Admin, or someone holding an open Permit task). Anyone who can open the booking can view / download.
 */
@ApiTags('Booking permit files')
@ApiBearerAuth()
@Controller('bookings/:bookingId/permit-files')
export class BookingPermitFilesController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly permitFiles: BookingPermitFilesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Uploaded permit files of this booking, per permit line' })
  @RequirePermission('bookings.view')
  async list(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.permitFiles.list(booking, user);
  }

  @Post(':lineKey')
  @ApiOperation({ summary: 'Upload one or more permit files to one permit line — PDF / JPG / PNG / WEBP, max 10 MB each' })
  @RequirePermission('bookings.view')
  @UseInterceptors(
    FilesInterceptor('files', PERMIT_MAX_FILES_PER_UPLOAD, { storage: memoryStorage(), limits: { fileSize: PERMIT_MAX_BYTES, files: PERMIT_MAX_FILES_PER_UPLOAD } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { files: { type: 'array', items: { type: 'string', format: 'binary' } } } } })
  async upload(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('lineKey') lineKey: string,
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!LINE_KEY_RE.test(lineKey)) throw new BadRequestException('lineKey must look like "2:0"');
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.permitFiles.upload(booking, lineKey, files, user);
  }

  @Get(':lineKey/:fileId')
  @ApiOperation({ summary: 'Download / view one uploaded permit file' })
  @RequirePermission('bookings.view')
  async download(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('lineKey') lineKey: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @Res() res: Response,
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!LINE_KEY_RE.test(lineKey)) throw new BadRequestException('lineKey must look like "2:0"');
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    const file = await this.permitFiles.getFile(booking, lineKey, fileId);
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
    res.download(file.absPath, file.fileName);
  }

  @Delete(':lineKey/:fileId')
  @ApiOperation({ summary: 'Remove one uploaded permit file' })
  @RequirePermission('bookings.view')
  async remove(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('lineKey') lineKey: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!LINE_KEY_RE.test(lineKey)) throw new BadRequestException('lineKey must look like "2:0"');
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.permitFiles.remove(booking, lineKey, fileId, user);
  }
}