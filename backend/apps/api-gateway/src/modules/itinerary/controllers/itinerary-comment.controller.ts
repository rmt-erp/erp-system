import {
  Controller, Get, Post, Patch, Body, Param, ParseUUIDPipe,
} from '@nestjs/common';
import { CurrentUser, RequirePermission } from '@app/auth';
import { ItineraryCommentService } from '../services/itinerary-comment.service';
import { RequestUser } from '../services/itinerary.service';
import {
  CreateItineraryCommentDto, ResolveItineraryCommentDto, ReopenItineraryCommentDto,
} from '../dto/itinerary-comment.dto';

// ── Comment / issue threads ─────────────────────────────────────────────────
// Backs the comment icon on each day accordion header (Itinerary Plan page)
// and on each costing row (Itinerary Pricing page). Anyone who can view the
// itinerary can read the threads; anyone who can edit it can comment or
// resolve/reopen an issue — the same itinerary.edit permission Sales/the
// Travel Consultant and the reviewing HOD both hold, so either side of the
// review conversation can use it. Locking is a separate, stricter
// permission (itinerary.unlock) and is blocked entirely while any thread
// here is still open — see ItineraryService#lockItinerary.
@Controller('itineraries/:itineraryId/comments')
export class ItineraryCommentController {
  constructor(private readonly commentService: ItineraryCommentService) {}

  @Get()
  @RequirePermission('itinerary.view')
  list(@Param('itineraryId', ParseUUIDPipe) itineraryId: string) {
    return this.commentService.listForItinerary(itineraryId);
  }

  @Post()
  @RequirePermission('itinerary.edit')
  addComment(
    @Param('itineraryId', ParseUUIDPipe) itineraryId: string,
    @Body() dto: CreateItineraryCommentDto,
    @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null,
  ) {
    return this.commentService.addComment(itineraryId, dto, user ?? undefined);
  }

  @Patch(':commentId/resolve')
  @RequirePermission('itinerary.edit')
  resolve(
    @Param('itineraryId', ParseUUIDPipe) itineraryId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() dto: ResolveItineraryCommentDto,
    @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null,
  ) {
    return this.commentService.resolve(itineraryId, commentId, dto, user ?? undefined);
  }

  @Patch(':commentId/reopen')
  @RequirePermission('itinerary.edit')
  reopen(
    @Param('itineraryId', ParseUUIDPipe) itineraryId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() dto: ReopenItineraryCommentDto,
    @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null,
  ) {
    return this.commentService.reopen(itineraryId, commentId, dto, user ?? undefined);
  }
}