-- ===========================================
-- Package Schema Tables
-- ===========================================

SET search_path TO package_schema;

-- Enums
CREATE TYPE package_status AS ENUM ('draft', 'pending_approval', 'active', 'inactive', 'archived');
CREATE TYPE package_category AS ENUM ('domestic', 'international', 'cruise', 'pilgrimage', 'adventure', 'honeymoon', 'family', 'corporate');
CREATE TYPE budget_type AS ENUM ('economy', 'standard', 'deluxe', 'luxury');
CREATE TYPE season_type AS ENUM ('peak', 'regular', 'off_peak');

-- Packages master
CREATE TABLE IF NOT EXISTS packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL UNIQUE,
    
    -- Classification
    category package_category NOT NULL,
    budget_type budget_type DEFAULT 'standard',
    theme VARCHAR(100),
    
    -- Destination
    destination_country VARCHAR(100) NOT NULL,
    destination_city VARCHAR(100),
    destinations TEXT[],
    
    -- Duration
    nights INTEGER NOT NULL,
    days INTEGER NOT NULL,
    
    -- Content
    short_description VARCHAR(500),
    full_description TEXT,
    highlights TEXT[],
    
    -- SEO
    meta_title VARCHAR(255),
    meta_description VARCHAR(500),
    keywords TEXT[],
    
    -- Status
    status package_status DEFAULT 'draft',
    is_featured BOOLEAN DEFAULT FALSE,
    is_best_seller BOOLEAN DEFAULT FALSE,
    
    -- Statistics
    total_views INTEGER DEFAULT 0,
    total_inquiries INTEGER DEFAULT 0,
    total_bookings INTEGER DEFAULT 0,
    average_rating DECIMAL(2, 1) DEFAULT 0,
    
    -- Approval
    submitted_for_approval_at TIMESTAMP WITH TIME ZONE,
    approved_by UUID,
    approved_at TIMESTAMP WITH TIME ZONE,
    published_at TIMESTAMP WITH TIME ZONE,
    
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package variants
CREATE TABLE IF NOT EXISTS package_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    base_price DECIMAL(12, 2) NOT NULL,
    is_default BOOLEAN DEFAULT FALSE,
    status VARCHAR(20) DEFAULT 'active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package itinerary
CREATE TABLE IF NOT EXISTS package_itinerary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    day_number INTEGER NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    meals_included VARCHAR(10),
    hotel_id UUID,
    overnight_city VARCHAR(100),
    notes TEXT,
    sequence INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(package_id, day_number)
);

-- Package activities
CREATE TABLE IF NOT EXISTS package_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    itinerary_id UUID NOT NULL REFERENCES package_itinerary(id) ON DELETE CASCADE,
    activity_name VARCHAR(255) NOT NULL,
    description TEXT,
    start_time TIME,
    end_time TIME,
    duration_minutes INTEGER,
    location VARCHAR(255),
    activity_type VARCHAR(50),
    is_optional BOOLEAN DEFAULT FALSE,
    addon_price DECIMAL(10, 2),
    sequence INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package pricing
CREATE TABLE IF NOT EXISTS package_pricing (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    variant_id UUID REFERENCES package_variants(id) ON DELETE CASCADE,
    season season_type DEFAULT 'regular',
    valid_from DATE NOT NULL,
    valid_till DATE NOT NULL,
    
    -- Prices per person
    adult_price DECIMAL(10, 2) NOT NULL,
    child_with_bed DECIMAL(10, 2),
    child_without_bed DECIMAL(10, 2),
    infant_price DECIMAL(10, 2) DEFAULT 0,
    single_supplement DECIMAL(10, 2) DEFAULT 0,
    
    -- Group discounts
    min_group_size INTEGER,
    group_discount_percent DECIMAL(5, 2),
    
    currency VARCHAR(3) DEFAULT 'USD',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package costs (for internal profit tracking)
CREATE TABLE IF NOT EXISTS package_costs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    variant_id UUID REFERENCES package_variants(id),
    cost_component VARCHAR(50) NOT NULL,
    cost_type VARCHAR(20) NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    vendor_id UUID,
    description TEXT,
    currency VARCHAR(3) DEFAULT 'USD',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package inclusions
CREATE TABLE IF NOT EXISTS package_inclusions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    inclusion_type VARCHAR(50) NOT NULL,
    description TEXT NOT NULL,
    sequence INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package exclusions
CREATE TABLE IF NOT EXISTS package_exclusions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    exclusion_type VARCHAR(50),
    description TEXT NOT NULL,
    sequence INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package add-ons
CREATE TABLE IF NOT EXISTS package_addons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    addon_type VARCHAR(50) NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    is_per_person BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package availability
CREATE TABLE IF NOT EXISTS package_availability (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    departure_date DATE NOT NULL,
    return_date DATE NOT NULL,
    max_capacity INTEGER NOT NULL,
    current_bookings INTEGER DEFAULT 0,
    min_required INTEGER DEFAULT 1,
    is_guaranteed BOOLEAN DEFAULT FALSE,
    season season_type DEFAULT 'regular',
    status VARCHAR(20) DEFAULT 'available',
    price_modifier DECIMAL(5, 2) DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(package_id, departure_date)
);

-- Package images
CREATE TABLE IF NOT EXISTS package_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    image_type VARCHAR(50) NOT NULL,
    file_path TEXT NOT NULL,
    alt_text VARCHAR(255),
    display_order INTEGER DEFAULT 0,
    is_cover BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package terms
CREATE TABLE IF NOT EXISTS package_terms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    term_type VARCHAR(50) NOT NULL,
    content TEXT NOT NULL,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package FAQs
CREATE TABLE IF NOT EXISTS package_faqs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    category VARCHAR(50),
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package reviews
CREATE TABLE IF NOT EXISTS package_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL,
    booking_id UUID,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    title VARCHAR(255),
    review_text TEXT,
    pros TEXT,
    cons TEXT,
    is_verified BOOLEAN DEFAULT FALSE,
    status VARCHAR(20) DEFAULT 'pending',
    moderated_by UUID,
    moderated_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Package templates
CREATE TABLE IF NOT EXISTS package_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    category package_category,
    destination VARCHAR(100),
    duration_nights INTEGER,
    template_data JSONB NOT NULL,
    is_public BOOLEAN DEFAULT FALSE,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_packages_status ON packages(status);
CREATE INDEX idx_packages_category ON packages(category);
CREATE INDEX idx_packages_destination ON packages(destination_country);
CREATE INDEX idx_packages_is_featured ON packages(is_featured);

CREATE INDEX idx_package_pricing_dates ON package_pricing(valid_from, valid_till);
CREATE INDEX idx_package_availability_date ON package_availability(departure_date);
CREATE INDEX idx_package_availability_status ON package_availability(status);

CREATE INDEX idx_package_reviews_package_id ON package_reviews(package_id);
CREATE INDEX idx_package_reviews_status ON package_reviews(status);
