import { Body, Controller, Delete, Get, Put } from '@nestjs/common';
import { CurrentUser } from '@app/auth';
import { UserGmailCredentialService } from '../services/user-gmail-credential.service';
import { SaveGmailCredentialDto } from '../dto/save-gmail-credential.dto';

interface RequestUserLike {
  id: string;
}

/**
 * Backs the "Send email as me" card on the Profile page — lets each user
 * connect their own Gmail address + App Password once, so every email this
 * app sends on their behalf (Itinerary "Send Email", Booking "Send Email")
 * goes out FROM that user's own Gmail account instead of one shared system
 * mailbox. Unlike /settings/ai-integration (a single org-wide row), this is
 * scoped to whoever's logged in — every route reads/writes only the calling
 * user's own row, keyed off @CurrentUser().id.
 *
 * The App Password is write-only from the frontend's point of view: GET only
 * ever reports whether one is configured (see
 * UserGmailCredentialService#toPublic).
 */
@Controller('mail-settings/gmail')
export class GmailSettingsController {
  constructor(private readonly service: UserGmailCredentialService) {}

  @Get()
  get(@CurrentUser() user: RequestUserLike) {
    return this.service.getPublic(user.id);
  }

  @Put()
  save(@CurrentUser() user: RequestUserLike, @Body() dto: SaveGmailCredentialDto) {
    return this.service.save(user.id, dto);
  }

  @Delete()
  remove(@CurrentUser() user: RequestUserLike) {
    return this.service.remove(user.id);
  }
}
