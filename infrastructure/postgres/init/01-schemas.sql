-- ===========================================
-- Travel ERP - Schema Definitions
-- ===========================================

-- Enable UUID extension FIRST (required for uuid_generate_v4)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create all schemas for the ERP system
CREATE SCHEMA IF NOT EXISTS auth_schema;
CREATE SCHEMA IF NOT EXISTS crm_schema;
CREATE SCHEMA IF NOT EXISTS package_schema;
CREATE SCHEMA IF NOT EXISTS booking_schema;
CREATE SCHEMA IF NOT EXISTS inventory_schema;
CREATE SCHEMA IF NOT EXISTS vendor_schema;
CREATE SCHEMA IF NOT EXISTS document_schema;
CREATE SCHEMA IF NOT EXISTS analytics_schema;

-- Grant usage on schemas to application user
GRANT USAGE ON SCHEMA auth_schema TO travel_erp;
GRANT USAGE ON SCHEMA crm_schema TO travel_erp;
GRANT USAGE ON SCHEMA package_schema TO travel_erp;
GRANT USAGE ON SCHEMA booking_schema TO travel_erp;
GRANT USAGE ON SCHEMA inventory_schema TO travel_erp;
GRANT USAGE ON SCHEMA vendor_schema TO travel_erp;
GRANT USAGE ON SCHEMA document_schema TO travel_erp;
GRANT USAGE ON SCHEMA analytics_schema TO travel_erp;

-- Grant all privileges on tables (for development)
ALTER DEFAULT PRIVILEGES IN SCHEMA auth_schema GRANT ALL ON TABLES TO travel_erp;
ALTER DEFAULT PRIVILEGES IN SCHEMA crm_schema GRANT ALL ON TABLES TO travel_erp;
ALTER DEFAULT PRIVILEGES IN SCHEMA package_schema GRANT ALL ON TABLES TO travel_erp;
ALTER DEFAULT PRIVILEGES IN SCHEMA booking_schema GRANT ALL ON TABLES TO travel_erp;
ALTER DEFAULT PRIVILEGES IN SCHEMA inventory_schema GRANT ALL ON TABLES TO travel_erp;
ALTER DEFAULT PRIVILEGES IN SCHEMA vendor_schema GRANT ALL ON TABLES TO travel_erp;
ALTER DEFAULT PRIVILEGES IN SCHEMA document_schema GRANT ALL ON TABLES TO travel_erp;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics_schema GRANT ALL ON TABLES TO travel_erp;

