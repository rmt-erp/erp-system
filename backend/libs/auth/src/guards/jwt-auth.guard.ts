import { Injectable, ExecutionContext } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Reflector } from "@nestjs/core";
import { RequestContextService } from "@app/settings/audit-log/request-context.service";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";

@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  constructor(
    private reflector: Reflector,
    private readonly contextService: RequestContextService,
  ) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    return super.canActivate(context);
  }

  // ✅ THIS IS THE FIX
  handleRequest(err: any, user: any, info: any, context: ExecutionContext) {
    if (err || !user) {
      throw err || new Error("Unauthorized");
    }

    const request = context.switchToHttp().getRequest();

    // ✅ NOW user is GUARANTEED
    this.contextService.set("userId", user.id || user.sub);
    this.contextService.set(
      "userName",
      `${user.firstName ?? ""} ${user.lastName ?? ""}`,
    );

    this.contextService.set("role", user.roles[0]);

    this.contextService.set("ip", request.ip);
    this.contextService.set("userAgent", request.headers["user-agent"]);

    return user;
  }
}
