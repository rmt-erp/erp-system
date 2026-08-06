import { IsArray, IsEmail, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Body for POST :id/send-email — the "Send Email" action on the itinerary
 * Plan page (see SendEmailModal.tsx). Recipients now DO come from the
 * client: the compose modal lets the office edit To/CC/Reply-To/Subject/Body
 * before sending, seeded from GET :id/email-preview (which resolves a
 * sensible default "to" from itinerary.selectedAgentIds). The itinerary's
 * Short Detail PDF is always attached server-side regardless of what's in
 * this body.
 */
export class SendItineraryEmailDto {
  @ApiPropertyOptional({ type: [String], description: 'Recipient email addresses' })
  @IsArray()
  @IsEmail({}, { each: true })
  to: string[];

  @ApiPropertyOptional({ type: [String], description: 'CC email addresses' })
  @IsArray()
  @IsEmail({}, { each: true })
  @IsOptional()
  cc?: string[];

  @ApiPropertyOptional({ description: 'Reply-To address shown to the recipient' })
  @IsEmail()
  @IsOptional()
  replyTo?: string;

  @ApiPropertyOptional({ description: 'Email subject — defaults to a generated one if omitted' })
  @IsString()
  @IsOptional()
  subject?: string;

  @ApiPropertyOptional({ description: 'Full HTML body as edited in the compose modal' })
  @IsString()
  @IsOptional()
  bodyHtml?: string;

  @ApiPropertyOptional({ description: 'Template selected in the compose modal, for the sent-email record' })
  @IsUUID()
  @IsOptional()
  templateId?: string;
}