import { ArrayMinSize, IsArray, IsBoolean, IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** GET bookings/:bookingId/guide-emails/compose */
export class GuideEmailComposeQueryDto {
  @ApiProperty({ description: 'The guide / staff member (inventory id) to email — one guide per email.' })
  @IsUUID()
  guideId: string;
}

/** POST bookings/:bookingId/guide-emails/send */
export class SendBookingGuideEmailDto {
  @ApiProperty()
  @IsUUID()
  guideId: string;

  @ApiProperty({ type: [String], example: ['guide@example.com'] })
  @IsArray()
  @ArrayMinSize(1)
  @IsEmail({}, { each: true })
  to: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  cc?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  bcc?: string[];

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  subject: string;

  @ApiProperty({ description: 'Rich-text HTML from the compose dialog' })
  @IsString()
  @MinLength(1)
  bodyHtml: string;

  @ApiPropertyOptional({ description: "Add the sender's saved email signature image (Profile → Email Signature) to the end of this email. Defaults to off." })
  @IsOptional()
  @IsBoolean()
  includeSignature?: boolean;
}