import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/** The kind of supplier this status line is tracking. */
export enum SupplierType {
    HOTEL = 'hotel',
    TRANSPORT = 'transport',
    GUIDE = 'guide',
    FLIGHT = 'flight',
}

export enum SupplierBookingStatusValue {
    PENDING = 'pending',
    /** Transport only: booked, vehicle details still to come (picked in the Itinerary table's Status cell). */
    BOOKED = 'booked',
    /** Guide only: planned, not yet confirmed (picked in the Itinerary table's Status cell). */
    PLANNED = 'planned',
    CONFIRMED = 'confirmed',
    CANCELLED = 'cancelled',
}

/**
 * One line of the "who's confirmed" board for a booking — one row per
 * supplier (hotel/transport/guide/flight) that needs its own confirmation
 * from the office, independent of the overall booking status.
 *
 * Rows are seeded automatically from the booking's itinerarySnapshot (see
 * BookingSupplierStatusService#autoSeed) so the office doesn't have to
 * re-type vendor names already captured on the itinerary, but can be added
 * to / edited freely afterwards (e.g. a supplier not on the itinerary).
 */
@Entity({ name: 'booking_supplier_statuses', schema: 'booking_schema' })
export class BookingSupplierStatus {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ name: 'supplier_type', type: 'enum', enum: SupplierType })
    supplierType: SupplierType;

    @Column({ name: 'supplier_name' })
    supplierName: string;

    /** Vendor id this row was seeded from, if any (lets us dedupe re-seeds). */
    @Column({ name: 'vendor_id', type: 'uuid', nullable: true })
    vendorId: string | null;

    /** Which itinerary day this line relates to (null = trip-wide, e.g. a flight). */
    @Column({ name: 'day_number', type: 'int', nullable: true })
    dayNumber: number | null;

    @Column({ type: 'date', nullable: true })
    date: Date | null;

    @Column({
        type: 'enum',
        enum: SupplierBookingStatusValue,
        default: SupplierBookingStatusValue.PENDING,
    })
    status: SupplierBookingStatusValue;

    @Column({
        name: 'confirmation_number',
        type: 'varchar',
        nullable: true,
    })
    confirmationNumber?: string;

    @Column({ type: 'text', nullable: true })
    notes: string | null;

    /** Flights — ticketing time limit date (YYYY-MM-DD). */
    @Column({ name: 'ttl_date', type: 'date', nullable: true })
    ttlDate: string | null;

    /**
     * Transport — one entry per booked vehicle (vehicle number + road captain),
     * in the same order as the vehicle slots shown on the booking itinerary.
     */
    @Column({ name: 'vehicle_assignments', type: 'jsonb', nullable: true })
    vehicleAssignments:
        | { vehicleNumber: string; roadCaptainId: string | null; roadCaptainName: string | null; vehicleTypeId?: string | null; vehicleTypeName?: string | null; tourOfficerId?: string | null; tourOfficerName?: string | null; flightTime?: string | null; vendorId?: string | null; vendorName?: string | null; serviceId?: string | null; serviceName?: string | null }[]
        | null;

    /**
     * Transport — the pick-up time ("HH:mm", 24-hour) the office set for THIS booking's line on the Itinerary table.
     * null = nothing set here: the table then shows the transport service's own pick-up time (Service.pickupTime).
     * Only this booking is affected — the service itself is never changed.
     */
    @Column({ name: 'pickup_time', type: 'varchar', length: 5, nullable: true })
    pickupTime: string | null;

    /** Transport — the service the pick-up time above was set for, so it is ignored if the line's service is later swapped. */
    @Column({ name: 'pickup_time_service_id', type: 'varchar', length: 64, nullable: true })
    pickupTimeServiceId: string | null;

    @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
    confirmedAt: Date | null;

    @Column({ name: 'updated_by', type: 'uuid', nullable: true })
    updatedBy: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}