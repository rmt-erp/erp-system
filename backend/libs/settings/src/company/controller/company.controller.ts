import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { CompanyService } from "../services/company.service";
import {
  CreateCompanyDto,
  UpdateCompanyDto,
  CreateCompanyBankDto,
  UpdateCompanyBankDto,
} from "../dto/company.dto";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "@app/common";

@ApiTags("company")
@ApiBearerAuth()
@Controller("companies")
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  // ── Company CRUD ────────────────────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: "Get all companies" })
  @RequirePermission(PERMISSIONS.SETTINGS.VIEW)
  getCompanies() {
    return this.companyService.getCompanies();
  }

  @Get(":id")
  @ApiOperation({ summary: "Get company by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.VIEW)
  getCompany(@Param("id") id: string) {
    return this.companyService.getCompanyById(id);
  }

  @Post()
  @ApiOperation({ summary: "Create a company" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  createCompany(@Body() dto: CreateCompanyDto) {
    return this.companyService.createCompany(dto);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update a company" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  updateCompany(@Param("id") id: string, @Body() dto: UpdateCompanyDto) {
    return this.companyService.updateCompany(id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete a company" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  deleteCompany(@Param("id") id: string) {
    return this.companyService.deleteCompany(id);
  }

  // ── Company Bank Accounts ───────────────────────────────────────────────────

  @Get(":id/banks")
  @ApiOperation({ summary: "Get bank accounts for a company" })
  @RequirePermission(PERMISSIONS.SETTINGS.VIEW)
  getBankAccounts(@Param("id") id: string) {
    return this.companyService.getBankAccounts(id);
  }

  @Post(":id/banks")
  @ApiOperation({ summary: "Add bank account to a company" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  createBankAccount(
    @Param("id") id: string,
    @Body() dto: CreateCompanyBankDto,
  ) {
    return this.companyService.createBankAccount({ ...dto, companyId: id });
  }

  @Patch(":id/banks/:bankId")
  @ApiOperation({ summary: "Update a bank account" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  updateBankAccount(
    @Param("id") id: string,
    @Param("bankId") bankId: string,
    @Body() dto: UpdateCompanyBankDto,
  ) {
    return this.companyService.updateBankAccount(id, bankId, dto);
  }

  @Delete(":id/banks/:bankId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete a bank account" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  deleteBankAccount(
    @Param("id") id: string,
    @Param("bankId") bankId: string,
  ) {
    return this.companyService.deleteBankAccount(id, bankId);
  }

  @Patch(":id/banks/:bankId/default")
  @ApiOperation({ summary: "Set a bank account as default" })
  @RequirePermission(PERMISSIONS.SETTINGS.COMPANY.MANAGE)
  setDefaultBankAccount(
    @Param("id") id: string,
    @Param("bankId") bankId: string,
  ) {
    return this.companyService.setDefaultBankAccount(id, bankId);
  }
}