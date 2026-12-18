-- Sudah diterapkan di Supabase pada 18 Desember 2026 (myrep_kolom_kesehatan_p2h). Aman dijalankan ulang.
-- Jalankan sesudah 20261217_myrep_tabel.sql.
-- Kolom yang dipakai aplikasi HP tetapi belum ada: status kesehatan, waktu periksa, dan waktu kirim P2H.
alter table public.health_records add column if not exists fit_status text;
alter table public.health_records add column if not exists checked_at timestamptz;
update public.health_records set checked_at = coalesce(created_at, now()) where checked_at is null;
update public.health_records
  set fit_status = case when coalesce(has_symptoms,false) or coalesce(chest_pain,false) or coalesce(shortness_of_breath,false)
    or coalesce(heartburn,false) or coalesce(cold_sweat,false) then 'PERLU_PEMERIKSAAN' else 'FIT' end
  where fit_status is null;
alter table public.health_records alter column checked_at set default now(), alter column checked_at set not null;

alter table public.p2h_reports add column if not exists submitted_at timestamptz;
update public.p2h_reports set submitted_at = coalesce(created_at, now()) where submitted_at is null;
alter table public.p2h_reports alter column submitted_at set default now(), alter column submitted_at set not null;

notify pgrst, 'reload schema';
