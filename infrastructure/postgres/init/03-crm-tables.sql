-- ===========================================
-- CRM Schema Tables
-- ===========================================

SET search_path TO crm_schema;

-- Lead sources enum
CREATE TYPE lead_source AS ENUM ('website', 'phone', 'email', 'referral', 'social_media', 'walk_in', 'agent', 'other');
CREATE TYPE lead_status AS ENUM ('new', 'contacted', 'qualified', 'proposal_sent', 'negotiation', 'won', 'lost', 'dormant');
CREATE TYPE lead_temperature AS ENUM ('hot', 'warm', 'cold');

-- Leads table
CREATE TABLE IF NOT EXISTS leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_number VARCHAR(20) NOT NULL UNIQUE,
    
    -- Contact information
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100),
    email VARCHAR(255),
    phone VARCHAR(20),
    alternate_phone VARCHAR(20),
    
    -- Lead details
    source lead_source DEFAULT 'website',
    status lead_status DEFAULT 'new',
    temperature lead_temperature DEFAULT 'warm',
    
    -- Travel inquiry details
    destination VARCHAR(255),
    package_interest VARCHAR(255),
    travel_date_from DATE,
    travel_date_to DATE,
    adults_count INTEGER DEFAULT 1,
    children_count INTEGER DEFAULT 0,
    infants_count INTEGER DEFAULT 0,
    budget_min DECIMAL(12, 2),
    budget_max DECIMAL(12, 2),
    currency VARCHAR(3) DEFAULT 'USD',
    special_requirements TEXT,
    
    -- Assignment
    assigned_to UUID,
    assigned_at TIMESTAMP WITH TIME ZONE,
    
    -- Follow-up
    next_follow_up_date DATE,
    last_contacted_at TIMESTAMP WITH TIME ZONE,
    
    -- Conversion
    converted_to_customer_id UUID,
    converted_at TIMESTAMP WITH TIME ZONE,
    lost_reason TEXT,
    lost_at TIMESTAMP WITH TIME ZONE,
    
    -- Metadata
    notes TEXT,
    tags VARCHAR(255)[],
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Customer segment enum
CREATE TYPE customer_segment AS ENUM ('vip', 'premium', 'regular', 'first_time', 'inactive', 'corporate');
CREATE TYPE loyalty_tier AS ENUM ('bronze', 'silver', 'gold', 'platinum');

-- Customers table
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_number VARCHAR(20) NOT NULL UNIQUE,
    
    -- Personal information
    title VARCHAR(10),
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    alternate_phone VARCHAR(20),
    date_of_birth DATE,
    gender VARCHAR(10),
    nationality VARCHAR(50),
    
    -- Address
    address_line1 VARCHAR(255),
    address_line2 VARCHAR(255),
    city VARCHAR(100),
    state VARCHAR(100),
    country VARCHAR(100),
    postal_code VARCHAR(20),
    
    -- Passport details
    passport_number VARCHAR(50),
    passport_issue_date DATE,
    passport_expiry_date DATE,
    passport_issue_country VARCHAR(50),
    
    -- Segmentation
    segment customer_segment DEFAULT 'first_time',
    loyalty_tier loyalty_tier DEFAULT 'bronze',
    loyalty_points INTEGER DEFAULT 0,
    
    -- Statistics
    total_bookings INTEGER DEFAULT 0,
    lifetime_value DECIMAL(12, 2) DEFAULT 0,
    last_booking_date DATE,
    
    -- Emergency contact
    emergency_contact_name VARCHAR(200),
    emergency_contact_phone VARCHAR(20),
    emergency_contact_relation VARCHAR(50),
    
    -- Preferences
    preferred_destinations TEXT[],
    dietary_requirements TEXT,
    special_needs TEXT,
    communication_preference VARCHAR(20) DEFAULT 'email',
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    converted_from_lead_id UUID REFERENCES leads(id),
    
    -- Metadata
    notes TEXT,
    tags VARCHAR(255)[],
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Customer family members
CREATE TABLE IF NOT EXISTS customer_family_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    relationship VARCHAR(50) NOT NULL,
    date_of_birth DATE,
    gender VARCHAR(10),
    passport_number VARCHAR(50),
    passport_expiry DATE,
    phone VARCHAR(20),
    email VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Customer documents
CREATE TABLE IF NOT EXISTS customer_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL,
    document_name VARCHAR(255) NOT NULL,
    file_path TEXT NOT NULL,
    file_size INTEGER,
    mime_type VARCHAR(100),
    expiry_date DATE,
    uploaded_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Communication type enum
CREATE TYPE communication_type AS ENUM ('email', 'sms', 'whatsapp', 'call', 'meeting');
CREATE TYPE communication_direction AS ENUM ('inbound', 'outbound');

-- Communications log
CREATE TABLE IF NOT EXISTS communications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES customers(id),
    lead_id UUID REFERENCES leads(id),
    
    communication_type communication_type NOT NULL,
    direction communication_direction DEFAULT 'outbound',
    
    subject VARCHAR(255),
    message TEXT,
    template_id UUID,
    
    -- For calls
    call_duration INTEGER,
    call_recording_url TEXT,
    call_outcome VARCHAR(100),
    
    -- Tracking
    sent_at TIMESTAMP WITH TIME ZONE,
    delivered_at TIMESTAMP WITH TIME ZONE,
    opened_at TIMESTAMP WITH TIME ZONE,
    clicked_at TIMESTAMP WITH TIME ZONE,
    
    sent_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Email templates
CREATE TABLE IF NOT EXISTS email_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    category VARCHAR(50),
    subject VARCHAR(255) NOT NULL,
    body_html TEXT NOT NULL,
    body_text TEXT,
    variables JSONB,
    is_active BOOLEAN DEFAULT TRUE,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- SMS templates
CREATE TABLE IF NOT EXISTS sms_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    message TEXT NOT NULL,
    character_count INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Quotation status enum
CREATE TYPE quotation_status AS ENUM ('draft', 'sent', 'viewed', 'accepted', 'rejected', 'expired', 'converted');

-- Quotations
CREATE TABLE IF NOT EXISTS quotations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_number VARCHAR(20) NOT NULL UNIQUE,
    
    customer_id UUID REFERENCES customers(id),
    lead_id UUID REFERENCES leads(id),
    package_id UUID,
    
    valid_from DATE NOT NULL,
    valid_till DATE NOT NULL,
    
    -- Travelers
    adults_count INTEGER DEFAULT 1,
    children_count INTEGER DEFAULT 0,
    infants_count INTEGER DEFAULT 0,
    
    -- Pricing
    base_amount DECIMAL(12, 2) NOT NULL,
    discount_amount DECIMAL(12, 2) DEFAULT 0,
    tax_amount DECIMAL(12, 2) DEFAULT 0,
    total_amount DECIMAL(12, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    
    -- Status
    status quotation_status DEFAULT 'draft',
    version INTEGER DEFAULT 1,
    parent_quotation_id UUID REFERENCES quotations(id),
    
    -- Terms
    terms_and_conditions TEXT,
    notes TEXT,
    
    -- Tracking
    sent_at TIMESTAMP WITH TIME ZONE,
    viewed_at TIMESTAMP WITH TIME ZONE,
    responded_at TIMESTAMP WITH TIME ZONE,
    
    -- Conversion
    converted_to_booking_id UUID,
    converted_at TIMESTAMP WITH TIME ZONE,
    
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Quotation items
CREATE TABLE IF NOT EXISTS quotation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_id UUID NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
    item_type VARCHAR(50) NOT NULL,
    description TEXT NOT NULL,
    quantity INTEGER DEFAULT 1,
    unit_price DECIMAL(12, 2) NOT NULL,
    total_price DECIMAL(12, 2) NOT NULL,
    sequence INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Loyalty transactions
CREATE TABLE IF NOT EXISTS loyalty_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    transaction_type VARCHAR(20) NOT NULL,
    points INTEGER NOT NULL,
    booking_id UUID,
    description TEXT,
    balance_after INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Activities/Tasks
CREATE TABLE IF NOT EXISTS activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES customers(id),
    lead_id UUID REFERENCES leads(id),
    
    activity_type VARCHAR(50) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    description TEXT,
    
    scheduled_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    
    assigned_to UUID,
    status VARCHAR(20) DEFAULT 'pending',
    outcome TEXT,
    
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_assigned_to ON leads(assigned_to);
CREATE INDEX idx_leads_created_at ON leads(created_at);
CREATE INDEX idx_leads_next_follow_up ON leads(next_follow_up_date);

CREATE INDEX idx_customers_email ON customers(email);
CREATE INDEX idx_customers_phone ON customers(phone);
CREATE INDEX idx_customers_segment ON customers(segment);
CREATE INDEX idx_customers_loyalty_tier ON customers(loyalty_tier);

CREATE INDEX idx_communications_customer_id ON communications(customer_id);
CREATE INDEX idx_communications_lead_id ON communications(lead_id);
CREATE INDEX idx_communications_sent_at ON communications(sent_at);

CREATE INDEX idx_quotations_customer_id ON quotations(customer_id);
CREATE INDEX idx_quotations_lead_id ON quotations(lead_id);
CREATE INDEX idx_quotations_status ON quotations(status);
CREATE INDEX idx_quotations_valid_till ON quotations(valid_till);

CREATE INDEX idx_activities_assigned_to ON activities(assigned_to);
CREATE INDEX idx_activities_scheduled_at ON activities(scheduled_at);
CREATE INDEX idx_activities_status ON activities(status);
