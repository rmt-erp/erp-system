import { IsArray, IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/** Keep in sync with EMAIL_DESIGNS in mail/utils/email-design.util.ts. */
const EMAIL_DESIGN_KEYS = ['classic', 'ocean', 'sunset', 'forest', 'slate'] as const;

export class CreateEmailTemplateDto {
  @ApiPropertyOptional() @IsString() @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ description: 'Groups templates for a given compose surface, e.g. "itinerary"' })
  @IsString() @IsOptional() @MaxLength(60)
  category?: string;

  @ApiPropertyOptional() @IsString() @MaxLength(255)
  subject: string;

  @ApiPropertyOptional() @IsString()
  bodyHtml: string;

  @ApiPropertyOptional({ description: 'Visual shell applied around bodyHtml at send time', enum: EMAIL_DESIGN_KEYS })
  @IsIn(EMAIL_DESIGN_KEYS) @IsOptional()
  design?: string;

  @ApiPropertyOptional() @IsBoolean() @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsArray() @IsOptional()
  placeholders?: string[];
}

export class UpdateEmailTemplateDto {
  @ApiPropertyOptional() @IsString() @IsOptional() @MaxLength(150)
  name?: string;

  @ApiPropertyOptional() @IsString() @IsOptional() @MaxLength(60)
  category?: string;

  @ApiPropertyOptional() @IsString() @IsOptional() @MaxLength(255)
  subject?: string;

  @ApiPropertyOptional() @IsString() @IsOptional()
  bodyHtml?: string;

  @ApiPropertyOptional({ description: 'Visual shell applied around bodyHtml at send time', enum: EMAIL_DESIGN_KEYS })
  @IsIn(EMAIL_DESIGN_KEYS) @IsOptional()
  design?: string;

  @ApiPropertyOptional() @IsBoolean() @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsArray() @IsOptional()
  placeholders?: string[];
}