-- GeoAttendance-Enterprise: Optimized PostgreSQL Schema Script
-- Designed for native PostgreSQL on Supabase (AWS eu-central-1)
-- Suitable for execution directly in the Supabase SQL Editor

-- Enable UUID extension in Supabase for UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =========================================================================
-- TABLE: employees
-- =========================================================================
CREATE TABLE IF NOT EXISTS employees (
    employee_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_name VARCHAR(255) NOT NULL,
    department_code VARCHAR(100) NOT NULL,
    target_geofence_latitude DOUBLE PRECISION NOT NULL,
    target_geofence_longitude DOUBLE PRECISION NOT NULL,
    acceptable_radius_meters DOUBLE PRECISION NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- =========================================================================
-- TABLE: attendance_logs
-- =========================================================================
CREATE TABLE IF NOT EXISTS attendance_logs (
    log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL,
    timestamp_with_timezone TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    verification_latitude DOUBLE PRECISION NOT NULL,
    verification_longitude DOUBLE PRECISION NOT NULL,
    geofence_match_success BOOLEAN NOT NULL,
    ai_analysis_status VARCHAR(50) NOT NULL,
    ai_analysis_summary_notes TEXT,
    
    -- Constraints & Foreign Key Relations
    CONSTRAINT fk_employee FOREIGN KEY (employee_id) 
        REFERENCES employees(employee_id) ON DELETE CASCADE,
        
    -- Restricting status value constraints
    CONSTRAINT idx_ai_analysis_status_check 
        CHECK (ai_analysis_status IN ('Passed', 'Failed', 'Flagged', 'Pending'))
);

-- =========================================================================
-- INDEX OPTIMIZATIONS
-- =========================================================================
-- Index on foreign key for lightning-fast join operations
CREATE INDEX IF NOT EXISTS idx_attendance_logs_employee 
    ON attendance_logs(employee_id);

-- Index on log timestamp to optimize historical reports & date-range filters
CREATE INDEX IF NOT EXISTS idx_attendance_logs_timestamp 
    ON attendance_logs(timestamp_with_timezone);

-- Index on employee department for analytical grouping & filters
CREATE INDEX IF NOT EXISTS idx_employees_department_code 
    ON employees(department_code);
