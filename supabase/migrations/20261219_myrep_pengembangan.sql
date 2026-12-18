-- Pengembangan My REP: hasil FTW di server, peringatan pengawas, persetujuan absen, cek area, balasan tiket,
-- kode meeting rahasia, area per karyawan, iPeak, pengingat masa berlaku, dan laporan bulanan.
-- Jalankan sesudah 20261218_myrep_perbaiki_akses.sql. Aman dijalankan ulang.

-- ---------------------------------------------------------------- Bantuan
create or replace function public.myrep_nama_saya()
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce((select full_name from public.employees where id = auth.uid()),
                  (select display_name from public.profiles where user_id = auth.uid()), 'Admin');
$$;

-- Hari kerja (WITA). Hari baru dihitung mulai jam 04.00, jadi masuk shift malam yang lewat tengah malam tetap ikut hari shiftnya.
create or replace function public.myrep_hari_kerja(p timestamptz)
returns date language sql stable set search_path to 'public' as $$
  select ((p at time zone 'Asia/Makassar') - interval '4 hours')::date;
$$;

create or replace function public.myrep_absen_masuk(p_kind text, p_event text)
returns boolean language sql immutable set search_path to 'public' as $$
  select (coalesce(p_kind, '') || ' ' || coalesce(p_event, '')) !~* '(out|pulang)';
$$;

-- ---------------------------------------------------------------- 1. Hasil FTW (rumus sama dengan aplikasi HP)
create or replace function public.myrep_jam_tidur(p text)
returns int language sql immutable set search_path to 'public' as $$
  select case when upper(coalesce(p, '')) like '%KR 1%' then 1
              when upper(coalesce(p, '')) like '%LBH 9%' then 9
              else coalesce(substring(p from '\d{1,3}')::int, 6) end;
$$;

create or replace function public.myrep_fatigue(
  p_12 text, p_36 text, p_bangun text, p_obat boolean, p_masalah boolean, p_kirim timestamptz,
  out skor int, out hasil text, out sampai timestamptz)
language plpgsql stable set search_path to 'public' as $$
declare
  s12 int := public.myrep_jam_tidur(p_12);
  s36 int := public.myrep_jam_tidur(p_36);
  total int := s12 + s36;
  wita timestamp := p_kirim at time zone 'Asia/Makassar';
  bangun timestamp := wita;
  terjaga int; p1 int; p2 int;
begin
  if p_bangun ~ '^\s*([01]?\d|2[0-3]):[0-5]\d' then
    bangun := wita::date + substring(p_bangun from '\d{1,2}:\d{2}')::time;
    if bangun > wita then bangun := bangun - interval '1 day'; end if;
  end if;
  terjaga := least(48, greatest(0, floor(extract(epoch from wita - bangun) / 3600)))::int;
  p1 := case when s12 <= 1 then 20 when s12 = 2 then 16 when s12 = 3 then 12 when s12 = 4 then 8 when s12 = 5 then 6 when s12 = 6 then 3 else 0 end;
  p2 := case when total <= 7 then 8 when total >= 14 then 1 else 15 - total end;
  skor := p1 + p2 + greatest(0, terjaga - total);
  if s12 < 6 or skor >= 9 or coalesce(p_obat, false) or coalesce(p_masalah, false) then
    hasil := 'TIDAK FIT'; sampai := p_kirim;
  else
    hasil := case when skor >= 7 then 'PANTAU' else 'FIT' end;
    sampai := p_kirim + make_interval(hours => least(24, greatest(0, s36 + 9 - (p1 + p2) - terjaga)));
  end if;
end $$;

alter table public.ftw_submissions
  add column if not exists fatigue_score int,
  add column if not exists fit_result text,
  add column if not exists fit_until timestamptz;

create or replace function public.myrep_ftw_hitung()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.submitted_at is null or new.submitted_at > now() + interval '10 minutes' then new.submitted_at := now(); end if;
  select f.skor, f.hasil, f.sampai into new.fatigue_score, new.fit_result, new.fit_until
  from public.myrep_fatigue(new.sleep_12h, new.sleep_36h, new.wake_time, new.drowsy_meds, new.has_problem, new.submitted_at) f;
  return new;
end $$;
drop trigger if exists myrep_ftw_hitung on public.ftw_submissions;
create trigger myrep_ftw_hitung before insert on public.ftw_submissions for each row execute function public.myrep_ftw_hitung();

update public.ftw_submissions t set (fatigue_score, fit_result, fit_until) =
  (select f.skor, f.hasil, f.sampai from public.myrep_fatigue(t.sleep_12h, t.sleep_36h, t.wake_time, t.drowsy_meds, t.has_problem, t.submitted_at) f)
where t.fit_result is null;

-- ---------------------------------------------------------------- 2. Peringatan dan tindak lanjut
create table if not exists public.myrep_alerts (
  id uuid primary key default gen_random_uuid(),
  jenis text not null,
  tingkat text not null default 'TINGGI',
  source_table text not null,
  source_id uuid not null,
  employee_id uuid references public.employees(id) on delete cascade,
  judul text not null,
  rincian text,
  status text not null default 'BARU' check (status in ('BARU', 'DIPROSES', 'SELESAI')),
  tindak_lanjut text,
  handled_by uuid,
  handled_by_name text,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (source_table, source_id)
);
create index if not exists myrep_alerts_status_idx on public.myrep_alerts (status, created_at desc);
alter table public.myrep_alerts enable row level security;
revoke all on public.myrep_alerts from anon, authenticated;
grant select, update (status, tindak_lanjut) on public.myrep_alerts to authenticated;
drop policy if exists "baca_alerts_pengawas" on public.myrep_alerts;
drop policy if exists "ubah_alerts_pengawas" on public.myrep_alerts;
create policy "baca_alerts_pengawas" on public.myrep_alerts for select to authenticated using (public.is_myrep_admin());
create policy "ubah_alerts_pengawas" on public.myrep_alerts for update to authenticated
  using (public.is_myrep_admin()) with check (public.is_myrep_admin());

create or replace function public.myrep_cap_penangan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  new.handled_by := auth.uid();
  new.handled_by_name := public.myrep_nama_saya();
  new.handled_at := now();
  return new;
end $$;
drop trigger if exists myrep_alerts_cap on public.myrep_alerts;
create trigger myrep_alerts_cap before update on public.myrep_alerts for each row execute function public.myrep_cap_penangan();

create or replace function public.myrep_beri_peringatan(
  p_jenis text, p_tingkat text, p_tabel text, p_id uuid, p_emp uuid, p_judul text, p_rincian text)
returns void language sql security definer set search_path to 'public' as $$
  insert into public.myrep_alerts (jenis, tingkat, source_table, source_id, employee_id, judul, rincian)
  values (p_jenis, p_tingkat, p_tabel, p_id, p_emp, p_judul, nullif(left(p_rincian, 600), ''))
  on conflict (source_table, source_id) do nothing;
$$;

-- ---------------------------------------------------------------- 3 & 5. Cek area dan persetujuan absen
alter table public.attendance_events
  add column if not exists in_area boolean,
  add column if not exists review_status text,
  add column if not exists review_reason text,
  add column if not exists review_note text,
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_by_name text,
  add column if not exists reviewed_at timestamptz;

-- Titik di dalam Polygon / MultiPolygon GeoJSON (koordinat [lng, lat]); lubang ikut dihitung.
create or replace function public.myrep_titik_di_area(g jsonb, lat double precision, lng double precision)
returns boolean language plpgsql immutable set search_path to 'public' as $$
declare
  polis jsonb := case when g->>'type' = 'Polygon' then jsonb_build_array(g->'coordinates') else g->'coordinates' end;
  poli jsonb; ring jsonb; n int; i int; j int; dalam boolean;
  xi double precision; yi double precision; xj double precision; yj double precision;
begin
  if lat is null or lng is null or jsonb_typeof(polis) is distinct from 'array' then return false; end if;
  for poli in select value from jsonb_array_elements(polis) loop
    dalam := false;
    for ring in select value from jsonb_array_elements(poli) loop
      n := jsonb_array_length(ring); j := n - 1;
      for i in 0 .. n - 1 loop
        xi := (ring->i->>0)::double precision; yi := (ring->i->>1)::double precision;
        xj := (ring->j->>0)::double precision; yj := (ring->j->>1)::double precision;
        if (yi > lat) <> (yj > lat) and lng < (xj - xi) * (lat - yi) / (yj - yi) + xi then dalam := not dalam; end if;
        j := i;
      end loop;
    end loop;
    if dalam then return true; end if;
  end loop;
  return false;
end $$;

-- Area aktif milik karyawan yang memuat titik ini. Karyawan tanpa pengaturan area boleh di semua area aktif.
create or replace function public.myrep_area_dari(p_emp uuid, p_lat double precision, p_lng double precision, p_utama uuid)
returns uuid language sql stable security definer set search_path to 'public' as $$
  select w.id from public.work_areas w
  where w.active
    and (exists (select 1 from public.employee_areas e where e.employee_id = p_emp and e.area_id = w.id)
         or not exists (select 1 from public.employee_areas e where e.employee_id = p_emp))
    and public.myrep_titik_di_area(w.boundary_geojson, p_lat, p_lng)
  order by (w.id = p_utama) desc nulls last, w.name
  limit 1;
$$;

create or replace function public.my_work_areas()
returns table(id uuid, code text, name text, boundary_geojson jsonb)
language sql stable security definer set search_path to 'public' as $$
  select w.id, w.code, w.name, w.boundary_geojson
  from public.work_areas w
  where w.active
    and (exists (select 1 from public.employee_areas e where e.employee_id = auth.uid() and e.area_id = w.id)
         or not exists (select 1 from public.employee_areas e where e.employee_id = auth.uid()));
$$;

-- Absen tetap tersimpan; yang bermasalah hanya ditandai, supaya HP tidak mengulang kirim terus dan pengawas bisa memutuskan.
create or replace function public.myrep_absen_periksa()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  jam timestamptz := coalesce(new.client_time, now());
  area uuid; ftw text; alasan text[] := '{}';
begin
  new.review_status := null; new.review_reason := null; new.review_note := null;
  new.reviewed_by := null; new.reviewed_by_name := null; new.reviewed_at := null;
  new.created_at := now();
  area := public.myrep_area_dari(new.employee_id, new.latitude, new.longitude, new.area_id);
  new.in_area := area is not null;
  if area is not null then new.area_id := area; end if;
  if new.is_mocked then
    new.status := 'flagged'; alasan := alasan || 'Lokasi palsu (Fake GPS)'::text;
  elsif not new.in_area then
    new.status := 'flagged'; alasan := alasan || 'Titik di luar area kerja'::text;
  end if;
  if public.myrep_absen_masuk(new.kind, new.event_type) then
    select f.fit_result into ftw from public.ftw_submissions f
    where f.employee_id = new.employee_id and f.submitted_at between jam - interval '14 hours' and jam + interval '3 hours'
    order by f.submitted_at desc limit 1;
    if ftw = 'TIDAK FIT' then alasan := alasan || 'Masuk kerja dengan hasil FTW TIDAK FIT'::text; end if;
  end if;
  if cardinality(alasan) > 0 then
    new.review_status := 'PERLU';
    new.review_reason := array_to_string(alasan, '; ');
  end if;
  return new;
end $$;
drop trigger if exists myrep_absen_periksa on public.attendance_events;
create trigger myrep_absen_periksa before insert on public.attendance_events for each row execute function public.myrep_absen_periksa();

create or replace function public.myrep_absen_peringatan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.review_status = 'PERLU' then
    perform public.myrep_beri_peringatan('ABSEN', 'TINGGI', 'attendance_events', new.id, new.employee_id,
      'Absen perlu persetujuan pengawas', new.review_reason);
  end if;
  return null;
end $$;
drop trigger if exists myrep_absen_peringatan on public.attendance_events;
create trigger myrep_absen_peringatan after insert or update of review_status on public.attendance_events
  for each row execute function public.myrep_absen_peringatan();

create or replace function public.myrep_ftw_peringatan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.fit_result = 'FIT' or lower(coalesce(new.onsite, 'true')) in ('false', 'offsite') then return null; end if;
  perform public.myrep_beri_peringatan('FTW', case when new.fit_result = 'TIDAK FIT' then 'TINGGI' else 'SEDANG' end,
    'ftw_submissions', new.id, new.employee_id, 'FTW: ' || new.fit_result,
    concat_ws('; ', 'Skor ' || new.fatigue_score, 'tidur 12 jam: ' || new.sleep_12h,
      case when new.drowsy_meds then 'minum obat yang membuat kantuk' end,
      case when new.has_problem then 'ada masalah yang mengganggu' end, new.unit));
  -- FTW yang baru sampai setelah absen masuk (HP sempat offline) tetap menandai absennya.
  if new.fit_result = 'TIDAK FIT' then
    update public.attendance_events a
    set review_status = 'PERLU', review_reason = 'Masuk kerja dengan hasil FTW TIDAK FIT'
    where a.employee_id = new.employee_id and a.review_status is null
      and public.myrep_absen_masuk(a.kind, a.event_type)
      and coalesce(a.client_time, a.created_at) between new.submitted_at - interval '3 hours' and new.submitted_at + interval '14 hours';
  end if;
  return null;
end $$;
drop trigger if exists myrep_ftw_peringatan on public.ftw_submissions;
create trigger myrep_ftw_peringatan after insert on public.ftw_submissions for each row execute function public.myrep_ftw_peringatan();

create or replace function public.myrep_p2h_peringatan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if upper(new.condition_status) <> 'LAYAK' then
    perform public.myrep_beri_peringatan('P2H', 'TINGGI', 'p2h_reports', new.id, new.employee_id,
      'Unit ' || new.unit_code || ': ' || replace(new.condition_status, '_', ' '), new.notes);
  end if;
  return null;
end $$;
drop trigger if exists myrep_p2h_peringatan on public.p2h_reports;
create trigger myrep_p2h_peringatan after insert on public.p2h_reports for each row execute function public.myrep_p2h_peringatan();

create or replace function public.myrep_sap_peringatan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    if lower(new.severity) = 'tinggi' and upper(new.status) <> 'CLOSED' then
      perform public.myrep_beri_peringatan('SAP', 'TINGGI', 'sap_reports', new.id, new.employee_id,
        'Bahaya risiko tinggi di ' || new.location, new.description);
    end if;
  elsif upper(new.status) = 'CLOSED' and upper(old.status) <> 'CLOSED' then
    update public.myrep_alerts set status = 'SELESAI',
      tindak_lanjut = coalesce(tindak_lanjut, 'Laporan SAP ditutup' || coalesce(': ' || new.closeout_note, ''))
    where source_table = 'sap_reports' and source_id = new.id and status <> 'SELESAI';
  end if;
  return null;
end $$;
drop trigger if exists myrep_sap_peringatan on public.sap_reports;
create trigger myrep_sap_peringatan after insert or update of status on public.sap_reports for each row execute function public.myrep_sap_peringatan();

-- Keputusan pengawas atas absen yang ditandai. Tidak bisa memutuskan absen sendiri.
create or replace function public.tinjau_absen(p_id uuid, p_setuju boolean, p_catatan text default null)
returns text language plpgsql security definer set search_path to 'public' as $$
declare pemilik uuid; hasil text := case when p_setuju then 'DISETUJUI' else 'DITOLAK' end;
begin
  if not public.is_myrep_admin() then raise exception 'Hanya pengawas yang bisa memutuskan absen.'; end if;
  if p_setuju is null then raise exception 'Keputusan belum diisi.'; end if;
  select employee_id into pemilik from public.attendance_events where id = p_id and review_status is not null for update;
  if not found then raise exception 'Absen ini tidak perlu persetujuan.'; end if;
  if pemilik = auth.uid() then raise exception 'Absen sendiri harus diputuskan pengawas lain.'; end if;
  update public.attendance_events set review_status = hasil, review_note = nullif(trim(p_catatan), ''),
    reviewed_by = auth.uid(), reviewed_by_name = public.myrep_nama_saya(), reviewed_at = now() where id = p_id;
  update public.myrep_alerts set status = 'SELESAI', tindak_lanjut = concat_ws(': ', initcap(hasil), nullif(trim(p_catatan), ''))
    where source_table = 'attendance_events' and source_id = p_id;
  return hasil;
end $$;

-- ---------------------------------------------------------------- 7. Balasan Service Desk, Car Pooling, Breakdown
create or replace function public.myrep_layanan_cap()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    new.status := tg_argv[0]; new.reply := null; new.handled_by_name := null; new.handled_at := null;
  else
    new.handled_by_name := public.myrep_nama_saya(); new.handled_at := now();
  end if;
  return new;
end $$;

do $$
declare t text; awal text;
begin
  foreach t in array array['service_desk_tickets', 'car_pooling_orders', 'breakdown_reports'] loop
    awal := case when t = 'car_pooling_orders' then 'REQUESTED' else 'OPEN' end;
    execute format('alter table public.%I add column if not exists reply text, add column if not exists handled_by_name text, add column if not exists handled_at timestamptz', t);
    execute format('revoke update on public.%I from anon, authenticated', t);
    execute format('grant update (status, reply) on public.%I to authenticated', t);
    execute format('drop policy if exists "tanggapi_admin_myrep" on public.%I', t);
    execute format('create policy "tanggapi_admin_myrep" on public.%I for update to authenticated using (public.is_myrep_admin()) with check (public.is_myrep_admin())', t);
    execute format('drop trigger if exists myrep_layanan_cap on public.%I', t);
    execute format('create trigger myrep_layanan_cap before insert or update on public.%I for each row execute function public.myrep_layanan_cap(%L)', t, awal);
  end loop;
end $$;

-- ---------------------------------------------------------------- 8. Meeting: hanya pengawas yang membuat, kode disimpan terpisah
create table if not exists public.meeting_codes (
  meeting_id uuid primary key references public.meetings(id) on delete cascade,
  code text not null
);
create table if not exists public.meeting_code_tries (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  salah int not null default 0,
  primary key (meeting_id, employee_id)
);
alter table public.meeting_codes enable row level security;
alter table public.meeting_code_tries enable row level security;
revoke all on public.meeting_codes, public.meeting_code_tries from anon, authenticated;
grant select on public.meeting_codes to authenticated;
drop policy if exists "baca_kode_pengawas" on public.meeting_codes;
create policy "baca_kode_pengawas" on public.meeting_codes for select to authenticated using (public.is_myrep_admin());

create or replace function public.myrep_simpan_kode_meeting()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.meeting_codes (meeting_id, code)
  values (new.id, coalesce(nullif(trim(new.attendance_code), ''), lpad((floor(random() * 10000))::int::text, 4, '0')))
  on conflict (meeting_id) do nothing;
  update public.meetings set attendance_code = null where id = new.id;
  return null;
end $$;
alter table public.meetings alter column attendance_code drop default;
drop trigger if exists myrep_simpan_kode_meeting on public.meetings;
create trigger myrep_simpan_kode_meeting after insert on public.meetings for each row execute function public.myrep_simpan_kode_meeting();

insert into public.meeting_codes (meeting_id, code)
  select id, attendance_code from public.meetings where nullif(trim(attendance_code), '') is not null on conflict do nothing;
update public.meetings set attendance_code = null where attendance_code is not null;

revoke update on public.meetings from anon, authenticated;
drop policy if exists "buat_meetings_myrep" on public.meetings;
drop policy if exists "hapus_meetings_myrep" on public.meetings;
create policy "buat_meetings_myrep" on public.meetings for insert to authenticated with check (public.is_myrep_admin());
create policy "hapus_meetings_myrep" on public.meetings for delete to authenticated using (public.is_myrep_admin());
drop policy if exists "isi_hadir_meeting_myrep" on public.meeting_attendances;
create policy "isi_hadir_meeting_myrep" on public.meeting_attendances for insert to authenticated with check (public.is_myrep_admin());

create or replace function public.hadir_meeting(p_meeting uuid, p_kode text, p_lat double precision, p_lng double precision)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare benar text; gagal int;
begin
  if not exists (select 1 from public.employees where id = auth.uid()) then
    return jsonb_build_object('ok', false, 'pesan', 'Akun ini bukan karyawan My REP.');
  end if;
  select code into benar from public.meeting_codes where meeting_id = p_meeting;
  if benar is null then return jsonb_build_object('ok', false, 'pesan', 'Meeting tidak ditemukan.'); end if;
  if exists (select 1 from public.meeting_attendances where meeting_id = p_meeting and employee_id = auth.uid()) then
    return jsonb_build_object('ok', true, 'pesan', 'Anda sudah tercatat hadir.');
  end if;
  insert into public.meeting_code_tries (meeting_id, employee_id) values (p_meeting, auth.uid()) on conflict do nothing;
  select salah into gagal from public.meeting_code_tries where meeting_id = p_meeting and employee_id = auth.uid() for update;
  if gagal >= 10 then
    return jsonb_build_object('ok', false, 'pesan', 'Terlalu banyak kode salah. Minta pengawas mencatat kehadiran Anda.');
  end if;
  if upper(trim(coalesce(p_kode, ''))) <> upper(trim(benar)) then
    update public.meeting_code_tries set salah = salah + 1 where meeting_id = p_meeting and employee_id = auth.uid();
    return jsonb_build_object('ok', false, 'pesan', 'Kode presensi salah!');
  end if;
  if public.myrep_area_dari(auth.uid(), p_lat, p_lng, null) is null then
    return jsonb_build_object('ok', false, 'pesan', 'Anda berada di luar area kerja yang ditentukan.');
  end if;
  insert into public.meeting_attendances (meeting_id, employee_id) values (p_meeting, auth.uid()) on conflict do nothing;
  return jsonb_build_object('ok', true, 'pesan', 'Presensi meeting tercatat.');
end $$;

-- ---------------------------------------------------------------- 9. Area per karyawan dan peran di My REP
create or replace function public.atur_area_karyawan(p_karyawan uuid[], p_area uuid[])
returns int language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_myrep_admin() then raise exception 'Hanya admin My REP yang bisa mengatur area.'; end if;
  delete from public.employee_areas where employee_id = any(p_karyawan);
  insert into public.employee_areas (employee_id, area_id)
    select distinct e, a from unnest(p_karyawan) e cross join unnest(coalesce(p_area, '{}')) a;
  return cardinality(p_karyawan);
end $$;

-- Peran pengawas membuka data semua karyawan, jadi hanya Admin website yang boleh mengubahnya.
create or replace function public.atur_peran_myrep(p_karyawan uuid, p_peran text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from public.profiles where user_id = auth.uid() and role = 'admin') then
    raise exception 'Hanya Admin website yang bisa mengubah peran.';
  end if;
  if p_peran is null or p_peran not in ('employee', 'supervisor', 'she', 'hr') then raise exception 'Peran tidak dikenal.'; end if;
  update public.employees set role = p_peran where id = p_karyawan and lower(coalesce(role, '')) <> 'admin';
  if not found then raise exception 'Peran karyawan ini tidak bisa diubah.'; end if;
end $$;

-- ---------------------------------------------------------------- 10. iPeak
create table if not exists public.ipeak_materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  url text check (url is null or url ~* '^https?://'),
  training_name text,
  pass_score int not null default 70 check (pass_score between 0 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.ipeak_questions (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.ipeak_materials(id) on delete cascade,
  urut int not null default 1,
  question text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  answer int not null check (answer >= 0)
);
create table if not exists public.ipeak_results (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.ipeak_materials(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  score int not null,
  passed boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists ipeak_results_idx on public.ipeak_results (employee_id, material_id);
create index if not exists ipeak_questions_idx on public.ipeak_questions (material_id, urut);
alter table public.ipeak_materials enable row level security;
alter table public.ipeak_questions enable row level security;
alter table public.ipeak_results enable row level security;
revoke all on public.ipeak_materials, public.ipeak_questions, public.ipeak_results from anon, authenticated;
grant select, insert, update, delete on public.ipeak_materials, public.ipeak_questions to authenticated;
grant select on public.ipeak_results to authenticated;
drop policy if exists "baca_ipeak" on public.ipeak_materials;
drop policy if exists "kelola_ipeak" on public.ipeak_materials;
drop policy if exists "kelola_soal_ipeak" on public.ipeak_questions;
drop policy if exists "baca_hasil_ipeak" on public.ipeak_results;
create policy "baca_ipeak" on public.ipeak_materials for select to authenticated using (active or public.is_myrep_admin());
create policy "kelola_ipeak" on public.ipeak_materials for all to authenticated using (public.is_myrep_admin()) with check (public.is_myrep_admin());
-- Kunci jawaban ada di tabel soal, jadi karyawan mengambil soal lewat ipeak_soal().
create policy "kelola_soal_ipeak" on public.ipeak_questions for all to authenticated using (public.is_myrep_admin()) with check (public.is_myrep_admin());
create policy "baca_hasil_ipeak" on public.ipeak_results for select to authenticated using (employee_id = auth.uid() or public.is_myrep_admin());

create or replace function public.ipeak_soal(p_material uuid)
returns table(id uuid, question text, options jsonb)
language sql stable security definer set search_path to 'public' as $$
  select q.id, q.question, q.options from public.ipeak_questions q
  join public.ipeak_materials m on m.id = q.material_id and m.active
  where q.material_id = p_material and auth.uid() is not null order by q.urut, q.id;
$$;

create or replace function public.ipeak_kirim(p_material uuid, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare n int; b int; nilai int; batas int;
begin
  if not exists (select 1 from public.employees where id = auth.uid()) then raise exception 'Akun ini bukan karyawan My REP.'; end if;
  select pass_score into batas from public.ipeak_materials where id = p_material and active;
  if not found then raise exception 'Materi tidak ditemukan.'; end if;
  select count(*), count(*) filter (where p_jawaban->>(q.id::text) = q.answer::text) into n, b
    from public.ipeak_questions q where q.material_id = p_material;
  nilai := case when n = 0 then 100 else floor(100.0 * b / n)::int end;
  insert into public.ipeak_results (material_id, employee_id, score, passed) values (p_material, auth.uid(), nilai, nilai >= batas);
  return jsonb_build_object('skor', nilai, 'lulus', nilai >= batas, 'benar', b, 'jumlah', n, 'batas', batas);
end $$;

-- ---------------------------------------------------------------- 11. Pengingat masa berlaku di HP
create or replace function public.pengingat_saya(p_hari int default 60)
returns table(jenis text, tanggal date, sisa int)
language sql stable security definer set search_path to 'public' as $$
  with saya as (select lower(trim(employee_no)) no from public.employees where id = auth.uid()),
  kini as (select (now() at time zone 'Asia/Makassar')::date d),
  lisensi as (
    select k.nama, max(left(d.data->>k.nama, 10)::date) tgl
    from public.app_data d cross join saya
    cross join (values ('Simper'), ('Simpol'), ('Authority'), ('HighRisk'), ('Escorting'), ('PowerTools')) k(nama)
    where d.module = 'Data_Karyawan' and lower(trim(d.data->>'Amodi')) = saya.no
      and d.data->>k.nama ~ '^\d{4}-\d{2}-\d{2}' and pg_input_is_valid(left(d.data->>k.nama, 10), 'date')
    group by k.nama)
  select upper(case when l.nama = 'HighRisk' then 'High Risk' when l.nama = 'PowerTools' then 'Power Tools' else l.nama end), l.tgl, l.tgl - kini.d
    from lisensi l cross join kini where l.tgl - kini.d <= p_hari
  union all
  select 'MCU ' || extract(year from kini.d)::int, null::date, null::int
    from kini cross join saya
    where exists (select 1 from public.app_data d where d.module = 'Data_Dokumen' and lower(trim(d.data->>'AMODI')) = saya.no)
      and not exists (select 1 from public.app_data d where d.module = 'Data_Dokumen' and lower(trim(d.data->>'AMODI')) = saya.no
        and coalesce(trim(d.data->>('MCU ' || extract(year from kini.d)::int)), '') <> '')
  order by 3 nulls last;
$$;

-- ---------------------------------------------------------------- 12. Laporan bulanan per departemen
create table if not exists public.myrep_monthly_reports (
  periode text primary key check (periode ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.myrep_monthly_reports enable row level security;
revoke all on public.myrep_monthly_reports from anon, authenticated;
grant select on public.myrep_monthly_reports to authenticated;
drop policy if exists "baca_laporan_pengawas" on public.myrep_monthly_reports;
create policy "baca_laporan_pengawas" on public.myrep_monthly_reports for select to authenticated using (public.is_myrep_admin());

-- Fungsi dalam (tanpa cek akses) untuk jadwal otomatis; aplikasi memakai laporan_myrep().
create or replace function public.myrep_hitung_laporan(p_periode text)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with batas as (select to_date(p_periode || '-01', 'YYYY-MM-DD') a, (to_date(p_periode || '-01', 'YYYY-MM-DD') + interval '1 month')::date b),
  dk as (select distinct on (lower(trim(data->>'Amodi'))) lower(trim(data->>'Amodi')) no, data->>'Jabatan' jabatan
         from public.app_data where module = 'Data_Karyawan' and coalesce(trim(data->>'Amodi'), '') <> ''),
  emp as (select e.id, coalesce(nullif(upper(trim(e.department)), ''), 'LAINNYA') dept, lower(trim(e.employee_no)) no,
            coalesce(dk.jabatan, e.position, '') ~* '(operator|driver)' unit
          from public.employees e left join dk on dk.no = lower(trim(e.employee_no)) where e.active),
  masuk as (select distinct a.employee_id, public.myrep_hari_kerja(coalesce(a.client_time, a.created_at)) h
            from public.attendance_events a, batas
            where public.myrep_absen_masuk(a.kind, a.event_type)
              and ((a.status not in ('flagged', 'rejected') and coalesce(a.review_status, '') <> 'DITOLAK') or a.review_status = 'DISETUJUI')
              and public.myrep_hari_kerja(coalesce(a.client_time, a.created_at)) >= batas.a
              and public.myrep_hari_kerja(coalesce(a.client_time, a.created_at)) < batas.b),
  ftw as (select f.employee_id, public.myrep_hari_kerja(f.submitted_at) h, f.fit_result
          from public.ftw_submissions f, batas where public.myrep_hari_kerja(f.submitted_at) >= batas.a and public.myrep_hari_kerja(f.submitted_at) < batas.b),
  p2h as (select p.employee_id, public.myrep_hari_kerja(p.submitted_at) h, upper(p.condition_status) c
          from public.p2h_reports p, batas where public.myrep_hari_kerja(p.submitted_at) >= batas.a and public.myrep_hari_kerja(p.submitted_at) < batas.b),
  sap as (select s.employee_id, upper(s.status) st, s.due_date
          from public.sap_reports s, batas where public.myrep_hari_kerja(s.submitted_at) >= batas.a and public.myrep_hari_kerja(s.submitted_at) < batas.b),
  kode as (select lower(trim(d.data->>'AMODI')) no, upper(trim(j.value)) k
           from public.app_data d cross join lateral jsonb_each_text(d.data) j
           where d.module = 'Data_Absensi' and d.data->>'Periode' = p_periode and j.key ~ '^\d{1,2}$' and trim(j.value) <> ''),
  baris as (
    select e.dept, count(*) karyawan,
      sum((select count(*) from masuk m where m.employee_id = e.id)) hari_hadir,
      sum((select count(*) from masuk m where m.employee_id = e.id and exists (select 1 from ftw f where f.employee_id = e.id and f.h = m.h))) hari_ftw,
      sum((select count(*) from ftw f where f.employee_id = e.id)) ftw,
      sum((select count(*) from ftw f where f.employee_id = e.id and f.fit_result = 'TIDAK FIT')) tidak_fit,
      sum((select count(*) from ftw f where f.employee_id = e.id and f.fit_result = 'PANTAU')) pantau,
      sum(case when e.unit then (select count(*) from masuk m where m.employee_id = e.id) else 0 end) hari_unit,
      sum(case when e.unit then (select count(*) from masuk m where m.employee_id = e.id and exists (select 1 from p2h p where p.employee_id = e.id and p.h = m.h)) else 0 end) hari_p2h,
      sum((select count(*) from p2h p where p.employee_id = e.id)) p2h,
      sum((select count(*) from p2h p where p.employee_id = e.id and p.c <> 'LAYAK')) p2h_tidak_layak,
      sum((select count(*) from sap s where s.employee_id = e.id)) sap,
      count(*) filter (where exists (select 1 from sap s where s.employee_id = e.id)) pelapor_sap,
      sum((select count(*) from sap s where s.employee_id = e.id and s.st = 'CLOSED')) sap_selesai,
      sum((select count(*) from sap s where s.employee_id = e.id and s.st <> 'CLOSED' and s.due_date < (now() at time zone 'Asia/Makassar')::date)) sap_terlambat,
      sum((select count(*) from kode k where k.no = e.no and k.k in ('W','M','OFF','P1','C','L'))) atr_hadir,
      sum((select count(*) from kode k where k.no = e.no and k.k in ('W','M','OFF','P1','P2','S','A','C','L','SC'))) atr_total
    from emp e group by e.dept)
  select coalesce(jsonb_agg(to_jsonb(b) order by b.dept), '[]') from baris b;
$$;

create or replace function public.laporan_myrep(p_periode text)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_myrep_admin() then raise exception 'Hanya pengawas yang bisa melihat laporan ini.'; end if;
  if p_periode !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Periode tidak valid.'; end if;
  return public.myrep_hitung_laporan(p_periode);
end $$;

create or replace function public.myrep_simpan_laporan_bulan_lalu()
returns void language sql security definer set search_path to 'public' as $$
  insert into public.myrep_monthly_reports (periode, data)
  select p, public.myrep_hitung_laporan(p)
  from (select to_char((now() at time zone 'Asia/Makassar') - interval '1 month', 'YYYY-MM') p) x
  on conflict (periode) do update set data = excluded.data, created_at = now();
$$;

-- Tanggal 5 pukul 04.00 WITA, sesudah matriks absensi bulan lalu biasanya selesai dilengkapi.
select cron.schedule('laporan-myrep-bulanan', '0 20 4 * *', 'select public.myrep_simpan_laporan_bulan_lalu()');

-- ---------------------------------------------------------------- Hak menjalankan fungsi
do $$
declare f record;
begin
  for f in select p.oid::regprocedure nama, p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace and (p.proname like 'myrep\_%'
      or p.proname in ('my_work_areas', 'tinjau_absen', 'hadir_meeting', 'atur_area_karyawan', 'atur_peran_myrep', 'ipeak_soal', 'ipeak_kirim', 'pengingat_saya', 'laporan_myrep'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.nama);
    -- Fungsi berawalan myrep_ hanya dipakai di dalam database.
    if f.proname not like 'myrep\_%' then execute format('grant execute on function %s to authenticated', f.nama); end if;
  end loop;
end $$;
