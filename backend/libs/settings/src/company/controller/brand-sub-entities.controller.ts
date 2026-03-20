import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from "@nestjs/common";
import {
  BrandBankAccountService,
  BrandTermsService,
  BrandEmailSignatureService,
  BrandVoucherSettingService,
} from "../services/brand-sub-entities.service";
import {
  CreateBrandBankDto,
  UpdateBrandBankDto,
  UpsertBrandTermsDto,
  UpsertBrandEmailSignatureDto,
  UpsertBrandVoucherSettingDto,
} from "../dto/brand-sub-entities.dto";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "libs/shared/permissions";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";

// ============================================================================
// Brand Bank Account Controller
// ============================================================================
@ApiTags("Brand Bank Accounts")
@ApiBearerAuth()
@Controller("brands/:brandId/banks")
export class BrandBankAccountController {
  constructor(private readonly bankService: BrandBankAccountService) {}

  @Get()
  @ApiOperation({ summary: "Get all bank accounts for a brand" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.VIEW)
  getBanks(@Param("brandId") brandId: string) {
    return this.bankService.getBanks(brandId);
  }

  @Get(":bankId")
  @ApiOperation({ summary: "Get a bank account by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.VIEW)
  getBankById(@Param("bankId") bankId: string) {
    return this.bankService.getBankById(bankId);
  }

  @Post()
  @ApiOperation({ summary: "Create a new bank account" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  createBank(
    @Param("brandId") brandId: string,
    @Body() dto: CreateBrandBankDto,
  ) {
    return this.bankService.createBank({ ...dto, brandId });
  }

  @Patch(":bankId")
  @ApiOperation({ summary: "Update a bank account by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  updateBank(@Param("bankId") bankId: string, @Body() dto: UpdateBrandBankDto) {
    return this.bankService.updateBank(bankId, dto);
  }

  @Delete(":bankId")
  @ApiOperation({ summary: "Delete a bank account by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  deleteBank(@Param("bankId") bankId: string) {
    return this.bankService.deleteBank(bankId);
  }

  @Patch(":bankId/default")
  @ApiOperation({ summary: "Set a bank account as default" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  setDefaultAccount(
    @Param("brandId") brandId: string,
    @Param("bankId") bankId: string,
  ) {
    return this.bankService.setDefaultAccount(bankId, brandId);
  }
}

// ============================================================================
// Brand Terms Controller
// ============================================================================
@ApiTags("Brand Terms")
@ApiBearerAuth()
@Controller("brands/:brandId/terms")
export class BrandTermsController {
  constructor(private readonly termsService: BrandTermsService) {}

  @Get()
  @ApiOperation({ summary: "Get terms for a brand" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.VIEW)
  getTerms(@Param("brandId") brandId: string) {
    return this.termsService.getTerms(brandId);
  }

  @Patch()
  @ApiOperation({ summary: "Upsert terms for a brand" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  upsertTerms(
    @Param("brandId") brandId: string,
    @Body() dto: UpsertBrandTermsDto,
  ) {
    return this.termsService.upsertTerms(brandId, dto);
  }
}

// ============================================================================
// Brand Email Signature Controller
// ============================================================================
@ApiTags("Brand Email Signature")
@ApiBearerAuth()
@Controller("brands/:brandId/email-signature")
export class BrandEmailSignatureController {
  constructor(private readonly signatureService: BrandEmailSignatureService) {}

  @Get()
  @ApiOperation({ summary: "Get email signature for a brand" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.VIEW)
  getEmailSignature(@Param("brandId") brandId: string) {
    return this.signatureService.getEmailSignature(brandId);
  }

  @Patch()
  @ApiOperation({ summary: "Upsert email signature for a brand" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  upsertEmailSignature(
    @Param("brandId") brandId: string,
    @Body() dto: UpsertBrandEmailSignatureDto,
  ) {
    return this.signatureService.upsertEmailSignature(brandId, dto);
  }
}

// ============================================================================
// Brand Voucher Setting Controller
// ============================================================================
@ApiTags("Brand Voucher Setting")
@ApiBearerAuth()
@Controller("brands/:brandId/voucher-setting")
export class BrandVoucherSettingController {
  constructor(private readonly voucherService: BrandVoucherSettingService) {}

  @Get()
  @ApiOperation({ summary: "Get voucher setting for a brand" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.VIEW)
  getVoucherSetting(@Param("brandId") brandId: string) {
    return this.voucherService.getVoucherSetting(brandId);
  }

  @Patch()
  @ApiOperation({ summary: "Upsert voucher setting for a brand" })
  @RequirePermission(PERMISSIONS.SETTINGS.BRANDS.MANAGE)
  upsertVoucherSetting(
    @Param("brandId") brandId: string,
    @Body() dto: UpsertBrandVoucherSettingDto,
  ) {
    return this.voucherService.upsertVoucherSetting(brandId, dto);
  }
}
