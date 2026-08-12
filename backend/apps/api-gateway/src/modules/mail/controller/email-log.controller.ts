import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { EmailLogService } from '../services/email-log.service';
import { EmailLogQueryDto } from '../dto/email-log-query.dto';

@Controller('email-logs')
export class EmailLogController {
  constructor(private readonly service: EmailLogService) {}

  @Get()
  findAll(@Query() query: EmailLogQueryDto) {
    return this.service.findAll(query);
  }

  @Get('stats')
  stats() {
    return this.service.stats();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }
}