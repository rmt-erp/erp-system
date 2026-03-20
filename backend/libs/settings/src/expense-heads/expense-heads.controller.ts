import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ExpenseHeadService } from './expense-heads.service';
import { CreateExpenseHeadDto, UpdateExpenseHeadDto } from './dto/expense-heads.dto';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '@app/auth';
import { PERMISSIONS } from 'libs/shared/permissions';

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('expense-heads')
export class ExpenseHeadController {
  constructor(private readonly service: ExpenseHeadService) {}

  @Get()
  @ApiOperation({ summary: 'Get all expense heads' })
  @RequirePermission(PERMISSIONS.SETTINGS.EXPENSE_HEADS.VIEW)
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an expense head by ID' })
  @RequirePermission(PERMISSIONS.SETTINGS.EXPENSE_HEADS.VIEW)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create an expense head' })
  @RequirePermission(PERMISSIONS.SETTINGS.EXPENSE_HEADS.MANAGE)
  create(@Body() dto: CreateExpenseHeadDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an expense head by ID' })
  @RequirePermission(PERMISSIONS.SETTINGS.EXPENSE_HEADS.MANAGE)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseHeadDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an expense head by ID' })
  @RequirePermission(PERMISSIONS.SETTINGS.EXPENSE_HEADS.MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}