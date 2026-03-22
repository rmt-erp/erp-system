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
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditLog = exports.AuditActionType = void 0;
const typeorm_1 = require("typeorm");
var AuditActionType;
(function (AuditActionType) {
    AuditActionType["CREATE"] = "CREATE";
    AuditActionType["UPDATE"] = "UPDATE";
    AuditActionType["DELETE"] = "DELETE";
    AuditActionType["EXPORT"] = "EXPORT";
    AuditActionType["APPROVE"] = "APPROVE";
    AuditActionType["REJECT"] = "REJECT";
})(AuditActionType || (exports.AuditActionType = AuditActionType = {}));
let AuditLog = class AuditLog {
};
exports.AuditLog = AuditLog;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)("uuid"),
    __metadata("design:type", String)
], AuditLog.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "user_id", type: "uuid" }),
    __metadata("design:type", String)
], AuditLog.prototype, "userId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "user_name", nullable: true }),
    __metadata("design:type", String)
], AuditLog.prototype, "userName", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "role", nullable: true }),
    __metadata("design:type", String)
], AuditLog.prototype, "role", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "action_type",
        type: "enum",
        enum: AuditActionType,
    }),
    __metadata("design:type", String)
], AuditLog.prototype, "actionType", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "entity_type" }),
    __metadata("design:type", String)
], AuditLog.prototype, "entityType", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "entity_id", nullable: true }),
    __metadata("design:type", String)
], AuditLog.prototype, "entityId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "before_state", type: "jsonb", nullable: true }),
    __metadata("design:type", Object)
], AuditLog.prototype, "beforeState", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "after_state", type: "jsonb", nullable: true }),
    __metadata("design:type", Object)
], AuditLog.prototype, "afterState", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "metadata", type: "jsonb", nullable: true }),
    __metadata("design:type", Object)
], AuditLog.prototype, "metadata", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: "created_at", type: "timestamptz" }),
    __metadata("design:type", Date)
], AuditLog.prototype, "createdAt", void 0);
exports.AuditLog = AuditLog = __decorate([
    (0, typeorm_1.Entity)({ name: "audit_log", schema: "setting_schema" }),
    (0, typeorm_1.Index)(["userId"]),
    (0, typeorm_1.Index)(["entityType", "entityId"]),
    (0, typeorm_1.Index)(["actionType"]),
    (0, typeorm_1.Index)(["createdAt"])
], AuditLog);
//# sourceMappingURL=audit-log.entity.js.map