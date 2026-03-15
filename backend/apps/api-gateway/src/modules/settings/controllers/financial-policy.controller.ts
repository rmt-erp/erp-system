// controllers/financial-policy.controller.ts
import {
    Controller, Get, Put, Post, Patch, Delete,
    Body, Param, ParseUUIDPipe, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { FinancialPolicyService } from '../services/financial-policy.service';
import {
    UpdateFinancialPolicyDto, CreateCostCentreDto, UpdateCostCentreDto,
    CreateExpenseCategoryDto, UpdateExpenseCategoryDto,
} from '../dto/financial-policy.dto';
import { RequirePermission } from '../../../../../../libs/auth/src/decorators/permissions.decorator';

@ApiTags('Financial Policy')
@ApiBearerAuth()
@Controller('api/v1/settings/financial-policy')
export class FinancialPolicyController {
    constructor(private readonly service: FinancialPolicyService) {}

    // ── Policy ───────────────────────────────────────────────────────────────

    @Get()
    @ApiOperation({ summary: 'Get financial policy' })
    // @RequirePermission('settings.view')
    getPolicy() { return this.service.getPolicy(); }

    @Put()
    @ApiOperation({ summary: 'Save all financial policy settings' })
    // @RequirePermission('settings.manage')
    updatePolicy(@Body() dto: UpdateFinancialPolicyDto) {
        return this.service.updatePolicy(dto);
    }

    // ── Cost Centres ─────────────────────────────────────────────────────────

    @Get('cost-centres')
    // @RequirePermission('settings.view')
    getCostCentres() { return this.service.getCostCentres(); }

    @Post('cost-centres')
    // @RequirePermission('settings.manage')
    createCostCentre(@Body() dto: CreateCostCentreDto) {
        return this.service.createCostCentre(dto);
    }

    @Patch('cost-centres/:id')
    // @RequirePermission('settings.manage')
    updateCostCentre(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateCostCentreDto,
    ) { return this.service.updateCostCentre(id, dto); }

    @Delete('cost-centres/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    // @RequirePermission('settings.manage')
    deleteCostCentre(@Param('id', ParseUUIDPipe) id: string) {
        return this.service.deleteCostCentre(id);
    }

    // ── Expense Categories ───────────────────────────────────────────────────

    @Get('expense-categories')
    // @RequirePermission('settings.view')
    getExpenseCategories() { return this.service.getExpenseCategories(); }

    @Post('expense-categories')
    // @RequirePermission('settings.manage')
    createExpenseCategory(@Body() dto: CreateExpenseCategoryDto) {
        return this.service.createExpenseCategory(dto);
    }

    @Patch('expense-categories/:id')
    // @RequirePermission('settings.manage')
    updateExpenseCategory(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateExpenseCategoryDto,
    ) { return this.service.updateExpenseCategory(id, dto); }

    @Delete('expense-categories/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    // @RequirePermission('settings.manage')
    deleteExpenseCategory(@Param('id', ParseUUIDPipe) id: string) {
        return this.service.deleteExpenseCategory(id);
    }
}