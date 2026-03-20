// audit-log.subscriber.ts

import {
  EventSubscriber,
  EntitySubscriberInterface,
  InsertEvent,
  UpdateEvent,
  RemoveEvent,
  DataSource,
} from "typeorm";
import { AuditLogService } from "./audit-log.service";
import { RequestContextService } from "./request-context.service";
import { AuditActionType } from "./audit-log.entity";
import { Injectable } from "@nestjs/common";

@Injectable()
@EventSubscriber()
export class AuditLogSubscriber implements EntitySubscriberInterface {
  constructor(
    private dataSource: DataSource,
    private readonly auditService: AuditLogService,
    private readonly context: RequestContextService,
  ) {
    this.dataSource.subscribers.push(this);
  }

  // Listen to all entities
  listenTo(): Function | string {
    return Object;
  }

  // Helper: skip tables you don't want to audit
  private shouldSkip(
    event: InsertEvent<any> | UpdateEvent<any> | RemoveEvent<any>,
  ): boolean {
    const schema = event.metadata.schema;
    const table = event.metadata.tableName;

    // Debug (IMPORTANT - do this once)
    console.log("SCHEMA:", schema, "TABLE:", table);

    // ✅ Skip audit log table
    if (table === "audit_log") return true;

    // ✅ Skip auth schema (safe check)
    if (schema && schema === "auth_schema") return true;

    return false;
  }

  // After INSERT
  async afterInsert(event: InsertEvent<any>) {
    if (this.shouldSkip(event)) return;
    console.log(event.metadata.tableName);

    await this.auditService.createLog({
      actionType: AuditActionType.CREATE,
      entityType: event.metadata.name,
      entityId: event.entity?.id,
      afterState: event.entity,
      userId: this.context.get("userId"),
      role: this.context.get("role"),
      userName: this.context.get("userName"),
      metadata: {
        ip: this.context.get("ip"),
        userAgent: this.context.get("userAgent"),
      },
    });
  }

  // After UPDATE
  async afterUpdate(event: UpdateEvent<any>) {
    if (this.shouldSkip(event)) return;

    await this.auditService.createLog({
      actionType: AuditActionType.UPDATE,
      entityType: event.metadata.name,
      entityId: event.entity?.id,
      role: this.context.get("role"),
      beforeState: event.databaseEntity,
      afterState: event.entity,
      userId: this.context.get("userId"),
      userName: this.context.get("userName"),
      metadata: {
        ip: this.context.get("ip"),
        userAgent: this.context.get("userAgent"),
      },
    });
  }

  // After DELETE
  async afterRemove(event: RemoveEvent<any>) {
    if (this.shouldSkip(event)) return;

    await this.auditService.createLog({
      actionType: AuditActionType.DELETE,
      entityType: event.metadata.name,
      entityId: event.databaseEntity?.id,
      role: this.context.get("role"),
      beforeState: event.databaseEntity,
      userId: this.context.get("userId"),
      userName: this.context.get("userName"),
      metadata: {
        ip: this.context.get("ip"),
        userAgent: this.context.get("userAgent"),
      },
    });
  }
}
