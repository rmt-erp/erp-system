import { IsBoolean, IsObject, IsOptional, IsString } from 'class-validator';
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
}