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
exports.HotelInventory = void 0;
const typeorm_1 = require("typeorm");
let HotelInventory = class HotelInventory {
};
exports.HotelInventory = HotelInventory;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)('uuid'),
    __metadata("design:type", String)
], HotelInventory.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'room_id', type: 'uuid' }),
    __metadata("design:type", String)
], HotelInventory.prototype, "roomId", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'date' }),
    __metadata("design:type", Date)
], HotelInventory.prototype, "date", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'available_count', default: 0 }),
    __metadata("design:type", Number)
], HotelInventory.prototype, "availableCount", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'booked_count', default: 0 }),
    __metadata("design:type", Number)
], HotelInventory.prototype, "bookedCount", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: 'created_at', type: 'timestamptz' }),
    __metadata("design:type", Date)
], HotelInventory.prototype, "createdAt", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)({ name: 'updated_at', type: 'timestamptz' }),
    __metadata("design:type", Date)
], HotelInventory.prototype, "updatedAt", void 0);
exports.HotelInventory = HotelInventory = __decorate([
    (0, typeorm_1.Entity)({ name: 'hotel_inventory', schema: 'inventory_schema' })
], HotelInventory);
//# sourceMappingURL=hotel-inventory.entity.js.map