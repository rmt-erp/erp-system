import { Controller, Get, Post, Body, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RequirePermission } from '@app/auth';
import { PaymentsService } from '../services/payments.service';

@ApiTags('Bookings - Payments')
@ApiBearerAuth()
@Controller('bookings/payments')
export class PaymentsController {
    constructor(private readonly paymentsService: PaymentsService) { }

    @Get()
    @RequirePermission('payments.view')
    @ApiOperation({ summary: 'Get all payments' })
    findAll() {
        return this.paymentsService.findAll();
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
    create(@Body() dto: any) {
        return this.paymentsService.create(dto);
    }
}