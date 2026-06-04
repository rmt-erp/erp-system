import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { User } from './user.entity';
import { Role } from './role.entity';

@Entity({ name: 'user_roles', schema: 'auth_schema' })
export class UserRole {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'user_id', type: 'uuid' })
    userId: string;

    @Column({ name: 'role_id', type: 'uuid' })
    roleId: string;

    @CreateDateColumn({ name: 'assigned_at', type: 'timestamptz' })
    assignedAt: Date;

    @Column({ name: 'assigned_by', type: 'uuid', nullable: true })
    assignedBy: string;

    @ManyToOne(() => User,(user: any) => user.userRoles)
    @JoinColumn({ name: 'user_id' })
    user: User;

    @ManyToOne(() => Role,(role: any) => role.userRoles)
    @JoinColumn({ name: 'role_id' })
    role: Role;
}
