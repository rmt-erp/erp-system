import {
  EventSubscriber,
  EntitySubscriberInterface,
  InsertEvent,
  UpdateEvent,
  RemoveEvent,
  SoftRemoveEvent,
  DataSource,
} from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { AuditActionType, AuditLog } from './audit-log.entity';
import { Injectable, Logger } from '@nestjs/common';

import { RequestContextService } from '@app/common';

type AuditEvent =
  | InsertEvent<any>
  | UpdateEvent<any>
  | RemoveEvent<any>
  | SoftRemoveEvent<any>;

@Injectable()
@EventSubscriber()
export class AuditLogSubscriber implements EntitySubscriberInterface {
  private readonly logger = new Logger(AuditLogSubscriber.name);

  private readonly SKIP_TABLES = new Set([
    'audit_log',
    'user_sessions',
    'vendor_change_log',
    // Auth/RBAC tables — these live in auth_schema and must never appear in the audit log
    'users',
    'roles',
    'permissions',
    'user_roles',
    'role_permissions',
  ]);

  // No schemas are skipped wholesale — we skip by table name above so that
  // business entities that happen to live in auth_schema (vendors, itineraries,
  // services) are still captured.
  private readonly SKIP_SCHEMAS = new Set<string>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditLogService,
    private readonly context: RequestContextService,
  ) {
    const alreadyRegistered = this.dataSource.subscribers.some(
      (s) => s instanceof AuditLogSubscriber,
    );
    if (!alreadyRegistered) {
      this.dataSource.subscribers.push(this);
    }
  }

  listenTo() {
    return Object;
  }

  private shouldSkip(event: AuditEvent): boolean {
    const schema = event.metadata?.schema;
    const table  = event.metadata?.tableName;
    if (table && this.SKIP_TABLES.has(table)) return true;
    if (schema && this.SKIP_SCHEMAS.has(schema)) return true;
    return false;
  }

  private nullToUndefined<T>(value: T | null | undefined): T | undefined {
    return value ?? undefined;
  }

  private getContext() {
    return {
      userId:   this.nullToUndefined(this.context.get('userId')   as string | null),
      role:     this.nullToUndefined(this.context.get('role')     as string | null),
      userName: this.nullToUndefined(this.context.get('userName') as string | null),
      metadata: {
        ip:        this.nullToUndefined(this.context.get('ip')        as string | null),
        userAgent: this.nullToUndefined(this.context.get('userAgent') as string | null),
      },
    };
  }

  async afterInsert(event: InsertEvent<any>) {
    if (this.shouldSkip(event)) return;
    if (event.metadata.target === AuditLog) return;
    try {
      const entityId   = this.nullToUndefined(event.entity?.id ?? event.entityId ?? null);
      const afterState = this.nullToUndefined(event.entity ?? null);
      await this.auditService.createLog({
        actionType: AuditActionType.CREATE,
        entityType: event.metadata.name,
        entityId:   entityId !== undefined ? String(entityId) : undefined,
        afterState,
        ...this.getContext(),
      });
    } catch (err) {
      this.logger.error(
        `Failed to write audit log on INSERT [${event.metadata.name}]`,
        err,
      );
    }
  }

  async afterUpdate(event: UpdateEvent<any>) {
    if (this.shouldSkip(event)) return;
    if (event.metadata.target === AuditLog) return;

    const afterState  = event.entity         ?? undefined;
    const beforeState = event.databaseEntity ?? undefined;
    if (!afterState && !beforeState) return;

    try {
      const entityId = this.nullToUndefined(
        event.entity?.id ?? event.databaseEntity?.id ?? null,
      );
      await this.auditService.createLog({
        actionType:  AuditActionType.UPDATE,
        entityType:  event.metadata.name,
        entityId:    entityId !== undefined ? String(entityId) : undefined,
        beforeState,
        afterState,
        ...this.getContext(),
      });
    } catch (err) {
      this.logger.error(
        `Failed to write audit log on UPDATE [${event.metadata.name}]`,
        err,
      );
    }
  }

  async afterRemove(event: RemoveEvent<any>) {
    if (this.shouldSkip(event)) return;
    if (event.metadata.target === AuditLog) return;
    try {
      const entityId    = this.nullToUndefined(event.databaseEntity?.id ?? null);
      const beforeState = this.nullToUndefined(event.databaseEntity ?? null);
      await this.auditService.createLog({
        actionType:  AuditActionType.DELETE,
        entityType:  event.metadata.name,
        entityId:    entityId !== undefined ? String(entityId) : undefined,
        beforeState,
        ...this.getContext(),
      });
    } catch (err) {
      this.logger.error(
        `Failed to write audit log on hard DELETE [${event.metadata.name}]`,
        err,
      );
    }
  }

  async afterSoftRemove(event: SoftRemoveEvent<any>) {
    if (this.shouldSkip(event)) return;
    if (event.metadata.target === AuditLog) return;
    try {
      const entityId = this.nullToUndefined(
        event.databaseEntity?.id ?? event.entity?.id ?? null,
      );
      const beforeState = this.nullToUndefined(
        event.databaseEntity ?? event.entity ?? null,
      );
      await this.auditService.createLog({
        actionType:  AuditActionType.DELETE,
        entityType:  event.metadata.name,
        entityId:    entityId !== undefined ? String(entityId) : undefined,
        beforeState,
        ...this.getContext(),
      });
    } catch (err) {
      this.logger.error(
        `Failed to write audit log on soft DELETE [${event.metadata.name}]`,
        err,
      );
    }
  }
}