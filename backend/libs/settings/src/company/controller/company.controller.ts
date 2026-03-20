import { Controller, Get, Post, Body, Patch } from "@nestjs/common";
import { CompanyService } from "../services/company.service";
import { CreateCompanyDto, UpdateCompanyDto } from "../dto/company.dto";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "libs/shared/permissions";

@ApiTags("company")
@ApiBearerAuth()
@Controller("company")
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Get()
  @ApiOperation({ summary: "Get company" })
  @RequirePermission(PERMISSIONS.SETTINGS.VIEW)
  getCompany() {
    return this.companyService.getCompany();
  }

  @Post()
  @ApiOperation({ summary: "Create company" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  async createCompany(@Body() createCompanyDto: CreateCompanyDto) {
    return this.companyService.createCompany(createCompanyDto);
  }

  @Patch()
  @ApiOperation({ summary: "Update company" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  updateCompany(@Body() updateCompanyDto: UpdateCompanyDto) {
    return this.companyService.updateCompany(updateCompanyDto);
  }
}
