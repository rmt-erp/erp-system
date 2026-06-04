import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { AuditLogService } from "./audit-log.service";
import { CreateAuditLogDto, GetAuditLogsDto } from "./audit-log.dto";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "@app/common";

@ApiTags("Audit Logs")
@ApiBearerAuth()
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
  @RequirePermission(PERMISSIONS.SETTINGS.VIEW)
  getLogs(@Query() filters: GetAuditLogsDto) {
    return this.auditLogService.getLogs(filters);
  }

  @Get("stats")
  @ApiOperation({
    summary: "Aggregate stats: totals by action/entity, last 24h count",
  })
  @RequirePermission(PERMISSIONS.SETTINGS.VIEW)
  getStats() {
    return this.auditLogService.getStats();
  }

  @Get(":id")
  @ApiOperation({ summary: "Fetch a single audit log entry by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.VIEW)
  getById(@Param("id") id: string) {
    return this.auditLogService.getById(id);
  }
}