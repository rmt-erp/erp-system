import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RequestContextService } from '@app/common';
declare const JwtAuthGuard_base: import("@nestjs/passport").Type<import("@nestjs/passport").IAuthGuard>;
export declare class JwtAuthGuard extends JwtAuthGuard_base {
    private reflector;
    private readonly contextService;
    constructor(reflector: Reflector, contextService: RequestContextService);
    canActivate(context: ExecutionContext): boolean | Promise<boolean> | import("rxjs").Observable<boolean>;
    handleRequest<TUser = any>(err: any, user: TUser, _info: any, context: ExecutionContext): TUser;
}
export {};
//# sourceMappingURL=jwt-auth.guard.d.ts.map