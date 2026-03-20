import { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { RequestContextService } from "@app/settings/audit-log/request-context.service";
declare const JwtAuthGuard_base: import("@nestjs/passport").Type<import("@nestjs/passport").IAuthGuard>;
export declare class JwtAuthGuard extends JwtAuthGuard_base {
    private reflector;
    private readonly contextService;
    constructor(reflector: Reflector, contextService: RequestContextService);
    canActivate(context: ExecutionContext): boolean | Promise<boolean> | import("rxjs").Observable<boolean>;
    handleRequest(err: any, user: any, info: any, context: ExecutionContext): any;
}
export {};
