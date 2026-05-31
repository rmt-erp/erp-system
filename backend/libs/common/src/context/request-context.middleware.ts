import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { RequestContextService } from './request-context.service';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly context: RequestContextService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    this.context.run(() => {
      const user = (req as any).user;

      if (user) {
        this.context.set('userId',   user.id   ?? user.sub  ?? null);
        this.context.set('userName', user.name ?? user.email ?? null);
        this.context.set('role',     user.role ?? null);
      }

      this.context.set('ip',        req.ip ?? req.socket?.remoteAddress ?? null);
      this.context.set('userAgent', req.headers['user-agent'] ?? null);

      next();
    });
  }
}

