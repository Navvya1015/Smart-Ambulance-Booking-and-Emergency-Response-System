-- ============================================================
-- RapidAid - Complete Database Seed Script
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard
-- ============================================================

-- ============================================================
-- STEP 1: RE-RUN SCHEMA (safe - drops & recreates all tables)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

DROP TABLE IF EXISTS public.hospital_analytics CASCADE;
DROP TABLE IF EXISTS public.emergency_queue CASCADE;
DROP TABLE IF EXISTS public.hospital_staff CASCADE;
DROP TABLE IF EXISTS public.chat_messages CASCADE;
DROP TABLE IF EXISTS public.bookings CASCADE;
DROP TABLE IF EXISTS public.users CASCADE;
DROP TABLE IF EXISTS public.hospitals CASCADE;
DROP VIEW IF EXISTS public.drivers CASCADE;

-- Hospitals
CREATE TABLE public.hospitals (
    id text PRIMARY KEY,
    name text,
    hospital_name text,
    location text,
    lat numeric,
    lng numeric,
    total_beds int DEFAULT 0,
    available_beds int DEFAULT 0,
    icu_beds_total int DEFAULT 0,
    icu_beds_available int DEFAULT 0,
    capacity_status text DEFAULT 'normal',
    operating_hours text DEFAULT '24/7 Emergency Services',
    trauma_rooms jsonb DEFAULT '[]'::jsonb,
    created_at timestamp with time zone DEFAULT now()
);

-- Users
CREATE TABLE public.users (
    id uuid PRIMARY KEY,
    full_name text,
    email text UNIQUE,
    role text CHECK (role IN ('patient', 'driver', 'hospital', 'admin')),
    phone text,
    vehicle_number text,
    hospital_id text REFERENCES public.hospitals(id) ON DELETE SET NULL,
    rating numeric DEFAULT 5.0,
    lat numeric,
    lng numeric,
    created_at timestamp with time zone DEFAULT now()
);

-- Bookings
CREATE TABLE public.bookings (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    patient_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
    patient_name text,
    pickup_lat numeric,
    pickup_lng numeric,
    emergency_type text,
    priority text,
    status text DEFAULT 'pending',
    hospital_id text REFERENCES public.hospitals(id) ON DELETE SET NULL,
    hospital_name text,
    driver_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
    driver_name text,
    driver_vehicle text,
    driver_lat numeric,
    driver_lng numeric,
    eta int,
    vitals jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now()
);

-- Chat Messages
CREATE TABLE public.chat_messages (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    booking_id uuid REFERENCES public.bookings(id) ON DELETE CASCADE,
    sender_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
    sender_name text,
    sender_role text,
    message text,
    created_at timestamp with time zone DEFAULT now()
);

-- Hospital Staff
CREATE TABLE public.hospital_staff (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    hospital_id text REFERENCES public.hospitals(id) ON DELETE CASCADE,
    user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
    staff_name text,
    role text,
    department text,
    is_on_duty boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);

-- Emergency Queue
CREATE TABLE public.emergency_queue (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    hospital_id text REFERENCES public.hospitals(id) ON DELETE CASCADE,
    booking_id uuid REFERENCES public.bookings(id) ON DELETE CASCADE,
    queue_position int,
    created_at timestamp with time zone DEFAULT now()
);

-- Hospital Analytics
CREATE TABLE public.hospital_analytics (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    hospital_id text REFERENCES public.hospitals(id) ON DELETE CASCADE,
    report_date date DEFAULT current_date,
    total_patients_handled int DEFAULT 0,
    average_wait_time numeric,
    created_at timestamp with time zone DEFAULT now()
);

-- Drivers View
CREATE OR REPLACE VIEW public.drivers AS
SELECT * FROM public.users WHERE role = 'driver';


-- ============================================================
-- AUTO-PROFILE TRIGGER
-- Whenever a user registers via Supabase Auth, automatically
-- insert a matching row in public.users so the app can read
-- their role, hospital_id, vehicle_number etc.
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.users (id, full_name, email, role, created_at)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'role', 'patient'),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();


-- ============================================================
-- STEP 2: ROW LEVEL SECURITY POLICIES
-- ============================================================

ALTER TABLE public.hospitals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "hospitals_select_all" ON public.hospitals FOR SELECT USING (true);
CREATE POLICY "hospitals_insert_all" ON public.hospitals FOR INSERT WITH CHECK (true);
CREATE POLICY "hospitals_update_all" ON public.hospitals FOR UPDATE USING (true);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users_select_all" ON public.users FOR SELECT USING (true);
CREATE POLICY "users_insert_all" ON public.users FOR INSERT WITH CHECK (true);
CREATE POLICY "users_update_all" ON public.users FOR UPDATE USING (true);

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bookings_select_all" ON public.bookings FOR SELECT USING (true);
CREATE POLICY "bookings_insert_all" ON public.bookings FOR INSERT WITH CHECK (true);
CREATE POLICY "bookings_update_all" ON public.bookings FOR UPDATE USING (true);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "chats_select_all" ON public.chat_messages FOR SELECT USING (true);
CREATE POLICY "chats_insert_all" ON public.chat_messages FOR INSERT WITH CHECK (true);

ALTER TABLE public.hospital_staff ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff_select_all" ON public.hospital_staff FOR SELECT USING (true);
CREATE POLICY "staff_insert_all" ON public.hospital_staff FOR INSERT WITH CHECK (true);

ALTER TABLE public.emergency_queue ENABLE ROW LEVEL SECURITY;
CREATE POLICY "queue_select_all" ON public.emergency_queue FOR SELECT USING (true);
CREATE POLICY "queue_insert_all" ON public.emergency_queue FOR INSERT WITH CHECK (true);

ALTER TABLE public.hospital_analytics ENABLE ROW LEVEL SECURITY;
CREATE POLICY "analytics_select_all" ON public.hospital_analytics FOR SELECT USING (true);
CREATE POLICY "analytics_insert_all" ON public.hospital_analytics FOR INSERT WITH CHECK (true);


-- ============================================================
-- STEP 3: REALTIME
-- ============================================================

BEGIN;
  DROP PUBLICATION IF EXISTS supabase_realtime;
  CREATE PUBLICATION supabase_realtime;
COMMIT;

ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
ALTER PUBLICATION supabase_realtime ADD TABLE public.hospitals;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.users;


-- ============================================================
-- STEP 4: SEED HOSPITALS
-- ============================================================

INSERT INTO public.hospitals (id, name, lat, lng, total_beds, available_beds, icu_beds_total, icu_beds_available, capacity_status, operating_hours, trauma_rooms)
VALUES 
(
  'hosp_metro_1', 
  'Metro General Trauma Center', 
  40.7356, -73.9903, 
  50, 12, 8, 3, 
  'normal', 
  '24/7 Emergency Services',
  '[{"id":"T-101","status":"ready","assignedDoctor":""},{"id":"T-102","status":"occupied","assignedDoctor":"Dr. Gregory House"},{"id":"T-103","status":"ready","assignedDoctor":""},{"id":"T-104","status":"ready","assignedDoctor":""}]'
),
(
  'hosp_cityhope_1', 
  'City Hope Emergency Hospital', 
  40.7201, -73.9512, 
  30, 8, 4, 2, 
  'busy', 
  '24/7 Emergency Services',
  '[{"id":"ER-1","status":"ready","assignedDoctor":""},{"id":"ER-2","status":"occupied","assignedDoctor":"Dr. Meredith Grey"},{"id":"ER-3","status":"ready","assignedDoctor":""}]'
),
(
  'hosp_mercy_1', 
  'Mercy Cardiovascular Center', 
  40.7422, -74.0041, 
  40, 15, 6, 4,
  'normal',
  '24/7 Emergency Services',
  '[{"id":"B-201","status":"ready","assignedDoctor":""},{"id":"B-202","status":"ready","assignedDoctor":""},{"id":"B-203","status":"occupied","assignedDoctor":"Dr. Derek Shepherd"}]'
),
(
  'hosp_uptown_1',
  'Uptown Neurology & Trauma Unit',
  40.7831, -73.9712,
  35, 9, 5, 2,
  'normal',
  '24/7 Emergency Services',
  '[{"id":"N-301","status":"ready","assignedDoctor":""},{"id":"N-302","status":"ready","assignedDoctor":""}]'
)
ON CONFLICT (id) DO UPDATE 
  SET available_beds = EXCLUDED.available_beds,
      capacity_status = EXCLUDED.capacity_status,
      trauma_rooms = EXCLUDED.trauma_rooms;


-- ============================================================
-- STEP 5: SEED DEMO USERS
-- (Using fixed UUIDs so everything cross-links correctly)
-- NOTE: These are PUBLIC USER PROFILE rows only.
-- You must ALSO register accounts via the app Login page 
-- OR use Supabase Auth > Users > "Invite user" for auth.users
-- ============================================================

INSERT INTO public.users (id, full_name, email, role, phone, vehicle_number, hospital_id, rating, lat, lng)
VALUES
-- Patient
('11111111-1111-1111-1111-111111111111', 
 'Alex Johnson', 'patient@demo.com', 'patient', '+1-212-555-0101', NULL, NULL, 5.0,
 40.7306, -73.9352),

-- Driver 1
('22222222-2222-2222-2222-222222222222',
 'Marcus Brody', 'driver@demo.com', 'driver', '+1-718-555-0202', 'AMB-NYC-402', NULL, 4.9,
 40.7484, -73.9857),

-- Driver 2
('33333333-3333-3333-3333-333333333333',
 'Elena Vasquez', 'driver2@demo.com', 'driver', '+1-718-555-0303', 'AMB-NYC-715', NULL, 4.8,
 40.7201, -73.9512),

-- Hospital Staff (Metro General)
('44444444-4444-4444-4444-444444444444',
 'Metro General Staff', 'metro@hospital.com', 'hospital', '+1-212-555-0404', NULL, 'hosp_metro_1', 5.0,
 40.7356, -73.9903),

-- Hospital Staff (City Hope)
('55555555-5555-5555-5555-555555555555',
 'City Hope Staff', 'cityhope@hospital.com', 'hospital', '+1-212-555-0505', NULL, 'hosp_cityhope_1', 5.0,
 40.7201, -73.9512),

-- Hospital Staff (Mercy)
('66666666-6666-6666-6666-666666666666',
 'Mercy Center Staff', 'mercy@hospital.com', 'hospital', '+1-212-555-0606', NULL, 'hosp_mercy_1', 5.0,
 40.7422, -74.0041),

-- Admin
('77777777-7777-7777-7777-777777777777',
 'System Administrator', 'admin@demo.com', 'admin', '+1-212-555-0707', NULL, NULL, 5.0,
 40.7306, -73.9352)

ON CONFLICT (id) DO UPDATE
  SET full_name = EXCLUDED.full_name,
      role = EXCLUDED.role,
      hospital_id = EXCLUDED.hospital_id;


-- ============================================================
-- STEP 6: SEED HOSPITAL STAFF ROSTER
-- ============================================================

INSERT INTO public.hospital_staff (hospital_id, staff_name, role, department, is_on_duty)
VALUES
('hosp_metro_1',  'Dr. Meredith Grey',    'Surgeon',       'Trauma',     true),
('hosp_metro_1',  'Dr. Gregory House',    'Diagnostics',   'ICU',        true),
('hosp_metro_1',  'Nurse Elena Vasquez',  'RN',            'Emergency',  true),
('hosp_metro_1',  'Dr. Derek Shepherd',   'Neurosurgeon',  'Neuro',      false),
('hosp_metro_1',  'Dr. Cristina Yang',    'Cardiothoracic','Cardiac',    true),

('hosp_cityhope_1', 'Dr. Mark Sloan',     'Surgeon',       'Trauma',     true),
('hosp_cityhope_1', 'Dr. Isobel Stevens', 'GP',            'Emergency',  true),
('hosp_cityhope_1', 'Nurse Julia Harper', 'RN',            'Emergency',  true),

('hosp_mercy_1',  'Dr. Preston Burke',    'Cardiothoracic','Cardiac',    true),
('hosp_mercy_1',  'Dr. April Kepner',     'Trauma',        'Trauma',     true),
('hosp_mercy_1',  'Nurse Owen Hunt',      'RN',            'Cardiac',    true),

('hosp_uptown_1', 'Dr. Amelia Shepherd',  'Neurosurgeon',  'Neuro',      true),
('hosp_uptown_1', 'Nurse Jackson Avery',  'RN',            'Neuro',      true);


-- ============================================================
-- STEP 7: SEED SAMPLE COMPLETED BOOKINGS (History Data)
-- ============================================================

INSERT INTO public.bookings 
  (patient_id, patient_name, pickup_lat, pickup_lng, emergency_type, priority, status, 
   hospital_id, hospital_name, driver_id, driver_name, driver_vehicle, eta, vitals, created_at)
VALUES
(
  '11111111-1111-1111-1111-111111111111', 'Alex Johnson',
  40.7306, -73.9352, 'Cardiac Arrest', 'critical', 'completed',
  'hosp_metro_1', 'Metro General Trauma Center',
  '22222222-2222-2222-2222-222222222222', 'Marcus Brody', 'AMB-NYC-402', 0,
  '{"heartRate": 92, "oxygenLevel": 96, "bloodPressure": "140/90", "temperature": 98.6}',
  now() - interval '3 days'
),
(
  '11111111-1111-1111-1111-111111111111', 'Alex Johnson',
  40.7201, -73.9512, 'Road Accident', 'high', 'completed',
  'hosp_cityhope_1', 'City Hope Emergency Hospital',
  '33333333-3333-3333-3333-333333333333', 'Elena Vasquez', 'AMB-NYC-715', 0,
  '{"heartRate": 105, "oxygenLevel": 94, "bloodPressure": "130/85", "temperature": 99.1}',
  now() - interval '7 days'
),
(
  '11111111-1111-1111-1111-111111111111', 'Alex Johnson',
  40.7422, -74.0041, 'Severe Stroke', 'critical', 'completed',
  'hosp_mercy_1', 'Mercy Cardiovascular Center',
  '22222222-2222-2222-2222-222222222222', 'Marcus Brody', 'AMB-NYC-402', 0,
  '{"heartRate": 78, "oxygenLevel": 91, "bloodPressure": "155/95", "temperature": 98.4}',
  now() - interval '14 days'
);


-- ============================================================
-- STEP 8: SEED HOSPITAL ANALYTICS
-- ============================================================

INSERT INTO public.hospital_analytics (hospital_id, report_date, total_patients_handled, average_wait_time)
VALUES
('hosp_metro_1',   current_date,       47, 6.2),
('hosp_metro_1',   current_date - 1,   52, 7.1),
('hosp_metro_1',   current_date - 2,   39, 5.8),
('hosp_cityhope_1', current_date,      28, 8.4),
('hosp_cityhope_1', current_date - 1,  31, 9.0),
('hosp_mercy_1',   current_date,       35, 5.5),
('hosp_mercy_1',   current_date - 1,   41, 6.0),
('hosp_uptown_1',  current_date,       22, 7.3);


-- ============================================================
-- DONE! 
-- ============================================================
-- IMPORTANT - After running this script:
-- 1. Go to Supabase Dashboard > Authentication > Users
-- 2. Click "Add user" > "Create new user" for each account:
--
--    Email: patient@demo.com    Password: RapidAid@123   Role: patient
--    Email: driver@demo.com     Password: RapidAid@123   Role: driver
--    Email: driver2@demo.com    Password: RapidAid@123   Role: driver
--    Email: metro@hospital.com  Password: RapidAid@123   Role: hospital
--    Email: cityhope@hospital.com Password: RapidAid@123 Role: hospital
--    Email: mercy@hospital.com  Password: RapidAid@123   Role: hospital
--    Email: admin@demo.com      Password: RapidAid@123   Role: admin
--
-- OR simply register via the app Login page. The app auto-links
-- auth.users to public.users after successful registration.
-- ============================================================
