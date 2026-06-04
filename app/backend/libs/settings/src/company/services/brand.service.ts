import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Inject,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Brand } from "../entities/brand.entity";
import { CreateBrandDto, UpdateBrandDto } from "../dto/brand.dto";
import { Company } from "../entities/company.entity";
import { FiscalYear } from "../../fiscalYear/entities/fiscal-year.entity";

@Injectable()
export class BrandService {
  constructor(
    @InjectRepository(Brand)
    private readonly brandRepo: Repository<Brand>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(FiscalYear)
    private readonly fiscalYearRepo: Repository<FiscalYear>,
  ) {}

  private async requireSingleCompany(): Promise<Company> {
    const companies = await this.companyRepo.find({
      order: { createdAt: "ASC" },
    });

    if (companies.length === 0) {
      throw new BadRequestException(
        "Create the company first before managing brands.",
      );
    }

    if (companies.length > 1) {
      throw new ConflictException(
        "Invalid setup: multiple companies found. Only one company is supported.",
      );
    }

    return companies[0];
  }

  private async requireFiscalYearForMutations(): Promise<void> {
    const fyCount = await this.fiscalYearRepo.count();
    if (fyCount === 0) {
      throw new BadRequestException(
        "Create at least one fiscal year before modifying brands.",
      );
    }
  }

  // Get all brands with relations
  async getBrands(): Promise<Brand[]> {
    const company = await this.requireSingleCompany();

    return this.brandRepo.find({
      where: { companyId: company.id },
      relations: [
        "company",
        "banks",
        "brandTerms",
        "emailSignature",
        "voucherSetting",
      ],
    });
  }

  // Get single brand by ID
  async getBrandById(id: string): Promise<Brand> {
    const company = await this.requireSingleCompany();

    const brand = await this.brandRepo.findOne({
      where: { id },
      relations: [
        "company",
        "banks",
        "brandTerms",
        "emailSignature",
        "voucherSetting",
      ],
    });
    if (!brand) throw new NotFoundException("Brand not found");
    if (brand.companyId !== company.id) {
      throw new NotFoundException("Brand not found");
    }
    return brand;
  }

  // Create brand with auto-generated unique invoice prefix
  async createBrand(dto: CreateBrandDto): Promise<Brand> {
    await this.requireFiscalYearForMutations();
    const company = await this.requireSingleCompany();

    if (dto.companyId !== company.id) {
      throw new BadRequestException(
        "Brand must belong to the configured company.",
      );
    }

    // Ensure unique brand nameprefix
    const existingName = await this.brandRepo.findOne({
      where: { name: dto.name },
    });
    if (existingName) throw new ConflictException("Brand name already exists");

    // Generate unique invoice prefix
    const prefix = await this.generateUniquePrefix(dto.name);

    const { letterheadUrl, ...restDto } = dto;

    const brand = this.brandRepo.create({
      ...restDto,
      letterHeadUrl: letterheadUrl,
      invoicePrefix: prefix,
    });

    const newBrand = await this.brandRepo.save(brand);

    return newBrand;
  }

  // Update brand
  async updateBrand(id: string, dto: UpdateBrandDto): Promise<Brand> {
    await this.requireFiscalYearForMutations();
    const company = await this.requireSingleCompany();

    const brand = await this.brandRepo.findOne({ where: { id } });
    if (!brand) throw new NotFoundException("Brand not found");

    if (brand.companyId !== company.id) {
      throw new ConflictException(
        "Brand does not belong to the configured company.",
      );
    }

    if (dto.companyId && dto.companyId !== company.id) {
      throw new BadRequestException(
        "Brand company cannot be changed to another company.",
      );
    }

    if (dto.name && dto.name !== brand.name) {
      const existingName = await this.brandRepo.findOne({
        where: { name: dto.name },
      });
      if (existingName)
        throw new ConflictException("Brand name already exists");
    }

    const { letterheadUrl, ...restDto } = dto;

    Object.assign(brand, restDto);
    if (typeof letterheadUrl !== "undefined") {
      brand.letterHeadUrl = letterheadUrl;
    }

    return this.brandRepo.save(brand);
  }

  // Delete brand
  async deleteBrand(id: string): Promise<void> {
    await this.requireFiscalYearForMutations();
    const company = await this.requireSingleCompany();

    const brand = await this.brandRepo.findOne({ where: { id } });
    if (!brand) throw new NotFoundException("Brand not found");
    if (brand.companyId !== company.id) {
      throw new ConflictException(
        "Brand does not belong to the configured company.",
      );
    }
    await this.brandRepo.remove(brand);
  }

  // Activate/Deactivate brand
  async setBrandActiveStatus(id: string, isActive: boolean): Promise<Brand> {
    await this.requireFiscalYearForMutations();
    const company = await this.requireSingleCompany();

    const brand = await this.brandRepo.findOne({ where: { id } });
    if (!brand) throw new NotFoundException("Brand not found");
    if (brand.companyId !== company.id) {
      throw new ConflictException(
        "Brand does not belong to the configured company.",
      );
    }

    brand.isActive = isActive;
    return this.brandRepo.save(brand);
  }

  // ------------------------
  // Auto-generate unique invoice prefix
  // ------------------------
  private async generateUniquePrefix(name: string): Promise<string> {
    // Take first letters of each word
    let prefix = name
      .split(" ")
      .map((w) => w[0].toUpperCase())
      .join("");

    let suffix = 1;

    // Ensure uniqueness
    while (await this.brandRepo.findOne({ where: { invoicePrefix: prefix } })) {
      prefix = prefix + suffix++;
    }

    return prefix;
  }
}
