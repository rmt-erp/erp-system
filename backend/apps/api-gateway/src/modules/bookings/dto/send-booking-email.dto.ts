import { ArrayNotEmpty, IsArray, IsBoolean, IsEmail, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SendBookingEmailDto {
  @ApiProperty({ description: 'Recipient email addresses', type: [String], example: ['customer@example.com'] })
  @IsArray()
  @ArrayNotEmpty()
  @IsEmail({}, { each: true })
  toEmails: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsEmail({}, { each: true })
  ccEmails?: string[];

  @ApiPropertyOptional({ description: 'Email subject — defaults to a generated one if omitted' })
  @IsString()
  @IsOptional()
  subject?: string;

  @ApiPropertyOptional({ description: 'Custom message body shown above the PDF attachment note' })
  @IsString()
  @IsOptional()
  message?: string;

  @ApiPropertyOptional({ description: "Add the sender's saved email signature image (Profile → Email Signature) to the end of this email. Defaults to off." })
  @IsOptional()
  @IsBoolean()
  includeSignature?: boolean;
}