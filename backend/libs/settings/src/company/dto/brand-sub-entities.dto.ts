import {
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsString,
  IsUUID,
} from "class-validator";
import { PartialType } from "@nestjs/mapped-types";

// ----------------------------------------------------------------------
// Brand Bank Account DTOs
// ----------------------------------------------------------------------

export class CreateBrandBankDto {
  @IsUUID()
  @IsNotEmpty()
  brandId: string;

  @IsString()
  @IsNotEmpty()
  bankName: string;

  @IsString()
  @IsNotEmpty()
  accountName: string;

  @IsString()
  @IsNotEmpty()
  accountNumber: string;

  @IsOptional()
  @IsString()
  branchName?: string;

  @IsOptional()
  @IsString()
  branchAddress?: string;

  @IsOptional()
  @IsString()
  swiftCode?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBrandBankDto extends PartialType(CreateBrandBankDto) {}

// ----------------------------------------------------------------------
// Brand Terms DTOs
// ----------------------------------------------------------------------

export class UpsertBrandTermsDto {
  @IsString()
  @IsNotEmpty()
  termText: string;
}

// ----------------------------------------------------------------------
// Brand Email Signature DTOs
// ----------------------------------------------------------------------

export class UpsertBrandEmailSignatureDto {
  @IsString()
  @IsNotEmpty()
  htmlSignature: string;
}

// ----------------------------------------------------------------------
// Brand Voucher Setting DTOs
// ----------------------------------------------------------------------

export class UpsertBrandVoucherSettingDto {
  @IsOptional()
  @IsString()
  headerText?: string;

  @IsOptional()
  @IsString()
  footerText?: string;

  @IsOptional()
  @IsBoolean()
  showLogo?: boolean;

  @IsOptional()
  @IsBoolean()
  showBankDetails?: boolean;
}
