import { ArrayMaxSize, IsArray, IsInt, IsNumber, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

/** One day of the "Day by Day Itinerary" that has empty space under it on its page. */
export class AiDayFillDayDto {
  @ApiProperty({ description: 'Day number, echoed back in the response.' })
  @IsInt()
  @Min(1)
  dayNumber: number;

  @ApiPropertyOptional({ description: 'The day heading (e.g. "Kathmandu").' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiProperty({ description: 'Activity names listed for the day.', type: [String] })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  activities: string[];

  @ApiProperty({ description: 'Hotel names listed for the day (empty when none selected).', type: [String] })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  accommodation: string[];

  @ApiProperty({ description: 'The paragraphs already written under the day (the new text must not repeat them).', type: [String] })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  existing: string[];

  @ApiProperty({ description: 'Roughly how many words of NEW text fit in the empty space.' })
  @IsInt()
  @Min(15)
  @Max(400)
  targetWords: number;
}

export class AiDayFillDto {
  @ApiPropertyOptional({ description: 'Trip name, for context.' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiProperty({ type: [AiDayFillDayDto] })
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => AiDayFillDayDto)
  days: AiDayFillDayDto[];
}