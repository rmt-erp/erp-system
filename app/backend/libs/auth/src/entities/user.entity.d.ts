import { UserRole } from './user-role.entity';
export declare class User {
    id: string;
    email: string;
    passwordHash: string;
    firstName: string;
    lastName: string;
    phone: string;
    avatarUrl: string;
    isActive: boolean;
    isEmailVerified: boolean;
    emailVerificationToken: string | null;
    passwordResetToken: string | null;
    passwordResetExpiry: Date | null;
    lastLoginAt: Date;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
    userRoles: UserRole[];
    get fullName(): string;
}
//# sourceMappingURL=user.entity.d.ts.map