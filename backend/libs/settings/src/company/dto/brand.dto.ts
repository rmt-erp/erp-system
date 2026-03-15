import {
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsString,
  IsUUID,
  IsEmail,
  IsUrl,
} from "class-validator";

export class CreateBrandDto {
  @IsUUID()
  @IsNotEmpty()
  companyId: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  vatPan?: string;

  @IsOptional()
  @IsUrl()
  logoUrl?: string;

  @IsOptional()
  @IsUrl()
  letterheadUrl?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsUrl()
  website?: string;

  @IsOptional()
  @IsString()
  brandColor?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

import { PartialType } from "@nestjs/mapped-types";

export class UpdateBrandDto extends PartialType(CreateBrandDto) {}
