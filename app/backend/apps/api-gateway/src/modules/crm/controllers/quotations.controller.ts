import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Param,
    Query,
    ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { QuotationsService } from '../services/quotations.service';
import { CreateQuotationDto, UpdateQuotationDto } from '../dto/quotation.dto';
import { CurrentUser } from '@app/auth';

@ApiTags('CRM - Quotations')
@ApiBearerAuth()
@Controller('crm/quotations')
export class QuotationsController {
    constructor(private readonly quotationsService: QuotationsService) { }

    @Post()
    @ApiOperation({ summary: 'Create a new quotation' })
    create(@Body() createQuotationDto: CreateQuotationDto, @CurrentUser('id') userId: string) {
        return this.quotationsService.create(createQuotationDto, userId);
    }

    @Get()
    @ApiOperation({ summary: 'Get all quotations with filters' })
    findAll(@Query() filterDto: any) {
        return this.quotationsService.findAll(filterDto);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get a quotation by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.quotationsService.findOne(id);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a quotation' })
    update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() updateQuotationDto: UpdateQuotationDto,
    ) {
        return this.quotationsService.update(id, updateQuotationDto);
    }

    @Patch(':id/status')
    @ApiOperation({ summary: 'Update quotation status' })
    updateStatus(
        @Param('id', ParseUUIDPipe) id: string,
        @Body('status') status: string,
    ) {
        return this.quotationsService.updateStatus(id, status as any);
    }

    @Post(':id/new-version')
    @ApiOperation({ summary: 'Create a new version of quotation' })
    createNewVersion(
        @Param('id', ParseUUIDPipe) id: string,
        @CurrentUser('id') userId: string,
    ) {
        return this.quotationsService.createNewVersion(id, userId);
    }

    @Post(':id/convert')
    @ApiOperation({ summary: 'Convert quotation to booking' })
    convertToBooking(
        @Param('id', ParseUUIDPipe) id: string,
        @Body('bookingId') bookingId: string,
    ) {
        return this.quotationsService.convertToBooking(id, bookingId);
    }
}
