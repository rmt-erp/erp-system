-- ===========================================
-- Booking Schema Tables
-- ===========================================

SET search_path TO booking_schema;

-- Enums
CREATE TYPE booking_status AS ENUM ('tentative', 'confirmed', 'partially_paid', 'fully_paid', 'in_progress', 'completed', 'cancelled', 'no_show');
CREATE TYPE booking_source AS ENUM ('direct', 'website', 'agent', 'quotation', 'corporate');
CREATE TYPE payment_status AS ENUM ('pending', 'partial', 'paid', 'refunded', 'failed');
CREATE TYPE payment_method AS ENUM ('cash', 'card', 'bank_transfer', 'online', 'cheque', 'credit_note');

-- Bookings master
CREATE TABLE IF NOT EXISTS bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_number VARCHAR(20) NOT NULL UNIQUE,
    
    -- References
    customer_id UUID NOT NULL,
    package_id UUID NOT NULL,
    variant_id UUID,
    quotation_id UUID,
    
    -- Travel dates
    departure_date DATE NOT NULL,
    return_date DATE NOT NULL,
    
    -- Travelers count
    adults_count INTEGER NOT NULL DEFAULT 1,
    children_count INTEGER DEFAULT 0,
    infants_count INTEGER DEFAULT 0,
    
    -- Pricing
    base_amount DECIMAL(12, 2) NOT NULL,
    addons_amount DECIMAL(12, 2) DEFAULT 0,
    discount_amount DECIMAL(12, 2) DEFAULT 0,
    tax_amount DECIMAL(12, 2) DEFAULT 0,
    total_amount DECIMAL(12, 2) NOT NULL,
    paid_amount DECIMAL(12, 2) DEFAULT 0,
    balance_amount DECIMAL(12, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    
    -- Status
    status booking_status DEFAULT 'tentative',
    payment_status payment_status DEFAULT 'pending',
    source booking_source DEFAULT 'direct',
    
    -- Agent (if applicable)
    agent_id UUID,
    agent_commission DECIMAL(10, 2),
    
    -- Special requirements
    special_requests TEXT,
    internal_notes TEXT,
    
    -- Confirmation
    confirmed_at TIMESTAMP WITH TIME ZONE,
    confirmed_by UUID,
    
    -- Cancellation
    cancelled_at TIMESTAMP WITH TIME ZONE,
    cancelled_by UUID,
    cancellation_reason TEXT,
    
    -- Completion
    completed_at TIMESTAMP WITH TIME ZONE,
    
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking passengers
CREATE TABLE IF NOT EXISTS booking_passengers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    
    passenger_type VARCHAR(10) NOT NULL,
    title VARCHAR(10),
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    date_of_birth DATE,
    age INTEGER,
    gender VARCHAR(10),
    nationality VARCHAR(50),
    
    -- Passport
    passport_number VARCHAR(50),
    passport_issue_date DATE,
    passport_expiry_date DATE,
    passport_issue_country VARCHAR(50),
    
    -- Contact
    phone VARCHAR(20),
    email VARCHAR(255),
    
    -- Preferences
    meal_preference VARCHAR(50),
    special_requirements TEXT,
    
    is_lead_passenger BOOLEAN DEFAULT FALSE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking rooms
CREATE TABLE IF NOT EXISTS booking_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    room_type VARCHAR(50) NOT NULL,
    occupancy VARCHAR(20) NOT NULL,
    adults_count INTEGER DEFAULT 2,
    children_count INTEGER DEFAULT 0,
    infant_count INTEGER DEFAULT 0,
    room_number VARCHAR(20),
    special_requests TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking pricing breakdown
CREATE TABLE IF NOT EXISTS booking_pricing (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    item_type VARCHAR(50) NOT NULL,
    description TEXT,
    quantity INTEGER DEFAULT 1,
    unit_price DECIMAL(10, 2) NOT NULL,
    total_price DECIMAL(10, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking payments
CREATE TABLE IF NOT EXISTS booking_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    payment_date DATE NOT NULL,
    amount DECIMAL(12, 2) NOT NULL,
    payment_method payment_method NOT NULL,
    transaction_id VARCHAR(100),
    reference_number VARCHAR(100),
    receipt_number VARCHAR(50),
    notes TEXT,
    status VARCHAR(20) DEFAULT 'completed',
    processed_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Payment schedules
CREATE TABLE IF NOT EXISTS payment_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    installment_number INTEGER NOT NULL,
    due_date DATE NOT NULL,
    amount DECIMAL(12, 2) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    paid_amount DECIMAL(12, 2) DEFAULT 0,
    paid_at TIMESTAMP WITH TIME ZONE,
    reminder_sent_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking modifications
CREATE TABLE IF NOT EXISTS booking_modifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    modification_type VARCHAR(50) NOT NULL,
    old_value TEXT,
    new_value TEXT,
    modification_charge DECIMAL(10, 2) DEFAULT 0,
    reason TEXT,
    modified_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking cancellations
CREATE TABLE IF NOT EXISTS booking_cancellations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id),
    cancellation_type VARCHAR(20) NOT NULL,
    cancelled_passengers UUID[],
    cancellation_date DATE NOT NULL,
    reason TEXT,
    cancellation_charge DECIMAL(10, 2) DEFAULT 0,
    refund_amount DECIMAL(10, 2) DEFAULT 0,
    refund_status VARCHAR(20) DEFAULT 'pending',
    refunded_at TIMESTAMP WITH TIME ZONE,
    approved_by UUID,
    cancelled_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking allocations (resources assigned)
CREATE TABLE IF NOT EXISTS booking_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    resource_type VARCHAR(50) NOT NULL,
    resource_id UUID NOT NULL,
    allocation_date DATE,
    confirmation_number VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking documents
CREATE TABLE IF NOT EXISTS booking_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL,
    document_name VARCHAR(255),
    file_path TEXT NOT NULL,
    generated_at TIMESTAMP WITH TIME ZONE,
    valid_till DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Credit notes
CREATE TABLE IF NOT EXISTS credit_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credit_note_number VARCHAR(20) NOT NULL UNIQUE,
    customer_id UUID NOT NULL,
    source_booking_id UUID REFERENCES bookings(id),
    amount DECIMAL(12, 2) NOT NULL,
    balance DECIMAL(12, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    reason TEXT,
    issue_date DATE NOT NULL,
    expiry_date DATE,
    status VARCHAR(20) DEFAULT 'active',
    used_in_booking_id UUID REFERENCES bookings(id),
    used_at TIMESTAMP WITH TIME ZONE,
    issued_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Waitlist
CREATE TABLE IF NOT EXISTS waitlist (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL,
    departure_date DATE NOT NULL,
    customer_id UUID NOT NULL,
    adults_count INTEGER DEFAULT 1,
    children_count INTEGER DEFAULT 0,
    priority INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'waiting',
    expiry_date DATE,
    converted_to_booking_id UUID,
    converted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking reviews
CREATE TABLE IF NOT EXISTS booking_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id),
    customer_id UUID NOT NULL,
    overall_rating INTEGER NOT NULL CHECK (overall_rating >= 1 AND overall_rating <= 5),
    service_rating INTEGER CHECK (service_rating >= 1 AND service_rating <= 5),
    guide_rating INTEGER CHECK (guide_rating >= 1 AND guide_rating <= 5),
    hotel_rating INTEGER CHECK (hotel_rating >= 1 AND hotel_rating <= 5),
    transport_rating INTEGER CHECK (transport_rating >= 1 AND transport_rating <= 5),
    value_rating INTEGER CHECK (value_rating >= 1 AND value_rating <= 5),
    comments TEXT,
    would_recommend BOOLEAN,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Group bookings
CREATE TABLE IF NOT EXISTS group_bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_booking_number VARCHAR(20) NOT NULL UNIQUE,
    group_name VARCHAR(255),
    coordinator_name VARCHAR(200),
    coordinator_phone VARCHAR(20),
    coordinator_email VARCHAR(255),
    total_pax INTEGER DEFAULT 0,
    linked_booking_ids UUID[],
    notes TEXT,
    status VARCHAR(20) DEFAULT 'active',
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_bookings_customer_id ON bookings(customer_id);
CREATE INDEX idx_bookings_package_id ON bookings(package_id);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_departure_date ON bookings(departure_date);
CREATE INDEX idx_bookings_created_at ON bookings(created_at);

CREATE INDEX idx_booking_passengers_booking_id ON booking_passengers(booking_id);
CREATE INDEX idx_booking_payments_booking_id ON booking_payments(booking_id);
CREATE INDEX idx_payment_schedules_due_date ON payment_schedules(due_date);

CREATE INDEX idx_credit_notes_customer_id ON credit_notes(customer_id);
CREATE INDEX idx_credit_notes_status ON credit_notes(status);

CREATE INDEX idx_waitlist_package_departure ON waitlist(package_id, departure_date);
