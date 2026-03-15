import {
  Injectable,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { BrandBank } from "../entities/brand-bank.entity";
import { BrandTerms } from "../entities/brand-terms.entity";
import { BrandEmailSignature } from "../entities/brand-email-signature.entity";
import { BrandVoucherSetting } from "../entities/brand-voucher-setting.entity";
import {
  CreateBrandBankDto,
  UpdateBrandBankDto,
  UpsertBrandTermsDto,
  UpsertBrandEmailSignatureDto,
  UpsertBrandVoucherSettingDto,
} from "../dto/brand-sub-entities.dto";

// ============================================================================
// Brand Bank Account Service
// ============================================================================
@Injectable()
export class BrandBankAccountService {
  constructor(
    @InjectRepository(BrandBank)
    private readonly bankRepo: Repository<BrandBank>,
  ) {}

  async getBanks(brandId: string): Promise<BrandBank[]> {
    return this.bankRepo.find({ where: { brandId } });
  }

  async getBankById(id: string): Promise<BrandBank> {
    const bank = await this.bankRepo.findOne({ where: { id } });
    if (!bank) throw new NotFoundException("Bank account not found");
    return bank;
  }

  async createBank(dto: CreateBrandBankDto): Promise<BrandBank> {
    // Check if this bank is uniquely marked as default
    if (dto.isDefault) {
      const defaultBank = await this.bankRepo.findOne({
        where: { brandId: dto.brandId, isDefault: true },
      });
      if (defaultBank) {
        throw new ConflictException("A default bank account already exists for this brand");
      }
    }

    const bank = this.bankRepo.create(dto);
    return this.bankRepo.save(bank);
  }

  async updateBank(id: string, dto: UpdateBrandBankDto): Promise<BrandBank> {
    const bank = await this.bankRepo.findOne({ where: { id } });
    if (!bank) throw new NotFoundException("Bank account not found");

    if (dto.isDefault && !bank.isDefault) {
      const defaultBank = await this.bankRepo.findOne({
        where: { brandId: bank.brandId, isDefault: true },
      });
      if (defaultBank && defaultBank.id !== id) {
        throw new ConflictException("A default bank account already exists for this brand");
      }
    }

    Object.assign(bank, dto);
    return this.bankRepo.save(bank);
  }

  async deleteBank(id: string): Promise<void> {
    const bank = await this.bankRepo.findOne({ where: { id } });
    if (!bank) throw new NotFoundException("Bank account not found");
    await this.bankRepo.remove(bank);
  }

  async setDefaultAccount(id: string, brandId: string): Promise<BrandBank> {
    const bank = await this.bankRepo.findOne({ where: { id, brandId } });
    if (!bank) throw new NotFoundException("Bank account not found");

    // Remove default from all other bank accounts for this brand
    await this.bankRepo.update({ brandId, isDefault: true }, { isDefault: false });

    bank.isDefault = true;
    return this.bankRepo.save(bank);
  }
}

// ============================================================================
// Brand Terms Service
// ============================================================================
@Injectable()
export class BrandTermsService {
  constructor(
    @InjectRepository(BrandTerms)
    private readonly termsRepo: Repository<BrandTerms>,
  ) {}

  async getTerms(brandId: string): Promise<BrandTerms> {
    const terms = await this.termsRepo.findOne({ where: { brandId } });
    if (!terms) throw new NotFoundException("Terms not configured for this brand");
    return terms;
  }

  async upsertTerms(brandId: string, dto: UpsertBrandTermsDto): Promise<BrandTerms> {
    let terms = await this.termsRepo.findOne({ where: { brandId } });
    if (terms) {
      Object.assign(terms, dto);
    } else {
      terms = this.termsRepo.create({ brandId, ...dto });
    }
    return this.termsRepo.save(terms);
  }
}

// ============================================================================
// Brand Email Signature Service
// ============================================================================
@Injectable()
export class BrandEmailSignatureService {
  constructor(
    @InjectRepository(BrandEmailSignature)
    private readonly signatureRepo: Repository<BrandEmailSignature>,
  ) {}

  async getEmailSignature(brandId: string): Promise<BrandEmailSignature> {
    const signature = await this.signatureRepo.findOne({ where: { brandId } });
    if (!signature) throw new NotFoundException("Email signature not configured for this brand");
    return signature;
  }

  async upsertEmailSignature(brandId: string, dto: UpsertBrandEmailSignatureDto): Promise<BrandEmailSignature> {
    let signature = await this.signatureRepo.findOne({ where: { brandId } });
    if (signature) {
      Object.assign(signature, dto);
    } else {
      signature = this.signatureRepo.create({ brandId, ...dto });
    }
    return this.signatureRepo.save(signature);
  }
}

// ============================================================================
// Brand Voucher Setting Service
// ============================================================================
@Injectable()
export class BrandVoucherSettingService {
  constructor(
    @InjectRepository(BrandVoucherSetting)
    private readonly voucherRepo: Repository<BrandVoucherSetting>,
  ) {}

  async getVoucherSetting(brandId: string): Promise<BrandVoucherSetting> {
    const setting = await this.voucherRepo.findOne({ where: { brandId } });
    if (!setting) throw new NotFoundException("Voucher setting not configured for this brand");
    return setting;
  }

  async upsertVoucherSetting(brandId: string, dto: UpsertBrandVoucherSettingDto): Promise<BrandVoucherSetting> {
    let setting = await this.voucherRepo.findOne({ where: { brandId } });
    if (setting) {
      Object.assign(setting, dto);
    } else {
      setting = this.voucherRepo.create({ brandId, ...dto });
    }
    return this.voucherRepo.save(setting);
  }
}
