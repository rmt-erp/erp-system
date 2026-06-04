import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { RequestContextService } from '@app/common';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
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

  handleRequest<TUser = any>(
    err: any,
    user: TUser,
    _info: any,
    context: ExecutionContext,
  ): TUser {
    // ✅ Throw UnauthorizedException (401) — not bare Error (500)
    if (err || !user) {
      throw err || new UnauthorizedException('Invalid or missing access token');
    }

    const request = context.switchToHttp().getRequest();
    const typedUser = user as any;

    // Populate request context for audit logging
    this.contextService.set('userId', typedUser.id ?? typedUser.sub);
    this.contextService.set(
      'userName',
      `${typedUser.firstName ?? ''} ${typedUser.lastName ?? ''}`.trim(),
    );
    this.contextService.set('role', typedUser.roles?.[0] ?? '');
    this.contextService.set('ip', request.ip);
    this.contextService.set('userAgent', request.headers['user-agent'] ?? '');

    return user;
  }
}
