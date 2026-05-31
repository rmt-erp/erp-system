import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CustomersService } from '../services/customers.service';
import {
  CreateCustomerDto,
  UpdateCustomerDto,
  CustomerFilterDto,
  CreateFamilyMemberDto,
} from '../dto/customer.dto';
import { CurrentUser } from '@app/auth';

@ApiTags('CRM - Customers')
@ApiBearerAuth()
@Controller('crm/customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new customer' })
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() createCustomerDto: CreateCustomerDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.customersService.create(createCustomerDto, userId);
  }

  @Get()
  @ApiOperation({ summary: 'Get all customers with filters' })
  findAll(@Query() filterDto: CustomerFilterDto) {
    return this.customersService.findAll(filterDto);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get customer statistics' })
  getStats() {
    return this.customersService.getCustomerStats();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a customer by ID' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a customer' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateCustomerDto: UpdateCustomerDto,
  ) {
    return this.customersService.update(id, updateCustomerDto);
  }

  @Post(':id/family-members')
  @ApiOperation({ summary: 'Add a family member to customer' })
  @HttpCode(HttpStatus.CREATED)
  addFamilyMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() memberData: CreateFamilyMemberDto, // ✅ Typed, no more `any`
  ) {
    return this.customersService.addFamilyMember(id, memberData);
  }

  @Patch(':id/loyalty')
  @ApiOperation({ summary: 'Update customer loyalty points' })
  updateLoyalty(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('points') points: number,
  ) {
    return this.customersService.updateLoyaltyPoints(id, points);
  }

  @Patch(':id/segment')
  @ApiOperation({ summary: 'Update customer segment' })
  updateSegment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('segment') segment: string,
  ) {
    return this.customersService.updateSegment(id, segment as any);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a customer' })
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.remove(id);
  }
}
