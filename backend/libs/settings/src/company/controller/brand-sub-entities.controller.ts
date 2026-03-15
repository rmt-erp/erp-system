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

// ============================================================================
// Brand Bank Account Controller
// ============================================================================
@Controller("brands/:brandId/banks")
export class BrandBankAccountController {
  constructor(private readonly bankService: BrandBankAccountService) {}

  @Get()
  getBanks(@Param("brandId") brandId: string) {
    return this.bankService.getBanks(brandId);
  }

  @Get(":bankId")
  getBankById(@Param("bankId") bankId: string) {
    return this.bankService.getBankById(bankId);
  }

  @Post()
  createBank(
    @Param("brandId") brandId: string,
    @Body() dto: CreateBrandBankDto,
  ) {
    return this.bankService.createBank({ ...dto, brandId });
  }

  @Patch(":bankId")
  updateBank(@Param("bankId") bankId: string, @Body() dto: UpdateBrandBankDto) {
    return this.bankService.updateBank(bankId, dto);
  }

  @Delete(":bankId")
  deleteBank(@Param("bankId") bankId: string) {
    return this.bankService.deleteBank(bankId);
  }

  @Patch(":bankId/default")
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
@Controller("brands/:brandId/terms")
export class BrandTermsController {
  constructor(private readonly termsService: BrandTermsService) {}

  @Get()
  getTerms(@Param("brandId") brandId: string) {
    return this.termsService.getTerms(brandId);
  }

  @Patch()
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
@Controller("brands/:brandId/email-signature")
export class BrandEmailSignatureController {
  constructor(
    private readonly signatureService: BrandEmailSignatureService,
  ) {}

  @Get()
  getEmailSignature(@Param("brandId") brandId: string) {
    return this.signatureService.getEmailSignature(brandId);
  }

  @Patch()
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
@Controller("brands/:brandId/voucher-setting")
export class BrandVoucherSettingController {
  constructor(private readonly voucherService: BrandVoucherSettingService) {}

  @Get()
  getVoucherSetting(@Param("brandId") brandId: string) {
    return this.voucherService.getVoucherSetting(brandId);
  }

  @Patch()
  upsertVoucherSetting(
    @Param("brandId") brandId: string,
    @Body() dto: UpsertBrandVoucherSettingDto,
  ) {
    return this.voucherService.upsertVoucherSetting(brandId, dto);
  }
}
