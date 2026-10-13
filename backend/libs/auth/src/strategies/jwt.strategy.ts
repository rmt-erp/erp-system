import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { JwtPayload } from '../services/auth.service';
import { UserRole } from '../entities/user-role.entity';
import { User } from '../entities/user.entity';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      // ✅ getOrThrow — fails fast if secret is missing
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    // Disabled (or deleted) accounts are locked out immediately. Without
    // this, disabling a user in Settings → Users would only block NEW
    // logins/refreshes — an access token they already hold would keep
    // working until it expired (JWT_EXPIRES_IN, 1 day by default). The
    // frontend's 401 handler then clears their session and sends them to
    // the login page. (findOne() skips soft-deleted rows, so a deleted
    // user is rejected here too.)
    const account = await this.userRepository.findOne({
      where: { id: payload.sub },
      select: ['id', 'isActive'],
    });
    if (!account || !account.isActive) {
      throw new UnauthorizedException('Account is disabled or no longer exists');
    }

    // The `roles` claim inside the token is a SNAPSHOT taken at login time
    // and stays valid for the whole token lifetime (JWT_EXPIRES_IN, 1 day by
    // default). Trusting it meant that assigning someone a new role — e.g.
    // giving a user Super Admin / Admin in Settings → Users — had NO effect
    // on the backend until that user happened to log out and back in:
    // PermissionsGuard's super_admin bypass, the itinerary ownership bypass
    // and the Verify & Lock / Unlock checks all kept seeing the OLD roles,
    // while the frontend (which re-fetches /auth/profile on every page load)
    // already showed the NEW ones — so the UI offered actions the API then
    // refused. The same applied in reverse: a revoked role kept working
    // until the token expired.
    //
    // The user's current roles are therefore read from the database on every
    // request (one small indexed query); the token is now only used to prove
    // WHO the caller is, never WHAT they are allowed to do.
    const userRoles = await this.userRoleRepository.find({
      where: { userId: payload.sub },
      relations: ['role'],
    });

    const roles = [
      ...new Set(
        userRoles
          .map((ur) => ur.role?.name)
          .filter((name): name is string => !!name),
      ),
    ];

    return {
      id: payload.sub,
      email: payload.email,
      roles,
      firstName: payload.firstName,
      lastName: payload.lastName,
    };
  }
}