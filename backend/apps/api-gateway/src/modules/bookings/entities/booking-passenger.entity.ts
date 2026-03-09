import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'booking_passengers', schema: 'booking_schema' })
export class BookingPassenger {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ name: 'first_name' })
    firstName: string;

    @Column({ name: 'last_name' })
    lastName: string;

    @Column({ name: 'passenger_type', default: 'adult' })
    passengerType: string;

    @Column({ name: 'date_of_birth', type: 'date', nullable: true })
    dateOfBirth: Date;

    @Column({ nullable: true })
    nationality: string;

    @Column({ name: 'passport_number', nullable: true })
    passportNumber: string;

    @Column({ name: 'passport_expiry', type: 'date', nullable: true })
    passportExpiry: Date;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
