import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

// Entities
import { AuditLog } from "./audit-log.entity";

// Services
import { AuditLogService } from "./audit-log.service";
import { RequestContextService } from "./request-context.service";

// Subscriber
import { AuditLogSubscriber} from "./audit-log.subscriber";

// Controller (optional)
import { AuditLogController } from "./audit-log.controller";

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLog]), // ✅ only modules here
  ],
  controllers: [
    AuditLogController, // optional
  ],
  providers: [
    AuditLogService, // ✅ services go here
    RequestContextService,
    AuditLogSubscriber, // ✅ subscriber goes here, not imports
  ],
  exports: [
    AuditLogService, // export service for other modules
    RequestContextService
  ],
})    
export class AuditLogModule {}
