import { Controller, Delete, ForbiddenException, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '@app/auth';
import { EmailLogService, EmailLogViewer } from '../services/email-log.service';
import { EmailLogQueryDto } from '../dto/email-log-query.dto';

interface RequestUserLike {
  id: string;
  roles?: string[];
}

/**
 * Email Logs. Every signed-in user may VIEW every email log (list, stats, one email, download an attachment) — read only.
 * Deleting a stored attachment is limited to the sender of the email and a Super Admin. The CRM timelines (customer /
 * lead / agent filters) still list only the caller's own emails. No extra permission is needed (like the Profile →
 * Gmail / Signature routes).
 */
@ApiTags('Email Logs')
@ApiBearerAuth()
@Controller('email-logs')
export class EmailLogController {
  constructor(private readonly service: EmailLogService) {}

  private viewer(user: RequestUserLike | null): EmailLogViewer {
    if (!user?.id) throw new ForbiddenException('Sign in to view email logs');
    return { id: user.id, roles: user.roles };
  }

  @Get()
  @ApiOperation({ summary: 'List sent emails (everyone\'s, view only), filterable by department, status, recipient, date' })
  findAll(@Query() query: EmailLogQueryDto, @CurrentUser() user: RequestUserLike | null) {
    return this.service.findAll(query, this.viewer(user));
  }

  @Get('stats')
  @ApiOperation({ summary: 'Sent/failed counts and a per-department breakdown, for the same scope as the list' })
  stats(@CurrentUser() user: RequestUserLike | null) {
    return this.service.stats(this.viewer(user));
  }

  @Get(':id')
  @ApiOperation({ summary: 'One email log with the rendered body and its attachments' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUserLike | null) {
    return this.service.findOne(id, this.viewer(user));
  }

  @Get(':id/attachments/:attachmentId')
  @ApiOperation({ summary: 'Download one stored attachment of an email log' })
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentUser() user: RequestUserLike | null,
    @Res() res: Response,
  ) {
    const file = await this.service.getAttachment(id, attachmentId, this.viewer(user));
    res.setHeader('Content-Type', file.contentType || 'application/octet-stream');
    res.setHeader('Content-Length', String(file.content.length));
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
    res.end(file.content);
  }

  @Delete(':id/attachments/:attachmentId')
  @ApiOperation({ summary: 'Delete one stored attachment from an email log (the email that was sent is not affected)' })
  deleteAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentUser() user: RequestUserLike | null,
  ) {
    return this.service.deleteAttachment(id, attachmentId, this.viewer(user));
  }
}