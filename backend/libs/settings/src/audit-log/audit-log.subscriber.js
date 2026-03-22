"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var AuditLogSubscriber_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditLogSubscriber = void 0;
const typeorm_1 = require("typeorm");
const audit_log_service_1 = require("./audit-log.service");
const request_context_service_1 = require("./request-context.service");
const audit_log_entity_1 = require("./audit-log.entity");
const common_1 = require("@nestjs/common");
let AuditLogSubscriber = AuditLogSubscriber_1 = class AuditLogSubscriber {
    constructor(dataSource, auditService, context) {
        this.dataSource = dataSource;
        this.auditService = auditService;
        this.context = context;
        this.logger = new common_1.Logger(AuditLogSubscriber_1.name);
        this.SKIP_TABLES = new Set(['audit_log', 'user_sessions']);
        this.SKIP_SCHEMAS = new Set(['auth_schema']);
        this.dataSource.subscribers.push(this);
    }
    listenTo() {
        return Object;
    }
    shouldSkip(event) {
        const schema = event.metadata.schema;
        const table = event.metadata.tableName;
        if (this.SKIP_TABLES.has(table))
            return true;
        if (schema && this.SKIP_SCHEMAS.has(schema))
            return true;
        return false;
    }
    getContext() {
        return {
            userId: this.context.get('userId'),
            role: this.context.get('role'),
            userName: this.context.get('userName'),
            metadata: {
                ip: this.context.get('ip'),
                userAgent: this.context.get('userAgent'),
            },
        };
    }
    async afterInsert(event) {
        if (this.shouldSkip(event))
            return;
        try {
            await this.auditService.createLog({
                actionType: audit_log_entity_1.AuditActionType.CREATE,
                entityType: event.metadata.name,
                entityId: event.entity?.id,
                afterState: event.entity,
                ...this.getContext(),
            });
        }
        catch (err) {
            this.logger.error('Failed to write audit log on insert', err);
        }
    }
    async afterUpdate(event) {
        if (this.shouldSkip(event))
            return;
        try {
            await this.auditService.createLog({
                actionType: audit_log_entity_1.AuditActionType.UPDATE,
                entityType: event.metadata.name,
                entityId: event.entity?.id,
                beforeState: event.databaseEntity,
                afterState: event.entity,
                ...this.getContext(),
            });
        }
        catch (err) {
            this.logger.error('Failed to write audit log on update', err);
        }
    }
    async afterRemove(event) {
        if (this.shouldSkip(event))
            return;
        try {
            await this.auditService.createLog({
                actionType: audit_log_entity_1.AuditActionType.DELETE,
                entityType: event.metadata.name,
                entityId: event.databaseEntity?.id,
                beforeState: event.databaseEntity,
                ...this.getContext(),
            });
        }
        catch (err) {
            this.logger.error('Failed to write audit log on delete', err);
        }
    }
};
exports.AuditLogSubscriber = AuditLogSubscriber;
exports.AuditLogSubscriber = AuditLogSubscriber = AuditLogSubscriber_1 = __decorate([
    (0, common_1.Injectable)(),
    (0, typeorm_1.EventSubscriber)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService])
], AuditLogSubscriber);
//# sourceMappingURL=audit-log.subscriber.js.map