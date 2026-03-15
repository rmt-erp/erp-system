import { Controller, Get, Post, Body, Patch } from "@nestjs/common";
import { CompanyService } from "../services/company.service";
import { CreateCompanyDto, UpdateCompanyDto } from "../dto/company.dto";
import { ApiTags } from "@nestjs/swagger";

@ApiTags("company")
@Controller("company")
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Get()
  getCompany() {
    return this.companyService.getCompany();
  }

  @Post()
  async createCompany(@Body() createCompanyDto: CreateCompanyDto) {
    return this.companyService.createCompany(createCompanyDto);
  }

  @Patch()
  updateCompany(@Body() updateCompanyDto: UpdateCompanyDto) {
    return this.companyService.updateCompany(updateCompanyDto);
  }
}
