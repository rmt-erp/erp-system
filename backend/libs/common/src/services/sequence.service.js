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
var SequenceService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SequenceService = void 0;
exports.generateSequenceNumber = generateSequenceNumber;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
let SequenceService = SequenceService_1 = class SequenceService {
    constructor(dataSource) {
        this.dataSource = dataSource;
        this.logger = new common_1.Logger(SequenceService_1.name);
    }
    async getNextSequence(prefix) {
        const date = new Date();
        const yy = date.getFullYear().toString().slice(-2);
        const mm = (date.getMonth() + 1).toString().padStart(2, '0');
        const seqName = `seq_${prefix.toLowerCase()}_${yy}${mm}`;
        await this.dataSource.query(`CREATE SEQUENCE IF NOT EXISTS ${seqName} START 1 INCREMENT 1`);
        const result = await this.dataSource.query(`SELECT nextval('${seqName}') AS val`);
        const val = parseInt(result[0].val, 10);
        const padded = val.toString().padStart(5, '0');
        return `${prefix}${yy}${mm}${padded}`;
    }
};
exports.SequenceService = SequenceService;
exports.SequenceService = SequenceService = SequenceService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource])
], SequenceService);
const _fallbackSequences = {};
async function generateSequenceNumber(prefix) {
    const date = new Date();
    const yy = date.getFullYear().toString().slice(-2);
    const mm = (date.getMonth() + 1).toString().padStart(2, '0');
    const key = `${prefix}${yy}${mm}`;
    _fallbackSequences[key] = (_fallbackSequences[key] ?? 0) + 1;
    return `${key}${_fallbackSequences[key].toString().padStart(5, '0')}`;
}
//# sourceMappingURL=sequence.service.js.map