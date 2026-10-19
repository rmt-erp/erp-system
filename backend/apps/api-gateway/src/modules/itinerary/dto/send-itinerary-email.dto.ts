import { IsArray, IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Body for POST :id/send-email — the "Send Email" action on the itinerary
 * Plan page (see SendEmailModal.tsx). Recipients now DO come from the
 * client: the compose modal lets the office edit To/CC/Reply-To/Subject/Body
 * before sending, seeded from GET :id/email-preview (which resolves a
 * sensible default "to" from itinerary.selectedAgentIds). Which detail
 * level of the itinerary PDF gets attached is also chosen client-side (the
 * "PDF version" toggle in the Attachment section) via `pdfDetailLevel`.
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

  @ApiPropertyOptional({ type: [String], description: 'BCC email addresses — not persisted on the email log, delivery-only' })
  @IsArray()
  @IsEmail({}, { each: true })
  @IsOptional()
  bcc?: string[];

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

  @ApiPropertyOptional({
    description: 'Which detail level of the itinerary PDF to attach — defaults to "short" if omitted',
    enum: ['full', 'short'],
  })
  @IsIn(['full', 'short'])
  @IsOptional()
  pdfDetailLevel?: 'full' | 'short';

  @ApiPropertyOptional({ description: "Add the sender's saved email signature image (Profile → Email Signature) to the end of this email. Defaults to off." })
  @IsOptional()
  @IsBoolean()
  includeSignature?: boolean;
}