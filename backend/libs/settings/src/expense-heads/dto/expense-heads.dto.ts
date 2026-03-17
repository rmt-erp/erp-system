import {
  IsString,
  IsEnum,
  IsBoolean,
  IsOptional,
  IsNumber,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';
import { ExpenseCategory, ExpenseUnit } from '../entities/expense-heads.entity';

export class CreateExpenseHeadDto {
  @IsString()
  @MaxLength(200)
  name: string;

  @IsEnum(ExpenseCategory)
  category: ExpenseCategory;

  @IsEnum(ExpenseUnit)
  unit: ExpenseUnit;

  @IsBoolean()
  tdsApplicable: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  tdsRate?: number | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class UpdateExpenseHeadDto extends PartialType(CreateExpenseHeadDto) {}

export class ExpenseHeadResponseDto {
  id: string;
  name: string;
  category: ExpenseCategory;
  unit: ExpenseUnit;
  tdsApplicable: boolean;
  tdsRate: number | null;
  isActive: boolean;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}