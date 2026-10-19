import { Controller, Delete, Get, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@app/auth';
import { SIGNATURE_MAX_BYTES, UserEmailSignatureService } from '../services/user-email-signature.service';

interface RequestUserLike {
  id: string;
}

/**
 * Backs the "Email Signature" card on the Profile page — each user uploads ONE signature image that
 * can later be added to the emails they send. Like GmailSettingsController, every route reads / writes
 * only the calling user's own row, keyed off @CurrentUser().id, so no extra permission is needed.
 */
@ApiTags('Email signature')
@Controller('mail-settings/signature')
export class EmailSignatureController {
  constructor(private readonly service: UserEmailSignatureService) {}

  @Get()
  @ApiOperation({ summary: "Whether the current user has an email signature, and its details" })
  get(@CurrentUser() user: RequestUserLike) {
    return this.service.getPublic(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Upload (or replace) the current user\'s signature image — PNG / JPG, max 2 MB' })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: SIGNATURE_MAX_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  upload(@CurrentUser() user: RequestUserLike, @UploadedFile() file: Express.Multer.File) {
    return this.service.save(user.id, file);
  }

  // Streams the raw image (so the response envelope is bypassed). Fetched by the Profile page as a blob,
  // because a bare <img src> would not carry the Bearer token.
  @Get('image')
  @ApiOperation({ summary: "The current user's signature image" })
  async image(@CurrentUser() user: RequestUserLike, @Res() res: Response) {
    const file = await this.service.getImageFile(user.id);
    res.set({ 'Content-Type': file.mime, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.sendFile(file.absPath);
  }

  @Delete()
  @ApiOperation({ summary: "Remove the current user's signature" })
  remove(@CurrentUser() user: RequestUserLike) {
    return this.service.remove(user.id);
  }
}