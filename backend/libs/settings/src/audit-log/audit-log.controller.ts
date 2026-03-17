import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { AuditLogService } from "./audit-log.service";
import { CreateAuditLogDto, GetAuditLogsDto } from "./audit-log.dto";

@ApiTags("Audit Logs")
@Controller("/audit-logs")
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Post()
  @ApiOperation({ summary: "Create an audit log entry" })
  createLog(@Body() logData: CreateAuditLogDto) {
    return this.auditLogService.createLog(logData);
  }

  @Get()
  @ApiOperation({ summary: "List audit logs with filters and pagination" })
  getLogs(@Query() filters: GetAuditLogsDto) {
    return this.auditLogService.getLogs(filters);
  }

  @Get("stats")
  @ApiOperation({
    summary: "Aggregate stats: totals by action/entity, last 24h count",
  })
  getStats() {
    return this.auditLogService.getStats();
  }
}
