"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OwnerOnly = exports.RequirePermission = exports.OWNER_CHECK_KEY = exports.PERMISSIONS_KEY = void 0;
const common_1 = require("@nestjs/common");
exports.PERMISSIONS_KEY = 'permissions';
exports.OWNER_CHECK_KEY = 'ownerCheck';
const RequirePermission = (...permissions) => (0, common_1.SetMetadata)(exports.PERMISSIONS_KEY, permissions);
exports.RequirePermission = RequirePermission;
const OwnerOnly = (resolveResourceId) => (0, common_1.SetMetadata)(exports.OWNER_CHECK_KEY, resolveResourceId);
exports.OwnerOnly = OwnerOnly;
//# sourceMappingURL=permissions.decorator.js.map