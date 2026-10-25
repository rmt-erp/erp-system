import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { JournalService } from '../services/journal.service';
import {
  CreateJournalEntryDto,
  JournalQueryDto,
  ReverseJournalEntryDto,
  UpdateJournalEntryDto,
} from '../dto/journal.dto';
import type { FinanceActor } from '../finance.types';

@ApiTags('Finance - Journal')
@ApiBearerAuth()
@Controller('finance/journal-entries')
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  @Get()
  @RequirePermission('finance.journal.view')
  @ApiOperation({ summary: 'List journal entries' })
  list(@Query() q: JournalQueryDto) {
    return this.journal.list(q);
  }

  @Get(':id')
  @RequirePermission('finance.journal.view')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.journal.findOne(id);
  }

  @Post()
  @RequirePermission('finance.journal.create')
  @ApiOperation({ summary: 'Create a manual journal entry as a draft (post it via POST :id/post)' })
  create(@Body() dto: CreateJournalEntryDto, @CurrentUser() user: FinanceActor | null) {
    return this.journal.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('finance.journal.create')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateJournalEntryDto) {
    return this.journal.update(id, dto);
  }

  @Delete(':id')
  @RequirePermission('finance.journal.create')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.journal.remove(id);
  }

  @Post(':id/post')
  @RequirePermission('finance.journal.post')
  @ApiOperation({ summary: 'Post a draft entry to the ledger' })
  post(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: FinanceActor | null) {
    return this.journal.post(id, user);
  }

  @Post(':id/reverse')
  @RequirePermission('finance.journal.post')
  @ApiOperation({ summary: 'Reverse a posted entry with a mirror-image entry' })
  reverse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseJournalEntryDto,
    @CurrentUser() user: FinanceActor | null,
  ) {
    return this.journal.reverse(id, dto, user);
  }
}
