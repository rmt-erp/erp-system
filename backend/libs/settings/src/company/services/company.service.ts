import { Injectable, NotFoundException, ConflictException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Company } from "../entities/company.entity";
import { UpdateCompanyDto } from "../dto/company.dto";
import { CreateCompanyDto } from "../dto/company.dto";

@Injectable()
export class CompanyService {
  constructor(
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
  ) {}

  async getCompany(): Promise<Company> {
    const company = await this.companyRepo.findOne({
      where: {},
      order: { createdAt: "ASC" },
    });

    if (!company) {
      throw new NotFoundException("Company not configured");
    }

    return company;
  }

  async createCompany(dto: CreateCompanyDto): Promise<Company> {
    const existing = await this.companyRepo.findOne({ 
      where: {},
      order: { createdAt: "ASC" }
    });

    if (existing) {
      throw new ConflictException("A company already exists. System allows only one company.");
    }

    const company = this.companyRepo.create(dto);
    return this.companyRepo.save(company);
  }

  async updateCompany(dto: UpdateCompanyDto): Promise<Company> {
    const company = await this.companyRepo.findOne({ 
      where: {},
      order: { createdAt: "ASC" }
    });

    if (!company) {
      throw new NotFoundException("Company not found");
    }

    Object.assign(company, dto);

    return this.companyRepo.save(company);
  }
}
