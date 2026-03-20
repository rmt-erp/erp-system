// controllers/financial-policy.controller.ts
import {
    Controller, Get, Put, Post, Patch, Delete,
    Body, Param, ParseUUIDPipe, HttpCode, HttpStatus,
    Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { FinancialPolicyService } from '../services/financial-policy.service';
import {
    UpdateFinancialPolicyDto, CreateCostCentreDto, UpdateCostCentreDto,
    CreateExpenseCategoryDto, UpdateExpenseCategoryDto,
} from '../dto/financial-policy.dto';
import { RequirePermission } from '../../../../auth/src/decorators/permissions.decorator';
import { PERMISSIONS } from 'libs/shared/permissions';

@ApiTags('Financial Policy')
@ApiBearerAuth()
@Controller('settings/financial-policy')
export class FinancialPolicyController {
    constructor(private readonly service: FinancialPolicyService) {}

    // ── Policy ───────────────────────────────────────────────────────────────

    @Get()
    @ApiOperation({ summary: 'Get financial policy' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.VIEW)
    getPolicy(@Query('fiscalYearId') fiscalYearId?: string) { 
        return this.service.getPolicy(fiscalYearId); 
    }

    @Put()
    @ApiOperation({ summary: 'Save all financial policy settings' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.MANAGE)
    updatePolicy(
        @Body() dto: UpdateFinancialPolicyDto,
        @Query('fiscalYearId') fiscalYearId?: string,
    ) {
        return this.service.updatePolicy(dto, fiscalYearId);
    }

    // ── Cost Centres ─────────────────────────────────────────────────────────

    @Get('cost-centres')
    @ApiOperation({ summary: 'Get all cost centres' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.VIEW)
    getCostCentres() { return this.service.getCostCentres(); }

    @Post('cost-centres')
    @ApiOperation({ summary: 'Create a cost centre' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.MANAGE)
    createCostCentre(@Body() dto: CreateCostCentreDto) {
        return this.service.createCostCentre(dto);
    }

    @Patch('cost-centres/:id')
    @ApiOperation({ summary: 'Update a cost centre by ID' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.MANAGE)
    updateCostCentre(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateCostCentreDto,
    ) { return this.service.updateCostCentre(id, dto); }

    @Delete('cost-centres/:id')
    @ApiOperation({ summary: 'Delete a cost centre by ID' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.MANAGE)
    @HttpCode(HttpStatus.NO_CONTENT)
    deleteCostCentre(@Param('id', ParseUUIDPipe) id: string) {
        return this.service.deleteCostCentre(id);
    }

    // ── Expense Categories ───────────────────────────────────────────────────

    @Get('expense-categories')
    @ApiOperation({ summary: 'Get all expense categories' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.VIEW)
    getExpenseCategories() { return this.service.getExpenseCategories(); }

    @Post('expense-categories')
    @ApiOperation({ summary: 'Create an expense category' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.MANAGE)
    createExpenseCategory(@Body() dto: CreateExpenseCategoryDto) {
        return this.service.createExpenseCategory(dto);
    }

    @Patch('expense-categories/:id')
    @ApiOperation({ summary: 'Update an expense category by ID' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.MANAGE)
    updateExpenseCategory(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateExpenseCategoryDto,
    ) { return this.service.updateExpenseCategory(id, dto); }

    @Delete('expense-categories/:id')
    @ApiOperation({ summary: 'Delete an expense category by ID' })
    @RequirePermission(PERMISSIONS.SETTINGS.FINANCIAL_POLICY.MANAGE)
    @HttpCode(HttpStatus.NO_CONTENT)
    deleteExpenseCategory(@Param('id', ParseUUIDPipe) id: string) {
        return this.service.deleteExpenseCategory(id);
    }
}