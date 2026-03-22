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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditLogController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const audit_log_service_1 = require("./audit-log.service");
const audit_log_dto_1 = require("./audit-log.dto");
const permissions_decorator_1 = require("libs/auth/src/decorators/permissions.decorator");
const permissions_1 = require("libs/shared/permissions");
let AuditLogController = class AuditLogController {
    constructor(auditLogService) {
        this.auditLogService = auditLogService;
    }
    createLog(logData) {
        return this.auditLogService.createLog(logData);
    }
    getLogs(filters) {
        return this.auditLogService.getLogs(filters);
    }
    getStats() {
        return this.auditLogService.getStats();
    }
};
exports.AuditLogController = AuditLogController;
__decorate([
    (0, common_1.Post)(),
    (0, swagger_1.ApiOperation)({ summary: "Create an audit log entry" }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [audit_log_dto_1.CreateAuditLogDto]),
    __metadata("design:returntype", void 0)
], AuditLogController.prototype, "createLog", null);
__decorate([
    (0, common_1.Get)(),
    (0, swagger_1.ApiOperation)({ summary: "List audit logs with filters and pagination" }),
    (0, permissions_decorator_1.RequirePermission)(permissions_1.PERMISSIONS.SETTINGS.VIEW),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [audit_log_dto_1.GetAuditLogsDto]),
    __metadata("design:returntype", void 0)
], AuditLogController.prototype, "getLogs", null);
__decorate([
    (0, common_1.Get)("stats"),
    (0, swagger_1.ApiOperation)({
        summary: "Aggregate stats: totals by action/entity, last 24h count",
    }),
    (0, permissions_decorator_1.RequirePermission)(permissions_1.PERMISSIONS.SETTINGS.VIEW),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AuditLogController.prototype, "getStats", null);
exports.AuditLogController = AuditLogController = __decorate([
    (0, swagger_1.ApiTags)("Audit Logs"),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)("/audit-logs"),
    (0, common_1.UsePipes)(new common_1.ValidationPipe({ transform: true, whitelist: true })),
    __metadata("design:paramtypes", [audit_log_service_1.AuditLogService])
], AuditLogController);
//# sourceMappingURL=audit-log.controller.js.map