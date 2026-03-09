-- Migration: Add password reset and email verification columns to users table
-- Run with: docker exec -i travel-erp-postgres psql -U postgres -d travel_erp < path/to/this/file.sql

SET search_path TO auth_schema, public;

-- Add password reset columns
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_token VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_expiry TIMESTAMP WITH TIME ZONE;

-- Add email verification token column
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_token VARCHAR(255);

-- Add soft delete column
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;

-- Create indexes for token lookups
CREATE INDEX IF NOT EXISTS idx_users_password_reset_token ON users(password_reset_token);
CREATE INDEX IF NOT EXISTS idx_users_email_verification_token ON users(email_verification_token);

-- Output success
DO $$
BEGIN
    RAISE NOTICE 'Migration completed: Added password reset and email verification columns';
END $$;
