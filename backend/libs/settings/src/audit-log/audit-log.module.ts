import { Global, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuditLog } from "./audit-log.entity";
import { AuditLogService } from "./audit-log.service";
import { AuditLogSubscriber } from "./audit-log.subscriber";
import { AuditLogController } from "./audit-log.controller";

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLog]),
  ],
  controllers: [
    AuditLogController,
  ],
  providers: [
    AuditLogService,
    AuditLogSubscriber,
  ],
  exports: [
    AuditLogService,
    AuditLogSubscriber,
  ],
})
export class AuditLogModule {}
