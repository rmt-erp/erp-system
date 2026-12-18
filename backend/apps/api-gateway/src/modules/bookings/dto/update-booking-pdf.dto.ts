import { IsBoolean, IsIn, IsObject, IsOptional, IsString, Matches } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class DayOverrideDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;
}

export class UpdateBookingPdfDto {
  @ApiPropertyOptional({ description: 'Intro / welcome note shown at the top of the PDF' })
  @IsString()
  @IsOptional()
  pdfIntro?: string;

  @ApiPropertyOptional({ description: 'Closing note / terms shown at the bottom of the PDF' })
  @IsString()
  @IsOptional()
  pdfOutro?: string;

  @ApiPropertyOptional({
    description: 'Per-day text overrides keyed by day number, e.g. {"1": {"title": "Arrival Day"}}',
    type: 'object',
  })
  @IsObject()
  @IsOptional()
  pdfDayOverrides?: Record<string, DayOverrideDto>;

  @ApiPropertyOptional({ description: 'Whether to show the costing breakdown table to the customer' })
  @IsBoolean()
  @IsOptional()
  showCostingInPdf?: boolean;

  @ApiPropertyOptional({ description: 'Headline shown over the cover photo, e.g. "STORIES FROM OUR HIMALAYAS"' })
  @IsString()
  @IsOptional()
  coverTitle?: string;

  @ApiPropertyOptional({ description: 'Small kicker line above the cover title, e.g. "Stories from our"' })
  @IsString()
  @IsOptional()
  coverSubtitle?: string;

  @ApiPropertyOptional({ description: 'Cover "Proposal for" line — who the proposal is addressed to. Empty hides it.' })
  @IsString()
  @IsOptional()
  proposalFor?: string;

  @ApiPropertyOptional({ description: 'Cover "Proposal validity" date as YYYY-MM-DD. Empty string clears it.' })
  @IsString()
  @IsOptional()
  @Matches(/^(\d{4}-\d{2}-\d{2})?$/, { message: 'proposalValidity must be a YYYY-MM-DD date' })
  proposalValidity?: string;

  @ApiPropertyOptional({
    description:
      'Full rich-text HTML body authored in the CKEditor "Edit PDF" page. When set, this replaces the ' +
      'auto-assembled intro/day-blocks/outro sections for this booking.',
  })
  @IsString()
  @IsOptional()
  pdfBodyHtml?: string;

  @ApiPropertyOptional({
    description:
      'Which itinerary type the pdfBodyHtml being saved is (Descriptive = full, Client = short, Office). When sent ' +
      'with pdfBodyHtml, the body is also kept as that type\'s last saved version ("Generated Itinerary" dropdown).',
    enum: ['full', 'short', 'office'],
  })
  @IsIn(['full', 'short', 'office'])
  @IsOptional()
  pdfVersionLevel?: 'full' | 'short' | 'office';
}