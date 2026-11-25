import { Controller, Get, Post, Patch, Body, Param, ParseUUIDPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { CurrentUser, RequirePermission } from '@app/auth';
import { ItineraryMarginRequestService } from '../services/itinerary-margin-request.service';
import { RequestUser } from '../services/itinerary.service';
import { CreateItineraryMarginRequestDto, ResolveItineraryMarginRequestDto } from '../dto/itinerary-margin-request.dto';

type NamedUser = RequestUser & { firstName?: string; lastName?: string };

// ── Per-itinerary: create a request / read the requests on this itinerary ─────
// Same permissions as the itinerary comment threads: anyone who can view the
// itinerary can read, anyone who can edit it (Sales) can send a request.
@Controller('itineraries/:itineraryId/margin-requests')
export class ItineraryMarginRequestController {
  constructor(private readonly service: ItineraryMarginRequestService) {}

  @Get()
  @RequirePermission('itinerary.view')
  list(
    @Param('itineraryId', ParseUUIDPipe) itineraryId: string,
    @CurrentUser() user: NamedUser | null,
  ) {
    return this.service.listForItinerary(itineraryId, user ?? undefined);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('itinerary.edit')
  create(
    @Param('itineraryId', ParseUUIDPipe) itineraryId: string,
    @Body() dto: CreateItineraryMarginRequestDto,
    @CurrentUser() user: NamedUser | null,
  ) {
    return this.service.create(itineraryId, dto, user ?? undefined);
  }
}

// ── Cross-itinerary inbox (My Tasks) + Super Admin decision ──────────────────
// No @RequirePermission: any authenticated user reads their own list (a Super
// Admin sees every pending request). The decision endpoint enforces Super
// Admin inside the service.
@Controller('itinerary-margin-requests')
export class ItineraryMarginRequestInboxController {
  constructor(private readonly service: ItineraryMarginRequestService) {}

  @Get()
  list(@CurrentUser() user: NamedUser | null) {
    return this.service.listInbox(user ?? undefined);
  }

  @Patch(':id/resolve')
  resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveItineraryMarginRequestDto,
    @CurrentUser() user: NamedUser | null,
  ) {
    return this.service.resolve(id, dto, user ?? undefined);
  }
}