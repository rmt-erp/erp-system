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
exports.UpsertPassengerThresholdDto = exports.UpdateSeasonDto = exports.CreateSeasonDto = exports.UpdateWorldAreaCodeDto = exports.CreateWorldAreaCodeDto = exports.UpdateDestinationCodeDto = exports.CreateDestinationCodeDto = exports.UpdateMealPlanDto = exports.CreateMealPlanDto = exports.ReorderItemsDto = exports.UpdateNamedItemDto = exports.CreateNamedItemDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const swagger_1 = require("@nestjs/swagger");
const toNum = ({ value }) => Number(value);
class CreateNamedItemDto {
}
exports.CreateNamedItemDto = CreateNamedItemDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], CreateNamedItemDto.prototype, "name", void 0);
class UpdateNamedItemDto {
}
exports.UpdateNamedItemDto = UpdateNamedItemDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], UpdateNamedItemDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateNamedItemDto.prototype, "isActive", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(toNum),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateNamedItemDto.prototype, "sortOrder", void 0);
class ReorderItemsDto {
}
exports.ReorderItemsDto = ReorderItemsDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [String], description: 'Ordered array of item UUIDs' }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], ReorderItemsDto.prototype, "ids", void 0);
class CreateMealPlanDto {
}
exports.CreateMealPlanDto = CreateMealPlanDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'BB' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 10),
    (0, class_validator_1.Matches)(/^[A-Z0-9]+$/, { message: 'Code must be uppercase alphanumeric' }),
    __metadata("design:type", String)
], CreateMealPlanDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Bed & Breakfast' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], CreateMealPlanDto.prototype, "name", void 0);
class UpdateMealPlanDto {
}
exports.UpdateMealPlanDto = UpdateMealPlanDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], UpdateMealPlanDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateMealPlanDto.prototype, "isActive", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(toNum),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateMealPlanDto.prototype, "sortOrder", void 0);
class CreateDestinationCodeDto {
}
exports.CreateDestinationCodeDto = CreateDestinationCodeDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'KTM' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 10),
    (0, class_validator_1.Matches)(/^[A-Z0-9]+$/, { message: 'Code must be uppercase' }),
    __metadata("design:type", String)
], CreateDestinationCodeDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Kathmandu' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], CreateDestinationCodeDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'airport' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['airport', 'city']),
    __metadata("design:type", String)
], CreateDestinationCodeDto.prototype, "type", void 0);
class UpdateDestinationCodeDto {
}
exports.UpdateDestinationCodeDto = UpdateDestinationCodeDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], UpdateDestinationCodeDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['airport', 'city']),
    __metadata("design:type", String)
], UpdateDestinationCodeDto.prototype, "type", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateDestinationCodeDto.prototype, "isActive", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(toNum),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateDestinationCodeDto.prototype, "sortOrder", void 0);
class CreateWorldAreaCodeDto {
}
exports.CreateWorldAreaCodeDto = CreateWorldAreaCodeDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'INT' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 10),
    (0, class_validator_1.Matches)(/^[A-Z0-9]+$/),
    __metadata("design:type", String)
], CreateWorldAreaCodeDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'International' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], CreateWorldAreaCodeDto.prototype, "name", void 0);
class UpdateWorldAreaCodeDto {
}
exports.UpdateWorldAreaCodeDto = UpdateWorldAreaCodeDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], UpdateWorldAreaCodeDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateWorldAreaCodeDto.prototype, "isActive", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(toNum),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateWorldAreaCodeDto.prototype, "sortOrder", void 0);
class CreateSeasonDto {
}
exports.CreateSeasonDto = CreateSeasonDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Peak Season' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], CreateSeasonDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'Ashwin–Mangsir' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateSeasonDto.prototype, "months", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1.25 }),
    (0, class_transformer_1.Transform)(toNum),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.1),
    (0, class_validator_1.Max)(10),
    __metadata("design:type", Number)
], CreateSeasonDto.prototype, "rateMultiplier", void 0);
class UpdateSeasonDto {
}
exports.UpdateSeasonDto = UpdateSeasonDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], UpdateSeasonDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateSeasonDto.prototype, "months", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(toNum),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.1),
    (0, class_validator_1.Max)(10),
    __metadata("design:type", Number)
], UpdateSeasonDto.prototype, "rateMultiplier", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateSeasonDto.prototype, "isActive", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(toNum),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateSeasonDto.prototype, "sortOrder", void 0);
class UpsertPassengerThresholdDto {
}
exports.UpsertPassengerThresholdDto = UpsertPassengerThresholdDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'FIT' }),
    (0, class_validator_1.IsIn)(['FIT', 'GIT']),
    __metadata("design:type", String)
], UpsertPassengerThresholdDto.prototype, "category", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1 }),
    (0, class_transformer_1.Transform)(toNum),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], UpsertPassengerThresholdDto.prototype, "minPax", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 5 }),
    (0, class_transformer_1.Transform)(({ value }) => (value === null || value === '' ? undefined : Number(value))),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], UpsertPassengerThresholdDto.prototype, "maxPax", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => (value === null ? undefined : value)),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(0, 255),
    __metadata("design:type", String)
], UpsertPassengerThresholdDto.prototype, "description", void 0);
//# sourceMappingURL=inventory.dto.js.map