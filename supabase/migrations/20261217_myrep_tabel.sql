-- CATATAN: sudah terpasang di Supabase. Disimpan sebagai arsip; bila dijalankan ulang, jalankan juga 20261218_myrep_perbaiki_akses.sql sesudahnya.
-- =========================================================================
-- MIGRASI FINAL APLIKASI MOBILE "MY REP" KE SUPABASE DASHBOARD UTAMA
-- (PT. Ryan Eka Pratama - Site Bontang)
--
-- AMAN:
--   - Tidak mengubah atau menghapus satu pun tabel website yang sudah ada
--     (app_data, profiles, persetujuan, pendaftaran, tes_*, audit_log, dll).
--   - Menggunakan nama "mobile_audit_log" agar tidak bentrok dengan "audit_log" web.
--   - Idempotent: aman dijalankan ulang.
--   - Versi awal rilis diset ke 1.0.0 (version_code = 1).
-- =========================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. MASTER KARYAWAN MOBILE (terhubung ke auth.users yang sama)
CREATE TABLE IF NOT EXISTS public.employees (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_no text UNIQUE NOT NULL,
  full_name text NOT NULL,
  department text DEFAULT '-',
  contractor text DEFAULT 'PT. REP',
  role text NOT NULL DEFAULT 'employee', -- 'employee' | 'supervisor' | 'she' | 'hr' | 'admin'
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Fungsi pengecekan role admin khusus My REP Mobile (aman terhadap enum/null)
CREATE OR REPLACE FUNCTION public.is_myrep_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.employees
    WHERE id = auth.uid()
      AND lower(coalesce(role::text, '')) IN ('admin', 'she', 'hr', 'supervisor')
  );
$$;

-- 2. AREA GEOFENCE & PENUGASAN AREA
CREATE TABLE IF NOT EXISTS public.work_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  boundary_geojson jsonb NOT NULL, -- GeoJSON Polygon / MultiPolygon
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  area_id uuid NOT NULL REFERENCES public.work_areas(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, area_id)
);

-- RPC yang dipanggil aplikasi Flutter untuk mengambil poligon area kerja
CREATE OR REPLACE FUNCTION public.my_work_areas()
RETURNS TABLE (id uuid, code text, name text, boundary_geojson jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT w.id, w.code, w.name, w.boundary_geojson
  FROM public.work_areas w
  LEFT JOIN public.employee_areas ea ON ea.area_id = w.id AND ea.employee_id = auth.uid()
  WHERE w.active = true
    AND (ea.employee_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM public.employee_areas e2 WHERE e2.employee_id = auth.uid()
    ));
$$;

-- 3. DEVICE BINDING (1 HP per karyawan dengan kunci hardware ECDSA P-256)
CREATE TABLE IF NOT EXISTS public.devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  platform text NOT NULL DEFAULT 'android',
  credential_id text UNIQUE NOT NULL,
  public_key text NOT NULL,
  label text,
  status text NOT NULL DEFAULT 'pending', -- 'pending' | 'approved' | 'revoked'
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. LOG ABSENSI HARIAN
CREATE TABLE IF NOT EXISTS public.attendance_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_ref text UNIQUE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  area_id uuid REFERENCES public.work_areas(id),
  kind text NOT NULL, -- 'in' | 'out'
  event_type text,
  latitude double precision,
  longitude double precision,
  accuracy double precision,
  is_mocked boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'accepted', -- 'accepted' | 'flagged' | 'rejected'
  device_credential_id text,
  signature text,
  client_time timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. AUDIT LOG KHUSUS MOBILE (nama dipisah agar TIDAK bentrok dengan audit_log website)
CREATE TABLE IF NOT EXISTS public.mobile_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  action text NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. FIT TO WORK (FTW)
CREATE TABLE IF NOT EXISTS public.ftw_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  onsite text,
  unit text,
  shift_pattern text,
  shift_no text,
  sleep_12h text,
  sleep_36h text,
  wake_time text,
  drowsy_meds boolean,
  has_problem boolean,
  status text,
  notes text,
  submitted_at timestamptz NOT NULL DEFAULT now()
);

-- 7. PERSETUJUAN KEBIJAKAN K3LH & PAKTA INTEGRITAS
CREATE TABLE IF NOT EXISTS public.policy_acknowledgements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  policy_code text NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, policy_code)
);

-- 8. PRESENSI MEETING
CREATE TABLE IF NOT EXISTS public.meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_name text NOT NULL DEFAULT 'INDO',
  category text DEFAULT 'Safety Talk',
  title text NOT NULL,
  organizer text NOT NULL,
  attendance_code text DEFAULT '1234',
  start_time timestamptz NOT NULL DEFAULT now(),
  end_time timestamptz NOT NULL DEFAULT (now() + interval '2 hours'),
  created_by uuid REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meeting_attendances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attended_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (meeting_id, employee_id)
);

-- 9. P2H UNIT
CREATE TABLE IF NOT EXISTS public.p2h_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  unit_type text,
  unit_code text NOT NULL,
  hm_km text,
  location_name text,
  gps_coords text,
  shift_no text,
  condition_status text NOT NULL DEFAULT 'LAYAK',
  notes text,
  checklist jsonb DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 10. SAP / HAZARD REPORT + CLOSE-OUT
CREATE TABLE IF NOT EXISTS public.sap_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  category text NOT NULL,
  severity text NOT NULL DEFAULT 'Sedang',
  location text NOT NULL,
  description text NOT NULL,
  immediate_action text,
  pic_name text,
  due_date date,
  hazard_photo text,
  closeout_note text,
  closeout_photo text,
  closed_at timestamptz,
  closed_by text,
  status text NOT NULL DEFAULT 'OPEN',
  submitted_at timestamptz NOT NULL DEFAULT now()
);

-- 11. RIWAYAT KESEHATAN HARIAN
CREATE TABLE IF NOT EXISTS public.health_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  company text DEFAULT 'PT. REP',
  blood_pressure text,
  has_symptoms boolean DEFAULT false,
  chest_pain boolean DEFAULT false,
  shortness_of_breath boolean DEFAULT false,
  heartburn boolean DEFAULT false,
  cold_sweat boolean DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 12. TRANSMAN: CAR POOLING & BREAKDOWN SARANA
CREATE TABLE IF NOT EXISTS public.car_pooling_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  order_date text NOT NULL,
  start_time text NOT NULL,
  end_time text,
  passengers int DEFAULT 1,
  pickup_location text NOT NULL,
  destination text NOT NULL,
  order_type text NOT NULL,
  activity text,
  status text NOT NULL DEFAULT 'REQUESTED',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.breakdown_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  hull_no text NOT NULL,
  plate_no text,
  unit_type text,
  supplier text,
  odometer text,
  location text NOT NULL,
  breakdown_date text NOT NULL,
  breakdown_time text NOT NULL,
  damage_desc text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 13. SERVICEDESK & FEEDBACK
CREATE TABLE IF NOT EXISTS public.service_desk_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  category text NOT NULL,
  subject text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.feedbacks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 14. RILIS UPDATE APK (RESET BERSIH KE VERSI 1.0.0 / version_code = 1)
CREATE TABLE IF NOT EXISTS public.app_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_code int NOT NULL,
  version_name text NOT NULL,
  download_url text NOT NULL DEFAULT '',
  release_notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.app_releases (version_code, version_name, download_url, release_notes)
SELECT 1, '1.0.0', '', 'Rilis perdana My REP terintegrasi dashboard utama'
WHERE NOT EXISTS (SELECT 1 FROM public.app_releases WHERE version_code = 1);

-- =========================================================================
-- ROW LEVEL SECURITY (RLS) & GRANTS
-- =========================================================================
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mobile_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ftw_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_acknowledgements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p2h_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sap_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.car_pooling_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.breakdown_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_desk_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_releases ENABLE ROW LEVEL SECURITY;

-- Employees
DROP POLICY IF EXISTS "baca_employees_myrep" ON public.employees;
CREATE POLICY "baca_employees_myrep" ON public.employees FOR SELECT TO authenticated USING (id = auth.uid() OR public.is_myrep_admin());

-- Work areas
DROP POLICY IF EXISTS "baca_work_areas_myrep" ON public.work_areas;
CREATE POLICY "baca_work_areas_myrep" ON public.work_areas FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "kelola_work_areas_admin" ON public.work_areas;
CREATE POLICY "kelola_work_areas_admin" ON public.work_areas FOR ALL TO authenticated USING (public.is_myrep_admin()) WITH CHECK (public.is_myrep_admin());

-- Employee areas
DROP POLICY IF EXISTS "baca_emp_areas_myrep" ON public.employee_areas;
CREATE POLICY "baca_emp_areas_myrep" ON public.employee_areas FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());

-- Devices
DROP POLICY IF EXISTS "kelola_devices_myrep" ON public.devices;
CREATE POLICY "kelola_devices_myrep" ON public.devices FOR ALL TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin()) WITH CHECK (employee_id = auth.uid() OR public.is_myrep_admin());

-- Attendance events
DROP POLICY IF EXISTS "baca_att_myrep" ON public.attendance_events;
CREATE POLICY "baca_att_myrep" ON public.attendance_events FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_att_myrep" ON public.attendance_events;
CREATE POLICY "isi_att_myrep" ON public.attendance_events FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

-- Mobile Audit Log
DROP POLICY IF EXISTS "baca_mobile_audit_admin" ON public.mobile_audit_log;
CREATE POLICY "baca_mobile_audit_admin" ON public.mobile_audit_log FOR SELECT TO authenticated USING (public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_mobile_audit" ON public.mobile_audit_log;
CREATE POLICY "isi_mobile_audit" ON public.mobile_audit_log FOR INSERT TO authenticated WITH CHECK (true);

-- FTW
DROP POLICY IF EXISTS "baca_ftw_myrep" ON public.ftw_submissions;
CREATE POLICY "baca_ftw_myrep" ON public.ftw_submissions FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_ftw_myrep" ON public.ftw_submissions;
CREATE POLICY "isi_ftw_myrep" ON public.ftw_submissions FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

-- Policy acknowledgements
DROP POLICY IF EXISTS "baca_policy_myrep" ON public.policy_acknowledgements;
CREATE POLICY "baca_policy_myrep" ON public.policy_acknowledgements FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_policy_myrep" ON public.policy_acknowledgements;
CREATE POLICY "isi_policy_myrep" ON public.policy_acknowledgements FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

-- Meetings
DROP POLICY IF EXISTS "baca_meetings_myrep" ON public.meetings;
CREATE POLICY "baca_meetings_myrep" ON public.meetings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "buat_meetings_myrep" ON public.meetings;
CREATE POLICY "buat_meetings_myrep" ON public.meetings FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "baca_hadir_meeting_myrep" ON public.meeting_attendances;
CREATE POLICY "baca_hadir_meeting_myrep" ON public.meeting_attendances FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "isi_hadir_meeting_myrep" ON public.meeting_attendances;
CREATE POLICY "isi_hadir_meeting_myrep" ON public.meeting_attendances FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

-- P2H
DROP POLICY IF EXISTS "baca_p2h_myrep" ON public.p2h_reports;
CREATE POLICY "baca_p2h_myrep" ON public.p2h_reports FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_p2h_myrep" ON public.p2h_reports;
CREATE POLICY "isi_p2h_myrep" ON public.p2h_reports FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

-- SAP + Close-Out
DROP POLICY IF EXISTS "baca_sap_myrep" ON public.sap_reports;
CREATE POLICY "baca_sap_myrep" ON public.sap_reports FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_sap_myrep" ON public.sap_reports;
CREATE POLICY "isi_sap_myrep" ON public.sap_reports FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());
DROP POLICY IF EXISTS "update_sap_myrep" ON public.sap_reports;
CREATE POLICY "update_sap_myrep" ON public.sap_reports FOR UPDATE TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin()) WITH CHECK (employee_id = auth.uid() OR public.is_myrep_admin());

-- Health records
DROP POLICY IF EXISTS "baca_health_myrep" ON public.health_records;
CREATE POLICY "baca_health_myrep" ON public.health_records FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_health_myrep" ON public.health_records;
CREATE POLICY "isi_health_myrep" ON public.health_records FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

-- Car pooling & Breakdown
DROP POLICY IF EXISTS "baca_carpool_myrep" ON public.car_pooling_orders;
CREATE POLICY "baca_carpool_myrep" ON public.car_pooling_orders FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_carpool_myrep" ON public.car_pooling_orders;
CREATE POLICY "isi_carpool_myrep" ON public.car_pooling_orders FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

DROP POLICY IF EXISTS "baca_breakdown_myrep" ON public.breakdown_reports;
CREATE POLICY "baca_breakdown_myrep" ON public.breakdown_reports FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_breakdown_myrep" ON public.breakdown_reports;
CREATE POLICY "isi_breakdown_myrep" ON public.breakdown_reports FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

-- ServiceDesk & Feedbacks
DROP POLICY IF EXISTS "baca_tiket_myrep" ON public.service_desk_tickets;
CREATE POLICY "baca_tiket_myrep" ON public.service_desk_tickets FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_tiket_myrep" ON public.service_desk_tickets;
CREATE POLICY "isi_tiket_myrep" ON public.service_desk_tickets FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

DROP POLICY IF EXISTS "baca_feedback_myrep" ON public.feedbacks;
CREATE POLICY "baca_feedback_myrep" ON public.feedbacks FOR SELECT TO authenticated USING (employee_id = auth.uid() OR public.is_myrep_admin());
DROP POLICY IF EXISTS "isi_feedback_myrep" ON public.feedbacks;
CREATE POLICY "isi_feedback_myrep" ON public.feedbacks FOR INSERT TO authenticated WITH CHECK (employee_id = auth.uid());

-- App Releases
DROP POLICY IF EXISTS "baca_releases_myrep" ON public.app_releases;
CREATE POLICY "baca_releases_myrep" ON public.app_releases FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "isi_releases_myrep" ON public.app_releases;
CREATE POLICY "isi_releases_myrep" ON public.app_releases FOR INSERT TO authenticated WITH CHECK (public.is_myrep_admin());
DROP POLICY IF EXISTS "hapus_releases_myrep" ON public.app_releases;
CREATE POLICY "hapus_releases_myrep" ON public.app_releases FOR DELETE TO authenticated USING (public.is_myrep_admin());

-- Grants
GRANT SELECT, INSERT, UPDATE ON public.employees, public.devices, public.sap_reports TO authenticated;
GRANT SELECT, INSERT ON public.attendance_events, public.mobile_audit_log, public.ftw_submissions, public.policy_acknowledgements, public.meetings, public.meeting_attendances, public.p2h_reports, public.health_records, public.car_pooling_orders, public.breakdown_reports, public.service_desk_tickets, public.feedbacks TO authenticated;
GRANT SELECT ON public.work_areas, public.employee_areas TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.app_releases TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- Indexes performa
CREATE INDEX IF NOT EXISTS idx_att_created_myrep ON public.attendance_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ftw_submitted_myrep ON public.ftw_submissions (submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_p2h_created_myrep ON public.p2h_reports (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sap_submitted_myrep ON public.sap_reports (submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_devices_status_myrep ON public.devices (status);

-- =========================================================================
-- TAMBAHAN SETELAH MIGRASI FINAL (disalin dari struktur database yang berjalan)
-- Catatan: di database yang berjalan, devices.status bertipe enum device_status
-- (pending, approved, revoked); kolom text di atas berperilaku sama untuk aplikasi.
-- =========================================================================
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS position text;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS photo_url text;

CREATE TABLE IF NOT EXISTS public.signing_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  title text NOT NULL,
  description text,
  doc_url text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.signing_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "baca_signing_documents" ON public.signing_documents;
CREATE POLICY "baca_signing_documents" ON public.signing_documents FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "kelola_signing_documents" ON public.signing_documents;
CREATE POLICY "kelola_signing_documents" ON public.signing_documents FOR ALL TO authenticated USING (public.is_myrep_admin()) WITH CHECK (public.is_myrep_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.signing_documents, public.work_areas TO authenticated;

-- Login sidik jari/wajah web-HP (diisi Edge Function webauthn-register & webauthn-login memakai service_role)
CREATE TABLE IF NOT EXISTS public.user_passkeys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  credential_id text UNIQUE NOT NULL,
  public_key text NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  device_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.webauthn_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  challenge text NOT NULL,
  type text NOT NULL CHECK (type IN ('register', 'login')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_passkeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webauthn_challenges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own passkeys" ON public.user_passkeys;
CREATE POLICY "Users can view own passkeys" ON public.user_passkeys FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own passkeys" ON public.user_passkeys;
CREATE POLICY "Users can delete own passkeys" ON public.user_passkeys FOR DELETE USING (auth.uid() = user_id);
