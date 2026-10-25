import { Controller, Get, Post, Body, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { PaymentsService } from '../services/payments.service';
import type { FinanceActor } from '../../finance/finance.types';

@ApiTags('Bookings - Payments')
@ApiBearerAuth()
@Controller('bookings/payments')
export class PaymentsController {
    constructor(private readonly paymentsService: PaymentsService) { }

    @Get()
    @RequirePermission('payments.view')
    @ApiOperation({ summary: 'Get all payments, optionally filtered by bookingId' })
    findAll(@Query('bookingId') bookingId?: string) {
        return this.paymentsService.findAll(bookingId);
    }

    @Get(':id')
    @RequirePermission('payments.view')
    @ApiOperation({ summary: 'Get payment by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.paymentsService.findOne(id);
    }

    @Post()
    @RequirePermission('payments.collect')
    @ApiOperation({ summary: 'Create a new payment' })
    create(@Body() dto: any, @CurrentUser() user: FinanceActor | null) {
        return this.paymentsService.create(dto, user);
    }
}