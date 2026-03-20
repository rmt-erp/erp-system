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
exports.ActivitySlot = void 0;
const typeorm_1 = require("typeorm");
let ActivitySlot = class ActivitySlot {
};
exports.ActivitySlot = ActivitySlot;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)('uuid'),
    __metadata("design:type", String)
], ActivitySlot.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'activity_id', type: 'uuid' }),
    __metadata("design:type", String)
], ActivitySlot.prototype, "activityId", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'date' }),
    __metadata("design:type", Date)
], ActivitySlot.prototype, "date", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'start_time', type: 'time' }),
    __metadata("design:type", String)
], ActivitySlot.prototype, "startTime", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'end_time', type: 'time', nullable: true }),
    __metadata("design:type", String)
], ActivitySlot.prototype, "endTime", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'max_capacity', default: 10 }),
    __metadata("design:type", Number)
], ActivitySlot.prototype, "maxCapacity", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'booked_count', default: 0 }),
    __metadata("design:type", Number)
], ActivitySlot.prototype, "bookedCount", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: 'created_at', type: 'timestamptz' }),
    __metadata("design:type", Date)
], ActivitySlot.prototype, "createdAt", void 0);
exports.ActivitySlot = ActivitySlot = __decorate([
    (0, typeorm_1.Entity)({ name: 'activity_slots', schema: 'inventory_schema' })
], ActivitySlot);
//# sourceMappingURL=activity-slot.entity.js.map