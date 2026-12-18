import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateItineraryPdfDto {
  @ApiPropertyOptional({ description: 'Cover headline, e.g. "BEYOND THE TRIANGLE"' })
  @IsString()
  @IsOptional()
  coverTitle?: string;

  @ApiPropertyOptional({ description: 'Italic line under the cover title, e.g. "Kathmandu · Chitwan · Pokhara"' })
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
      'Full rich-text HTML body authored in the CKEditor "Edit PDF" tab. When set, this is what the ' +
      'downloaded/previewed itinerary document renders.',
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