import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

// Entities
import { Company } from "./entities/company.entity";
import { CompanyBank } from "./entities/company-bank.entity";
import { Brand } from "./entities/brand.entity";
import { BrandBank } from "./entities/brand-bank.entity";
import { BrandTerms } from "./entities/brand-terms.entity";
import { BrandEmailSignature } from "./entities/brand-email-signature.entity";
import { BrandVoucherSetting } from "./entities/brand-voucher-setting.entity";
import { FiscalYear } from "../fiscalYear/entities/fiscal-year.entity";

// Services
import { CompanyService } from "./services/company.service";
import { BrandService } from "./services/brand.service";
import {
  BrandBankAccountService,
  BrandTermsService,
  BrandEmailSignatureService,
  BrandVoucherSettingService,
} from "./services/brand-sub-entities.service";

// Controllers
import { CompanyController } from "./controller/company.controller";
import { CompanyUploadController } from "./controller/company-upload.controller";
import { BrandController } from "./controller/brand.controller";
import {
  BrandBankAccountController,
  BrandTermsController,
  BrandEmailSignatureController,
  BrandVoucherSettingController,
} from "./controller/brand-sub-entities.controller";
import { AuditLogModule } from "../audit-log/audit-log.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Company,
      CompanyBank,
      Brand,
      BrandBank,
      BrandTerms,
      BrandEmailSignature,
      BrandVoucherSetting,
      FiscalYear,
    ]),
    AuditLogModule,
  ],
  controllers: [
    CompanyController,
    CompanyUploadController,
    BrandController,
    BrandBankAccountController,
    BrandTermsController,
    BrandEmailSignatureController,
    BrandVoucherSettingController,
  ],
  providers: [
    CompanyService,
    BrandService,
    BrandBankAccountService,
    BrandTermsService,
    BrandEmailSignatureService,
    BrandVoucherSettingService,
  ],
  exports: [
    TypeOrmModule,
    CompanyService,
    BrandService,
    BrandBankAccountService,
    BrandTermsService,
    BrandEmailSignatureService,
    BrandVoucherSettingService,
  ],
})
export class CompanyModule {}