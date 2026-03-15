-- ===========================================
-- Seed Data for Development
-- ===========================================

-- Insert default roles
INSERT INTO auth_schema.roles (name, display_name, description, is_system) VALUES
('super_admin', 'Super Administrator', 'Full system access', TRUE),
('admin', 'Administrator', 'Administrative access', TRUE),
('manager', 'Manager', 'Management level access', FALSE),
('sales', 'Sales Executive', 'Sales and CRM access', FALSE),
('operations', 'Operations Executive', 'Booking and operations access', FALSE),
('accounts', 'Accounts Executive', 'Finance and accounting access', FALSE),
('agent', 'Travel Agent', 'External agent access', FALSE);

-- Insert default permissions
INSERT INTO auth_schema.permissions (name, display_name, module, action) VALUES
-- CRM permissions
('crm.leads.view', 'View Leads', 'crm', 'view'),
('crm.leads.create', 'Create Leads', 'crm', 'create'),
('crm.leads.edit', 'Edit Leads', 'crm', 'edit'),
('crm.leads.delete', 'Delete Leads', 'crm', 'delete'),
('crm.customers.view', 'View Customers', 'crm', 'view'),
('crm.customers.create', 'Create Customers', 'crm', 'create'),
('crm.customers.edit', 'Edit Customers', 'crm', 'edit'),
('crm.quotations.view', 'View Quotations', 'crm', 'view'),
('crm.quotations.create', 'Create Quotations', 'crm', 'create'),
('crm.quotations.approve', 'Approve Quotations', 'crm', 'approve'),

-- Package permissions
('packages.view', 'View Packages', 'packages', 'view'),
('packages.create', 'Create Packages', 'packages', 'create'),
('packages.edit', 'Edit Packages', 'packages', 'edit'),
('packages.delete', 'Delete Packages', 'packages', 'delete'),
('packages.publish', 'Publish Packages', 'packages', 'publish'),
('packages.pricing', 'Manage Pricing', 'packages', 'pricing'),

-- Booking permissions
('bookings.view', 'View Bookings', 'bookings', 'view'),
('bookings.create', 'Create Bookings', 'bookings', 'create'),
('bookings.edit', 'Edit Bookings', 'bookings', 'edit'),
('bookings.cancel', 'Cancel Bookings', 'bookings', 'cancel'),
('bookings.payments', 'Manage Payments', 'bookings', 'payments'),
('bookings.refunds', 'Process Refunds', 'bookings', 'refunds'),

-- Inventory permissions
('inventory.hotels.manage', 'Manage Hotels', 'inventory', 'manage'),
('inventory.vehicles.manage', 'Manage Vehicles', 'inventory', 'manage'),
('inventory.guides.manage', 'Manage Guides', 'inventory', 'manage'),
('inventory.activities.manage', 'Manage Activities', 'inventory', 'manage'),

-- Vendor permissions
('vendors.view', 'View Vendors', 'vendors', 'view'),
('vendors.create', 'Create Vendors', 'vendors', 'create'),
('vendors.edit', 'Edit Vendors', 'vendors', 'edit'),
('vendors.po.create', 'Create Purchase Orders', 'vendors', 'create'),
('vendors.po.approve', 'Approve Purchase Orders', 'vendors', 'approve'),
('vendors.payments', 'Process Vendor Payments', 'vendors', 'payments'),

-- Document permissions
('documents.view', 'View Documents', 'documents', 'view'),
('documents.generate', 'Generate Documents', 'documents', 'generate'),
('documents.templates', 'Manage Templates', 'documents', 'manage'),

-- Reports permissions
('reports.view', 'View Reports', 'reports', 'view'),
('reports.export', 'Export Reports', 'reports', 'export'),

-- Settings permissions
('settings.manage', 'Manage Settings', 'settings', 'manage'),
('users.manage', 'Manage Users', 'users', 'manage'),
('roles.manage', 'Manage Roles', 'roles', 'manage');

-- Assign all permissions to super_admin role
INSERT INTO auth_schema.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM auth_schema.roles r
CROSS JOIN auth_schema.permissions p
WHERE r.name = 'super_admin';

-- Create default super admin user (password: Admin@123)
INSERT INTO auth_schema.users (email, password_hash, first_name, last_name, is_active, is_email_verified) VALUES
('admin@travel-erp.com', '$2b$10$EpRnTzVlqHNP0.fUbXUwSOyuiXe/QLSUG6xNekdHgTGmrpHEfIoxm', 'Super', 'Admin', TRUE, TRUE);

-- Assign super_admin role to default user
INSERT INTO auth_schema.user_roles (user_id, role_id)
SELECT u.id, r.id
FROM auth_schema.users u
CROSS JOIN auth_schema.roles r
WHERE u.email = 'admin@travel-erp.com' AND r.name = 'super_admin';

-- Insert sample email templates
INSERT INTO crm_schema.email_templates (name, category, subject, body_html, is_active) VALUES
('Welcome Lead', 'lead', 'Welcome to {{company_name}} - Your Travel Partner', 
'<h1>Welcome {{customer_name}}!</h1><p>Thank you for your interest in our travel services.</p><p>Our team will contact you shortly.</p>', TRUE),
('Quotation Sent', 'quotation', 'Your Travel Quotation - {{quotation_number}}',
'<h1>Dear {{customer_name}},</h1><p>Please find attached your travel quotation for {{destination}}.</p><p>Quotation is valid until {{valid_till}}.</p>', TRUE),
('Booking Confirmation', 'booking', 'Booking Confirmed - {{booking_number}}',
'<h1>Congratulations {{customer_name}}!</h1><p>Your booking has been confirmed.</p><p>Booking Number: {{booking_number}}</p><p>Travel Dates: {{departure_date}} to {{return_date}}</p>', TRUE);

RAISE NOTICE 'Seed data inserted successfully!';
