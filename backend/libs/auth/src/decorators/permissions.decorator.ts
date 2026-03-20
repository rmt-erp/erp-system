// auth/decorators/permissions.decorator.ts
import { SetMetadata } from '@nestjs/common';
import { PermissionKey } from 'libs/shared/permissions';

export const PERMISSIONS_KEY = 'permissions';
export const OWNER_CHECK_KEY = 'ownerCheck';

/**
 * Require one or more permissions (ANY match grants access).
 *
 * @example
 * @RequirePermission('settings.view')
 * @RequirePermission('settings.view', 'settings.manage')
 */
export const RequirePermission = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/**
 * Mark an endpoint as owner-only — the PermissionsGuard will call the
 * provided factory to resolve the resource owner id and compare it against
 * the current user id.
 *
 * @example
 * @OwnerOnly((req) => req.params.id)
 */
export const OwnerOnly = (resolveResourceId: (req: any) => string) =>
  SetMetadata(OWNER_CHECK_KEY, resolveResourceId);