export declare const PERMISSIONS_KEY = "permissions";
export declare const OWNER_CHECK_KEY = "ownerCheck";
export declare const RequirePermission: (...permissions: string[]) => import("@nestjs/common").CustomDecorator<string>;
export declare const OwnerOnly: (resolveResourceId: (req: any) => string) => import("@nestjs/common").CustomDecorator<string>;
