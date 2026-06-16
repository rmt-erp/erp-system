import { User } from './user.entity';
export declare class UserSession {
    id: string;
    userId: string;
    refreshTokenHash: string;
    deviceInfo: any;
    ipAddress: string;
    expiresAt: Date;
    createdAt: Date;
    revokedAt: Date;
    user: User;
}
//# sourceMappingURL=user-session.entity.d.ts.map