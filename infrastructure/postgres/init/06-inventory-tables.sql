-- ===========================================
-- Inventory Schema Tables
-- ===========================================

SET search_path TO inventory_schema;

-- Enums
CREATE TYPE hotel_category AS ENUM ('budget', 'standard', 'superior', 'deluxe', 'luxury', 'boutique');
CREATE TYPE vehicle_type AS ENUM ('sedan', 'suv', 'van', 'minibus', 'coach', 'luxury_car');
CREATE TYPE ownership_type AS ENUM ('owned', 'leased', 'vendor', 'on_demand');

-- Hotels master
CREATE TABLE IF NOT EXISTS hotels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hotel_code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    
    -- Location
    address TEXT,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100),
    country VARCHAR(100) NOT NULL,
    postal_code VARCHAR(20),
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    
    -- Classification
    star_rating INTEGER CHECK (star_rating >= 1 AND star_rating <= 5),
    category hotel_category DEFAULT 'standard',
    
    -- Contact
    phone VARCHAR(20),
    email VARCHAR(255),
    website VARCHAR(255),
    contact_person VARCHAR(200),
    
    -- Timing
    check_in_time TIME DEFAULT '14:00',
    check_out_time TIME DEFAULT '11:00',
    
    -- Features
    facilities TEXT[],
    amenities TEXT[],
    description TEXT,
    
    -- Vendor
    vendor_id UUID,
    
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Hotel rooms
CREATE TABLE IF NOT EXISTS hotel_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type VARCHAR(50) NOT NULL,
    room_category VARCHAR(50),
    max_occupancy INTEGER NOT NULL,
    bed_type VARCHAR(50),
    room_size_sqm INTEGER,
    amenities TEXT[],
    description TEXT,
    total_rooms INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Hotel inventory (date-wise availability)
CREATE TABLE IF NOT EXISTS hotel_inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES hotel_rooms(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    total_rooms INTEGER NOT NULL,
    contracted_rooms INTEGER DEFAULT 0,
    blocked_rooms INTEGER DEFAULT 0,
    available_rooms INTEGER NOT NULL,
    stop_sale BOOLEAN DEFAULT FALSE,
    release_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(hotel_id, room_type_id, date)
);

-- Hotel rates
CREATE TABLE IF NOT EXISTS hotel_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES hotel_rooms(id) ON DELETE CASCADE,
    season VARCHAR(20) DEFAULT 'regular',
    valid_from DATE NOT NULL,
    valid_till DATE NOT NULL,
    meal_plan VARCHAR(10) DEFAULT 'EP',
    single_rate DECIMAL(10, 2),
    double_rate DECIMAL(10, 2) NOT NULL,
    triple_rate DECIMAL(10, 2),
    extra_bed_rate DECIMAL(10, 2),
    child_rate DECIMAL(10, 2),
    currency VARCHAR(3) DEFAULT 'USD',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Hotel bookings
CREATE TABLE IF NOT EXISTS hotel_bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL,
    hotel_id UUID NOT NULL REFERENCES hotels(id),
    room_type_id UUID REFERENCES hotel_rooms(id),
    check_in_date DATE NOT NULL,
    check_out_date DATE NOT NULL,
    number_of_rooms INTEGER DEFAULT 1,
    room_numbers VARCHAR(100),
    confirmation_number VARCHAR(100),
    meal_plan VARCHAR(10),
    special_requests TEXT,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vehicles master
CREATE TABLE IF NOT EXISTS vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_code VARCHAR(20) NOT NULL UNIQUE,
    vehicle_type vehicle_type NOT NULL,
    make VARCHAR(100),
    model VARCHAR(100),
    year INTEGER,
    registration_number VARCHAR(50) NOT NULL,
    seating_capacity INTEGER NOT NULL,
    
    -- Ownership
    ownership_type ownership_type DEFAULT 'owned',
    vendor_id UUID,
    
    -- Documents
    insurance_expiry DATE,
    permit_expiry DATE,
    fitness_expiry DATE,
    
    -- Features
    features TEXT[],
    is_ac BOOLEAN DEFAULT TRUE,
    
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vehicle allocation
CREATE TABLE IF NOT EXISTS vehicle_allocation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id UUID NOT NULL REFERENCES vehicles(id),
    booking_id UUID NOT NULL,
    driver_id UUID,
    from_date DATE NOT NULL,
    to_date DATE NOT NULL,
    start_location VARCHAR(255),
    end_location VARCHAR(255),
    estimated_km INTEGER,
    actual_km INTEGER,
    status VARCHAR(20) DEFAULT 'allocated',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Drivers
CREATE TABLE IF NOT EXISTS drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    driver_code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(200) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    alternate_phone VARCHAR(20),
    email VARCHAR(255),
    address TEXT,
    
    -- License
    license_number VARCHAR(50) NOT NULL,
    license_type VARCHAR(20),
    license_expiry DATE,
    
    -- Documents
    photo_url TEXT,
    id_proof_url TEXT,
    
    -- Association
    vendor_id UUID,
    
    -- Performance
    rating DECIMAL(2, 1) DEFAULT 0,
    total_trips INTEGER DEFAULT 0,
    
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Guides master
CREATE TABLE IF NOT EXISTS guides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    guide_code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(200) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(255),
    address TEXT,
    
    -- Professional details
    languages VARCHAR(100)[],
    specializations VARCHAR(100)[],
    destinations VARCHAR(100)[],
    
    -- License
    license_number VARCHAR(50),
    license_expiry DATE,
    certifications TEXT[],
    
    -- Experience
    experience_years INTEGER DEFAULT 0,
    
    -- Documents
    photo_url TEXT,
    
    -- Association
    vendor_id UUID,
    
    -- Performance
    rating DECIMAL(2, 1) DEFAULT 0,
    total_tours INTEGER DEFAULT 0,
    
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Guide allocation
CREATE TABLE IF NOT EXISTS guide_allocation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    guide_id UUID NOT NULL REFERENCES guides(id),
    booking_id UUID NOT NULL,
    from_date DATE NOT NULL,
    to_date DATE NOT NULL,
    destination VARCHAR(100),
    daily_rate DECIMAL(10, 2),
    total_amount DECIMAL(10, 2),
    status VARCHAR(20) DEFAULT 'allocated',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Activities master
CREATE TABLE IF NOT EXISTS activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    activity_code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    activity_type VARCHAR(50) NOT NULL,
    
    -- Location
    location VARCHAR(255),
    city VARCHAR(100),
    country VARCHAR(100),
    
    -- Details
    description TEXT,
    duration_hours DECIMAL(4, 2),
    operating_hours VARCHAR(100),
    
    -- Restrictions
    min_age INTEGER,
    max_age INTEGER,
    fitness_level VARCHAR(20),
    restrictions TEXT,
    
    -- Vendor
    vendor_id UUID,
    
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Activity slots
CREATE TABLE IF NOT EXISTS activity_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    activity_id UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    time_slot TIME,
    capacity INTEGER NOT NULL,
    booked_count INTEGER DEFAULT 0,
    available_count INTEGER NOT NULL,
    status VARCHAR(20) DEFAULT 'available',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Activity pricing
CREATE TABLE IF NOT EXISTS activity_pricing (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    activity_id UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
    season VARCHAR(20) DEFAULT 'regular',
    valid_from DATE NOT NULL,
    valid_till DATE NOT NULL,
    adult_price DECIMAL(10, 2) NOT NULL,
    child_price DECIMAL(10, 2),
    group_min_size INTEGER,
    group_discount_percent DECIMAL(5, 2),
    currency VARCHAR(3) DEFAULT 'USD',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Activity bookings
CREATE TABLE IF NOT EXISTS activity_bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL,
    activity_id UUID NOT NULL REFERENCES activities(id),
    activity_date DATE NOT NULL,
    time_slot TIME,
    number_of_pax INTEGER NOT NULL,
    voucher_number VARCHAR(50),
    confirmation_status VARCHAR(20) DEFAULT 'pending',
    attendance_status VARCHAR(20),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Equipment master
CREATE TABLE IF NOT EXISTS equipment (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(50) NOT NULL,
    description TEXT,
    quantity_owned INTEGER DEFAULT 0,
    quantity_available INTEGER DEFAULT 0,
    unit_cost DECIMAL(10, 2),
    purchase_date DATE,
    condition VARCHAR(20) DEFAULT 'good',
    last_maintenance_date DATE,
    next_maintenance_date DATE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Equipment allocation
CREATE TABLE IF NOT EXISTS equipment_allocation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_id UUID NOT NULL REFERENCES equipment(id),
    booking_id UUID NOT NULL,
    quantity_issued INTEGER NOT NULL,
    issue_date DATE NOT NULL,
    expected_return_date DATE,
    actual_return_date DATE,
    quantity_returned INTEGER,
    damage_notes TEXT,
    damage_charges DECIMAL(10, 2),
    status VARCHAR(20) DEFAULT 'issued',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_hotels_city ON hotels(city);
CREATE INDEX idx_hotels_country ON hotels(country);
CREATE INDEX idx_hotel_inventory_date ON hotel_inventory(date);
CREATE INDEX idx_hotel_rates_dates ON hotel_rates(valid_from, valid_till);

CREATE INDEX idx_vehicles_type ON vehicles(vehicle_type);
CREATE INDEX idx_vehicle_allocation_dates ON vehicle_allocation(from_date, to_date);

CREATE INDEX idx_guides_languages ON guides USING GIN(languages);
CREATE INDEX idx_guides_destinations ON guides USING GIN(destinations);
CREATE INDEX idx_guide_allocation_dates ON guide_allocation(from_date, to_date);

CREATE INDEX idx_activities_type ON activities(activity_type);
CREATE INDEX idx_activity_slots_date ON activity_slots(date);
