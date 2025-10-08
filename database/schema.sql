-- database/schema.sql
-- BusLink Complete Database Schema
-- PostgreSQL with UUID support

-- Drop tables in correct order to handle foreign key constraints
DROP TABLE IF EXISTS ride_completions CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS bus_locations CASCADE;
DROP TABLE IF EXISTS bus_schedules CASCADE;
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS buses CASCADE;
DROP TABLE IF EXISTS routes CASCADE;
DROP TABLE IF EXISTS admin_users CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS admin_sessions CASCADE;
DROP TABLE IF EXISTS operator_logs CASCADE;
DROP TABLE IF EXISTS ride_analytics CASCADE;
DROP TABLE IF EXISTS route_analytics CASCADE;
DROP TABLE IF EXISTS ussd_sessions CASCADE;
DROP TABLE IF EXISTS ussd_menus CASCADE;

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Updated Users table with alternative_contact
CREATE TABLE users (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    phone_number VARCHAR(20) UNIQUE NOT NULL,
    email VARCHAR(255),
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    alternative_contact VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Routes table
CREATE TABLE routes (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    start_point VARCHAR(255) NOT NULL,
    end_point VARCHAR(255) NOT NULL,
    distance_km DECIMAL(8,2),
    estimated_duration_minutes INTEGER,
    base_fare DECIMAL(8,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Buses table WITH maintenance_status column
CREATE TABLE buses (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    license_plate VARCHAR(20) UNIQUE NOT NULL,
    capacity INTEGER NOT NULL,
    model VARCHAR(100),
    manufacturer VARCHAR(100),
    year INTEGER,
    color VARCHAR(50),
    current_driver_id UUID REFERENCES users(id),
    is_active BOOLEAN DEFAULT true,
    maintenance_status VARCHAR(20) DEFAULT 'ok' CHECK (maintenance_status IN ('ok', 'needs_maintenance', 'in_maintenance', 'out_of_service')),
    last_maintenance_date DATE,
    next_maintenance_date DATE,
    current_route_id UUID REFERENCES routes(id),
    current_location_lat DECIMAL(10, 8),
    current_location_lng DECIMAL(11, 8),
    fuel_level INTEGER CHECK (fuel_level >= 0 AND fuel_level <= 100),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Bus schedules table
CREATE TABLE bus_schedules (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    bus_id UUID NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
    route_id UUID NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
    departure_time TIME NOT NULL,
    arrival_time TIME NOT NULL,
    day_of_week INTEGER CHECK (day_of_week >= 0 AND day_of_week <= 6),
    is_recurring BOOLEAN DEFAULT true,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Bookings table
CREATE TABLE bookings (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES users(id),
    route_id UUID NOT NULL REFERENCES routes(id),
    bus_id UUID NOT NULL REFERENCES buses(id),
    booking_code VARCHAR(10) UNIQUE NOT NULL,
    qr_code_data TEXT,
    booking_time TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    travel_time TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) DEFAULT 'confirmed',
    payment_status VARCHAR(20) DEFAULT 'pending',
    fare_amount DECIMAL(8,2) NOT NULL,
    booking_source VARCHAR(20) DEFAULT 'web',
    ussd_session_id UUID,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Payments table
CREATE TABLE payments (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    booking_id UUID NOT NULL REFERENCES bookings(id),
    amount DECIMAL(8,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'ZAR',
    payment_method VARCHAR(20) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    user_id UUID NOT NULL REFERENCES users(id),
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Bus locations table
CREATE TABLE bus_locations (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    bus_id UUID NOT NULL REFERENCES buses(id),
    latitude DECIMAL(10,8) NOT NULL,
    longitude DECIMAL(11,8) NOT NULL,
    timestamp TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Ride completions table
CREATE TABLE ride_completions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    booking_id UUID NOT NULL REFERENCES bookings(id),
    completion_time TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    rider_feedback INTEGER CHECK (rider_feedback >= 1 AND rider_feedback <= 5),
    donation_amount DECIMAL(8,2) DEFAULT 0,
    sensor_passenger_count INTEGER,
    expected_passenger_count INTEGER,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Admin users table
CREATE TABLE admin_users (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'operator',
    is_active BOOLEAN DEFAULT true,
    last_login TIMESTAMPTZ,
    permissions JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Admin sessions table
CREATE TABLE admin_sessions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    admin_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    token VARCHAR(255) UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Operator logs table
CREATE TABLE operator_logs (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    admin_id UUID REFERENCES admin_users(id),
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(50) NOT NULL,
    resource_id UUID,
    details JSONB,
    ip_address INET,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- USSD sessions table
CREATE TABLE ussd_sessions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    msisdn VARCHAR(20) NOT NULL,
    session_id VARCHAR(100) NOT NULL,
    current_menu VARCHAR(50) NOT NULL,
    menu_data JSONB,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ
);

-- USSD menus configuration
CREATE TABLE ussd_menus (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    menu_code VARCHAR(50) UNIQUE NOT NULL,
    menu_text TEXT NOT NULL,
    parent_menu VARCHAR(50),
    is_active BOOLEAN DEFAULT true,
    menu_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Analytics tables
CREATE TABLE ride_analytics (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    date DATE NOT NULL UNIQUE,
    total_bookings INTEGER DEFAULT 0,
    completed_rides INTEGER DEFAULT 0,
    total_revenue DECIMAL(10,2) DEFAULT 0,
    total_donations DECIMAL(10,2) DEFAULT 0,
    average_occupancy DECIMAL(5,2) DEFAULT 0,
    flagged_rides INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE route_analytics (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    route_id UUID REFERENCES routes(id),
    date DATE NOT NULL,
    bookings_count INTEGER DEFAULT 0,
    completed_rides INTEGER DEFAULT 0,
    revenue DECIMAL(10,2) DEFAULT 0,
    average_occupancy DECIMAL(5,2) DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX idx_users_phone ON users(phone_number);
CREATE INDEX idx_routes_active ON routes(is_active);
CREATE INDEX idx_buses_active ON buses(is_active);
CREATE INDEX idx_buses_license_plate ON buses(license_plate);
CREATE INDEX idx_bookings_user_id ON bookings(user_id);
CREATE INDEX idx_bookings_route_id ON bookings(route_id);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_booking_code ON bookings(booking_code);
CREATE INDEX idx_bus_locations_bus_id ON bus_locations(bus_id);
CREATE INDEX idx_bus_locations_timestamp ON bus_locations(timestamp DESC);
CREATE INDEX idx_payments_booking_id ON payments(booking_id);
CREATE INDEX idx_payments_user_id ON payments(user_id);
CREATE INDEX idx_bus_schedules_bus_route ON bus_schedules(bus_id, route_id);
CREATE INDEX idx_bus_schedules_departure ON bus_schedules(departure_time);
CREATE INDEX idx_bus_schedules_day ON bus_schedules(day_of_week);
CREATE INDEX idx_admin_sessions_token ON admin_sessions(token);
CREATE INDEX idx_admin_sessions_admin_id ON admin_sessions(admin_id);
CREATE INDEX idx_admin_sessions_expires ON admin_sessions(expires_at);
CREATE INDEX idx_operator_logs_admin_id ON operator_logs(admin_id);
CREATE INDEX idx_operator_logs_created_at ON operator_logs(created_at DESC);
CREATE INDEX idx_ride_analytics_date ON ride_analytics(date DESC);
CREATE INDEX idx_route_analytics_date ON route_analytics(date DESC);
CREATE INDEX idx_route_analytics_route_date ON route_analytics(route_id, date DESC);
CREATE INDEX idx_ussd_sessions_msisdn ON ussd_sessions(msisdn);
CREATE INDEX idx_ussd_sessions_session_id ON ussd_sessions(session_id);
CREATE INDEX idx_ussd_sessions_active ON ussd_sessions(is_active);
CREATE INDEX idx_ussd_sessions_expires ON ussd_sessions(expires_at);
CREATE INDEX idx_ussd_menus_code ON ussd_menus(menu_code);
CREATE INDEX idx_ussd_menus_parent ON ussd_menus(parent_menu);
CREATE INDEX idx_ussd_menus_order ON ussd_menus(menu_order);

-- Trigger function for updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_buses_updated_at BEFORE UPDATE ON buses FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_payments_updated_at BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_ussd_sessions_updated_at BEFORE UPDATE ON ussd_sessions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Insert sample data

-- Users
INSERT INTO users (phone_number, email, first_name, last_name, alternative_contact) VALUES
('+27123456789', 'john.doe@email.com', 'John', 'Doe', '+27123456700'),
('+27123456780', 'jane.smith@email.com', 'Jane', 'Smith', '+27123456701'),
('+27123456781', 'mike.wilson@email.com', 'Mike', 'Wilson', '+27123456702'),
('+27123456782', 'sarah.jones@email.com', 'Sarah', 'Jones', '+27123456703'),
('+27123456783', 'david.brown@email.com', 'David', 'Brown', '+27123456704'),
('+27123456784', 'lisa.davis@email.com', 'Lisa', 'Davis', '+27123456705');

-- Routes
INSERT INTO routes (name, start_point, end_point, distance_km, estimated_duration_minutes, base_fare) VALUES
('Pretoria-Johannesburg', 'Pretoria Central Station', 'Johannesburg Park Station', 55.00, 75, 45.00),
('Soweto-Sandton', 'Soweto Bus Terminal', 'Sandton City', 30.00, 45, 25.00),
('Alexandra-Midrand', 'Alexandra Township', 'Midrand Gallagher Estate', 25.00, 35, 20.00),
('Mabopane-Hatfield', 'Mabopane Station', 'Hatfield Pretoria', 35.00, 50, 28.00),
('Diepsloot-Randburg', 'Diepsloot Ext 2', 'Randburg Brightwater Commons', 28.00, 40, 22.00),
('Tembisa-Kempton', 'Tembisa Station', 'Kempton Park Mall', 32.00, 45, 26.00);

-- Buses
INSERT INTO buses (license_plate, capacity, model, manufacturer, year, color, maintenance_status, fuel_level, is_active) VALUES
('CA123456', 40, 'Sprinter', 'Mercedes', 2023, 'Blue', 'ok', 85, true),
('CA789012', 50, 'Coach', 'Volvo', 2022, 'Red', 'ok', 90, true),
('CA345678', 35, 'MiniBus', 'Toyota', 2024, 'White', 'ok', 75, true),
('CA901234', 45, 'City Bus', 'Mercedes', 2023, 'Green', 'in_maintenance', 60, false),
('CA567890', 42, 'Express', 'MAN', 2023, 'Yellow', 'ok', 80, true),
('CA123789', 38, 'Urban', 'Scania', 2024, 'Orange', 'needs_maintenance', 45, true);

-- Bus Schedules
INSERT INTO bus_schedules (bus_id, route_id, departure_time, arrival_time, day_of_week, is_active) 
SELECT 
    b.id, 
    r.id, 
    '06:00:00'::TIME, 
    '07:15:00'::TIME, 
    1, 
    true
FROM buses b, routes r 
WHERE b.license_plate = 'CA123456' AND r.name = 'Pretoria-Johannesburg';

INSERT INTO bus_schedules (bus_id, route_id, departure_time, arrival_time, day_of_week, is_active) 
SELECT 
    b.id, 
    r.id, 
    '08:30:00'::TIME, 
    '09:15:00'::TIME, 
    1, 
    true
FROM buses b, routes r 
WHERE b.license_plate = 'CA789012' AND r.name = 'Soweto-Sandton';

INSERT INTO bus_schedules (bus_id, route_id, departure_time, arrival_time, day_of_week, is_active) 
SELECT 
    b.id, 
    r.id, 
    '07:00:00'::TIME, 
    '07:35:00'::TIME, 
    1, 
    true
FROM buses b, routes r 
WHERE b.license_plate = 'CA345678' AND r.name = 'Alexandra-Midrand';

INSERT INTO bus_schedules (bus_id, route_id, departure_time, arrival_time, day_of_week, is_active) 
SELECT 
    b.id, 
    r.id, 
    '14:00:00'::TIME, 
    '14:50:00'::TIME, 
    1, 
    true
FROM buses b, routes r 
WHERE b.license_plate = 'CA567890' AND r.name = 'Mabopane-Hatfield';

INSERT INTO bus_schedules (bus_id, route_id, departure_time, arrival_time, day_of_week, is_active) 
SELECT 
    b.id, 
    r.id, 
    '16:30:00'::TIME, 
    '17:10:00'::TIME, 
    1, 
    true
FROM buses b, routes r 
WHERE b.license_plate = 'CA123789' AND r.name = 'Diepsloot-Randburg';

-- Admin users (use properly hashed passwords in production)
INSERT INTO admin_users (username, email, password_hash, role, permissions) VALUES
('admin', 'admin@buslink.com', '$2b$10$ExampleHashForPassword123', 'admin', '["users:read", "users:write", "buses:read", "buses:write", "routes:read", "routes:write", "bookings:read", "bookings:write", "analytics:read"]'::jsonb),
('operator1', 'operator1@buslink.com', '$2b$10$ExampleHashForPassword456', 'operator', '["buses:read", "routes:read", "bookings:read", "bookings:write"]'::jsonb),
('operator2', 'operator2@buslink.com', '$2b$10$ExampleHashForPassword789', 'operator', '["buses:read", "routes:read", "bookings:read", "bookings:write"]'::jsonb);

-- USSD menus (using dollar quoting to avoid escape issues)
INSERT INTO ussd_menus (menu_code, menu_text, parent_menu, menu_order) VALUES
('main', $text$Welcome to BusLink!
1. Book a Ride
2. Track Bus
3. My Bookings
0. Exit$text$, NULL, 1),
('book_ride', $text$Select Route:
1. Pretoria-Johannesburg R45
2. Soweto-Sandton R25
3. Alexandra-Midrand R20
4. Mabopane-Hatfield R28
5. Diepsloot-Randburg R22
6. Tembisa-Kempton R26
0. Back$text$, 'main', 2),
('select_time', $text$Select Time for {{ROUTE_NAME}}:
1. 06:00 AM
2. 08:30 AM
3. 02:00 PM
4. 04:30 PM
0. Back$text$, 'book_ride', 3),
('confirm_booking', $text$Confirm Booking:
Route: {{ROUTE_NAME}}
Time: {{SELECTED_TIME}}
Fare: R{{FARE_AMOUNT}}
1. Confirm
2. Cancel$text$, 'select_time', 4),
('booking_confirmed', $text$Booking Confirmed!
Code: {{BOOKING_CODE}}
Route: {{ROUTE_NAME}}
Time: {{SELECTED_TIME}}
Show code to driver.
Thank you!$text$, 'confirm_booking', 5),
('track_bus', $text$Enter Booking Code:
(Enter your 6-digit code)$text$, 'main', 6),
('my_bookings', $text$Your Recent Bookings:
{{BOOKINGS_LIST}}
0. Back$text$, 'main', 7);

-- Sample bookings
INSERT INTO bookings (user_id, route_id, bus_id, booking_code, travel_time, fare_amount, status, payment_status, booking_source) 
SELECT 
    u.id, 
    r.id, 
    b.id, 
    'BK1001',
    CURRENT_DATE + INTERVAL '1 day' + INTERVAL '8 hours',
    45.00,
    'confirmed',
    'paid',
    'web'
FROM users u, routes r, buses b 
WHERE u.phone_number = '+27123456789' 
AND r.name = 'Pretoria-Johannesburg' 
AND b.license_plate = 'CA123456';

INSERT INTO bookings (user_id, route_id, bus_id, booking_code, travel_time, fare_amount, status, payment_status, booking_source) 
SELECT 
    u.id, 
    r.id, 
    b.id, 
    'BK1002',
    CURRENT_DATE + INTERVAL '2 days' + INTERVAL '14 hours',
    25.00,
    'confirmed',
    'paid',
    'ussd'
FROM users u, routes r, buses b 
WHERE u.phone_number = '+27123456780' 
AND r.name = 'Soweto-Sandton' 
AND b.license_plate = 'CA789012';

-- Sample payments
INSERT INTO payments (booking_id, amount, payment_method, status, user_id, metadata) 
SELECT 
    b.id, 
    45.00, 
    'card', 
    'completed',
    b.user_id,
    '{"card_last4": "4242", "payment_gateway": "stripe"}'::jsonb
FROM bookings b 
WHERE b.booking_code = 'BK1001';

INSERT INTO payments (booking_id, amount, payment_method, status, user_id, metadata) 
SELECT 
    b.id, 
    25.00, 
    'mobile_money', 
    'completed',
    b.user_id,
    '{"provider": "mpesa", "transaction_id": "MPE123456"}'::jsonb
FROM bookings b 
WHERE b.booking_code = 'BK1002';

-- Sample bus locations
INSERT INTO bus_locations (bus_id, latitude, longitude, timestamp) 
SELECT 
    b.id, 
    -25.7479, 
    28.2293, 
    CURRENT_TIMESTAMP - INTERVAL '10 minutes'
FROM buses b 
WHERE b.license_plate = 'CA123456';

INSERT INTO bus_locations (bus_id, latitude, longitude, timestamp) 
SELECT 
    b.id, 
    -26.1076, 
    28.0567, 
    CURRENT_TIMESTAMP - INTERVAL '5 minutes'
FROM buses b 
WHERE b.license_plate = 'CA789012';

-- Sample ride completions
INSERT INTO ride_completions (booking_id, rider_feedback, donation_amount, sensor_passenger_count, expected_passenger_count) 
SELECT 
    b.id, 
    5, 
    5.00, 
    38, 
    40
FROM bookings b 
WHERE b.booking_code = 'BK1001';

-- Sample analytics data
INSERT INTO ride_analytics (date, total_bookings, completed_rides, total_revenue, total_donations, average_occupancy, flagged_rides) VALUES
(CURRENT_DATE - INTERVAL '1 day', 45, 42, 1850.00, 120.50, 85.2, 1),
(CURRENT_DATE - INTERVAL '2 days', 52, 48, 2150.00, 145.75, 82.6, 2),
(CURRENT_DATE - INTERVAL '3 days', 38, 35, 1650.00, 95.25, 78.9, 0);

-- Sample route analytics
INSERT INTO route_analytics (route_id, date, bookings_count, completed_rides, revenue, average_occupancy) 
SELECT 
    r.id, 
    CURRENT_DATE - INTERVAL '1 day',
    15, 
    14, 
    675.00, 
    87.5
FROM routes r 
WHERE r.name = 'Pretoria-Johannesburg';

INSERT INTO route_analytics (route_id, date, bookings_count, completed_rides, revenue, average_occupancy) 
SELECT 
    r.id, 
    CURRENT_DATE - INTERVAL '1 day',
    12, 
    11, 
    330.00, 
    84.2
FROM routes r 
WHERE r.name = 'Soweto-Sandton';

-- Display success message
DO $$ 
BEGIN
    RAISE NOTICE 'BusLink database schema created successfully!';
    RAISE NOTICE 'Sample data inserted:';
    RAISE NOTICE '- 6 users';
    RAISE NOTICE '- 6 routes';
    RAISE NOTICE '- 6 buses';
    RAISE NOTICE '- 5 bus schedules';
    RAISE NOTICE '- 3 admin users';
    RAISE NOTICE '- 7 USSD menus';
    RAISE NOTICE '- 2 sample bookings with payments';
    RAISE NOTICE '- Analytics data';
END $$;

-- Add to your existing schema.sql or run these separately

-- Ride completion tracking table
CREATE TABLE IF NOT EXISTS ride_completions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    booking_id UUID NOT NULL REFERENCES bookings(id),
    completion_time TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    rider_feedback INTEGER CHECK (rider_feedback >= 1 AND rider_feedback <= 5),
    donation_amount DECIMAL(8,2) DEFAULT 0,
    donation_charity VARCHAR(100),
    sensor_passenger_count INTEGER,
    expected_passenger_count INTEGER,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Charity organizations table
CREATE TABLE IF NOT EXISTS charities (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Insert sample charities
INSERT INTO charities (name, description) VALUES
('Education for All', 'Providing school supplies and scholarships for underprivileged children'),
('Community Transport Fund', 'Subsidizing transport for elderly and disabled community members'),
('Road Safety Initiative', 'Improving road safety and driver training programs');

-- Add completion status to bookings table if not exists
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS completion_status VARCHAR(20) DEFAULT 'pending';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

-- Create indexes for performance
CREATE INDEX idx_ride_completions_booking_id ON ride_completions(booking_id);
CREATE INDEX idx_ride_completions_completion_time ON ride_completions(completion_time DESC);
CREATE INDEX idx_bookings_completion_status ON bookings(completion_status);