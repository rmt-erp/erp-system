-- ===========================================
-- Document Schema Tables
-- ===========================================

SET search_path TO document_schema;

-- Enums
CREATE TYPE template_type AS ENUM ('quotation', 'booking_confirmation', 'invoice', 'receipt', 'voucher', 'itinerary', 'rooming_list', 'manifest', 'po', 'brochure', 'other');
CREATE TYPE document_status AS ENUM ('draft', 'generated', 'sent', 'viewed', 'signed', 'archived');

-- Document templates
CREATE TABLE IF NOT EXISTS document_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    
    template_type template_type NOT NULL,
    category VARCHAR(50),
    
    -- Content
    html_content TEXT NOT NULL,
    css_content TEXT,
    header_html TEXT,
    footer_html TEXT,
    
    -- Settings
    page_size VARCHAR(10) DEFAULT 'A4',
    orientation VARCHAR(20) DEFAULT 'portrait',
    margins JSONB,
    
    -- Variables
    available_variables JSONB,
    
    -- Versioning
    version INTEGER DEFAULT 1,
    is_active BOOLEAN DEFAULT TRUE,
    is_default BOOLEAN DEFAULT FALSE,
    
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Template variables
CREATE TABLE IF NOT EXISTS template_variables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    variable_name VARCHAR(100) NOT NULL,
    variable_type VARCHAR(20) NOT NULL,
    data_source VARCHAR(100),
    default_value TEXT,
    is_required BOOLEAN DEFAULT FALSE,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Documents
CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_number VARCHAR(30) NOT NULL UNIQUE,
    
    template_id UUID REFERENCES document_templates(id),
    document_type template_type NOT NULL,
    
    title VARCHAR(255) NOT NULL,
    category VARCHAR(50),
    
    -- Linking
    customer_id UUID,
    booking_id UUID,
    vendor_id UUID,
    package_id UUID,
    quotation_id UUID,
    
    -- File
    file_path TEXT,
    file_size INTEGER,
    file_format VARCHAR(10) DEFAULT 'pdf',
    
    -- Content (for generated docs)
    content_data JSONB,
    
    -- Status
    status document_status DEFAULT 'draft',
    
    -- Tracking
    generated_at TIMESTAMP WITH TIME ZONE,
    sent_at TIMESTAMP WITH TIME ZONE,
    viewed_at TIMESTAMP WITH TIME ZONE,
    
    -- Tags
    tags VARCHAR(100)[],
    
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Document versions
CREATE TABLE IF NOT EXISTS document_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    change_notes TEXT,
    modified_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(document_id, version_number)
);

-- Document sharing
CREATE TABLE IF NOT EXISTS document_sharing (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    
    share_method VARCHAR(20) NOT NULL,
    shared_with_email VARCHAR(255),
    shared_with_name VARCHAR(200),
    
    share_link TEXT,
    link_expiry TIMESTAMP WITH TIME ZONE,
    password_protected BOOLEAN DEFAULT FALSE,
    
    view_count INTEGER DEFAULT 0,
    download_count INTEGER DEFAULT 0,
    last_accessed TIMESTAMP WITH TIME ZONE,
    
    shared_by UUID,
    shared_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Document folders
CREATE TABLE IF NOT EXISTS document_folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    parent_folder_id UUID REFERENCES document_folders(id),
    description TEXT,
    access_level VARCHAR(20) DEFAULT 'private',
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Document tags
CREATE TABLE IF NOT EXISTS document_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(50) NOT NULL UNIQUE,
    category VARCHAR(50),
    color VARCHAR(7),
    usage_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- OCR logs
CREATE TABLE IF NOT EXISTS ocr_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES documents(id),
    
    source_type VARCHAR(20) NOT NULL,
    original_file_path TEXT,
    
    pages_processed INTEGER,
    accuracy_score DECIMAL(5, 2),
    
    extracted_data JSONB,
    
    status VARCHAR(20) DEFAULT 'processing',
    error_message TEXT,
    
    verified BOOLEAN DEFAULT FALSE,
    verified_by UUID,
    verified_at TIMESTAMP WITH TIME ZONE,
    
    processed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Document access log
CREATE TABLE IF NOT EXISTS document_access_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id UUID,
    action VARCHAR(20) NOT NULL,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Print jobs
CREATE TABLE IF NOT EXISTS print_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id),
    copies INTEGER DEFAULT 1,
    printer_name VARCHAR(255),
    print_settings JSONB,
    status VARCHAR(20) DEFAULT 'queued',
    printed_by UUID,
    printed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_document_templates_type ON document_templates(template_type);
CREATE INDEX idx_document_templates_active ON document_templates(is_active);

CREATE INDEX idx_documents_type ON documents(document_type);
CREATE INDEX idx_documents_customer_id ON documents(customer_id);
CREATE INDEX idx_documents_booking_id ON documents(booking_id);
CREATE INDEX idx_documents_vendor_id ON documents(vendor_id);
CREATE INDEX idx_documents_status ON documents(status);
CREATE INDEX idx_documents_created_at ON documents(created_at);

CREATE INDEX idx_document_sharing_document_id ON document_sharing(document_id);
CREATE INDEX idx_document_access_log_document_id ON document_access_log(document_id);
