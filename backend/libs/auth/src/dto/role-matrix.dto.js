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
exports.BulkMatrixUpdateDto = exports.RoleMatrixEntryDto = exports.UpdateRoleMatrixDto = exports.ModuleAccessDto = exports.AccessLevel = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const swagger_1 = require("@nestjs/swagger");
var AccessLevel;
(function (AccessLevel) {
    AccessLevel["NONE"] = "none";
    AccessLevel["READ"] = "read";
    AccessLevel["OWN"] = "own";
    AccessLevel["ENTER"] = "enter";
    AccessLevel["FULL"] = "full";
})(AccessLevel || (exports.AccessLevel = AccessLevel = {}));
class ModuleAccessDto {
}
exports.ModuleAccessDto = ModuleAccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'M1' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ModuleAccessDto.prototype, "module", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: AccessLevel }),
    (0, class_validator_1.IsEnum)(AccessLevel),
    __metadata("design:type", String)
], ModuleAccessDto.prototype, "level", void 0);
class UpdateRoleMatrixDto {
}
exports.UpdateRoleMatrixDto = UpdateRoleMatrixDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [ModuleAccessDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ModuleAccessDto),
    __metadata("design:type", Array)
], UpdateRoleMatrixDto.prototype, "moduleAccess", void 0);
class RoleMatrixEntryDto {
}
exports.RoleMatrixEntryDto = RoleMatrixEntryDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], RoleMatrixEntryDto.prototype, "roleId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [ModuleAccessDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ModuleAccessDto),
    __metadata("design:type", Array)
], RoleMatrixEntryDto.prototype, "moduleAccess", void 0);
class BulkMatrixUpdateDto {
}
exports.BulkMatrixUpdateDto = BulkMatrixUpdateDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        type: [RoleMatrixEntryDto],
        description: 'Array of role + module access pairs',
        example: [
            {
                roleId: 'uuid-role-1',
                moduleAccess: [
                    { module: 'M1', level: 'full' },
                    { module: 'M2', level: 'read' },
                ],
            },
        ],
    }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => RoleMatrixEntryDto),
    __metadata("design:type", Array)
], BulkMatrixUpdateDto.prototype, "roles", void 0);
//# sourceMappingURL=role-matrix.dto.js.map