import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateItineraryPdfDto {
  @ApiPropertyOptional({ description: 'Headline shown over the cover photo, e.g. "STORIES FROM OUR HIMALAYAS"' })
  @IsString()
  @IsOptional()
  coverTitle?: string;

  @ApiPropertyOptional({ description: 'Small kicker line above the cover title, e.g. "Stories from our"' })
  @IsString()
  @IsOptional()
  coverSubtitle?: string;

  @ApiPropertyOptional({
    description:
      'Full rich-text HTML body authored in the CKEditor "Edit PDF" tab. When set, this is what the ' +
      'downloaded/previewed itinerary document renders.',
  })
  @IsString()
  @IsOptional()
  pdfBodyHtml?: string;
}