import { Controller, Get, Post, Body, Patch, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ContractsService } from '../services/contracts.service';

@ApiTags('Vendors - Contracts')
@ApiBearerAuth()
@Controller('vendors/contracts')
export class ContractsController {
    constructor(private readonly contractsService: ContractsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all contracts' })
    findAll() {
        return this.contractsService.findAll();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get contract by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.contractsService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new contract' })
    create(@Body() createContractDto: any) {
        return this.contractsService.create(createContractDto);
    }
}
