import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';
export const OWNER_CHECK_KEY = 'ownerCheck';

/**
 * Require one or more permissions (ANY match grants access).
 *
 * @example
 * @RequirePermission('sales.leads.view')
 * @RequirePermission('sales.leads.view', 'bookings.view')
 */
export const RequirePermission = (...permissions: string[]) =>
    SetMetadata(PERMISSIONS_KEY, permissions);

/**
 * Mark an endpoint as owner-only — the PermissionsGuard will call the
 * provided factory to resolve the resource owner id and compare it against
 * the current user id.
 *
 * Pair with `sales.leads.edit_own` / `sales.quotes.edit_own` style
 * permissions so Sales Agents can only touch their own records.
 *
 * @example
 * @OwnerOnly((req) => req.params.id)   // resource id, guard fetches owner
 */
export const OwnerOnly = (resolveResourceId: (req: any) => string) =>
    SetMetadata(OWNER_CHECK_KEY, resolveResourceId);