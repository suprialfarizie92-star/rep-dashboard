-- My REP lanjutan: foto kerusakan, jadwal rooster di HP, notifikasi, dan induksi -> onboarding.
-- Aman dijalankan ulang. Notifikasi web memakai Edge Function `kirim-notifikasi` (verify_jwt = false, memeriksa rahasianya sendiri).

-- ---------------------------------------------------------------- 1. Foto kerusakan P2H dan Breakdown
alter table public.p2h_reports add column if not exists photo text;
alter table public.breakdown_reports add column if not exists photo text;
-- Penanda foto, supaya daftar bisa dimuat tanpa mengambil fotonya.
alter table public.p2h_reports add column if not exists ada_foto boolean generated always as (photo is not null) stored;
alter table public.breakdown_reports add column if not exists ada_foto boolean generated always as (photo is not null) stored;
alter table public.p2h_reports drop constraint if exists p2h_photo_check;
alter table public.p2h_reports add constraint p2h_photo_check check (photo is null or (photo like 'data:image/%' and length(photo) < 1500000));
alter table public.breakdown_reports drop constraint if exists breakdown_photo_check;
alter table public.breakdown_reports add constraint breakdown_photo_check check (photo is null or (photo like 'data:image/%' and length(photo) < 1500000));

-- ---------------------------------------------------------------- 2. Notifikasi
create table if not exists public.myrep_notifikasi (
  id bigint generated always as identity primary key,
  employee_id uuid not null references public.employees(id) on delete cascade,
  judul text not null,
  isi text,
  dibaca_at timestamptz,
  web_diproses boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists myrep_notifikasi_milik on public.myrep_notifikasi (employee_id, created_at desc);
alter table public.myrep_notifikasi enable row level security;
revoke all on public.myrep_notifikasi from anon, authenticated;
grant select, update (dibaca_at) on public.myrep_notifikasi to authenticated;
drop policy if exists "notif_milik_sendiri" on public.myrep_notifikasi;
drop policy if exists "notif_tandai_dibaca" on public.myrep_notifikasi;
create policy "notif_milik_sendiri" on public.myrep_notifikasi for select to authenticated using (employee_id = auth.uid());
create policy "notif_tandai_dibaca" on public.myrep_notifikasi for update to authenticated using (employee_id = auth.uid()) with check (employee_id = auth.uid());

-- Penerima di HP. Android: kode acak (hanya sidiknya yang disimpan). Web/iPhone: alamat push dari browser.
create table if not exists public.myrep_notif_penerima (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  sidik text unique,
  endpoint text unique check (endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  p256dh text,
  auth text,
  terakhir_ambil timestamptz not null default now(),
  aktif_at timestamptz not null default now(),
  check ((sidik is null) <> (endpoint is null))
);
alter table public.myrep_notif_penerima enable row level security; -- tanpa policy: hanya lewat fungsi di bawah
revoke all on public.myrep_notif_penerima from anon, authenticated;

create or replace function public.myrep_sidik(p text)
returns text language sql immutable set search_path to 'public' as $$ select encode(extensions.digest(p, 'sha256'), 'hex') $$;

create or replace function public.notif_daftar_android(p_kode text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from public.employees where id = auth.uid()) then raise exception 'Akun ini bukan karyawan My REP.'; end if;
  if coalesce(p_kode, '') !~ '^[0-9a-f]{64}$' then raise exception 'Kode perangkat tidak valid.'; end if;
  insert into public.myrep_notif_penerima as p (employee_id, sidik) values (auth.uid(), public.myrep_sidik(p_kode))
  on conflict (sidik) do update set aktif_at = now(), employee_id = excluded.employee_id,
    terakhir_ambil = case when p.employee_id = excluded.employee_id then p.terakhir_ambil else now() end;
end $$;

create or replace function public.notif_daftar_web(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from public.employees where id = auth.uid()) then raise exception 'Akun ini bukan karyawan My REP.'; end if;
  if coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{80,100}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{16,40}$' or coalesce(length(p_endpoint), 9999) > 1000 then
    raise exception 'Data notifikasi tidak valid.'; end if;
  insert into public.myrep_notif_penerima (employee_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set aktif_at = now(), employee_id = excluded.employee_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

-- Dipanggil aplikasi Android di latar belakang. Tanpa login: pemegang kode acak 256-bit hanya menerima judul dan isi notifikasinya.
create or replace function public.notif_ambil(p_kode text)
returns table(id bigint, judul text, isi text)
language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
declare pen record;
begin
  select * into pen from public.myrep_notif_penerima p where p.sidik = public.myrep_sidik(p_kode) for update;
  if not found then return; end if;
  update public.myrep_notif_penerima p set terakhir_ambil = now(), aktif_at = now() where p.id = pen.id;
  return query select n.id, n.judul, n.isi from public.myrep_notifikasi n
    where n.employee_id = pen.employee_id and n.dibaca_at is null and n.created_at > greatest(pen.terakhir_ambil, now() - interval '3 days')
    order by n.created_at desc limit 5;
end $$;

-- Berhenti menerima (keluar akun). Pemegang kode atau alamat push hanya bisa melepas miliknya sendiri.
create or replace function public.notif_lepas(p_kunci text)
returns void language sql security definer set search_path to 'public' as $$
  delete from public.myrep_notif_penerima where sidik = public.myrep_sidik(p_kunci) or endpoint = p_kunci;
$$;

-- p_gabung: lewati bila masih ada notifikasi berjudul sama yang belum dibaca dalam 6 jam (mis. menambah banyak materi sekaligus).
create or replace function public.myrep_beri_notif(p_emp uuid[], p_judul text, p_isi text, p_gabung boolean default false)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.myrep_notifikasi (employee_id, judul, isi)
  select distinct e.id, left(p_judul, 120), nullif(left(p_isi, 400), '')
  from public.employees e where e.id = any(p_emp) and e.active
    and not (p_gabung and exists (select 1 from public.myrep_notifikasi n where n.employee_id = e.id and n.judul = left(p_judul, 120)
      and n.dibaca_at is null and n.created_at > now() - interval '6 hours'));
exception when others then raise warning 'Notifikasi gagal dibuat: %', sqlerrm; -- pekerjaan utamanya tidak boleh ikut gagal
end $$;

create or replace function public.myrep_notif_absen()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.review_status in ('DISETUJUI', 'DITOLAK') and new.review_status is distinct from old.review_status then
    perform public.myrep_beri_notif(array[new.employee_id], 'Absen Anda ' || lower(new.review_status),
      concat_ws('. ', 'Absen ' || to_char(coalesce(new.client_time, new.created_at) at time zone 'Asia/Makassar', 'DD/MM HH24:MI'), new.review_note));
  end if;
  return null;
end $$;
drop trigger if exists myrep_notif_absen on public.attendance_events;
create trigger myrep_notif_absen after update of review_status on public.attendance_events for each row execute function public.myrep_notif_absen();

create or replace function public.myrep_notif_layanan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status is distinct from old.status or new.reply is distinct from old.reply then
    perform public.myrep_beri_notif(array[new.employee_id],
      tg_argv[0] || ': ' || case new.status when 'PROGRESS' then 'sedang diproses' when 'CLOSED' then 'selesai' when 'DONE' then 'selesai'
        when 'APPROVED' then 'disetujui' when 'REJECTED' then 'ditolak' else 'ada balasan' end, new.reply);
  end if;
  return null;
end $$;
drop trigger if exists myrep_notif_layanan on public.service_desk_tickets;
drop trigger if exists myrep_notif_layanan on public.car_pooling_orders;
drop trigger if exists myrep_notif_layanan on public.breakdown_reports;
create trigger myrep_notif_layanan after update of status, reply on public.service_desk_tickets for each row execute function public.myrep_notif_layanan('Permintaan bantuan');
create trigger myrep_notif_layanan after update of status, reply on public.car_pooling_orders for each row execute function public.myrep_notif_layanan('Car Pooling');
create trigger myrep_notif_layanan after update of status, reply on public.breakdown_reports for each row execute function public.myrep_notif_layanan('Laporan Breakdown');

create or replace function public.myrep_notif_peringatan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.myrep_beri_notif(array(select e.id from public.employees e left join public.profiles p on p.user_id = e.id
      where e.id is distinct from new.employee_id and (p.role = 'admin' or lower(coalesce(e.role, '')) in ('admin', 'she', 'hr', 'supervisor'))),
    'Peringatan: ' || new.judul, concat_ws(': ', (select full_name from public.employees where id = new.employee_id), new.rincian));
  return null;
end $$;
drop trigger if exists myrep_notif_peringatan on public.myrep_alerts;
create trigger myrep_notif_peringatan after insert on public.myrep_alerts for each row execute function public.myrep_notif_peringatan();

-- Materi: yang sudah lulus Soal Induksi tidak perlu diberi tahu materi induksi baru.
create or replace function public.myrep_notif_materi()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.active and new.jenis <> 'SOAL_INDUKSI' and (tg_op = 'INSERT' or not old.active) then
    perform public.myrep_beri_notif(array(select e.id from public.employees e where new.jenis <> 'INDUKSI' or not exists (
        select 1 from public.ipeak_results r join public.ipeak_materials m on m.id = r.material_id and m.jenis = 'SOAL_INDUKSI' where r.employee_id = e.id and r.passed)),
      case when new.jenis = 'INDUKSI' then 'Materi induksi baru' else 'Materi Refresh K3LH baru' end, new.title, true);
  end if;
  return null;
end $$;
drop trigger if exists myrep_notif_materi on public.ipeak_materials;
create trigger myrep_notif_materi after insert or update of active on public.ipeak_materials for each row execute function public.myrep_notif_materi();

create or replace function public.myrep_notif_dokumen()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) then
    perform public.myrep_beri_notif(array(select id from public.employees), 'Sosialisasi baru perlu ditandatangani', new.title, true);
  end if;
  return null;
end $$;
drop trigger if exists myrep_notif_dokumen on public.signing_documents;
create trigger myrep_notif_dokumen after insert or update of active on public.signing_documents for each row execute function public.myrep_notif_dokumen();

create or replace function public.myrep_notif_meeting()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.myrep_beri_notif(array(select id from public.employees where id is distinct from new.created_by), 'Meeting baru: ' || new.title, new.organizer);
  return null;
end $$;
drop trigger if exists myrep_notif_meeting on public.meetings;
create trigger myrep_notif_meeting after insert on public.meetings for each row execute function public.myrep_notif_meeting();

-- Setiap pagi 07.00 WITA: masa berlaku SIMPER/lisensi yang tinggal 30, 14, 7, atau 1 hari, dan yang habis hari ini. Sekalian bersih-bersih.
create or replace function public.myrep_notif_harian()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record; kini date := (now() at time zone 'Asia/Makassar')::date;
begin
  for r in
    select e.id, k.nama, max(left(d.data->>k.nama, 10)::date) tgl
    from public.employees e join public.app_data d on d.module = 'Data_Karyawan' and lower(trim(d.data->>'Amodi')) = lower(trim(e.employee_no))
    cross join (values ('Simper'), ('Simpol'), ('Authority'), ('HighRisk'), ('Escorting'), ('PowerTools')) k(nama)
    where e.active and d.data->>k.nama ~ '^\d{4}-\d{2}-\d{2}' and pg_input_is_valid(left(d.data->>k.nama, 10), 'date')
    group by e.id, k.nama having max(left(d.data->>k.nama, 10)::date) - kini in (30, 14, 7, 1, 0)
  loop
    perform public.myrep_beri_notif(array[r.id],
      upper(case r.nama when 'HighRisk' then 'High Risk' when 'PowerTools' then 'Power Tools' else r.nama end) || case when r.tgl = kini then ' habis hari ini' else ' hampir habis' end,
      'Berlaku sampai ' || to_char(r.tgl, 'DD/MM/YYYY') || '. Segera urus perpanjangannya.');
  end loop;
  delete from public.myrep_notifikasi where created_at < now() - interval '90 days';
  delete from public.myrep_notif_penerima where aktif_at < now() - interval '90 days';
end $$;
select cron.schedule('notif-myrep-harian', '0 23 * * *', 'select public.myrep_notif_harian()');

-- Pengiriman ke web/iPhone. Rahasia pemanggil dan kunci VAPID dibuat otomatis dan disimpan di Vault.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'notif_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'notif_secret', 'Rahasia pemanggil Edge Function kirim-notifikasi (dibuat otomatis)');
  end if;
end $$;

create or replace function public.notif_server_rahasia()
returns text language sql stable security definer set search_path to 'vault', 'public' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'notif_secret';
$$;
-- Kunci VAPID yang tersimpan. Bila belum ada dan p_baru diisi, p_baru disimpan (sekali saja).
create or replace function public.notif_server_vapid(p_baru text default null)
returns text language plpgsql security definer set search_path to 'vault', 'public' as $$
declare v text;
begin
  perform pg_advisory_xact_lock(hashtext('notif_vapid'));
  select decrypted_secret into v from vault.decrypted_secrets where name = 'notif_vapid';
  if v is null and p_baru is not null then
    perform vault.create_secret(p_baru, 'notif_vapid', 'Kunci VAPID notifikasi web My REP (dibuat otomatis)');
    v := p_baru;
  end if;
  return v;
end $$;
-- Ambil antrean sekaligus menandainya, jadi satu notifikasi tidak terkirim dua kali.
create or replace function public.notif_server_antrean()
returns table(penerima uuid, endpoint text, p256dh text, auth text, judul text, isi text)
language sql security definer set search_path to 'public' as $$
  with n as (update public.myrep_notifikasi set web_diproses = true
    where not web_diproses and created_at > now() - interval '1 day' returning employee_id, judul, isi)
  select p.id, p.endpoint, p.p256dh, p.auth, n.judul, n.isi from n join public.myrep_notif_penerima p on p.employee_id = n.employee_id and p.endpoint is not null;
$$;
create or replace function public.notif_server_buang(p_id uuid[])
returns void language sql security definer set search_path to 'public' as $$ delete from public.myrep_notif_penerima where id = any(p_id) $$;

create or replace function public.myrep_notif_kirim_web()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from baru b join public.myrep_notif_penerima p on p.employee_id = b.employee_id and p.endpoint is not null) then
    perform net.http_post(url := 'https://kjbsmftecmltintlcfgc.supabase.co/functions/v1/kirim-notifikasi',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notif-secret', public.notif_server_rahasia()),
      body := '{}'::jsonb, timeout_milliseconds := 30000);
  end if;
  return null;
exception when others then raise warning 'Notifikasi web gagal dikirim: %', sqlerrm; return null;
end $$;
drop trigger if exists myrep_notif_kirim_web on public.myrep_notifikasi;
create trigger myrep_notif_kirim_web after insert on public.myrep_notifikasi referencing new table as baru for each statement execute function public.myrep_notif_kirim_web();

-- ---------------------------------------------------------------- 3. Jadwal rooster di HP
create table if not exists public.myrep_rooster (
  employee_id uuid not null references public.employees(id) on delete cascade,
  tanggal date not null,
  kode text not null,
  unit text,
  diterbitkan_at timestamptz not null default now(),
  primary key (employee_id, tanggal)
);
alter table public.myrep_rooster enable row level security;
revoke all on public.myrep_rooster from anon, authenticated;
grant select on public.myrep_rooster to authenticated;
drop policy if exists "rooster_milik_sendiri" on public.myrep_rooster;
create policy "rooster_milik_sendiri" on public.myrep_rooster for select to authenticated
  using (employee_id = auth.uid() or public.is_myrep_admin() or public.has_module_access('Rooster', 'read'));

-- p_baris: [{"nik": "...", "nama": "...", "unit": "...", "kode": ["S1", ...]}], kode pertama untuk tanggal p_dari. Mengganti semua jadwal pada rentang itu.
create or replace function public.terbitkan_rooster(p_dari date, p_sampai date, p_baris jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare kini date := (now() at time zone 'Asia/Makassar')::date; lama jsonb; berubah uuid[]; orang int; lewat jsonb;
begin
  if public.current_app_role() <> 'admin' and not public.has_module_access('Rooster', 'write') then raise exception 'Akun ini tidak punya izin mengubah Rooster.'; end if;
  if p_dari is null or p_sampai is null or p_sampai < p_dari or p_sampai - p_dari > 130 then raise exception 'Rentang tanggal tidak valid.'; end if;
  if coalesce(jsonb_array_length(p_baris), 0) = 0 then raise exception 'Rooster masih kosong.'; end if;
  perform pg_advisory_xact_lock(hashtext('myrep_rooster'));
  select coalesce(jsonb_object_agg(employee_id, isi), '{}') into lama from (
    select employee_id, string_agg(tanggal || kode || coalesce(unit, ''), ',' order by tanggal) isi from public.myrep_rooster
    where tanggal between greatest(p_dari, kini) and p_sampai group by employee_id) x;
  delete from public.myrep_rooster where tanggal between p_dari and p_sampai;
  insert into public.myrep_rooster (employee_id, tanggal, kode, unit)
  select distinct on (e.id, k.ke) e.id, p_dari + (k.ke - 1)::int, upper(k.kode), nullif(trim(b.value->>'unit'), '')
  from jsonb_array_elements(p_baris) b
  join public.employees e on lower(trim(e.employee_no)) = lower(trim(b.value->>'nik'))
  cross join lateral jsonb_array_elements_text(b.value->'kode') with ordinality k(kode, ke)
  where k.kode <> '' and p_dari + (k.ke - 1)::int <= p_sampai;
  select count(distinct employee_id) into orang from public.myrep_rooster where tanggal between p_dari and p_sampai;
  select coalesce(jsonb_agg(b.value->>'nama'), '[]') into lewat from jsonb_array_elements(p_baris) b
    where not exists (select 1 from public.employees e where lower(trim(e.employee_no)) = lower(trim(b.value->>'nik')));
  select array_agg(employee_id) into berubah from (
    select employee_id, string_agg(tanggal || kode || coalesce(unit, ''), ',' order by tanggal) isi from public.myrep_rooster
    where tanggal between greatest(p_dari, kini) and p_sampai group by employee_id) x
    where x.isi is distinct from lama->>(x.employee_id::text);
  perform public.myrep_beri_notif(berubah, 'Jadwal kerja Anda diperbarui', 'Lihat menu Jadwal Kerja di My REP.', true);
  return jsonb_build_object('orang', orang, 'berubah', coalesce(array_length(berubah, 1), 0), 'tidak_cocok', lewat);
end $$;

-- ---------------------------------------------------------------- 4. Lulus Soal Induksi -> onboarding tercentang
create or replace function public.myrep_induksi_onboarding()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.passed and exists (select 1 from public.ipeak_materials where id = new.material_id and jenis = 'SOAL_INDUKSI') then
    insert into public.onboarding_item (amodi, item, selesai, tanggal, oleh)
    select distinct d.data->>'Amodi', 'Induksi keselamatan', true, (now() at time zone 'Asia/Makassar')::date, null::uuid
    from public.employees e join public.app_data d on d.module = 'Data_Karyawan' and lower(trim(d.data->>'Amodi')) = lower(trim(e.employee_no))
    where e.id = new.employee_id
    on conflict (amodi, item) do nothing;
  end if;
  return null;
exception when others then raise warning 'Onboarding gagal dicentang: %', sqlerrm; return null;
end $$;
drop trigger if exists myrep_induksi_onboarding on public.ipeak_results;
create trigger myrep_induksi_onboarding after insert on public.ipeak_results for each row execute function public.myrep_induksi_onboarding();

-- ---------------------------------------------------------------- Hak menjalankan fungsi
do $$
declare f record;
begin
  for f in select p.oid::regprocedure nama, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('myrep_sidik', 'myrep_beri_notif', 'myrep_notif_absen', 'myrep_notif_layanan', 'myrep_notif_peringatan', 'myrep_notif_materi', 'myrep_notif_dokumen',
      'myrep_notif_meeting', 'myrep_notif_harian', 'myrep_notif_kirim_web', 'myrep_induksi_onboarding', 'notif_daftar_android', 'notif_daftar_web', 'notif_ambil', 'notif_lepas',
      'notif_server_rahasia', 'notif_server_vapid', 'notif_server_antrean', 'notif_server_buang', 'terbitkan_rooster')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.nama);
    if f.proname like 'notif\_server\_%' then execute format('grant execute on function %s to service_role', f.nama);
    elsif f.proname in ('notif_ambil', 'notif_lepas') then execute format('grant execute on function %s to anon, authenticated', f.nama);
    elsif f.proname in ('notif_daftar_android', 'notif_daftar_web', 'terbitkan_rooster') then execute format('grant execute on function %s to authenticated', f.nama);
    end if;
  end loop;
end $$;
