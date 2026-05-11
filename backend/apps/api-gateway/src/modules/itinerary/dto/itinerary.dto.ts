import {
  IsString, IsOptional, IsArray, IsIn, IsInt, IsDateString,
  Min, ValidateNested, IsUUID,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PartialType } from '@nestjs/mapped-types';
import type {
  ItineraryDay, ItineraryReservation, ItineraryNoteList, ItineraryUntitledSection,
} from '../entities/itinerary.entity';

export class CreateItineraryDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  destination?: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  totalDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalNights?: number;

  @IsOptional()
  @IsIn(['draft', 'confirmed', 'cancelled'])
  status?: 'draft' | 'confirmed' | 'cancelled';

  @IsOptional()
  @IsArray()
  days?: ItineraryDay[];

  @IsOptional()
  @IsArray()
  reservations?: ItineraryReservation[];

  @IsOptional()
  @IsArray()
  noteLists?: ItineraryNoteList[];

  @IsOptional()
  @IsArray()
  untitledSections?: ItineraryUntitledSection[];

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  createdBy?: string;
}

export class UpdateItineraryDto extends PartialType(CreateItineraryDto) {}

export class ItineraryQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['draft', 'confirmed', 'cancelled'])
  status?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;
}