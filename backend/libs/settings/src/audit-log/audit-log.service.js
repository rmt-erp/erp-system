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
exports.AuditLogService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const audit_log_entity_1 = require("./audit-log.entity");
let AuditLogService = class AuditLogService {
    constructor(auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }
    async createLog(logData) {
        const log = this.auditLogRepository.create(logData);
        return this.auditLogRepository.save(log);
    }
    async getLogs(filters) {
        const { page = 1, limit = 20, dateFrom, dateTo, search, ...rest } = filters;
        const skip = (page - 1) * limit;
        const query = this.auditLogRepository
            .createQueryBuilder("audit_log")
            .orderBy("audit_log.createdAt", "DESC")
            .skip(skip)
            .take(limit);
        if (search) {
            const searchTerm = `%${search}%`;
            query.andWhere(`(audit_log.entityType ILIKE :searchTerm
        OR audit_log.userName ILIKE :searchTerm)`, { searchTerm });
        }
        if (rest.actionType && rest.actionType !== "all") {
            query.andWhere("audit_log.actionType = :actionType", {
                actionType: rest.actionType,
            });
        }
        if (rest.entityType) {
            query.andWhere("audit_log.entityType ILIKE :entityType", {
                entityType: `%${rest.entityType}%`,
            });
        }
        if (rest.role) {
            query.andWhere("audit_log.role = :role", { role: rest.role });
        }
        if (dateFrom) {
            query.andWhere("audit_log.createdAt >= :dateFrom", {
                dateFrom: new Date(dateFrom),
            });
        }
        if (dateTo) {
            const end = new Date(dateTo);
            end.setHours(23, 59, 59, 999);
            query.andWhere("audit_log.createdAt <= :dateTo", { dateTo: end });
        }
        const [data, total] = await query.getManyAndCount();
        return {
            data,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }
    async getById(id) {
        const log = await this.auditLogRepository.findOne({ where: { id } });
        if (!log)
            throw new Error(`Audit log ${id} not found`);
        return log;
    }
    async getStats() {
        const total = await this.auditLogRepository.count();
        const byActionRaw = await this.auditLogRepository
            .createQueryBuilder("a")
            .select("a.actionType", "action")
            .addSelect("COUNT(*)", "count")
            .groupBy("a.actionType")
            .getRawMany();
        const byEntityRaw = await this.auditLogRepository
            .createQueryBuilder("a")
            .select("a.entityType", "entity")
            .addSelect("COUNT(*)", "count")
            .groupBy("a.entityType")
            .getRawMany();
        const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const recentCount = await this.auditLogRepository
            .createQueryBuilder("a")
            .where("a.createdAt >= :since", { since: since24h })
            .getCount();
        return {
            total,
            byAction: Object.fromEntries(byActionRaw.map((r) => [r.action, Number(r.count)])),
            byEntity: Object.fromEntries(byEntityRaw.map((r) => [r.entity, Number(r.count)])),
            recentCount,
        };
    }
};
exports.AuditLogService = AuditLogService;
exports.AuditLogService = AuditLogService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(audit_log_entity_1.AuditLog)),
    __metadata("design:paramtypes", [typeorm_2.Repository])
], AuditLogService);
//# sourceMappingURL=audit-log.service.js.map