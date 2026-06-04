import { Controller, Get, Post, Body, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PaymentsService } from '../services/payments.service';

@ApiTags('Bookings - Payments')
@ApiBearerAuth()
@Controller('bookings/payments')
export class PaymentsController {
    constructor(private readonly paymentsService: PaymentsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all payments' })
    findAll() {
        return this.paymentsService.findAll();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get payment by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.paymentsService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new payment' })
    create(@Body() dto: any) {
        return this.paymentsService.create(dto);
    }
}
