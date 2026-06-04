import {
  Injectable,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Company } from "../entities/company.entity";
import { CompanyBank } from "../entities/company-bank.entity";
import {
  CreateCompanyDto,
  UpdateCompanyDto,
  CreateCompanyBankDto,
  UpdateCompanyBankDto,
} from "../dto/company.dto";

@Injectable()
export class CompanyService {
  constructor(
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(CompanyBank)
    private readonly companyBankRepo: Repository<CompanyBank>,
  ) {}

  // ── Company CRUD ────────────────────────────────────────────────────────────

  async getCompanies(): Promise<Company[]> {
    return this.companyRepo.find({
      relations: ["banks"],
      order: { createdAt: "ASC" },
    });
  }

  async getCompanyById(id: string): Promise<Company> {
    const company = await this.companyRepo.findOne({
      where: { id },
      relations: ["banks"],
    });
    if (!company) {
      throw new NotFoundException(`Company with id ${id} not found`);
    }
    return company;
  }

  async createCompany(dto: CreateCompanyDto): Promise<Company> {
    const existing = await this.companyRepo.findOne({
      where: { legalName: dto.legalName },
    });
    if (existing) {
      throw new ConflictException(
        `A company with the name "${dto.legalName}" already exists.`,
      );
    }
    const company = this.companyRepo.create(dto);
    return this.companyRepo.save(company);
  }

  async updateCompany(id: string, dto: UpdateCompanyDto): Promise<Company> {
    const company = await this.companyRepo.findOne({ where: { id } });
    if (!company) {
      throw new NotFoundException(`Company with id ${id} not found`);
    }
    if (dto.legalName && dto.legalName !== company.legalName) {
      const duplicate = await this.companyRepo.findOne({
        where: { legalName: dto.legalName },
      });
      if (duplicate) {
        throw new ConflictException(
          `A company named "${dto.legalName}" already exists.`,
        );
      }
    }
    Object.assign(company, dto);
    return this.companyRepo.save(company);
  }

  async deleteCompany(id: string): Promise<void> {
    const company = await this.companyRepo.findOne({ where: { id } });
    if (!company) {
      throw new NotFoundException(`Company with id ${id} not found`);
    }
    await this.companyRepo.remove(company);
  }

  // ── Company Bank Account CRUD ───────────────────────────────────────────────

  async getBankAccounts(companyId: string): Promise<CompanyBank[]> {
    return this.companyBankRepo.find({
      where: { companyId },
      order: { createdAt: "ASC" },
    });
  }

  async createBankAccount(dto: CreateCompanyBankDto): Promise<CompanyBank> {
    await this.getCompanyById(dto.companyId);
    const bank = this.companyBankRepo.create(dto);
    return this.companyBankRepo.save(bank);
  }

  async updateBankAccount(
    companyId: string,
    bankId: string,
    dto: UpdateCompanyBankDto,
  ): Promise<CompanyBank> {
    const bank = await this.companyBankRepo.findOne({
      where: { id: bankId, companyId },
    });
    if (!bank) {
      throw new NotFoundException(`Bank account ${bankId} not found`);
    }
    Object.assign(bank, dto);
    return this.companyBankRepo.save(bank);
  }

  async deleteBankAccount(companyId: string, bankId: string): Promise<void> {
    const bank = await this.companyBankRepo.findOne({
      where: { id: bankId, companyId },
    });
    if (!bank) {
      throw new NotFoundException(`Bank account ${bankId} not found`);
    }
    await this.companyBankRepo.remove(bank);
  }

  async setDefaultBankAccount(
    companyId: string,
    bankId: string,
  ): Promise<CompanyBank> {
    // Unset all defaults for this company
    await this.companyBankRepo.update({ companyId }, { isDefault: false });
    const bank = await this.companyBankRepo.findOne({
      where: { id: bankId, companyId },
    });
    if (!bank) {
      throw new NotFoundException(`Bank account ${bankId} not found`);
    }
    bank.isDefault = true;
    return this.companyBankRepo.save(bank);
  }
}