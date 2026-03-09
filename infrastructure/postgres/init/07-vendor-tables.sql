-- ===========================================
-- Vendor Schema Tables
-- ===========================================

SET search_path TO vendor_schema;

-- Enums
CREATE TYPE vendor_category AS ENUM ('hotel', 'transport', 'activity', 'dmc', 'airline', 'restaurant', 'guide', 'insurance', 'visa', 'other');
CREATE TYPE vendor_status AS ENUM ('trial', 'approved', 'preferred', 'suspended', 'blacklisted');
CREATE TYPE contract_type AS ENUM ('annual', 'seasonal', 'per_booking', 'adhoc');
CREATE TYPE po_status AS ENUM ('draft', 'sent', 'confirmed', 'delivered', 'invoiced', 'paid', 'cancelled');
CREATE TYPE invoice_status AS ENUM ('pending', 'verified', 'approved', 'paid', 'rejected', 'disputed');

-- Vendors master
CREATE TABLE IF NOT EXISTS vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    company_name VARCHAR(255),
    
    -- Classification
    category vendor_category NOT NULL,
    sub_category VARCHAR(50),
    status vendor_status DEFAULT 'trial',
    
    -- Location
    address TEXT,
    city VARCHAR(100),
    state VARCHAR(100),
    country VARCHAR(100),
    postal_code VARCHAR(20),
    
    -- Contact
    phone VARCHAR(20),
    alternate_phone VARCHAR(20),
    email VARCHAR(255),
    website VARCHAR(255),
    
    -- Tax/Registration
    tax_id VARCHAR(50),
    registration_number VARCHAR(100),
    
    -- Performance
    rating DECIMAL(2, 1) DEFAULT 0,
    total_bookings INTEGER DEFAULT 0,
    total_spend DECIMAL(14, 2) DEFAULT 0,
    
    -- Payment
    credit_days INTEGER DEFAULT 30,
    credit_limit DECIMAL(12, 2),
    
    is_active BOOLEAN DEFAULT TRUE,
    registered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor contacts
CREATE TABLE IF NOT EXISTS vendor_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    name VARCHAR(200) NOT NULL,
    designation VARCHAR(100),
    department VARCHAR(100),
    phone VARCHAR(20),
    email VARCHAR(255),
    is_primary BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor documents
CREATE TABLE IF NOT EXISTS vendor_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL,
    document_number VARCHAR(100),
    issue_date DATE,
    expiry_date DATE,
    file_path TEXT NOT NULL,
    verified BOOLEAN DEFAULT FALSE,
    verified_by UUID,
    verified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor bank details
CREATE TABLE IF NOT EXISTS vendor_bank_details (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    bank_name VARCHAR(255) NOT NULL,
    account_number VARCHAR(50) NOT NULL,
    account_holder_name VARCHAR(255),
    swift_code VARCHAR(20),
    iban VARCHAR(50),
    branch VARCHAR(255),
    currency VARCHAR(3) DEFAULT 'USD',
    is_primary BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor contracts
CREATE TABLE IF NOT EXISTS vendor_contracts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_number VARCHAR(20) NOT NULL UNIQUE,
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    contract_type contract_type DEFAULT 'annual',
    
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    
    service_scope TEXT,
    terms_and_conditions TEXT,
    penalty_clauses TEXT,
    
    auto_renewal BOOLEAN DEFAULT FALSE,
    renewal_notice_days INTEGER DEFAULT 30,
    
    document_path TEXT,
    
    status VARCHAR(20) DEFAULT 'active',
    signed_date DATE,
    
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor rates
CREATE TABLE IF NOT EXISTS vendor_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    contract_id UUID REFERENCES vendor_contracts(id),
    
    service_type VARCHAR(50) NOT NULL,
    service_description TEXT,
    
    season VARCHAR(20) DEFAULT 'regular',
    valid_from DATE NOT NULL,
    valid_till DATE NOT NULL,
    
    unit_price DECIMAL(10, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    min_quantity INTEGER,
    volume_discount DECIMAL(5, 2),
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Purchase orders
CREATE TABLE IF NOT EXISTS purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_number VARCHAR(20) NOT NULL UNIQUE,
    vendor_id UUID NOT NULL REFERENCES vendors(id),
    booking_id UUID,
    contract_id UUID REFERENCES vendor_contracts(id),
    
    po_date DATE NOT NULL,
    service_date_from DATE,
    service_date_to DATE,
    
    subtotal DECIMAL(12, 2) NOT NULL,
    tax_amount DECIMAL(10, 2) DEFAULT 0,
    total_amount DECIMAL(12, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    
    special_instructions TEXT,
    internal_notes TEXT,
    
    status po_status DEFAULT 'draft',
    
    sent_at TIMESTAMP WITH TIME ZONE,
    confirmed_at TIMESTAMP WITH TIME ZONE,
    confirmation_number VARCHAR(100),
    
    created_by UUID,
    approved_by UUID,
    approved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Purchase order items
CREATE TABLE IF NOT EXISTS purchase_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    service_description TEXT NOT NULL,
    service_date DATE,
    quantity INTEGER DEFAULT 1,
    unit_price DECIMAL(10, 2) NOT NULL,
    total_price DECIMAL(10, 2) NOT NULL,
    confirmation_number VARCHAR(100),
    delivery_status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor invoices
CREATE TABLE IF NOT EXISTS vendor_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) NOT NULL,
    vendor_id UUID NOT NULL REFERENCES vendors(id),
    po_id UUID REFERENCES purchase_orders(id),
    
    invoice_date DATE NOT NULL,
    due_date DATE NOT NULL,
    received_date DATE,
    
    subtotal DECIMAL(12, 2) NOT NULL,
    tax_amount DECIMAL(10, 2) DEFAULT 0,
    total_amount DECIMAL(12, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    
    document_path TEXT,
    
    status invoice_status DEFAULT 'pending',
    
    verified_by UUID,
    verified_at TIMESTAMP WITH TIME ZONE,
    approved_by UUID,
    approved_at TIMESTAMP WITH TIME ZONE,
    rejection_reason TEXT,
    
    payment_date DATE,
    payment_reference VARCHAR(100),
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE(vendor_id, invoice_number)
);

-- Vendor payments
CREATE TABLE IF NOT EXISTS vendor_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_number VARCHAR(20) NOT NULL UNIQUE,
    vendor_id UUID NOT NULL REFERENCES vendors(id),
    invoice_id UUID REFERENCES vendor_invoices(id),
    
    payment_date DATE NOT NULL,
    amount DECIMAL(12, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    
    payment_method VARCHAR(50) NOT NULL,
    transaction_reference VARCHAR(100),
    bank_details_id UUID REFERENCES vendor_bank_details(id),
    
    notes TEXT,
    
    processed_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor communications
CREATE TABLE IF NOT EXISTS vendor_communications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    booking_id UUID,
    po_id UUID REFERENCES purchase_orders(id),
    
    communication_type VARCHAR(20) NOT NULL,
    subject VARCHAR(255),
    message TEXT,
    
    sent_at TIMESTAMP WITH TIME ZONE,
    sent_by UUID,
    response_received BOOLEAN DEFAULT FALSE,
    response_date TIMESTAMP WITH TIME ZONE,
    
    follow_up_date DATE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor performance
CREATE TABLE IF NOT EXISTS vendor_performance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    booking_id UUID,
    
    rating_date DATE NOT NULL,
    service_rating INTEGER CHECK (service_rating >= 1 AND service_rating <= 5),
    reliability_rating INTEGER CHECK (reliability_rating >= 1 AND reliability_rating <= 5),
    cost_rating INTEGER CHECK (cost_rating >= 1 AND cost_rating <= 5),
    overall_rating INTEGER CHECK (overall_rating >= 1 AND overall_rating <= 5),
    
    comments TEXT,
    rated_by UUID,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Vendor issues
CREATE TABLE IF NOT EXISTS vendor_issues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    booking_id UUID,
    
    issue_date DATE NOT NULL,
    issue_type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL,
    description TEXT NOT NULL,
    
    status VARCHAR(20) DEFAULT 'open',
    resolution_notes TEXT,
    resolved_at TIMESTAMP WITH TIME ZONE,
    resolved_by UUID,
    
    reported_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Debit/Credit notes
CREATE TABLE IF NOT EXISTS debit_credit_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    note_number VARCHAR(20) NOT NULL UNIQUE,
    vendor_id UUID NOT NULL REFERENCES vendors(id),
    invoice_id UUID REFERENCES vendor_invoices(id),
    
    note_type VARCHAR(10) NOT NULL,
    reason TEXT NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD',
    
    issue_date DATE NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    applied_at TIMESTAMP WITH TIME ZONE,
    
    issued_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_vendors_category ON vendors(category);
CREATE INDEX idx_vendors_status ON vendors(status);
CREATE INDEX idx_vendors_country ON vendors(country);

CREATE INDEX idx_vendor_contracts_vendor_id ON vendor_contracts(vendor_id);
CREATE INDEX idx_vendor_contracts_dates ON vendor_contracts(start_date, end_date);

CREATE INDEX idx_purchase_orders_vendor_id ON purchase_orders(vendor_id);
CREATE INDEX idx_purchase_orders_status ON purchase_orders(status);
CREATE INDEX idx_purchase_orders_booking_id ON purchase_orders(booking_id);

CREATE INDEX idx_vendor_invoices_vendor_id ON vendor_invoices(vendor_id);
CREATE INDEX idx_vendor_invoices_status ON vendor_invoices(status);
CREATE INDEX idx_vendor_invoices_due_date ON vendor_invoices(due_date);

CREATE INDEX idx_vendor_payments_vendor_id ON vendor_payments(vendor_id);
CREATE INDEX idx_vendor_payments_date ON vendor_payments(payment_date);
