import { IsNotEmpty, IsOptional, IsString, IsUrl, IsEmail } from "class-validator";
import { PartialType } from "@nestjs/mapped-types";

export class CreateCompanyDto {
  @IsString()
  @IsNotEmpty()
  legalName: string;
  @IsString()
  @IsNotEmpty()
  vatPan: string;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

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
}


export class UpdateCompanyDto extends PartialType(CreateCompanyDto) {}
