import { PermissionKey } from '@app/common';
export declare const PERMISSIONS_KEY = "permissions";
export declare const OWNER_CHECK_KEY = "ownerCheck";
export declare const RequirePermission: (...permissions: PermissionKey[]) => import("@nestjs/common").CustomDecorator<string>;
export declare const OwnerOnly: (resolveResourceId: (req: any) => string) => import("@nestjs/common").CustomDecorator<string>;
//# sourceMappingURL=permissions.decorator.d.ts.map