import { ArrayMinSize, IsArray, IsBoolean, IsEmail, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Body for POST /department-dashboard/send-vendor-email — the "Email
 * Vendors" action on the department dashboard (see the Hotel/Transport/
 * Ticketing tables' row-select + "Email Vendors" button). The office picks
 * one or more vendors surfaced by the current dashboard filters; this DTO
 * carries just the vendor ids plus the composed message — the service looks
 * up each vendor's sales/general email itself so the frontend never has to
 * ferry addresses back and forth.
 */
export class SendVendorEmailDto {
  @ApiProperty({ type: [String], description: 'Vendor ids to email — resolved server-side to each vendor\'s sales/general email' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  vendorIds: string[];

  @ApiPropertyOptional({ type: [String], description: 'CC email addresses' })
  @IsArray()
  @IsEmail({}, { each: true })
  @IsOptional()
  cc?: string[];

  @ApiProperty({ description: 'Email subject' })
  @IsString()
  @MinLength(1)
  subject: string;

  @ApiProperty({ description: 'Message body as composed on the dashboard (rich-text HTML from RichTextEditor)' })
  @IsString()
  @MinLength(1)
  bodyHtml: string;

  @ApiPropertyOptional({
    description:
      'Id of the saved Email Template ("vendor" category) the office picked in the compose dialog, ' +
      'if any — purely informational, logged against the send so it shows up on the Sent Emails page; ' +
      'the actual subject/bodyHtml above are still what\'s sent, the office may have edited them further.',
  })
  @IsUUID('4')
  @IsOptional()
  templateId?: string;

  @ApiPropertyOptional({ description: "Add the sender's saved email signature image (Profile → Email Signature) to the end of this email. Defaults to off." })
  @IsOptional()
  @IsBoolean()
  includeSignature?: boolean;
}