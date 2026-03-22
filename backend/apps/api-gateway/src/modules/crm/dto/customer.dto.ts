import { IsString, IsEmail, IsOptional, IsNumber, IsEnum, IsArray, IsDateString, IsBoolean, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { CustomerSegment, LoyaltyTier } from '../entities/customer.entity';

export class CreateCustomerDto {
    @ApiPropertyOptional({ example: 'Mr' })
    @IsString()
    @IsOptional()
    title?: string;

    @ApiProperty({ example: 'John' })
    @IsString()
    firstName: string;

    @ApiProperty({ example: 'Doe' })
    @IsString()
    lastName: string;

    @ApiProperty({ example: 'john@example.com' })
    @IsEmail()
    email: string;

    @ApiProperty({ example: '+1234567890' })
    @IsString()
    phone: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    alternatePhone?: string;

    @ApiPropertyOptional({ example: '1990-01-15' })
    @IsDateString()
    @IsOptional()
    dateOfBirth?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    gender?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    nationality?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    addressLine1?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    addressLine2?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    city?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    state?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    country?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    postalCode?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    passportNumber?: string;

    @ApiPropertyOptional()
    @IsDateString()
    @IsOptional()
    passportIssueDate?: string;

    @ApiPropertyOptional()
    @IsDateString()
    @IsOptional()
    passportExpiryDate?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    passportIssueCountry?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    emergencyContactName?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    emergencyContactPhone?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    emergencyContactRelation?: string;

    @ApiPropertyOptional({ type: [String] })
    @IsArray()
    @IsOptional()
    preferredDestinations?: string[];

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    dietaryRequirements?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    specialNeeds?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    notes?: string;

    @ApiPropertyOptional({ type: [String] })
    @IsArray()
    @IsOptional()
    tags?: string[];
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {
    @ApiPropertyOptional({ enum: CustomerSegment })
    @IsEnum(CustomerSegment)
    @IsOptional()
    segment?: CustomerSegment;

    @ApiPropertyOptional()
    @IsBoolean()
    @IsOptional()
    isActive?: boolean;
}

export class CustomerFilterDto {
    @ApiPropertyOptional({ enum: CustomerSegment })
    @IsEnum(CustomerSegment)
    @IsOptional()
    segment?: CustomerSegment;

    @ApiPropertyOptional({ enum: LoyaltyTier })
    @IsEnum(LoyaltyTier)
    @IsOptional()
    loyaltyTier?: LoyaltyTier;

    @ApiPropertyOptional()
    @IsBoolean()
    @IsOptional()
    isActive?: boolean;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    search?: string;

    @ApiPropertyOptional({ default: 1 })
    @Type(() => Number)
    @IsNumber()
    @IsOptional()
    page?: number = 1;

    @ApiPropertyOptional({ default: 20 })
    @Type(() => Number)
    @IsNumber()
    @IsOptional()
    limit?: number = 20;
}

export class CreateFamilyMemberDto {
  @ApiProperty({ example: 'Jane' })
  @IsString()
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  @IsString()
  lastName: string;

  @ApiPropertyOptional({ example: 'Spouse' })
  @IsString()
  @IsOptional()
  relationship?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  dateOfBirth?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  passportNumber?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  passportExpiryDate?: string;
}
